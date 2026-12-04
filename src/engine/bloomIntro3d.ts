import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { BAKED_PETAL_SHELLS, type SweptCollisionAudit } from './bakedPetalShells'
import { CelestialMonarchSystem } from './celestialMonarch'
import {
  FrameCtx,
  GOLDEN,
  PETAL_COUNT,
  PetalSeed,
  Pose,
  TAU,
  type TimelineState,
  blendPose,
  buildOrganicPetalGeometry,
  bump,
  clamp,
  computeTimeline,
  computeTimelineInto,
  generatePetalSeeds,
  lerp,
  mulberry32,
  poseA1,
  poseA2,
  poseA3,
  poseBud,
  poseBurst,
  poseVortex,
  smooth,
  smoothQuintic,
} from './petalKinematics'

export interface IntroLoadProgress {
  pct: number
  msg: string
  done?: boolean
  failed?: boolean
}

const WHITE_COL = new THREE.Color(1, 1, 1)
const CLAY_COL = new THREE.Color('#8c8e92')
const CLAY_POD_COL = new THREE.Color('#9a9b9f')
const CHAMPAGNE_SEED_COL = new THREE.Color('#8a6b32')
const CHAMPAGNE_ANT_COL = new THREE.Color('#e8c672')
const CHAMPAGNE_ANT_EM = new THREE.Color('#c89b3c')
const fract = (x: number) => x - Math.floor(x)

function hash2(x: number, y: number): number {
  return fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453123)
}

function valueNoise(x: number, y: number): number {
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

function fbm(x: number, y: number, octaves = 3): number {
  let sum = 0
  let amp = 0.5
  let freq = 1
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, y * freq)
    freq *= 2.03
    amp *= 0.5
  }
  return sum
}

/* ---------------- ÉN Photographic Texture Extraction & Baking ---------------- */

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

function buildSobelNormalCanvas(heightField: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const d = img.data
  const idx = (x: number, y: number) => {
    const cx = x < 0 ? 0 : x >= size ? size - 1 : x
    const cy = y < 0 ? 0 : y >= size ? size - 1 : y
    return heightField[cy * size + cx]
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
      const invLen = 1 / Math.hypot(nx, ny, nz)
      nx *= invLen
      ny *= invLen
      nz *= invLen
      const off = (y * size + x) * 4
      d[off] = Math.round((nx * 0.5 + 0.5) * 255)
      d[off + 1] = Math.round((ny * 0.5 + 0.5) * 255)
      d[off + 2] = Math.round((nz * 0.5 + 0.5) * 255)
      d[off + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return c
}

function buildPercentileRamp(samples: Array<{ l: number; r: number; g: number; b: number }>): Uint8Array | null {
  if (samples.length < 32) return null
  samples.sort((a, b) => a.l - b.l)
  const ramp = new Uint8Array(64 * 3)
  for (let i = 0; i < 64; i++) {
    const t = (i / 63) * 0.88
    const center = Math.floor(t * (samples.length - 1))
    const halfWin = Math.max(2, Math.floor(samples.length * 0.03))
    const s0 = Math.max(0, center - halfWin)
    const s1 = Math.min(samples.length - 1, center + halfWin)
    let sr = 0
    let sg = 0
    let sb = 0
    const count = s1 - s0 + 1
    for (let j = s0; j <= s1; j++) {
      sr += samples[j].r
      sg += samples[j].g
      sb += samples[j].b
    }
    ramp[i * 3] = Math.round(sr / count)
    ramp[i * 3 + 1] = Math.round(sg / count)
    ramp[i * 3 + 2] = Math.round(sb / count)
  }
  return ramp
}

function paintPetalCanvasRows(
  canvas: HTMLCanvasElement,
  img: ImageData,
  pyStart: number,
  pyEnd: number,
  fallbackStops: [number[], number[], number[]],
  ramp?: Uint8Array | null,
  patchNoise?: Float32Array | null,
  basalTint?: [number, number, number],
): void {
  const size = canvas.width
  const d = img.data
  const [c0, c1, c2] = fallbackStops

  for (let py = pyStart; py < pyEnd; py++) {
    const v = 1 - py / (size - 1)
    for (let px = 0; px < size; px++) {
      const u = (px / (size - 1)) * 2 - 1
      const radialEdge = clamp(Math.hypot(u * 0.78, (v - 0.54) * 1.08))
      const fanAngle = Math.atan2(u * 0.85, v + 0.24)
      const veinSoft = Math.pow(0.5 + 0.5 * Math.cos(fanAngle * 22 + fbm(u * 4, v * 5, 2) * 1.2), 3)
      const velvetMicro = fbm(u * 26 + 4.1, v * 32 + 9.3, 3) - 0.5
      const patchDim = patchNoise ? Math.round(Math.sqrt(patchNoise.length)) : 0
      const photoPatch = patchNoise
        ? patchNoise[((py >> 1) % patchDim) * patchDim + ((px >> 1) % patchDim)] * 0.7
        : 0

      let t =
        0.08 +
        0.54 * smooth(0.06, 0.68, v) +
        0.26 * smooth(0.60, 0.99, v) +
        0.08 * radialEdge -
        veinSoft * 0.024 +
        velvetMicro * 0.045 +
        photoPatch * 0.08
      t = clamp(t)

      let r: number
      let g: number
      let b: number
      if (ramp) {
        const fi = t * 63
        const i0 = Math.floor(fi)
        const i1 = Math.min(63, i0 + 1)
        const frac = fi - i0
        r = lerp(ramp[i0 * 3], ramp[i1 * 3], frac)
        g = lerp(ramp[i0 * 3 + 1], ramp[i1 * 3 + 1], frac)
        b = lerp(ramp[i0 * 3 + 2], ramp[i1 * 3 + 2], frac)
      } else if (t < 0.45) {
        const k = t / 0.45
        r = lerp(c0[0], c1[0], k)
        g = lerp(c0[1], c1[1], k)
        b = lerp(c0[2], c1[2], k)
      } else {
        const k = (t - 0.45) / 0.55
        r = lerp(c1[0], c2[0], k)
        g = lerp(c1[1], c2[1], k)
        b = lerp(c1[2], c2[2], k)
      }

      if (basalTint) {
        const nectar = (1 - smooth(0.02, 0.14, v)) * (1 - smooth(0.25, 0.85, Math.abs(u)))
        r = lerp(r, basalTint[0], nectar * 0.48)
        g = lerp(g, basalTint[1], nectar * 0.48)
        b = lerp(b, basalTint[2], nectar * 0.48)
      }

      const off = (py * size + px) * 4
      d[off] = Math.round(clamp(r / 255) * 255)
      d[off + 1] = Math.round(clamp(g / 255) * 255)
      d[off + 2] = Math.round(clamp(b / 255) * 255)
      d[off + 3] = 255
    }
  }
}

function paintPetalCanvas(
  canvas: HTMLCanvasElement,
  fallbackStops: [number[], number[], number[]],
  ramp?: Uint8Array | null,
  patchNoise?: Float32Array | null,
  basalTint?: [number, number, number],
): void {
  const size = canvas.width
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(size, size)
  paintPetalCanvasRows(canvas, img, 0, size, fallbackStops, ramp, patchNoise, basalTint)
  ctx.putImageData(img, 0, 0)
}

async function paintPetalCanvasAsync(
  canvas: HTMLCanvasElement,
  yieldFn: () => Promise<void>,
  aborted: () => boolean,
  fallbackStops: [number[], number[], number[]],
  ramp?: Uint8Array | null,
  patchNoise?: Float32Array | null,
  basalTint?: [number, number, number],
  budgetMs = 5,
): Promise<void> {
  const size = canvas.width
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const stepRows = 16
  let sliceStart = performance.now()
  for (let py = 0; py < size; py += stepRows) {
    if (aborted()) return
    paintPetalCanvasRows(canvas, img, py, Math.min(size, py + stepRows), fallbackStops, ramp, patchNoise, basalTint)
    if (performance.now() - sliceStart >= budgetMs && py + stepRows < size) {
      await yieldFn()
      sliceStart = performance.now()
    }
  }
  if (!aborted()) ctx.putImageData(img, 0, 0)
}

async function buildSobelNormalCanvasAsync(
  heightField: Float32Array,
  size: number,
  strength: number,
  yieldFn: () => Promise<void>,
  aborted: () => boolean,
): Promise<HTMLCanvasElement | null> {
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const d = img.data
  const idx = (x: number, y: number) => {
    const cx = x < 0 ? 0 : x >= size ? size - 1 : x
    const cy = y < 0 ? 0 : y >= size ? size - 1 : y
    return heightField[cy * size + cx]
  }
  let sliceStart = performance.now()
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
      const invLen = 1 / Math.hypot(nx, ny, nz)
      nx *= invLen
      ny *= invLen
      nz *= invLen
      const off = (y * size + x) * 4
      d[off] = Math.round((nx * 0.5 + 0.5) * 255)
      d[off + 1] = Math.round((ny * 0.5 + 0.5) * 255)
      d[off + 2] = Math.round((nz * 0.5 + 0.5) * 255)
      d[off + 3] = 255
    }
    if ((y & 15) === 15 && performance.now() - sliceStart >= 6 && y + 1 < size) {
      await yieldFn()
      if (aborted()) return null
      sliceStart = performance.now()
    }
  }
  ctx.putImageData(img, 0, 0)
  return c
}

function paintLeafAlbedo(canvas: HTMLCanvasElement, leafRamp?: Uint8Array | null): void {
  const size = canvas.width
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const d = img.data

  for (let py = 0; py < size; py++) {
    const v = 1 - py / (size - 1)
    for (let px = 0; px < size; px++) {
      const u = (px / (size - 1)) * 2 - 1
      const au = Math.abs(u)
      const midrib = Math.exp(-au * 26) * (1 - smooth(0.84, 1.0, v))
      const ribCoord = v * 9.0 - au * 3.6
      const lateralVein =
        Math.pow(0.5 + 0.5 * Math.cos(ribCoord * Math.PI * 2), 12) *
        smooth(0.05, 0.25, au) *
        (1 - smooth(0.75, 0.98, au)) *
        smooth(0.06, 0.22, v)
      const cellGrain = fbm(u * 20 + 2.7, v * 26 + 5.1, 3) - 0.5
      const t = clamp(
        0.16 + 0.38 * v + midrib * 0.28 + lateralVein * 0.16 + cellGrain * 0.1 - smooth(0.76, 1.0, au) * 0.16,
      )

      let r: number
      let g: number
      let b: number
      if (leafRamp) {
        const fi = t * 63
        const i0 = Math.floor(fi)
        const i1 = Math.min(63, i0 + 1)
        const frac = fi - i0
        r = lerp(leafRamp[i0 * 3], leafRamp[i1 * 3], frac) * 0.42
        g = lerp(leafRamp[i0 * 3 + 1], leafRamp[i1 * 3 + 1], frac) * 0.48
        b = lerp(leafRamp[i0 * 3 + 2], leafRamp[i1 * 3 + 2], frac) * 0.42
      } else {
        r = lerp(12, 32, t)
        g = lerp(22, 46, t)
        b = lerp(10, 22, t)
      }
      const off = (py * size + px) * 4
      d[off] = Math.round(r)
      d[off + 1] = Math.round(g)
      d[off + 2] = Math.round(b)
      d[off + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`Failed to load ${src}`))
    img.src = src
  })
}

function extractPhotoData(
  img: HTMLImageElement,
  filterFn: (r: number, g: number, b: number, a: number) => boolean,
): { ramp: Uint8Array | null; patchNoise: Float32Array } {
  const w = 64
  const h = 64
  const c = makeCanvas(w, h)
  const ctx = c.getContext('2d')!
  ctx.drawImage(img, 0, 0, w, h)
  const { data } = ctx.getImageData(0, 0, w, h)

  const samples: Array<{ l: number; r: number; g: number; b: number }> = []
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    const a = data[i + 3]
    if (filterFn(r, g, b, a)) {
      samples.push({ l: 0.299 * r + 0.587 * g + 0.114 * b, r, g, b })
    }
  }

  const patchNoise = new Float32Array(w * h)
  let mean = 0
  let count = 0
  for (let i = 0; i < w * h; i++) {
    const idx = i * 4
    const val = data[idx + 3] > 200 ? data[idx] / 255 : 0.45
    patchNoise[i] = val
    mean += val
    count++
  }
  mean /= count || 1
  for (let i = 0; i < patchNoise.length; i++) {
    patchNoise[i] = clamp(patchNoise[i] - mean, -0.35, 0.35)
  }
  return { ramp: buildPercentileRamp(samples), patchNoise }
}

/* ---------------- Look Palettes & 14-Keyframe Camera Track ---------------- */

interface LookDef {
  len: number
  wid: number
  round: number
  cup: number
  roll: number
  ripple: number
  base: string
  mid: string
  tip: string
  sheen: string
  glowCol: string
  glowAmt: number
  rim: number
  rough: number
  irid: number
  skyTop: string
  skyBot: string
  skyGlow: string
  neb: number
  stars: number
  fogD: number
  key: string
  keyI: number
  rimC: string
  rimI: number
  coreC: string
  coreI: number
  hemiI: number
  polA: string
  polB: string
  polOp: number
  polSize: number
  bloom: number
  halo: string
  haloOp: number
  water: number
  stemCol: string
  stemEm: string
  stemEmI: number
  fil: string
  filEmI: number
  accent: string
  peonyMix: number
  orbMix: number
  transCol: string
  transAmt: number
  fillI: number
  sparkle: number
  sparkleCol: string
}

const LOOK_DEFS: Record<'bud' | 'a1' | 'a2' | 'a3', LookDef> = {
  bud: {
    len: 0.98, wid: 0.96, round: 1.0, cup: 0.34, roll: 0.28, ripple: 0.10,
    base: '#040406', mid: '#1a1b20', tip: '#767a86', sheen: '#cfd4e0', glowCol: '#383c48', glowAmt: 0.04,
    rim: 0.40, rough: 0.56, irid: 0,
    skyTop: '#14151a', skyBot: '#040406', skyGlow: '#3c404c', neb: 0.42, stars: 0.24, fogD: 0.013,
    key: '#ECEFF6', keyI: 1.85, rimC: '#BCC4D4', rimI: 3.0, coreC: '#424652', coreI: 0.10, hemiI: 0.13,
    polA: '#e8ecf4', polB: '#7a8090', polOp: 0.38, polSize: 0.68,
    bloom: 0.24, halo: '#4c5260', haloOp: 0.16, water: 0,
    stemCol: '#141518', stemEm: '#000000', stemEmI: 0, fil: '#c6cad4', filEmI: 0.06, accent: '#c8ccd6',
    peonyMix: 0, orbMix: 0, transCol: '#747a8a', transAmt: 0.22, fillI: 0.18,
    sparkle: 0.35, sparkleCol: '#d8deec',
  },
  a1: {
    len: 1.08, wid: 1.02, round: 1.0, cup: 0.30, roll: 0.38, ripple: 0.22,
    base: '#050002', mid: '#440012', tip: '#e60032', sheen: '#ff4274', glowCol: '#d40036', glowAmt: 0.12,
    rim: 0.58, rough: 0.54, irid: 0,
    skyTop: '#21050e', skyBot: '#060104', skyGlow: '#8a1234', neb: 0.52, stars: 0.30, fogD: 0.012,
    key: '#FFF4F8', keyI: 1.95, rimC: '#FF2460', rimI: 3.4, coreC: '#e6003c', coreI: 0.45, hemiI: 0.14,
    polA: '#ffe2b8', polB: '#ff2a66', polOp: 0.62, polSize: 0.76,
    bloom: 0.42, halo: '#a8123c', haloOp: 0.24, water: 0,
    stemCol: '#1a2815', stemEm: '#000000', stemEmI: 0, fil: '#d4a868', filEmI: 0.08, accent: '#ff386b',
    peonyMix: 0, orbMix: 0, transCol: '#EE003C', transAmt: 0.46, fillI: 0.20,
    sparkle: 2.35, sparkleCol: '#ff0e48',
  },
  a2: {
    len: 1.12, wid: 0.66, round: 0.38, cup: 0.38, roll: 0.10, ripple: 0.10,
    base: '#355444', mid: '#d8ddd2', tip: '#efe9d8', sheen: '#f4eedc', glowCol: '#c6d6ca', glowAmt: 0.025,
    rim: 0.36, rough: 0.34, irid: 0.0,
    skyTop: '#13241c', skyBot: '#091711', skyGlow: '#294638', neb: 0.40, stars: 0.20, fogD: 0.012,
    key: '#FFF7EA', keyI: 2.10, rimC: '#CBE6DC', rimI: 2.25, coreC: '#d6b66b', coreI: 0.45, hemiI: 0.14,
    polA: '#f4dfaa', polB: '#8ca894', polOp: 0.21, polSize: 0.48,
    bloom: 0.15, halo: '#3b5c4c', haloOp: 0.11, water: 0.88,
    stemCol: '#182419', stemEm: '#000000', stemEmI: 0, fil: '#e2cea0', filEmI: 0.14, accent: '#c9d4c4',
    peonyMix: 1, orbMix: 0, transCol: '#D6E6D4', transAmt: 0.52, fillI: 0.16,
    sparkle: 0.0, sparkleCol: '#f2efe4',
  },
  a3: {
    len: 1.36, wid: 0.38, round: 0.0, cup: 0.46, roll: 0.24, ripple: 0.08,
    base: '#09245B', mid: '#175ABD', tip: '#83C8EF', sheen: '#DFEFFA', glowCol: '#2474db', glowAmt: 0.04,
    rim: 0.44, rough: 0.17, irid: 0.0,
    skyTop: '#06112e', skyBot: '#030817', skyGlow: '#133b7a', neb: 0.22, stars: 0.32, fogD: 0.011,
    key: '#edf6ff', keyI: 2.9, rimC: '#78ccff', rimI: 3.4, coreC: '#3896f2', coreI: 0.36, hemiI: 0.14,
    polA: '#dfeffa', polB: '#4ea8ff', polOp: 0.16, polSize: 0.50,
    bloom: 0.13, halo: '#164285', haloOp: 0.09, water: 0,
    stemCol: '#071022', stemEm: '#000000', stemEmI: 0, fil: '#3268b8', filEmI: 0.08, accent: '#83C8EF',
    peonyMix: 0.0, orbMix: 1.0, transCol: '#288cff', transAmt: 0.94, fillI: 0.14,
    sparkle: 0.0, sparkleCol: '#dfeffa',
  },
}

// [progress, radius, azimuth, polarAngle, targetHeight, fov, sidewaysFraming]
const CAM_TRACK: ReadonlyArray<[number, number, number, number, number, number, number]> = [
  [0.0, 4.7, 0.0, 1.38, 0.36, 36, 0],
  [0.07, 4.5, 0.45, 1.24, 0.40, 36, 0.58],
  [0.144, 4.1, 1.05, 1.02, 0.42, 38, 0.95],
  [0.22, 3.8, 1.65, 0.80, 0.40, 40, 0.95],
  [0.311, 9.0, 2.55, 1.40, 0.55, 52, 0],
  [0.4, 6.1, 3.30, 1.18, 0.20, 41, -0.78],
  [0.472, 5.65, 3.78, 0.94, 0.16, 40, -1.16],
  [0.535, 4.95, 4.08, 0.72, 0.16, 42, -1.04],
  [0.585, 3.85, 4.34, 0.34, 0.12, 46, -0.18],
  [0.62, 1.1, 4.55, 0.11, 0.02, 68, 0],
  [0.662, 0.42, 5.0, 0.08, -0.4, 96, 0],
  [0.72, 6.3, 5.45, 1.30, 0.62, 45, 0.62],
  [0.833, 5.6, 6.1, 1.10, 0.68, 40, 0.96],
  [0.92, 6.4, 6.75, 1.38, 0.78, 39, 0.92],
  [1.0, 6.9, 7.4, 1.32, 0.74, 39, 0.84],
]

const cr = (p0: number, p1: number, p2: number, p3: number, t: number) => {
  const t2 = t * t
  const t3 = t2 * t
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  )
}

/* ---------------- Petal Deformation Shader ---------------- */

const PETAL_SHAPE_GLSL = /* glsl */ `
attribute vec4 aDyn;        // x: curl, y: cupMul, z: phase, w: glow
attribute vec4 aVar;        // x: rank, y: randVar, z: asym, w: 0
attribute vec4 aShell;      // x: rArcBud, y: rArcBloom, z: shellCorrRose, w: shingleSign
attribute vec4 aShellLotus; // x: rArcLotusClosed, y: rArcLotusOpen, z: shellCorrLotus, w: 1.0 (helical)
attribute vec2 aThick;      // x: sideSign (+1 front, -1 back), y: halfThickness
uniform float uTime, uLen, uWid, uRound, uCup, uCurl, uRoll, uRipple, uFlutter, uShellClear, uOpenAmt, uWrapMix, uLotusGeom, uOrbMix;

vec3 petalPos3D(vec2 uv) {
  float pu = clamp(uv.x * 2.0 - 1.0, -1.0, 1.0);
  float pv = clamp(uv.y, 0.0, 1.0);
  float rank = aVar.x;
  float cRank = clamp(rank / 0.66, 0.0, 1.0);

  // Slender botanical acuminate boat-shaped lotus profile (finite curvature at tip, zero triangle point)
  float lBlade = pow(max(0.0, sin(pow(max(pv, 1e-4), 0.78) * 3.14159265)), 0.88);
  float lBelly = 0.72 + 0.32 * smoothstep(0.18, 0.58, pv);
  float lNeck = 1.0 - 0.18 * smoothstep(0.65, 1.0, pv);
  float lotusW = (0.10 + 0.90 * lBlade) * lBelly * lNeck;

  float rise = smoothstep(0.0, 0.44, pv);
  float capT = max(0.0, (pv - 0.58) / 0.425);
  float cap  = sqrt(max(0.008, 1.0 - capT * capT));
  float roseW = (0.14 + 0.86 * rise) * cap;

  float crystalW = sin(3.14159265 * pow(max(pv, 1e-4), 0.78));
  float softPetalW = mix(lotusW, roseW, smoothstep(0.36, 1.0, uRound));
  float baseProfileW = mix(crystalW, softPetalW, smoothstep(0.0, 0.36, uRound));

  // Art-Nouveau elongated acuminate Sapphire blade with clasped root collar (no diamond shoulder)
  float cClaw = mix(0.18, 1.0, smoothstep(0.0, 0.44, pv));
  float cBody = pow(max(0.0, sin(pow(max(pv, 1e-4), 0.78) * 3.14159265)), 0.82);
  float cTaper = 1.0 - 0.24 * smoothstep(0.60, 1.0, pv);
  float cAsymW = 1.0 + aVar.z * 0.12 * sin(pv * 4.2) * smoothstep(0.26, 0.85, pv);
  float crysBladeW = clamp(cClaw * cBody * cTaper * cAsymW, 0.0, 1.15);
  float profileW = mix(baseProfileW, crysBladeW, uOrbMix);

  float lenMod = 1.0 + aVar.z * 0.05;
  float minW = mix(mix(0.02, 0.006, uLotusGeom), 0.005, uOrbMix);
  float halfW = max(profileW, minW) * uWid * uLen * lenMod * 0.5;

  // Soft velvet dimple on rose tip & openness-gated gentle ripples (attenuated on sculpted Lotus)
  float freeAmp = mix(0.12, 1.0, clamp(uOpenAmt, 0.0, 1.0));
  float rippleAtten = mix(mix(1.0, 0.22, uLotusGeom), 0.35, uOrbMix);
  float cleft = exp(-pu * pu * 12.0) * smoothstep(0.88, 1.0, pv) * 0.014 * smoothstep(0.4, 1.0, uRound) * (1.0 - uLotusGeom) * (1.0 - uOrbMix);
  float edgeWave = sin(pu * 3.1 + aVar.y * 6.2831) * smoothstep(0.62, 1.0, pv) * (0.005 + smoothstep(0.4, 1.0, uRound) * 0.007) * uLen * freeAmp * rippleAtten;
  float wave  = uRipple * sin(pu * 9.0 + pv * 5.2 + uTime * 1.65 + aDyn.z * 7.0) * (pu * pu) * 0.018 * uLen * freeAmp * rippleAtten;
  float wind  = sin(uTime * 1.45 + aDyn.z * 6.2831 + pv * 2.0) * uFlutter * pv * pv;

  // Adaptive concentric shell wrapping: interpolates between Rose, Lotus, & Sapphire crystal arcs
  float baseArcRose = mix(aShell.x, aShell.y, clamp(uOpenAmt, 0.0, 1.0));
  float baseArcLotus = mix(aShellLotus.x, aShellLotus.y, clamp(uOpenAmt, 0.0, 1.0));
  float baseArcBot = mix(baseArcRose, baseArcLotus, uLotusGeom);
  float baseArcCrys = mix(0.24, 0.48, clamp(uOpenAmt, 0.0, 1.0)) * (0.82 + 0.52 * cRank);
  float baseArc = mix(baseArcBot, baseArcCrys, uOrbMix);
  float shellCorr = mix(mix(aShell.z, aShellLotus.z, uLotusGeom), 0.028 * cRank, uOrbMix);
  float shingleSign = mix(aShell.w, aShellLotus.w, uLotusGeom);

  float rArc = max(0.14, baseArc * (0.76 + 0.42 * sin(clamp(pv, 0.08, 0.94) * 2.45)));
  float rawAng = (pu * halfW) / rArc;
  float maxAng = mix(1.38, 1.08, clamp(uOpenAmt, 0.0, 1.0));
  float ang = clamp(rawAng, -maxAng, maxAng);
  float wrapX = rArc * sin(ang);
  float wrapZ = -rArc * (1.0 - cos(ang));

  // Unwrapped gentle cup fallback + botanical lotus midrib keel & basal claw flare + Sapphire S-curve spine
  float cupProfile = pu * pu * (0.85 + 0.15 * sin(pu * pu * 1.5708));
  float flatCupZ = -uCup * aDyn.y * cupProfile * smoothstep(0.03, 0.36, pv) * (1.0 - 0.22 * smoothstep(0.76, 1.0, pv)) * (uWid * uLen * 0.36);
  float keelZ = -0.028 * (1.0 - abs(pu)) * smoothstep(0.04, 0.42, pv) * (1.0 - 0.45 * smoothstep(0.70, 1.0, pv)) * uLen * uLotusGeom;
  float lotusFlareZ = smoothstep(0.0, 0.34, pv) * (1.0 - smoothstep(0.42, 0.96, pv)) * (0.025 + rank * 0.095) * uLen * uLotusGeom;

  float cBellyOut = sin(smoothstep(0.02, 0.52, pv) * 3.14159265) * (0.032 + 0.068 * cRank) * uLen * uOrbMix;
  float cMidSweep = -sin(smoothstep(0.32, 0.88, pv) * 3.14159265) * (0.042 - 0.016 * clamp(uOpenAmt, 0.0, 1.0)) * uLen * uOrbMix;
  float cTipHook = pow(smoothstep(0.66, 1.0, pv), 1.45) * (0.020 + 0.068 * clamp(uOpenAmt, 0.0, 1.0)) * (0.65 + 0.45 * cRank) * uLen * uOrbMix;
  float cRidge = (1.0 - smoothstep(0.0, 0.62, abs(pu))) * smoothstep(0.08, 0.42, pv) * (1.0 - 0.55 * smoothstep(0.75, 1.0, pv)) * 0.018 * uLen * uOrbMix;

  float belly = sin(pv * 3.14159265) * (0.014 + rank * 0.068 + shellCorr) * smoothstep(0.0, 0.34, pv) * uLen * uShellClear;
  float bend  = uCurl + aDyn.x + wind;
  float archZ = -bend * pow(max(smoothstep(0.18, 1.0, pv), 1e-4), 1.65) * uLen * 0.30;
  float lip   = smoothstep(0.68, 1.0, pv);
  float lipScale = mix(0.28, 1.0, smoothstep(0.15, 0.95, rank)) * freeAmp;
  float rollZ = uRoll * lip * lip * (0.55 + 0.45 * pu * pu) * uLen * 0.16 * lipScale;

  // Strictly bounded imbricated spiral overlap + Sapphire asymmetric torsional twist
  float shingleZ = pu * shingleSign * 0.014 * smoothstep(0.12, 0.85, pv) * (uWid * uLen) * uShellClear * (0.55 + 0.45 * freeAmp);
  float cTwist = aVar.z * (0.22 + 0.18 * cRank) * smoothstep(0.22, 0.96, pv) * uOrbMix;
  float swirl = (0.065 * shingleSign * (1.0 - smoothstep(0.0, 0.65, rank))) * pv * uShellClear + aVar.z * 0.035 * pv + cTwist;
  float leanX = aVar.z * 0.032 * pv * pv * uLotusGeom + aVar.z * 0.055 * sin(pv * 4.4) * smoothstep(0.26, 0.95, pv) * uLen * uOrbMix;

  float px0 = mix(pu * halfW, wrapX, uWrapMix) + leanX;
  float pz0 = mix(flatCupZ, wrapZ * (0.72 + 0.28 * aDyn.y * uCup), uWrapMix) + keelZ + lotusFlareZ + cBellyOut + cMidSweep + cTipHook + cRidge + belly + archZ + rollZ + shingleZ + wave + edgeWave;

  float ct = cos(swirl);
  float st = sin(swirl);
  return vec3(
    px0 * ct - pz0 * st,
    (pv - cleft) * uLen * lenMod,
    px0 * st + pz0 * ct
  );
}
`

const PETAL_VERT_GLSL = /* glsl */ `
attribute float aFade;
${PETAL_SHAPE_GLSL}
varying vec2 vPUv;
varying float vGlow, vVar, vRank, vFade, vThick;
varying vec3 vCustomViewPos;
varying vec3 vCustomWorldPos;
varying vec3 vTangentView;
`

/* ---------------- Sub-builders ---------------- */

function makeSky() {
  const uniforms = {
    uTop: { value: new THREE.Color('#1c0712') },
    uBot: { value: new THREE.Color('#050207') },
    uGlow: { value: new THREE.Color('#5c0b22') },
    uNeb: { value: 0.4 },
    uTime: { value: 0 },
  }
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(150, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop, uBot, uGlow;
        uniform float uNeb, uTime;
        varying vec3 vDir;
        float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float n3(vec3 x) {
          vec3 i = floor(x), f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y),
            f.z
          );
        }
        float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * n3(p); p = p * 2.03 + 3.1; a *= 0.5; } return s; }
        void main() {
          vec3 d = normalize(vDir);
          vec3 col = mix(uBot, uTop, smoothstep(-0.55, 0.92, d.y));
          // Volumetric chiaroscuro diagonal light shafts pouring from upper-left
          float shaftCoord = d.x * 1.15 - d.y * 0.65;
          float n = fbm(d * 2.1 + vec3(0.0, uTime * 0.012, uTime * 0.008));
          float rayBand = smoothstep(-0.35, 0.85, fbm(vec3(shaftCoord * 3.8 + uTime * 0.015, d.z * 1.4, 1.7)) * 1.25 - 0.15);
          float rayDir = smoothstep(-0.6, 0.7, -d.x * 0.55 + d.y * 0.82);
          float rays = rayBand * rayDir * (0.55 + 0.45 * n);
          col += uGlow * (rays * 0.72 + smoothstep(0.48, 0.88, n) * 0.28) * uNeb;
          col += uGlow * pow(max(1e-4, 1.0 - abs(d.y + 0.1) * 2.4), 3.0) * 0.08;
          gl_FragColor = vec4(col, 0.0);
        }`,
    }),
  )
  mesh.renderOrder = -10
  return { mesh, uniforms }
}

function makeStars(rand: () => number, DPR: number, count: number) {
  const geo = new THREE.BufferGeometry()
  const pos = new Float32Array(count * 3)
  const rr = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const u = rand() * 2 - 1
    const th = rand() * TAU
    const rad = 45 + rand() * 55
    const q = Math.sqrt(1 - u * u)
    pos.set([Math.cos(th) * q * rad, u * rad, Math.sin(th) * q * rad], i * 3)
    rr[i] = rand()
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('aR', new THREE.BufferAttribute(rr, 1))

  const uniforms = { uTime: { value: 0 }, uOp: { value: 0.15 }, uPR: { value: DPR } }
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    uniforms,
    vertexShader: /* glsl */ `
      attribute float aR;
      uniform float uTime, uPR;
      varying float vA;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (1.0 + aR * aR * 3.0) * uPR;
        vA = (0.35 + 0.65 * aR) * (0.6 + 0.4 * sin(uTime * (0.8 + aR * 3.0) + aR * 40.0));
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOp;
      varying float vA;
      void main() {
        float m = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(vec3(1.0, 0.96, 0.92) * 1.6 * (m * vA * uOp), 0.0);
      }`,
  })
  const points = new THREE.Points(geo, mat)
  points.frustumCulled = false
  return { points, uniforms }
}

function makePollen(rand: () => number, DPR: number, count: number) {
  const geo = new THREE.BufferGeometry()
  const seed = new Float32Array(count * 4)
  for (let i = 0; i < count * 4; i++) seed[i] = rand()
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4))

  const uniforms = {
    uTime: { value: 0 },
    uSpin: { value: 0 },
    uVortex: { value: 0 },
    uBurst: { value: 0 },
    uWarp: { value: 0 },
    uTunnel: { value: 0 },
    uPR: { value: DPR },
    uSize: { value: 1 },
    uOp: { value: 0.6 },
    uColA: { value: new THREE.Color('#ffcf70') },
    uColB: { value: new THREE.Color('#ff5a7a') },
  }
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime, uSpin, uVortex, uBurst, uWarp, uTunnel, uPR, uSize;
      varying float vA, vMix, vStar;
      void main() {
        float r0 = 0.5 + pow(max(aSeed.x, 1e-4), 0.7) * 3.6;
        float a = aSeed.y * 6.2831 + uSpin * (0.25 + 0.6 / r0);
        float h = (aSeed.z - 0.5) * 4.5 + sin(uTime * 0.4 + aSeed.w * 6.2831) * 0.35;
        vec3 cloud = vec3(cos(a) * r0, h + 0.4, sin(a) * r0);
        cloud += 0.16 * vec3(sin(uTime * 0.7 + aSeed.w * 20.0), cos(uTime * 0.5 + aSeed.x * 20.0), sin(uTime * 0.6 + aSeed.y * 20.0));
        float fr = mix(0.35, 3.4, aSeed.z);
        vec3 vort = vec3(cos(a * 1.7) * fr, (aSeed.z - 0.5) * 7.5 + 0.5, sin(a * 1.7) * fr);
        vec3 pos = mix(cloud, vort, uVortex);
        pos.xz *= 1.0 + uBurst * (1.5 + aSeed.w * 2.0);
        pos.y += uBurst * (aSeed.z - 0.5) * 3.0;
        float ta = aSeed.y * 6.2831 + uTime * 0.3;
        float tr = 0.22 + aSeed.x * 2.4;
        float ty = mod(aSeed.z * 30.0 + uTunnel, 30.0) - 28.5;
        vec3 tun = vec3(cos(ta) * tr, ty, sin(ta) * tr);
        pos = mix(pos, tun, uWarp);
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * mv;
        vStar = step(0.62, aSeed.w);
        float sz = uSize * (0.4 + aSeed.w * 1.2) * (1.0 + uWarp * 1.6) * (1.0 + vStar * 0.35);
        gl_PointSize = min(sz * uPR * (18.0 / max(-mv.z, 0.05)), 68.0 * uPR);
        float twinkle = 0.62 + 0.38 * sin(uTime * (2.0 + vStar * 2.2) + aSeed.w * 50.0);
        vA = smoothstep(0.02, 0.5, -mv.z) * (0.38 + 0.62 * aSeed.x) * twinkle;
        vMix = aSeed.y;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColA, uColB;
      uniform float uOp;
      varying float vA, vMix, vStar;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float r = length(p);
        float orb = smoothstep(0.5, 0.0, r);
        float flareH = exp(-abs(p.y) * 28.0) * smoothstep(0.5, 0.0, abs(p.x));
        float flareV = exp(-abs(p.x) * 28.0) * smoothstep(0.5, 0.0, abs(p.y));
        float star = clamp(orb * orb + (flareH + flareV) * 0.72, 0.0, 1.5);
        float shape = mix(orb * orb, star, vStar);
        vec3 baseCol = mix(uColA, uColB, vMix);
        vec3 finalCol = mix(baseCol, vec3(1.0, 0.96, 0.98), vStar * smoothstep(0.28, 0.0, r) * 0.65);
        gl_FragColor = vec4(finalCol * 2.35, shape * vA * uOp);
      }`,
  })
  const points = new THREE.Points(geo, mat)
  points.frustumCulled = false
  return { points, uniforms }
}

function makeWater() {
  const uniforms = {
    uTime: { value: 0 },
    uOp: { value: 0 },
    uCol: { value: new THREE.Color('#E8E4D6') },
    uWaterDark: { value: new THREE.Color('#030907') },
    uKeyCol: { value: new THREE.Color('#FFF4D5') },
    uRimCol: { value: new THREE.Color('#C2E6DF') },
    uKeyDir: { value: new THREE.Vector3(-4, 5, 4).normalize() },
    uRimDir: { value: new THREE.Vector3(3.2, 2, -4.2).normalize() },
    uCamPos: { value: new THREE.Vector3(0, 2, 5) },
    uFlowerOpen: { value: 0.5 },
    uFlowerSpin: { value: 0 },
    uRipAmp: { value: 0.35 },
  }
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(52, 52),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms,
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uOp, uFlowerOpen, uFlowerSpin, uRipAmp;
        uniform vec3 uCol, uWaterDark, uKeyCol, uRimCol, uKeyDir, uRimDir, uCamPos;
        varying vec3 vWorldPos;
        float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float waveHeight(vec2 p, float t) {
          float n1 = vnoise(p * 1.4 + vec2(t * 0.14, -t * 0.09));
          float n2 = vnoise(p * 3.1 + vec2(-t * 0.19, t * 0.12)) * 0.45;
          float d = length(p);
          // Asymmetric noise-warped organic ripples around lotus stem (never geometric radar circles)
          float rWarp = d + (n1 - 0.5) * 0.65;
          float ripple = sin(rWarp * 4.2 - t * 1.35) * exp(-d * 0.34) * smoothstep(0.22, 1.1, d) * uRipAmp;
          return (n1 + n2) * 0.032 + ripple * 0.022;
        }
        void main() {
          if (uOp <= 0.002) discard;
          vec2 xz = vWorldPos.xz;
          float d = length(xz);
          float eps = 0.06;
          float hc = waveHeight(xz, uTime);
          float hx = waveHeight(xz + vec2(eps, 0.0), uTime);
          float hz = waveHeight(xz + vec2(0.0, eps), uTime);
          vec3 wn = normalize(vec3(hc - hx, eps * 1.6, hc - hz));

          vec3 V = normalize(uCamPos - vWorldPos);
          vec3 R = reflect(-V, wn);
          float fresnel = 0.03 + 0.97 * pow(max(1e-4, 1.0 - max(dot(V, wn), 0.0)), 4.5);

          // Camera- & flower-state-reactive mirror pond: contact shadow, wave-sliced reflection, stem meniscus & obsidian depth
          float underShadow = 1.0 - 0.54 * exp(-d * d * 1.45);
          vec2 camHoriz = normalize(uCamPos.xz + vec2(1e-5, 0.0));
          vec2 camRight = vec2(-camHoriz.y, camHoriz.x);
          float wnSide = dot(wn.xz, camRight);
          float wnDepth = dot(wn.xz, camHoriz);
          vec2 waveSmear = camRight * (wnSide * 1.45) + camHoriz * (wnDepth * 2.35);

          float planeDy = mix(0.45, 0.72, uFlowerOpen);
          vec2 hitXZ = xz + R.xz * (planeDy / max(abs(R.y), 0.18)) + waveSmear * (1.0 + d * 0.22);
          float rHit = length(hitXZ);
          float lotusRad = mix(0.68, 1.50, uFlowerOpen);
          float hitAng = atan(hitXZ.y, hitXZ.x) - uFlowerSpin;
          float sliceCoord = dot(hitXZ, camHoriz);
          float sliceWave = sin(sliceCoord * 14.0 + wnDepth * 28.0 + uTime * 1.2);
          float sliceMask = smoothstep(-0.35, 0.65, sliceWave);
          float softPetal = 0.90 + 0.10 * cos(hitAng * 6.0 + vnoise(hitXZ * 2.2) * 1.8);
          float outerPetalRefl = smoothstep(lotusRad * softPetal * 1.32, lotusRad * softPetal * 0.16, rHit) * mix(0.24, 1.0, sliceMask);
          vec3 coreGoldRefl = vec3(0.90, 0.78, 0.48) * exp(-rHit * rHit * 5.6) * mix(0.40, 1.0, sliceMask) * 0.24;

          float rimSpec = pow(max(dot(R, normalize(uRimDir)), 0.0), 34.0) * 0.95;
          float keySpec = pow(max(dot(R, normalize(uKeyDir)), 0.0), 56.0) * 0.50;
          float pondDepth = mix(0.45, 1.0, smoothstep(0.6, 7.5, d));
          // Organic slow ripple sheen band catches twilight mist across calm obsidian-jade pond
          float surfSheen = smoothstep(-0.02, 0.04, wn.x * 0.55 + wn.z * 0.65) * fresnel;
          float mistMix = clamp(fresnel * 0.78 + surfSheen * 0.30, 0.0, 1.0) * (1.0 - 0.55 * pondDepth);
          vec3 skyRefl = mix(uWaterDark, uRimCol * 0.20 + vec3(0.015, 0.035, 0.03), mistMix);
          vec3 flowerRefl = (uCol * (outerPetalRefl * 0.26) + coreGoldRefl) * (0.35 + 0.65 * fresnel) * mix(0.45, 1.0, underShadow);

          float meniscusBand = smoothstep(0.16, 0.28, d) * exp(-max(0.0, d - 0.16) * 2.4) * smoothstep(1.85, 0.42, d);
          float meniscusWave = pow(max(0.0, sin(d * 24.0 - uTime * 1.4 + vnoise(xz * 3.5) * 1.1)), 3.0);
          float meniscus = meniscusBand * meniscusWave * clamp(uRipAmp, 0.15, 1.0);
          vec3 meniscusCol = mix(uRimCol * 0.28, uKeyCol * 0.22, exp(-d * 1.8)) * meniscus * 0.40 * (0.45 + 0.55 * underShadow);

          vec3 specLight = (uRimCol * rimSpec + uKeyCol * keySpec) * (0.35 + 0.65 * underShadow) * (1.0 - 0.35 * pondDepth);
          vec3 col = skyRefl * underShadow + flowerRefl + meniscusCol + specLight;

          float edgeFade = smoothstep(22.0, 3.2, d) * exp(-d * 0.115);
          float alpha = clamp(edgeFade * uOp * (0.86 + fresnel * 0.14), 0.0, 0.97);
          gl_FragColor = vec4(col, alpha);
        }`,
    }),
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = -0.26
  return mesh
}

function makeHalo() {
  const c = makeCanvas(256, 256)
  const g = c.getContext('2d')!
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128)
  gr.addColorStop(0, 'rgba(255,255,255,1)')
  gr.addColorStop(0.22, 'rgba(255,255,255,0.34)')
  gr.addColorStop(0.6, 'rgba(255,255,255,0.06)')
  gr.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = gr
  g.fillRect(0, 0, 256, 256)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  )
  sprite.scale.setScalar(7)
  sprite.position.set(0, 0.4, 0)
  sprite.renderOrder = 5
  return { sprite, tex }
}

function makeDarkStudioEnv(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envScene = new THREE.Scene()
  envScene.background = new THREE.Color('#07080a')

  // Neutral-cool upper-left softbox strip (no magenta cast on Ivory Lotus)
  const keyStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(5, 11),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.1, 3.2), side: THREE.DoubleSide }),
  )
  keyStrip.position.set(-7.5, 8.5, 5.0)
  keyStrip.lookAt(0, 0, 0)
  envScene.add(keyStrip)

  // Moonlit silver kicker strip at back-right (keeps Ruby rim vibrant via lights.rim while eliminating brown-red reflection leak on Lotus)
  const rimStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 10),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.65, 2.75), side: THREE.DoubleSide }),
  )
  rimStrip.position.set(7.5, 3.2, -7.2)
  rimStrip.lookAt(0, 0, 0)
  envScene.add(rimStrip)

  const rt = pmrem.fromScene(envScene, 0.06)
  keyStrip.geometry.dispose()
  ;(keyStrip.material as THREE.Material).dispose()
  rimStrip.geometry.dispose()
  ;(rimStrip.material as THREE.Material).dispose()
  pmrem.dispose()
  return rt
}

function buildLeafletGeometry(): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(1, 1, 12, 20)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) * 2
    const v = pos.getY(i) + 0.5
    pos.setXYZ(i, u * 0.26, v * 0.88, Math.abs(u) * 0.04 * Math.sin(v * Math.PI) - Math.pow(v, 1.65) * 0.16)
  }
  geo.computeVertexNormals()
  return geo
}

function buildSepalGeometry(): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(1, 1, 8, 16)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) * 2
    const v = pos.getY(i) + 0.5
    const widthProfile = Math.sin(Math.pow(v, 0.62) * Math.PI) * Math.pow(1 - v, 0.52) * 0.145
    const x = u * widthProfile * (v < 0.22 ? 0.9 + (1 - v / 0.22) * 0.45 : 1)
    pos.setXYZ(i, x, v * 0.62, -0.022 * u * u * (1 - v * 0.5) - Math.pow(v, 1.8) * 0.08)
  }
  geo.computeVertexNormals()
  return geo
}

function buildLeafCluster(material: THREE.MeshStandardMaterial): THREE.Group {
  const cluster = new THREE.Group()
  const geo = buildLeafletGeometry()
  const t = new THREE.Mesh(geo, material)
  t.position.set(0, 0.22, 0.02)
  t.rotation.set(0.18, 0, 0)
  cluster.add(t)

  const l = new THREE.Mesh(geo, material)
  l.scale.setScalar(0.75)
  l.position.set(-0.08, 0.05, 0)
  l.rotation.set(0.15, 0.14, 0.7)
  cluster.add(l)

  const r = new THREE.Mesh(geo, material)
  r.scale.setScalar(0.75)
  r.position.set(0.08, 0.05, 0)
  r.rotation.set(0.15, -0.14, -0.7)
  cluster.add(r)
  return cluster
}

function buildPodGradientCanvas(): HTMLCanvasElement {
  const w = 128
  const h = 64
  const canvas = makeCanvas(w, h)
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(w, h)
  const d = img.data

  for (let py = 0; py < h; py++) {
    const v = 1 - py / (h - 1)
    let r: number
    let g: number
    let b: number
    if (v <= 0.45) {
      const t = smooth(0.0, 0.45, v)
      r = lerp(74, 143, t)
      g = lerp(102, 163, t)
      b = lerp(84, 144, t)
    } else if (v <= 0.78) {
      const t = smooth(0.45, 0.78, v)
      r = lerp(143, 206, t)
      g = lerp(163, 184, t)
      b = lerp(144, 126, t)
    } else {
      const t = smooth(0.78, 1.0, v)
      const rimBevel = 1 - 0.14 * Math.exp(-Math.pow((v - 0.84) / 0.032, 2))
      const dome = 1 + 0.04 * smooth(0.86, 1.0, v)
      r = lerp(214, 230, t) * rimBevel * dome
      g = lerp(182, 202, t) * rimBevel * dome
      b = lerp(107, 132, t) * rimBevel * dome
    }

    const fluteWeight = smooth(0.42, 0.56, v) * (1 - smooth(0.72, 0.84, v))
    for (let px = 0; px < w; px++) {
      const u = px / (w - 1)
      const flute = 1 + 0.055 * Math.cos(u * 12 * TAU) * fluteWeight
      const off = (py * w + px) * 4
      d[off] = Math.round(clamp(r * flute, 0, 255))
      d[off + 1] = Math.round(clamp(g * flute, 0, 255))
      d[off + 2] = Math.round(clamp(b * flute, 0, 255))
      d[off + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return canvas
}

function buildCurvedFilamentGeometry(): THREE.BufferGeometry {
  const segY = 5
  const segR = 5
  const cols = segR + 1
  const rows = segY + 1
  const pos = new Float32Array(rows * cols * 3)
  const indices: number[] = []

  for (let iy = 0; iy < rows; iy++) {
    const t = iy / segY
    const cz = Math.sin(t * Math.PI) * 0.016
    const r = lerp(0.0036, 0.0018, t)
    for (let ix = 0; ix < cols; ix++) {
      const ang = (ix / segR) * TAU
      const idx = (iy * cols + ix) * 3
      pos[idx] = Math.cos(ang) * r
      pos[idx + 1] = t
      pos[idx + 2] = cz + Math.sin(ang) * r
    }
  }

  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segR; ix++) {
      const a = iy * cols + ix
      const b = (iy + 1) * cols + ix
      const c = (iy + 1) * cols + (ix + 1)
      const d = iy * cols + (ix + 1)
      indices.push(a, b, d, b, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function buildCrystalHeartGeometry(): THREE.BufferGeometry {
  const heartPts = [
    new THREE.Vector2(0.001, -0.004),
    new THREE.Vector2(0.072, 0.008),
    new THREE.Vector2(0.074, 0.032),
    new THREE.Vector2(0.056, 0.068),
    new THREE.Vector2(0.044, 0.112),
    new THREE.Vector2(0.024, 0.146),
    new THREE.Vector2(0.001, 0.164),
  ]
  return new THREE.LatheGeometry(heartPts, 10)
}

function attachObsidianRimShader(
  mat: THREE.MeshStandardMaterial,
  uObsidianMix: { value: number },
  uKeyDirView: { value: THREE.Vector3 },
  uRimDirView: { value: THREE.Vector3 },
): void {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uObsidianMix = uObsidianMix
    sh.uniforms.uKeyDirView = uKeyDirView
    sh.uniforms.uRimDirView = uRimDirView
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObsViewPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvObsViewPos = -mvPosition.xyz;')
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform float uObsidianMix;\nuniform vec3 uKeyDirView, uRimDirView;\nvarying vec3 vObsViewPos;`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        if (uObsidianMix > 0.005) {
          float _obsLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          vec3 _obsAlbedo = mix(vec3(0.012, 0.024, 0.058), vec3(0.036, 0.068, 0.145), smoothstep(0.02, 0.25, _obsLum));
          diffuseColor.rgb = mix(diffuseColor.rgb, _obsAlbedo, uObsidianMix);
        }
        `,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
        #include <emissivemap_fragment>
        if (uObsidianMix > 0.005) {
          vec3 _ovd = length(vObsViewPos) > 1e-5 ? normalize(vObsViewPos) : vec3(0.0, 0.0, 1.0);
          float _oFres = pow(max(1e-4, 1.0 - abs(dot(normal, _ovd))), 4.5);
          float _oCatch = 0.18 + 0.82 * clamp(dot(normal, uRimDirView) * 0.72 + dot(normal, uKeyDirView) * 0.42 + 0.22, 0.0, 1.0);
          totalEmissiveRadiance += vec3(0.44, 0.74, 0.98) * (_oFres * _oCatch * 0.44) * uObsidianMix;
        }
        `,
      )
  }
  mat.customProgramCacheKey = () => 'en-obsidian-rim-v1'
}

/* ---------------- Main Engine Class ---------------- */

export class BloomIntro3DEngine {
  private canvas: HTMLCanvasElement
  private onLoadProgress?: (s: IntroLoadProgress) => void
  private onAccentChange?: (hex: string) => void

  private renderer: THREE.WebGLRenderer | null = null
  private composer: EffectComposer | null = null
  private lensPass: ShaderPass | null = null
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(36, 1, 0.03, 320)
  private flower = new THREE.Group()

  private sky!: ReturnType<typeof makeSky>
  private stars!: ReturnType<typeof makeStars>
  private pollen!: ReturnType<typeof makePollen>
  private water!: THREE.Mesh
  private halo!: ReturnType<typeof makeHalo>
  private butterfly: CelestialMonarchSystem | null = null
  private butterflyWarmed = false
  private butterflyWarmPromise: Promise<void> | null = null
  private gpuWarmed = false
  private realImagesDone = false
  private warmTimer = 0
  private yieldFrame = (): Promise<void> =>
    new Promise<void>((resolve) => {
      let settled = false
      const done = () => {
        if (!settled) {
          settled = true
          clearTimeout(tid)
          resolve()
        }
      }
      const tid = window.setTimeout(done, 48)
      requestAnimationFrame(done)
    })

  private lights!: {
    hemi: THREE.HemisphereLight
    key: THREE.DirectionalLight
    rim: THREE.DirectionalLight
    fill: THREE.DirectionalLight
    core: THREE.PointLight
  }

  private petals!: THREE.InstancedMesh
  private petalMat!: THREE.MeshStandardMaterial
  private dynAttr!: THREE.InstancedBufferAttribute
  private fadeAttr!: THREE.InstancedBufferAttribute
  private petalSeeds: PetalSeed[] = []

  private stem!: THREE.Mesh
  private stemMat!: THREE.MeshStandardMaterial
  private sepals: Array<{ mesh: THREE.Mesh; baseTilt: number; openTilt: number }> = []
  private leafGroup = new THREE.Group()
  private leafMat!: THREE.MeshStandardMaterial

  private coreGroup = new THREE.Group()
  private pod!: THREE.Mesh
  private podMat!: THREE.MeshPhysicalMaterial
  private seedMat!: THREE.MeshStandardMaterial
  private filaments!: THREE.InstancedMesh
  private anthers!: THREE.InstancedMesh
  private filMat!: THREE.MeshStandardMaterial
  private antMat!: THREE.MeshStandardMaterial
  private coreGlow!: THREE.Mesh
  private stamenSeeds: Array<[number, number, number]> = []
  private uObsidianMix = { value: 0 }
  private uKeyDirViewShared = { value: new THREE.Vector3(-4.0, 5.0, 4.0).normalize() }
  private uRimDirViewShared = { value: new THREE.Vector3(3.2, 2.0, -4.2).normalize() }

  private roseCanvas!: HTMLCanvasElement
  private peonyCanvas!: HTMLCanvasElement
  private leafCanvas!: HTMLCanvasElement
  private roseTex!: THREE.CanvasTexture
  private peonyTex!: THREE.CanvasTexture
  private leafTex!: THREE.CanvasTexture
  private texturesToDispose: THREE.Texture[] = []
  private disposables: Array<{ dispose: () => void }> = []

  private pT = 0
  private p = 0
  private portalPT = 0
  private portalP = 0
  private vel = 0
  private onPortalFallbackClip?: (openProgress: number, active: boolean) => void
  private _slashNdcA = new THREE.Vector3()
  private _slashNdcB = new THREE.Vector3()
  private _slashNdcTip = new THREE.Vector3()
  private _bfTarget = new THREE.Vector3()
  private _bfPos = new THREE.Vector3()
  private spin = 0
  private tunnel = 0
  private time = 0
  private mxT = 0
  private myT = 0
  private mx = 0
  private my = 0
  private pulse = 0
  private flowerSpin = 0
  private lastAccent = ''
  private grain = 0.035

  private width = 1
  private height = 1
  private dpr = 1
  private texSize = 384
  private reducedMotion = false
  private isSoftware = false
  private lowTier = false
  private canHalfFloat = false
  private visible = true
  private docHidden = false
  private perfSampleCount = 0
  private perfFrameAcc = 0
  private perfDowngraded = false
  private lastSoftwareMs = 0
  private lastRealMs = 0
  private avgFrameMs = 16.6
  private petalTris = 0
  private bootStartMs = 0
  private startupMs = 0
  private collisionAudit: SweptCollisionAudit = BAKED_PETAL_SHELLS.audit
  private disposed = false
  private raf = 0
  private settledFrames = 0

  private petalUniforms: {
    uTime: { value: number }
    uLen: { value: number }
    uWid: { value: number }
    uRound: { value: number }
    uCup: { value: number }
    uCurl: { value: number }
    uRoll: { value: number }
    uRipple: { value: number }
    uFlutter: { value: number }
    uShellClear: { value: number }
    uRoseMap: { value: THREE.Texture }
    uPeonyMap: { value: THREE.Texture }
    uColBase: { value: THREE.Color }
    uColMid: { value: THREE.Color }
    uColTip: { value: THREE.Color }
    uGlowCol: { value: THREE.Color }
    uGlowAmt: { value: number }
    uRim: { value: number }
    uPeonyMix: { value: number }
    uOrbMix: { value: number }
    uKeyDir: { value: THREE.Vector3 }
    uKeyDirView: { value: THREE.Vector3 }
    uRimDirView: { value: THREE.Vector3 }
    uKeyCol: { value: THREE.Color }
    uRimCol: { value: THREE.Color }
    uKeyInt: { value: number }
    uRimInt: { value: number }
    uTransCol: { value: THREE.Color }
    uTransAmt: { value: number }
    uOpenAmt: { value: number }
    uWrapMix: { value: number }
    uLotusGeom: { value: number }
    uDiagClay: { value: number }
    uColorAwake: { value: number }
    uSelfOcc: { value: number }
    uSparkle: { value: number }
    uSparkleCol: { value: THREE.Color }
    uFadeSky: { value: THREE.Color }
  } | null = null

  private PA = new Pose()
  private PB = new Pose()
  private PR = new Pose()
  private _m = new THREE.Matrix4()
  private _sc = new THREE.Vector3()
  private _q = new THREE.Quaternion()
  private _e = new THREE.Euler()
  private _v = new THREE.Vector3()
  private _v2 = new THREE.Vector3()
  private _target = new THREE.Vector3()
  private _tmpCol = new THREE.Color()
  private _tmpCol2 = new THREE.Color()
  private _camOut = new Float64Array(7)
  private _timeline: TimelineState = computeTimeline(0)
  private _statsObj: Record<string, unknown> = {}
  private _lastAccentInt = -1
  private _lastFov = -1
  private _lastViewOffX = -9999
  private _lastViewOffY = -9999
  private _lastProjW = -1
  private _lastProjH = -1
  private frameCtx: FrameCtx = {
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
  private L: Record<string, THREE.Color | number> = {}
  private LOOKS: Record<string, Record<string, THREE.Color | number>> = {}

  constructor(
    canvas: HTMLCanvasElement,
    opts?: {
      reducedMotion?: boolean
      onLoadProgress?: (s: IntroLoadProgress) => void
      onAccentChange?: (hex: string) => void
      onPortalFallbackClip?: (openProgress: number, active: boolean) => void
    },
  ) {
    this.canvas = canvas
    this.reducedMotion = !!opts?.reducedMotion
    this.onLoadProgress = opts?.onLoadProgress
    this.onAccentChange = opts?.onAccentChange
    this.onPortalFallbackClip = opts?.onPortalFallbackClip
    this.grain = this.reducedMotion ? 0.012 : 0.018

    void this.boot()
  }

  private async boot(): Promise<void> {
    this.bootStartMs = performance.now()
    const nextFrame = () => new Promise<void>((r) => { requestAnimationFrame(() => r()); setTimeout(r, 50) })

    this.onLoadProgress?.({ pct: 12, msg: 'Chuẩn bị nền đất & ánh sáng' })
    await nextFrame()
    if (this.disposed) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: false,
        alpha: true,
        premultipliedAlpha: true,
        powerPreference: 'high-performance',
      })
    } catch {
      this.onLoadProgress?.({ pct: 100, msg: 'Trình duyệt không hỗ trợ WebGL', done: true, failed: true })
      return
    }

    const gl = renderer.getContext()
    const dbg = gl.getExtension('WEBGL_debug_renderer_info')
    const rName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : ''
    this.isSoftware = /SwiftShader|llvmpipe|Subzero/i.test(rName)

    const isWeakGpu =
      /Intel.*(HD|UHD)\s*(4|5|6|7)\d{2}|Mali-G[35]|Adreno\s*(5|6[01])|PowerVR/i.test(rName)
    const minScreen = Math.min(window.innerWidth || screen.width, window.innerHeight || screen.height, screen.width, screen.height)
    const isSmallOrFewCores = minScreen < 820 || (navigator.hardwareConcurrency || 8) <= 4
    this.lowTier = this.isSoftware || isWeakGpu || isSmallOrFewCores
    this.dpr = this.lowTier ? 1.0 : Math.min(window.devicePixelRatio || 1, 1.25)
    this.texSize = this.lowTier ? 160 : 256
    this.canHalfFloat =
      typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext
        ? !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))
        : !!gl.getExtension('EXT_color_buffer_half_float')

    renderer.setPixelRatio(this.dpr)
    renderer.setClearColor(0x000000, 0)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.06
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.shadowMap.enabled = false
    renderer.info.autoReset = false
    this.renderer = renderer

    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth)
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight)
    renderer.setSize(w, h, false)
    this.width = w
    this.height = h

    this.scene.fog = new THREE.FogExp2('#050103', 0.013)
    const envRT = makeDarkStudioEnv(renderer)
    this.scene.environment = envRT.texture
    this.scene.environmentIntensity = 0.56
    this.disposables.push(envRT)

    this.onLoadProgress?.({ pct: 34, msg: 'Ươm sắc cánh hồng nhung ÉN' })
    await nextFrame()
    if (this.disposed) return

    const rand = mulberry32(34)
    const { petalSeeds, stamenSeeds } = generatePetalSeeds()
    this.petalSeeds = petalSeeds
    this.stamenSeeds = stamenSeeds

    for (const [k, def] of Object.entries(LOOK_DEFS)) {
      const o: Record<string, THREE.Color | number> = {}
      for (const prop in def) {
        const val = def[prop as keyof LookDef]
        o[prop] = typeof val === 'string' ? new THREE.Color(val) : val
      }
      this.LOOKS[k] = o
    }
    for (const prop in this.LOOKS.bud) {
      const v = this.LOOKS.bud[prop]
      this.L[prop] = v instanceof THREE.Color ? v.clone() : v
    }

    await this.initTexturesAsync()
    if (this.disposed) return
    this.initWorld(rand)
    this.onLoadProgress?.({ pct: 54, msg: 'Dựng nhụy pha lê' })
    await this.yieldFrame()
    if (this.disposed) return
    this.initAnatomy()
    this.onLoadProgress?.({ pct: 66, msg: 'Kết tầng cánh hoa 3D' })
    await this.yieldFrame()
    if (this.disposed) return
    this.initPetals()
    this.initPost(w, h)
    this.resize(w, h)
    this.bindEvents()

    this.onLoadProgress?.({ pct: 78, msg: 'Chuẩn bị cánh bướm thiên thanh' })
    await this.ensureButterflyWarmed(true)
    if (this.disposed) return

    this.onLoadProgress?.({ pct: 92, msg: 'Biên dịch ánh sáng & ổn định 60 FPS' })
    if (renderer.compileAsync) {
      await Promise.race([
        renderer.compileAsync(this.scene, this.camera),
        new Promise<void>((r) => setTimeout(r, 4200)),
      ])
    }
    if (this.disposed) return
    await this.yieldFrame()
    if (this.disposed) return

    // Pre-draw all shaders/pipelines synchronously inside loader phase so first visible frame never hitches
    const bf = this.butterfly
    if (bf) {
      bf.setWarmAllVisible(true)
      this.runGpuPreDrawWarmup(bf)
      bf.setWarmAllVisible(false)
    }
    this.step(0.016, 0.016)
    await this.yieldFrame()
    if (this.disposed) return

    this.startupMs = Math.round(performance.now() - this.bootStartMs)
    this.onLoadProgress?.({ pct: 100, msg: 'Khai hoa', done: true })
    this.warmTimer = window.setTimeout(() => {
      this.voidLoadRealImages()
    }, 260)
    this.loop()
  }

  private ensureButterfly(): CelestialMonarchSystem {
    if (!this.butterfly) {
      this.butterfly = new CelestialMonarchSystem(this.lowTier)
      this.scene.add(this.butterfly.root)
    }
    return this.butterfly
  }

  private runGpuPreDrawWarmup(bf: CelestialMonarchSystem): void {
    if (this.disposed || this.gpuWarmed || !this.renderer) return
    this.gpuWarmed = true
    const rdr = this.renderer
    const prevRt = rdr.getRenderTarget()
    const prevClearCol = new THREE.Color()
    rdr.getClearColor(prevClearCol)
    const prevClearAlpha = rdr.getClearAlpha()

    const prevFlowerVis = this.flower.visible
    const prevFilVis = this.filaments.visible
    const prevAntVis = this.anthers.visible
    const prevPodScale = this.pod.scale.x
    const prevCoreScale = this.coreGlow.scale.x
    const prevWaterVis = this.water.visible
    const prevPollenVis = this.pollen.points.visible
    const prevHaloVis = this.halo.sprite.visible
    const prevStarsVis = this.stars.points.visible
    const prevBfVis = bf.root.visible

    const savedCamPos = this.camera.position.clone()
    const savedCamQuat = this.camera.quaternion.clone()
    const savedFov = this.camera.fov
    const savedView = this.camera.view ? { ...this.camera.view } : null

    // Expose EVERY state-gated mesh & variant simultaneously inside a 16x16 scratch RT draw
    this.flower.visible = true
    this.filaments.visible = true
    this.anthers.visible = true
    this.pod.scale.setScalar(1)
    this.coreGlow.scale.setScalar(1)
    this.water.visible = true
    this.pollen.points.visible = true
    this.halo.sprite.visible = true
    this.stars.points.visible = true
    bf.setWarmAllVisible(true)

    this.camera.clearViewOffset()
    this.camera.fov = 45
    this.camera.position.set(0, 0.25, 2.4)
    this.camera.lookAt(0, 0, 0)
    this.camera.updateProjectionMatrix()
    this.camera.updateMatrixWorld(true)

    const rtType = this.canHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType
    const warmRtA = new THREE.WebGLRenderTarget(16, 16, { type: rtType, depthBuffer: true })
    const warmRtB = new THREE.WebGLRenderTarget(16, 16, { type: rtType, depthBuffer: false })

    try {
      rdr.setRenderTarget(warmRtA)
      rdr.clear()
      rdr.render(this.scene, this.camera)

      if (this.lensPass) {
        const lu = this.lensPass.uniforms
        const savedLens = {
          bloom: lu.uBloom.value,
          ca: lu.uCA.value,
          warp: lu.uWarp.value,
          portal: lu.uPortalOpen.value,
          slash: lu.uSlashProg.value,
          shock: lu.uShockProg.value,
          pinch: lu.uPinch.value,
          spark: lu.uImpactSpark.value,
        }
        lu.uBloom.value = 0.28
        lu.uCA.value = 0.002
        lu.uWarp.value = 0.08
        lu.uPortalOpen.value = 0.12
        lu.uSlashProg.value = 0.25
        lu.uShockProg.value = 0.18
        lu.uPinch.value = 0.08
        lu.uImpactSpark.value = 0.12
        this.lensPass.render(rdr, warmRtB, warmRtA, 0.016, false)
        lu.uBloom.value = savedLens.bloom
        lu.uCA.value = savedLens.ca
        lu.uWarp.value = savedLens.warp
        lu.uPortalOpen.value = savedLens.portal
        lu.uSlashProg.value = savedLens.slash
        lu.uShockProg.value = savedLens.shock
        lu.uPinch.value = savedLens.pinch
        lu.uImpactSpark.value = savedLens.spark
      }
    } finally {
      rdr.setRenderTarget(prevRt)
      rdr.setClearColor(prevClearCol, prevClearAlpha)

      bf.setWarmAllVisible(prevBfVis)
      this.flower.visible = prevFlowerVis
      this.filaments.visible = prevFilVis
      this.anthers.visible = prevAntVis
      this.pod.scale.setScalar(prevPodScale)
      this.coreGlow.scale.setScalar(prevCoreScale)
      this.water.visible = prevWaterVis
      this.pollen.points.visible = prevPollenVis
      this.halo.sprite.visible = prevHaloVis
      this.stars.points.visible = prevStarsVis

      this.camera.position.copy(savedCamPos)
      this.camera.quaternion.copy(savedCamQuat)
      this.camera.fov = savedFov
      if (savedView && savedView.enabled) {
        this.camera.setViewOffset(
          savedView.fullWidth,
          savedView.fullHeight,
          savedView.offsetX,
          savedView.offsetY,
          savedView.width,
          savedView.height,
        )
      } else {
        this.camera.clearViewOffset()
      }
      this._lastFov = -1
      this.camera.updateProjectionMatrix()
      this.camera.updateMatrixWorld(true)

      warmRtA.dispose()
      warmRtB.dispose()
      this.lastRealMs = 0
    }
  }

  private ensureButterflyWarmed(deferGpuPreDraw = false): Promise<void> {
    if (this.butterflyWarmPromise) return this.butterflyWarmPromise
    this.butterflyWarmPromise = (async () => {
      if (this.disposed || this.butterflyWarmed || !this.renderer) return
      this.butterflyWarmed = true

      let bf = this.butterfly
      if (!bf) {
        bf = await CelestialMonarchSystem.createAsync(this.lowTier, this.yieldFrame, () => this.disposed)
        if (!bf || this.disposed) {
          bf?.dispose()
          return
        }
        if (!this.butterfly) {
          this.butterfly = bf
          this.scene.add(bf.root)
        } else {
          bf.dispose()
          bf = this.butterfly
        }
      }

      if (deferGpuPreDraw) return

      const wasVisible = bf.root.visible
      bf.setWarmAllVisible(true)
      const prevFil = this.filaments.visible
      const prevAnt = this.anthers.visible
      this.filaments.visible = true
      this.anthers.visible = true
      if (this.renderer.compileAsync) {
        try {
          await Promise.race([
            this.renderer.compileAsync(bf.root, this.camera, this.scene),
            new Promise<void>((r) => setTimeout(r, 1200)),
          ])
        } catch {}
      }
      this.filaments.visible = prevFil
      this.anthers.visible = prevAnt
      if (!this.disposed) {
        this.runGpuPreDrawWarmup(bf)
        if (!wasVisible) bf.setWarmAllVisible(false)
      }
    })()
    return this.butterflyWarmPromise
  }

  private async initTexturesAsync(): Promise<void> {
    const texSize = this.texSize
    const petalHeight = new Float32Array(texSize * texSize)
    const roughCanvas = makeCanvas(texSize, texSize)
    const roughCtx = roughCanvas.getContext('2d')!
    const roughImg = roughCtx.createImageData(texSize, texSize)

    let sliceStart = performance.now()
    for (let py = 0; py < texSize; py++) {
      const v = 1 - py / (texSize - 1)
      for (let px = 0; px < texSize; px++) {
        const u = (px / (texSize - 1)) * 2 - 1
        const au = Math.abs(u)
        const fan = Math.atan2(u * 0.85, v + 0.24)
        const warp = fbm(u * 3.8, v * 4.8, 2) * 1.15
        // Two-tier botanical venation: sculpted primary ribs + fine capillary veins
        const primaryRib = Math.cos(fan * 14 + warp) * 0.14
        const capillaryVein = Math.cos(fan * 42 + warp * 1.6) * 0.065 * smooth(0.14, 0.78, v)
        const pap = (fbm(u * 36, v * 46, 2) - 0.5) * 0.14
        petalHeight[py * texSize + px] = (primaryRib + capillaryVein) * (1 - 0.36 * v) + pap

        const rVal = clamp(0.84 - 0.18 * smooth(0.45, 0.98, v) - 0.08 * smooth(0.55, 1.0, au) + pap * 0.08)
        const rc = Math.round(rVal * 255)
        const off = (py * texSize + px) * 4
        roughImg.data[off] = rc
        roughImg.data[off + 1] = rc
        roughImg.data[off + 2] = rc
        roughImg.data[off + 3] = 255
      }
      if ((py & 15) === 15 && performance.now() - sliceStart >= 6 && py + 1 < texSize) {
        await this.yieldFrame()
        if (this.disposed) return
        sliceStart = performance.now()
      }
    }
    roughCtx.putImageData(roughImg, 0, 0)
    await this.yieldFrame()
    if (this.disposed) return

    this.roseCanvas = makeCanvas(texSize, texSize)
    await paintPetalCanvasAsync(this.roseCanvas, this.yieldFrame, () => this.disposed, [[14, 0, 4], [118, 0, 22], [220, 6, 46]], null, null, undefined, 6)
    if (this.disposed) return
    this.peonyCanvas = makeCanvas(texSize, texSize)
    await paintPetalCanvasAsync(this.peonyCanvas, this.yieldFrame, () => this.disposed, [[128, 156, 138], [218, 220, 208], [244, 240, 228]], null, null, [92, 128, 108], 6)
    if (this.disposed) return

    const petalNormalCanvas = await buildSobelNormalCanvasAsync(petalHeight, texSize, 0.48, this.yieldFrame, () => this.disposed)
    if (!petalNormalCanvas || this.disposed) return

    // Leaf serrated alpha & height
    const lSize = this.lowTier ? 128 : 192
    const lHeight = new Float32Array(lSize * lSize)
    const lAlphaCanvas = makeCanvas(lSize, lSize)
    const lAlphaCtx = lAlphaCanvas.getContext('2d')!
    const lAlphaImg = lAlphaCtx.createImageData(lSize, lSize)
    sliceStart = performance.now()
    for (let py = 0; py < lSize; py++) {
      const v = 1 - py / (lSize - 1)
      for (let px = 0; px < lSize; px++) {
        const u = (px / (lSize - 1)) * 2 - 1
        const au = Math.abs(u)
        const midrib = Math.exp(-au * 26) * (1 - smooth(0.84, 1.0, v))
        const ribCoord = v * 9.0 - au * 3.6
        const lateralVein = Math.pow(0.5 + 0.5 * Math.cos(ribCoord * Math.PI * 2), 8) * smooth(0.04, 0.25, au)
        lHeight[py * lSize + px] = midrib * 0.75 + lateralVein * 0.35 + (fbm(u * 20, v * 26, 2) - 0.5) * 0.14

        const body = Math.sin(Math.pow(clamp(v), 0.76) * Math.PI) * 0.88 * (1 - 0.22 * v)
        const serr = Math.sin(v * 34 + au * 4) * 0.04 * smooth(0.12, 0.45, v) * (1 - smooth(0.88, 0.98, v))
        const limit = Math.max(0.04, body + serr)
        const val = Math.round(
          clamp(Math.min(1 - smooth(limit - 0.045, limit, au), 1 - smooth(0.955, 0.995, v), smooth(0.015, 0.055, v))) * 255,
        )
        const off = (py * lSize + px) * 4
        lAlphaImg.data[off] = val
        lAlphaImg.data[off + 1] = val
        lAlphaImg.data[off + 2] = val
        lAlphaImg.data[off + 3] = 255
      }
      if ((py & 15) === 15 && performance.now() - sliceStart >= 6 && py + 1 < lSize) {
        await this.yieldFrame()
        if (this.disposed) return
        sliceStart = performance.now()
      }
    }
    lAlphaCtx.putImageData(lAlphaImg, 0, 0)
    await this.yieldFrame()
    if (this.disposed) return
    this.leafCanvas = makeCanvas(lSize, lSize)
    paintLeafAlbedo(this.leafCanvas)
    await this.yieldFrame()
    if (this.disposed) return
    const leafNormalCanvas = await buildSobelNormalCanvasAsync(lHeight, lSize, 1.6, this.yieldFrame, () => this.disposed)
    if (!leafNormalCanvas || this.disposed) return

    this.roseTex = new THREE.CanvasTexture(this.roseCanvas)
    this.roseTex.colorSpace = THREE.SRGBColorSpace
    this.roseTex.anisotropy = 4

    this.peonyTex = new THREE.CanvasTexture(this.peonyCanvas)
    this.peonyTex.colorSpace = THREE.SRGBColorSpace
    this.peonyTex.anisotropy = 4

    const pNormTex = new THREE.CanvasTexture(petalNormalCanvas)
    pNormTex.colorSpace = THREE.NoColorSpace

    const pRoughTex = new THREE.CanvasTexture(roughCanvas)
    pRoughTex.colorSpace = THREE.NoColorSpace

    this.leafTex = new THREE.CanvasTexture(this.leafCanvas)
    this.leafTex.colorSpace = THREE.SRGBColorSpace
    this.leafTex.anisotropy = 4

    const lNormTex = new THREE.CanvasTexture(leafNormalCanvas)
    lNormTex.colorSpace = THREE.NoColorSpace

    const lAlphaTex = new THREE.CanvasTexture(lAlphaCanvas)
    lAlphaTex.colorSpace = THREE.NoColorSpace

    this.texturesToDispose.push(this.roseTex, this.peonyTex, pNormTex, pRoughTex, this.leafTex, lNormTex, lAlphaTex)
    this.leafMat = new THREE.MeshStandardMaterial({
      map: this.leafTex,
      normalMap: lNormTex,
      normalScale: new THREE.Vector2(0.52, 0.52),
      alphaMap: lAlphaTex,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
      roughness: 0.34,
      metalness: 0.04,
    })
    attachObsidianRimShader(this.leafMat, this.uObsidianMix, this.uKeyDirViewShared, this.uRimDirViewShared)

    // Closed watertight 2-sided manifold uses hardware FrontSide culling (cuts shaded fragment tris by ~50%)
    this.petalMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      normalMap: pNormTex,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: pRoughTex,
      roughness: 0.42,
      metalness: 0.06,
      side: THREE.FrontSide,
      envMapIntensity: 0.45,
    })
  }

  private initWorld(rand: () => number): void {
    this.scene.add(this.flower)

    this.sky = makeSky()
    this.scene.add(this.sky.mesh)

    this.stars = makeStars(rand, this.dpr, this.lowTier ? 72 : 180)
    this.scene.add(this.stars.points)

    this.pollen = makePollen(rand, this.dpr, this.lowTier ? 88 : 220)
    this.scene.add(this.pollen.points)

    this.water = makeWater()
    this.scene.add(this.water)

    this.halo = makeHalo()
    this.scene.add(this.halo.sprite)
    this.texturesToDispose.push(this.halo.tex)

    const hemi = new THREE.HemisphereLight(0xe6c8ce, 0x050304, 0.14)
    const key = new THREE.DirectionalLight(0xfff2f6, 2.35)
    key.position.set(-4.0, 5.0, 4.0)

    const rim = new THREE.DirectionalLight(0xff1f5a, 4.2)
    rim.position.set(3.2, 2.0, -4.2)
    const fill = new THREE.DirectionalLight(0xadbaef, 0.24)
    fill.position.set(4.0, 0.4, 3.0)
    const core = new THREE.PointLight(0xd90038, 0, 5.5, 1.8)
    core.position.set(0, 0.32, 0)
    this.lights = { hemi, key, rim, fill, core }
    this.scene.add(hemi, key, rim, fill, core)
  }

  private initAnatomy(): void {
    // Swollen rose hip receptacle + curved S-stem + 5 sepals + serrated compound leaves
    const hipPts = [
      new THREE.Vector2(0.036, -0.42),
      new THREE.Vector2(0.042, -0.30),
      new THREE.Vector2(0.075, -0.20),
      new THREE.Vector2(0.125, -0.10),
      new THREE.Vector2(0.128, -0.04),
      new THREE.Vector2(0.10, 0.01),
      new THREE.Vector2(0.01, 0.03),
    ]
    const stemMat = new THREE.MeshStandardMaterial({
      color: '#172312',
      roughness: 0.38,
      metalness: 0.04,
      emissive: new THREE.Color('#000000'),
      emissiveIntensity: 1,
    })
    attachObsidianRimShader(stemMat, this.uObsidianMix, this.uKeyDirViewShared, this.uRimDirViewShared)
    this.stemMat = stemMat
    const hipMesh = new THREE.Mesh(new THREE.LatheGeometry(hipPts, 24), stemMat)
    hipMesh.castShadow = hipMesh.receiveShadow = true

    const stemCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.35, 0),
      new THREE.Vector3(0.03, -0.95, 0.02),
      new THREE.Vector3(-0.08, -2.2, 0.05),
      new THREE.Vector3(0.06, -3.7, -0.04),
      new THREE.Vector3(-0.02, -5.6, 0.02),
      new THREE.Vector3(0, -8.2, 0),
    ])
    this.stem = new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 96, 0.038, 10, false), stemMat)
    this.stem.castShadow = this.stem.receiveShadow = true
    this.flower.add(this.stem)
    this.stem.add(hipMesh)

    const sepalGeo = buildSepalGeometry()
    for (let i = 0; i < 5; i++) {
      const th = (i / 5) * TAU + 0.35
      const mesh = new THREE.Mesh(sepalGeo, this.leafMat)
      const r = 0.128
      mesh.position.set(Math.cos(th) * r, -0.055, Math.sin(th) * r)
      mesh.rotation.order = 'YXZ'
      mesh.rotation.y = Math.PI * 0.5 - th
      mesh.rotation.x = 0.24
      mesh.castShadow = mesh.receiveShadow = true
      this.flower.add(mesh)
      this.sepals.push({ mesh, baseTilt: 0.24 + (i % 2) * 0.05, openTilt: 1.92 + (i % 2) * 0.16 })
    }

    const lf1 = buildLeafCluster(this.leafMat)
    lf1.position.copy(stemCurve.getPointAt(0.16))
    lf1.rotation.set(0.28, -0.35, -0.92)
    lf1.scale.setScalar(0.84)
    const lf2 = buildLeafCluster(this.leafMat)
    lf2.position.copy(stemCurve.getPointAt(0.28))
    lf2.rotation.set(0.32, 0.45, 0.88)
    lf2.scale.setScalar(0.92)
    this.leafGroup.add(lf1, lf2)
    this.leafGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true
        obj.receiveShadow = true
      }
    })
    this.flower.add(this.leafGroup)

    // Sculpted Celadon-to-Champagne lotus receptacle chalice + flush bronze carpels + arcuate golden stamens
    const podPts = [
      new THREE.Vector2(0.001, -0.02),
      new THREE.Vector2(0.032, 0.004),
      new THREE.Vector2(0.052, 0.045),
      new THREE.Vector2(0.078, 0.098),
      new THREE.Vector2(0.084, 0.124),
      new THREE.Vector2(0.076, 0.136),
      new THREE.Vector2(0.046, 0.133),
      new THREE.Vector2(0.001, 0.130),
    ]
    const podGeo = new THREE.LatheGeometry(podPts, 36)
    const podPos = podGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < podPos.count; i++) {
      const px = podPos.getX(i)
      const py = podPos.getY(i)
      const pz = podPos.getZ(i)
      const pr = Math.hypot(px, pz)
      if (pr > 1e-4) {
        const theta = Math.atan2(pz, px)
        const flute = 1 + 0.028 * Math.cos(theta * 12) * smooth(0.02, 0.11, py) * (1 - smooth(0.115, 0.138, py))
        podPos.setX(i, px * flute)
        podPos.setZ(i, pz * flute)
      }
    }
    podGeo.computeVertexNormals()

    const podTex = new THREE.CanvasTexture(buildPodGradientCanvas())
    podTex.colorSpace = THREE.SRGBColorSpace
    this.texturesToDispose.push(podTex)

    this.podMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: podTex,
      roughness: 0.44,
      metalness: 0.12,
      sheen: 0.42,
      sheenColor: new THREE.Color('#f2e2b4'),
      emissive: new THREE.Color('#3b2c0f'),
      emissiveIntensity: 0.16,
    })
    this.pod = new THREE.Mesh(podGeo, this.podMat)
    this.pod.castShadow = this.pod.receiveShadow = true
    this.coreGroup.add(this.pod)

    const seedGeo = new THREE.SphereGeometry(0.0095, 10, 8)
    this.seedMat = new THREE.MeshStandardMaterial({
      color: '#8a6b32',
      roughness: 0.36,
      metalness: 0.28,
      emissive: new THREE.Color('#2b1e08'),
      emissiveIntensity: 0.14,
    })
    const seeds = new THREE.InstancedMesh(seedGeo, this.seedMat, 19)
    const m = new THREE.Matrix4()
    for (let k = 0; k < 19; k++) {
      const rr = Math.sqrt((k + 0.45) / 19) * 0.058
      const a = k * GOLDEN
      const sScale = 0.85 + (k % 3) * 0.12
      const sy = 0.133 - (rr / 0.058) * 0.003
      m.makeScale(sScale, 0.36, sScale).setPosition(Math.cos(a) * rr, sy, Math.sin(a) * rr)
      seeds.setMatrixAt(k, m)
    }
    this.pod.add(seeds)

    const filGeo = buildCurvedFilamentGeometry()
    this.filMat = new THREE.MeshStandardMaterial({
      color: '#e2cea0',
      roughness: 0.46,
      emissive: new THREE.Color('#8a6e38'),
      emissiveIntensity: 0.14,
    })
    this.filMat.onBeforeCompile = (sh) => {
      sh.uniforms.uSapphFilMix = this.uObsidianMix
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vFilH;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFilH = position.y;')
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uSapphFilMix;\nvarying float vFilH;')
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
          #include <color_fragment>
          if (uSapphFilMix > 0.005) {
            vec3 _fCol = mix(vec3(0.028, 0.085, 0.24), vec3(0.40, 0.72, 0.94), smoothstep(0.32, 1.0, vFilH));
            diffuseColor.rgb = mix(diffuseColor.rgb, _fCol, uSapphFilMix);
          }
          `,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
          #include <emissivemap_fragment>
          if (uSapphFilMix > 0.005) {
            totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(0.42, 0.76, 0.96) * smoothstep(0.60, 1.0, vFilH) * 0.28, uSapphFilMix);
          }
          `,
        )
    }
    this.filMat.customProgramCacheKey = () => 'en-sapphire-filament-v1'
    this.filaments = new THREE.InstancedMesh(filGeo, this.filMat, 64)
    this.antMat = new THREE.MeshStandardMaterial({
      color: '#e8c672',
      roughness: 0.30,
      metalness: 0.24,
      emissive: new THREE.Color('#c89b3c'),
      emissiveIntensity: 0.28,
    })
    this.antMat.onBeforeCompile = (sh) => {
      sh.uniforms.uSapphFilMix = this.uObsidianMix
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vAntSeed;')
        .replace(
          '#include <project_vertex>',
          /* glsl */ `
          #include <project_vertex>
          #ifdef USE_INSTANCING
            vAntSeed = fract(sin(instanceMatrix[3].x * 19.31 + instanceMatrix[3].z * 31.73 + instanceMatrix[3].y * 47.17) * 43758.5453);
          #else
            vAntSeed = 0.5;
          #endif
          `,
        )
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uSapphFilMix;\nvarying float vAntSeed;')
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
          #include <emissivemap_fragment>
          if (uSapphFilMix > 0.005) {
            float _antFocal = mix(0.24, 1.28, smoothstep(0.42, 0.94, vAntSeed));
            totalEmissiveRadiance *= mix(1.0, _antFocal, uSapphFilMix);
          }
          `,
        )
    }
    this.antMat.customProgramCacheKey = () => 'en-sapphire-anther-v1'
    const antGeo = new THREE.SphereGeometry(0.009, 8, 6)
    antGeo.scale(0.72, 2.35, 0.72)
    this.anthers = new THREE.InstancedMesh(antGeo, this.antMat, 64)
    this.filaments.frustumCulled = this.anthers.frustumCulled = false
    this.filaments.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.anthers.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.coreGroup.add(this.filaments, this.anthers)

    const heartGeo = buildCrystalHeartGeometry()
    const cgMat = new THREE.MeshPhysicalMaterial({
      color: '#1b5fd1',
      emissive: new THREE.Color('#0d3c94'),
      emissiveIntensity: 0.22,
      roughness: 0.05,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      ior: 1.77,
      flatShading: true,
    })
    this.coreGlow = new THREE.Mesh(heartGeo, cgMat)
    this.coreGlow.position.y = 0.018
    this.coreGroup.add(this.coreGlow)
    this.disposables.push(podGeo, this.podMat, seedGeo, this.seedMat, filGeo, antGeo, heartGeo, cgMat)
    this.flower.add(this.coreGroup)
  }

  private initPetals(): void {
    const segU = this.lowTier ? 8 : 9
    const segV = this.lowTier ? 11 : 14
    const geo = buildOrganicPetalGeometry(segU, segV)

    this.collisionAudit = BAKED_PETAL_SHELLS.audit

    const dyn = new THREE.InstancedBufferAttribute(new Float32Array(PETAL_COUNT * 4), 4)
    dyn.setUsage(THREE.DynamicDrawUsage)
    const fade = new THREE.InstancedBufferAttribute(new Float32Array(PETAL_COUNT).fill(1), 1)
    fade.setUsage(THREE.DynamicDrawUsage)
    const vary = new THREE.InstancedBufferAttribute(new Float32Array(PETAL_COUNT * 4), 4)
    const shell = new THREE.InstancedBufferAttribute(new Float32Array(PETAL_COUNT * 4), 4)
    const shellLotus = new THREE.InstancedBufferAttribute(new Float32Array(PETAL_COUNT * 4), 4)
    for (let i = 0; i < PETAL_COUNT; i++) {
      const sd = this.petalSeeds[i]
      dyn.array[i * 4 + 1] = 1
      dyn.array[i * 4 + 2] = sd.a
      vary.array[i * 4] = i / (PETAL_COUNT - 1)
      vary.array[i * 4 + 1] = sd.b
      vary.array[i * 4 + 2] = sd.c - 0.5
      shell.array[i * 4] = BAKED_PETAL_SHELLS.rArcBud[i]
      shell.array[i * 4 + 1] = BAKED_PETAL_SHELLS.rArcBloom[i]
      shell.array[i * 4 + 2] = BAKED_PETAL_SHELLS.shellCorrRose[i]
      shell.array[i * 4 + 3] = BAKED_PETAL_SHELLS.shingleSign[i]
      shellLotus.array[i * 4] = BAKED_PETAL_SHELLS.rArcLotusClosed[i]
      shellLotus.array[i * 4 + 1] = BAKED_PETAL_SHELLS.rArcLotusOpen[i]
      shellLotus.array[i * 4 + 2] = BAKED_PETAL_SHELLS.shellCorrLotus[i]
      shellLotus.array[i * 4 + 3] = 1.0
    }
    geo.setAttribute('aDyn', dyn)
    geo.setAttribute('aFade', fade)
    geo.setAttribute('aVar', vary)
    geo.setAttribute('aShell', shell)
    geo.setAttribute('aShellLotus', shellLotus)
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 12)
    this.petalTris = geo.index ? Math.round((geo.index.count / 3) * PETAL_COUNT) : 0
    this.dynAttr = dyn
    this.fadeAttr = fade

    const u = {
      uTime: { value: 0 },
      uLen: { value: 1 },
      uWid: { value: 0.96 },
      uRound: { value: 1 },
      uCup: { value: 0.36 },
      uCurl: { value: 0 },
      uRoll: { value: 0.40 },
      uRipple: { value: 0.12 },
      uFlutter: { value: 0.04 },
      uShellClear: { value: 1 },
      uRoseMap: { value: this.roseTex },
      uPeonyMap: { value: this.peonyTex },
      uColBase: { value: new THREE.Color('#160205') },
      uColMid: { value: new THREE.Color('#480610') },
      uColTip: { value: new THREE.Color('#6e101d') },
      uGlowCol: { value: new THREE.Color('#38060e') },
      uGlowAmt: { value: 0 },
      uRim: { value: 0.16 },
      uPeonyMix: { value: 0 },
      uOrbMix: { value: 0 },
      uKeyDir: { value: new THREE.Vector3(-4.0, 5.0, 4.0).normalize() },
      uKeyDirView: this.uKeyDirViewShared,
      uRimDirView: this.uRimDirViewShared,
      uKeyCol: { value: new THREE.Color('#FFE0B1') },
      uRimCol: { value: new THREE.Color('#FF789D') },
      uKeyInt: { value: 3.3 },
      uRimInt: { value: 3.5 },
      uTransCol: { value: new THREE.Color('#E68A82') },
      uTransAmt: { value: 0.72 },
      uOpenAmt: { value: 0.0 },
      uWrapMix: { value: 1.0 },
      uLotusGeom: { value: 0.0 },
      uDiagClay: { value: 0.0 },
      uColorAwake: { value: 0.0 },
      uSelfOcc: { value: this.lowTier ? 1.0 : 0.42 },
      uSparkle: { value: 0.75 },
      uSparkleCol: { value: new THREE.Color('#ff4f82') },
      uFadeSky: { value: new THREE.Color('#050207') },
    }
    this.petalUniforms = u

    this.petalMat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u)
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + PETAL_VERT_GLSL)
        .replace(
          '#include <beginnormal_vertex>',
          /* glsl */ `
          vec2 _pUv = uv;
          vec3 _pPos = petalPos3D(_pUv);
          float _eps = 0.008;
          float _su = _pUv.x > 0.98 ? -_eps : _eps;
          float _sv = _pUv.y > 0.98 ? -_eps : _eps;
          vec3 _dU = (petalPos3D(vec2(_pUv.x + _su, _pUv.y)) - _pPos) * sign(_su);
          vec3 _dV = (petalPos3D(vec2(_pUv.x, _pUv.y + _sv)) - _pPos) * sign(_sv);
          vec3 _nrm = cross(_dU, _dV);
          vec3 _surfN = length(_nrm) > 1e-6 ? normalize(_nrm) : vec3(0.0, 0.0, 1.0);
          vec3 _dispPos = _pPos + _surfN * (aThick.x * aThick.y * uLen);
          float _edgeFade = 1.0 - smoothstep(0.0, 0.0025, aThick.y);
          vec3 _edgeTiltDir = length(_pPos.xz) > 1e-5 ? normalize(vec3(_pPos.x, 0.0, _pPos.z)) : vec3(0.0, 0.0, 1.0);
          vec3 objectNormal = normalize(_surfN * aThick.x + _edgeTiltDir * (0.24 * _edgeFade));
          #ifdef USE_INSTANCING
            vec3 _tanLocal = mat3(instanceMatrix) * _dV;
          #else
            vec3 _tanLocal = _dV;
          #endif
          vec3 _tanViewRaw = (modelViewMatrix * vec4(_tanLocal, 0.0)).xyz;
          vTangentView = length(_tanViewRaw) > 1e-6 ? normalize(_tanViewRaw) : vec3(0.0, 1.0, 0.0);
          vPUv = _pUv;
          vGlow = aDyn.w;
          vVar = aVar.y;
          vRank = aVar.x;
          vFade = aFade;
          vThick = clamp(aThick.y / 0.011, 0.0, 1.0);
          `,
        )
        .replace('#include <begin_vertex>', 'vec3 transformed = _dispPos;')
        .replace(
          '#include <project_vertex>',
          /* glsl */ `
          #include <project_vertex>
          vCustomViewPos = -mvPosition.xyz;
          #ifdef USE_INSTANCING
            vCustomWorldPos = (modelMatrix * (instanceMatrix * vec4(transformed, 1.0))).xyz;
          #else
            vCustomWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          #endif
          `,
        )

      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform sampler2D uRoseMap, uPeonyMap;
          uniform vec3 uColBase, uColMid, uColTip, uGlowCol, uKeyDir, uKeyDirView, uRimDirView, uKeyCol, uRimCol, uTransCol, uSparkleCol, uFadeSky;
          uniform float uTime, uGlowAmt, uRim, uPeonyMix, uOrbMix, uKeyInt, uRimInt, uTransAmt, uOpenAmt, uColorAwake, uSelfOcc, uSparkle, uDiagClay;
          varying vec2 vPUv;
          varying float vGlow, vVar, vRank, vFade, vThick;
          varying vec3 vCustomViewPos, vCustomWorldPos, vTangentView;
          vec3 _sparkHash3(vec2 p) {
            vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
            p3 += dot(p3, p3.yxz + 33.33);
            return fract((p3.xxy + p3.yzz) * p3.zyx);
          }
          float _rubyGlint(vec2 uv, vec3 nrm, vec3 tVec, vec3 bVec, vec3 hKey, vec3 hRim, float seedShift) {
            vec2 g = uv * vec2(38.0, 56.0) + vec2(seedShift * 23.7, vRank * 17.3);
            vec2 id = floor(g);
            vec2 f = fract(g) - 0.5;
            vec3 h = _sparkHash3(id);
            vec2 dp = f - (h.xy - 0.5) * 0.46;
            float r = length(dp);
            float pin = smoothstep(0.34, 0.03, r);
            float crossStar = (exp(-abs(dp.y) * 28.0) * smoothstep(0.46, 0.0, abs(dp.x)) + exp(-abs(dp.x) * 28.0) * smoothstep(0.46, 0.0, abs(dp.y))) * 0.42;
            vec3 fN = normalize(nrm + (h.x - 0.5) * 1.15 * tVec + (h.y - 0.5) * 1.15 * bVec);
            float fire = pow(max(1e-4, dot(fN, hKey)), 42.0) * 1.65 + pow(max(1e-4, dot(fN, hRim)), 28.0) * 1.95;
            float twinkle = pow(max(1e-4, 0.5 + 0.5 * sin(uTime * (3.0 + h.z * 4.2) + h.x * 53.0 + seedShift * 29.0)), 2.0);
            return clamp(pin + crossStar, 0.0, 1.35) * fire * twinkle * step(0.36, h.z);
          }
          `,
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
          #include <color_fragment>
          float pv = clamp(vPUv.y, 0.0, 1.0);
          float pu = clamp(abs(vPUv.x - 0.5) * 2.0, 0.0, 1.0);
          if (vFade < 0.995) {
            float _meltBias = pu * 0.36 + smoothstep(0.45, 1.0, pv) * 0.22;
            float _meltFade = clamp((vFade * 1.38 - _meltBias) / 1.02, 0.0, 1.0);
            float _softFade = smoothstep(0.0, 0.56, _meltFade);
            if (_softFade < 0.999) {
              float _ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
              if (_softFade <= 0.008 || _ign > _softFade) discard;
            }
          }
          vec3 roseTex = uPeonyMix > 0.998 ? vec3(1.0) : texture2D(uRoseMap, vPUv).rgb;
          vec3 peonyTex = uPeonyMix < 0.002 ? vec3(1.0) : texture2D(uPeonyMap, vPUv).rgb;
          vec3 photoCol = uPeonyMix < 0.002 ? roseTex : (uPeonyMix > 0.998 ? peonyTex : mix(roseTex, peonyTex, uPeonyMix));
          float photoLum = clamp(dot(photoCol, vec3(0.299, 0.587, 0.114)), 0.08, 1.0);

          // Dramatic 3-stage visible ombré gradient + scroll-driven monochrome-to-ruby awakening wave in Act I
          float _lotusShadeMask = uPeonyMix * (1.0 - uOrbMix);
          vec3 petalTint = mix(
            mix(vec3(0.94, 0.89, 0.92), vec3(1.07, 1.03, 0.99), fract(vVar * 7.31)),
            vec3(0.985, 0.995, 0.99),
            _lotusShadeMask
          );
          float _rubyMask = clamp((1.0 - uPeonyMix) * (1.0 - uOrbMix), 0.0, 1.0);
          float _awakeWave = smoothstep(0.0, 1.0, clamp(uColorAwake * 1.42 - (1.0 - pv) * 0.28 - vRank * 0.14, 0.0, 1.0));
          float _ombre = clamp(smoothstep(0.30, 0.96, pv) * 0.68 + smoothstep(0.08, 0.92, vRank) * 0.32 + pu * 0.08, 0.0, 1.0);
          vec3 _rubyOmbre = mix(uColBase, uColMid, smoothstep(0.0, 0.46, _ombre));
          _rubyOmbre = mix(_rubyOmbre, uColTip, smoothstep(0.42, 0.82, _ombre));
          vec3 _tipCrystal = mix(vec3(1.0, 0.12, 0.40), vec3(1.0, 0.70, 0.80), smoothstep(0.84, 1.0, pv));
          _rubyOmbre = mix(_rubyOmbre, _tipCrystal, smoothstep(0.74, 1.0, _ombre) * (0.26 + 0.42 * uOpenAmt) * _awakeWave);
          vec3 _baseGrad = mix(uColBase, uColMid, smoothstep(0.06, 0.54, pv));
          _baseGrad = mix(_baseGrad, uColTip, smoothstep(0.46, 0.96, pv + pu * 0.12));
          vec3 gradedGrad = mix(_baseGrad, _rubyOmbre, _rubyMask);
          vec3 gradedPhoto = gradedGrad * mix(photoCol / max(photoLum, 0.22), vec3(1.0), 0.42) * (0.78 + 0.34 * photoLum) * petalTint;

          // Deep contact occlusion: velvet wine crevices on Ruby + jade sculpted depth on Lotus + jeweler cavity contrast on Sapphire
          float crevice = smoothstep(0.0, mix(0.50, 0.28, uOpenAmt), pv);
          float pocketMin = mix(mix(0.16, 0.36, uPeonyMix), 0.22, uOrbMix);
          float rankMin = mix(mix(0.22, 0.50, uPeonyMix), 0.36, uOrbMix);
          float tierContact = mix(rankMin, 1.0, smoothstep(0.02, 0.82, vRank + uOpenAmt * 0.14));
          float overlapBand = mix(0.84, 1.0, smoothstep(0.08, 0.54, pu + pv * 0.45));
          float keySide = smoothstep(-0.85, 0.55, dot(vCustomWorldPos, uKeyDir));
          float dirOcc = mix(1.0, mix(mix(mix(0.54, 0.58, uPeonyMix), 0.96, keySide), 1.0, smoothstep(0.28, 0.94, vRank)), uSelfOcc * (1.0 - uOrbMix * 0.14));
          float cavityAO = mix(pocketMin, 1.0, crevice) * tierContact * overlapBand * dirOcc;
          vec3 _aoTint = mix(vec3(cavityAO), mix(vec3(0.16, 0.27, 0.22), vec3(1.0), cavityAO), _lotusShadeMask * 0.78);

          float _lFan = atan((vPUv.x - 0.5) * 1.45, pv + 0.28);
          float _lVein = pow(0.5 + 0.5 * cos(_lFan * 26.0), 4.0) * smoothstep(0.06, 0.72, pv) * (1.0 - smoothstep(0.84, 1.0, pv));
          float _lMidrib = exp(-pu * pu * 28.0) * smoothstep(0.02, 0.55, pv) * (1.0 - smoothstep(0.70, 0.98, pv));
          gradedPhoto = mix(gradedPhoto, gradedPhoto * (0.97 + 0.045 * _lVein) - vec3(0.022, 0.008, 0.015) * _lMidrib, _lotusShadeMask * 0.75);

          // Sapphire High Jewelry crystal grain & delicate translucent striae (zero coarse stripes)
          float _sFanA = atan((vPUv.x - 0.5) * 1.18, pv + 0.34);
          float _sVeinA = pow(0.5 + 0.5 * cos(_sFanA * 32.0 + sin(pv * 9.0 + vVar * 12.0) * 0.35), 6.0) * smoothstep(0.06, 0.52, pv) * (1.0 - smoothstep(0.86, 1.0, pv));
          float _sKeelA = exp(-pu * pu * 22.0) * smoothstep(0.04, 0.45, pv) * (1.0 - smoothstep(0.72, 1.0, pv));
          vec3 crystalCol = gradedGrad * (0.90 + 0.10 * _sVeinA - 0.05 * _sKeelA) * mix(0.88, 1.08, vVar);
          vec3 finalPCol = mix(gradedPhoto, crystalCol, uOrbMix) * _aoTint;
          float _monoLum = dot(finalPCol, vec3(0.299, 0.587, 0.114));
          finalPCol = mix(finalPCol, mix(vec3(_monoLum * 0.94, _monoLum * 0.96, _monoLum * 1.02), finalPCol, _awakeWave), _rubyMask);
          diffuseColor.rgb *= finalPCol * vFade;
          if (uDiagClay > 0.5) {
            diffuseColor.rgb = vec3(0.72, 0.73, 0.74);
          }
          `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `
          float _saphAA = 0.0;
          #include <normal_fragment_maps>
          if (uOrbMix > 0.005 && uDiagClay < 0.5) {
            vec3 _dndx = dFdx(normal);
            vec3 _dndy = dFdy(normal);
            float _nVar = clamp(dot(_dndx, _dndx) + dot(_dndy, _dndy), 0.0, 0.36);
            _saphAA = _nVar * 0.24;
            float _striaR = 0.90 + 0.16 * sin(pu * 14.0 + vVar * 12.0);
            float _baseR = clamp(roughnessFactor * mix(0.84, 1.16, pu) * _striaR, 0.07, 0.36);
            roughnessFactor = mix(roughnessFactor, sqrt(clamp(_baseR * _baseR + min(2.0 * _nVar, 0.22), 0.006, 0.30)), uOrbMix);
          }
          `,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
          #include <emissivemap_fragment>
          if (uDiagClay > 0.5) {
            totalEmissiveRadiance = vec3(0.0);
          } else {
            // Coordinate-space locked View-Space SSS + Per-Act Rim Separation (zero crimson leak on Lotus)
            vec3 _vd = length(vCustomViewPos) > 1e-5 ? normalize(vCustomViewPos) : vec3(0.0, 0.0, 1.0);
            float _veinRib = smoothstep(0.08, 0.42, abs(vPUv.x - 0.5) * 2.0);
            float _thin = smoothstep(0.16, 0.94, vPUv.y) * (0.42 + 0.58 * _veinRib);
            float _sssOcc = mix(mix(0.36, 0.64, uPeonyMix), 1.0, smoothstep(0.06, 0.84, vRank)) * mix(0.38, 1.0, smoothstep(0.06, 0.52, vPUv.y));

            vec3 _hKey = normalize(uKeyDirView + normal * 0.28);
            vec3 _hRim = normalize(uRimDirView + normal * 0.34);
            float _tKey = pow(max(1e-4, dot(_vd, -_hKey)), 2.6);
            float _tRim = pow(max(1e-4, dot(_vd, -_hRim)), 2.0);
            vec3 _backLight = uKeyCol * (_tKey * uKeyInt * 0.14) + uRimCol * (_tRim * uRimInt * 0.32);
            vec3 _rawSSS = uTransCol * (_backLight + uKeyCol * 0.04) * _thin * _sssOcc * uTransAmt;
            vec3 _sssGlow = _rawSSS / (1.0 + max(vec3(0.0), _rawSSS) * 1.35);

            float _ePv = clamp(vPUv.y, 0.0, 1.0);
            float _ePu = clamp(abs(vPUv.x - 0.5) * 2.0, 0.0, 1.0);
            float _eRubyMask = clamp((1.0 - uPeonyMix) * (1.0 - uOrbMix), 0.0, 1.0);
            float _eAwake = smoothstep(0.0, 1.0, clamp(uColorAwake * 1.42 - (1.0 - _ePv) * 0.28 - vRank * 0.14, 0.0, 1.0));
            float _eOmbre = clamp(smoothstep(0.30, 0.96, _ePv) * 0.68 + smoothstep(0.08, 0.92, vRank) * 0.32 + _ePu * 0.08, 0.0, 1.0);

            float _ndvAbs = saturate(abs(dot(normal, _vd)));
            float _rimFres = pow(max(1e-4, 1.0 - _ndvAbs), 2.4);
            vec3 _rubyRim = mix(vec3(0.95, 0.04, 0.24), vec3(1.0, 0.35, 0.52), _rimFres);
            vec3 _silverRim = mix(vec3(0.55, 0.58, 0.66), vec3(0.88, 0.91, 0.96), _rimFres);
            vec3 _jadeRim = mix(vec3(0.46, 0.60, 0.53), vec3(0.93, 0.91, 0.85), _rimFres);
            vec3 _roseRim = mix(_silverRim, _rubyRim, _eAwake);
            vec3 _botanicalRimTint = mix(_roseRim, _jadeRim, uPeonyMix);
            vec3 _crystalRim = mix(diffuseColor.rgb, _botanicalRimTint, 0.78) * _rimFres * _thin * uRim;

            vec3 _sapphireRad = vec3(0.0);
            if (uOrbMix > 0.005) {
              // 1) Beer-Lambert thickness absorption along slanted view ray (IOR 1.77 corundum)
              float _slabT = mix(0.20, 1.0, vThick) * mix(1.0, 0.26, smoothstep(0.45, 0.98, _ePv)) * mix(1.0, 0.34, smoothstep(0.55, 1.0, _ePu));
              float _optPath = clamp(_slabT / mix(1.0, 0.36, 1.0 - _ndvAbs) + (1.0 - smoothstep(0.04, 0.65, vRank)) * 0.28, 0.04, 1.35);
              vec3 _beerAbsorb = exp(-vec3(4.1, 2.0, 0.56) * (_optPath * 1.12));
              vec3 _gemBaseTint = mix(uColBase * 0.45, mix(uColMid, uColTip, smoothstep(0.42, 0.96, _ePv)), clamp(_beerAbsorb.g * 1.15, 0.0, 1.0));
              _gemBaseTint = mix(_gemBaseTint, vec3(0.76, 0.91, 0.99), pow(clamp(_beerAbsorb.r, 0.0, 1.0), 1.45) * 0.32);
              diffuseColor.rgb = mix(diffuseColor.rgb, _gemBaseTint * cavityAO * vFade, uOrbMix * 0.78);

              // 2) Corundum Fresnel + internal optical light & translucent striae
              float _fresSaph = 0.077 + 0.923 * pow(max(1e-4, 1.0 - _ndvAbs), 5.0);
              float _fresRimS = pow(max(1e-4, 1.0 - _ndvAbs), 3.0);
              float _cFanS = atan((vPUv.x - 0.5) * 1.18, _ePv + 0.34);
              float _cStriaS = pow(0.5 + 0.5 * cos(_cFanS * 32.0 + sin(_ePv * 9.0 + vVar * 12.0) * 0.35), 6.0);
              float _cMaskS = 0.62 + 0.48 * _cStriaS * smoothstep(0.06, 0.52, _ePv);
              vec3 _bodyTransmit = mix(uColMid * 0.72, mix(uColTip, vec3(0.875, 0.937, 0.980), _beerAbsorb.r * 0.42), _beerAbsorb.g);
              float _cavityVisS = mix(0.20, 1.0, smoothstep(0.04, 0.78, vRank)) * mix(0.18, 1.0, smoothstep(0.05, 0.48, _ePv));
              vec3 _internalFire = _bodyTransmit * (_tKey * uKeyInt * 0.14 + _tRim * uRimInt * 0.26 + 0.032) * _cMaskS * _cavityVisS * uTransAmt;
              _internalFire = _internalFire / (1.0 + max(vec3(0.0), _internalFire) * 1.15);

              // 3) Anisotropic stretched crystal highlights along curved petal spine (AA-stabilized)
              vec3 _tanProj = vTangentView - normal * dot(vTangentView, normal);
              vec3 _sT = length(_tanProj) > 1e-4 ? normalize(_tanProj) : vec3(0.0, 1.0, 0.0);
              vec3 _sB = cross(normal, _sT);
              vec3 _hK = normalize(uKeyDirView + _vd);
              vec3 _hR = normalize(uRimDirView + _vd);
              float _htK = dot(_hK, _sT);
              float _hbK = dot(_hK, _sB);
              float _htR = dot(_hR, _sT);
              float _hbR = dot(_hR, _sB);
              float _anisoK = exp(-(_htK * _htK / 0.22 + _hbK * _hbK / (0.032 + _saphAA))) * smoothstep(0.0, 0.24, dot(normal, uKeyDirView));
              float _anisoR = exp(-(_htR * _htR / 0.24 + _hbR * _hbR / (0.038 + _saphAA))) * step(0.0, dot(normal, _hR));
              vec3 _anisoHi = (uKeyCol * _anisoK * 0.44 + vec3(0.514, 0.784, 0.937) * _anisoR * 0.32) * mix(0.26, 1.0, smoothstep(0.06, 0.65, _ePv)) * _cavityVisS;

              // 4) Selective Platinum beveled edge illumination
              float _bevelBand = clamp(smoothstep(0.68, 0.99, _ePu) * smoothstep(0.18, 0.92, _ePv) + smoothstep(0.80, 1.0, _ePv) * 0.78, 0.0, 1.0);
              float _edgeCatch = 0.22 + 0.78 * saturate(dot(normal, uKeyDirView) * 0.58 + dot(normal, uRimDirView) * 0.68 + 0.22);
              vec3 _platEdge = mix(vec3(0.514, 0.784, 0.937), vec3(0.875, 0.937, 0.980), _fresRimS) * _bevelBand * (_fresSaph * 2.1 + _fresRimS * 0.16) * _edgeCatch * _cavityVisS * uRim;

              _sapphireRad = _internalFire + _anisoHi + _platEdge;
            }

            vec3 _rubySparkle = vec3(0.0);
            if (uSparkle > 0.01 && uOrbMix < 0.99) {
              vec3 _safeN = length(normal) > 1e-5 ? normalize(normal) : vec3(0.0, 0.0, 1.0);
              vec3 _refUp = abs(_safeN.y) < 0.88 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
              vec3 _tVec = normalize(cross(_refUp, _safeN));
              vec3 _bVec = cross(_safeN, _tVec);
              vec3 _hSpecKey = normalize(uKeyDirView + _vd);
              vec3 _hSpecRim = normalize(uRimDirView + _vd);
              float _glint = _rubyGlint(vPUv, _safeN, _tVec, _bVec, _hSpecKey, _hSpecRim, vVar);
              float _glintCore = min(_glint, 1.65);
              float _sparkGrad = mix(smoothstep(0.28, 0.88, _ePv) * (0.42 + 0.58 * smoothstep(0.18, 0.90, vRank)), smoothstep(0.50, 0.94, _eOmbre), _eRubyMask);
              float _edgeCrystal = smoothstep(0.78, 1.0, _ePv) * _rimFres * 0.75;
              float _sparkMask = (_sparkGrad + _edgeCrystal) * (0.35 + 0.65 * uOpenAmt);
              vec3 _sparkCoreCol = mix(vec3(2.2, 2.3, 2.5), vec3(3.0, 2.1, 1.85), mix(1.0, _eAwake, _eRubyMask));
              _rubySparkle = (uSparkleCol * 2.6 * _glint + _sparkCoreCol * (_glintCore * _glintCore) * 1.65) * _sparkMask * uSparkle * (1.0 - uOrbMix);
            }
            vec3 _ombreEdgeGlow = mix(vec3(0.95, 0.02, 0.24), vec3(1.0, 0.45, 0.62), smoothstep(0.82, 1.0, _eOmbre)) * smoothstep(0.58, 0.98, _eOmbre) * (0.22 + 0.34 * uOpenAmt) * _eRubyMask * _eAwake;
            float _eLotusMask = uPeonyMix * (1.0 - uOrbMix);
            vec3 _satinPearl = vec3(0.0);
            if (_eLotusMask > 0.005) {
              float _ndv = _ndvAbs;
              float _satinGrazing = pow(max(1e-4, 1.0 - _ndv), 1.85) * smoothstep(0.08, 0.92, _ePv);
              vec3 _hKeySatin = normalize(uKeyDirView + _vd);
              float _satinLobe = pow(max(1e-4, dot(normal, _hKeySatin)), 14.0) * 0.16;
              float _edgeThin = smoothstep(0.45, 0.98, _ePu) * smoothstep(0.20, 0.96, _ePv) + smoothstep(0.76, 1.0, _ePv) * 0.65;
              vec3 _pearlShift = mix(vec3(0.96, 0.93, 0.85), vec3(0.74, 0.88, 0.82), smoothstep(0.25, 0.85, 1.0 - _ndv));
              float _pearlOcc = mix(0.28, 1.0, smoothstep(0.04, 0.78, vRank)) * mix(0.32, 1.0, smoothstep(0.08, 0.55, _ePv));
              _satinPearl = (_pearlShift * (_satinGrazing * 0.16 + _satinLobe) + vec3(0.92, 0.96, 0.90) * _edgeThin * _rimFres * 0.14) * _pearlOcc * _eLotusMask;
            }

            vec3 _bloomCore = uGlowCol * uGlowAmt * (0.35 + vGlow) * (pow(max(vPUv.y, 1e-4), 1.5) * 0.55 + _rimFres * 0.65);
            totalEmissiveRadiance += max(vec3(0.0), mix(_sssGlow + _crystalRim * 0.70, _sapphireRad, uOrbMix) + _bloomCore + _rubySparkle + _ombreEdgeGlow + _satinPearl) * vFade;
          }
          `,
        )
        .replace(
          '#include <opaque_fragment>',
          /* glsl */ `
          if (uOrbMix > 0.005 && uDiagClay < 0.5) {
            vec3 _knee = outgoingLight / (1.0 + max(vec3(0.0), outgoingLight - vec3(1.55)) * 0.72);
            outgoingLight = mix(outgoingLight, _knee, uOrbMix);
          }
          if (vFade < 0.995) {
            vec3 _dissolveSky = mix(uFadeSky, vec3(0.008, 0.010, 0.013), uDiagClay);
            outgoingLight = mix(_dissolveSky, outgoingLight, smoothstep(0.08, 0.90, vFade));
          }
          #include <opaque_fragment>
          `,
        )
    }
    this.petalMat.customProgramCacheKey = () => 'en-bloom-organic-shell-v21'

    this.petals = new THREE.InstancedMesh(geo, this.petalMat, PETAL_COUNT)
    this.petals.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.petals.frustumCulled = false
    this.flower.add(this.petals)
    this.disposables.push(geo, this.petalMat, this.leafMat, this.stemMat, this.filMat, this.antMat)
  }

  private initPost(w: number, h: number): void {
    const renderer = this.renderer!
    // Graceful direct single-pass fallback on ancient GPUs lacking HalfFloat render targets
    if (!this.canHalfFloat) {
      this.composer = null
      this.lensPass = null
      return
    }

    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 0 })
    const composer = new EffectComposer(renderer, rt)
    composer.setPixelRatio(this.dpr)
    composer.setSize(w, h)
    composer.addPass(new RenderPass(this.scene, this.camera))

    // Single-pass ACES Filmic + Cheap 8-Tap HDR Glow + Lens (CA, Warp, Vignette, Grain, Flash)
    const lensMat = new THREE.RawShaderMaterial({
      toneMapped: false,
      defines: {
        SRGB_TRANSFER: '',
      },
      uniforms: {
        tDiffuse: { value: null },
        toneMappingExposure: { value: renderer.toneMappingExposure },
        uBloom: { value: 0.34 },
        uTime: { value: 0 },
        uCA: { value: 0 },
        uWarp: { value: 0 },
        uWarpTaps: { value: this.lowTier ? 5 : 10 },
        uGrain: { value: this.grain },
        uFlash: { value: 0 },
        uFlashCol: { value: new THREE.Vector3(0.9, 0.94, 0.98) },
        uRes: { value: new THREE.Vector2(w * this.dpr, h * this.dpr) },
        uPortalOpen: { value: 0 },
        uSlashProg: { value: 0 },
        uShockProg: { value: 0 },
        uSlashA: { value: new THREE.Vector2(0.14, 0.16) },
        uSlashB: { value: new THREE.Vector2(0.86, 0.84) },
        uSlashTip: { value: new THREE.Vector2(0.50, 0.50) },
        uImpactSpark: { value: 0 },
        uPinch: { value: 0 },
      },
      vertexShader: /* glsl */ `
        precision highp float;
        uniform mat4 modelViewMatrix;
        uniform mat4 projectionMatrix;
        attribute vec3 position;
        attribute vec2 uv;
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform sampler2D tDiffuse;
        uniform float toneMappingExposure, uBloom, uTime, uCA, uWarp, uWarpTaps, uGrain, uFlash;
        uniform float uPortalOpen, uSlashProg, uShockProg, uImpactSpark, uPinch;
        uniform vec3 uFlashCol;
        uniform vec2 uRes, uSlashA, uSlashB, uSlashTip;
        varying vec2 vUv;
        #include <colorspace_pars_fragment>
        float sHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
        float sNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(sHash(i), sHash(i + vec2(1.0, 0.0)), f.x),
            mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        float sFbm(vec2 p) {
          return sNoise(p) * 0.65 + sNoise(p * 2.13 + 3.7) * 0.35;
        }
        void main() {
          vec4 fgCenter = texture2D(tDiffuse, vUv);
          float hasPortal = (uSlashProg > 0.002 || uPortalOpen > 0.002 || uShockProg > 0.002 || uPinch > 0.002) ? 1.0 : 0.0;
          float fgMask = hasPortal > 0.5 ? clamp(fgCenter.a, 0.0, 1.0) : 1.0;
          vec2 portalUv = vUv;
          float portalAlpha = 1.0;
          float razorCore = 0.0;
          float strainHalo = 0.0;
          float splinterGlow = 0.0;
          float wallShadowAO = 0.0;
          float centerSpark = 0.0;
          float shockRing = 0.0;
          float mistSparkle = 0.0;

          if (hasPortal > 0.5) {
            float asp = max(uRes.x, 1.0) / max(uRes.y, 1.0);
            vec2 aspScale = vec2(asp, 1.0);
            vec2 delta = (uSlashB - uSlashA) * aspScale;
            float abLen = max(length(delta), 0.12);
            vec2 dir = delta / abLen;
            vec2 perp = vec2(-dir.y, dir.x);
            vec2 mid = vec2(0.5) * aspScale;
            vec2 p = vUv * aspScale - mid;
            float along = dot(p, dir);
            float perpDist = dot(p, perp);

            // Asymmetric katana-curved spatial fault line with crisp crystalline micro-fracture jitter
            float microFract = (sFbm(vec2(along * 8.5, 1.4)) - 0.5) * 0.0042 * (1.0 - pow(clamp(uPortalOpen, 0.0, 1.0), 0.72));
            float arcS = sin(along * 1.48 - 0.18) * 0.072 + sin(along * 3.1 + 0.6) * 0.014 + microFract;
            float signedPerp = perpDist - arcS;

            float tipAlong = dot(uSlashTip * aspScale - mid, dir);
            float fullReach = length(aspScale) * 0.94;
            float openEase = clamp(uPortalOpen, 0.0, 1.0);
            float cutSpread = smoothstep(0.0, 0.58, clamp(uSlashProg * 1.15 + openEase * 2.4, 0.0, 1.0));
            // Tear grows directly behind butterfly nose pre-impact, then shoots outward cleanly on puncture
            float cutTail = mix(min(-0.02, tipAlong - 0.04), -fullReach, smoothstep(0.02, 0.62, cutSpread));
            float postPuncture = smoothstep(0.006, 0.20, openEase);
            float cutHead = mix(tipAlong + 0.02, fullReach, postPuncture);
            float tailFade = smoothstep(cutTail - 0.06, cutTail + 0.18, along);
            float headFade = 1.0 - smoothstep(cutHead - 0.26, cutHead + 0.04, along);
            float inSeg = tailFade * headFade;

            // Taut razor almond opening holding dramatic diagonal tension before wide canyon unwrap
            float almond = exp(-along * along * mix(2.35, 0.025, pow(openEase, 0.78)));
            float asymPull = (sin(along * 1.55 + 0.65) * 0.054 + cos(along * 3.2 - 0.4) * 0.012) * smoothstep(0.0, 0.25, openEase) * (1.0 - smoothstep(0.76, 1.0, openEase));
            float billowU = asymPull * 1.15;
            float billowL = asymPull * 0.85;
            float tipReachTaper = smoothstep(cutTail - 0.04, cutTail + 0.16, along) * (1.0 - smoothstep(cutHead - 0.16, cutHead + 0.04, along));
            float halfOpen = (pow(openEase, 1.38) * 0.28 + pow(openEase, 2.35) * 1.98) * mix(almond * tipReachTaper, 1.0, smoothstep(0.32, 0.78, openEase));
            float isOpened = smoothstep(0.00018, 0.0022, halfOpen);
            float lipDist = signedPerp >= 0.0 ? (signedPerp - halfOpen - billowU) : (-signedPerp - halfOpen + billowL);

            // Crisp micro-facet crystalline tear irregularity along opened boundary (zero pre-puncture pinhole leak)
            float edgeJagged = 0.0;
            if (isOpened > 0.002 && abs(lipDist) < 0.065) {
              float cN = sFbm(vec2(along * 11.0 + uTime * 0.04, signedPerp >= 0.0 ? 2.1 : 7.4)) - 0.5;
              edgeJagged = cN * 0.0046 * isOpened * (1.0 - smoothstep(0.45, 0.96, openEase));
            }
            float softEdgeDist = lipDist + edgeJagged;
            float pxSize = 1.25 / max(min(uRes.x, uRes.y), 1.0);

            // Pre-impact dimensional tension pinch pulling space inward right before puncture snap
            vec2 impactOrigin = mix(vec2(0.5), uSlashTip, 0.35);
            vec2 radVec = (vUv - impactOrigin) * aspScale;
            float radDist = length(radVec);
            vec2 radDir = radDist > 1e-4 ? (radVec / radDist) : vec2(0.0, 1.0);
            float shockR = pow(clamp(uShockProg, 0.0, 1.0), 0.72) * 1.55;
            float shockEnv = sin(clamp(uShockProg, 0.0, 1.0) * 3.14159265) * (1.0 - smoothstep(0.62, 1.0, uShockProg));
            float w1 = exp(-pow((radDist - shockR) / 0.042, 2.0));
            if (w1 * shockEnv > 0.01 && fgMask < 0.99) {
              float waveNoise = sFbm(radVec * 4.2 - uTime * 0.35);
              shockRing = w1 * smoothstep(0.35, 0.88, waveNoise) * shockEnv * (1.0 - fgMask);
            }

            if (fgMask < 0.94 && (openEase > 0.002 || shockRing > 0.003 || uPinch > 0.003)) {
              float pinchPull = uPinch * exp(-radDist * 5.2) * 0.036;
              float peelShift = exp(-max(lipDist, 0.0) * 28.0) * smoothstep(0.0, 0.14, openEase) * (1.0 - smoothstep(0.76, 1.0, openEase));
              float sideSgn = signedPerp >= 0.0 ? 1.0 : -1.0;
              vec2 pinchOff = (radDir / aspScale) * pinchPull;
              vec2 rippleOff = (radDir / aspScale) * (w1 * shockEnv * 0.020);
              vec2 peelOff = (perp / aspScale) * (sideSgn * peelShift * 0.018);
              portalUv = clamp(vUv + pinchOff - peelOff + rippleOff, vec2(0.001), vec2(0.999));
            }

            // Razor surgical edge (1.35px anti-aliased boundary - strictly sealed when halfOpen == 0)
            float feather = pxSize * 1.35;
            portalAlpha = mix(1.0, smoothstep(-feather, feather, softEdgeDist), isOpened);

            // Dimensional Inner Bevel Wall Shadow cast ~18px inside cut onto revealed bright room
            float bevelDepth = mix(0.016, 0.034, smoothstep(0.04, 0.42, openEase)) * (1.0 - smoothstep(0.74, 0.94, openEase));
            if (isOpened > 0.01 && softEdgeDist < feather && softEdgeDist > -bevelDepth && bevelDepth > 0.001) {
              float insideDepth = clamp(-softEdgeDist / bevelDepth, 0.0, 1.0);
              wallShadowAO = pow(1.0 - insideDepth, 2.15) * (1.0 - portalAlpha) * isOpened * (1.0 - smoothstep(0.74, 0.94, openEase));
            }

            float cutFade = 1.0 - smoothstep(0.84, 0.985, openEase);
            float tipDecay = 1.0 - smoothstep(0.28, 0.78, openEase);
            float needleSeg = mix(inSeg, 1.0, smoothstep(0.18, 0.62, openEase));
            float activeCut = clamp(uSlashProg * 1.35 + openEase * 1.5, 0.0, 1.0) * cutFade * needleSeg;

            // Razor liquid-platinum blade line (1.5-2.5px) & wide smooth azure halo with zero 0.045 rectangular box cutoff
            if (softEdgeDist > -0.006 && softEdgeDist < 0.16 && activeCut > 0.002) {
              float rimMask = smoothstep(-pxSize * 1.5, pxSize * 1.2, softEdgeDist);
              float coreWidth = max(pxSize * 2.1, 0.0014) * mix(0.22, 1.0, needleSeg);
              float haloPinch = mix(8.0, 1.0, needleSeg);
              razorCore = exp(-pow(max(softEdgeDist, 0.0) / coreWidth, 2.0)) * activeCut * (0.68 + 0.52 * uImpactSpark) * rimMask;
              strainHalo = exp(-max(softEdgeDist, 0.0) * 95.0 * haloPinch) * pow(activeCut, 1.15) * rimMask;
            }

            // Subtle hairline diagonal spatial fracture splinters feathered cleanly along tear (no hard threshold guillotine)
            float impactNode = exp(-along * along * 7.5);
            float splinterGate = pow(activeCut, 1.45) * impactNode * tipDecay;
            if (splinterGate > 0.002) {
              float sLineA = exp(-abs(signedPerp - along * 0.24 - 0.015 * sin(along * 9.0)) * 220.0);
              float sLineB = exp(-abs(signedPerp + along * 0.20 + 0.012 * cos(along * 8.0)) * 240.0);
              splinterGlow = max(sLineA, sLineB) * splinterGate * smoothstep(-0.002, 0.006, softEdgeDist) * (0.45 + 0.65 * uImpactSpark);
            }

            // Sharp impact puncture flash + needle apex glint
            float crossAxis = exp(-abs(signedPerp) * 145.0 - abs(along - tipAlong) * 18.0);
            float tipPoint = exp(-length((vUv - uSlashTip) * aspScale) * 65.0);
            centerSpark = (crossAxis * 0.92 + tipPoint * 0.42 + exp(-radDist * 28.0) * uPinch * 0.85) * (uImpactSpark + uPinch * 0.85 + uSlashProg * 0.16) * tipDecay;

            // Sparse high-contrast crystalline shard glints tightly clinging to torn edge (not wide fog dots)
            vec2 spGrid = vUv * uRes * 0.085;
            vec2 spCell = floor(spGrid);
            vec2 spUv = fract(spGrid) - 0.5;
            float spSeed = sHash(spCell);
            float spDot = exp(-dot(spUv, spUv) * 32.0) * smoothstep(0.958, 0.998, spSeed);
            float spTwinkle = 0.55 + 0.45 * sin(uTime * 4.2 + spSeed * 42.0);
            mistSparkle = spDot * spTwinkle * clamp(strainHalo * 1.45 + shockRing * 3.2, 0.0, 1.0);
          }

          vec2 sampleUv = mix(portalUv, vUv, fgMask);
          vec2 c = sampleUv - 0.5;
          float d = length(c);
          vec3 col;
          if (uCA > 0.0001) {
            vec2 dirCa = c * uCA * (0.4 + d * 1.8);
            col = vec3(
              texture2D(tDiffuse, clamp(sampleUv + dirCa, vec2(0.001), vec2(0.999))).r,
              texture2D(tDiffuse, sampleUv).g,
              texture2D(tDiffuse, clamp(sampleUv - dirCa, vec2(0.001), vec2(0.999))).b
            );
          } else {
            col = fgMask > 0.99 ? fgCenter.rgb : texture2D(tDiffuse, sampleUv).rgb;
          }
          // Softly lift translucent sapphire wing luminance over opened portal without blowing out deep sapphire saturation
          if (hasPortal > 0.5 && portalAlpha < 0.98 && fgMask > 0.02 && fgMask < 0.98) {
            col = mix(col, col / max(fgMask, 0.44), clamp(1.0 - portalAlpha, 0.0, 1.0) * 0.58);
          }
          if (uWarp > 0.002) {
            vec3 acc = vec3(0.0);
            float tot = 0.0;
            for (int i = 0; i < 12; i++) {
              if (float(i) >= uWarpTaps) break;
              float f = float(i) / uWarpTaps;
              float w = 1.0 - f * 0.6;
              acc += texture2D(tDiffuse, 0.5 + c * (1.0 - f * uWarp * 0.22)).rgb * w;
              tot += w;
            }
            col = mix(col, acc / max(tot, 1e-4), clamp(uWarp * 1.2, 0.0, 1.0));
          }
          if (uBloom > 0.004) {
            vec2 texel = 2.8 / max(uRes, vec2(1.0));
            vec2 mn = vec2(0.001);
            vec2 mx = vec2(0.999);
            vec3 thr = vec3(0.78);
            vec3 gSum =
              max(vec3(0.0), texture2D(tDiffuse, clamp(sampleUv + vec2( 1.00000,  0.00000) * texel, mn, mx)).rgb - thr) +
              max(vec3(0.0), texture2D(tDiffuse, clamp(sampleUv + vec2( 1.83848,  1.83848) * texel, mn, mx)).rgb - thr) +
              max(vec3(0.0), texture2D(tDiffuse, clamp(sampleUv + vec2( 0.00000,  1.00000) * texel, mn, mx)).rgb - thr) +
              max(vec3(0.0), texture2D(tDiffuse, clamp(sampleUv + vec2(-1.83848,  1.83848) * texel, mn, mx)).rgb - thr) +
              max(vec3(0.0), texture2D(tDiffuse, clamp(sampleUv + vec2(-1.00000,  0.00000) * texel, mn, mx)).rgb - thr) +
              max(vec3(0.0), texture2D(tDiffuse, clamp(sampleUv + vec2(-1.83848, -1.83848) * texel, mn, mx)).rgb - thr) +
              max(vec3(0.0), texture2D(tDiffuse, clamp(sampleUv + vec2( 0.00000, -1.00000) * texel, mn, mx)).rgb - thr) +
              max(vec3(0.0), texture2D(tDiffuse, clamp(sampleUv + vec2( 1.83848, -1.83848) * texel, mn, mx)).rgb - thr);
            float bloomMask = hasPortal > 0.5 ? max(fgMask, portalAlpha) : 1.0;
            col += (gSum * 0.125) * uBloom * 0.90 * bloomMask;
          }
          if (razorCore > 0.001 || strainHalo > 0.001 || splinterGlow > 0.001 || wallShadowAO > 0.001 || centerSpark > 0.001 || shockRing > 0.001 || mistSparkle > 0.001) {
            // Keep foreground butterfly 100% solid and sharp over tear
            float fgAtten = 1.0 - fgMask;
            vec3 deepCobalt = vec3(0.04, 0.22, 0.72);
            vec3 azureEdge = vec3(0.28, 0.72, 1.0);
            vec3 razorPlat = vec3(0.92, 0.97, 1.0);
            col += mix(deepCobalt, azureEdge, strainHalo * 0.75) * strainHalo * 0.85 * fgAtten;
            col += azureEdge * splinterGlow * 0.95 * fgAtten;
            col += vec3(0.18, 0.54, 0.95) * shockRing * 0.08 * fgAtten;
            col += razorPlat * razorCore * 1.45 * fgAtten;
            col += vec3(0.94, 0.98, 1.0) * centerSpark * 1.15 * fgAtten;
            col += razorPlat * mistSparkle * 1.45 * fgAtten;
            col = mix(col, vec3(0.008, 0.015, 0.042), wallShadowAO * fgAtten * 0.78);
          }
          col *= toneMappingExposure;
          vec3 x = max(col, vec3(0.0));
          col = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
          col = sRGBTransferOETF(vec4(clamp(col, 0.0, 1.0), 1.0)).rgb;
          col *= 1.0 - smoothstep(0.46, 1.06, d) * 0.22;
          float g = fract(sin(dot(vUv * uRes + fract(uTime * 7.13) * 91.7, vec2(12.9898, 78.233))) * 43758.5453);
          float edgeMistAlpha = strainHalo * 0.16 * (1.0 - smoothstep(0.84, 0.985, uPortalOpen));
          float shadowAlpha = wallShadowAO * 0.56;
          float outAlpha = hasPortal > 0.5 ? max(fgMask, clamp(portalAlpha + razorCore * 0.25 + edgeMistAlpha + shadowAlpha, 0.0, 1.0)) : 1.0;
          col += (g - 0.5) * uGrain * outAlpha;
          col = mix(col, uFlashCol, clamp(uFlash, 0.0, 1.0) * outAlpha);
          gl_FragColor = vec4(col * outAlpha, outAlpha);
        }`,
    })
    const lens = new ShaderPass(lensMat)
    composer.addPass(lens)

    this.composer = composer
    this.lensPass = lens
    this.disposables.push(rt, lensMat)
  }

  private voidLoadRealImages(): void {
    Promise.allSettled([
      loadImage('/assets/stems/generated/rose_red_2_bloom.webp'),
      loadImage('/assets/stems/generated/rose_red_3.webp'),
      loadImage('/assets/stems/generated/peony_white_2_bloom.webp'),
    ]).then(async ([roseBloom, roseStem, peonyBloom]) => {
      if (this.disposed) return
      // Let initial Hero butterfly GPU warmup finish first so CPU texture extraction doesn't compete mid-scroll
      if (this.butterflyWarmPromise) {
        await this.butterflyWarmPromise
        if (this.disposed) return
      }
      if (roseBloom.status === 'fulfilled') {
        const { patchNoise } = extractPhotoData(
          roseBloom.value,
          (r, g, b, a) => a > 240 && r > 36 && r > g * 2.15 && r > b * 1.85,
        )
        await this.yieldFrame()
        if (this.disposed) return
        await paintPetalCanvasAsync(this.roseCanvas, this.yieldFrame, () => this.disposed, [[14, 0, 4], [118, 0, 22], [220, 6, 46]], null, patchNoise, undefined, 4)
        if (this.disposed) return
        this.roseTex.needsUpdate = true
      }
      if (peonyBloom.status === 'fulfilled') {
        await this.yieldFrame()
        if (this.disposed) return
        const { patchNoise } = extractPhotoData(
          peonyBloom.value,
          (r, g, b, a) => a > 240 && r + g + b > 420 && Math.max(r, g, b) > 155,
        )
        await this.yieldFrame()
        if (this.disposed) return
        await paintPetalCanvasAsync(
          this.peonyCanvas,
          this.yieldFrame,
          () => this.disposed,
          [[128, 156, 138], [218, 220, 208], [244, 240, 228]],
          null,
          patchNoise,
          [92, 128, 108],
          4,
        )
        if (this.disposed) return
        this.peonyTex.needsUpdate = true
      }
      if (roseStem.status === 'fulfilled') {
        await this.yieldFrame()
        if (this.disposed) return
        const { ramp } = extractPhotoData(
          roseStem.value,
          (r, g, b, a) => a > 235 && g > 28 && g > r * 1.18 && g > b * 1.08,
        )
        if (ramp) {
          await this.yieldFrame()
          if (this.disposed) return
          paintLeafAlbedo(this.leafCanvas, ramp)
          this.leafTex.needsUpdate = true
        }
      }
      this.realImagesDone = true
    })
  }

  private mixLook(out: Record<string, THREE.Color | number>, a: Record<string, THREE.Color | number>, b: Record<string, THREE.Color | number>, t: number): void {
    for (const k in a) {
      const va = a[k]
      const vb = b[k]
      if (va instanceof THREE.Color && vb instanceof THREE.Color) {
        (out[k] as THREE.Color).copy(va).lerp(vb, t)
      } else if (typeof va === 'number' && typeof vb === 'number') {
        out[k] = va + (vb - va) * t
      }
    }
  }

  private sampleCam(p: number): Float64Array {
    let i = 0
    while (i < CAM_TRACK.length - 2 && p > CAM_TRACK[i + 1][0]) i++
    const a = CAM_TRACK[Math.max(0, i - 1)]
    const b = CAM_TRACK[i]
    const c = CAM_TRACK[i + 1]
    const d = CAM_TRACK[Math.min(CAM_TRACK.length - 1, i + 2)]
    const t = clamp((p - b[0]) / (c[0] - b[0] || 1))
    const out = this._camOut
    for (let j = 1; j < 7; j++) out[j] = cr(a[j], b[j], c[j], d[j], t)
    return out
  }

  private wakeLoop(): void {
    this.settledFrames = 0
    if (this.visible && !this.docHidden && !this.raf && !this.disposed && this.renderer) {
      this.lastRealMs = 0
      this.loop()
    }
  }

  private onPointerMove = (e: PointerEvent) => {
    this.mxT = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1
    this.myT = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1
    this.wakeLoop()
  }

  private onVisibilityChange = () => {
    this.docHidden = document.hidden
    if (!this.docHidden) this.wakeLoop()
  }

  private bindEvents(): void {
    window.addEventListener('pointermove', this.onPointerMove, { passive: true })
    document.addEventListener('visibilitychange', this.onVisibilityChange)
  }

  public setProgress(p: number): void {
    this.pT = clamp(p)
    this.wakeLoop()
  }

  public setPortalProgress(portalP: number): void {
    this.portalPT = clamp(portalP)
    this.wakeLoop()
  }

  public setVisible(visible: boolean): void {
    if (this.visible === visible) return
    this.visible = visible
    if (visible) this.wakeLoop()
  }

  public triggerPulse(): void {
    this.pulse = 1
    this.wakeLoop()
  }

  public resize(width: number, height: number): void {
    this.width = Math.max(1, Math.round(width))
    this.height = Math.max(1, Math.round(height))
    this.camera.aspect = this.width / this.height
    this.renderer?.setSize(this.width, this.height, false)
    this.composer?.setSize(this.width, this.height)
    if (this.lensPass) {
      this.lensPass.uniforms.uRes.value.set(this.width * this.dpr, this.height * this.dpr)
    }
    this.wakeLoop()
  }

  private step(dt: number, realDt: number): void {
    if (!this.renderer || !this.petalUniforms || !this.lights) return

    this.time += dt
    const prevP = this.p
    const followRate = this.reducedMotion ? 1 : 1 - Math.exp(-realDt * 8.5)
    this.p += (this.pT - this.p) * followRate
    const followPortal = this.reducedMotion ? 1 : 1 - Math.exp(-realDt * 10.0)
    this.portalP += (this.portalPT - this.portalP) * followPortal
    if (this.reducedMotion) {
      this.vel = 0
      this.mx = this.mxT
      this.my = this.myT
    } else {
      const rawVel = (this.p - prevP) / Math.max(realDt, 1e-3)
      this.vel += (rawVel - this.vel) * (1 - Math.exp(-realDt * 6))
      this.mx += (this.mxT - this.mx) * (1 - Math.exp(-realDt * 4))
      this.my += (this.myT - this.my) * (1 - Math.exp(-realDt * 4))
    }
    const speed = clamp(Math.abs(this.vel) * 2.2)
    this.pulse = Math.max(0, this.pulse - realDt * 0.9)

    const p = this.p
    const T = computeTimelineInto(p, this._timeline)
    const canvasFlags = this.canvas as HTMLCanvasElement & {
      __enInspect?: { az?: number; polar?: number | null; rScale?: number } | null
      __enDiagClay?: boolean
      __enDiagNoFx?: boolean
      __enDiagButterfly?: { portalP?: number; closeup?: boolean; clay?: boolean; withPortal?: boolean; az?: number; polar?: number; rScale?: number } | null
      __enStats?: Record<string, unknown>
    }
    const diagButterfly = canvasFlags.__enDiagButterfly ?? null
    const effectivePortalP = diagButterfly ? clamp(diagButterfly.portalP ?? 0.16) : this.portalP
    const portalActive = diagButterfly !== null || effectivePortalP > 0.0015
    const handOff = diagButterfly ? 1 : smoothQuintic(clamp(effectivePortalP / 0.085))
    const diagClay = !!(canvasFlags.__enDiagClay || diagButterfly?.clay)
    const diagNoFx = !!canvasFlags.__enDiagNoFx
    if (p >= 0.70 || portalActive) {
      void this.ensureButterflyWarmed()
    }

    this.mixLook(this.L, this.LOOKS.bud, this.LOOKS.a1, T.bloom)
    this.mixLook(this.L, this.L, this.LOOKS.a2, T.m1)
    this.mixLook(this.L, this.L, this.LOOKS.a3, T.m2)

    this.spin += dt * (0.4 + T.vort * 2.4 + T.warp * 1.6 + speed * 1.2)
    this.tunnel += dt * (4 + T.warp * 34)

    this.frameCtx.time = this.time
    this.frameCtx.open = T.open
    this.frameCtx.crystalOpen = T.crystalOpen
    this.frameCtx.crystalMemory = T.crystalMemory
    this.frameCtx.act3U = clamp((p - 0.662) / (1.0 - 0.662))
    this.frameCtx.dance = T.dance
    this.frameCtx.spin = this.spin

    // Petal uniforms (skip heavy 48-petal & 64-stamen CPU/GPU updates once flower fades out)
    const L = this.L
    const flowerVisible = !diagButterfly && effectivePortalP < 0.055
    const u = this.petalUniforms
    if (flowerVisible) {
      u.uTime.value = this.reducedMotion ? 0 : this.time
    u.uLen.value = L.len as number
    u.uWid.value = L.wid as number
    u.uRound.value = L.round as number
    u.uCup.value = L.cup as number
    u.uCurl.value = 0
    u.uRoll.value = L.roll as number
    u.uRipple.value = L.ripple as number
    u.uFlutter.value = (this.reducedMotion ? 0.012 : 0.04) + speed * 0.32 + this.pulse * 0.52 + T.vort * 0.22
    const uLotusGeom = clamp(T.m1 * (1 - T.m2))
    u.uLotusGeom.value = uLotusGeom
    u.uDiagClay.value = diagClay ? 1 : 0
    u.uShellClear.value = lerp(lerp(1.0, 0.86, uLotusGeom), 0.92, T.m2) * (1 - T.vort * 0.8)
    u.uColBase.value.copy(L.base as THREE.Color)
    u.uColMid.value.copy(L.mid as THREE.Color)
    u.uColTip.value.copy(L.tip as THREE.Color)
    u.uGlowCol.value.copy(L.glowCol as THREE.Color)
    u.uGlowAmt.value = (L.glowAmt as number) + this.pulse * 0.26
    u.uRim.value = L.rim as number
    u.uPeonyMix.value = L.peonyMix as number
    u.uOrbMix.value = L.orbMix as number
    u.uKeyCol.value.copy(L.key as THREE.Color)
    u.uRimCol.value.copy(L.rimC as THREE.Color)
    u.uKeyInt.value = L.keyI as number
    u.uRimInt.value = L.rimI as number
    u.uTransCol.value.copy(L.transCol as THREE.Color)
    u.uTransAmt.value = L.transAmt as number
    const botOpenAmt = clamp(T.bloom * (1 - T.m1 * 0.25) + T.open * T.m1)
    u.uOpenAmt.value = lerp(botOpenAmt, T.crystalOpen, T.m2)
    const botWrapMix = lerp(lerp(1.0, 0.62, T.bloom), lerp(0.6, 0.42, T.open), T.m1)
    const crysWrapMix = lerp(0.78, 0.48, T.crystalOpen)
    u.uWrapMix.value = clamp(lerp(botWrapMix, crysWrapMix, T.m2) * (1 - T.vort) * (1 - T.burst))
    u.uColorAwake.value = smooth(0.015, 0.185, p)
    u.uSparkle.value = (L.sparkle as number) * (1 + this.pulse * 0.75)
    u.uSparkleCol.value.copy(L.sparkleCol as THREE.Color)
    u.uFadeSky.value.copy(L.skyBot as THREE.Color)
    if (diagClay) {
      this.petalMat.roughness = 0.76
      this.petalMat.metalness = 0.0
      this.petalMat.envMapIntensity = 0.12
      this.petalMat.normalScale.setScalar(0.32)
    } else {
      this.petalMat.roughness = L.rough as number
      this.petalMat.metalness = lerp(0.06, 0.12, T.m2)
      this.petalMat.envMapIntensity = lerp(0.45, 0.88, T.m2)
      this.petalMat.normalScale.setScalar(lerp(0.32, 0.13, T.m2))
    }

    // Sepals & Leaves follow lifecycle cleanly across movements (Obsidian blue-black + silver rim in Act 3)
    const stemColor = L.stemCol as THREE.Color
    this.uObsidianMix.value = diagClay ? 0 : T.m2
    this.leafMat.color.copy(this._tmpCol.copy(stemColor).lerp(WHITE_COL, lerp(0.55, 0.08, T.m2)))
    this.leafMat.roughness = lerp(0.34, 0.20, T.m2)
    this.leafMat.metalness = lerp(0.04, 0.24, T.m2)
    this.leafMat.normalScale.setScalar(lerp(0.52, 0.24, T.m2))
    const green = (1 - T.m2 * 0.6) * (1 - T.burst) * (1 - T.vort * 0.85)
    for (let j = 0; j < this.sepals.length; j++) {
      const sp = this.sepals[j]
      sp.mesh.rotation.x = lerp(sp.baseTilt, sp.openTilt, smooth(0.02, 0.72, T.bloom))
      sp.mesh.scale.setScalar(Math.max(1e-4, green * (1 - T.m1 * 0.8)))
    }
    this.leafGroup.scale.setScalar(Math.max(1e-4, (1 - T.m2 * 0.24) * (1 - T.vort * 0.6)))

    this.stemMat.color.copy(stemColor)
    this.stemMat.roughness = lerp(0.38, 0.22, T.m2)
    this.stemMat.metalness = lerp(0.04, 0.22, T.m2)
    this.stemMat.emissive.copy(L.stemEm as THREE.Color)
    this.stemMat.emissiveIntensity = (L.stemEmI as number) * (1 + Math.sin(this.time * 2) * 0.2)
    this.stem.scale.set(lerp(1, 0.82, T.m2), 1, lerp(1, 0.82, T.m2))

    // 48-Petal Pose Blending across all 6 choreography acts (short-circuit overridden acts & retired Act 3 outer instances)
    const dynArr = this.dynAttr.array as Float32Array
    const fadeArr = this.fadeAttr.array as Float32Array
    const wob = 1 + Math.sin(this.time * 22) * 0.032 * this.pulse
    const skipVortBurst = T.vort <= 0.0001 && T.burst <= 0.0001
    const activePetals = T.m2 >= 0.9999 && skipVortBurst ? 32 : PETAL_COUNT
    this.petals.count = activePetals

    for (let i = 0; i < activePetals; i++) {
      const t = i / (PETAL_COUNT - 1)
      const sd = this.petalSeeds[i]
      if (T.m2 >= 0.9999) {
        poseA3(i, PETAL_COUNT, this.PR, this.frameCtx, sd)
      } else if (T.m1 >= 0.9999) {
        poseA2(i, PETAL_COUNT, this.PR, this.frameCtx, sd, BAKED_PETAL_SHELLS)
        if (T.m2 > 0) {
          poseA3(i, PETAL_COUNT, this.PB, this.frameCtx, sd)
          blendPose(this.PR, this.PR, this.PB, T.m2)
        }
      } else {
        poseBud(i, PETAL_COUNT, this.PA)
        poseA1(i, PETAL_COUNT, this.PB, this.frameCtx, sd)
        blendPose(this.PR, this.PA, this.PB, smoothQuintic(clamp(T.bloom * 1.45 - (1 - t) * 0.45)))
        if (T.m1 > 0) {
          poseA2(i, PETAL_COUNT, this.PB, this.frameCtx, sd, BAKED_PETAL_SHELLS)
          blendPose(this.PR, this.PR, this.PB, T.m1)
        }
        if (T.m2 > 0) {
          poseA3(i, PETAL_COUNT, this.PB, this.frameCtx, sd)
          blendPose(this.PR, this.PR, this.PB, T.m2)
        }
      }
      if (T.vort > 0) {
        poseVortex(i, PETAL_COUNT, this.PB, this.frameCtx, sd)
        blendPose(this.PR, this.PR, this.PB, smooth(0, 1, clamp(T.vort * 1.4 - sd.a * 0.4)))
      }
      if (T.burst > 0) {
        poseBurst(i, PETAL_COUNT, this.PB, this.frameCtx, sd)
        blendPose(this.PR, this.PR, this.PB, smooth(0, 1, clamp(T.burst * 1.3 - sd.a * 0.3)))
      }

      this._m.compose(this.PR.p, this.PR.q, this._sc.setScalar(this.PR.s * wob))
      this.petals.setMatrixAt(i, this._m)
      dynArr[i * 4] = this.PR.curl
      dynArr[i * 4 + 1] = this.PR.cup
      dynArr[i * 4 + 3] = this.PR.glow
      fadeArr[i] = this.PR.fade
    }
    this.petals.instanceMatrix.needsUpdate = true
    this.dynAttr.needsUpdate = true
    this.fadeAttr.needsUpdate = true

    // Stamens & Faceted Crystal Heart
    const stamVis = T.m1 * (1 - T.vort) * (1 - T.burst)
    this.pod.scale.setScalar(Math.max(1e-4, stamVis * (1 - T.m2)))
    this.coreGlow.scale.setScalar(
      Math.max(1e-4, T.m2 * 0.96 * (1 - T.burst * 0.5) * (1 + Math.sin(this.time * 2.2) * 0.03 + this.pulse * 0.18)),
    )
    this.coreGlow.rotation.y = this.reducedMotion ? 0 : this.time * 0.28
    this.coreGlow.rotation.z = 0
    if (stamVis > 0.001) {
      const stamWidthScale = stamVis * lerp(1.0, 0.72, T.m2)
      for (let k = 0; k < 64; k++) {
        const s = this.stamenSeeds[k]
        const az = k * GOLDEN
        const outerLotus = k >= 28
        const outerSaph = k >= 26
        const tiltLotus = outerLotus
          ? lerp(0.08, 0.19, T.open) + s[0] * 0.07
          : lerp(0.04, 0.12, T.open) + s[0] * 0.07
        const tiltSaph = outerSaph ? 0.18 + s[0] * 0.24 : 0.07 + s[0] * 0.13
        const tilt =
          lerp(tiltLotus, tiltSaph, T.m2) +
          Math.sin(this.time * 1.4 + k) * 0.012 * (1 + T.m2 * 0.8)
        const lenLotus = outerLotus ? 0.122 + s[1] * 0.040 : 0.108 + s[1] * 0.034
        const lenSaph = outerSaph ? 0.24 + s[1] * 0.14 : 0.15 + s[1] * 0.09
        const len = lerp(lenLotus, lenSaph, T.m2) * stamVis
        const brLotus = outerLotus ? 0.100 : 0.089
        const brSaph = outerSaph ? 0.054 + s[0] * 0.012 : 0.038 + s[0] * 0.010
        const br = lerp(brLotus, brSaph, T.m2)
        const byLotus = outerLotus ? 0.056 : 0.068
        const by = lerp(byLotus, outerSaph ? 0.048 : 0.055, T.m2)
        this._q.setFromEuler(this._e.set(tilt, Math.PI * 0.5 - az, 0, 'YXZ'))
        this._v.set(Math.sin(tilt) * Math.cos(az), Math.cos(tilt), Math.sin(tilt) * Math.sin(az))
        this.PR.p.set(Math.cos(az) * br, by, Math.sin(az) * br)
        this._m.compose(this.PR.p, this._q, this._sc.set(stamWidthScale, Math.max(len, 1e-4), stamWidthScale))
        this.filaments.setMatrixAt(k, this._m)
        this.PR.p.addScaledVector(this._v, len)
        const antSaph = outerSaph ? 0.64 + s[1] * 0.24 : 0.56 + s[1] * 0.18
        this._m.compose(this.PR.p, this._q, this._sc.setScalar(stamVis * lerp(0.95, antSaph, T.m2)))
        this.anthers.setMatrixAt(k, this._m)
      }
      this.filaments.instanceMatrix.needsUpdate = true
      this.anthers.instanceMatrix.needsUpdate = true
    }
    this.filaments.visible = this.anthers.visible = stamVis > 0.001
    if (diagClay) {
      this.leafMat.color.copy(CLAY_COL)
      this.stemMat.color.copy(CLAY_COL)
      this.stemMat.emissiveIntensity = 0
      this.podMat.color.copy(CLAY_POD_COL)
      this.podMat.sheen = 0
      this.podMat.emissiveIntensity = 0
      this.seedMat.color.copy(CLAY_COL)
      this.seedMat.emissiveIntensity = 0
      this.filMat.color.copy(CLAY_POD_COL)
      this.filMat.emissiveIntensity = 0
      this.antMat.color.copy(CLAY_COL)
      this.antMat.emissiveIntensity = 0
      const cgMat = this.coreGlow.material as THREE.MeshPhysicalMaterial
      cgMat.color.copy(CLAY_COL)
      cgMat.emissiveIntensity = 0
    } else {
      const cgMat = this.coreGlow.material as THREE.MeshPhysicalMaterial
      cgMat.color.setHex(0x1b5fd1)
      cgMat.emissive.setHex(0x0d3c94)
      cgMat.emissiveIntensity = 0.22 + this.pulse * 0.24
      this.podMat.color.copy(WHITE_COL)
      this.podMat.sheen = 0.42
      this.podMat.emissiveIntensity = 0.16
      this.seedMat.color.copy(CHAMPAGNE_SEED_COL)
      this.seedMat.emissiveIntensity = 0.14
      this.filMat.color.copy(L.fil as THREE.Color)
      this.filMat.emissive.copy(L.fil as THREE.Color)
      this.filMat.emissiveIntensity = L.filEmI as number
      this.antMat.color.copy(CHAMPAGNE_ANT_COL).lerp(L.tip as THREE.Color, T.m2 * 0.9)
      this.antMat.emissive.copy(CHAMPAGNE_ANT_EM).lerp(L.fil as THREE.Color, T.m2 * 0.85)
      this.antMat.emissiveIntensity = lerp(0.28, 0.42, T.m2)
    }

      // Whole flower gentle spin + tilt
      const act2Calm = 1 - 0.38 * T.m1 * (1 - T.m2)
      this.flowerSpin += dt * ((this.reducedMotion ? 0.02 : 0.09 * act2Calm) + T.dance * 0.35 + speed * (0.4 * act2Calm) + this.pulse * 0.6)
      this.flower.rotation.set(this.my * 0.08, this.flowerSpin, -this.mx * 0.06)
      this.flower.position.y = this.reducedMotion ? 0 : Math.sin(this.time * 0.8) * 0.03
    }

    // World: Sky, Fog, Stars, Lights, Halo, Rippling Water, Morphing Pollen (smoothly hand off 0 -> 0.085 to single-focus Butterfly)
    const flowerHideScale = Math.max(1e-4, 1 - handOff)
    this.flower.scale.setScalar(flowerHideScale)
    this.flower.visible = flowerVisible
    this.stars.points.visible = !diagClay && !diagNoFx
    this.pollen.points.visible = !diagClay && !diagNoFx && !diagButterfly && effectivePortalP < 0.085
    this.halo.sprite.visible = !diagClay && !diagNoFx && !diagButterfly && effectivePortalP < 0.085
    this.water.visible = !diagClay && !diagButterfly && effectivePortalP < 0.085

    if (diagClay) {
      this.sky.uniforms.uTop.value.set('#26292e')
      this.sky.uniforms.uBot.value.set('#141619')
      this.sky.uniforms.uGlow.value.set('#30343b')
      this.sky.uniforms.uNeb.value = 0.12
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.set('#141619')
        this.scene.fog.density = 0.004
      }
      this.lights.hemi.color.set('#d8dde6')
      this.lights.hemi.intensity = 0.22
      this.lights.key.color.set('#ffffff')
      this.lights.key.intensity = 2.1
      this.lights.key.position.set(-4.0 + this.mx * 2.0, 5.0 - this.my * 1.5, 4.0)
      this.lights.rim.color.set('#eef2f8')
      this.lights.rim.intensity = 0.7
      this.lights.fill.color.set('#dce4f0')
      this.lights.fill.intensity = 0.45
      this.lights.core.intensity = 0
    } else {
      this.sky.uniforms.uTop.value.copy(L.skyTop as THREE.Color)
      this.sky.uniforms.uBot.value.copy(L.skyBot as THREE.Color)
      this.sky.uniforms.uGlow.value.copy(L.skyGlow as THREE.Color)
      this.sky.uniforms.uNeb.value = (L.neb as number) + T.vort * 0.35 + T.warp * 0.5
      this.sky.uniforms.uTime.value = this.time

      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.copy(L.skyBot as THREE.Color)
        this.scene.fog.density = (L.fogD as number) * (1 - T.warp * 0.7)
      }

      this.stars.uniforms.uTime.value = this.time
      this.stars.uniforms.uOp.value = (L.stars as number) + T.warp * 0.9

      this.lights.hemi.color.setHex(0xe6c8ce).lerp(this._tmpCol2.setHex(0xc8dcd4), T.m1)
      this.lights.hemi.color.lerp(this._tmpCol2.setHex(0x9cc8f0), T.m2)
      this.lights.hemi.intensity = L.hemiI as number
      this.lights.key.color.copy(L.key as THREE.Color)
      this.lights.key.intensity = L.keyI as number
      this.lights.key.position.set(-4.0 + this.mx * 2.0, 5.0 - this.my * 1.5, 4.0)
      this.lights.rim.color.copy(L.rimC as THREE.Color)
      this.lights.rim.intensity = L.rimI as number
      this.lights.rim.position.set(3.2, 2.0, -4.2)
      this.lights.fill.intensity = L.fillI as number
      this.lights.fill.color.setHex(0xadbaef).lerp(this._tmpCol2.setHex(0xb9c9b4), T.m1)
      this.lights.fill.color.lerp(this._tmpCol2.setHex(0x6eb4ff), T.m2)
      this.lights.core.color.copy(L.coreC as THREE.Color)
      this.lights.core.intensity = (L.coreI as number) * T.bloom * (1 + this.pulse)
    }

    const haloMat = this.halo.sprite.material as THREE.SpriteMaterial
    haloMat.color.copy(L.halo as THREE.Color)
    haloMat.opacity = (L.haloOp as number) * (1 - T.burst * 0.6) * (1 + this.pulse * 0.5)
    this.halo.sprite.scale.setScalar(7 + T.m2 * 1.5 + Math.sin(this.time * 1.2) * 0.3)

    const wMat = this.water.material as THREE.ShaderMaterial
    wMat.uniforms.uTime.value = this.time
    wMat.uniforms.uCol.value.copy(L.tip as THREE.Color).lerp(L.halo as THREE.Color, 0.22)
    wMat.uniforms.uKeyCol.value.copy(L.key as THREE.Color)
    wMat.uniforms.uRimCol.value.copy(L.rimC as THREE.Color)
    wMat.uniforms.uKeyDir.value.copy(this.lights.key.position).normalize()
    wMat.uniforms.uRimDir.value.copy(this.lights.rim.position).normalize()
    wMat.uniforms.uFlowerOpen.value = clamp(0.25 + T.open * 0.75)
    wMat.uniforms.uFlowerSpin.value = this.flowerSpin
    wMat.uniforms.uRipAmp.value = this.reducedMotion ? 0.15 : lerp(0.20, 1.0, T.open)
    wMat.uniforms.uOp.value = (L.water as number) * (1 - T.warp) * (1 - T.vort)

    this.pollen.uniforms.uTime.value = this.time
    this.pollen.uniforms.uSpin.value = this.spin
    this.pollen.uniforms.uVortex.value = T.vort
    this.pollen.uniforms.uBurst.value = T.burst * 0.8 + this.pulse * 0.5
    this.pollen.uniforms.uWarp.value = T.warp
    this.pollen.uniforms.uTunnel.value = this.tunnel
    this.pollen.uniforms.uColA.value.copy(L.polA as THREE.Color)
    this.pollen.uniforms.uColB.value.copy(L.polB as THREE.Color)
    this.pollen.uniforms.uOp.value = L.polOp as number
    this.pollen.uniforms.uSize.value = L.polSize as number

    // Camera 7-channel Spline Choreography + ViewOffset (+ passive visual inspection override when debugging)
    const inspect = canvasFlags.__enInspect
    const c = this.sampleCam(p)
    const W = Math.max(1, this.width)
    const H = Math.max(1, this.height)
    const aspect = W / H
    const act2AspectBoost =
      W >= 760 ? T.m1 * (1 - T.m2) * (1 - T.warp) * clamp((1.55 - aspect) / 0.3) : 0
    const act3Mask = T.m2 * (1 - T.warp) * (1 - T.burst)
    const act3AspectBoost = W >= 760 ? act3Mask * clamp((1.55 - aspect) / 0.3) : 0
    const mobileSaphPull = W < 760 ? lerp(1, 1.08, act3Mask) : 1
    const R =
      Math.max(0.28, c[1]) *
      lerp(1, 1.48, clamp((1 - aspect) / 0.55)) *
      (1 + 0.16 * act2AspectBoost + 0.15 * act3AspectBoost) *
      mobileSaphPull *
      (inspect?.rScale ?? 1)
    const PH = clamp((inspect?.polar ?? c[3]) + this.my * 0.08, 0.06, 1.62)
    const TH = c[2] + this.mx * 0.16 + (inspect?.az ?? 0)
    // Preserve original desktop lookAt height; on mobile (<760px), gently lift bloom above bottom card while centered
    const tgtY = W >= 760 ? c[4] : c[4] - (0.30 * (1 - T.m2) + 0.46 * T.m2) * (1 - T.warp)
    this._target.set(0, tgtY, 0)
    this.camera.position.set(
      R * Math.sin(PH) * Math.sin(TH),
      tgtY + R * Math.cos(PH),
      R * Math.sin(PH) * Math.cos(TH),
    )
    this.camera.lookAt(this._target)
    this.camera.rotateZ(this.reducedMotion ? 0 : clamp(this.vel, -0.3, 0.3) * 0.25)
    const nextFov = c[5] + speed * 5 + this.pulse * 3
    // Desktop preserves classic sideways composition; mobile keeps flowers centered (viewOffset 0)
    const nextViewOffX = W >= 760 ? -c[6] * W * 0.16 * (1 + 0.14 * act2AspectBoost + 0.14 * act3AspectBoost) : 0
    const nextViewOffY = 0
    if (
      Math.abs(nextFov - this._lastFov) > 1e-4 ||
      Math.abs(nextViewOffX - this._lastViewOffX) > 1e-3 ||
      Math.abs(nextViewOffY - this._lastViewOffY) > 1e-3 ||
      W !== this._lastProjW ||
      H !== this._lastProjH
    ) {
      this._lastFov = nextFov
      this._lastViewOffX = nextViewOffX
      this._lastViewOffY = nextViewOffY
      this._lastProjW = W
      this._lastProjH = H
      this.camera.fov = nextFov
      this.camera.setViewOffset(W, H, nextViewOffX, nextViewOffY, W, H)
      this.camera.updateProjectionMatrix()
    }
    let bfSlashProg = 0
    let bfPortalOpen = 0
    let bfShockProg = 0
    let bfPinch = 0
    let bfImpactImpulse = 0

    if (portalActive) {
      const bf = this.ensureButterfly()
      if (!this.gpuWarmed) {
        this.runGpuPreDrawWarmup(bf)
      }
      bf.root.visible = true
      const bfOut = bf.update(effectivePortalP, this.time, aspect, this.reducedMotion, diagClay)
      bf.butterflyGroup.scale.multiplyScalar(handOff)
      bf.perchGroup.scale.setScalar(1)

      if (!diagClay) {
        const A3 = this.LOOKS.a3
        this.sky.uniforms.uTop.value.lerp(A3.skyTop as THREE.Color, handOff)
        this.sky.uniforms.uBot.value.lerp(A3.skyBot as THREE.Color, handOff)
        this.sky.uniforms.uGlow.value.lerp(A3.skyGlow as THREE.Color, handOff)
        this.sky.uniforms.uNeb.value = lerp(this.sky.uniforms.uNeb.value, (A3.neb as number) * 0.72, handOff)
        this.stars.uniforms.uOp.value *= lerp(1.0, 0.22, handOff)
        this.lights.hemi.color.lerp(this._tmpCol2.setHex(0x6d99d8), handOff)
        this.lights.hemi.intensity = lerp(this.lights.hemi.intensity, 0.18, handOff)
        this.lights.key.color.lerp(this._tmpCol2.setHex(0xeaf4ff), handOff)
        this.lights.key.intensity = lerp(this.lights.key.intensity, 2.55, handOff)
        this.lights.key.position.set(-4.8, 5.8, 1.8)
        this.lights.rim.color.lerp(this._tmpCol2.setHex(0x82c8ff), handOff)
        this.lights.rim.intensity = lerp(this.lights.rim.intensity, 2.95, handOff)
        this.lights.rim.position.set(3.8, 3.4, -4.4)
        this.lights.fill.color.lerp(this._tmpCol2.setHex(0x4076d0), handOff)
        this.lights.fill.intensity = lerp(this.lights.fill.intensity, 0.28, handOff)
        this.lights.core.intensity *= 1 - handOff
      }

      if (diagButterfly?.closeup) {
        const az = diagButterfly.az ?? -0.82
        const pol = diagButterfly.polar ?? 1.18
        const rad = 0.92 * (diagButterfly.rScale ?? 1)
        const tgt = bf.butterflyGroup.position
        this.camera.position.set(
          tgt.x + rad * Math.sin(pol) * Math.sin(az),
          tgt.y + rad * Math.cos(pol),
          tgt.z + rad * Math.sin(pol) * Math.cos(az),
        )
        this.camera.lookAt(tgt)
        this.camera.fov = 34
        this.camera.clearViewOffset()
        this._lastFov = -1
        this.camera.updateProjectionMatrix()
      } else {
        bfImpactImpulse = bfOut.impactImpulse
        const impX = -0.032 * bfImpactImpulse
        const impY = 0.022 * bfImpactImpulse
        this._bfPos.copy(bfOut.cameraPosWorld)
        this._bfPos.x += impX
        this._bfPos.y += impY
        this._bfTarget.copy(bfOut.cameraTargetWorld)

        if (handOff >= 0.999) {
          this.camera.position.copy(this._bfPos)
          this.camera.lookAt(this._bfTarget)
          this.camera.fov = bfOut.cameraFov
          this.camera.clearViewOffset()
          this._lastFov = -1
          this.camera.updateProjectionMatrix()
        } else {
          this.camera.position.lerp(this._bfPos, handOff)
          this._target.lerp(this._bfTarget, handOff)
          this.camera.lookAt(this._target)
          this.camera.fov = lerp(nextFov, bfOut.cameraFov, handOff)
          this.camera.setViewOffset(W, H, nextViewOffX * (1 - handOff), nextViewOffY * (1 - handOff), W, H)
          this._lastFov = -1
          this.camera.updateProjectionMatrix()
        }
      }

      this.camera.updateMatrixWorld()
      const allowPortalEffect = !diagClay && (!diagButterfly || !!diagButterfly.withPortal)
      if (allowPortalEffect) {
        this._slashNdcA.copy(bfOut.slashTailWorld).project(this.camera)
        this._slashNdcB.copy(bfOut.slashHeadWorld).project(this.camera)
        this._slashNdcTip.copy(bfOut.pierceTipWorld).project(this.camera)
        bfSlashProg = bfOut.slashProgress
        // Taut razor membrane pinch right before puncture (0.38..0.428), then held diagonal tension before wide canyon reveal
        const pNormPinch = smooth(0.382, 0.415, effectivePortalP) * (1 - smooth(0.420, 0.440, effectivePortalP))
        bfPinch = this.reducedMotion ? 0 : pNormPinch
        const rawOpen = clamp((effectivePortalP - 0.422) / 0.535)
        bfPortalOpen = Math.pow(rawOpen, 1.92)
        bfShockProg = this.reducedMotion ? 0 : smooth(0.415, 0.88, effectivePortalP)
      }
    } else if (this.butterfly) {
      this.butterfly.root.visible = false
    }
    if (!portalActive) {
      this.camera.updateMatrixWorld()
    }
    wMat.uniforms.uCamPos.value.copy(this.camera.position)
    this._v.copy(this.lights.key.position).normalize().transformDirection(this.camera.matrixWorldInverse)
    u.uKeyDirView.value.copy(this._v)
    this._v2.copy(this.lights.rim.position).normalize().transformDirection(this.camera.matrixWorldInverse)
    u.uRimDirView.value.copy(this._v2)
    u.uKeyDir.value.copy(this.lights.key.position).normalize()
    this.sky.mesh.position.copy(this.camera.position)

    // Single-pass cheap HDR glow + lens + Center-Piercing SDF Portal composite
    const bloomStrength =
      diagClay || diagNoFx || this.perfDowngraded || this.lowTier
        ? 0
        : (L.bloom as number) + T.warp * 0.35 + T.vort * 0.10 + this.pulse * 0.18 + bfImpactImpulse * 0.14
    if (this.lensPass) {
      const lu = this.lensPass.uniforms
      lu.uTime.value = this.time
      lu.uBloom.value = bloomStrength
      // Disable chromatic aberration when static (clean botanical edges); allow subtle lens refraction only during fast dive/warp/impact
      const caActive = speed > 0.025 || T.warp > 0.02 || this.pulse > 0.05 || bfImpactImpulse > 0.02
      lu.uCA.value =
        this.reducedMotion || !caActive
          ? 0
          : Math.min(0.0045, speed * 0.0032) + T.warp * 0.010 + this.pulse * 0.0035 + bfImpactImpulse * 0.0028
      lu.uWarp.value = T.warp * (this.reducedMotion ? 0.3 : 1)
      lu.uFlash.value = T.flash * (this.reducedMotion ? 0.45 : 0.9)
      lu.uGrain.value = this.grain
      lu.uPortalOpen.value = bfPortalOpen
      lu.uSlashProg.value = bfSlashProg
      lu.uShockProg.value = bfShockProg
      lu.uPinch.value = bfPinch
      lu.uImpactSpark.value = bfImpactImpulse
      lu.uSlashA.value.set(this._slashNdcA.x * 0.5 + 0.5, this._slashNdcA.y * 0.5 + 0.5)
      lu.uSlashB.value.set(this._slashNdcB.x * 0.5 + 0.5, this._slashNdcB.y * 0.5 + 0.5)
      lu.uSlashTip.value.set(this._slashNdcTip.x * 0.5 + 0.5, this._slashNdcTip.y * 0.5 + 0.5)
    } else if (this.onPortalFallbackClip) {
      this.onPortalFallbackClip(bfPortalOpen, portalActive)
    }

    const accentInt = (L.accent as THREE.Color).getHex()
    if (accentInt !== this._lastAccentInt) {
      this._lastAccentInt = accentInt
      const hex = '#' + (L.accent as THREE.Color).getHexString()
      this.lastAccent = hex
      this.onAccentChange?.(hex)
    }

    const rdr = this.renderer
    rdr.info.reset()
    if (this.composer) {
      this.composer.render(dt)
    } else {
      rdr.render(this.scene, this.camera)
    }

    const stats = this._statsObj
    stats.calls = rdr.info.render.calls
    stats.tris = rdr.info.render.triangles
    stats.geometries = rdr.info.memory.geometries
    stats.textures = rdr.info.memory.textures
    stats.petalCount = PETAL_COUNT
    stats.petalTris = this.petalTris
    stats.startupMs = this.startupMs
    stats.diagClay = diagClay
    stats.collisionAudit = this.collisionAudit
    stats.dpr = this.dpr
    stats.lowTier = this.lowTier
    stats.rafRunning = this.raf !== 0
    stats.shadowOn = false
    stats.bloomOn = bloomStrength > 0.004
    stats.avgFrameMs = Number(this.avgFrameMs.toFixed(1))
    stats.fps = Math.round(1000 / Math.max(this.avgFrameMs, 1))
    stats.p = Number(this.p.toFixed(3))
    stats.portalP = Number(this.portalP.toFixed(3))
    canvasFlags.__enStats = stats
  }

  private downshiftQuality(): void {
    if (this.perfDowngraded) return
    this.perfDowngraded = true
    if (this.renderer) {
      this.dpr = Math.min(this.dpr, 1.0)
      this.renderer.setPixelRatio(this.dpr)
      this.renderer.setSize(this.width, this.height, false)
      this.composer?.setPixelRatio(this.dpr)
      this.composer?.setSize(this.width, this.height)
    }
    if (this.petalUniforms) this.petalUniforms.uSelfOcc.value = 1.0
    if (this.lensPass) {
      this.lensPass.uniforms.uWarpTaps.value = 5
      this.lensPass.uniforms.uRes.value.set(this.width * this.dpr, this.height * this.dpr)
    }
  }

  private loop = (): void => {
    if (this.disposed || !this.visible || this.docHidden) {
      this.raf = 0
      const stats = (this.canvas as HTMLCanvasElement & { __enStats?: Record<string, unknown> }).__enStats
      if (stats) stats.rafRunning = false
      return
    }

    const nowMs = performance.now()
    if (this.isSoftware && nowMs - this.lastSoftwareMs < 85) {
      this.raf = requestAnimationFrame(this.loop)
      return
    }
    this.lastSoftwareMs = nowMs

    const realDt = this.lastRealMs > 0 ? Math.min(0.18, (nowMs - this.lastRealMs) / 1000) : 0.016
    this.lastRealMs = nowMs
    this.avgFrameMs += (realDt * 1000 - this.avgFrameMs) * 0.1

    // Adaptive FPS watchdog for hardware GPUs (evaluate after startup warmup)
    if (this.gpuWarmed && !this.isSoftware && !this.perfDowngraded && realDt < 0.12 && this.perfSampleCount < 45) {
      if (this.perfSampleCount >= 8) this.perfFrameAcc += realDt
      this.perfSampleCount++
      if (this.perfSampleCount === 45 && this.perfFrameAcc / 37 > 0.026) {
        this.downshiftQuality()
      }
    }

    this.step(Math.min(realDt, 0.05), realDt)

    // Pause RAF cleanly when reduced-motion has settled so idle tabs burn 0 GPU cycles
    const isSettled =
      this.reducedMotion &&
      Math.abs(this.p - this.pT) < 1e-4 &&
      Math.abs(this.portalP - this.portalPT) < 1e-4 &&
      Math.abs(this.vel) < 1e-3 &&
      Math.abs(this.mx - this.mxT) < 1e-3 &&
      Math.abs(this.my - this.myT) < 1e-3 &&
      this.pulse < 1e-3
    this.settledFrames = isSettled ? this.settledFrames + 1 : 0
    if (this.settledFrames >= 6) {
      this.raf = 0
      this._statsObj.rafRunning = false
      return
    }

    this.raf = requestAnimationFrame(this.loop)
    this._statsObj.rafRunning = true
  }

  public destroy(): void {
    this.disposed = true
    window.clearTimeout(this.warmTimer)
    cancelAnimationFrame(this.raf)
    window.removeEventListener('pointermove', this.onPointerMove)
    document.removeEventListener('visibilitychange', this.onVisibilityChange)
    // Defer heavy WebGL disposal by a tick so portal-to-/main first paint never stutters
    window.setTimeout(() => {
      this.butterfly?.dispose()
      for (const t of this.texturesToDispose) t.dispose()
      for (const d of this.disposables) d.dispose()
      this.composer?.dispose()
      this.renderer?.dispose()
    }, 120)
  }
}
