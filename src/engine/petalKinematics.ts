import * as THREE from 'three'
import type { BakedPetalShells } from './bakedPetalShells'

export const PETAL_COUNT = 48
export const TAU = Math.PI * 2
export const GOLDEN = Math.PI * (3 - Math.sqrt(5))

export const clamp = (x: number, a = 0, b = 1): number => (x < a ? a : x > b ? b : x)
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a || 1))
  return t * t * (3 - 2 * t)
}
export const bump = (a: number, m: number, b: number, x: number): number =>
  x < m ? smooth(a, m, x) : 1 - smooth(m, b, x)
export const smoothQuintic = (t: number): number => {
  const c = clamp(t)
  return c * c * c * (c * (c * 6 - 15) + 10)
}

export function mulberry32(seed: number): () => number {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface PetalSeed {
  a: number
  b: number
  c: number
  d: number
}

export function generatePetalSeeds(): { petalSeeds: PetalSeed[]; stamenSeeds: Array<[number, number, number]> } {
  const rand = mulberry32(34)
  const petalSeeds = Array.from({ length: PETAL_COUNT }, () => ({
    a: rand(),
    b: rand(),
    c: rand(),
    d: rand(),
  }))
  const stamenSeeds = Array.from({ length: 64 }, () => [rand(), rand(), rand()] as [number, number, number])
  return { petalSeeds, stamenSeeds }
}

export interface TimelineState {
  bloom: number
  vort: number
  m1: number
  open: number
  warp: number
  burst: number
  m2: number
  flash: number
  dance: number
  crystalOpen: number
  crystalRadiance: number
  crystalMemory: number
}

export function computeTimelineInto(p: number, out: TimelineState): TimelineState {
  out.bloom = smooth(0.02, 0.2, p)
  out.vort = bump(0.215, 0.31, 0.415, p)
  out.m1 = smooth(0.275, 0.35, p)
  const openBase = smooth(0.385, 0.545, p)
  out.open = clamp(openBase * 0.72 + smooth(0.445, 0.545, p) * 0.28)
  out.warp = bump(0.565, 0.648, 0.695, p)
  out.burst = bump(0.585, 0.648, 0.672, p)
  out.m2 = smooth(0.638, 0.672, p)
  out.flash = bump(0.628, 0.662, 0.705, p)
  out.dance = smooth(0.86, 0.985, p)
  // Act 3 Celestial Sapphire 4-phase arc (u in 0..1 across p in [0.662, 1.00]):
  // 0-20% Awakening | 20-50% Unfolding | 50-70% Radiance plateau | 70-100% Eternal Memory
  const act3U = clamp((p - 0.662) / (1.0 - 0.662))
  out.crystalOpen = clamp(
    smooth(0.04, 0.22, act3U) * 0.14 +
      smooth(0.20, 0.50, act3U) * 0.82 +
      smooth(0.50, 0.68, act3U) * 0.04,
  )
  out.crystalRadiance = bump(0.42, 0.60, 0.84, act3U)
  out.crystalMemory = smooth(0.70, 0.98, act3U)
  return out
}

export function computeTimeline(p: number): TimelineState {
  return computeTimelineInto(p, {
    bloom: 0,
    vort: 0,
    m1: 0,
    open: 0,
    warp: 0,
    burst: 0,
    m2: 0,
    flash: 0,
    dance: 0,
    crystalOpen: 0,
    crystalRadiance: 0,
    crystalMemory: 0,
  })
}

export class Pose {
  p = new THREE.Vector3()
  q = new THREE.Quaternion()
  az = 0
  rad = 0
  h = 0
  tilt = 0
  isPolar = true
  s = 1
  curl = 0
  cup = 1
  glow = 0
  fade = 1
}

export interface FrameCtx {
  time: number
  open: number
  crystalOpen: number
  crystalMemory: number
  act3U: number
  dance: number
  spin: number
  euler: THREE.Euler
  tmp: THREE.Vector3
  ringTilt: THREE.Euler
}

const _pe = new THREE.Euler()
export function polar(
  pt: Pose,
  az: number,
  tilt: number,
  radius: number,
  height: number,
  scale: number,
  curl = 0,
  cup = 1,
  glow = 0,
): void {
  pt.isPolar = true
  pt.az = az
  pt.rad = radius
  pt.h = height
  pt.tilt = tilt
  pt.p.set(Math.cos(az) * radius, height, Math.sin(az) * radius)
  pt.q.setFromEuler(_pe.set(tilt, Math.PI * 0.5 - az, 0, 'YXZ'))
  pt.s = scale
  pt.curl = curl
  pt.cup = cup
  pt.glow = glow
  pt.fade = 1
}

export function blendPose(out: Pose, a: Pose, b: Pose, t: number): void {
  if (a.isPolar && b.isPolar) {
    out.isPolar = true
    const dAz = ((((b.az - a.az + Math.PI) % TAU) + TAU) % TAU) - Math.PI
    out.az = a.az + dAz * t
    out.rad = lerp(a.rad, b.rad, t)
    out.h = lerp(a.h, b.h, t)
    out.tilt = lerp(a.tilt, b.tilt, t)
    out.p.set(Math.cos(out.az) * out.rad, out.h, Math.sin(out.az) * out.rad)
    out.q.setFromEuler(_pe.set(out.tilt, Math.PI * 0.5 - out.az, 0, 'YXZ'))
  } else {
    out.isPolar = false
    out.p.lerpVectors(a.p, b.p, t)
    out.q.slerpQuaternions(a.q, b.q, t)
  }
  out.s = lerp(a.s, b.s, t)
  out.curl = lerp(a.curl, b.curl, t)
  out.cup = lerp(a.cup, b.cup, t)
  out.glow = lerp(a.glow, b.glow, t)
  out.fade = lerp(a.fade, b.fade, t)
}

export function poseBud(i: number, N: number, pt: Pose): void {
  const t = i / (N - 1)
  const rBase = 0.055 + Math.pow(t, 0.88) * 0.34
  const yBase = 0.075 * (1 - t) - 0.025 * t
  const tilt = 0.035 + Math.pow(t, 0.9) * 0.24
  const width = 0.32 + 0.74 * Math.pow(t, 0.6)
  const curl = lerp(0.34, 0.16, Math.pow(t, 0.75))
  const cup = lerp(0.24, 0.3, t)
  polar(pt, i * GOLDEN, tilt, rBase, yBase, width, curl, cup, 0)
}

export function poseA1(i: number, N: number, pt: Pose, ctx: FrameCtx, seed: PetalSeed): void {
  const t = i / (N - 1)
  const sway = Math.sin(ctx.time * 0.9 + i) * 0.01
  const tilt = lerp(0.14, 1.28, Math.pow(t, 0.78)) + (seed.c - 0.5) * 0.016 + sway
  const rBase = 0.068 + Math.pow(t, 0.84) * 0.38
  const yBase = 0.05 * (1 - t) - 0.045 * t
  const scale = (0.34 + 0.8 * Math.pow(t, 0.62)) * (0.96 + seed.b * 0.07)
  const curl = lerp(0.12, -0.14, t)
  const cup = lerp(0.42, 0.36, t)
  polar(pt, i * GOLDEN + (seed.d - 0.5) * 0.032, tilt, rBase, yBase, scale, curl, cup, 0.05)
}

export function poseA2(
  i: number,
  N: number,
  pt: Pose,
  ctx: FrameCtx,
  seed: PetalSeed,
  baked?: BakedPetalShells,
): void {
  // Continuous phyllotactic lotus calyx: purposeful 5/8 parastichy rhythm + organic chalice silhouette
  const t = i / (N - 1)
  const h5 = Math.sin(i * (TAU / 5) + 0.4)
  const h8 = Math.cos(i * (TAU / 8) - 0.25)
  const delayJitter = h5 * 0.028 + (seed.a - 0.5) * 0.018
  const petalOpen = smoothQuintic(clamp(ctx.open * 1.44 - (1 - t) * 0.4 + delayJitter))

  const az = i * GOLDEN + (seed.d - 0.5) * 0.018
  const radCorr = baked ? baked.lotusRadCorr[i] : 0
  const yCorr = baked ? baked.lotusYCorr[i] : 0
  const tiltCorr = baked ? baked.lotusTiltCorr[i] : 0

  const rBase = 0.148 + Math.pow(t, 0.92) * 0.142 + radCorr
  const yBase = 0.056 * (1 - Math.pow(t, 0.85)) - 0.036 * Math.pow(t, 1.25) + yCorr

  const tiltClosed = lerp(0.14, 0.82, Math.pow(t, 0.82))
  const tiltOpen = lerp(0.28, 1.16, Math.pow(t, 0.82))
  const sway = Math.sin(ctx.time * 0.72 + i * 0.8) * 0.01
  const tilt =
    lerp(tiltClosed, tiltOpen, petalOpen) +
    h8 * 0.018 * (0.4 + 0.6 * t) +
    h5 * 0.014 * smooth(0.15, 0.8, t) +
    (seed.c - 0.5) * 0.014 +
    tiltCorr +
    sway

  const scale = lerp(0.5, 1.0, Math.pow(t, 0.64)) * (0.95 + 0.045 * h5 + (seed.b - 0.5) * 0.04)
  const curl = lerp(0.16, -0.14, Math.pow(t, 0.82)) - petalOpen * 0.08 * t + h8 * 0.02
  const cup = lerp(0.54, 0.36, t) * (1 - petalOpen * 0.14)
  const glow = lerp(0.22, 0.0, smooth(0.15, 0.72, t))
  polar(pt, az, tilt, rBase, yBase, scale, curl, cup, glow)
}

const _memQ = new THREE.Quaternion()
const _memEuler = new THREE.Euler()

export function poseA3(i: number, N: number, pt: Pose, ctx: FrameCtx, seed: PetalSeed): void {
  // 48-petal Celestial Sapphire allocation: 8 Inner Crown + 10 Mid Sculpture + 14 Outer Radiance/Memory + 16 Retired Portal
  if (i >= 32) {
    const k = i - 32
    const az = (k / 16) * TAU
    pt.isPolar = false
    pt.p.set(Math.cos(az) * 6.8, -1.6 - (k % 3) * 0.35, Math.sin(az) * 6.8)
    pt.q.setFromEuler(ctx.euler.set(0.4, -az, 0.2, 'YXZ'))
    pt.s = 1e-4
    pt.curl = 0
    pt.cup = 0.5
    pt.glow = 0
    pt.fade = 0
    return
  }

  let tierNorm = 0
  let az = 0
  let rBase = 0.14
  let yBase = 0.04
  let tiltClosed = 0.25
  let tiltOpen = 0.6
  let scale = 0.7
  let curlClosed = 0.14
  let curlOpen = -0.1

  if (i < 8) {
    // Tier 1: 8 Inner Crown petals (continuous phyllotactic spiral welded to upper receptacle r=0.094..0.114)
    const u = i / 7
    const alt = i % 2
    tierNorm = 0.08 + u * 0.18
    az = i * GOLDEN + (seed.d - 0.5) * 0.016
    rBase = 0.094 + u * 0.02
    yBase = 0.024 - u * 0.02
    tiltClosed = 0.14 + u * 0.21 + alt * 0.01
    tiltOpen = 0.4 + u * 0.25 + alt * 0.022
    scale = (0.58 + u * 0.08) * (0.96 + seed.b * 0.05)
    curlClosed = 0.17 - u * 0.04
    curlOpen = -0.02 - u * 0.06
  } else if (i < 18) {
    // Tier 2: 10 Mid Sculptural petals (continuous phyllotactic spiral outside Tier 1, r=0.122..0.136)
    const j = i - 8
    const u = j / 9
    const alt = j % 2
    tierNorm = 0.32 + u * 0.26
    az = i * GOLDEN + (seed.d - 0.5) * 0.016
    rBase = 0.122 + u * 0.014
    yBase = 0.0 - u * 0.018
    tiltClosed = 0.39 + u * 0.17 + alt * 0.01
    tiltOpen = 0.74 + u * 0.24 + alt * 0.024
    scale = (0.8 + u * 0.08) * (0.96 + seed.b * 0.05)
    curlClosed = 0.12 - u * 0.04
    curlOpen = -0.11 - u * 0.08
  } else {
    // Tier 3: 14 Outer Radiance -> Eternal Memory petals (r=0.156..0.188)
    const k = i - 18
    const u = k / 13
    const alt = k % 2
    tierNorm = 0.64 + u * 0.36
    az = i * GOLDEN + (seed.d - 0.5) * 0.016
    rBase = 0.156 + u * 0.032
    yBase = -0.032 - u * 0.034
    tiltClosed = 0.6 + u * 0.25 + alt * 0.012
    tiltOpen = 1.08 + u * 0.33 + alt * 0.024
    scale = (0.96 + u * 0.1) * (0.96 + seed.b * 0.05)
    curlClosed = 0.07 - u * 0.04
    curlOpen = -0.2 - u * 0.1
  }

  // Outer tiers unfold earlier; Tier 1 & 2 gently poise inward slightly as Tier 3 releases in Eternal Memory (70-100%)
  const localOpen = smoothQuintic(clamp(ctx.crystalOpen * 1.24 - (1 - tierNorm) * 0.2))
  const memExhale = i < 18 ? -ctx.crystalMemory * (0.02 + (1 - tierNorm) * 0.025) : 0
  const sway = Math.sin(ctx.time * 0.85 + i * 0.9) * 0.012 * (0.35 + 0.65 * localOpen)
  const tilt = lerp(tiltClosed, tiltOpen, localOpen) + memExhale + (seed.c - 0.5) * 0.02 + sway
  const curl = lerp(curlClosed, curlOpen, localOpen)
  const cup = lerp(0.56, 0.38, tierNorm) * (1 - localOpen * 0.12)
  const glow = lerp(0.14, 0.45, localOpen) * (1 - tierNorm * 0.35)
  polar(pt, az, tilt, rBase, yBase, scale, curl, cup, glow)

  // Deterministic, 100%-reversible Eternal Memory detachment for the 14 outer petals (act3U >= 0.70)
  if (i >= 18 && ctx.act3U > 0.7) {
    const k = i - 18
    // Peel outermost-to-innermost along the golden spiral (137.5° steps) so neighbors never collide radially
    const order = (13 - k) / 13
    const dStart = 0.7 + order * 0.155
    const det = smooth(dStart, dStart + 0.145, ctx.act3U)
    if (det > 1e-4) {
      const peelOut = smooth(0.0, 0.38, det)
      const radNow = rBase + peelOut * 0.78 + Math.pow(det, 1.38) * 1.68
      const swirl = Math.pow(smooth(0.18, 1.0, det), 1.65) * 1.32 + Math.sin(ctx.time * 0.45 + k) * 0.03 * det
      const theta = az + swirl
      const dip = -0.032 * Math.sin(clamp(det / 0.24) * Math.PI)
      const yNow = yBase + dip + Math.pow(smooth(0.16, 1.0, det), 1.1) * 2.48
      const tiltNow = lerp(tilt, 1.48 + (seed.c - 0.5) * 0.08, smooth(0.14, 0.76, det))
      const sNow = scale * (1 - 0.34 * smooth(0.45, 1.0, det))
      const curlNow = lerp(curl, -0.05, det * 0.72)
      const cupNow = lerp(cup, 0.24, smooth(0.2, 0.85, det))
      const fadeNow = 1 - smooth(0.54, 1.0, det)

      polar(pt, theta, tiltNow, radNow, yNow, sNow, curlNow, cupNow, glow * fadeNow)
      // Subtle local-space spine roll around the petal's own axis (never world X/Z tumbling)
      _memQ.setFromEuler(_memEuler.set(0, 0, det * 0.24 * (seed.d - 0.5), 'YXZ'))
      pt.q.multiply(_memQ)
      pt.isPolar = false
      pt.fade = fadeNow
    }
  }
}

export function poseVortex(i: number, N: number, pt: Pose, ctx: FrameCtx, seed: PetalSeed): void {
  const t = i / (N - 1)
  const a = i * GOLDEN * 3 + ctx.spin * (0.9 + seed.a * 0.8)
  const R = 1.1 + t * 2.4 + Math.sin(ctx.spin * 0.7 + i) * 0.25
  pt.isPolar = false
  pt.p.set(Math.cos(a) * R, (t - 0.5) * 4.0 + 0.5 + Math.sin(ctx.spin * 1.3 + i * 2) * 0.25, Math.sin(a) * R)
  pt.q.setFromEuler(ctx.euler.set(ctx.spin * 1.7 + seed.b * TAU, ctx.spin * 1.1 + seed.c * TAU, ctx.spin * 0.8 + seed.d * TAU, 'XYZ'))
  pt.s = 0.56 + seed.a * 0.3
  pt.curl = (seed.b - 0.5) * 1.1
  pt.cup = 0.9
  pt.glow = 0.35
}

export function poseBurst(i: number, N: number, pt: Pose, ctx: FrameCtx, seed: PetalSeed): void {
  const y = 1 - ((i + 0.5) / N) * 2
  const rr = Math.sqrt(1 - y * y)
  const th = i * GOLDEN
  const R = 5.0 + seed.a * 6.0
  pt.isPolar = false
  pt.p.set(Math.cos(th) * rr * R, y * R * 0.6 + 0.3, Math.sin(th) * rr * R)
  pt.q.setFromEuler(ctx.euler.set(ctx.spin * 2 + seed.b * TAU, ctx.spin * 1.3 + seed.c * TAU, seed.d * TAU, 'XYZ'))
  pt.s = 0.9
  pt.curl = 0
  pt.cup = 0.55
  pt.glow = 1.0
}

export function buildOrganicPetalGeometry(segU: number, segV: number): THREE.BufferGeometry {
  const cols = segU + 1
  const rows = segV + 1
  const stride = cols * rows
  const vertCount = stride * 2

  const positions = new Float32Array(vertCount * 3)
  const uvs = new Float32Array(vertCount * 2)
  const thick = new Float32Array(vertCount * 2)
  const indices: number[] = []

  for (let side = 0; side < 2; side++) {
    const sign = side === 0 ? 1 : -1
    const vOffset = side * stride
    for (let iy = 0; iy < rows; iy++) {
      // Cluster longitudinal subdivisions toward the pointed tip for silky close-up curvature
      const tV = iy / segV
      const v = lerp(tV, 1 - Math.pow(1 - tV, 1.38), 0.58)
      const vMask = Math.pow(Math.max(0, Math.sin(Math.pow(v, 0.72) * Math.PI) * (1 - 0.44 * v)), 0.55)
      for (let ix = 0; ix < cols; ix++) {
        // Cosine cluster toward lateral petal edges to prevent silhouette polygonization
        const tU = ix / segU
        const u = lerp(tU, 0.5 - 0.5 * Math.cos(Math.PI * tU), 0.52)
        const i = vOffset + iy * cols + ix
        positions[i * 3] = u - 0.5
        positions[i * 3 + 1] = v
        positions[i * 3 + 2] = 0
        uvs[i * 2] = u
        uvs[i * 2 + 1] = v

        const isEdge = ix === 0 || ix === segU || iy === 0 || iy === segV
        let halfThick = 0
        if (!isEdge) {
          const pu = u * 2 - 1
          const centerSpine = Math.exp(-pu * pu * 2.8) * (1 - smooth(0.3, 0.96, v))
          const uMask = Math.pow(Math.max(0, Math.sin(u * Math.PI)), 0.65)
          halfThick = (0.0024 + 0.0092 * centerSpine) * uMask * vMask
        }
        thick[i * 2] = sign
        thick[i * 2 + 1] = halfThick
      }
    }
  }

  for (let iy = 0; iy < segV; iy++) {
    for (let ix = 0; ix < segU; ix++) {
      const a = iy * cols + ix
      const b = a + 1
      const c = (iy + 1) * cols + ix + 1
      const d = (iy + 1) * cols + ix
      // Flip diagonal at corner quads so no interior edge bridges two boundary vertices
      if ((ix === segU - 1 && iy === 0) || (ix === 0 && iy === segV - 1)) {
        indices.push(a, b, d, b, c, d)
      } else {
        indices.push(a, b, c, a, c, d)
      }
    }
  }

  for (let iy = 0; iy < segV; iy++) {
    for (let ix = 0; ix < segU; ix++) {
      const a = stride + iy * cols + ix
      const b = a + 1
      const c = stride + (iy + 1) * cols + ix + 1
      const d = stride + (iy + 1) * cols + ix
      if ((ix === segU - 1 && iy === 0) || (ix === 0 && iy === segV - 1)) {
        indices.push(a, d, b, b, d, c)
      } else {
        indices.push(a, c, b, a, d, c)
      }
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setAttribute('aThick', new THREE.BufferAttribute(thick, 2))
  geo.setIndex(indices)
  return geo
}

export interface PetalShaderParamsCPU {
  time: number
  len: number
  wid: number
  round: number
  cup: number
  curl: number
  roll: number
  ripple: number
  flutter: number
  shellClear: number
  openAmt: number
  wrapMix: number
  lotusGeom: number
  orbMix: number
  dynCurl: number
  dynCupMul: number
  dynPhase: number
  rank: number
  randVar: number
  asym: number
  rArcBud: number
  rArcBloom: number
  shellCorrRose: number
  rArcLotusClosed: number
  rArcLotusOpen: number
  shellCorrLotus: number
  shingleSign: number
  shingleSignLotus: number
}

export function evalPetalPos3DCPU(uCoord: number, vCoord: number, pr: PetalShaderParamsCPU, out: THREE.Vector3): THREE.Vector3 {
  const pu = clamp(uCoord * 2 - 1, -1, 1)
  const pv = clamp(vCoord, 0, 1)
  const rank = pr.rank
  const cRank = clamp(rank / 0.66)

  // Slender botanical acuminate boat-shaped lotus profile (finite curvature at tip, zero triangle point)
  const lBlade = Math.pow(Math.max(0, Math.sin(Math.pow(Math.max(pv, 1e-4), 0.78) * Math.PI)), 0.88)
  const lBelly = 0.72 + 0.32 * smooth(0.18, 0.58, pv)
  const lNeck = 1.0 - 0.18 * smooth(0.65, 1.0, pv)
  const lotusW = (0.1 + 0.9 * lBlade) * lBelly * lNeck

  const rise = smooth(0, 0.44, pv)
  const capT = Math.max(0, (pv - 0.58) / 0.425)
  const cap = Math.sqrt(Math.max(0.008, 1 - capT * capT))
  const roseW = (0.14 + 0.86 * rise) * cap

  const crystalW = Math.sin(Math.PI * Math.pow(Math.max(pv, 1e-4), 0.78))
  const softPetalW = lerp(lotusW, roseW, smooth(0.36, 1.0, pr.round))
  const baseProfileW = lerp(crystalW, softPetalW, smooth(0.0, 0.36, pr.round))

  // Art-Nouveau elongated acuminate Sapphire blade with clasped root collar (no diamond shoulder)
  const cClaw = lerp(0.18, 1.0, smooth(0.0, 0.44, pv))
  const cBody = Math.pow(Math.max(0, Math.sin(Math.pow(Math.max(pv, 1e-4), 0.78) * Math.PI)), 0.82)
  const cTaper = 1.0 - 0.24 * smooth(0.6, 1.0, pv)
  const cAsymW = 1.0 + pr.asym * 0.12 * Math.sin(pv * 4.2) * smooth(0.26, 0.85, pv)
  const crysBladeW = clamp(cClaw * cBody * cTaper * cAsymW, 0.0, 1.15)
  const profileW = lerp(baseProfileW, crysBladeW, pr.orbMix)

  const lenMod = 1.0 + pr.asym * 0.05
  const minW = lerp(lerp(0.02, 0.006, pr.lotusGeom), 0.005, pr.orbMix)
  const halfW = Math.max(profileW, minW) * pr.wid * pr.len * lenMod * 0.5

  const freeAmp = lerp(0.12, 1.0, clamp(pr.openAmt))
  const cleft =
    Math.exp(-pu * pu * 12.0) * smooth(0.88, 1.0, pv) * 0.014 * smooth(0.4, 1.0, pr.round) * (1 - pr.lotusGeom) * (1 - pr.orbMix)
  const rippleAtten = lerp(lerp(1.0, 0.22, pr.lotusGeom), 0.35, pr.orbMix)
  const edgeWave =
    Math.sin(pu * 3.1 + pr.randVar * TAU) *
    smooth(0.62, 1.0, pv) *
    (0.005 + smooth(0.4, 1.0, pr.round) * 0.007) *
    pr.len *
    freeAmp *
    rippleAtten
  const wave =
    pr.ripple *
    Math.sin(pu * 9.0 + pv * 5.2 + pr.time * 1.65 + pr.dynPhase * 7.0) *
    (pu * pu) *
    0.018 *
    pr.len *
    freeAmp *
    rippleAtten
  const wind = Math.sin(pr.time * 1.45 + pr.dynPhase * TAU + pv * 2.0) * pr.flutter * pv * pv

  const baseArcRose = lerp(pr.rArcBud, pr.rArcBloom, clamp(pr.openAmt))
  const baseArcLotus = lerp(pr.rArcLotusClosed, pr.rArcLotusOpen, clamp(pr.openAmt))
  const baseArcBot = lerp(baseArcRose, baseArcLotus, pr.lotusGeom)
  const baseArcCrys = lerp(0.24, 0.48, clamp(pr.openAmt)) * (0.82 + 0.52 * cRank)
  const baseArc = lerp(baseArcBot, baseArcCrys, pr.orbMix)
  const shellCorr = lerp(lerp(pr.shellCorrRose, pr.shellCorrLotus, pr.lotusGeom), 0.028 * cRank, pr.orbMix)
  const shingleSign = lerp(pr.shingleSign, pr.shingleSignLotus, pr.lotusGeom)

  const rArc = Math.max(0.14, baseArc * (0.76 + 0.42 * Math.sin(clamp(pv, 0.08, 0.94) * 2.45)))
  const rawAng = (pu * halfW) / rArc
  const maxAng = lerp(1.38, 1.08, clamp(pr.openAmt))
  const ang = clamp(rawAng, -maxAng, maxAng)
  const wrapX = rArc * Math.sin(ang)
  const wrapZ = -rArc * (1.0 - Math.cos(ang))

  const cupProfile = pu * pu * (0.85 + 0.15 * Math.sin(pu * pu * 1.5708))
  const flatCupZ =
    -pr.cup *
    pr.dynCupMul *
    cupProfile *
    smooth(0.03, 0.36, pv) *
    (1.0 - 0.22 * smooth(0.76, 1.0, pv)) *
    (pr.wid * pr.len * 0.36)
  const keelZ =
    -0.028 *
    (1.0 - Math.abs(pu)) *
    smooth(0.04, 0.42, pv) *
    (1.0 - 0.45 * smooth(0.7, 1.0, pv)) *
    pr.len *
    pr.lotusGeom
  const lotusFlareZ =
    smooth(0.0, 0.34, pv) *
    (1.0 - smooth(0.42, 0.96, pv)) *
    (0.025 + rank * 0.095) *
    pr.len *
    pr.lotusGeom

  // Sapphire inflected S-curve spine + sculpted central crystal ridge + smooth root-to-shell flare
  const cBellyOut = Math.sin(smooth(0.02, 0.52, pv) * Math.PI) * (0.032 + 0.068 * cRank) * pr.len * pr.orbMix
  const cMidSweep = -Math.sin(smooth(0.32, 0.88, pv) * Math.PI) * (0.042 - 0.016 * clamp(pr.openAmt)) * pr.len * pr.orbMix
  const cTipHook =
    Math.pow(smooth(0.66, 1.0, pv), 1.45) *
    (0.02 + 0.068 * clamp(pr.openAmt)) *
    (0.65 + 0.45 * cRank) *
    pr.len *
    pr.orbMix
  const cRidge =
    (1.0 - smooth(0.0, 0.62, Math.abs(pu))) *
    smooth(0.08, 0.42, pv) *
    (1.0 - 0.55 * smooth(0.75, 1.0, pv)) *
    0.018 *
    pr.len *
    pr.orbMix

  const belly =
    Math.sin(pv * Math.PI) * (0.014 + rank * 0.068 + shellCorr) * smooth(0.0, 0.34, pv) * pr.len * pr.shellClear
  const bend = pr.curl + pr.dynCurl + wind
  const archZ = -bend * Math.pow(Math.max(smooth(0.18, 1.0, pv), 1e-4), 1.65) * pr.len * 0.3
  const lip = smooth(0.68, 1.0, pv)
  const lipScale = lerp(0.28, 1.0, smooth(0.15, 0.95, rank)) * freeAmp
  const rollZ = pr.roll * lip * lip * (0.55 + 0.45 * pu * pu) * pr.len * 0.16 * lipScale

  const shingleZ =
    pu * shingleSign * 0.014 * smooth(0.12, 0.85, pv) * (pr.wid * pr.len) * pr.shellClear * (0.55 + 0.45 * freeAmp)
  const cTwist = pr.asym * (0.22 + 0.18 * cRank) * smooth(0.22, 0.96, pv) * pr.orbMix
  const swirl = 0.065 * shingleSign * (1.0 - smooth(0.0, 0.65, rank)) * pv * pr.shellClear + pr.asym * 0.035 * pv + cTwist
  const leanX =
    pr.asym * 0.032 * pv * pv * pr.lotusGeom +
    pr.asym * 0.055 * Math.sin(pv * 4.4) * smooth(0.26, 0.95, pv) * pr.len * pr.orbMix

  const px0 = lerp(pu * halfW, wrapX, pr.wrapMix) + leanX
  const pz0 =
    lerp(flatCupZ, wrapZ * (0.72 + 0.28 * pr.dynCupMul * pr.cup), pr.wrapMix) +
    keelZ +
    lotusFlareZ +
    cBellyOut +
    cMidSweep +
    cTipHook +
    cRidge +
    belly +
    archZ +
    rollZ +
    shingleZ +
    wave +
    edgeWave

  const ct = Math.cos(swirl)
  const st = Math.sin(swirl)
  return out.set(px0 * ct - pz0 * st, (pv - cleft) * pr.len * lenMod, px0 * st + pz0 * ct)
}

const _pPos = new THREE.Vector3()
const _pU = new THREE.Vector3()
const _pV = new THREE.Vector3()
const _dU = new THREE.Vector3()
const _dV = new THREE.Vector3()
const _surfN = new THREE.Vector3()

export function fillPetalWorldVerticesCPU(
  uvArr: ArrayLike<number>,
  thickArr: ArrayLike<number>,
  vertCount: number,
  pr: PetalShaderParamsCPU,
  instanceMatrix: THREE.Matrix4,
  outXYZ: Float32Array,
): void {
  const eps = 0.008
  for (let vi = 0; vi < vertCount; vi++) {
    const u = uvArr[vi * 2]
    const v = uvArr[vi * 2 + 1]
    const sign = thickArr[vi * 2]
    const halfT = thickArr[vi * 2 + 1]

    evalPetalPos3DCPU(u, v, pr, _pPos)
    const su = u > 0.98 ? -eps : eps
    const sv = v > 0.98 ? -eps : eps
    evalPetalPos3DCPU(u + su, v, pr, _pU)
    evalPetalPos3DCPU(u, v + sv, pr, _pV)

    _dU.subVectors(_pU, _pPos).multiplyScalar(Math.sign(su))
    _dV.subVectors(_pV, _pPos).multiplyScalar(Math.sign(sv))
    _surfN.crossVectors(_dU, _dV)
    if (_surfN.lengthSq() > 1e-12) _surfN.normalize()
    else _surfN.set(0, 0, 1)

    _pPos.addScaledVector(_surfN, sign * halfT * pr.len)
    _pPos.applyMatrix4(instanceMatrix)
    outXYZ[vi * 3] = _pPos.x
    outXYZ[vi * 3 + 1] = _pPos.y
    outXYZ[vi * 3 + 2] = _pPos.z
  }
}
