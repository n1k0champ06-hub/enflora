import * as THREE from 'three'
import { clamp, lerp, smooth, bump, smoothQuintic, TAU } from './petalKinematics'

export interface ButterflyFrameOutput {
  pierceTipWorld: THREE.Vector3
  slashHeadWorld: THREE.Vector3
  slashTailWorld: THREE.Vector3
  cameraTargetWorld: THREE.Vector3
  cameraPosWorld: THREE.Vector3
  cameraFov: number
  slashProgress: number
  impactImpulse: number
}

const fract = (x: number) => x - Math.floor(x)

function hash2(x: number, y: number): number {
  return fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453123)
}

function vnoise(x: number, y: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  return lerp(
    lerp(hash2(ix, iy), hash2(ix + 1, iy), ux),
    lerp(hash2(ix, iy + 1), hash2(ix + 1, iy + 1), ux),
    uy,
  )
}

function fbm2(x: number, y: number, octaves = 3): number {
  let sum = 0
  let amp = 0.5
  let freq = 1
  for (let i = 0; i < octaves; i++) {
    sum += amp * vnoise(x * freq, y * freq)
    freq *= 2.03
    amp *= 0.5
  }
  return sum
}

function makeOffscreenCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

function heightToNormalTexture(height: Float32Array, size: number, strength: number): THREE.CanvasTexture {
  const c = makeOffscreenCanvas(size, size)
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const d = img.data
  const idx = (x: number, y: number) => {
    const cx = x < 0 ? 0 : x >= size ? size - 1 : x
    const cy = y < 0 ? 0 : y >= size ? size - 1 : y
    return height[cy * size + cx]
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = idx(x - 1, y - 1)
      const t = idx(x, y - 1)
      const tr = idx(x + 1, y - 1)
      const l = idx(x - 1, y)
      const r = idx(x + 1, y)
      const bl = idx(x - 1, y + 1)
      const b = idx(x, y + 1)
      const br = idx(x + 1, y + 1)
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength
      let nx = -dx
      let ny = dy
      let nz = 1
      const inv = 1 / Math.hypot(nx, ny, nz)
      nx *= inv
      ny *= inv
      nz *= inv
      const off = (y * size + x) * 4
      d[off] = Math.round((nx * 0.5 + 0.5) * 255)
      d[off + 1] = Math.round((ny * 0.5 + 0.5) * 255)
      d[off + 2] = Math.round((nz * 0.5 + 0.5) * 255)
      d[off + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.NoColorSpace
  return tex
}

/** Shared parametric anatomy radius profile (0 = head tip, 0.40 = thorax waist, 1.0 = abdomen tail). */
function evalBodyRadius(t: number): number {
  if (t < 0.14) {
    const ht = clamp(t / 0.14)
    return 0.033 * Math.sin(ht * Math.PI * 0.88) + 0.004
  }
  if (t < 0.40) {
    const tt = clamp((t - 0.14) / 0.26)
    return 0.030 + Math.sin(tt * Math.PI) * 0.034 + Math.cos(tt * Math.PI * 3) * 0.0022
  }
  const at = clamp((t - 0.40) / 0.60)
  const rem = Math.max(0, 1 - at)
  const somite = 1 - 0.048 * Math.pow(Math.sin(at * Math.PI * 8), 2)
  return (0.042 * Math.sin(Math.pow(rem, 0.62) * Math.PI * 0.56) + 0.0025) * somite
}

const WING_BRANCH_TARGETS_FORE = [0.88, 0.72, 0.54, 0.36, 0.20] as const
const WING_BRANCH_TARGETS_HIND = [0.84, 0.62, 0.42, 0.22, 0.04] as const

function evalWingBranchV(vEnd: number, t: number): number {
  const vStart = lerp(0.46, vEnd, 0.22)
  const arch = Math.sin(t * Math.PI) * (vEnd - 0.48) * 0.12
  return clamp(lerp(vStart, vEnd, Math.pow(t, 0.84)) + arch)
}

/**
 * Evaluates High-Jewelry structural venation & subtle cell tension across wing UVs.
 * Exact 1:1 parametric match to 3D skeleton splines so veins act as true structural frames.
 */
function evalWingRelief(u: number, v: number, isForewing: boolean): { rib: number; dome: number; thick: number } {
  const targets = isForewing ? WING_BRANCH_TARGETS_FORE : WING_BRANCH_TARGETS_HIND
  const costaRib = Math.exp(-Math.pow((1 - v) / 0.022, 2)) * (1 - smooth(0.15, 0.96, u) * 0.80)
  const bezelRim = smooth(0.972, 0.998, u) * smooth(0.02, 0.98, v) * 0.48
  const innerCollar = Math.exp(-Math.pow(v / 0.018, 2)) * (1 - smooth(0.10, 0.72, u)) * 0.38

  let minBranchDist = 1.0
  let branchRib = 0.0
  const maxU = isForewing ? 0.97 : 0.96
  const veinW = lerp(0.014, 0.0055, smooth(0.05, 0.90, u))
  for (let b = 0; b < targets.length; b++) {
    const vEnd = targets[b]
    const bMaxU = !isForewing && vEnd < 0.08 ? 0.44 : maxU
    if (u > bMaxU + 0.02) continue
    const t = clamp(u / bMaxU)
    const bv = evalWingBranchV(vEnd, t)
    const d = Math.abs(v - bv)
    if (d < minBranchDist) minBranchDist = d
    const g = Math.exp(-Math.pow(d / veinW, 2)) * (1 - smooth(0.65, 0.99, u) * 0.72)
    if (g > branchRib) branchRib = g
  }

  const rib = clamp(Math.max(costaRib, Math.max(bezelRim, Math.max(innerCollar, branchRib * 0.92))))
  // Gentle tension pillow strictly inside open bays between structural splines
  const bayOpen = smooth(0.012, 0.068, minBranchDist)
  const dome = (1 - rib) * bayOpen * Math.sin(clamp(u, 0, 1) * Math.PI * 0.96) * Math.sin(v * Math.PI)

  const rootThick = Math.exp(-u * 5.2) * 0.88
  const ribThick = rib * Math.exp(-u * 2.5) * 0.50
  const baseMembraneTaper = Math.pow(Math.max(0, 1 - u), 2.2) * 0.10
  const thick = clamp(rootThick + ribThick + baseMembraneTaper, 0.03, 1.0)
  return { rib, dome, thick }
}

/**
 * Evaluates High-Jewelry Swallowtail silhouette:
 * elongated aristocratic falcate blade forewing + smooth-vein scalloped subordinate hindwing.
 */
function evalWingLocalPoint(u: number, v: number, isForewing: boolean, sideSign: 1 | -1, out: THREE.Vector3): THREE.Vector3 {
  if (isForewing) {
    const span = 0.94
    const zLead = 0.095 + Math.sin(Math.pow(u, 0.72) * Math.PI * 0.56) * 0.36
    const concaveCarve = Math.sin(Math.pow(u, 0.88) * Math.PI) * 0.118
    const tornusAngle = Math.pow(u, 1.52) * 0.43
    const bayScallop = Math.sin(v * Math.PI * 5.0) * 0.0085 * smooth(0.84, 1.0, u)
    const zTrail = -0.052 + tornusAngle - concaveCarve
    const apexTaper = 1 - smooth(0.84, 1.0, u) * 0.84
    const zMid = lerp(zTrail, zLead, 0.55)
    const halfSpanZ = Math.max(0.0022, (zLead - zTrail) * 0.5 * apexTaper)
    const zPos = zMid + (v - 0.5) * 2 * halfSpanZ - bayScallop
    const xPos = sideSign * (0.026 + u * span * (0.94 + 0.06 * Math.sin(v * Math.PI)))
    const camber = Math.sin(v * Math.PI) * 0.011 * (1 - u * 0.52) + smooth(0.84, 1.0, v) * 0.005 * (1 - u * 0.65)
    const spanArch = Math.sin(u * Math.PI * 0.76) * 0.016 - Math.pow(u, 2.0) * 0.010 * (1 - v)
    return out.set(xPos, camber + spanArch, zPos)
  }

  // Smooth internal veins on hindwing; tailLug acts ONLY on the outer trailing edge (v < 0.35), eliminating internal folds!
  const span = 0.55
  const zLead = 0.048 - Math.pow(u, 1.24) * 0.125
  const belly = Math.sin(Math.pow(u, 0.76) * Math.PI) * 0.175
  const wingChord = Math.max(0.0024, lerp(0.22, 0.018, Math.pow(u, 1.55)) + belly * 0.84) * (1 - smooth(0.85, 1.0, u) * 0.88)
  const zMid = zLead - wingChord * 0.5
  const trailingMask = Math.pow(Math.max(0, 1 - v / 0.42), 2.0)
  const tailLug = Math.exp(-Math.pow((u - 0.42) / 0.11, 2)) * 0.048 * trailingMask
  const edgeScallop = Math.sin(u * Math.PI * 4.0) * 0.012 * trailingMask * smooth(0.18, 0.90, u) * (1 - smooth(0.88, 1.0, u))
  const zPos = zMid + (v - 0.5) * wingChord - tailLug + edgeScallop
  const xPos = sideSign * (0.024 + u * span * (0.94 + 0.06 * Math.sin(v * Math.PI)))
  const camber = Math.sin(v * Math.PI) * 0.008 * (1 - u * 0.45) - 0.004
  return out.set(xPos, camber, zPos)
}

/**
 * Ultra-thin single-layer sculpted gossamer membrane (`DoubleSide`).
 * Eliminates solid extruded block walls & heavy plastic edges while retaining gentle optical flute curvature.
 */
function buildWingMembraneGeometry(isForewing: boolean, sideSign: 1 | -1, segU = 46, segV = 36): THREE.BufferGeometry {
  const cols = segU + 1
  const rows = segV + 1
  const vertCount = cols * rows

  const positions = new Float32Array(vertCount * 3)
  const uvs = new Float32Array(vertCount * 2)
  const ribAttr = new Float32Array(vertCount * 2)
  const indices: number[] = []

  const p0 = new THREE.Vector3()
  const pU = new THREE.Vector3()
  const pV = new THREE.Vector3()
  const dU = new THREE.Vector3()
  const dV = new THREE.Vector3()
  const nrm = new THREE.Vector3()
  const eps = 0.005

  for (let iu = 0; iu < cols; iu++) {
    const tu = iu / segU
    const u = 0.60 * tu + 0.40 * (tu * tu)
    for (let iv = 0; iv < rows; iv++) {
      const v = iv / segV
      const idx = iu * rows + iv

      evalWingLocalPoint(u, v, isForewing, sideSign, p0)
      const su = u > 0.98 ? -eps : eps
      const sv = v > 0.98 ? -eps : eps
      evalWingLocalPoint(u + su, v, isForewing, sideSign, pU)
      evalWingLocalPoint(u, v + sv, isForewing, sideSign, pV)
      dU.subVectors(pU, p0).multiplyScalar(Math.sign(su))
      dV.subVectors(pV, p0).multiplyScalar(Math.sign(sv))
      if (sideSign > 0) nrm.crossVectors(dV, dU)
      else nrm.crossVectors(dU, dV)
      if (nrm.lengthSq() > 1e-10) nrm.normalize()
      else nrm.set(0, 1, 0)

      const { rib, dome, thick } = evalWingRelief(u, v, isForewing)
      // Delicate 1.4mm optical tension flute inside cells; exact flush margin
      const cellFlute = dome * 0.0014 * Math.sin(u * Math.PI * 0.98) * Math.sin(v * Math.PI)
      positions[idx * 3] = p0.x + nrm.x * cellFlute
      positions[idx * 3 + 1] = p0.y + nrm.y * cellFlute
      positions[idx * 3 + 2] = p0.z + nrm.z * cellFlute
      uvs[idx * 2] = u
      uvs[idx * 2 + 1] = v
      ribAttr[idx * 2] = rib
      ribAttr[idx * 2 + 1] = thick
    }
  }

  for (let iu = 0; iu < segU; iu++) {
    for (let iv = 0; iv < segV; iv++) {
      const a = iu * rows + iv
      const b = (iu + 1) * rows + iv
      const c = (iu + 1) * rows + (iv + 1)
      const d = iu * rows + (iv + 1)
      if (sideSign > 0) indices.push(a, d, c, a, c, b)
      else indices.push(a, b, c, a, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setAttribute('aRib', new THREE.BufferAttribute(ribAttr, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/**
 * Builds true 3D sculpted plique-à-jour filigree vein skeleton directly on evalWingLocalPoint(u, v).
 * Main veins & wing root retain tactile jewel strength while tapering to needle tips toward outer membrane.
 */
function buildWingSkeletonGeometry(isForewing: boolean, sideSign: 1 | -1): THREE.BufferGeometry {
  interface Strand {
    segs: number
    evalUV: (t: number) => [number, number]
    rAt: (t: number) => number
    flatY: number
  }
  const strands: Strand[] = [
    // Primary Costa blade spar: anchors solidly at wing root -> tapers razor sharp into apex tip
    {
      segs: 26,
      evalUV: (t) => [t * 0.996, 0.990 - 0.008 * smooth(0.75, 1.0, t)],
      rAt: (t) => lerp(0.0052, 0.00042, Math.pow(t, 0.72)) * (1 - smooth(0.90, 1.0, t) * 0.65),
      flatY: 0.56,
    },
    // Basal trailing collar vein cradling the inner wing margin
    {
      segs: 18,
      evalUV: (t) => [t * 0.82, 0.015 + Math.sin(t * Math.PI * 0.5) * 0.015],
      rAt: (t) => lerp(0.0032, 0.00032, Math.pow(t, 0.75)),
      flatY: 0.52,
    },
    // Hairline outer termen bezel filament: razor-delicate rim framing glass cells (segs=36 matches membrane scallop)
    {
      segs: 36,
      evalUV: (t) => [0.994 - Math.sin(t * Math.PI) * 0.005, t],
      rAt: (t) => 0.00046 * (0.45 + 0.55 * Math.sin(t * Math.PI)),
      flatY: 0.65,
    },
  ]

  // Fanning primary radial structural splines branching smoothly using shared evalWingBranchV (segs=36 zero angular kinks)
  const targetVs = isForewing ? WING_BRANCH_TARGETS_FORE : WING_BRANCH_TARGETS_HIND
  for (let b = 0; b < targetVs.length; b++) {
    const vEnd = targetVs[b]
    strands.push({
      segs: 36,
      evalUV: (t) => {
        const u = t * (isForewing ? 0.97 : vEnd < 0.08 ? 0.44 : 0.96)
        return [u, evalWingBranchV(vEnd, t)]
      },
      rAt: (t) => lerp(0.0034, 0.00035, Math.pow(t, 0.78)),
      flatY: 0.52,
    })
  }

  const posList: number[] = []
  const uvList: number[] = []
  const ribList: number[] = []
  const idxList: number[] = []
  const radSegs = 6
  let vBase = 0

  const p0 = new THREE.Vector3()
  const pNext = new THREE.Vector3()
  const tang = new THREE.Vector3()
  const nrm = new THREE.Vector3()
  const binorm = new THREE.Vector3()
  const worldUp = new THREE.Vector3(0, 1, 0)

  for (const st of strands) {
    const rows = st.segs + 1
    const cols = radSegs + 1
    for (let i = 0; i < rows; i++) {
      const t = i / st.segs
      const [u, v] = st.evalUV(t)
      evalWingLocalPoint(u, v, isForewing, sideSign, p0)
      const [u2, v2] = st.evalUV(Math.min(1, t + 0.02))
      evalWingLocalPoint(u2, v2, isForewing, sideSign, pNext)
      if (t >= 0.99) {
        const [uP, vP] = st.evalUV(t - 0.02)
        evalWingLocalPoint(uP, vP, isForewing, sideSign, pNext)
        tang.subVectors(p0, pNext)
      } else {
        tang.subVectors(pNext, p0)
      }
      if (tang.lengthSq() > 1e-10) tang.normalize()
      else tang.set(sideSign, 0, 0)
      binorm.crossVectors(tang, worldUp)
      if (binorm.lengthSq() > 1e-8) binorm.normalize()
      else binorm.set(0, 0, 1)
      nrm.crossVectors(binorm, tang).normalize()

      const rx = Math.max(0.0002, st.rAt(t))
      const ry = rx * st.flatY
      for (let j = 0; j < cols; j++) {
        const th = (j / radSegs) * TAU
        const cs = Math.cos(th)
        const sn = Math.sin(th)
        posList.push(
          p0.x + cs * rx * binorm.x + sn * ry * nrm.x,
          p0.y + cs * rx * binorm.y + sn * ry * nrm.y,
          p0.z + cs * rx * binorm.z + sn * ry * nrm.z,
        )
        uvList.push(u, v)
        ribList.push(1.0, clamp(lerp(0.95, 0.25, t), 0.1, 1.0))
      }
    }
    for (let i = 0; i < st.segs; i++) {
      for (let j = 0; j < radSegs; j++) {
        const a = vBase + i * cols + j
        const b = vBase + (i + 1) * cols + j
        const c = vBase + (i + 1) * cols + (j + 1)
        const d = vBase + i * cols + (j + 1)
        idxList.push(a, b, d, b, c, d)
      }
    }
    vBase += rows * cols
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posList, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvList, 2))
  geo.setAttribute('aRib', new THREE.Float32BufferAttribute(ribList, 2))
  geo.setIndex(idxList)
  geo.computeVertexNormals()
  return geo
}

/** Builds razor-thin flattened S-curved Swallowtail ribbon blade locked to wing plane (zero Frenet twist or wing piercing). */
function buildSwallowtailTailGeometry(sideSign: 1 | -1): THREE.BufferGeometry {
  const root = new THREE.Vector3()
  evalWingLocalPoint(0.42, 0.005, false, sideSign, root)
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(root.x, root.y, root.z + 0.006),
    new THREE.Vector3(root.x + sideSign * 0.036, root.y + 0.006, root.z - 0.12),
    new THREE.Vector3(root.x + sideSign * 0.118, root.y + 0.014, root.z - 0.27),
    new THREE.Vector3(root.x + sideSign * 0.165, root.y + 0.008, root.z - 0.41),
  ])
  const tubSegs = 32
  const radSegs = 8
  const rows = tubSegs + 1
  const cols = radSegs + 1
  const positions = new Float32Array(rows * cols * 3)
  const uvs = new Float32Array(rows * cols * 2)
  const ribAttr = new Float32Array(rows * cols * 2)
  const indices: number[] = []
  const pt = new THREE.Vector3()
  const tang = new THREE.Vector3()
  const wingUp = new THREE.Vector3(0, 1, 0)
  const sideDir = new THREE.Vector3()
  const nrmDir = new THREE.Vector3()

  for (let i = 0; i < rows; i++) {
    const t = i / tubSegs
    tailCurve.getPointAt(t, pt)
    tailCurve.getTangentAt(t, tang).normalize()
    // Orient flat ribbon width parallel to wing surface (`sideDir`) and razor-thinness normal to wing (`nrmDir`)
    sideDir.crossVectors(tang, wingUp)
    if (sideDir.lengthSq() > 1e-8) sideDir.normalize()
    else sideDir.set(sideSign, 0, 0)
    nrmDir.crossVectors(sideDir, tang).normalize()

    const lancetFlare = Math.exp(-Math.pow((t - 0.85) / 0.10, 2)) * 0.0058
    const rx = (lerp(0.0076, 0.0024, smooth(0.04, 0.65, t)) + lancetFlare) * (1 - smooth(0.94, 1.0, t) * 0.90)
    const ry = lerp(0.00085, 0.00024, Math.pow(t, 0.65)) * (1 - smooth(0.95, 1.0, t) * 0.85)
    for (let j = 0; j < cols; j++) {
      const th = (j / radSegs) * TAU
      const cs = Math.cos(th)
      const sn = Math.sin(th)
      const idx = i * cols + j
      positions[idx * 3] = pt.x + cs * rx * sideDir.x + sn * ry * nrmDir.x
      positions[idx * 3 + 1] = pt.y + cs * rx * sideDir.y + sn * ry * nrmDir.y
      positions[idx * 3 + 2] = pt.z + cs * rx * sideDir.z + sn * ry * nrmDir.z
      uvs[idx * 2] = lerp(0.42, 0.82, t)
      uvs[idx * 2 + 1] = 0.04
      const spine = Math.abs(cs) < 0.35 ? 0.92 : 0.14
      const thick = clamp(lerp(0.55, 0.06, t), 0.04, 0.65)
      ribAttr[idx * 2] = t > 0.78 && t < 0.96 ? spine * 0.35 : 0.88
      ribAttr[idx * 2 + 1] = thick
    }
  }
  for (let i = 0; i < tubSegs; i++) {
    for (let j = 0; j < radSegs; j++) {
      const a = i * cols + j
      const b = (i + 1) * cols + j
      const c = (i + 1) * cols + (j + 1)
      const d = i * cols + (j + 1)
      indices.push(a, b, d, b, c, d)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setAttribute('aRib', new THREE.BufferAttribute(ribAttr, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function buildTaperedTubeGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  tubularSegs: number,
  radialSegs: number,
  radiusAt: (t: number) => number,
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegs, false)
  const rows = tubularSegs + 1
  const cols = radialSegs + 1
  const positions = new Float32Array(rows * cols * 3)
  const indices: number[] = []
  const pt = new THREE.Vector3()
  const normal = new THREE.Vector3()

  for (let i = 0; i < rows; i++) {
    const t = i / tubularSegs
    curve.getPointAt(t, pt)
    const r = Math.max(0.0003, radiusAt(t))
    const N = frames.normals[i]
    const B = frames.binormals[i]
    for (let j = 0; j < cols; j++) {
      const theta = (j / radialSegs) * TAU
      const sn = Math.sin(theta)
      const cs = Math.cos(theta)
      normal.x = cs * N.x + sn * B.x
      normal.y = cs * N.y + sn * B.y
      normal.z = cs * N.z + sn * B.z
      const idx = (i * cols + j) * 3
      positions[idx] = pt.x + r * normal.x
      positions[idx + 1] = pt.y + r * normal.y
      positions[idx + 2] = pt.z + r * normal.z
    }
  }

  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * cols + j
      const b = (i + 1) * cols + j
      const c = (i + 1) * cols + (j + 1)
      const d = i * cols + (j + 1)
      indices.push(a, b, d, b, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/** Synthesizes high-jewelry chitin micro-grain & subtle structural facet normal map aligned to evalWingRelief. */
function buildWingTextures(size: number, isFore = true): { normalMap: THREE.CanvasTexture; roughMap: THREE.CanvasTexture; veinMap: THREE.CanvasTexture } {
  const height = new Float32Array(size * size)
  const veinCanvas = makeOffscreenCanvas(size, size)
  const roughCanvas = makeOffscreenCanvas(size, size)
  const veinCtx = veinCanvas.getContext('2d')!
  const roughCtx = roughCanvas.getContext('2d')!
  const veinImg = veinCtx.createImageData(size, size)
  const roughImg = roughCtx.createImageData(size, size)

  for (let py = 0; py < size; py++) {
    const v = 1 - py / (size - 1)
    for (let px = 0; px < size; px++) {
      const u = px / (size - 1)
      const { rib, dome } = evalWingRelief(u, v, isFore)
      const brushed = (fbm2(u * 26, v * 8, 2) - 0.5) * 0.04
      height[py * size + px] = rib * 0.65 + dome * 0.25 + brushed

      const off = (py * size + px) * 4
      const veinByte = Math.round(clamp(rib) * 255)
      const rByte = Math.round(clamp(0.08 + rib * 0.16 + brushed * 0.5) * 255)
      veinImg.data[off] = veinByte
      veinImg.data[off + 1] = veinByte
      veinImg.data[off + 2] = veinByte
      veinImg.data[off + 3] = 255

      roughImg.data[off] = rByte
      roughImg.data[off + 1] = rByte
      roughImg.data[off + 2] = rByte
      roughImg.data[off + 3] = 255
    }
  }

  veinCtx.putImageData(veinImg, 0, 0)
  roughCtx.putImageData(roughImg, 0, 0)

  const normalMap = heightToNormalTexture(height, size, 0.52)
  const roughMap = new THREE.CanvasTexture(roughCanvas)
  roughMap.colorSpace = THREE.NoColorSpace
  const veinMap = new THREE.CanvasTexture(veinCanvas)
  veinMap.colorSpace = THREE.NoColorSpace
  return { normalMap, roughMap, veinMap }
}

const WING_DEFORM_VERT = /* glsl */ `
attribute vec2 aRib;
uniform float uFlap, uLag, uTwist, uSide;
varying vec2 vBWUv;
varying float vBWRib;
varying float vBWDome;
varying vec3 vBWViewPos;
varying vec3 vBWViewNrm;

vec3 butterflyDeform(vec3 p, vec2 uv) {
  float spanT = clamp(uv.x, 0.0, 1.0);
  float chordC = uv.y - 0.5;
  float theta = (uFlap + uLag * spanT * spanT) * uSide;
  float twistAng = uTwist * spanT * chordC;
  float ct = cos(twistAng);
  float st = sin(twistAng);
  vec3 tw = vec3(p.x, p.y * ct - p.z * st, p.y * st + p.z * ct);
  float cf = cos(theta);
  float sf = sin(theta);
  return vec3(
    tw.x * cf - tw.y * sf,
    tw.x * sf + tw.y * cf,
    tw.z
  );
}
`

export class SapphireButterflySystem {
  public readonly root = new THREE.Group()
  public readonly butterflyGroup = new THREE.Group()
  public readonly perchGroup = new THREE.Group()
  public readonly slashRibbon: THREE.Mesh
  public readonly dustPoints: THREE.Points

  private bodyMat: THREE.MeshStandardMaterial
  private platinumMat: THREE.MeshStandardMaterial
  private jewelMat: THREE.MeshStandardMaterial
  private eyeMat: THREE.MeshStandardMaterial
  private wingMat: THREE.MeshStandardMaterial
  private ribbonMat: THREE.ShaderMaterial
  private dustMat: THREE.ShaderMaterial

  private legPairs: Array<{ group: THREE.Group; restRotX: number; side: number }> = []
  private antennaeGroup = new THREE.Group()
  private wingSpecs: Array<{ mesh: THREE.Mesh; uniforms: Record<string, { value: number | THREE.Texture | THREE.Color }>; isFore: boolean; side: 1 | -1 }> = []
  private skeletonMat: THREE.MeshStandardMaterial
  private foreTipMarker = new THREE.Object3D()

  private ribbonPosAttr: THREE.BufferAttribute
  private ribbonGeo: THREE.BufferGeometry
  private dustPosAttr: THREE.BufferAttribute
  private dustAlphaAttr: THREE.BufferAttribute
  private dustSizeAttr: THREE.BufferAttribute
  private dustBaseSeeds: Array<{ uOff: number; xSpread: number; ySpread: number; zSpread: number; phase: number; size: number }> = []
  private readonly ribbonSegs = 36
  private readonly dustCount = 38

  private disposables: Array<{ dispose: () => void }> = []
  private uWingTime = { value: 0 }
  private uWingCharge = { value: 0 }
  private uWingFade = { value: 1 }
  private uWingClay = { value: 0 }

  private _out: ButterflyFrameOutput = {
    pierceTipWorld: new THREE.Vector3(),
    slashHeadWorld: new THREE.Vector3(),
    slashTailWorld: new THREE.Vector3(),
    cameraTargetWorld: new THREE.Vector3(),
    cameraPosWorld: new THREE.Vector3(),
    cameraFov: 36,
    slashProgress: 0,
    impactImpulse: 0,
  }
  private _dirVec = new THREE.Vector3()
  private _upVec = new THREE.Vector3(0, 1, 0)
  private _lookMat = new THREE.Matrix4()
  private _zero = new THREE.Vector3(0, 0, 0)
  private _tmpPos = new THREE.Vector3()
  private _tmpPrev = new THREE.Vector3()
  private _tmpNext = new THREE.Vector3()
  private _curveP = new THREE.Vector3()

  // Continuous world spline swooping smoothly from bottom-left approach through center `(0, 0.08, 0.45)` at u = 0.50
  private readonly launchEntry = new THREE.Vector3(-2.12, -0.98, 0.14)
  private readonly perchAnchor = new THREE.Vector3(-1.68, -0.74, 0.34)
  private readonly impactCenter = new THREE.Vector3(0.0, 0.08, 0.45)
  private readonly exitApex = new THREE.Vector3(2.25, 1.32, -0.25)
  private readonly flightSpline: THREE.CatmullRomCurve3

  constructor(lowTier: boolean) {
    this.flightSpline = new THREE.CatmullRomCurve3([
      this.launchEntry,
      new THREE.Vector3(-1.26, -0.58, 0.44),
      this.impactCenter,
      new THREE.Vector3(1.12, 0.68, 0.16),
      this.exitApex,
    ])

    const texSize = lowTier ? 256 : 512
    const foreTex = buildWingTextures(texSize, true)
    const hindTex = buildWingTextures(texSize, false)
    this.disposables.push(
      foreTex.normalMap,
      foreTex.roughMap,
      foreTex.veinMap,
      hindTex.normalMap,
      hindTex.roughMap,
      hindTex.veinMap,
    )

    // Kept empty/hidden: continuous aerial entrance renders in clean dark sapphire sky with zero stone clutter
    this.perchGroup.visible = false
    this.root.add(this.perchGroup)

    // 2) High-Jewelry Blue-Black Obsidian Carapace & Brushed Platinum/Sapphire Body Materials
    this.bodyMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.28,
      metalness: 0.42,
      emissive: new THREE.Color('#000000'),
      emissiveIntensity: 1.0,
    })
    this.bodyMat.onBeforeCompile = (sh) => {
      sh.uniforms.uClay = this.uWingClay
      sh.uniforms.uCharge = this.uWingCharge
      sh.uniforms.uTime = this.uWingTime
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vOBPos;\nvarying vec3 vOBViewPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOBPos = position;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvOBViewPos = -mvPosition.xyz;')

      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform float uClay, uCharge, uTime;
          varying vec3 vOBPos;
          varying vec3 vOBViewPos;
          float obH(vec3 p) {
            p = fract(p * 0.3183099 + 0.13);
            p *= 17.0;
            return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
          }
          float obN(vec3 x) {
            vec3 i = floor(x);
            vec3 f = fract(x);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(mix(obH(i), obH(i + vec3(1,0,0)), f.x), mix(obH(i + vec3(0,1,0)), obH(i + vec3(1,1,0)), f.x), f.y),
              mix(mix(obH(i + vec3(0,0,1)), obH(i + vec3(1,0,1)), f.x), mix(obH(i + vec3(0,1,1)), obH(i + vec3(1,1,1)), f.x), f.y),
              f.z
            );
          }
          float obSomite(vec3 p) {
            float abdZone = 1.0 - smoothstep(0.01, 0.08, p.z);
            float wave = pow(abs(sin((0.02 - p.z) * 58.0)), 6.0) * abdZone;
            float neckCrease = exp(-pow((p.z - 0.21) / 0.016, 2.0));
            return clamp(max(wave * 0.85, neckCrease), 0.0, 1.0);
          }
          `,
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
          #include <color_fragment>
          if (uClay > 0.5) {
            diffuseColor.rgb = vec3(0.36, 0.38, 0.41);
          } else {
            float _crease = obSomite(vOBPos);
            float _grain = obN(vOBPos * vec3(68.0, 68.0, 28.0));
            float _dorsalRidge = exp(-vOBPos.x * vOBPos.x * 1600.0) * smoothstep(-0.01, 0.04, vOBPos.y);
            // Deep blue-black obsidian with sapphire-gunmetal dorsal sheen & dark AO recesses
            vec3 _obsidianCore = vec3(0.018, 0.032, 0.072);
            vec3 _sapphireSheen = vec3(0.045, 0.095, 0.215);
            vec3 _creviceDark = vec3(0.005, 0.009, 0.022);
            vec3 _colObs = mix(_obsidianCore, _sapphireSheen, clamp(_dorsalRidge * 0.55 + _grain * 0.35, 0.0, 1.0));
            _colObs = mix(_colObs, _creviceDark, _crease * 0.82);
            diffuseColor.rgb = _colObs;
          }
          `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `
          #include <roughnessmap_fragment>
          if (uClay <= 0.5) {
            float _rCrease = obSomite(vOBPos);
            float _rGrain = obN(vOBPos * vec3(74.0, 74.0, 32.0));
            float _rFine = obN(vOBPos * 165.0);
            // Matte in anatomical creases (0.58), satin micro-brushed on plates (0.18..0.30) -> destroys circular plastic highlights!
            float _rBase = mix(0.17, 0.32, _rGrain * 0.72 + _rFine * 0.28);
            roughnessFactor = clamp(mix(_rBase, 0.62, _rCrease * 0.85), 0.14, 0.72);
          } else {
            roughnessFactor = 0.68;
          }
          `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `
          #include <normal_fragment_maps>
          if (uClay <= 0.5) {
            // Procedural anisotropic micro-normal chitin striation to break smooth plastic specular blobs
            float _eN = 0.0035;
            float _hC = obN(vOBPos * vec3(88.0, 88.0, 34.0)) + obN(vOBPos * 190.0) * 0.35;
            float _hX = obN((vOBPos + vec3(_eN, 0.0, 0.0)) * vec3(88.0, 88.0, 34.0)) + obN((vOBPos + vec3(_eN, 0.0, 0.0)) * 190.0) * 0.35;
            float _hZ = obN((vOBPos + vec3(0.0, 0.0, _eN)) * vec3(88.0, 88.0, 34.0)) + obN((vOBPos + vec3(0.0, 0.0, _eN)) * 190.0) * 0.35;
            vec3 _microPerturb = vec3(_hC - _hX, (_hC - _hZ) * 0.55, _hC - _hZ) * 0.32;
            normal = normalize(normal + _microPerturb);
          }
          `,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
          #include <emissivemap_fragment>
          if (uClay > 0.5) {
            totalEmissiveRadiance = vec3(0.0);
          } else {
            vec3 _ov = length(vOBViewPos) > 1e-5 ? normalize(vOBViewPos) : vec3(0.0, 0.0, 1.0);
            float _ondv = clamp(abs(dot(normal, _ov)), 0.0, 1.0);
            float _oFres = pow(max(1e-4, 1.0 - _ondv), 3.6);
            // Tight obsidian-sapphire rim light + subtle dorsal thorax charge energy thread
            float _spineSeam = exp(-vOBPos.x * vOBPos.x * 4800.0) * smoothstep(-0.22, 0.14, vOBPos.z) * smoothstep(0.0, 0.04, vOBPos.y);
            vec3 _rimTint = vec3(0.10, 0.34, 0.82) * _oFres * 0.38;
            vec3 _chargeSeam = vec3(0.24, 0.68, 1.0) * _spineSeam * (0.04 + 0.42 * uCharge);
            totalEmissiveRadiance = _rimTint + _chargeSeam;
          }
          `,
        )
    }
    this.bodyMat.customProgramCacheKey = () => 'en-obsidian-chitin-body-v1'

    this.platinumMat = new THREE.MeshStandardMaterial({
      color: '#88a4cc',
      roughness: 0.24,
      metalness: 0.90,
      emissive: new THREE.Color('#0c1e42'),
      emissiveIntensity: 0.06,
    })
    this.platinumMat.onBeforeCompile = (sh) => {
      sh.uniforms.uClay = this.uWingClay
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPLPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPLPos = position;')
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uClay;\nvarying vec3 vPLPos;')
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
          #include <color_fragment>
          if (uClay <= 0.5) {
            // Non-uniform jewelry toning: catch rim along dorsal edge, deepen softly underneath
            float _dorsalBias = smoothstep(-0.02, 0.025, vPLPos.y);
            diffuseColor.rgb *= mix(vec3(0.42, 0.50, 0.65), vec3(0.95, 0.98, 1.0), _dorsalBias);
          }
          `,
        )
    }
    this.platinumMat.customProgramCacheKey = () => 'en-brushed-platinum-v1'

    this.jewelMat = new THREE.MeshStandardMaterial({
      color: '#0e4ed4',
      roughness: 0.06,
      metalness: 0.14,
      emissive: new THREE.Color('#1456d8'),
      emissiveIntensity: 0.34,
    })
    this.eyeMat = new THREE.MeshStandardMaterial({
      color: '#050d26',
      roughness: 0.08,
      metalness: 0.26,
      emissive: new THREE.Color('#1146a8'),
      emissiveIntensity: 0.26,
    })
    this.disposables.push(this.bodyMat, this.platinumMat, this.jewelMat, this.eyeMat)
    this.buildAnatomyGeometry()

    // 3) Double-sided Optical Transmission Membrane + Sculptural Blackened-Rhodium 3D Skeleton
    this.wingMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      normalMap: foreTex.normalMap,
      normalScale: new THREE.Vector2(0.14, 0.14),
      roughnessMap: foreTex.roughMap,
      roughness: 0.045,
      metalness: 0.04,
      envMapIntensity: 1.35,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    })
    this.skeletonMat = new THREE.MeshStandardMaterial({
      color: '#0e172a',
      roughness: 0.16,
      metalness: 0.90,
      emissive: new THREE.Color('#0c224d'),
      emissiveIntensity: 0.18,
    })
    this.disposables.push(this.wingMat, this.skeletonMat)

    const configs: Array<{ isFore: boolean; side: 1 | -1 }> = [
      { isFore: true, side: 1 },
      { isFore: true, side: -1 },
      { isFore: false, side: 1 },
      { isFore: false, side: -1 },
    ]
    const segU = lowTier ? 30 : 46
    const segV = lowTier ? 22 : 36

    for (const cfg of configs) {
      const texSet = cfg.isFore ? foreTex : hindTex
      const geo = buildWingMembraneGeometry(cfg.isFore, cfg.side, segU, segV)
      const skelGeo = buildWingSkeletonGeometry(cfg.isFore, cfg.side)
      const mat = this.wingMat.clone()
      mat.normalMap = texSet.normalMap
      mat.roughnessMap = texSet.roughMap
      const wingU = {
        uFlap: { value: 0 },
        uLag: { value: 0 },
        uTwist: { value: 0 },
        uSide: { value: cfg.side },
        uIsFore: { value: cfg.isFore ? 1 : 0 },
        uTime: this.uWingTime,
        uCharge: this.uWingCharge,
        uFade: this.uWingFade,
        uClay: this.uWingClay,
        uVeinMap: { value: texSet.veinMap },
      }
      const wireDeformVert = (sh: THREE.WebGLProgramParametersWithUniforms) => {
        Object.assign(sh.uniforms, wingU)
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\n' + WING_DEFORM_VERT)
          .replace(
            '#include <beginnormal_vertex>',
            /* glsl */ `
            vec2 _bUv = uv;
            vec3 _bPos = butterflyDeform(position, _bUv);
            vec3 objectNormal = normalize(butterflyDeform(normal, _bUv));
            vBWUv = _bUv;
            vBWRib = aRib.x;
            vBWDome = aRib.y;
            vBWViewNrm = normalize(normalMatrix * objectNormal);
            `,
          )
          .replace('#include <begin_vertex>', 'vec3 transformed = _bPos;')
          .replace('#include <project_vertex>', '#include <project_vertex>\nvBWViewPos = -mvPosition.xyz;')
      }

      mat.onBeforeCompile = (sh) => {
        wireDeformVert(sh)
        sh.fragmentShader = sh.fragmentShader
          .replace(
            '#include <common>',
            /* glsl */ `
            #include <common>
            uniform sampler2D uVeinMap;
            uniform float uIsFore, uTime, uCharge, uFade, uClay;
            varying vec2 vBWUv;
            varying float vBWRib;
            varying float vBWDome;
            varying vec3 vBWViewPos;
            varying vec3 vBWViewNrm;
            `,
          )
          .replace(
            '#include <color_fragment>',
            /* glsl */ `
            #include <color_fragment>
            if (uClay > 0.5) {
              float _clayRib = clamp(texture2D(uVeinMap, vBWUv).r * 0.45, 0.0, 1.0);
              diffuseColor.rgb = mix(vec3(0.82, 0.84, 0.86), vec3(0.58, 0.60, 0.64), _clayRib);
              diffuseColor.a = 1.0;
            } else {
              vec3 _vdA = length(vBWViewPos) > 1e-5 ? normalize(vBWViewPos) : vec3(0.0, 0.0, 1.0);
              vec3 _vnA = length(vBWViewNrm) > 1e-5 ? normalize(vBWViewNrm) : vec3(0.0, 0.0, 1.0);
              float _ndvA = clamp(abs(dot(_vnA, _vdA)), 0.0, 1.0);
              float _texRib = texture2D(uVeinMap, vBWUv).r;
              float _u = vBWUv.x;

              // Beer-Lambert Optical Thickness Absorption:
              // Thick wing root & vein fillets (vBWDome -> 1.0) absorb into deep abyssal Royal Sapphire,
              // whereas gossamer ultra-thin outer membrane bays (vBWDome -> 0.03) transmit bright luminous sapphire-cobalt!
              float _optDepth = clamp(vBWDome, 0.03, 1.0);
              float _pathLen = (0.06 + _optDepth * 1.18) / max(0.28, _ndvA);
              vec3 _absorb = exp(-vec3(3.6, 1.50, 0.24) * _pathLen);
              vec3 _deepSapphire = vec3(0.005, 0.024, 0.17);
              vec3 _luminousMembrane = vec3(0.045, 0.30, 0.92);
              vec3 _sapColor = mix(_deepSapphire, _luminousMembrane, clamp(_absorb.g * 1.35, 0.0, 1.0));
              // Subtle dark optical seating bevel immediately flanking 3D structural veins
              _sapColor *= mix(1.0, 0.56, smoothstep(0.18, 0.72, _texRib));
              // Wing root hinge depth shadow grounding into thorax tegulae
              _sapColor *= mix(0.45, 1.0, smoothstep(0.0, 0.20, _u));

              // Real Physical Transparency across thin optical membrane bays (root & structural seam remain dense; outer membrane transmits 35-58%)
              float _fresA = pow(max(1e-4, 1.0 - _ndvA), 3.2);
              float _membraneAlpha = clamp(mix(0.42, 0.94, pow(_optDepth, 0.68)) + _fresA * 0.28 + _texRib * 0.18, 0.38, 0.98);
              diffuseColor.rgb *= _sapColor * uFade;
              diffuseColor.a = _membraneAlpha * smoothstep(0.02, 0.88, uFade);
            }
            `,
          )
          .replace(
            '#include <roughnessmap_fragment>',
            /* glsl */ `
            #include <roughnessmap_fragment>
            if (uClay <= 0.5) {
              float _rRib = smoothstep(0.20, 0.76, texture2D(uVeinMap, vBWUv).r);
              roughnessFactor = mix(0.04, 0.18, _rRib);
            } else {
              roughnessFactor = 0.68;
            }
            `,
          )
          .replace(
            '#include <metalnessmap_fragment>',
            /* glsl */ `
            #include <metalnessmap_fragment>
            if (uClay <= 0.5) {
              float _mRib = smoothstep(0.20, 0.76, texture2D(uVeinMap, vBWUv).r);
              metalnessFactor = mix(0.03, 0.65, _mRib);
            } else {
              metalnessFactor = 0.04;
            }
            `,
          )
          .replace(
            '#include <emissivemap_fragment>',
            /* glsl */ `
            #include <emissivemap_fragment>
            if (uClay > 0.5) {
              totalEmissiveRadiance = vec3(0.0);
            } else {
              vec3 _vd = length(vBWViewPos) > 1e-5 ? normalize(vBWViewPos) : vec3(0.0, 0.0, 1.0);
              vec3 _faceNrm = gl_FrontFacing ? normal : -normal;
              float _ndv = clamp(abs(dot(_faceNrm, _vd)), 0.0, 1.0);
              // Sapphire IOR = 1.77 -> F0 = 0.077
              float _fres = 0.077 + 0.923 * pow(max(1e-4, 1.0 - _ndv), 3.8);

              float _texRibE = texture2D(uVeinMap, vBWUv).r;
              float _bayOpen = 1.0 - smoothstep(0.18, 0.72, _texRibE);
              float _optDepthE = clamp(vBWDome, 0.03, 1.0);
              float _thinness = pow(1.0 - _optDepthE, 1.45);
              float _transm = exp(-1.85 * _optDepthE / max(0.30, _ndv));

              // Backlight Transmission Glow: thin membrane cells glow translucent royal-to-azure from within, thick roots stay deep
              float _backlightAng = 0.45 + 0.55 * clamp(dot(-_vd, normalize(vec3(-0.35, 0.55, 0.72))), 0.0, 1.0);
              float _causticWave = pow(max(0.0, sin(_ndv * 4.2 + vBWUv.x * 2.8 + vBWUv.y * 2.1)), 2.2) * 0.25 + 0.75;
              vec3 _backlightGlow = mix(vec3(0.04, 0.24, 0.85), vec3(0.18, 0.62, 1.0), _thinness * 0.72) * (_thinness * _transm * _bayOpen * _backlightAng * _causticWave * 0.92);

              // Subtle crystalline edge platinum Fresnel + restrained pierced apex charge
              float _outerHairline = smoothstep(0.975, 0.998, vBWUv.x);
              float _costaBlade = smoothstep(0.945, 0.996, vBWUv.y) * smoothstep(0.25, 0.96, vBWUv.x);
              float _tipApex = smoothstep(0.86, 0.995, vBWUv.x) * smoothstep(0.62, 0.96, vBWUv.y);
              vec3 _plat = vec3(0.84, 0.92, 1.0);

              // Restrained Hero Accent #1: Traveling glint gliding along structural veins from root -> edge when gathering force or flying
              float _travelPos = fract(uTime * 0.26 + (1.0 - uIsFore) * 0.22);
              float _travelBand = exp(-pow((vBWUv.x - _travelPos * 1.18 + 0.08) / 0.065, 2.0));
              float _veinBorder = smoothstep(0.08, 0.38, _texRibE) * (1.0 - smoothstep(0.45, 0.88, _texRibE));
              vec3 _travelGlint = _plat * (_travelBand * _veinBorder * (0.28 + 0.85 * uCharge));

              // Restrained Hero Accent #2: 4-6 discrete jewel-like micro-sparkles pinned ONLY along major vein junctions (never full surface glitter!)
              float _n1 = exp(-length((vBWUv - vec2(0.32, 0.56)) * vec2(1.0, 1.4)) * 95.0) * pow(max(0.0, sin(_ndv * 6.0 + uTime * 2.1)), 12.0);
              float _n2 = exp(-length((vBWUv - vec2(0.58, 0.68)) * vec2(1.0, 1.4)) * 105.0) * pow(max(0.0, sin(_ndv * 6.0 + 1.9 + uTime * 2.4)), 12.0);
              float _n3 = exp(-length((vBWUv - vec2(0.64, 0.42)) * vec2(1.0, 1.4)) * 105.0) * pow(max(0.0, sin(_ndv * 6.0 + 3.7 + uTime * 1.9)), 12.0);
              float _n4 = exp(-length((vBWUv - vec2(0.84, 0.78)) * vec2(1.0, 1.4)) * 110.0) * pow(max(0.0, sin(_ndv * 6.0 + 5.1 + uTime * 2.7)), 12.0);
              float _junctionSpark = (_n1 + _n2 + _n3 + _n4) * (0.45 + 0.75 * uCharge);

              vec3 _rimOptics = mix(vec3(0.16, 0.54, 1.0), _plat, _outerHairline) * (_fres * 0.32 + _outerHairline * 0.14);
              vec3 _chargeGlow = mix(vec3(0.24, 0.64, 1.0), _plat, 0.55) * (_costaBlade * 0.24 + _tipApex * 0.42) * uCharge * uIsFore;
              totalEmissiveRadiance += (_backlightGlow + _rimOptics + _chargeGlow + _travelGlint + _plat * (_junctionSpark * 1.35)) * uFade;
            }
            `,
          )
      }
      mat.customProgramCacheKey = () => `en-sapphire-wing-v8-optical-${cfg.isFore ? 'f' : 'h'}-${cfg.side}`

      const skelMat = this.skeletonMat.clone()
      skelMat.onBeforeCompile = (sh) => {
        wireDeformVert(sh)
        sh.fragmentShader = sh.fragmentShader
          .replace(
            '#include <common>',
            /* glsl */ `
            #include <common>
            uniform float uTime, uCharge, uFade, uClay;
            varying vec2 vBWUv;
            varying float vBWRib;
            varying float vBWDome;
            varying vec3 vBWViewPos;
            varying vec3 vBWViewNrm;
            `,
          )
          .replace(
            '#include <color_fragment>',
            /* glsl */ `
            #include <color_fragment>
            if (uClay > 0.5) {
              diffuseColor.rgb = vec3(0.36, 0.38, 0.42);
            } else {
              // Blackened Charcoal-Rhodium at wing root transitioning to brushed Platinum filigree near outer blade tips
              float _tipMetal = 1.0 - clamp(vBWDome, 0.0, 1.0);
              diffuseColor.rgb *= mix(vec3(0.035, 0.055, 0.115), vec3(0.32, 0.46, 0.66), _tipMetal * 0.72) * uFade;
            }
            `,
          )
          .replace(
            '#include <emissivemap_fragment>',
            /* glsl */ `
            #include <emissivemap_fragment>
            if (uClay > 0.5) {
              totalEmissiveRadiance = vec3(0.0);
            } else {
              vec3 _sv = length(vBWViewPos) > 1e-5 ? normalize(vBWViewPos) : vec3(0.0, 0.0, 1.0);
              float _sndv = clamp(abs(dot(normal, _sv)), 0.0, 1.0);
              float _sFres = pow(max(1e-4, 1.0 - _sndv), 3.0);
              totalEmissiveRadiance += vec3(0.35, 0.62, 0.96) * (_sFres * 0.28 + uCharge * 0.12) * uFade;
            }
            `,
          )
      }
      skelMat.customProgramCacheKey = () => `en-sapphire-skel-v7-${cfg.isFore ? 'f' : 'h'}-${cfg.side}`

      const mesh = new THREE.Mesh(geo, mat)
      mesh.position.y = cfg.isFore ? 0.030 : 0.016
      mesh.position.z = cfg.isFore ? 0.022 : -0.020
      mesh.renderOrder = cfg.isFore ? 4 : 3
      mesh.frustumCulled = false
      this.butterflyGroup.add(mesh)
      this.wingSpecs.push({ mesh, uniforms: wingU, isFore: cfg.isFore, side: cfg.side })
      this.disposables.push(geo, mat)

      const skelMesh = new THREE.Mesh(skelGeo, skelMat)
      skelMesh.position.copy(mesh.position)
      skelMesh.renderOrder = 2
      skelMesh.frustumCulled = false
      this.butterflyGroup.add(skelMesh)
      this.disposables.push(skelGeo, skelMat)

      if (!cfg.isFore) {
        const tailGeo = buildSwallowtailTailGeometry(cfg.side)
        const tailMesh = new THREE.Mesh(tailGeo, mat)
        tailMesh.position.copy(mesh.position)
        tailMesh.renderOrder = 3
        tailMesh.frustumCulled = false
        this.butterflyGroup.add(tailMesh)
        this.disposables.push(tailGeo)
      }
    }

    this.foreTipMarker.position.set(0.0, 0.036, 0.39)
    this.butterflyGroup.add(this.foreTipMarker)

    // 4) Razor-thin Platinum Wingtip Light-Arc Ribbon (double-tapered ends, zero square end edge)
    const vertCnt = (this.ribbonSegs + 1) * 2
    const rPos = new Float32Array(vertCnt * 3)
    const rUv = new Float32Array(vertCnt * 2)
    const rIdx: number[] = []
    for (let i = 0; i <= this.ribbonSegs; i++) {
      const t = i / this.ribbonSegs
      rUv[i * 4] = t
      rUv[i * 4 + 1] = 0
      rUv[i * 4 + 2] = t
      rUv[i * 4 + 3] = 1
      if (i < this.ribbonSegs) {
        const a = i * 2
        const b = a + 1
        const c = a + 2
        const d = a + 3
        rIdx.push(a, c, b, b, c, d)
      }
    }
    this.ribbonGeo = new THREE.BufferGeometry()
    this.ribbonPosAttr = new THREE.BufferAttribute(rPos, 3)
    this.ribbonPosAttr.setUsage(THREE.DynamicDrawUsage)
    this.ribbonGeo.setAttribute('position', this.ribbonPosAttr)
    this.ribbonGeo.setAttribute('uv', new THREE.BufferAttribute(rUv, 2))
    this.ribbonGeo.setIndex(rIdx)

    this.ribbonMat = new THREE.ShaderMaterial({
      uniforms: {
        uStrength: { value: 0 },
        uTime: this.uWingTime,
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uStrength, uTime;
        varying vec2 vUv;
        void main() {
          if (uStrength <= 0.005) discard;
          float across = abs(vUv.y - 0.5) * 2.0;
          float core = exp(-across * across * 16.0);
          // Delicate double gossamer mist & twin edge threads
          float mist = exp(-across * across * 2.8) * 0.42;
          float shimmer = 0.78 + 0.22 * sin(vUv.x * 26.0 - uTime * 4.2);
          float along = smoothstep(0.0, 0.32, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
          vec3 col = mix(vec3(0.16, 0.56, 0.98), vec3(0.90, 0.96, 1.0), core);
          float alpha = (core * 0.92 + mist) * along * shimmer * uStrength;
          if (alpha < 0.005) discard;
          gl_FragColor = vec4(col * alpha, 0.0);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      side: THREE.DoubleSide,
    })
    this.slashRibbon = new THREE.Mesh(this.ribbonGeo, this.ribbonMat)
    this.slashRibbon.frustumCulled = false
    this.slashRibbon.renderOrder = 4
    this.root.add(this.slashRibbon)
    this.disposables.push(this.ribbonGeo, this.ribbonMat)

    // 5) 38 Expanding Diamond Starlight & Sapphire Dust Motes (spreading silk wake)
    const dPos = new Float32Array(this.dustCount * 3)
    const dAlpha = new Float32Array(this.dustCount)
    const dSize = new Float32Array(this.dustCount)
    for (let i = 0; i < this.dustCount; i++) {
      const sz = 0.55 + hash2(i * 3.7, 9.1) * 1.15
      dSize[i] = sz
      this.dustBaseSeeds.push({
        uOff: (i + 0.5) / this.dustCount,
        xSpread: (hash2(i * 1.7, 3.1) - 0.5) * 0.72,
        ySpread: (hash2(i * 2.9, 5.7) - 0.5) * 0.58,
        zSpread: (hash2(i * 4.3, 8.9) - 0.5) * 0.36,
        phase: hash2(i * 7.1, 1.3) * TAU,
        size: sz,
      })
    }
    const dustGeo = new THREE.BufferGeometry()
    this.dustPosAttr = new THREE.BufferAttribute(dPos, 3)
    this.dustAlphaAttr = new THREE.BufferAttribute(dAlpha, 1)
    this.dustSizeAttr = new THREE.BufferAttribute(dSize, 1)
    dustGeo.setAttribute('position', this.dustPosAttr)
    dustGeo.setAttribute('aAlpha', this.dustAlphaAttr)
    dustGeo.setAttribute('aSize', this.dustSizeAttr)

    this.dustMat = new THREE.ShaderMaterial({
      uniforms: {
        uDpr: { value: Math.min(window.devicePixelRatio || 1, 1.4) },
        uTime: this.uWingTime,
      },
      vertexShader: /* glsl */ `
        attribute float aAlpha, aSize;
        uniform float uDpr, uTime;
        varying float vAlpha, vPhase;
        void main() {
          vAlpha = aAlpha;
          vPhase = aSize * 13.7 + uTime * 3.2;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp((15.0 * aSize * uDpr) * (0.45 + 0.55 * aAlpha) / max(1.0, -mv.z * 0.35), 2.0, 12.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha, vPhase;
        void main() {
          if (vAlpha <= 0.01) discard;
          vec2 c = gl_PointCoord - 0.5;
          // Delicate 4-point jewelry diamond star + soft atmospheric aura
          float r = length(c) * 2.0;
          if (r > 1.0) discard;
          float star = exp(-abs(c.x) * 18.0 - abs(c.y) * 5.0) + exp(-abs(c.y) * 18.0 - abs(c.x) * 5.0);
          float core = exp(-r * r * 10.0);
          float twinkle = 0.65 + 0.35 * sin(vPhase);
          float spark = clamp(core * 0.72 + star * 0.42, 0.0, 1.0) * smoothstep(1.0, 0.35, r) * vAlpha * twinkle;
          vec3 col = mix(vec3(0.32, 0.72, 0.98), vec3(0.95, 0.98, 1.0), core);
          gl_FragColor = vec4(col * spark, 0.0);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    })
    this.dustPoints = new THREE.Points(dustGeo, this.dustMat)
    this.dustPoints.frustumCulled = false
    this.dustPoints.renderOrder = 4
    this.root.add(this.dustPoints)
    this.disposables.push(dustGeo, this.dustMat)

    this.root.add(this.butterflyGroup)
    this.root.visible = false
  }

  private buildAnatomyGeometry(): void {
    const segPts: THREE.Vector2[] = []
    for (let i = 64; i >= 0; i--) {
      const t = i / 64
      const zPos = 0.305 - t * 0.725
      // Seal head tip (i===0) and tapered abdominal apex (i===64) to clean closed point (zero truncated cylinder cap!)
      const r = i === 0 || i === 64 ? 0.0001 : Math.max(0.002, evalBodyRadius(t))
      segPts.push(new THREE.Vector2(r, zPos))
    }
    const bodyGeo = new THREE.LatheGeometry(segPts, 20)
    bodyGeo.rotateX(Math.PI * 0.5)
    bodyGeo.scale(0.92, 1.04, 1.0)
    bodyGeo.computeVertexNormals()
    const bodyMesh = new THREE.Mesh(bodyGeo, this.bodyMat)
    this.butterflyGroup.add(bodyMesh)
    this.disposables.push(bodyGeo)

    // Thorax Platinum Bezel + 4 Prong Claws + Inlaid Marquee-Cut Royal Sapphire Centerpiece Cabochon
    const bezelGeo = new THREE.TorusGeometry(0.025, 0.0042, 10, 24)
    bezelGeo.rotateX(Math.PI * 0.5)
    bezelGeo.scale(0.66, 1.0, 1.50)
    const bezelMesh = new THREE.Mesh(bezelGeo, this.platinumMat)
    bezelMesh.position.set(0, 0.063, 0.136)
    this.butterflyGroup.add(bezelMesh)

    const prongGeo = new THREE.ConeGeometry(0.0038, 0.011, 5)
    for (const [px, pz] of [
      [-0.013, 0.160],
      [0.013, 0.160],
      [-0.013, 0.112],
      [0.013, 0.112],
    ]) {
      const prong = new THREE.Mesh(prongGeo, this.platinumMat)
      prong.position.set(px, 0.068, pz)
      prong.rotation.z = -Math.sign(px) * 0.32
      this.butterflyGroup.add(prong)
    }

    const gemGeo = new THREE.OctahedronGeometry(0.024, 1)
    gemGeo.scale(0.58, 0.40, 1.40)
    const gemMesh = new THREE.Mesh(gemGeo, this.jewelMat)
    gemMesh.position.set(0, 0.067, 0.136)
    this.butterflyGroup.add(gemMesh)
    this.disposables.push(bezelGeo, gemGeo, prongGeo)

    // Restrained Flattened Chevron Abdominal Clasps (delicate inlaid platinum seams, non-uniform toning)
    const ringGeo = new THREE.TorusGeometry(1, 0.044, 10, 24)
    for (let sIdx = 0; sIdx < 8; sIdx++) {
      const at = (sIdx + 0.6) / 8.8
      const tBody = 0.40 + at * 0.60
      const zR = 0.305 - tBody * 0.725
      const rad = evalBodyRadius(tBody) * 1.012
      const ring = new THREE.Mesh(ringGeo, this.platinumMat)
      ring.position.set(0, 0, zR)
      ring.scale.set(rad * 0.93, rad * 1.05, rad * 0.70)
      this.butterflyGroup.add(ring)
    }
    this.disposables.push(ringGeo)

    // Sculpted Wing-Root Platinum Tegulae Clasp + 4 Miniature Jewel Hinge Nodes + Faceted Compound Eyes
    const eyeGeo = new THREE.IcosahedronGeometry(0.0195, 1)
    const tegGeo = new THREE.SphereGeometry(0.022, 12, 10)
    tegGeo.scale(0.58, 0.48, 2.35)
    const hindTegGeo = new THREE.SphereGeometry(0.016, 10, 8)
    hindTegGeo.scale(0.52, 0.42, 1.90)
    const hingeJewelGeo = new THREE.OctahedronGeometry(0.0078, 1)
    hingeJewelGeo.scale(0.75, 0.65, 1.25)
    for (const s of [-1, 1] as const) {
      const eye = new THREE.Mesh(eyeGeo, this.eyeMat)
      eye.position.set(s * 0.0185, 0.007, 0.275)
      this.butterflyGroup.add(eye)

      const teg = new THREE.Mesh(tegGeo, this.platinumMat)
      teg.position.set(s * 0.036, 0.048, 0.118)
      teg.rotation.y = s * 0.20
      teg.rotation.z = -s * 0.28
      this.butterflyGroup.add(teg)

      const hindTeg = new THREE.Mesh(hindTegGeo, this.platinumMat)
      hindTeg.position.set(s * 0.028, 0.025, 0.018)
      hindTeg.rotation.y = s * 0.36
      hindTeg.rotation.z = -s * 0.22
      this.butterflyGroup.add(hindTeg)

      const foreHingeJewel = new THREE.Mesh(hingeJewelGeo, this.jewelMat)
      foreHingeJewel.position.set(s * 0.040, 0.052, 0.132)
      this.butterflyGroup.add(foreHingeJewel)

      const hindHingeJewel = new THREE.Mesh(hingeJewelGeo, this.jewelMat)
      hindHingeJewel.position.set(s * 0.031, 0.029, 0.026)
      hindHingeJewel.scale.setScalar(0.82)
      this.butterflyGroup.add(hindHingeJewel)
    }

    // Watch-spring Coiled Proboscis tucked neatly beneath head chin (clean silhouette, zero snout wire poke)
    const probCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.012, 0.274),
      new THREE.Vector3(0, -0.034, 0.264),
      new THREE.Vector3(0, -0.040, 0.250),
      new THREE.Vector3(0, -0.030, 0.248),
      new THREE.Vector3(0, -0.024, 0.258),
    ])
    const probGeo = buildTaperedTubeGeometry(probCurve, 16, 6, (t) => lerp(0.0032, 0.0012, t))
    const probMesh = new THREE.Mesh(probGeo, this.platinumMat)
    this.butterflyGroup.add(probMesh)
    this.disposables.push(eyeGeo, tegGeo, hindTegGeo, hingeJewelGeo, probGeo)

    // Sculpted Tapered Antennae with Platinum Ferrules & Sapphire Teardrop Finals
    const tipGemGeo = new THREE.OctahedronGeometry(0.0085, 1)
    tipGemGeo.scale(0.68, 0.68, 1.55)
    const rootCuffGeo = new THREE.CylinderGeometry(0.0052, 0.0042, 0.016, 8)
    rootCuffGeo.rotateX(Math.PI * 0.35)
    this.antennaeGroup.position.set(0, 0.022, 0.294)
    for (const s of [-1, 1] as const) {
      const antCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.010, 0.0, -0.008),
        new THREE.Vector3(s * 0.036, 0.050, 0.111),
        new THREE.Vector3(s * 0.076, 0.103, 0.218),
        new THREE.Vector3(s * 0.104, 0.123, 0.282),
      ])
      const antGeo = buildTaperedTubeGeometry(antCurve, 20, 6, (t) => {
        const club = Math.exp(-Math.pow((t - 0.92) / 0.08, 2)) * 0.0052
        const tipTaper = 1 - smooth(0.95, 1.0, t) * 0.85
        return (0.0026 + club) * tipTaper
      })
      const antMesh = new THREE.Mesh(antGeo, this.bodyMat)
      const rootCuff = new THREE.Mesh(rootCuffGeo, this.platinumMat)
      rootCuff.position.set(s * 0.012, 0.004, 0.008)
      rootCuff.rotation.y = s * 0.25
      const tipGem = new THREE.Mesh(tipGemGeo, this.jewelMat)
      tipGem.position.set(s * 0.104, 0.123, 0.284)
      tipGem.rotation.set(-0.35, s * 0.35, 0)
      this.antennaeGroup.add(antMesh, rootCuff, tipGem)
      this.disposables.push(antGeo)
    }
    this.disposables.push(tipGemGeo, rootCuffGeo)
    this.butterflyGroup.add(this.antennaeGroup)

    // 6 Articulated Heavy-Jewelry Legs with Platinum Knee Ferrules (planted cleanly on stone surface)
    const kneeGeo = new THREE.SphereGeometry(0.0046, 8, 6)
    const legSpecs = [
      { zOrigin: 0.185, kneeX: 0.050, footX: 0.075, reachZ: 0.050, restRotX: 0.04 },
      { zOrigin: 0.135, kneeX: 0.066, footX: 0.095, reachZ: -0.012, restRotX: 0.0 },
      { zOrigin: 0.084, kneeX: 0.058, footX: 0.084, reachZ: -0.070, restRotX: -0.04 },
    ]
    for (const spec of legSpecs) {
      for (const s of [-1, 1] as const) {
        const lGroup = new THREE.Group()
        lGroup.position.set(s * 0.013, -0.020, spec.zOrigin)
        const kneePos = new THREE.Vector3(s * spec.kneeX, -0.014, spec.reachZ * 0.36)
        const legCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          kneePos,
          new THREE.Vector3(s * spec.footX * 0.92, -0.082, spec.reachZ * 0.78),
          new THREE.Vector3(s * (spec.footX + 0.008), -0.108, spec.reachZ + 0.014),
        ])
        const legGeo = buildTaperedTubeGeometry(legCurve, 14, 6, (t) => lerp(0.0048, 0.0018, t))
        const legMesh = new THREE.Mesh(legGeo, this.bodyMat)
        const kneeJoint = new THREE.Mesh(kneeGeo, this.platinumMat)
        kneeJoint.position.copy(kneePos)
        lGroup.add(legMesh, kneeJoint)
        this.disposables.push(legGeo)
        this.butterflyGroup.add(lGroup)
        this.legPairs.push({ group: lGroup, restRotX: spec.restRotX, side: s })
      }
    }
    this.disposables.push(kneeGeo)
  }

  private evalFlightU(portalP: number): number {
    // Uninterrupted progressive acceleration from p=0 -> p=0.43 (impact u=0.50), then graceful high-speed sweep out
    if (portalP <= 0.43) {
      const t1 = clamp(portalP / 0.43)
      return 0.5 * (0.28 * t1 + 0.72 * Math.pow(t1, 1.80))
    }
    const t2 = clamp((portalP - 0.43) / 0.47)
    return 0.5 + 0.5 * (1 - Math.pow(1 - t2, 1.28))
  }

  public update(
    portalP: number,
    time: number,
    viewportAspect: number,
    reducedMotion: boolean,
    diagClay: boolean,
  ): ButterflyFrameOutput {
    const p = clamp(portalP)
    this.uWingTime.value = reducedMotion ? 0 : time
    this.uWingClay.value = diagClay ? 1 : 0

    if (diagClay) {
      this.bodyMat.color.set('#585b62')
      this.skeletonMat.color.set('#52565f')
      this.skeletonMat.emissiveIntensity = 0
      this.platinumMat.color.set('#93969d')
      this.platinumMat.emissiveIntensity = 0
      this.jewelMat.color.set('#6f737c')
      this.jewelMat.emissiveIntensity = 0
      this.eyeMat.color.set('#3d4046')
      this.eyeMat.emissiveIntensity = 0
    } else {
      this.bodyMat.color.set('#ffffff')
      this.skeletonMat.color.set('#0b1222')
      this.skeletonMat.emissiveIntensity = 0.14
      this.platinumMat.color.set('#94b0d8')
      this.platinumMat.emissiveIntensity = 0.06
      this.jewelMat.color.set('#0e4ed4')
      this.jewelMat.emissiveIntensity = 0.28 + clamp(this.uWingCharge.value) * 0.45
      this.eyeMat.color.set('#050d26')
      this.eyeMat.emissiveIntensity = 0.26
    }

    const uCurve = this.evalFlightU(p)
    const slashProgress = smooth(0.32, 0.56, p)
    const vanish = 1 - smooth(0.74, 0.88, p)

    this.uWingFade.value = vanish
    this.uWingCharge.value = (smooth(0.02, 0.20, p) * 0.72 + bump(0.20, 0.43, 0.58, p) * 1.15) * vanish
    this.butterflyGroup.visible = vanish > 0.02

    const portraitScale = viewportAspect < 0.85 ? lerp(0.84, 1.0, smooth(0.45, 0.85, viewportAspect)) : 1.0
    const flightScale = (1 - smooth(0.66, 0.88, p) * 0.58) * portraitScale
    this.butterflyGroup.scale.setScalar(Math.max(1e-4, flightScale * vanish))

    // Single uninterrupted aerial swoop along spline (zero stationary perch stall)
    this.flightSpline.getPoint(uCurve, this._tmpPos)
    this.flightSpline.getPoint(Math.max(0, uCurve - 0.015), this._tmpPrev)
    this.flightSpline.getPoint(Math.min(1, uCurve + 0.015), this._tmpNext)
    this._dirVec.subVectors(this._tmpNext, this._tmpPrev)
    if (this._dirVec.lengthSq() > 1e-8) this._dirVec.normalize()
    else this._dirVec.set(0.82, 0.48, -0.22).normalize()

    const powerBeat = Math.sin(clamp(p / 0.44) * Math.PI * 2.15 + 0.45)
    const cruiseBeat = Math.sin((p - 0.36) * 24.0 + (reducedMotion ? 0 : time * 1.4))
    const beatWave = lerp(powerBeat, cruiseBeat, smooth(0.40, 0.55, p))
    const foreFlap = beatWave * 0.70 + 0.34
    const hindFlap = foreFlap * 0.90 - 0.05
    const flapVel = Math.cos(clamp(p / 0.44) * Math.PI * 2.15 + 0.45)

    // Dynamic oblique bank starting immediately so wings display translucent facets from left entrance -> center tear
    const climbShowRoll = lerp(0.22, 0.56, smooth(0.02, 0.44, p)) + bump(0.36, 0.44, 0.60, p) * 0.34
    const heave = -beatWave * 0.024 * (1 - smooth(0.7, 0.9, p))

    this.butterflyGroup.position.copy(this._tmpPos)
    this.butterflyGroup.position.y += heave
    this._lookMat.lookAt(this._dirVec, this._zero, this._upVec)
    this.butterflyGroup.quaternion.setFromRotationMatrix(this._lookMat)
    this.butterflyGroup.rotateZ(climbShowRoll)

    for (const w of this.wingSpecs) {
      w.uniforms.uFlap.value = w.isFore ? foreFlap : hindFlap
      w.uniforms.uLag.value = -flapVel * 0.22
      w.uniforms.uTwist.value = flapVel * (w.isFore ? 0.16 : 0.11)
    }
    // Aerodynamic flight tuck: keep legs neatly folded cleanly underneath thorax throughout flight
    for (const leg of this.legPairs) {
      leg.group.rotation.x = -1.25
      leg.group.scale.setScalar(0.18)
      leg.group.visible = false
    }

    this.antennaeGroup.rotation.x = -0.14 * smooth(0.05, 0.40, p)
    this.perchGroup.visible = false

    // Continuous smooth camera pull starting immediately at p = 0.02 matching the bottom-left -> center diagonal angle
    const camPull = smoothQuintic(clamp((p - 0.02) / 0.44))
    const portraitBias = viewportAspect < 0.85 ? smooth(0.45, 0.85, viewportAspect) : 1.0
    const aspectPull = viewportAspect < 1.0 ? lerp(1.0, 1.56, clamp((1 - viewportAspect) / 0.55)) : 1.0
    const leftFocusX = this.perchAnchor.x + lerp(0.12, 0.36, portraitBias)
    const leftFocusY = this.perchAnchor.y + lerp(0.16, 0.24, portraitBias)
    const impactTargetX = 0.0
    const impactTargetY = 0.08
    this._out.cameraTargetWorld.set(
      lerp(leftFocusX, impactTargetX, camPull),
      lerp(leftFocusY, impactTargetY, camPull),
      lerp(0.28, 0.22, camPull),
    )
    this._out.cameraPosWorld.set(
      lerp(this.perchAnchor.x + lerp(0.08, -0.14, portraitBias), -0.20, camPull),
      lerp(this.perchAnchor.y + 0.44, 0.34, camPull),
      lerp(4.08 * aspectPull, 5.85 * aspectPull, camPull),
    )
    this._out.cameraFov = lerp(34, 38, camPull)

    // Disable flat 3D ribbon wake ahead of butterfly head; crisp lensMat space tear + dustPoints provide clean visual wake
    this.slashRibbon.visible = false

    const dustEnv = bump(0.03, 0.45, 0.92, p) * (diagClay ? 0 : 1)
    this.dustPoints.visible = dustEnv > 0.01
    if (this.dustPoints.visible) {
      const pArr = this.dustPosAttr.array as Float32Array
      const aArr = this.dustAlphaAttr.array as Float32Array
      const driftTime = reducedMotion ? 0 : time * 0.65
      const burstSpread = 0.30 + smooth(0.20, 0.78, p) * 1.45
      for (let i = 0; i < this.dustCount; i++) {
        const sd = this.dustBaseSeeds[i]
        const u = clamp(uCurve - sd.uOff * 0.48)
        this.flightSpline.getPoint(u, this._curveP)
        const billow = ((1 - smooth(0.0, 0.25, u)) * 0.25 + sd.uOff * 1.25) * burstSpread
        pArr[i * 3] = this._curveP.x + sd.xSpread * billow + Math.sin(driftTime + sd.phase) * 0.04
        pArr[i * 3 + 1] = this._curveP.y + sd.ySpread * billow + Math.cos(driftTime * 0.8 + sd.phase) * 0.04
        pArr[i * 3 + 2] = this._curveP.z + sd.zSpread * billow
        aArr[i] = u > 0.002 ? dustEnv * (1 - sd.uOff * 0.58) : 0
      }
      this.dustPosAttr.needsUpdate = true
      this.dustAlphaAttr.needsUpdate = true
    }

    this.butterflyGroup.updateMatrixWorld(true)
    this.foreTipMarker.getWorldPosition(this._out.pierceTipWorld)
    this._out.slashTailWorld.copy(this.launchEntry).add(new THREE.Vector3(-0.25, -0.14, 0.0))
    this._out.slashHeadWorld.copy(this.exitApex)
    this._out.slashProgress = slashProgress
    this._out.impactImpulse = reducedMotion ? 0 : bump(0.39, 0.43, 0.49, p)
    return this._out
  }

  public setWarmAllVisible(on: boolean): void {
    this.root.visible = on
    this.butterflyGroup.visible = on
    this.perchGroup.visible = false
    this.slashRibbon.visible = false
    this.dustPoints.visible = on
    for (const leg of this.legPairs) leg.group.visible = false
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose()
    this.disposables = []
  }
}
