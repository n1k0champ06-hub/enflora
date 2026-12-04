import * as fs from 'node:fs'
import * as path from 'node:path'
import * as THREE from 'three'
import {
  PETAL_COUNT,
  Pose,
  blendPose,
  buildOrganicPetalGeometry,
  clamp,
  computeTimeline,
  fillPetalWorldVerticesCPU,
  generatePetalSeeds,
  lerp,
  poseA1,
  poseA2,
  poseA3,
  poseBud,
  poseBurst,
  poseVortex,
  smooth,
  smoothQuintic,
} from '../src/engine/petalKinematics.ts'
import { BAKED_PETAL_SHELLS } from '../src/engine/bakedPetalShells.ts'

const LOOK_VALS = {
  bud: { len: 0.98, wid: 0.96, round: 1.0, cup: 0.34, roll: 0.28, ripple: 0.1, orbMix: 0.0 },
  a1: { len: 1.08, wid: 1.02, round: 1.0, cup: 0.3, roll: 0.38, ripple: 0.22, orbMix: 0.0 },
  a2: { len: 1.12, wid: 0.66, round: 0.38, cup: 0.38, roll: 0.1, ripple: 0.1, orbMix: 0.0 },
  a3: { len: 1.36, wid: 0.38, round: 0.0, cup: 0.46, roll: 0.24, ripple: 0.08, orbMix: 1.0 },
}

function mixLookScalars(p) {
  const T = computeTimeline(p)
  const keys = ['len', 'wid', 'round', 'cup', 'roll', 'ripple', 'orbMix']
  const out = {}
  for (const k of keys) {
    let v = lerp(LOOK_VALS.bud[k], LOOK_VALS.a1[k], T.bloom)
    v = lerp(v, LOOK_VALS.a2[k], T.m1)
    v = lerp(v, LOOK_VALS.a3[k], T.m2)
    out[k] = v
  }
  return { T, L: out }
}

// ---------------- Exact Möller (1997) 3D Triangle-Triangle Intersection ----------------

function sub3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

function orient2D(a, b, c) {
  return (a[0] - c[0]) * (b[1] - c[1]) - (a[1] - c[1]) * (b[0] - c[0])
}

function segSeg2D(a, b, c, d) {
  const o1 = orient2D(a, b, c)
  const o2 = orient2D(a, b, d)
  const o3 = orient2D(c, d, a)
  const o4 = orient2D(c, d, b)
  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) return true
  return false
}

function pointInTri2D(p, a, b, c) {
  const d1 = orient2D(p, a, b)
  const d2 = orient2D(p, b, c)
  const d3 = orient2D(p, c, a)
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0
  return !(hasNeg && hasPos)
}

function coplanarTriTri(n, v0, v1, v2, u0, u1, u2) {
  const ax = Math.abs(n[0])
  const ay = Math.abs(n[1])
  const az = Math.abs(n[2])
  let i0 = 0
  let i1 = 1
  if (ax > ay && ax > az) {
    i0 = 1
    i1 = 2
  } else if (ay > az) {
    i0 = 0
    i1 = 2
  }
  const A = [v0[i0], v0[i1]]
  const B = [v1[i0], v1[i1]]
  const C = [v2[i0], v2[i1]]
  const P = [u0[i0], u0[i1]]
  const Q = [u1[i0], u1[i1]]
  const R = [u2[i0], u2[i1]]
  if (
    segSeg2D(A, B, P, Q) ||
    segSeg2D(A, B, Q, R) ||
    segSeg2D(A, B, R, P) ||
    segSeg2D(B, C, P, Q) ||
    segSeg2D(B, C, Q, R) ||
    segSeg2D(B, C, R, P) ||
    segSeg2D(C, A, P, Q) ||
    segSeg2D(C, A, Q, R) ||
    segSeg2D(C, A, R, P)
  ) {
    return true
  }
  return pointInTri2D(A, P, Q, R) || pointInTri2D(P, A, B, C)
}

function triInterval(v0, v1, v2, d0, d1, d2, dir) {
  const p0 = dot3(dir, v0)
  const p1 = dot3(dir, v1)
  const p2 = dot3(dir, v2)
  // Identify vertex alone on its side of the plane
  let a, b, c, da, db, dc
  if (d0 * d1 > 0) {
    a = p2; b = p0; c = p1; da = d2; db = d0; dc = d1
  } else if (d0 * d2 > 0) {
    a = p1; b = p0; c = p2; da = d1; db = d0; dc = d2
  } else if (d1 * d2 > 0 || d0 !== 0) {
    a = p0; b = p1; c = p2; da = d0; db = d1; dc = d2
  } else if (d1 !== 0) {
    a = p1; b = p0; c = p2; da = d1; db = d0; dc = d2
  } else {
    a = p2; b = p0; c = p1; da = d2; db = d0; dc = d1
  }
  const t1 = da / (da - db || 1e-12)
  const t2 = da / (da - dc || 1e-12)
  const q1 = a + (b - a) * t1
  const q2 = a + (c - a) * t2
  return q1 < q2 ? [q1, q2] : [q2, q1]
}

export function triTriIntersect(v0, v1, v2, u0, u1, u2) {
  const e1 = sub3(v1, v0)
  const e2 = sub3(v2, v0)
  const n1 = cross3(e1, e2)
  const n1Len = Math.hypot(n1[0], n1[1], n1[2])
  if (n1Len < 1e-12) return false
  const d1 = -dot3(n1, v0)

  const du0 = dot3(n1, u0) + d1
  const du1 = dot3(n1, u1) + d1
  const du2 = dot3(n1, u2) + d1
  const eps = 1e-6 * n1Len
  if (Math.abs(du0) > eps && Math.abs(du1) > eps && Math.abs(du2) > eps) {
    if ((du0 > 0 && du1 > 0 && du2 > 0) || (du0 < 0 && du1 < 0 && du2 < 0)) return false
  }

  const f1 = sub3(u1, u0)
  const f2 = sub3(u2, u0)
  const n2 = cross3(f1, f2)
  const n2Len = Math.hypot(n2[0], n2[1], n2[2])
  if (n2Len < 1e-12) return false
  const d2 = -dot3(n2, u0)

  const dv0 = dot3(n2, v0) + d2
  const dv1 = dot3(n2, v1) + d2
  const dv2 = dot3(n2, v2) + d2
  const eps2 = 1e-6 * n2Len
  if (Math.abs(dv0) > eps2 && Math.abs(dv1) > eps2 && Math.abs(dv2) > eps2) {
    if ((dv0 > 0 && dv1 > 0 && dv2 > 0) || (dv0 < 0 && dv1 < 0 && dv2 < 0)) return false
  }

  const dir = cross3(n1, n2)
  if (Math.hypot(dir[0], dir[1], dir[2]) < 1e-9 * n1Len * n2Len) {
    return coplanarTriTri(n1, v0, v1, v2, u0, u1, u2)
  }

  const [iv0, iv1] = triInterval(v0, v1, v2, dv0, dv1, dv2, dir)
  const [iu0, iu1] = triInterval(u0, u1, u2, du0, du1, du2, dir)
  return iv0 <= iu1 && iu0 <= iv1
}

// ---------------- Evaluator & Swept Validator ----------------

const segU = 11
const segV = 16
const baseGeo = buildOrganicPetalGeometry(segU, segV)
const uvAttr = baseGeo.attributes.uv.array
const thickAttr = baseGeo.attributes.aThick.array
const idxArr = baseGeo.index.array
const vertCount = baseGeo.attributes.position.count
const triCount = idxArr.length / 3
const strideVerts = (segU + 1) * (segV + 1)
const frontTriCount = segU * segV * 2
const trisPerStrip = segU * 2
const stripCount = segV * 2 // 16 front strips + 16 back strips

const { petalSeeds } = generatePetalSeeds()
const PA = new Pose()
const PB = new Pose()
const PR = new Pose()
const mat4 = new THREE.Matrix4()
const scVec = new THREE.Vector3()
const ctx = {
  time: 0,
  open: 0,
  crystalOpen: 0,
  crystalMemory: 0,
  act3U: 0,
  dance: 0,
  spin: 0,
  euler: new THREE.Euler(),
  tmp: new THREE.Vector3(),
  ringTilt: new THREE.Euler(0.38, 0, 0.22),
}

// Workspace buffers reused across checks to avoid GC spikes
const petalVerts = Array.from({ length: PETAL_COUNT }, () => new Float32Array(vertCount * 3))
const petalAABB = Array.from({ length: PETAL_COUNT }, () => new Float32Array(6))
const petalScale = new Float32Array(PETAL_COUNT)
const petalFade = new Float32Array(PETAL_COUNT)
const stripAABBs = Array.from({ length: PETAL_COUNT }, () => new Float32Array(stripCount * 6))
const triAABBs = Array.from({ length: PETAL_COUNT }, () => new Float32Array(triCount * 6))

function checkGeometryIntegrity(verts, indices) {
  let degenerateTris = 0
  let nanNormals = 0
  let maxSeamWeldErr = 0
  const cols = segU + 1
  const rows = segV + 1
  const isBorder = (vi) => {
    const lv = vi % strideVerts
    const ix = lv % cols
    const iy = Math.floor(lv / cols)
    return ix === 0 || ix === segU || iy === 0 || iy === segV
  }
  const canonicalVert = (vi) => {
    if (vi < strideVerts) return vi
    return isBorder(vi) ? vi - strideVerts : vi
  }

  for (let iy = 0; iy < rows; iy++) {
    for (let ix = 0; ix < cols; ix++) {
      if (ix !== 0 && ix !== segU && iy !== 0 && iy !== segV) continue
      const f = iy * cols + ix
      const b = strideVerts + f
      const d = Math.hypot(
        verts[f * 3] - verts[b * 3],
        verts[f * 3 + 1] - verts[b * 3 + 1],
        verts[f * 3 + 2] - verts[b * 3 + 2],
      )
      if (d > maxSeamWeldErr) maxSeamWeldErr = d
    }
  }

  const edgeMap = new Map()
  const pEdge = (aId, bId) => (aId < bId ? `${aId}|${bId}` : `${bId}|${aId}`)

  for (let t = 0; t < triCount; t++) {
    const i0 = indices[t * 3]
    const i1 = indices[t * 3 + 1]
    const i2 = indices[t * 3 + 2]
    const ax = verts[i0 * 3], ay = verts[i0 * 3 + 1], az = verts[i0 * 3 + 2]
    const bx = verts[i1 * 3], by = verts[i1 * 3 + 1], bz = verts[i1 * 3 + 2]
    const cx = verts[i2 * 3], cy = verts[i2 * 3 + 1], cz = verts[i2 * 3 + 2]
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az
    const nx = e1y * e2z - e1z * e2y
    const ny = e1z * e2x - e1x * e2z
    const nz = e1x * e2y - e1y * e2x
    const len = Math.hypot(nx, ny, nz)
    if (!Number.isFinite(len)) nanNormals++
    if (len * 0.5 < 1e-9) degenerateTris++

    const c0 = canonicalVert(i0)
    const c1 = canonicalVert(i1)
    const c2 = canonicalVert(i2)
    for (const [ea, eb] of [[c0, c1], [c1, c2], [c2, c0]]) {
      const ek = pEdge(ea, eb)
      edgeMap.set(ek, (edgeMap.get(ek) || 0) + 1)
    }
  }
  let nonManifoldEdges = 0
  for (const cnt of edgeMap.values()) {
    if (cnt !== 2) nonManifoldEdges++
  }
  return {
    meshWatertight: nonManifoldEdges === 0 && maxSeamWeldErr < 1e-6,
    nonManifoldEdges,
    maxSeamWeldErr,
    degenerateTris,
    nanNormals,
  }
}

function readTriVerts(verts, triIdx) {
  const i0 = idxArr[triIdx * 3] * 3
  const i1 = idxArr[triIdx * 3 + 1] * 3
  const i2 = idxArr[triIdx * 3 + 2] * 3
  return [
    [verts[i0], verts[i0 + 1], verts[i0 + 2]],
    [verts[i1], verts[i1 + 1], verts[i1 + 2]],
    [verts[i2], verts[i2 + 1], verts[i2 + 2]],
  ]
}

function evaluatePoseState(p, baked, collectHits = true) {
  const { T, L } = mixLookScalars(p)
  ctx.time = 0
  ctx.open = T.open
  ctx.crystalOpen = T.crystalOpen
  ctx.crystalMemory = T.crystalMemory
  ctx.act3U = clamp((p - 0.662) / (1.0 - 0.662))
  ctx.dance = T.dance
  ctx.spin = 0

  const lotusGeom = clamp(T.m1 * (1 - T.m2))
  const shellClear = lerp(lerp(1.0, 0.86, lotusGeom), 0.92, T.m2) * (1 - T.vort * 0.8)
  const botOpenAmt = clamp(T.bloom * (1 - T.m1 * 0.25) + T.open * T.m1)
  const openAmt = lerp(botOpenAmt, T.crystalOpen, T.m2)
  const botWrapMix = lerp(lerp(1.0, 0.62, T.bloom), lerp(0.82, 0.58, T.open), T.m1)
  const crysWrapMix = lerp(0.78, 0.48, T.crystalOpen)
  const wrapMix = clamp(lerp(botWrapMix, crysWrapMix, T.m2) * (1 - T.vort) * (1 - T.burst))

  for (let i = 0; i < PETAL_COUNT; i++) {
    const t = i / (PETAL_COUNT - 1)
    const sd = petalSeeds[i]
    poseBud(i, PETAL_COUNT, PA)
    poseA1(i, PETAL_COUNT, PB, ctx, sd)
    blendPose(PR, PA, PB, smoothQuintic(clamp(T.bloom * 1.45 - (1 - t) * 0.45)))
    if (T.m1 > 0) {
      poseA2(i, PETAL_COUNT, PB, ctx, sd, baked)
      blendPose(PR, PR, PB, T.m1)
    }
    if (T.m2 > 0) {
      poseA3(i, PETAL_COUNT, PB, ctx, sd)
      blendPose(PR, PR, PB, T.m2)
    }
    if (T.vort > 0) {
      poseVortex(i, PETAL_COUNT, PB, ctx, sd)
      blendPose(PR, PR, PB, smooth(0, 1, clamp(T.vort * 1.4 - sd.a * 0.4)))
    }
    if (T.burst > 0) {
      poseBurst(i, PETAL_COUNT, PB, ctx, sd)
      blendPose(PR, PR, PB, smooth(0, 1, clamp(T.burst * 1.3 - sd.a * 0.3)))
    }

    petalScale[i] = PR.s
    petalFade[i] = PR.fade
    mat4.compose(PR.p, PR.q, scVec.setScalar(PR.s))
    const verts = petalVerts[i]
    fillPetalWorldVerticesCPU(
      uvAttr,
      thickAttr,
      vertCount,
      {
        time: 0,
        len: L.len,
        wid: L.wid,
        round: L.round,
        cup: L.cup,
        curl: 0,
        roll: L.roll,
        ripple: L.ripple,
        flutter: 0.04,
        shellClear,
        openAmt,
        wrapMix,
        lotusGeom,
        orbMix: L.orbMix,
        dynCurl: PR.curl,
        dynCupMul: PR.cup,
        dynPhase: sd.a,
        rank: t,
        randVar: sd.b,
        asym: sd.c - 0.5,
        rArcBud: baked.rArcBud[i],
        rArcBloom: baked.rArcBloom[i],
        shellCorrRose: baked.shellCorrRose[i],
        rArcLotusClosed: baked.rArcLotusClosed[i],
        rArcLotusOpen: baked.rArcLotusOpen[i],
        shellCorrLotus: baked.shellCorrLotus[i],
        shingleSign: baked.shingleSign[i],
        shingleSignLotus: 1.0,
      },
      mat4,
      verts,
    )

    // Petal AABB
    let minX = Infinity, minY = Infinity, minZ = Infinity
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
    for (let v = 0; v < vertCount; v++) {
      const x = verts[v * 3], y = verts[v * 3 + 1], z = verts[v * 3 + 2]
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (z < minZ) minZ = z
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
      if (z > maxZ) maxZ = z
    }
    const bb = petalAABB[i]
    bb[0] = minX; bb[1] = minY; bb[2] = minZ
    bb[3] = maxX; bb[4] = maxY; bb[5] = maxZ

    // Front + Back full manifold triangle AABBs + V-row strip AABBs for ~60x exact broadphase speedup
    const tbb = triAABBs[i]
    const sbb = stripAABBs[i]
    for (let s = 0; s < stripCount; s++) {
      const so = s * 6
      sbb[so] = sbb[so + 1] = sbb[so + 2] = Infinity
      sbb[so + 3] = sbb[so + 4] = sbb[so + 5] = -Infinity
    }
    for (let ti = 0; ti < triCount; ti++) {
      const i0 = idxArr[ti * 3] * 3
      const i1 = idxArr[ti * 3 + 1] * 3
      const i2 = idxArr[ti * 3 + 2] * 3
      const ax = verts[i0], ay = verts[i0 + 1], az = verts[i0 + 2]
      const bx = verts[i1], by = verts[i1 + 1], bz = verts[i1 + 2]
      const cx = verts[i2], cy = verts[i2 + 1], cz = verts[i2 + 2]
      const x0 = Math.min(ax, bx, cx), y0 = Math.min(ay, by, cy), z0 = Math.min(az, bz, cz)
      const x1 = Math.max(ax, bx, cx), y1 = Math.max(ay, by, cy), z1 = Math.max(az, bz, cz)
      const o = ti * 6
      tbb[o] = x0; tbb[o + 1] = y0; tbb[o + 2] = z0
      tbb[o + 3] = x1; tbb[o + 4] = y1; tbb[o + 5] = z1
      const so = Math.floor(ti / trisPerStrip) * 6
      if (x0 < sbb[so]) sbb[so] = x0
      if (y0 < sbb[so + 1]) sbb[so + 1] = y0
      if (z0 < sbb[so + 2]) sbb[so + 2] = z0
      if (x1 > sbb[so + 3]) sbb[so + 3] = x1
      if (y1 > sbb[so + 4]) sbb[so + 4] = y1
      if (z1 > sbb[so + 5]) sbb[so + 5] = z1
    }
  }

  let pairIntersections = 0
  let triIntersections = 0
  let minClearance = Infinity
  const hits = []

  // Audit all active non-retired, non-dissolved petals across Act 1/2/3 & transitions
  if (T.burst < 0.25 && T.vort < 0.35) {
    for (let i = 0; i < PETAL_COUNT; i++) {
      if (petalScale[i] <= 0.005 || petalFade[i] <= 0.05) continue
      const bbA = petalAABB[i]
      const vA = petalVerts[i]
      const tbA = triAABBs[i]
      for (let j = i + 1; j < PETAL_COUNT; j++) {
        if (petalScale[j] <= 0.005 || petalFade[j] <= 0.05) continue
        const bbB = petalAABB[j]
        // Compute coarse AABB gap for clearance heuristic when not overlapping
        const gx = Math.max(0, bbA[0] - bbB[3], bbB[0] - bbA[3])
        const gy = Math.max(0, bbA[1] - bbB[4], bbB[1] - bbA[4])
        const gz = Math.max(0, bbA[2] - bbB[5], bbB[2] - bbA[5])
        if (gx > 0 || gy > 0 || gz > 0) {
          if (lotusGeom <= 0.5) {
            const dBox = Math.hypot(gx, gy, gz)
            if (dBox < minClearance) minClearance = dBox
          }
          continue
        }

        const vB = petalVerts[j]
        const tbB = triAABBs[j]
        const sbA = stripAABBs[i]
        const sbB = stripAABBs[j]
        let hitFound = false
        let hitCountPair = 0
        let avgV = 0
        let rIn = 0
        let rOut = 0

        for (let sa = 0; sa < stripCount; sa++) {
          const sao = sa * 6
          const sx0 = sbA[sao], sy0 = sbA[sao + 1], sz0 = sbA[sao + 2]
          const sx1 = sbA[sao + 3], sy1 = sbA[sao + 4], sz1 = sbA[sao + 5]
          const taStart = sa * trisPerStrip
          const taEnd = taStart + trisPerStrip
          for (let sb = 0; sb < stripCount; sb++) {
            const sbo = sb * 6
            if (sx1 < sbB[sbo] || sx0 > sbB[sbo + 3] || sy1 < sbB[sbo + 1] || sy0 > sbB[sbo + 4] || sz1 < sbB[sbo + 2] || sz0 > sbB[sbo + 5]) {
              continue
            }
            const tbStart = sb * trisPerStrip
            const tbEnd = tbStart + trisPerStrip
            for (let ta = taStart; ta < taEnd; ta++) {
              const oa = ta * 6
              const ax0 = tbA[oa], ay0 = tbA[oa + 1], az0 = tbA[oa + 2]
              const ax1 = tbA[oa + 3], ay1 = tbA[oa + 4], az1 = tbA[oa + 5]
              if (ax1 < sbB[sbo] || ax0 > sbB[sbo + 3] || ay1 < sbB[sbo + 1] || ay0 > sbB[sbo + 4] || az1 < sbB[sbo + 2] || az0 > sbB[sbo + 5]) {
                continue
              }
              const tvA = readTriVerts(vA, ta)
              for (let tb = tbStart; tb < tbEnd; tb++) {
                const ob = tb * 6
                if (ax1 < tbB[ob] || ax0 > tbB[ob + 3] || ay1 < tbB[ob + 1] || ay0 > tbB[ob + 4] || az1 < tbB[ob + 2] || az0 > tbB[ob + 5]) {
                  continue
                }
                const tvB = readTriVerts(vB, tb)
                if (triTriIntersect(tvA[0], tvA[1], tvA[2], tvB[0], tvB[1], tvB[2])) {
                  hitFound = true
                  triIntersections++
                  hitCountPair++
                  const va0 = idxArr[ta * 3]
                  avgV += uvAttr[va0 * 2 + 1]
                  rIn += Math.hypot((tvA[0][0] + tvA[1][0] + tvA[2][0]) / 3, (tvA[0][2] + tvA[1][2] + tvA[2][2]) / 3)
                  rOut += Math.hypot((tvB[0][0] + tvB[1][0] + tvB[2][0]) / 3, (tvB[0][2] + tvB[1][2] + tvB[2][2]) / 3)
                  if (!collectHits || hitCountPair >= 3) break
                }
              }
              if (hitFound && (!collectHits || hitCountPair >= 3)) break
            }
            if (hitFound && (!collectHits || hitCountPair >= 3)) break
          }
          if (hitFound && (!collectHits || hitCountPair >= 3)) break
        }
        if (hitFound) {
          pairIntersections++
          minClearance = 0
          if (collectHits) {
            hits.push({
              iIn: i,
              iOut: j,
              triCount: hitCountPair,
              avgV: avgV / hitCountPair,
              rIn: rIn / hitCountPair,
              rOut: rOut / hitCountPair,
            })
          }
        }
      }
    }
  }

  // Approximate surface clearance for Lotus and Sapphire samples when no intersection occurred
  if (minClearance > 0 && (lotusGeom > 0.5 || L.orbMix > 0.5)) {
    let minSurfaceDist = Infinity
    const sampleStep = 14
    for (let i = 0; i < PETAL_COUNT; i++) {
      if (petalScale[i] <= 0.005) continue
      const vA = petalVerts[i]
      for (let j = i + 1; j < PETAL_COUNT; j++) {
        if (petalScale[j] <= 0.005) continue
        const bbA = petalAABB[i], bbB = petalAABB[j]
        if (bbA[3] + 0.04 < bbB[0] || bbB[3] + 0.04 < bbA[0] || bbA[5] + 0.04 < bbB[2] || bbB[5] + 0.04 < bbA[2]) continue
        const vB = petalVerts[j]
        for (let va = 0; va < strideVerts; va += sampleStep) {
          const ax = vA[va * 3], ay = vA[va * 3 + 1], az = vA[va * 3 + 2]
          for (let vb = 0; vb < strideVerts; vb += sampleStep) {
            const dx = ax - vB[vb * 3], dy = ay - vB[vb * 3 + 1], dz = az - vB[vb * 3 + 2]
            const d2 = dx * dx + dy * dy + dz * dz
            if (d2 < minSurfaceDist) minSurfaceDist = d2
          }
        }
      }
    }
    if (minSurfaceDist < Infinity) minClearance = Math.min(minClearance, Math.sqrt(minSurfaceDist))
  }

  return { p, pairIntersections, triIntersections, minClearance: Number.isFinite(minClearance) ? minClearance : 0.1, hits }
}

function buildBaseSampleSet() {
  const set = new Set()
  for (let i = 0; i < 65; i++) set.add(Number((i / 64).toFixed(6)))
  for (let i = 0; i < 65; i++) set.add(Number((0.24 + (i / 64) * 0.48).toFixed(6)))
  for (let i = 0; i < 65; i++) set.add(Number((0.66 + (i / 64) * 0.34).toFixed(6)))
  return Array.from(set).sort((a, b) => a - b)
}

function runSweptAudit(baked) {
  const baseSamples = buildBaseSampleSet()
  const cache = new Map()
  const evalCached = (p) => {
    const k = Number(p.toFixed(6))
    if (!cache.has(k)) cache.set(k, evaluatePoseState(k, baked, false))
    return cache.get(k)
  }

  let adaptiveSubdivisions = 0
  let maxSubdivDepth = 0

  const subdivide = (pa, pb, depth) => {
    const inLotusBand = pb >= 0.24 && pa <= 0.72
    const inSapphireBand = pb >= 0.66
    const maxDepth = inLotusBand ? 4 : inSapphireBand ? 3 : 1
    if (depth >= maxDepth || pb - pa < 0.001) return
    const ra = evalCached(pa)
    const rb = evalCached(pb)
    const needsSub = (inLotusBand || inSapphireBand)
      ? ra.pairIntersections > 0 || rb.pairIntersections > 0 || ra.minClearance < 0.007 || rb.minClearance < 0.007
      : ra.pairIntersections > 0 || rb.pairIntersections > 0
    if (!needsSub) return
    adaptiveSubdivisions++
    if (depth + 1 > maxSubdivDepth) maxSubdivDepth = depth + 1
    const mid = Number(((pa + pb) * 0.5).toFixed(6))
    evalCached(mid)
    subdivide(pa, mid, depth + 1)
    subdivide(mid, pb, depth + 1)
  }

  for (let i = 0; i < baseSamples.length - 1; i++) {
    subdivide(baseSamples[i], baseSamples[i + 1], 0)
  }

  // Rapid forward + reverse scroll trajectories (Lotus [0.40..0.56] & Sapphire [0.68..0.99])
  const springKeys = [0.4, 0.56, 0.42, 0.54, 0.4]
  let simP = 0.4
  const followRate = 1 - Math.exp(-(1 / 60) * 8.5)
  let rapidScrollIntersections = 0
  for (let frame = 0; frame < 180; frame++) {
    const u = (frame / 179) * (springKeys.length - 1)
    const idx = Math.min(springKeys.length - 2, Math.floor(u))
    const pTarget = lerp(springKeys[idx], springKeys[idx + 1], u - idx)
    simP += (pTarget - simP) * followRate
    if (frame % 3 === 0) {
      const r = evalCached(simP)
      if (r.pairIntersections > 0) rapidScrollIntersections += r.pairIntersections
    }
  }

  const sapphireKeys = [0.68, 0.86, 0.74, 0.99, 0.68]
  let simS = 0.68
  let rapidSapphireIntersections = 0
  for (let frame = 0; frame < 180; frame++) {
    const u = (frame / 179) * (sapphireKeys.length - 1)
    const idx = Math.min(sapphireKeys.length - 2, Math.floor(u))
    const pTarget = lerp(sapphireKeys[idx], sapphireKeys[idx + 1], u - idx)
    simS += (pTarget - simS) * followRate
    if (frame % 3 === 0) {
      const r = evalCached(simS)
      if (r.pairIntersections > 0) rapidSapphireIntersections += r.pairIntersections
    }
  }

  // Categorize audited samples strictly by choreography act
  let lotusIntersections = 0
  let rubyIntersections = 0
  let sapphireIntersections = 0
  let transitionIntersections = 0
  let minLotusClearance = Infinity
  let minSapphireClearance = Infinity

  for (const [pVal, r] of cache.entries()) {
    if (pVal >= 0.4 && pVal <= 0.57) {
      lotusIntersections += r.pairIntersections
      if (r.minClearance < minLotusClearance) minLotusClearance = r.minClearance
    } else if (pVal >= 0.672) {
      if (r.pairIntersections > 0 && process.argv.includes('--diag-hits')) {
        console.error('SAPPHIRE HIT:', pVal, evaluatePoseState(pVal, baked, true).hits)
      }
      sapphireIntersections += r.pairIntersections
      if (r.minClearance < minSapphireClearance) minSapphireClearance = r.minClearance
    } else if (pVal <= 0.21) {
      rubyIntersections += r.pairIntersections
    } else if ((pVal > 0.21 && pVal < 0.4) || (pVal > 0.57 && pVal < 0.672)) {
      transitionIntersections += r.pairIntersections
    }
  }

  // Integrity check on Lotus peak pose p=0.47 & Sapphire peak pose p=0.85
  evaluatePoseState(0.47, baked, false)
  const integ = checkGeometryIntegrity(petalVerts[24], idxArr)
  evaluatePoseState(0.85, baked, false)
  const integSapphire = checkGeometryIntegrity(petalVerts[20], idxArr)

  return {
    mode: 'offline-swept',
    baseSamples: baseSamples.length,
    totalEvaluatedSamples: cache.size,
    adaptiveSubdivisions,
    maxSubdivDepth,
    lotusIntersections,
    sapphireIntersections,
    rubyIntersections,
    transitionIntersections,
    rapidScrollIntersections,
    rapidSapphireIntersections,
    minLotusClearance: Number((Number.isFinite(minLotusClearance) ? minLotusClearance : 0).toFixed(5)),
    minSapphireClearance: Number((Number.isFinite(minSapphireClearance) ? minSapphireClearance : 0).toFixed(5)),
    meshWatertight: integ.meshWatertight && integSapphire.meshWatertight,
    degenerateTris: integ.degenerateTris + integSapphire.degenerateTris,
    nanNormals: integ.nanNormals + integSapphire.nanNormals,
    bakedAt: new Date().toISOString(),
  }
}

function bakeOffline() {
  const baked = {
    rArcBud: new Float32Array(BAKED_PETAL_SHELLS.rArcBud),
    rArcBloom: new Float32Array(PETAL_COUNT),
    shellCorrRose: new Float32Array(PETAL_COUNT),
    rArcLotusClosed: new Float32Array(PETAL_COUNT),
    rArcLotusOpen: new Float32Array(PETAL_COUNT),
    shellCorrLotus: new Float32Array(PETAL_COUNT),
    lotusRadCorr: new Float32Array(PETAL_COUNT),
    lotusTiltCorr: new Float32Array(PETAL_COUNT),
    lotusYCorr: new Float32Array(PETAL_COUNT),
    shingleSign: new Float32Array(BAKED_PETAL_SHELLS.shingleSign),
    audit: BAKED_PETAL_SHELLS.audit,
  }

  for (let i = 0; i < PETAL_COUNT; i++) {
    const t = i / (PETAL_COUNT - 1)
    const widthBloom = (0.34 + 0.8 * Math.pow(t, 0.62)) * (0.96 + petalSeeds[i].b * 0.07)
    baked.rArcBloom[i] = (0.068 + Math.pow(t, 0.84) * 0.38) / widthBloom + 0.24
    // Match tighter receptacle attachment + flared basal claw envelope cleanly
    baked.rArcLotusClosed[i] = 0.2 + Math.pow(t, 0.86) * 0.28
    baked.rArcLotusOpen[i] = 0.34 + Math.pow(t, 0.86) * 0.40
    baked.shellCorrRose[i] = 0
  }

  // Dense Lotus checkpoints strictly inside seated Act 2 Lotus range p = 0.40..0.57
  const lotusCheckpoints = []
  for (let k = 0; k <= 24; k++) lotusCheckpoints.push(0.4 + (k / 24) * 0.17)

  // Save best correction state seen across passes, keeping outer shells monotonically outside inner pushes
  let bestState = null
  let bestHits = Infinity
  let stalePasses = 0
  for (let pass = 0; pass < 25; pass++) {
    let totalLotusHits = 0
    for (const p of lotusCheckpoints) {
      const res = evaluatePoseState(p, baked, true)
      totalLotusHits += res.pairIntersections
      for (const h of res.hits) {
        if (h.avgV < 0.36) {
          baked.lotusRadCorr[h.iOut] = clamp(baked.lotusRadCorr[h.iOut] + 0.005, 0, 0.075)
        }
        baked.lotusTiltCorr[h.iOut] = clamp(baked.lotusTiltCorr[h.iOut] + 0.009, -0.04, 0.12)
        baked.shellCorrLotus[h.iOut] = clamp(baked.shellCorrLotus[h.iOut] + 0.005, 0, 0.075)
      }
    }
    // Strict non-decreasing shell carry-forward across outer ranks prevents pushing i into i+3
    for (let i = 1; i < PETAL_COUNT; i++) {
      baked.lotusRadCorr[i] = Math.max(baked.lotusRadCorr[i], baked.lotusRadCorr[i - 1])
      baked.lotusTiltCorr[i] = Math.max(baked.lotusTiltCorr[i], baked.lotusTiltCorr[i - 1])
      baked.shellCorrLotus[i] = Math.max(baked.shellCorrLotus[i], baked.shellCorrLotus[i - 1] * 0.96)
    }
    console.error(`bake pass ${pass + 1}: lotusHits=${totalLotusHits}`)
    if (totalLotusHits < bestHits) {
      bestHits = totalLotusHits
      bestState = {
        shellCorrLotus: new Float32Array(baked.shellCorrLotus),
        lotusRadCorr: new Float32Array(baked.lotusRadCorr),
        lotusTiltCorr: new Float32Array(baked.lotusTiltCorr),
        lotusYCorr: new Float32Array(baked.lotusYCorr),
      }
      stalePasses = 0
    } else if (++stalePasses >= 3) {
      break
    }
    if (totalLotusHits === 0) break
  }
  if (bestState) {
    baked.shellCorrLotus.set(bestState.shellCorrLotus)
    baked.lotusRadCorr.set(bestState.lotusRadCorr)
    baked.lotusTiltCorr.set(bestState.lotusTiltCorr)
    baked.lotusYCorr.set(bestState.lotusYCorr)
  }

  const audit = runSweptAudit(baked)
  baked.audit = audit

  const fmtF32 = (arr) =>
    `new Float32Array([${Array.from(arr)
      .map((n) => Number(n.toFixed(5)))
      .join(', ')}])`

  const fileContent = `export interface SweptCollisionAudit {
  mode: 'offline-swept'
  baseSamples: number
  totalEvaluatedSamples: number
  adaptiveSubdivisions: number
  maxSubdivDepth: number
  lotusIntersections: number
  rubyIntersections: number
  transitionIntersections: number
  rapidScrollIntersections: number
  minLotusClearance: number
  meshWatertight: boolean
  degenerateTris: number
  nanNormals: number
  bakedAt: string
}

export interface BakedPetalShells {
  rArcBud: Float32Array
  rArcBloom: Float32Array
  shellCorrRose: Float32Array
  rArcLotusClosed: Float32Array
  rArcLotusOpen: Float32Array
  shellCorrLotus: Float32Array
  lotusRadCorr: Float32Array
  lotusTiltCorr: Float32Array
  lotusYCorr: Float32Array
  shingleSign: Float32Array
  audit: SweptCollisionAudit
}

export const BAKED_PETAL_SHELLS: BakedPetalShells = {
  rArcBud: ${fmtF32(baked.rArcBud)},
  rArcBloom: ${fmtF32(baked.rArcBloom)},
  shellCorrRose: ${fmtF32(baked.shellCorrRose)},
  rArcLotusClosed: ${fmtF32(baked.rArcLotusClosed)},
  rArcLotusOpen: ${fmtF32(baked.rArcLotusOpen)},
  shellCorrLotus: ${fmtF32(baked.shellCorrLotus)},
  lotusRadCorr: ${fmtF32(baked.lotusRadCorr)},
  lotusTiltCorr: ${fmtF32(baked.lotusTiltCorr)},
  lotusYCorr: ${fmtF32(baked.lotusYCorr)},
  shingleSign: ${fmtF32(baked.shingleSign)},
  audit: ${JSON.stringify(audit, null, 2)},
}
`
  fs.writeFileSync(path.resolve('src/engine/bakedPetalShells.ts'), fileContent, 'utf8')
  return audit
}

const isBake = process.argv.includes('--bake')
const isDiag = process.argv.includes('--diag')
if (isDiag) {
  for (let p = 0.672; p <= 1.0001; p += 0.0005) {
    const pp = Number(p.toFixed(5))
    const res = evaluatePoseState(pp, BAKED_PETAL_SHELLS, true)
    if (res.pairIntersections > 0) {
      console.log(`p=${pp} pairs=${res.pairIntersections} minClear=${res.minClearance.toFixed(5)}`, res.hits.slice(0, 6))
    }
  }
  console.log('diag scan complete (Sapphire fine 0.672..1.00)')
} else {
  const report = isBake ? bakeOffline() : runSweptAudit(BAKED_PETAL_SHELLS)
  console.log(JSON.stringify(report, null, 2))
}
