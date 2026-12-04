import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/**
 * Celestial Monarch — Living Sapphire High Jewelry (Hero Asset V3 · Round 3)
 *
 * - Swept organic C^1 Monarch Forewing & Orbicular Scalloped Hindwing (smooth convex outer termen & soft tornus blend).
 * - Biological Discal Cell + bifurcating primary veins + sub-marginal arcades with TRUE vein-locked per-cell IDs (zero cross-striping).
 * - Deep calibrated Sapphire optical absorption (Abyssal root -> Royal Sapphire -> Glacier halo) + HDR specular knee preventing white washout.
 * - Single InstancedMesh soft 4-ray diffraction stars + merged static body/platinum/jewel anatomy (ultra-low draw calls).
 */

const TAU = Math.PI * 2
const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a || 1))
  return t * t * (3 - 2 * t)
}
const smoothQuintic = (t: number) => {
  const c = clamp(t)
  return c * c * c * (c * (c * 6 - 15) + 10)
}
const bump = (a: number, peak: number, b: number, x: number) =>
  x <= peak ? smooth(a, peak, x) : 1 - smooth(peak, b, x)

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123
  return s - Math.floor(s)
}

function valueNoise2(x: number, y: number): number {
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

/* ---------------- Swept Teardrop Monarch Coons-Patch Silhouettes ---------------- */

interface Vec2 {
  x: number
  z: number
}

function evalCubic2(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): [number, number] {
  const mt = 1 - t
  const w0 = mt * mt * mt
  const w1 = 3 * mt * mt * t
  const w2 = 3 * mt * t * t
  const w3 = t * t * t
  return [
    w0 * p0.x + w1 * p1.x + w2 * p2.x + w3 * p3.x,
    w0 * p0.z + w1 * p1.z + w2 * p2.z + w3 * p3.z,
  ]
}

function evalForeEdgeCosta(u: number): [number, number] {
  // Smooth rising bow sweeping gracefully back to a rounded monarch apex (0.94, +0.35)
  return evalCubic2(
    { x: 0.022, z: 0.044 },
    { x: 0.34, z: 0.30 },
    { x: 0.74, z: 0.45 },
    { x: 0.94, z: 0.35 },
    u,
  )
}

function evalForeEdgeDorsum(u: number): [number, number] {
  // Convex soft inner curve transitioning tangent-smoothly into rounded Tornus at (0.56, -0.20)
  return evalCubic2(
    { x: 0.022, z: -0.040 },
    { x: 0.22, z: -0.095 },
    { x: 0.42, z: -0.175 },
    { x: 0.56, z: -0.20 },
    u,
  )
}

function evalForeEdgeTermen(v: number): [number, number] {
  // Rounded convex outer edge (Tornus (0.56,-0.20) -> Apex (0.94, 0.35)), zero angular trapezoid step!
  const [bx, bz] = evalCubic2(
    { x: 0.56, z: -0.20 },
    { x: 0.80, z: -0.145 },
    { x: 0.96, z: 0.13 },
    { x: 0.94, z: 0.35 },
    v,
  )
  const env = Math.pow(Math.sin(v * Math.PI), 0.92) * (1 - smooth(0.72, 1.0, v))
  const lobe = Math.sin(v * Math.PI * 6.0) * 0.0042 * env
  return [bx + lobe * 0.84, bz - lobe * 0.34]
}

function evalHindEdgeCosta(u: number): [number, number] {
  return evalCubic2(
    { x: 0.020, z: 0.022 },
    { x: 0.19, z: 0.032 },
    { x: 0.38, z: -0.040 },
    { x: 0.53, z: -0.175 },
    u,
  )
}

function evalHindEdgeDorsum(u: number): [number, number] {
  return evalCubic2(
    { x: 0.020, z: -0.048 },
    { x: 0.055, z: -0.18 },
    { x: 0.088, z: -0.31 },
    { x: 0.125, z: -0.405 },
    u,
  )
}

function evalHindEdgeTermen(v: number): [number, number] {
  // Smooth oval hindwing margin with lyrical scalloped waves + delicate tail-tip wave at v ~ 0.30
  const [bx, bz] = evalCubic2(
    { x: 0.125, z: -0.405 },
    { x: 0.34, z: -0.485 },
    { x: 0.57, z: -0.355 },
    { x: 0.53, z: -0.175 },
    v,
  )
  const env = Math.pow(Math.sin(v * Math.PI), 0.88)
  const scallop = Math.sin(v * Math.PI * 5.0) * 0.0085 * env
  const tailLobe = Math.exp(-Math.pow((v - 0.30) / 0.10, 2)) * 0.032
  return [bx + scallop * 0.68 + tailLobe * 0.32, bz - scallop * 0.65 - tailLobe * 0.90]
}

function evalEdgeRoot(v: number, isFore: boolean): [number, number] {
  const zTop = isFore ? 0.044 : 0.022
  const zBot = isFore ? -0.040 : -0.048
  const xBase = isFore ? 0.022 : 0.020
  return [xBase + Math.sin(v * Math.PI) * 0.003 * (isFore ? 1 : 0.5), lerp(zBot, zTop, v)]
}

export function evalMonarchWingPoint(
  u: number,
  v: number,
  isFore: boolean,
  sideSign: 1 | -1,
  out: THREE.Vector3,
): THREE.Vector3 {
  const edgeDorsum = isFore ? evalForeEdgeDorsum : evalHindEdgeDorsum
  const edgeCosta = isFore ? evalForeEdgeCosta : evalHindEdgeCosta
  const edgeTermen = isFore ? evalForeEdgeTermen : evalHindEdgeTermen

  const [bx0, bz0] = edgeDorsum(u)
  const [bx1, bz1] = edgeCosta(u)
  const [ax0, az0] = evalEdgeRoot(v, isFore)
  const [ax1, az1] = edgeTermen(v)

  const [c00x, c00z] = evalEdgeRoot(0, isFore)
  const [c10x, c10z] = edgeDorsum(1)
  const [c01x, c01z] = evalEdgeRoot(1, isFore)
  const [c11x, c11z] = edgeCosta(1)

  const linX = lerp(lerp(c00x, c10x, u), lerp(c01x, c11x, u), v)
  const linZ = lerp(lerp(c00z, c10z, u), lerp(c01z, c11z, u), v)

  const px = lerp(ax0, ax1, u) + lerp(bx0, bx1, v) - linX
  const pz = lerp(az0, az1, u) + lerp(bz0, bz1, v) - linZ

  const spanArch = Math.sin(u * Math.PI * 0.85) * (isFore ? 0.024 : 0.014)
  const camber = Math.sin(v * Math.PI) * (isFore ? 0.011 : 0.007) * (1 - u * 0.45)
  const apexTurnUp = isFore ? Math.pow(u, 2.2) * smooth(0.45, 1.0, v) * 0.018 : -Math.pow(u, 1.9) * 0.010
  const twistOffset = isFore ? Math.sin(u * Math.PI * 0.65) * (v - 0.5) * -0.016 : 0
  return out.set(sideSign * px, spanArch + camber + apexTurnUp + twistOffset, pz)
}

/* ---------------- Hairline Organic Venation + Vein-Locked Cell Partitioning ---------------- */

interface VeinSegment {
  pts: Array<[number, number]>
  widthBase: number
  widthTip: number
  isPrimary3D: boolean
}

function evalVeinPoly(pts: Array<[number, number]>, t: number): [number, number] {
  if (pts.length === 2) {
    return [lerp(pts[0][0], pts[1][0], t), lerp(pts[0][1], pts[1][1], t)]
  }
  const scaled = clamp(t) * (pts.length - 1)
  const idx = Math.min(pts.length - 2, Math.floor(scaled))
  const lt = scaled - idx
  const pPrev = pts[Math.max(0, idx - 1)]
  const pA = pts[idx]
  const pB = pts[idx + 1]
  const pNext = pts[Math.min(pts.length - 1, idx + 2)]
  const lt2 = lt * lt
  const lt3 = lt2 * lt
  const cr = (a: number, b: number, c: number, d: number) =>
    0.5 * ((2 * b) + (-a + c) * lt + (2 * a - 5 * b + 4 * c - d) * lt2 + (-a + 3 * b - 3 * c + d) * lt3)
  return [cr(pPrev[0], pA[0], pB[0], pNext[0]), cr(pPrev[1], pA[1], pB[1], pNext[1])]
}

/** Smooth monotonic boundary curve `v = f(u)` dividing each distal cell strictly along true veins! */
function getVeinLockedSectorBoundaries(isFore: boolean): Array<(u: number) => number> {
  if (isFore) {
    return [
      (u) => lerp(0.03, 0.025, u),
      (u) => lerp(0.24, 0.078, Math.pow(u, 0.85)),
      (u) => lerp(0.35, 0.165, Math.pow(u, 0.90)),
      (u) => lerp(0.41, 0.275, clamp((u - 0.44) / 0.56)),
      (u) => lerp(0.505, 0.395, clamp((u - 0.46) / 0.54)),
      (u) => lerp(0.605, 0.515, clamp((u - 0.46) / 0.54)),
      (u) => lerp(0.695, 0.635, clamp((u - 0.44) / 0.56)),
      (u) => lerp(0.70, 0.76, clamp((u - 0.65) / 0.35)),
      (u) => lerp(0.71, 0.86, clamp((u - 0.38) / 0.62)),
      (u) => lerp(0.72, 0.945, clamp((u - 0.26) / 0.74)),
    ]
  }
  return [
    (u) => lerp(0.04, 0.045, u),
    (u) => lerp(0.28, 0.175, Math.pow(u, 0.88)),
    (u) => lerp(0.38, 0.325, clamp((u - 0.38) / 0.62)),
    (u) => lerp(0.45, 0.44, clamp((u - 0.42) / 0.58)),
    (u) => lerp(0.56, 0.585, clamp((u - 0.43) / 0.57)),
    (u) => lerp(0.65, 0.74, clamp((u - 0.41) / 0.59)),
    (u) => lerp(0.70, 0.885, clamp((u - 0.22) / 0.78)),
  ]
}

const FORE_SECTOR_CURVES = getVeinLockedSectorBoundaries(true)
const HIND_SECTOR_CURVES = getVeinLockedSectorBoundaries(false)

function buildVenationGraph(isFore: boolean): VeinSegment[] {
  if (isFore) {
    return [
      { pts: [[0.0, 0.96], [0.35, 0.975], [0.72, 0.985], [0.99, 0.98]], widthBase: 0.011, widthTip: 0.004, isPrimary3D: true },
      { pts: [[0.0, 0.03], [0.30, 0.022], [0.68, 0.022], [0.94, 0.028]], widthBase: 0.0075, widthTip: 0.0028, isPrimary3D: true },
      { pts: [[0.992, 0.03], [0.993, 0.35], [0.993, 0.68], [0.99, 0.975]], widthBase: 0.0032, widthTip: 0.0032, isPrimary3D: true },

      // Closed DISCAL CELL
      { pts: [[0.0, 0.60], [0.16, 0.68], [0.32, 0.72], [0.46, 0.69]], widthBase: 0.0085, widthTip: 0.0048, isPrimary3D: true },
      { pts: [[0.0, 0.38], [0.15, 0.34], [0.29, 0.33], [0.42, 0.36]], widthBase: 0.0082, widthTip: 0.0045, isPrimary3D: true },
      { pts: [[0.46, 0.69], [0.50, 0.58], [0.48, 0.46], [0.42, 0.36]], widthBase: 0.0046, widthTip: 0.0042, isPrimary3D: true },

      // Primary branches originating from Discal Cell perimeter & stems
      { pts: [[0.28, 0.715], [0.52, 0.84], [0.74, 0.91], [0.96, 0.945]], widthBase: 0.0056, widthTip: 0.0020, isPrimary3D: true },
      { pts: [[0.39, 0.708], [0.62, 0.80], [0.82, 0.85], [0.985, 0.86]], widthBase: 0.0056, widthTip: 0.0020, isPrimary3D: true },
      { pts: [[0.46, 0.69], [0.58, 0.695], [0.69, 0.70]], widthBase: 0.0056, widthTip: 0.0040, isPrimary3D: true },
      { pts: [[0.68, 0.70], [0.84, 0.74], [0.988, 0.76]], widthBase: 0.0042, widthTip: 0.0020, isPrimary3D: true },
      { pts: [[0.68, 0.70], [0.84, 0.655], [0.992, 0.635]], widthBase: 0.0042, widthTip: 0.0020, isPrimary3D: true },
      { pts: [[0.485, 0.605], [0.68, 0.56], [0.86, 0.535], [0.992, 0.515]], widthBase: 0.0048, widthTip: 0.0020, isPrimary3D: true },
      { pts: [[0.488, 0.505], [0.68, 0.455], [0.86, 0.42], [0.992, 0.395]], widthBase: 0.0048, widthTip: 0.0020, isPrimary3D: true },
      { pts: [[0.455, 0.405], [0.66, 0.35], [0.85, 0.305], [0.992, 0.275]], widthBase: 0.0048, widthTip: 0.0020, isPrimary3D: true },
      { pts: [[0.42, 0.36], [0.64, 0.27], [0.84, 0.205], [0.99, 0.165]], widthBase: 0.0052, widthTip: 0.0022, isPrimary3D: true },
      { pts: [[0.24, 0.335], [0.48, 0.22], [0.74, 0.125], [0.97, 0.078]], widthBase: 0.0052, widthTip: 0.0022, isPrimary3D: true },

      // Secondary Sub-marginal Arcades (wide enough for crisp bilinear anti-aliased lace without dotted sampling)
      { pts: [[0.85, 0.855], [0.82, 0.79], [0.85, 0.738]], widthBase: 0.0044, widthTip: 0.0044, isPrimary3D: false },
      { pts: [[0.86, 0.742], [0.835, 0.69], [0.865, 0.65]], widthBase: 0.0044, widthTip: 0.0044, isPrimary3D: false },
      { pts: [[0.865, 0.65], [0.84, 0.59], [0.865, 0.535]], widthBase: 0.0044, widthTip: 0.0044, isPrimary3D: false },
      { pts: [[0.865, 0.535], [0.835, 0.475], [0.865, 0.42]], widthBase: 0.0044, widthTip: 0.0044, isPrimary3D: false },
      { pts: [[0.865, 0.42], [0.83, 0.36], [0.855, 0.305]], widthBase: 0.0044, widthTip: 0.0044, isPrimary3D: false },
      { pts: [[0.855, 0.305], [0.82, 0.25], [0.845, 0.205]], widthBase: 0.0044, widthTip: 0.0044, isPrimary3D: false },
      { pts: [[0.845, 0.205], [0.80, 0.15], [0.825, 0.105]], widthBase: 0.0044, widthTip: 0.0044, isPrimary3D: false },
    ]
  }

  return [
    { pts: [[0.0, 0.94], [0.35, 0.96], [0.72, 0.97], [0.985, 0.96]], widthBase: 0.009, widthTip: 0.0034, isPrimary3D: true },
    { pts: [[0.0, 0.04], [0.32, 0.035], [0.68, 0.038], [0.94, 0.045]], widthBase: 0.007, widthTip: 0.0025, isPrimary3D: true },
    { pts: [[0.992, 0.045], [0.993, 0.35], [0.993, 0.68], [0.988, 0.96]], widthBase: 0.0030, widthTip: 0.0030, isPrimary3D: true },

    { pts: [[0.0, 0.62], [0.15, 0.69], [0.30, 0.70], [0.43, 0.65]], widthBase: 0.008, widthTip: 0.0042, isPrimary3D: true },
    { pts: [[0.0, 0.40], [0.14, 0.35], [0.28, 0.35], [0.40, 0.38]], widthBase: 0.0076, widthTip: 0.0040, isPrimary3D: true },
    { pts: [[0.43, 0.65], [0.46, 0.52], [0.44, 0.43], [0.40, 0.38]], widthBase: 0.0045, widthTip: 0.0040, isPrimary3D: true },

    { pts: [[0.22, 0.695], [0.54, 0.81], [0.80, 0.875], [0.985, 0.885]], widthBase: 0.0052, widthTip: 0.0020, isPrimary3D: true },
    { pts: [[0.43, 0.65], [0.66, 0.715], [0.85, 0.745], [0.99, 0.74]], widthBase: 0.0048, widthTip: 0.0020, isPrimary3D: true },
    { pts: [[0.455, 0.56], [0.68, 0.595], [0.86, 0.60], [0.99, 0.585]], widthBase: 0.0048, widthTip: 0.0020, isPrimary3D: true },
    { pts: [[0.45, 0.45], [0.67, 0.455], [0.85, 0.45], [0.99, 0.44]], widthBase: 0.0048, widthTip: 0.0020, isPrimary3D: true },
    { pts: [[0.40, 0.38], [0.64, 0.35], [0.84, 0.335], [0.99, 0.325]], widthBase: 0.0054, widthTip: 0.0024, isPrimary3D: true },
    { pts: [[0.23, 0.35], [0.50, 0.24], [0.76, 0.195], [0.98, 0.175]], widthBase: 0.0048, widthTip: 0.0020, isPrimary3D: true },

    { pts: [[0.84, 0.88], [0.81, 0.81], [0.84, 0.745]], widthBase: 0.0044, widthTip: 0.0044, isPrimary3D: false },
    { pts: [[0.84, 0.745], [0.81, 0.67], [0.84, 0.60]], widthBase: 0.0044, widthTip: 0.0044, isPrimary3D: false },
    { pts: [[0.84, 0.60], [0.81, 0.52], [0.84, 0.45]], widthBase: 0.0044, widthTip: 0.0044, isPrimary3D: false },
    { pts: [[0.84, 0.45], [0.81, 0.39], [0.84, 0.335]], widthBase: 0.0044, widthTip: 0.0044, isPrimary3D: false },
    { pts: [[0.84, 0.335], [0.80, 0.26], [0.83, 0.20]], widthBase: 0.0044, widthTip: 0.0044, isPrimary3D: false },
  ]
}

const FORE_VEINS = buildVenationGraph(true)
const HIND_VEINS = buildVenationGraph(false)

interface MicroSegment {
  u0: number
  v0: number
  u1: number
  v1: number
  du: number
  dv: number
  invL2: number
  w0: number
  w1: number
  primaryWeight: number
}

interface WingSpatialIndex {
  gridRes: number
  cells: Array<MicroSegment[]>
}

function buildSpatialVeinIndex(segments: VeinSegment[]): WingSpatialIndex {
  const gridRes = 16
  const cells: Array<MicroSegment[]> = Array.from({ length: gridRes * gridRes }, () => [])

  for (const seg of segments) {
    const steps = seg.pts.length <= 2 ? 10 : 18
    const pw = seg.isPrimary3D ? 1.0 : 0.72
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps
      const t1 = (i + 1) / steps
      const [u0, v0] = evalVeinPoly(seg.pts, t0)
      const [u1, v1] = evalVeinPoly(seg.pts, t1)
      const w0 = lerp(seg.widthBase, seg.widthTip, Math.pow(t0, 0.85))
      const w1 = lerp(seg.widthBase, seg.widthTip, Math.pow(t1, 0.85))
      const du = u1 - u0
      const dv = v1 - v0
      const l2 = du * du + dv * dv
      const micro: MicroSegment = {
        u0,
        v0,
        u1,
        v1,
        du,
        dv,
        invL2: l2 > 1e-10 ? 1 / l2 : 0,
        w0,
        w1,
        primaryWeight: pw,
      }
      const pad = 0.036
      const gxMin = Math.max(0, Math.floor((Math.min(u0, u1) - pad) * gridRes))
      const gxMax = Math.min(gridRes - 1, Math.floor((Math.max(u0, u1) + pad) * gridRes))
      const gyMin = Math.max(0, Math.floor((Math.min(v0, v1) - pad) * gridRes))
      const gyMax = Math.min(gridRes - 1, Math.floor((Math.max(v0, v1) + pad) * gridRes))
      for (let gy = gyMin; gy <= gyMax; gy++) {
        for (let gx = gxMin; gx <= gxMax; gx++) {
          cells[gy * gridRes + gx].push(micro)
        }
      }
    }
  }
  return { gridRes, cells }
}

const FORE_GRID = buildSpatialVeinIndex(FORE_VEINS)
const HIND_GRID = buildSpatialVeinIndex(HIND_VEINS)

function evalVeinAndCellFieldsFast(
  u: number,
  v: number,
  isFore: boolean,
): { veinIntensity: number; cellId: number; cellEdgeDist: number; thickness: number } {
  const index = isFore ? FORE_GRID : HIND_GRID
  const gx = Math.min(index.gridRes - 1, Math.max(0, (u * index.gridRes) | 0))
  const gy = Math.min(index.gridRes - 1, Math.max(0, (v * index.gridRes) | 0))
  const list = index.cells[gy * index.gridRes + gx]

  let minNormDist = 10.0
  let veinIntensity = 0.0

  for (let i = 0; i < list.length; i++) {
    const m = list[i]
    const t = m.invL2 > 0 ? clamp(((u - m.u0) * m.du + (v - m.v0) * m.dv) * m.invL2) : 0
    const cu = m.u0 + m.du * t
    const cv = m.v0 + m.dv * t
    const w = m.w0 + (m.w1 - m.w0) * t
    const d = Math.hypot((u - cu) * 1.15, v - cv)
    const nd = d / (w > 0.0016 ? w : 0.0016)
    if (nd < minNormDist) minNormDist = nd
    if (nd < 2.1) {
      const ridge = Math.exp(-nd * nd * 1.35) * m.primaryWeight
      if (ridge > veinIntensity) veinIntensity = ridge
    }
  }

  // Exact vein-locked Discal Cell + curved sector partition (zero off-vein boundary offset!)
  const discTopV = lerp(0.60, 0.72, smooth(0.0, 0.36, u)) - smooth(0.32, 0.46, u) * 0.03
  const discBotV = lerp(0.38, 0.33, smooth(0.0, 0.30, u)) + smooth(0.28, 0.42, u) * 0.03
  const discSpanT = clamp((v - discBotV) / Math.max(0.05, discTopV - discBotV))
  const discOuterU = (isFore ? 0.42 : 0.395) + Math.sin(discSpanT * Math.PI) * (isFore ? 0.075 : 0.062)
  const inDiscal =
    (1 - smooth(discOuterU - 0.012, discOuterU + 0.010, u)) *
    smooth(discBotV - 0.012, discBotV + 0.012, v) *
    (1 - smooth(discTopV - 0.012, discTopV + 0.012, v))

  const curves = isFore ? FORE_SECTOR_CURVES : HIND_SECTOR_CURVES
  let sectorIdx = 0
  for (let c = 0; c < curves.length; c++) {
    if (v >= curves[c](u)) sectorIdx = c + 1
  }

  const subMarginalT = smooth(0.825, 0.855, u)
  const rawCellHash =
    inDiscal > 0.5
      ? 0.22
      : lerp(
          0.26 + (((sectorIdx + (isFore ? 1 : 3)) * 0.271) % 0.56),
          0.42 + (((sectorIdx + 2) * 0.193) % 0.46),
          subMarginalT * 0.65,
        )

  const cellEdgeDist = clamp((minNormDist - 0.9) * 0.25, 0, 1)
  const rootThick = Math.exp(-u * 3.8) * 0.86
  const discalRich = inDiscal * 0.16
  const veinThick = veinIntensity * lerp(0.34, 0.10, u)
  const distalMembrane = Math.pow(Math.max(0, 1 - u * 0.90), 1.9) * 0.10
  const thickness = clamp(rootThick + discalRich + veinThick + distalMembrane, 0.04, 1.0)

  return {
    veinIntensity: clamp(veinIntensity),
    cellId: clamp(rawCellHash),
    cellEdgeDist,
    thickness,
  }
}

/* ---------------- Wing Surface Mesh + Hairline 3D Skeleton ---------------- */

function buildMonarchWingMembraneGeometry(
  isFore: boolean,
  sideSign: 1 | -1,
  segU = 40,
  segV = 32,
): THREE.BufferGeometry {
  const cols = segU + 1
  const rows = segV + 1
  const vertCount = cols * rows
  const positions = new Float32Array(vertCount * 3)
  const uvs = new Float32Array(vertCount * 2)
  const indices: number[] = []

  const p0 = new THREE.Vector3()
  const pU = new THREE.Vector3()
  const pV = new THREE.Vector3()
  const dU = new THREE.Vector3()
  const dV = new THREE.Vector3()
  const nrm = new THREE.Vector3()
  const eps = 0.004

  for (let iu = 0; iu < cols; iu++) {
    const tu = iu / segU
    const u = tu < 0.7 ? tu : 0.7 + Math.pow((tu - 0.7) / 0.3, 0.92) * 0.3
    for (let iv = 0; iv < rows; iv++) {
      const v = iv / segV
      const idx = iu * rows + iv

      evalMonarchWingPoint(u, v, isFore, sideSign, p0)
      const su = u > 0.985 ? -eps : eps
      const sv = v > 0.985 ? -eps : eps
      evalMonarchWingPoint(u + su, v, isFore, sideSign, pU)
      evalMonarchWingPoint(u, v + sv, isFore, sideSign, pV)
      dU.subVectors(pU, p0).multiplyScalar(Math.sign(su))
      dV.subVectors(pV, p0).multiplyScalar(Math.sign(sv))
      if (sideSign > 0) nrm.crossVectors(dV, dU)
      else nrm.crossVectors(dU, dV)
      if (nrm.lengthSq() > 1e-10) nrm.normalize()
      else nrm.set(0, 1, 0)

      const fields = evalVeinAndCellFieldsFast(u, v, isFore)
      const cellPillow = fields.cellEdgeDist * (1 - fields.veinIntensity) * 0.0009 * Math.sin(clamp(u) * Math.PI * 0.96)
      positions[idx * 3] = p0.x + nrm.x * cellPillow
      positions[idx * 3 + 1] = p0.y + nrm.y * cellPillow
      positions[idx * 3 + 2] = p0.z + nrm.z * cellPillow
      uvs[idx * 2] = u
      uvs[idx * 2 + 1] = v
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
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function buildMonarchSkeletonGeometry(isFore: boolean, sideSign: 1 | -1, lowTier: boolean): THREE.BufferGeometry {
  const veins = (isFore ? FORE_VEINS : HIND_VEINS).filter((s) => s.isPrimary3D)
  const posList: number[] = []
  const uvList: number[] = []
  const idxList: number[] = []

  const radSegs = lowTier ? 5 : 6
  let vBase = 0

  const p0 = new THREE.Vector3()
  const pNext = new THREE.Vector3()
  const pSurfU = new THREE.Vector3()
  const pSurfV = new THREE.Vector3()
  const tang = new THREE.Vector3()
  const surfNrm = new THREE.Vector3()
  const binorm = new THREE.Vector3()

  for (const seg of veins) {
    const steps = seg.pts.length <= 2 ? (lowTier ? 12 : 16) : lowTier ? 18 : 26
    const rows = steps + 1
    const cols = radSegs + 1

    for (let i = 0; i < rows; i++) {
      const t = i / steps
      const [u, v] = evalVeinPoly(seg.pts, t)
      const [u2, v2] = evalVeinPoly(seg.pts, t >= 0.99 ? t - 0.02 : Math.min(1, t + 0.02))

      evalMonarchWingPoint(u, v, isFore, sideSign, p0)
      evalMonarchWingPoint(u2, v2, isFore, sideSign, pNext)
      if (t >= 0.99) tang.subVectors(p0, pNext)
      else tang.subVectors(pNext, p0)
      if (tang.lengthSq() > 1e-10) tang.normalize()
      else tang.set(sideSign, 0, 0)

      const eps = 0.005
      const du = u > 0.98 ? -eps : eps
      const dv = v > 0.98 ? -eps : eps
      evalMonarchWingPoint(u + du, v, isFore, sideSign, pSurfU)
      evalMonarchWingPoint(u, v + dv, isFore, sideSign, pSurfV)
      pSurfU.sub(p0).multiplyScalar(Math.sign(du))
      pSurfV.sub(p0).multiplyScalar(Math.sign(dv))
      if (sideSign > 0) surfNrm.crossVectors(pSurfV, pSurfU)
      else surfNrm.crossVectors(pSurfU, pSurfV)
      if (surfNrm.lengthSq() > 1e-10) surfNrm.normalize()
      else surfNrm.set(0, 1, 0)

      binorm.crossVectors(tang, surfNrm).normalize()

      const worldRadiusBase = lerp(seg.widthBase * 0.21, seg.widthTip * 0.17, Math.pow(t, 0.72))
      const rx = Math.max(0.00028, worldRadiusBase)
      const ry = Math.max(0.00024, worldRadiusBase * 0.65)
      const crownLift = ry * 0.20

      for (let j = 0; j < cols; j++) {
        const th = (j / radSegs) * TAU
        const cs = Math.cos(th)
        const sn = Math.sin(th)
        posList.push(
          p0.x + cs * rx * binorm.x + (sn * ry + crownLift) * surfNrm.x,
          p0.y + cs * rx * binorm.y + (sn * ry + crownLift) * surfNrm.y,
          p0.z + cs * rx * binorm.z + (sn * ry + crownLift) * surfNrm.z,
        )
        uvList.push(u, v)
      }
    }

    for (let i = 0; i < steps; i++) {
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
  geo.setIndex(idxList)
  geo.computeVertexNormals()
  return geo
}

/* ---------------- Fast Packed Texture Bake (192px/128px Ultra-Fast CPU) ---------------- */

interface WingTextureBundle {
  opticalMap: THREE.DataTexture
  normalMap: THREE.DataTexture
}

function finalizeMonarchTextures(
  size: number,
  opticalData: Uint8Array,
  normalData: Uint8Array,
): WingTextureBundle {
  const opticalMap = new THREE.DataTexture(opticalData, size, size, THREE.RGBAFormat)
  opticalMap.colorSpace = THREE.NoColorSpace
  opticalMap.magFilter = THREE.LinearFilter
  opticalMap.minFilter = THREE.LinearMipmapLinearFilter
  opticalMap.generateMipmaps = true
  opticalMap.needsUpdate = true

  const normalMap = new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat)
  normalMap.colorSpace = THREE.NoColorSpace
  normalMap.magFilter = THREE.LinearFilter
  normalMap.minFilter = THREE.LinearMipmapLinearFilter
  normalMap.generateMipmaps = true
  normalMap.needsUpdate = true

  return { opticalMap, normalMap }
}

function bakeMonarchHeightRows(
  size: number,
  isFore: boolean,
  pyStart: number,
  pyEnd: number,
  opticalData: Uint8Array,
  heightField: Float32Array,
): void {
  for (let py = pyStart; py < pyEnd; py++) {
    const v = py / (size - 1)
    for (let px = 0; px < size; px++) {
      const u = px / (size - 1)
      const f = evalVeinAndCellFieldsFast(u, v, isFore)
      const crystalMicro = valueNoise2(u * 28 + (isFore ? 1.3 : 7.1), v * 24 + 3.7) - 0.5
      const off = (py * size + px) * 4

      opticalData[off] = Math.round(clamp(f.thickness) * 255)
      opticalData[off + 1] = Math.round(clamp(f.veinIntensity) * 255)
      opticalData[off + 2] = Math.round(clamp(f.cellId) * 255)
      opticalData[off + 3] = Math.round(clamp(0.5 + crystalMicro * 0.52) * 255)

      heightField[py * size + px] =
        f.veinIntensity * 0.48 + f.cellEdgeDist * (1 - f.veinIntensity) * 0.16 + crystalMicro * 0.02
    }
  }
}

function bakeMonarchNormalPass(
  size: number,
  heightField: Float32Array,
  normalData: Uint8Array,
): void {
  const strength = 0.48
  const at = (x: number, y: number) => heightField[clamp(y, 0, size - 1) * size + clamp(x, 0, size - 1)]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1))) * strength
      const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1))) * strength
      const inv = 1 / Math.hypot(-dx, dy, 1)
      const off = (y * size + x) * 4
      normalData[off] = Math.round(((-dx * inv) * 0.5 + 0.5) * 255)
      normalData[off + 1] = Math.round(((dy * inv) * 0.5 + 0.5) * 255)
      normalData[off + 2] = Math.round((inv * 0.5 + 0.5) * 255)
      normalData[off + 3] = 255
    }
  }
}

function buildMonarchWingTextures(size: number, isFore: boolean): WingTextureBundle {
  const total = size * size
  const opticalData = new Uint8Array(total * 4)
  const normalData = new Uint8Array(total * 4)
  const heightField = new Float32Array(total)

  bakeMonarchHeightRows(size, isFore, 0, size, opticalData, heightField)
  bakeMonarchNormalPass(size, heightField, normalData)
  return finalizeMonarchTextures(size, opticalData, normalData)
}

async function buildMonarchWingTexturesAsync(
  size: number,
  isFore: boolean,
  yieldFn: () => Promise<void>,
  aborted?: () => boolean,
): Promise<WingTextureBundle | null> {
  const total = size * size
  const opticalData = new Uint8Array(total * 4)
  const normalData = new Uint8Array(total * 4)
  const heightField = new Float32Array(total)
  const chunkRows = 24
  let sliceStart = performance.now()

  for (let pyStart = 0; pyStart < size; pyStart += chunkRows) {
    if (aborted?.()) return null
    const pyEnd = Math.min(size, pyStart + chunkRows)
    bakeMonarchHeightRows(size, isFore, pyStart, pyEnd, opticalData, heightField)
    if (performance.now() - sliceStart >= 6 && pyEnd < size) {
      await yieldFn()
      sliceStart = performance.now()
    }
  }
  await yieldFn()
  if (aborted?.()) return null
  bakeMonarchNormalPass(size, heightField, normalData)
  await yieldFn()
  if (aborted?.()) return null
  return finalizeMonarchTextures(size, opticalData, normalData)
}

/* ---------------- Body Anatomy Helpers ---------------- */

function evalMonarchBodyRadius(t: number): number {
  if (t < 0.13) {
    const ht = clamp(t / 0.13)
    return 0.025 * Math.sin(ht * Math.PI * 0.90) + 0.004
  }
  if (t < 0.38) {
    const tt = clamp((t - 0.13) / 0.25)
    return 0.020 + Math.sin(tt * Math.PI) * 0.031 + Math.cos(tt * Math.PI * 3) * 0.0016
  }
  const at = clamp((t - 0.38) / 0.62)
  const rem = Math.max(0, 1 - at)
  const plateFold = Math.pow(Math.abs(Math.sin(at * Math.PI * 7.0)), 1.6)
  return (0.030 * Math.sin(Math.pow(rem, 0.68) * Math.PI * 0.54) + 0.002) * (1 - 0.04 * plateFold)
}

function buildTaperedTube(
  curve: THREE.Curve<THREE.Vector3>,
  tubSegs: number,
  radSegs: number,
  rAt: (t: number) => number,
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubSegs, false)
  const rows = tubSegs + 1
  const cols = radSegs + 1
  const positions = new Float32Array(rows * cols * 3)
  const indices: number[] = []
  const pt = new THREE.Vector3()
  for (let i = 0; i < rows; i++) {
    const t = i / tubSegs
    curve.getPointAt(t, pt)
    const r = Math.max(0.00015, rAt(t))
    const N = frames.normals[i]
    const B = frames.binormals[i]
    for (let j = 0; j < cols; j++) {
      const th = (j / radSegs) * TAU
      const cs = Math.cos(th)
      const sn = Math.sin(th)
      const idx = i * cols + j
      positions[idx * 3] = pt.x + r * (cs * N.x + sn * B.x)
      positions[idx * 3 + 1] = pt.y + r * (cs * N.y + sn * B.y)
      positions[idx * 3 + 2] = pt.z + r * (cs * N.z + sn * B.z)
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
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function mergeBakedParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((g) => (g.index ? g.toNonIndexed() : g))
  const merged = mergeGeometries(nonIndexed, false)
  for (let i = 0; i < parts.length; i++) {
    if (nonIndexed[i] !== parts[i]) nonIndexed[i].dispose()
    parts[i].dispose()
  }
  if (!merged) {
    throw new Error('Failed to merge CelestialMonarch anatomy parts')
  }
  return merged
}

const MONARCH_DEFORM_VERT = /* glsl */ `
uniform float uFlap, uLag, uTwist, uSide, uSpanLen;
varying vec2 vMUv;
varying vec3 vMViewPos;
varying vec3 vMViewNrm;

vec3 deformMonarchVertex(vec3 p, vec2 uv) {
  float span = clamp(abs(p.x) / max(uSpanLen, 0.25), 0.0, 1.0);
  float chordC = uv.y - 0.5;
  float flapAng = (uFlap + uLag * span * span) * uSide;
  float twistAng = uTwist * span * chordC;
  float ct = cos(twistAng);
  float st = sin(twistAng);
  vec3 tw = vec3(p.x, p.y * ct - p.z * st, p.y * st + p.z * ct);
  float cf = cos(flapAng);
  float sf = sin(flapAng);
  return vec3(tw.x * cf - tw.y * sf, tw.x * sf + tw.y * cf, tw.z);
}
`

export interface MonarchUpdateOptions {
  foreFlap: number
  hindFlap: number
  lag?: number
  twist?: number
  time: number
  charge?: number
  impactPulse?: number
  fade?: number
  clay?: boolean
  legsFolded?: number
  skipDust?: boolean
}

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

interface GlintInstanceSpec {
  isFore: boolean
  side: 1 | -1
  v: number
  basePos: THREE.Vector3
  baseScale: number
  phase: number
  isWingtip: boolean
}

export class CelestialMonarchSystem {
  public readonly root = new THREE.Group()
  public readonly butterflyGroup = new THREE.Group()
  public readonly perchGroup = new THREE.Group()
  public readonly bodyGroup = new THREE.Group()
  public readonly foreTipMarker = new THREE.Object3D()
  public readonly dustPoints: THREE.Points
  public readonly buildMs: number

  private uTime = { value: 0 }
  private uCharge = { value: 0 }
  private uImpactFlash = { value: 0 }
  private uFade = { value: 1 }
  private uClay = { value: 0 }

  private bodyMat: THREE.MeshStandardMaterial
  private platinumMat: THREE.MeshStandardMaterial
  private jewelMat: THREE.MeshStandardMaterial
  private eyeMat: THREE.MeshStandardMaterial
  private foreWingMat: THREE.MeshStandardMaterial
  private hindWingMat: THREE.MeshStandardMaterial
  private skelMatBase: THREE.MeshStandardMaterial
  private dustMat: THREE.ShaderMaterial
  private glintMat: THREE.ShaderMaterial

  private wingItems: Array<{
    isFore: boolean
    side: 1 | -1
    uniforms: Record<string, { value: number | THREE.Texture }>
  }> = []
  private glintInstanced: THREE.InstancedMesh
  private glintSpecs: GlintInstanceSpec[] = []
  private glintColorAttr: THREE.InstancedBufferAttribute
  private glintDummy = new THREE.Object3D()
  private antennaeGroup = new THREE.Group()
  private legPairs: Array<{ group: THREE.Group; restRotX: number; side: 1 | -1 }> = []

  private dustPosAttr: THREE.BufferAttribute
  private dustAlphaAttr: THREE.BufferAttribute
  private dustSeeds: Array<{ xOff: number; yOff: number; zOff: number; phase: number; speed: number }> = []
  private readonly dustCount = 34
  private disposables: Array<{ dispose: () => void }> = []
  private _tmpV = new THREE.Vector3()
  private _colTmp = new THREE.Color()

  // Continuous world spline matching BloomIntro3D's bottom-left -> center-tear -> upper-right choreography
  private readonly launchEntry = new THREE.Vector3(-2.12, -0.98, 0.14)
  private readonly perchAnchor = new THREE.Vector3(-1.68, -0.74, 0.34)
  private readonly impactCenter = new THREE.Vector3(0.0, 0.08, 0.45)
  private readonly exitApex = new THREE.Vector3(2.25, 1.32, -0.25)
  private readonly flightSpline: THREE.CatmullRomCurve3
  private _dirVec = new THREE.Vector3()
  private _upVec = new THREE.Vector3(0, 1, 0)
  private _lookMat = new THREE.Matrix4()
  private _zero = new THREE.Vector3(0, 0, 0)
  private _tmpPos = new THREE.Vector3()
  private _tmpPrev = new THREE.Vector3()
  private _tmpNext = new THREE.Vector3()
  private _curveP = new THREE.Vector3()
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

  public static async createAsync(
    lowTier: boolean,
    yieldFn: () => Promise<void>,
    aborted?: () => boolean,
  ): Promise<CelestialMonarchSystem | null> {
    const t0 = performance.now()
    const texSize = lowTier ? 128 : 192
    const foreBundle = await buildMonarchWingTexturesAsync(texSize, true, yieldFn, aborted)
    if (!foreBundle || aborted?.()) {
      foreBundle?.opticalMap.dispose()
      foreBundle?.normalMap.dispose()
      return null
    }
    const hindBundle = await buildMonarchWingTexturesAsync(texSize, false, yieldFn, aborted)
    if (!hindBundle || aborted?.()) {
      foreBundle.opticalMap.dispose()
      foreBundle.normalMap.dispose()
      hindBundle?.opticalMap.dispose()
      hindBundle?.normalMap.dispose()
      return null
    }
    const sys = new CelestialMonarchSystem(lowTier, { fore: foreBundle, hind: hindBundle }, t0)
    return sys
  }

  constructor(
    lowTier = false,
    prebakedBundles?: { fore: WingTextureBundle; hind: WingTextureBundle },
    startTimeMs?: number,
  ) {
    const t0 = startTimeMs ?? performance.now()
    this.flightSpline = new THREE.CatmullRomCurve3([
      this.launchEntry,
      new THREE.Vector3(-1.26, -0.58, 0.44),
      this.impactCenter,
      new THREE.Vector3(1.12, 0.68, 0.16),
      this.exitApex,
    ])
    const texSize = lowTier ? 128 : 192
    const foreBundle = prebakedBundles ? prebakedBundles.fore : buildMonarchWingTextures(texSize, true)
    const hindBundle = prebakedBundles ? prebakedBundles.hind : buildMonarchWingTextures(texSize, false)
    this.disposables.push(
      foreBundle.opticalMap,
      foreBundle.normalMap,
      hindBundle.opticalMap,
      hindBundle.normalMap,
    )

    // 1) Sculpted Obsidian Carapace Material
    this.bodyMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.36,
      metalness: 0.34,
      envMapIntensity: 1.0,
    })
    this.bodyMat.onBeforeCompile = (sh) => {
      sh.uniforms.uClay = this.uClay
      sh.uniforms.uCharge = this.uCharge
      sh.uniforms.uImpact = this.uImpactFlash
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMBPos;\nvarying vec3 vMBView;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMBPos = position;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvMBView = -mvPosition.xyz;')

      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform float uClay, uCharge, uImpact;
          varying vec3 vMBPos;
          varying vec3 vMBView;
          float mbH(vec3 p) {
            p = fract(p * 0.3183099 + 0.17);
            p *= 17.0;
            return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
          }
          float mbN(vec3 x) {
            vec3 i = floor(x);
            vec3 f = fract(x);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(mix(mbH(i), mbH(i + vec3(1,0,0)), f.x), mix(mbH(i + vec3(0,1,0)), mbH(i + vec3(1,1,0)), f.x), f.y),
              mix(mix(mbH(i + vec3(0,0,1)), mbH(i + vec3(1,0,1)), f.x), mix(mbH(i + vec3(0,1,1)), mbH(i + vec3(1,1,1)), f.x), f.y),
              f.z
            );
          }
          float mbSomiteFold(vec3 p) {
            float abdZone = 1.0 - smoothstep(0.01, 0.08, p.z);
            float period = clamp((0.02 - p.z) / 0.42, 0.0, 1.0);
            float saw = fract(period * 6.5);
            float groove = exp(-pow(saw / 0.14, 2.0)) * abdZone;
            float neckFold = exp(-pow((p.z - 0.18) / 0.014, 2.0));
            return clamp(max(groove * 0.85, neckFold), 0.0, 1.0);
          }
          `,
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
          #include <color_fragment>
          if (uClay > 0.5) {
            diffuseColor.rgb = vec3(0.36, 0.38, 0.42);
          } else {
            float _fold = mbSomiteFold(vMBPos);
            float _grain = mbN(vMBPos * vec3(64.0, 64.0, 32.0));
            float _fine = mbN(vMBPos * 165.0);
            float _dorsalArch = exp(-vMBPos.x * vMBPos.x * 2200.0) * smoothstep(-0.01, 0.032, vMBPos.y);
            vec3 _obsidian = vec3(0.012, 0.022, 0.052);
            vec3 _sapSheen = vec3(0.042, 0.095, 0.22);
            vec3 _crevice = vec3(0.003, 0.006, 0.015);
            vec3 _col = mix(_obsidian, _sapSheen, clamp(_dorsalArch * 0.56 + _grain * 0.30 + _fine * 0.14, 0.0, 1.0));
            _col = mix(_col, _crevice, _fold * 0.88);
            float _ridgeAccent = exp(-pow((fract(clamp((0.02 - vMBPos.z) / 0.42, 0.0, 1.0) * 6.5) - 0.86) / 0.05, 2.0)) * (1.0 - smoothstep(0.01, 0.08, vMBPos.z)) * smoothstep(0.010, 0.024, abs(vMBPos.x));
            _col += vec3(0.24, 0.38, 0.62) * _ridgeAccent * 0.18;
            diffuseColor.rgb = _col;
          }
          `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `
          #include <roughnessmap_fragment>
          if (uClay <= 0.5) {
            float _rFold = mbSomiteFold(vMBPos);
            float _rBrushed = mbN(vMBPos * vec3(82.0, 82.0, 36.0));
            float _rMicro = mbN(vMBPos * 185.0);
            float _plate = mix(0.22, 0.42, _rBrushed * 0.65 + _rMicro * 0.35);
            roughnessFactor = clamp(mix(_plate, 0.74, _rFold * 0.88), 0.20, 0.78);
          } else {
            roughnessFactor = 0.70;
          }
          `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `
          #include <normal_fragment_maps>
          if (uClay <= 0.5) {
            float _en = 0.0030;
            float _hc = mbN(vMBPos * vec3(92.0, 92.0, 42.0)) + mbN(vMBPos * 195.0) * 0.40;
            float _hx = mbN((vMBPos + vec3(_en, 0.0, 0.0)) * vec3(92.0, 92.0, 42.0)) + mbN((vMBPos + vec3(_en, 0.0, 0.0)) * 195.0) * 0.40;
            float _hz = mbN((vMBPos + vec3(0.0, 0.0, _en)) * vec3(92.0, 92.0, 42.0)) + mbN((vMBPos + vec3(0.0, 0.0, _en)) * 195.0) * 0.40;
            normal = normalize(normal + vec3(_hc - _hx, (_hc - _hz) * 0.5, _hc - _hz) * 0.34);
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
            vec3 _vd = length(vMBView) > 1e-5 ? normalize(vMBView) : vec3(0.0, 0.0, 1.0);
            float _ndv = clamp(abs(dot(normal, _vd)), 0.0, 1.0);
            float _fres = pow(max(1e-4, 1.0 - _ndv), 3.6);
            float _spine = exp(-vMBPos.x * vMBPos.x * 5800.0) * smoothstep(-0.24, 0.14, vMBPos.z) * smoothstep(0.0, 0.032, vMBPos.y);
            totalEmissiveRadiance = vec3(0.14, 0.48, 0.88) * _fres * 0.32 + vec3(0.50, 0.82, 1.0) * _spine * (0.03 + 0.50 * uCharge + 0.65 * uImpact);
          }
          `,
        )
    }
    this.bodyMat.customProgramCacheKey = () => 'en-monarch-obsidian-body-v3'

    this.platinumMat = new THREE.MeshStandardMaterial({
      color: '#b6cce8',
      roughness: 0.24,
      metalness: 0.88,
      emissive: new THREE.Color('#142a58'),
      emissiveIntensity: 0.06,
    })
    this.platinumMat.onBeforeCompile = (sh) => {
      sh.uniforms.uClay = this.uClay
      sh.uniforms.uImpact = this.uImpactFlash
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMPPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMPPos = position;')
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uClay, uImpact;\nvarying vec3 vMPPos;')
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
          #include <color_fragment>
          if (uClay <= 0.5) {
            float _upperBias = smoothstep(-0.015, 0.024, vMPPos.y);
            diffuseColor.rgb *= mix(vec3(0.42, 0.52, 0.68), vec3(1.0, 0.99, 0.96), _upperBias);
          }
          `,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
          #include <emissivemap_fragment>
          if (uClay <= 0.5 && uImpact > 0.01) {
            totalEmissiveRadiance += vec3(0.92, 0.96, 1.0) * uImpact * 0.85;
          }
          `,
        )
    }
    this.platinumMat.customProgramCacheKey = () => 'en-monarch-platinum-v3'

    this.jewelMat = new THREE.MeshStandardMaterial({
      color: '#175abd',
      roughness: 0.06,
      metalness: 0.14,
      emissive: new THREE.Color('#1a66d8'),
      emissiveIntensity: 0.34,
    })
    this.eyeMat = new THREE.MeshStandardMaterial({
      color: '#061332',
      roughness: 0.12,
      metalness: 0.22,
      emissive: new THREE.Color('#0f429c'),
      emissiveIntensity: 0.16,
    })
    this.disposables.push(this.bodyMat, this.platinumMat, this.jewelMat, this.eyeMat)

    this.buildAnatomy()

    // 2) Living Sapphire Optical Wing Shader with Deep Saturation Protection & HDR Highlight Knee
    const makeWingMat = (bundle: WingTextureBundle) => {
      const m = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        normalMap: bundle.normalMap,
        normalScale: new THREE.Vector2(0.14, 0.14),
        roughness: 0.055,
        metalness: 0.04,
        envMapIntensity: 1.25,
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: 2,
        polygonOffsetUnits: 2,
      })
      m.customProgramCacheKey = () => 'en-monarch-wing-optical-v3'
      return m
    }
    this.foreWingMat = makeWingMat(foreBundle)
    this.hindWingMat = makeWingMat(hindBundle)
    this.skelMatBase = new THREE.MeshStandardMaterial({
      color: '#4a7cc4',
      roughness: 0.22,
      metalness: 0.84,
      emissive: new THREE.Color('#1a54b4'),
      emissiveIntensity: 0.18,
    })
    this.disposables.push(this.foreWingMat, this.hindWingMat, this.skelMatBase)

    const wireDeform = (sh: THREE.WebGLProgramParametersWithUniforms, perMeshUniforms: Record<string, { value: number | THREE.Texture }>) => {
      Object.assign(sh.uniforms, perMeshUniforms)
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + MONARCH_DEFORM_VERT)
        .replace(
          '#include <beginnormal_vertex>',
          /* glsl */ `
          vec2 _mUv = uv;
          vec3 _mPos = deformMonarchVertex(position, _mUv);
          vec3 objectNormal = normalize(deformMonarchVertex(normal, _mUv));
          vMUv = _mUv;
          vMViewNrm = normalize(normalMatrix * objectNormal);
          `,
        )
        .replace('#include <begin_vertex>', 'vec3 transformed = _mPos;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvMViewPos = -mvPosition.xyz;')
    }

    const wingConfigs: Array<{ isFore: boolean; side: 1 | -1 }> = [
      { isFore: true, side: -1 },
      { isFore: true, side: 1 },
      { isFore: false, side: -1 },
      { isFore: false, side: 1 },
    ]
    const segU = lowTier ? 28 : 40
    const segV = lowTier ? 22 : 32

    for (const cfg of wingConfigs) {
      const bundle = cfg.isFore ? foreBundle : hindBundle
      const wingGeo = buildMonarchWingMembraneGeometry(cfg.isFore, cfg.side, segU, segV)
      const skelGeo = buildMonarchSkeletonGeometry(cfg.isFore, cfg.side, lowTier)
      const perU: Record<string, { value: number | THREE.Texture }> = {
        uFlap: { value: 0 },
        uLag: { value: 0 },
        uTwist: { value: 0 },
        uSide: { value: cfg.side },
        uSpanLen: { value: cfg.isFore ? 0.96 : 0.56 },
        uIsFore: { value: cfg.isFore ? 1 : 0 },
        uTime: this.uTime,
        uCharge: this.uCharge,
        uImpactFlash: this.uImpactFlash,
        uFade: this.uFade,
        uClay: this.uClay,
        uOpticalMap: { value: bundle.opticalMap },
      }

      const wMat = (cfg.isFore ? this.foreWingMat : this.hindWingMat).clone()
      wMat.normalMap = bundle.normalMap
      wMat.customProgramCacheKey = () => 'en-monarch-wing-optical-v3'
      wMat.onBeforeCompile = (sh) => {
        wireDeform(sh, perU)
        sh.fragmentShader = sh.fragmentShader
          .replace(
            '#include <common>',
            /* glsl */ `
            #include <common>
            uniform sampler2D uOpticalMap;
            uniform float uIsFore, uTime, uCharge, uImpactFlash, uFade, uClay;
            varying vec2 vMUv;
            varying vec3 vMViewPos;
            varying vec3 vMViewNrm;
            `,
          )
          .replace(
            '#include <color_fragment>',
            /* glsl */ `
            #include <color_fragment>
            vec4 _opt = texture2D(uOpticalMap, vMUv);
            float _thick = clamp(_opt.r, 0.04, 1.0);
            float _veinMask = clamp(_opt.g, 0.0, 1.0);
            float _cellId = _opt.b;
            float _grain = _opt.a;

            if (uClay > 0.5) {
              diffuseColor.rgb = mix(vec3(0.84, 0.86, 0.89), vec3(0.58, 0.61, 0.67), _veinMask * 0.60);
              diffuseColor.a = 1.0;
            } else {
              vec3 _vd = length(vMViewPos) > 1e-5 ? normalize(vMViewPos) : vec3(0.0, 0.0, 1.0);
              vec3 _vn = length(vMViewNrm) > 1e-5 ? normalize(vMViewNrm) : vec3(0.0, 0.0, 1.0);
              float _ndv = clamp(abs(dot(_vn, _vd)), 0.0, 1.0);

              float _cellTilt = clamp(_ndv + sin((_cellId - 0.5) * 1.15) * 0.07, 0.12, 1.0);
              float _pathLen = (0.04 + _thick * 1.18) / max(0.30, _cellTilt);
              float _greenTransmit = exp(-1.60 * _pathLen);
              vec3 _midnightSap = vec3(0.008, 0.024, 0.095);
              vec3 _royalSap = vec3(0.022, 0.14, 0.54);
              vec3 _glacierSap = vec3(0.14, 0.54, 0.90);

              vec3 _sapTone = mix(_midnightSap, _royalSap, smoothstep(0.10, 0.68, _greenTransmit));
              _sapTone = mix(_sapTone, _glacierSap, smoothstep(0.56, 0.95, _greenTransmit) * (0.28 + _cellId * 0.35));

              // Delicate per-cell tint variation aligned strictly inside vein compartments
              _sapTone *= mix(vec3(0.92, 0.98, 1.04), vec3(1.04, 0.96, 0.99), _cellId);
              _sapTone *= mix(1.0, 0.78, smoothstep(0.45, 0.92, _veinMask));
              _sapTone *= mix(0.46, 1.0, smoothstep(0.0, 0.16, vMUv.x));

              float _fresA = pow(max(1e-4, 1.0 - _ndv), 3.4);
              float _alpha = clamp(mix(0.48, 0.94, pow(_thick, 0.66)) + _fresA * 0.24 + _veinMask * 0.10, 0.46, 0.98);
              diffuseColor.rgb *= _sapTone * uFade;
              diffuseColor.a = _alpha * smoothstep(0.02, 0.88, uFade);
            }
            `,
          )
          .replace(
            '#include <roughnessmap_fragment>',
            /* glsl */ `
            #include <roughnessmap_fragment>
            if (uClay <= 0.5) {
              vec4 _rOpt = texture2D(uOpticalMap, vMUv);
              float _rVein = smoothstep(0.32, 0.85, _rOpt.g);
              roughnessFactor = mix(0.048 + (_rOpt.a - 0.5) * 0.02, 0.18, _rVein);
            } else {
              roughnessFactor = 0.72;
            }
            `,
          )
          .replace(
            '#include <metalnessmap_fragment>',
            /* glsl */ `
            #include <metalnessmap_fragment>
            if (uClay <= 0.5) {
              float _mVein = smoothstep(0.35, 0.86, texture2D(uOpticalMap, vMUv).g);
              metalnessFactor = mix(0.05, 0.56, _mVein);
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
              vec4 _eOpt = texture2D(uOpticalMap, vMUv);
              float _eThick = clamp(_eOpt.r, 0.04, 1.0);
              float _eVein = clamp(_eOpt.g, 0.0, 1.0);
              float _eCell = _eOpt.b;
              float _bayOpen = 1.0 - smoothstep(0.28, 0.82, _eVein);

              vec3 _vdE = length(vMViewPos) > 1e-5 ? normalize(vMViewPos) : vec3(0.0, 0.0, 1.0);
              vec3 _faceNrm = gl_FrontFacing ? normal : -normal;
              float _ndvE = clamp(abs(dot(_faceNrm, _vdE)), 0.0, 1.0);
              float _fres = 0.077 + 0.923 * pow(max(1e-4, 1.0 - _ndvE), 3.8);

              // Preserve deep sapphire root/discal core while igniting luminous royal-to-glacier inner silk radiance across membrane bays
              float _thinness = pow(1.0 - _eThick, 1.48);
              float _transm = exp(-1.52 * _eThick / max(0.30, _ndvE));
              float _backDir = 0.52 + 0.48 * clamp(dot(-_vdE, normalize(vec3(0.38, 0.56, -0.73))), 0.0, 1.0);
              float _cellFacet = 0.74 + 0.28 * pow(0.5 + 0.5 * sin(_eCell * 9.0 + _ndvE * 3.8 + vMUv.x * 1.8), 2.0);
              vec3 _backlight = mix(vec3(0.035, 0.24, 0.80), vec3(0.32, 0.76, 1.0), _thinness * 0.78) *
                (_thinness * _transm * _bayOpen * _backDir * _cellFacet * 0.94);

              float _opd = (2.5 + _eCell * 1.0) * (1.0 - _ndvE * 0.58);
              vec3 _irid = 0.5 + 0.5 * cos(vec3(0.0, 0.42, 0.95) + _opd * 2.0);
              vec3 _controlledIrid = mix(vec3(0.34, 0.72, 1.0), _irid * vec3(0.54, 0.84, 1.0), 0.34) * (_fres * 0.34);

              float _outerHairline = smoothstep(0.958, 0.996, vMUv.x);
              float _costalBlade = smoothstep(0.925, 0.994, vMUv.y) * smoothstep(0.14, 0.98, vMUv.x);
              vec3 _plat = vec3(0.90, 0.96, 1.0);
              vec3 _champagne = vec3(1.0, 0.94, 0.84);

              float _travelU = fract(uTime * 0.28 + (1.0 - uIsFore) * 0.18);
              float _travelWave = exp(-pow((vMUv.x - _travelU * 1.22 + 0.10) / 0.075, 2.0));
              float _veinBorder = smoothstep(0.24, 0.52, _eVein) * (1.0 - smoothstep(0.68, 0.96, _eVein));
              float _pulseWave = sin(vMUv.x * 11.0 - uTime * 3.8 + uIsFore * 1.2) * 0.5 + 0.5;
              vec3 _veinLuster = mix(vec3(0.38, 0.78, 1.0), _plat, 0.58) *
                (_eVein * (0.16 + 0.24 * _pulseWave * uCharge) + _veinBorder * _travelWave * (0.28 + 0.62 * uCharge));

              float _apexEnergy = smoothstep(0.72, 0.98, vMUv.x) * smoothstep(0.48, 0.96, vMUv.y) * uIsFore;
              vec3 _tipCharge = mix(vec3(0.38, 0.80, 1.0), _champagne, 0.45) * (_apexEnergy * 0.58 + _costalBlade * 0.34) * uCharge;
              vec3 _flashCol = mix(_plat, _champagne, 0.35) * uImpactFlash * (0.03 + _eVein * 0.45 + _outerHairline * 0.82);

              totalEmissiveRadiance += (_backlight + _controlledIrid + _plat * (_outerHairline * 0.26 + _costalBlade * 0.16 + _fres * 0.12) + _veinLuster + _tipCharge + _flashCol) * uFade;
            }
            `,
          )
          .replace(
            '#include <opaque_fragment>',
            /* glsl */ `
            if (uClay <= 0.5) {
              // Soft HDR Highlight Knee preserves rich sapphire chroma & cell contrast under strong rim/backlight
              vec3 _knee = outgoingLight / (1.0 + max(vec3(0.0), outgoingLight - vec3(1.15)) * 0.85);
              outgoingLight = _knee;
            }
            #include <opaque_fragment>
            `,
          )
      }

      const skMat = this.skelMatBase.clone()
      skMat.customProgramCacheKey = () => 'en-monarch-skel-v3'
      skMat.onBeforeCompile = (sh) => {
        wireDeform(sh, perU)
        sh.fragmentShader = sh.fragmentShader
          .replace(
            '#include <common>',
            /* glsl */ `
            #include <common>
            uniform float uTime, uCharge, uImpactFlash, uFade, uClay;
            varying vec2 vMUv;
            varying vec3 vMViewPos;
            varying vec3 vMViewNrm;
            `,
          )
          .replace(
            '#include <color_fragment>',
            /* glsl */ `
            #include <color_fragment>
            if (uClay > 0.5) {
              diffuseColor.rgb = vec3(0.40, 0.43, 0.48);
            } else {
              float _distalT = clamp(vMUv.x, 0.0, 1.0);
              diffuseColor.rgb *= mix(vec3(0.16, 0.28, 0.50), vec3(0.70, 0.86, 1.0), smoothstep(0.10, 0.85, _distalT)) * uFade;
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
              vec3 _sv = length(vMViewPos) > 1e-5 ? normalize(vMViewPos) : vec3(0.0, 0.0, 1.0);
              float _sndv = clamp(abs(dot(normal, _sv)), 0.0, 1.0);
              float _sFres = pow(max(1e-4, 1.0 - _sndv), 2.8);
              float _veinTravel = exp(-pow((vMUv.x - fract(uTime * 0.28) * 1.2 + 0.08) / 0.08, 2.0));
              totalEmissiveRadiance += vec3(0.58, 0.84, 1.0) * (_sFres * 0.28 + 0.06 + _veinTravel * (0.12 + 0.42 * uCharge) + uImpactFlash * 0.65) * uFade;
            }
            `,
          )
      }

      const wMesh = new THREE.Mesh(wingGeo, wMat)
      wMesh.position.set(0, cfg.isFore ? 0.026 : 0.008, cfg.isFore ? 0.015 : -0.024)
      wMesh.renderOrder = cfg.isFore ? 4 : 3
      wMesh.frustumCulled = false
      this.bodyGroup.add(wMesh)

      const sMesh = new THREE.Mesh(skelGeo, skMat)
      sMesh.position.copy(wMesh.position)
      sMesh.renderOrder = cfg.isFore ? 3 : 2
      sMesh.frustumCulled = false
      this.bodyGroup.add(sMesh)

      this.wingItems.push({ isFore: cfg.isFore, side: cfg.side, uniforms: perU })
      this.disposables.push(wingGeo, skelGeo, wMat, skMat)
    }

    // 3) Single InstancedMesh Soft Optical 4-Point Star Flares
    const flareQuadGeo = new THREE.PlaneGeometry(2, 2)
    const glintTargets: Array<[boolean, number, number, number, boolean]> = [
      [true, 0.46, 0.69, 0.032, false],
      [true, 0.68, 0.70, 0.028, false],
      [true, 0.488, 0.505, 0.026, false],
      [true, 0.85, 0.855, 0.030, false],
      [true, 0.93, 0.945, 0.048, true],
      [true, 0.96, 0.76, 0.038, true],
      [false, 0.43, 0.65, 0.026, false],
      [false, 0.84, 0.60, 0.024, false],
      [false, 0.95, 0.30, 0.032, false],
    ]
    for (const side of [-1, 1] as const) {
      for (let i = 0; i < glintTargets.length; i++) {
        const [isFore, u, v, sc, isTip] = glintTargets[i]
        const p = new THREE.Vector3()
        evalMonarchWingPoint(u, v, isFore, side, p)
        p.y += (isFore ? 0.026 : 0.008) + 0.0025
        p.z += isFore ? 0.015 : -0.024
        this.glintSpecs.push({
          isFore,
          side,
          v,
          basePos: p,
          baseScale: sc,
          phase: i * 1.41 + (side > 0 ? 0.95 : 0),
          isWingtip: isTip,
        })
      }
    }

    this.glintMat = new THREE.ShaderMaterial({
      uniforms: {
        uFade: this.uFade,
        uClay: this.uClay,
      },
      vertexShader: /* glsl */ `
        attribute vec3 instanceColor;
        varying vec3 vColor;
        varying vec2 vUv;
        void main() {
          vColor = instanceColor;
          vUv = uv;
          vec4 worldCenter = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          vec4 viewCenter = viewMatrix * worldCenter;
          float sx = length(vec3(instanceMatrix[0].xyz)) * length(vec3(modelMatrix[0].xyz));
          viewCenter.xy += position.xy * sx;
          gl_Position = projectionMatrix * viewCenter;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uFade, uClay;
        varying vec3 vColor;
        varying vec2 vUv;
        void main() {
          if (uClay > 0.5) discard;
          vec2 c = vUv * 2.0 - 1.0;
          float r = length(c);
          if (r > 1.0) discard;
          float edgeFade = smoothstep(1.0, 0.30, r);
          float core = exp(-r * r * 52.0);
          float hRay = exp(-abs(c.y) * 26.0 - abs(c.x) * 4.5);
          float vRay = exp(-abs(c.x) * 26.0 - abs(c.y) * 4.5);
          float halo = exp(-r * r * 7.5) * 0.22;
          float flare = clamp(core * 0.90 + (hRay + vRay) * 0.55 + halo, 0.0, 1.3) * edgeFade * uFade;
          vec3 tint = mix(vColor, vec3(1.0, 0.98, 0.94), core * 0.72);
          gl_FragColor = vec4(tint * flare, 0.0);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      side: THREE.DoubleSide,
    })

    const count = this.glintSpecs.length
    this.glintInstanced = new THREE.InstancedMesh(flareQuadGeo, this.glintMat, count)
    this.glintInstanced.frustumCulled = false
    this.glintInstanced.renderOrder = 6
    const gcArr = new Float32Array(count * 3)
    this.glintColorAttr = new THREE.InstancedBufferAttribute(gcArr, 3)
    this.glintColorAttr.setUsage(THREE.DynamicDrawUsage)
    flareQuadGeo.setAttribute('instanceColor', this.glintColorAttr)
    this.bodyGroup.add(this.glintInstanced)
    this.disposables.push(flareQuadGeo, this.glintMat)

    // 4) Restrained Celestial Dust Trail (single Points draw call)
    const dPos = new Float32Array(this.dustCount * 3)
    const dAlpha = new Float32Array(this.dustCount)
    const dSize = new Float32Array(this.dustCount)
    for (let i = 0; i < this.dustCount; i++) {
      dSize[i] = 0.55 + hash2(i * 3.1, 8.7) * 0.95
      this.dustSeeds.push({
        xOff: (hash2(i * 1.9, 2.3) - 0.5) * 0.52,
        yOff: (hash2(i * 4.7, 6.1) - 0.5) * 0.38,
        zOff: (i + 0.4) / this.dustCount,
        phase: hash2(i * 5.3, 9.7) * TAU,
        speed: 0.7 + hash2(i * 2.1, 4.9) * 0.6,
      })
    }
    const dustGeo = new THREE.BufferGeometry()
    this.dustPosAttr = new THREE.BufferAttribute(dPos, 3)
    this.dustAlphaAttr = new THREE.BufferAttribute(dAlpha, 1)
    dustGeo.setAttribute('position', this.dustPosAttr)
    dustGeo.setAttribute('aAlpha', this.dustAlphaAttr)
    dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dSize, 1))

    this.dustMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.uTime,
        uClay: this.uClay,
      },
      vertexShader: /* glsl */ `
        attribute float aAlpha, aSize;
        uniform float uTime;
        varying float vAlpha, vPhase;
        void main() {
          vAlpha = aAlpha;
          vPhase = aSize * 11.3 + uTime * 2.8;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(12.0 * aSize * (0.45 + 0.55 * aAlpha) / max(1.0, -mv.z * 0.34), 2.0, 9.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uClay;
        varying float vAlpha, vPhase;
        void main() {
          if (uClay > 0.5 || vAlpha <= 0.01) discard;
          vec2 c = gl_PointCoord - 0.5;
          float r = length(c) * 2.0;
          if (r > 1.0) discard;
          float star = exp(-abs(c.x) * 18.0 - abs(c.y) * 5.0) + exp(-abs(c.y) * 18.0 - abs(c.x) * 5.0);
          float core = exp(-r * r * 11.0);
          float tw = 0.62 + 0.38 * sin(vPhase);
          float spark = clamp(core * 0.65 + star * 0.45, 0.0, 1.0) * smoothstep(1.0, 0.32, r) * vAlpha * tw;
          vec3 col = mix(vec3(0.42, 0.80, 1.0), vec3(1.0, 0.96, 0.88), core * 0.72);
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
    this.dustPoints.renderOrder = 5
    this.root.add(this.dustPoints)
    this.disposables.push(dustGeo, this.dustMat)

    this.foreTipMarker.position.set(0.0, 0.036, 0.37)
    this.bodyGroup.add(this.foreTipMarker)
    this.butterflyGroup.add(this.bodyGroup)
    this.perchGroup.visible = false
    this.root.add(this.butterflyGroup, this.perchGroup)

    this.buildMs = Math.round((performance.now() - t0) * 10) / 10
  }

  private buildAnatomy(): void {
    // Merge static obsidian shell parts + collars into 1 draw call; jewel parts into 1 draw call; platinum bezel/cuffs into 1 draw call!
    const obsidianParts: THREE.BufferGeometry[] = []
    const eyeParts: THREE.BufferGeometry[] = []
    const jewelParts: THREE.BufferGeometry[] = []
    const platParts: THREE.BufferGeometry[] = []

    const segPts: THREE.Vector2[] = []
    for (let i = 64; i >= 0; i--) {
      const t = i / 64
      const zPos = 0.275 - t * 0.695
      const r = i === 0 || i === 64 ? 0.0001 : Math.max(0.002, evalMonarchBodyRadius(t))
      segPts.push(new THREE.Vector2(r, zPos))
    }
    const bodyGeo = new THREE.LatheGeometry(segPts, 20)
    bodyGeo.rotateX(Math.PI * 0.5)
    bodyGeo.scale(0.86, 1.02, 1.0)
    bodyGeo.computeVertexNormals()
    obsidianParts.push(bodyGeo)

    const bezelGeo = new THREE.TorusGeometry(0.017, 0.0022, 10, 24)
    bezelGeo.rotateX(Math.PI * 0.5)
    bezelGeo.scale(0.58, 0.65, 1.55)
    bezelGeo.translate(0, 0.049, 0.120)
    platParts.push(bezelGeo)

    const gemGeo = new THREE.OctahedronGeometry(0.0155, 1)
    gemGeo.scale(0.52, 0.30, 1.42)
    gemGeo.translate(0, 0.050, 0.120)
    jewelParts.push(gemGeo)

    const mat4 = new THREE.Matrix4()
    const eul = new THREE.Euler()
    const quat = new THREE.Quaternion()
    const scl = new THREE.Vector3(1, 1, 1)
    const pos = new THREE.Vector3()

    for (const s of [-1, 1] as const) {
      const eyeG = new THREE.IcosahedronGeometry(0.0155, 1)
      eyeG.translate(s * 0.0145, 0.006, 0.246)
      eyeParts.push(eyeG)

      const foreCollarG = new THREE.SphereGeometry(0.017, 12, 10)
      foreCollarG.scale(0.42, 0.34, 2.35)
      eul.set(0, s * 0.22, -s * 0.26)
      quat.setFromEuler(eul)
      pos.set(s * 0.023, 0.032, 0.090)
      mat4.compose(pos, quat, scl)
      foreCollarG.applyMatrix4(mat4)
      obsidianParts.push(foreCollarG)

      const hindCollarG = new THREE.SphereGeometry(0.013, 10, 8)
      hindCollarG.scale(0.38, 0.30, 1.85)
      eul.set(0, s * 0.34, -s * 0.20)
      quat.setFromEuler(eul)
      pos.set(s * 0.019, 0.016, 0.004)
      mat4.compose(pos, quat, scl)
      hindCollarG.applyMatrix4(mat4)
      obsidianParts.push(hindCollarG)

      const hingeGemG = new THREE.OctahedronGeometry(0.0048, 1)
      hingeGemG.scale(0.65, 0.55, 1.25)
      hingeGemG.translate(s * 0.027, 0.037, 0.106)
      jewelParts.push(hingeGemG)
    }

    // Antennae sub-assembly merged inside antennaeGroup (3 merged parts = 3 calls instead of 6)
    this.antennaeGroup.position.set(0, 0.018, 0.265)
    const antObs: THREE.BufferGeometry[] = []
    const antPlat: THREE.BufferGeometry[] = []
    const antJewel: THREE.BufferGeometry[] = []
    for (const s of [-1, 1] as const) {
      const antCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.008, 0.0, -0.005),
        new THREE.Vector3(s * 0.032, 0.050, 0.102),
        new THREE.Vector3(s * 0.068, 0.104, 0.208),
        new THREE.Vector3(s * 0.092, 0.122, 0.270),
      ])
      antObs.push(
        buildTaperedTube(antCurve, 18, 6, (t) => {
          const club = Math.exp(-Math.pow((t - 0.92) / 0.08, 2)) * 0.0040
          const tipTaper = 1 - smooth(0.95, 1.0, t) * 0.85
          return (0.0020 + club) * tipTaper
        }),
      )
      const rootCuffG = new THREE.CylinderGeometry(0.0038, 0.0032, 0.010, 8)
      rootCuffG.rotateX(Math.PI * 0.36)
      rootCuffG.rotateY(s * 0.24)
      rootCuffG.translate(s * 0.010, 0.003, 0.005)
      antPlat.push(rootCuffG)

      const tipGemG = new THREE.OctahedronGeometry(0.0062, 1)
      tipGemG.scale(0.62, 0.62, 1.50)
      eul.set(-0.35, s * 0.32, 0)
      quat.setFromEuler(eul)
      pos.set(s * 0.092, 0.122, 0.272)
      mat4.compose(pos, quat, scl)
      tipGemG.applyMatrix4(mat4)
      antJewel.push(tipGemG)
    }

    const mergedBody = mergeBakedParts(obsidianParts)
    const mergedEye = mergeBakedParts(eyeParts)
    const mergedJewel = mergeBakedParts(jewelParts)
    const mergedPlat = mergeBakedParts(platParts)
    const mergedAntObs = mergeBakedParts(antObs)
    const mergedAntPlat = mergeBakedParts(antPlat)
    const mergedAntJewel = mergeBakedParts(antJewel)

    this.bodyGroup.add(
      new THREE.Mesh(mergedBody, this.bodyMat),
      new THREE.Mesh(mergedEye, this.eyeMat),
      new THREE.Mesh(mergedJewel, this.jewelMat),
      new THREE.Mesh(mergedPlat, this.platinumMat),
    )
    this.antennaeGroup.add(
      new THREE.Mesh(mergedAntObs, this.bodyMat),
      new THREE.Mesh(mergedAntPlat, this.platinumMat),
      new THREE.Mesh(mergedAntJewel, this.jewelMat),
    )
    this.bodyGroup.add(this.antennaeGroup)
    this.disposables.push(mergedBody, mergedEye, mergedJewel, mergedPlat, mergedAntObs, mergedAntPlat, mergedAntJewel)

    const legSpecs = [
      { z0: 0.158, kx: 0.040, fx: 0.062, rz: 0.038, restX: 0.03 },
      { z0: 0.114, kx: 0.052, fx: 0.076, rz: -0.012, restX: 0.0 },
      { z0: 0.068, kx: 0.044, fx: 0.068, rz: -0.058, restX: -0.04 },
    ]
    const kneeGeo = new THREE.SphereGeometry(0.0032, 7, 5)
    for (const sp of legSpecs) {
      for (const s of [-1, 1] as const) {
        const lg = new THREE.Group()
        lg.position.set(s * 0.011, -0.016, sp.z0)
        const knee = new THREE.Vector3(s * sp.kx, -0.011, sp.rz * 0.36)
        const lCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          knee,
          new THREE.Vector3(s * sp.fx * 0.9, -0.068, sp.rz * 0.78),
          new THREE.Vector3(s * (sp.fx + 0.005), -0.088, sp.rz + 0.010),
        ])
        const lGeo = buildTaperedTube(lCurve, 12, 5, (t) => lerp(0.0035, 0.0012, t))
        const lMesh = new THREE.Mesh(lGeo, this.bodyMat)
        const kMesh = new THREE.Mesh(kneeGeo, this.platinumMat)
        kMesh.position.copy(knee)
        lg.add(lMesh, kMesh)
        this.bodyGroup.add(lg)
        this.disposables.push(lGeo)
        this.legPairs.push({ group: lg, restRotX: sp.restX, side: s })
      }
    }
    this.disposables.push(kneeGeo)
  }

  public applyPose(opts: MonarchUpdateOptions): void {
    const time = opts.time
    const charge = clamp(opts.charge ?? 0)
    const flash = clamp(opts.impactPulse ?? 0)
    const fade = clamp(opts.fade ?? 1)
    const clay = !!opts.clay
    const legsFolded = clamp(opts.legsFolded ?? 0.85)
    const lag = opts.lag ?? 0
    const twist = opts.twist ?? 0

    this.uTime.value = time
    this.uCharge.value = charge
    this.uImpactFlash.value = flash
    this.uFade.value = fade
    this.uClay.value = clay ? 1 : 0

    if (clay) {
      this.bodyMat.color.set('#5e626b')
      this.skelMatBase.color.set('#555963')
      this.platinumMat.color.set('#969ba4')
      this.jewelMat.color.set('#747882')
      this.jewelMat.emissiveIntensity = 0
      this.eyeMat.color.set('#3d4048')
      this.eyeMat.emissiveIntensity = 0
    } else {
      this.bodyMat.color.set('#ffffff')
      this.skelMatBase.color.set('#4a7cc4')
      this.platinumMat.color.set('#b6cce8')
      this.jewelMat.color.set('#175abd')
      this.jewelMat.emissiveIntensity = 0.34 + charge * 0.45 + flash * 0.70
      this.eyeMat.color.set('#061332')
      this.eyeMat.emissiveIntensity = 0.16
    }

    const safeHindFlap = Math.min(opts.hindFlap, opts.foreFlap - 0.08)

    for (const item of this.wingItems) {
      item.uniforms.uFlap.value = item.isFore ? opts.foreFlap : safeHindFlap
      item.uniforms.uLag.value = lag * (item.isFore ? 1.0 : 0.75)
      item.uniforms.uTwist.value = twist * (item.isFore ? 1.0 : 0.7)
    }

    for (const lg of this.legPairs) {
      lg.group.visible = legsFolded < 0.92
      lg.group.rotation.x = lerp(lg.restRotX, -1.25, legsFolded)
      lg.group.scale.setScalar(lerp(1.0, 0.25, legsFolded))
    }

    this.glintInstanced.visible = !clay && fade > 0.05
    if (this.glintInstanced.visible) {
      for (let i = 0; i < this.glintSpecs.length; i++) {
        const gs = this.glintSpecs[i]
        const fl = gs.isFore ? opts.foreFlap : safeHindFlap
        const span = clamp(Math.abs(gs.basePos.x) / (gs.isFore ? 0.96 : 0.56))
        const theta = (fl + lag * (gs.isFore ? 1 : 0.75) * span * span) * gs.side
        const tw = twist * (gs.isFore ? 1 : 0.7) * span * (gs.v - 0.5)
        const ct = Math.cos(tw)
        const st = Math.sin(tw)
        const ty = gs.basePos.y * ct - gs.basePos.z * st
        const tz = gs.basePos.y * st + gs.basePos.z * ct
        const cf = Math.cos(theta)
        const sf = Math.sin(theta)
        this._tmpV.set(gs.basePos.x * cf - ty * sf, gs.basePos.x * sf + ty * cf, tz)

        const pulse = Math.pow(0.5 + 0.5 * Math.sin(time * 2.4 + gs.phase), 8.0)
        const tipGain = gs.isWingtip ? (0.45 + charge * 1.15 + flash * 1.5) : (0.14 + charge * 0.65 + flash * 0.9)
        const sz = gs.baseScale * (0.30 + pulse * 0.85) * tipGain * fade
        this.glintDummy.position.copy(this._tmpV)
        this.glintDummy.scale.setScalar(Math.max(1e-4, sz))
        this.glintDummy.updateMatrix()
        this.glintInstanced.setMatrixAt(i, this.glintDummy.matrix)

        const intensity = (0.30 + pulse * 0.95) * tipGain
        if (gs.isWingtip) {
          this._colTmp.setRGB(0.86 * intensity, 0.94 * intensity, 1.0 * intensity)
        } else {
          this._colTmp.setRGB(0.45 * intensity, 0.80 * intensity, 1.0 * intensity)
        }
        this.glintColorAttr.setXYZ(i, this._colTmp.r, this._colTmp.g, this._colTmp.b)
      }
      this.glintInstanced.instanceMatrix.needsUpdate = true
      this.glintColorAttr.needsUpdate = true
    }

    if (!opts.skipDust) {
      this.dustPoints.visible = !clay && fade > 0.04
      if (this.dustPoints.visible) {
        const pArr = this.dustPosAttr.array as Float32Array
        const aArr = this.dustAlphaAttr.array as Float32Array
        for (let i = 0; i < this.dustCount; i++) {
          const sd = this.dustSeeds[i]
          const drift = time * sd.speed + sd.phase
          const tailDist = 0.25 + sd.zOff * 1.60
          const fan = 0.22 + sd.zOff * 1.18
          pArr[i * 3] = sd.xOff * fan + Math.sin(drift) * 0.035
          pArr[i * 3 + 1] = -tailDist * 0.25 + sd.yOff * fan + Math.cos(drift * 0.8) * 0.03
          pArr[i * 3 + 2] = -tailDist
          aArr[i] = fade * (0.28 + charge * 0.62 + flash * 0.42) * (1 - sd.zOff * 0.60)
        }
        this.dustPosAttr.needsUpdate = true
        this.dustAlphaAttr.needsUpdate = true
      }
    }
  }

  private evalFlightU(portalP: number): number {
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
    const uCurve = this.evalFlightU(p)
    const slashProgress = smooth(0.32, 0.56, p)
    const vanish = 1 - smooth(0.74, 0.88, p)
    const impactImpulse = reducedMotion ? 0 : bump(0.39, 0.43, 0.49, p)
    const charge = clamp(smooth(0.02, 0.20, p) * 0.50 + bump(0.20, 0.43, 0.58, p) * 0.45, 0, 0.95) * vanish

    this.butterflyGroup.visible = vanish > 0.02
    const portraitScale = viewportAspect < 0.85 ? lerp(0.84, 1.0, smooth(0.45, 0.85, viewportAspect)) : 1.0
    const flightScale = (1 - smooth(0.66, 0.88, p) * 0.58) * portraitScale
    this.butterflyGroup.scale.setScalar(Math.max(1e-4, flightScale * vanish))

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

    const climbShowRoll = lerp(0.22, 0.56, smooth(0.02, 0.44, p)) + bump(0.36, 0.44, 0.60, p) * 0.34
    const heave = -beatWave * 0.024 * (1 - smooth(0.7, 0.9, p))

    this.butterflyGroup.position.copy(this._tmpPos)
    this.butterflyGroup.position.y += heave
    this._lookMat.lookAt(this._dirVec, this._zero, this._upVec)
    this.butterflyGroup.quaternion.setFromRotationMatrix(this._lookMat)
    this.butterflyGroup.rotateZ(climbShowRoll)
    this.antennaeGroup.rotation.x = -0.14 * smooth(0.05, 0.40, p)

    this.applyPose({
      foreFlap,
      hindFlap,
      lag: -flapVel * 0.22,
      twist: flapVel * 0.16,
      time: reducedMotion ? 0 : time,
      charge,
      impactPulse: impactImpulse,
      fade: vanish,
      clay: diagClay,
      legsFolded: 0.98,
      skipDust: true,
    })

    const camPull = smoothQuintic(clamp((p - 0.02) / 0.44))
    const portraitBias = viewportAspect < 0.85 ? smooth(0.45, 0.85, viewportAspect) : 1.0
    const aspectPull = viewportAspect < 1.0 ? lerp(1.0, 1.56, clamp((1 - viewportAspect) / 0.55)) : 1.0
    const leftFocusX = this.perchAnchor.x + lerp(0.12, 0.36, portraitBias)
    const leftFocusY = this.perchAnchor.y + lerp(0.16, 0.24, portraitBias)
    this._out.cameraTargetWorld.set(
      lerp(leftFocusX, 0.0, camPull),
      lerp(leftFocusY, 0.08, camPull),
      lerp(0.28, 0.22, camPull),
    )
    this._out.cameraPosWorld.set(
      lerp(this.perchAnchor.x + lerp(0.08, -0.14, portraitBias), -0.20, camPull),
      lerp(this.perchAnchor.y + 0.44, 0.34, camPull),
      lerp(4.08 * aspectPull, 5.85 * aspectPull, camPull),
    )
    this._out.cameraFov = lerp(34, 38, camPull)

    const dustEnv = bump(0.03, 0.45, 0.92, p) * (diagClay ? 0 : 1)
    this.dustPoints.visible = dustEnv > 0.01
    if (this.dustPoints.visible) {
      const pArr = this.dustPosAttr.array as Float32Array
      const aArr = this.dustAlphaAttr.array as Float32Array
      const driftTime = reducedMotion ? 0 : time * 0.65
      const burstSpread = 0.30 + smooth(0.20, 0.78, p) * 1.45
      for (let i = 0; i < this.dustCount; i++) {
        const sd = this.dustSeeds[i]
        const u = clamp(uCurve - sd.zOff * 0.48)
        this.flightSpline.getPoint(u, this._curveP)
        const billow = ((1 - smooth(0.0, 0.25, u)) * 0.25 + sd.zOff * 1.25) * burstSpread
        pArr[i * 3] = this._curveP.x + sd.xOff * 1.38 * billow + Math.sin(driftTime + sd.phase) * 0.04
        pArr[i * 3 + 1] = this._curveP.y + sd.yOff * 1.52 * billow + Math.cos(driftTime * 0.8 + sd.phase) * 0.04
        pArr[i * 3 + 2] = this._curveP.z + (sd.zOff - 0.5) * 0.36 * billow
        aArr[i] = u > 0.002 ? dustEnv * (1 - sd.zOff * 0.58) : 0
      }
      this.dustPosAttr.needsUpdate = true
      this.dustAlphaAttr.needsUpdate = true
    }

    this.butterflyGroup.updateMatrixWorld(true)
    this.foreTipMarker.getWorldPosition(this._out.pierceTipWorld)
    this._out.slashTailWorld.copy(this.launchEntry).add(new THREE.Vector3(-0.25, -0.14, 0.0))
    this._out.slashHeadWorld.copy(this.exitApex)
    this._out.slashProgress = slashProgress
    this._out.impactImpulse = impactImpulse
    return this._out
  }

  public setWarmAllVisible(on: boolean): void {
    this.root.visible = on
    this.butterflyGroup.visible = on
    this.perchGroup.visible = false
    this.dustPoints.visible = on
    if (on) {
      this.butterflyGroup.position.set(0, 0, 0)
      this.butterflyGroup.rotation.set(0, 0, 0)
      this.butterflyGroup.scale.setScalar(1)
      this.applyPose({
        foreFlap: 0.48,
        hindFlap: 0.24,
        time: 0.4,
        charge: 0.5,
        impactPulse: 0.1,
        fade: 1,
        clay: false,
        legsFolded: 0.5,
      })
    }
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose()
    this.disposables = []
  }
}
