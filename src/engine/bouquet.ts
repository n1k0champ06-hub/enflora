/* =============================================================================
   bouquet.ts — Photorealistic 2D Canvas Bouquet Renderer & Interactive Engine

   Faithful TypeScript port of the Bunchy 9-layer photorealism pipeline
   (phyllotaxis + collision relaxation + colour de-clumping, multi-angle view
   selection, stem convergence with baked lean compensation, real-world bloom
   diameters, two-pass dim stems / lit bloom heads with parallax spin, ambient
   occlusion + directional lighting, baked sprite shadows, auto-scaling wraps,
   and spring/wind physics) upgraded with direct drag, selection, and export.
   ========================================================================== */

import type {
  BouquetGeometry,
  BouquetScene,
  BouquetSceneInput,
  ContainerSpec,
  FlowerRole,
  PlacedStem,
  RibbonSpec,
  StemAsset,
} from './types';

/* ---------------------------------------------------------------- constants */

export const PX_PER_CM = 15;
export const DOME_SQUASH = 0.85;
export const GOLDEN = Math.PI * (3 - Math.sqrt(5)); // ~137.50776°
export const MIN_DOME_R = 170;
export const OVERLAP = 0.76;
export const RELAX_ITERS = 60;
export const Z_FILLER = 210;
export const Z_GREENERY = 330;
const TAU = Math.PI * 2;

export const BLOOM_CM: Record<string, number> = {
  hydrangea: 20,
  protea: 16,
  amaryllis: 16,
  lily: 15,
  sunflower: 15,
  peony: 14,
  chrysanthemum: 13,
  dahlia: 13,
  orchid: 13,
  delphinium: 12,
  alstroemeria: 11,
  stock: 11,
  gladiolus: 11,
  iris: 10,
  gardenrose: 10,
  snapdragon: 10,
  calla: 9,
  sprayrose: 9,
  hyacinth: 9,
  gerbera: 9,
  sweetwilliam: 8,
  poppy: 8,
  freesia: 8,
  rose: 8,
  narcissus: 7,
  cosmos: 7,
  anemone: 7,
  ranunculus: 7,
  lisianthus: 7,
  sweetpea: 6,
  scabiosa: 6,
  carnation: 6,
  tulip: 6,
};
const DEFAULT_BLOOM_CM = 8;

/* ------------------------------------------------------------------- rng */

interface Rng {
  next: () => number;
  range: (a: number, b: number) => number;
  pick: <T>(arr: readonly T[]) => T;
}

function seeded(seed: number): Rng {
  let e = seed >>> 0;
  const next = () => {
    e = (e + 1831565813) >>> 0;
    let r = e;
    r = Math.imul(r ^ (r >>> 15), r | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (a, b) => a + (b - a) * next(),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
  };
}

export function fnv(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

/* ------------------------------------------------------------ measurement */

export const bloomRadius = (asset: StemAsset): number =>
  ((BLOOM_CM[asset.variety] ?? DEFAULT_BLOOM_CM) * PX_PER_CM) / 2;

export const headRadius = (asset: StemAsset): number =>
  asset.bloomFile
    ? asset.head[2]
    : Math.max(asset.head[2], Math.min(asset.width, asset.height) * 0.28, 1);

/* ------------------------------------------------------------------ assets */

export interface BakedSprite {
  canvas: HTMLCanvasElement;
  pad: number;
  bake: number;
}

type SpriteEntry = BakedSprite | 'loading' | 'failed';

export function joinRoot(root: string, file: string): string {
  if (!root) return file;
  if (root.endsWith('/') && file.startsWith('/')) return root + file.slice(1);
  if (!root.endsWith('/') && !file.startsWith('/')) return `${root}/${file}`;
  return root + file;
}

export class SpriteCache {
  private readonly root: string;
  private readonly map = new Map<string, SpriteEntry>();
  private readonly onReady?: () => void;
  private pendingCount = 0;

  constructor(root: string, onReady?: () => void) {
    this.root = root;
    this.onReady = onReady;
  }

  /** Bake the drop shadow once at load, so the render loop only blits. */
  load(file: string): void {
    if (!file || this.map.has(file)) return;
    this.map.set(file, 'loading');
    this.pendingCount++;

    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      this.pendingCount = Math.max(0, this.pendingCount - 1);
      const isBloom = file.includes('_bloom');
      const pad = isBloom ? 90 : 30;
      const bake = isBloom ? 0.8 : 0.65;
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.ceil((img.width + pad * 2) * bake));
      c.height = Math.max(1, Math.ceil((img.height + pad * 2) * bake));
      const g = c.getContext('2d');
      if (g) {
        g.imageSmoothingQuality = 'high';
        g.shadowColor = isBloom ? 'rgba(25,12,10,0.26)' : 'rgba(60,30,40,0.22)';
        g.shadowBlur = (isBloom ? 30 : 16) * bake;
        g.shadowOffsetX = (isBloom ? 4 : 0) * bake;
        g.shadowOffsetY = (isBloom ? 12 : 8) * bake;
        g.drawImage(img, pad * bake, pad * bake, img.width * bake, img.height * bake);
      }
      this.map.set(file, { canvas: c, pad, bake });
      this.onReady?.();
    };
    img.onerror = () => {
      this.pendingCount = Math.max(0, this.pendingCount - 1);
      this.map.set(file, 'failed');
      this.onReady?.();
    };
    img.src = joinRoot(this.root, file);
  }

  get(file: string): BakedSprite | null {
    const s = this.map.get(file);
    return s && s !== 'loading' && s !== 'failed' ? s : null;
  }

  isLoaded(file: string): boolean {
    return this.get(file) !== null;
  }

  get hasPending(): boolean {
    return this.pendingCount > 0;
  }
}

/* ------------------------------------------------------------------ layout */

interface LayoutItem {
  uid: number;
  asset: StemAsset;
  views: StemAsset[];
  role: FlowerRole;
  userPick: boolean;
  dx: number;
  dy: number;
  spin: number;
}

interface SpiralNode {
  item: LayoutItem;
  bloomRadius: number;
  x: number;
  y: number;
}

function similarColour(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  const x = parseInt(a.slice(1), 16);
  const y = parseInt(b.slice(1), 16);
  if (Number.isNaN(x) || Number.isNaN(y)) return false;
  return (
    Math.hypot(
      ((x >> 16) & 255) - ((y >> 16) & 255),
      ((x >> 8) & 255) - ((y >> 8) & 255),
      (x & 255) - (y & 255),
    ) < 60
  );
}

function spreadSimilarColours(items: LayoutItem[], rand: () => number): LayoutItem[] {
  const arr = [...items];
  const hex = (i: number) => arr[i]?.asset?.hex;
  const neighbours = (i: number) =>
    [i - 1, i + 1, i - 5, i + 5, i - 8, i + 8].filter((k) => k >= 0 && k < arr.length);
  const score = (i: number) =>
    neighbours(i).filter((k) => similarColour(hex(i), hex(k))).length;

  for (let n = 0; n < arr.length * 6; n++) {
    const a = Math.floor(rand() * arr.length);
    const b = Math.floor(rand() * arr.length);
    if (a === b || Math.abs(bloomRadius(arr[a].asset) - bloomRadius(arr[b].asset)) > 20) continue;
    const before = score(a) + score(b);
    [arr[a], arr[b]] = [arr[b], arr[a]];
    if (score(a) + score(b) > before) [arr[a], arr[b]] = [arr[b], arr[a]];
  }
  return arr;
}

function arrangeSpiral(items: LayoutItem[], angleOffset: number, rnd: Rng): SpiralNode[] {
  if (items.length === 0) return [];

  const ordered = items
    .map((item) => ({ item, weight: bloomRadius(item.asset) * rnd.range(0.8, 1.2) }))
    .sort((a, b) => b.weight - a.weight)
    .map(({ item }) => item);

  const spaced = spreadSimilarColours(ordered, rnd.next);
  const area = spaced.reduce((sum, it) => sum + bloomRadius(it.asset) ** 2, 0);
  const baseR = Math.sqrt(area) * 0.8;

  const nodes: SpiralNode[] = spaced.map((item, i) => {
    const t = Math.sqrt((i + 0.5) / spaced.length);
    const a = i * GOLDEN + angleOffset;
    return {
      item,
      bloomRadius: bloomRadius(item.asset),
      x: Math.cos(a) * baseR * t,
      y: Math.sin(a) * baseR * t * DOME_SQUASH,
    };
  });

  for (let pass = 0; pass < RELAX_ITERS; pass++) {
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 1;
        const overlap = (a.bloomRadius + b.bloomRadius) * OVERLAP - dist;
        if (overlap <= 0) continue;
        const push = overlap / dist / 2;
        a.x -= dx * push;
        a.y -= dy * push;
        b.x += dx * push;
        b.y += dy * push;
      }
    }
    for (const n of nodes) {
      n.x *= 0.985;
      n.y *= 0.985;
    }
  }

  const cx = nodes.reduce((s, n) => s + n.x, 0) / nodes.length;
  const cy = nodes.reduce((s, n) => s + n.y, 0) / nodes.length;
  return nodes.map((n) => ({ ...n, x: n.x - cx, y: n.y - cy }));
}

/* --------------------------------------------------------------- placement */

function computeStemKinematics(
  asset: StemAsset,
  x: number,
  y: number,
  scale: number,
  mir: boolean,
  strut: number,
  jitterRot: number,
): { rotation: number; baseX: number; baseY: number } {
  const aim = Math.atan2(x, -y) * strut;
  const lean =
    Math.hypot(asset.stemBase[0] - asset.head[0], asset.stemBase[1] - asset.head[1]) >
    asset.head[2] * 1.3
      ? asset.angle
      : 0;
  const leanRad = ((mir ? -lean : lean) * Math.PI) / 180;
  const rotation = aim - leanRad + jitterRot;

  const ox = (asset.stemBase[0] - asset.head[0]) * scale * (mir ? -1 : 1);
  const oy = (asset.stemBase[1] - asset.head[1]) * scale;
  const c = Math.cos(rotation);
  const s = Math.sin(rotation);

  return {
    rotation,
    baseX: x + ox * c - oy * s,
    baseY: y + ox * s + oy * c,
  };
}

function placeStem(
  item: LayoutItem,
  asset: StemAsset,
  x: number,
  y: number,
  baseDomeX: number,
  baseDomeY: number,
  dx: number,
  dy: number,
  scale: number,
  bloomDiameter: number,
  scaleJitter: number,
  z: number,
  rnd: Rng,
  strut = 1,
  flipOverride?: boolean,
  randFlipValue?: boolean,
): PlacedStem {
  const randFlip = randFlipValue ?? rnd.next() < 0.5;
  const mir = flipOverride ?? randFlip;
  const jitterRot = (rnd.next() - 0.5) * 0.14;
  const { rotation, baseX, baseY } = computeStemKinematics(
    asset,
    x,
    y,
    scale,
    mir,
    strut,
    jitterRot,
  );

  return {
    uid: item.uid,
    asset,
    defaultAsset: item.asset,
    views: item.views,
    role: item.role,
    userPick: item.userPick,
    x,
    y,
    baseDomeX,
    baseDomeY,
    dx,
    dy,
    rotation,
    jitterRot,
    strut,
    scale,
    bloomDiameter,
    scaleJitter,
    z,
    flip: mir,
    randFlip,
    bloomSpin: 0,
    baseX,
    baseY,
  };
}

export function chooseView(
  views: StemAsset[] | undefined,
  x: number,
  y: number,
  radius: number,
  fallback: StemAsset,
): StemAsset {
  if (!views || views.length < 2) return fallback;
  const r = Math.hypot(x, y / DOME_SQUASH) / Math.max(radius, 1);
  const topMiddle = y < 0 && Math.abs(x) < radius * 0.45;
  const want = r < 0.35 ? 'toward' : r < 0.68 ? 'threequarter' : topMiddle ? 'away' : 'side';
  return views.find((v) => v.view === want) ?? fallback;
}

function clampDomePosition(
  px: number,
  py: number,
  cy: number,
  radius: number,
  factor = 1.45,
): { px: number; py: number } {
  const maxR = Math.max(radius, MIN_DOME_R) * factor;
  let nx = px;
  let ny = py;
  const dist = Math.hypot(nx, ny);
  if (dist > maxR && dist > 0) {
    const k = maxR / dist;
    nx *= k;
    ny *= k;
  }
  // Keep bloom head above binding point so stem convergence stays natural
  const maxWorldY = -40;
  if (cy + ny > maxWorldY) {
    ny = maxWorldY - cy;
  }
  return { px: nx, py: ny };
}

/* -------------------------------------------------------- container (paper) */

export const containerScale = (c: ContainerSpec, domeRadius: number): number =>
  c.realWidthCm !== null
    ? (c.realWidthCm * PX_PER_CM) / (c.right - c.left)
    : ((c.openingPerDomeRadius ?? 2.3) * domeRadius) / (c.openingRight - c.openingLeft);

export const rimOffset = (c: ContainerSpec, domeRadius: number): number =>
  (c.binding[1] - c.rimLowest) * containerScale(c, domeRadius);

export const containerBounds = (
  c: ContainerSpec,
  domeRadius: number,
): { x0: number; x1: number; y0: number; y1: number } => {
  const s = containerScale(c, domeRadius);
  return {
    x0: (c.left - c.binding[0]) * s,
    x1: (c.right - c.binding[0]) * s,
    y0: (c.top - c.binding[1]) * s,
    y1: (c.bottom - c.binding[1]) * s,
  };
};

/* ------------------------------------------------------------- whole scene */

export function buildBouquetScene(input: BouquetSceneInput): BouquetScene {
  const { picks, productsByKey, greeneryPool, seed, autoGreenery, container, sizeCap } = input;
  const rnd = seeded(seed);

  const countByProduct = new Map<string, number>();
  const pickItems: LayoutItem[] = [];

  for (const pick of picks) {
    const product = productsByKey.get(pick.product);
    if (!product || product.views.length === 0) continue;
    const views = product.views;
    const already = countByProduct.get(pick.product) ?? 0;
    countByProduct.set(pick.product, already + 1);
    const asset = views[mod(fnv(`${pick.product}:${seed}`) + already, views.length)];
    pickItems.push({
      uid: pick.uid,
      asset,
      views,
      role: product.role,
      userPick: true,
      dx: pick.dx ?? 0,
      dy: pick.dy ?? 0,
      spin: pick.spin ?? 0,
    });
  }

  const extra: LayoutItem[] = [];
  if (autoGreenery && pickItems.length > 0 && greeneryPool.length > 0) {
    const greenCount = Math.min(7, Math.max(2, Math.round(pickItems.length * 0.28)));
    for (let i = 0; i < greenCount; i++) {
      extra.push({
        uid: -1 - i,
        views: [],
        role: 'greenery',
        asset: greeneryPool[mod(i * 7 + seed, greeneryPool.length)],
        userPick: false,
        dx: 0,
        dy: 0,
        spin: 0,
      });
    }
    const backCount = Math.min(18, Math.ceil(pickItems.length * 1.1));
    for (let i = 0; i < backCount; i++) {
      extra.push({
        uid: -100 - i,
        views: [],
        role: 'backing',
        asset: greeneryPool[mod(i * 5 + seed, greeneryPool.length)],
        userPick: false,
        dx: 0,
        dy: 0,
        spin: 0,
      });
    }
  }

  const items = [...pickItems, ...extra];
  const angle = rnd.range(0, TAU);

  const focal = items.filter((i) => i.role === 'focal' || i.role === 'secondary');
  const filler = items.filter((i) => i.role === 'filler');
  const green = items.filter((i) => i.role === 'greenery');
  const backing = items.filter((i) => i.role === 'backing');

  const nodes = arrangeSpiral(focal, angle, rnd);

  /* --- dome radius: how wide the arrangement is ------------------------- */
  const spread = nodes.map((n) => Math.hypot(n.x, n.y / DOME_SQUASH) + n.bloomRadius * 0.35);
  const radius = Math.max(MIN_DOME_R, ...spread, Math.sqrt(filler.length * 500));

  /* --- where the binding point sits in world space ---------------------- */
  const cx = 0;
  const top = nodes.length
    ? Math.max(...nodes.map((n) => n.y + n.bloomRadius * 0.75))
    : radius * 0.5;
  const cy = -(container.binding[1] - container.rimLowest) * containerScale(container, radius) - top;

  const geometry: BouquetGeometry = { cx, cy, radius };
  const out: PlacedStem[] = [];

  /* --- focal + secondary ------------------------------------------------ */
  for (const n of nodes) {
    const hasOffset = n.item.dx !== 0 || n.item.dy !== 0;
    const clamped = hasOffset
      ? clampDomePosition(n.x + n.item.dx, n.y + n.item.dy, cy, radius, 1.55)
      : { px: n.x, py: n.y };
    const px = clamped.px;
    const py = clamped.py;
    const appliedDx = px - n.x;
    const appliedDy = py - n.y;

    const asset = chooseView(n.item.views, px, py, radius, n.item.asset);
    const scaleJitter = rnd.range(0.94, 1.06);
    const bloomDiameter = n.bloomRadius * 2;
    const scale = (bloomDiameter * scaleJitter) / (asset.span ?? headRadius(asset) * 2);
    const depth = 1 - Math.min(1, Math.hypot(px, py) / radius);
    const small = 1 - n.bloomRadius / 150;
    const z = 200 + depth * 60 + small * 60 + rnd.range(0, 5);

    // Draw RNG unconditionally so moving one flower never alters other flowers
    const randFlip = rnd.next() < 0.5;
    const spinUnit = rnd.range(-1, 1);
    const flip = asset.view === 'side' ? px < 0 : randFlip;
    const baseSpin = (asset.view === 'side' || asset.view === 'away' ? 0.12 : 0.7) * spinUnit;

    const placed = placeStem(
      n.item,
      asset,
      cx + px,
      cy + py,
      n.x,
      n.y,
      appliedDx,
      appliedDy,
      scale,
      bloomDiameter,
      scaleJitter,
      z,
      rnd,
      1,
      flip,
      randFlip,
    );
    placed.bloomSpin = baseSpin + n.item.spin;
    out.push(placed);
  }

  /* --- backing: dense dark foliage behind the blooms -------------------- */
  if (autoGreenery && backing.length > 0) {
    backing.forEach((item, i) => {
      const t = Math.sqrt((i + 0.5) / backing.length) * 0.85;
      const a = i * GOLDEN + angle;
      const bx = Math.cos(a) * radius * t;
      const by = Math.sin(a) * radius * t * DOME_SQUASH;
      const scaleJitter = rnd.range(0.85, 1.1);
      const scale =
        (Math.min(Z_GREENERY, radius * 0.9) * scaleJitter) /
        Math.max(item.asset.width, item.asset.height, 1);
      out.push(
        placeStem(
          item,
          item.asset,
          cx + bx,
          cy + by,
          bx,
          by,
          0,
          0,
          scale,
          0,
          scaleJitter,
          10 + rnd.range(0, 10),
          rnd,
        ),
      );
    });
  }

  /* --- filler sits on a ring in front ----------------------------------- */
  const noBlooms = nodes.length === 0;
  filler.forEach((item, i) => {
    const t =
      Math.sqrt((i + 0.7) / (filler.length + 0.5)) *
      (noBlooms ? Math.min(1, filler.length / 6) : 1);
    const a = i * GOLDEN + angle + Math.PI;
    const bx = Math.cos(a) * radius * t * 1.02;
    const by = Math.sin(a) * radius * t * 0.9 - radius * 0.05;
    const hasOffset = item.dx !== 0 || item.dy !== 0;
    const clamped = hasOffset
      ? clampDomePosition(bx + item.dx, by + item.dy, cy, radius, 1.55)
      : { px: bx, py: by };
    const scaleJitter = rnd.range(0.85, 1.1);
    const scale =
      (Z_FILLER * (noBlooms ? 1.5 : 1) * scaleJitter) /
      Math.max(item.asset.width, item.asset.height, 1);
    const placed = placeStem(
      item,
      item.asset,
      cx + clamped.px,
      cy + clamped.py,
      bx,
      by,
      clamped.px - bx,
      clamped.py - by,
      scale,
      0,
      scaleJitter,
      120 + rnd.range(0, 20),
      rnd,
    );
    placed.bloomSpin = item.spin;
    out.push(placed);
  });

  /* --- greenery fans out along an arc behind the top -------------------- */
  green.forEach((item, i) => {
    const a =
      (green.length === 1 ? 0 : i / (green.length - 1) - 0.5) * Math.PI * 1.15 +
      rnd.range(-0.08, 0.08);
    const r = radius * rnd.range(0.95, 1.08);
    const bx = Math.sin(a) * r * 1.1;
    const by = -Math.cos(a) * r * 0.95;
    const hasOffset = item.dx !== 0 || item.dy !== 0;
    const clamped = hasOffset
      ? clampDomePosition(bx + item.dx, by + item.dy, cy, radius, 1.55)
      : { px: bx, py: by };
    const scaleJitter = rnd.range(0.85, 1.1);
    const scale =
      (Math.min(Z_GREENERY, radius * 0.95) * scaleJitter) /
      Math.max(item.asset.width, item.asset.height, 1);
    const placed = placeStem(
      item,
      item.asset,
      cx + clamped.px,
      cy + clamped.py,
      bx,
      by,
      clamped.px - bx,
      clamped.py - by,
      scale,
      0,
      scaleJitter,
      50 + rnd.range(0, 20),
      rnd,
      1.25,
    );
    placed.bloomSpin = item.spin;
    out.push(placed);
  });

  out.sort((a, b) => a.z - b.z);
  return {
    placements: out,
    geometry,
    container,
    fill: pickItems.length / (sizeCap || 15),
    ribbon: input.ribbon ?? null,
  };
}

/* ------------------------------------------------------------- the renderer */

interface LiveStem {
  p: PlacedStem;
  x: number;
  y: number;
  rot: number;
  s: number;
  vx: number;
  vy: number;
  vrot: number;
  vs: number;
  wob: number;
  wobV: number;
  phase: number;
  phase2: number;
  leaving: boolean;
  delay: number;
}

interface Pose {
  l: LiveStem;
  x: number;
  y: number;
  rot: number;
  baseX: number;
  baseY: number;
  bindX: number;
  bindY: number;
}

interface ContainerImgBundle {
  back: HTMLImageElement | null;
  front: HTMLCanvasElement | null;
  wallShadow: HTMLCanvasElement | null;
}

interface DragState {
  pointerId: number;
  uid: number | null;
  startClientX: number;
  startClientY: number;
  startDx: number;
  startDy: number;
  currentDx: number;
  currentDy: number;
  dragging: boolean;
}

export interface BouquetOptions {
  root?: string;
  onSelect?: (uid: number | null) => void;
  onMoveEnd?: (uid: number, dx: number, dy: number) => void;
}

export class Bouquet {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly root: string;
  private readonly sprites: SpriteCache;

  private scene: BouquetScene | null = null;
  private readonly live = new Map<number, LiveStem>();
  private cam = { x: 0, y: -300, s: 0.5, pulse: 0, pulseV: 0 };
  private camSnapped = false;

  private readonly containerImages = new Map<string, ContainerImgBundle>();
  private containerScaled = 0;
  private shownContainer = '';

  private hovered: number | null = null;
  private selectedUid: number | null = null;
  private drag: DragState | null = null;

  private time = 0;
  private last = 0;
  private rafId: number | null = null;
  private visible = true;
  private destroyed = false;
  private reduced: boolean;
  private size = { w: 1, h: 1, dpr: 1 };

  private readonly stemLayer: HTMLCanvasElement;
  private readonly bloomLayer: HTMLCanvasElement;

  private onSelect?: (uid: number | null) => void;
  private onMoveEnd?: (uid: number, dx: number, dy: number) => void;

  private resizeObserver: ResizeObserver | null = null;
  private intersectionObserver: IntersectionObserver | null = null;
  private reducedMotionQuery: MediaQueryList | null = null;

  constructor(canvas: HTMLCanvasElement, options: BouquetOptions = {}) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    this.canvas = canvas;
    this.ctx = ctx;
    this.root = options.root ?? '/assets/';
    this.onSelect = options.onSelect;
    this.onMoveEnd = options.onMoveEnd;

    this.sprites = new SpriteCache(this.root, () => this.onAssetLoaded());
    this.stemLayer = document.createElement('canvas');
    this.bloomLayer = document.createElement('canvas');

    this.reduced =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
        : false;

    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotionQuery.addEventListener?.('change', this.handleReducedMotionChange);
    }

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.resize);
      this.resizeObserver.observe(canvas);
    }
    this.resize();

    if (typeof IntersectionObserver !== 'undefined') {
      this.intersectionObserver = new IntersectionObserver(
        (entries) => {
          const isVis = entries.some((entry) => entry.isIntersecting);
          if (isVis === this.visible) return;
          this.visible = isVis;
          if (this.visible) {
            this.last = 0;
            this.ensureLoop();
          } else if (this.rafId !== null) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
          }
        },
        { threshold: 0 },
      );
      this.intersectionObserver.observe(canvas);
    }

    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('pointercancel', this.handlePointerCancel);
    canvas.addEventListener('pointerleave', this.handlePointerLeave);

    this.ensureLoop();
  }

  setCallbacks(callbacks: {
    onSelect?: (uid: number | null) => void;
    onMoveEnd?: (uid: number, dx: number, dy: number) => void;
  }): void {
    this.onSelect = callbacks.onSelect;
    this.onMoveEnd = callbacks.onMoveEnd;
  }

  setSelectedUid(uid: number | null): void {
    if (this.selectedUid === uid) return;
    this.selectedUid = uid;
    if (this.visible) this.draw();
  }

  private onAssetLoaded(): void {
    if (this.destroyed) return;
    if (this.visible) {
      this.draw();
      this.ensureLoop();
    }
  }

  private ensureLoop(): void {
    if (this.destroyed || !this.visible || this.rafId !== null) return;
    this.rafId = requestAnimationFrame(this.frame);
  }

  private readonly handleReducedMotionChange = (e: MediaQueryListEvent): void => {
    this.reduced = e.matches;
  };

  private readonly resize = (): void => {
    if (this.destroyed) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(this.canvas.clientWidth, 1);
    const h = Math.max(this.canvas.clientHeight, 1);
    this.size = { w, h, dpr };
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);

    if (!this.camSnapped && this.scene && w > 10 && h > 10) {
      this.snapCameraToBounds();
    }
    if (this.scene && this.visible) {
      this.draw();
    }
  };

  private snapCameraToBounds(): void {
    const b = this.bounds();
    const fit = Math.min(this.size.w / (b.x1 - b.x0), this.size.h / (b.y1 - b.y0));
    this.cam.x = (b.x0 + b.x1) / 2;
    this.cam.y = (b.y0 + b.y1) / 2;
    this.cam.s = fit;
    this.camSnapped = true;
  }

  setScene(scene: BouquetScene | null): void {
    if (!scene) {
      this.scene = null;
      this.live.clear();
      if (this.visible) this.draw();
      return;
    }

    const first = this.scene === null;
    this.scene = scene;
    this.imagesFor(scene.container);

    const keep = new Set<number>();
    scene.placements.forEach((p, idx) => {
      keep.add(p.uid);
      this.sprites.load(p.asset.file);
      if (p.asset.bloomFile) this.sprites.load(p.asset.bloomFile);

      const existing = this.live.get(p.uid);
      if (existing) {
        // Don't clobber the active drag target mid-gesture
        if (!(this.drag?.dragging && this.drag.uid === p.uid)) {
          existing.p = p;
        }
        existing.leaving = false;
        return;
      }

      const immediate = this.reduced;
      this.live.set(p.uid, {
        p,
        x: p.x,
        y: immediate ? p.y : p.y - 40,
        rot: p.rotation,
        s: immediate ? 1 : 0,
        vx: 0,
        vy: 0,
        vrot: 0,
        vs: immediate || first ? 0 : 9,
        wob: 0,
        wobV: 0,
        phase: Math.random() * TAU,
        phase2: Math.random() * TAU,
        leaving: false,
        delay: immediate ? 0 : first ? idx * 0.035 : 0,
      });

      if (!first && p.role !== 'backing') {
        this.knock(p.x, p.y);
      }
    });

    for (const [uid, s] of this.live) {
      if (!keep.has(uid)) s.leaving = true;
    }

    const targetScale = containerScale(scene.container, scene.geometry.radius);
    if (first || scene.container.id !== this.shownContainer) {
      this.shownContainer = scene.container.id;
      this.containerScaled = targetScale;
    }

    if (!this.camSnapped && this.size.w > 10 && this.size.h > 10) {
      this.snapCameraToBounds();
    }

    if (this.visible) {
      this.draw();
      this.ensureLoop();
    }
  }

  knock(x: number, y: number, strength = 1): void {
    for (const s of this.live.values()) {
      const d = Math.hypot(s.p.x - x, s.p.y - y);
      const amp = (Math.max(0, 1 - d / 320) * 0.35 + 0.04) * strength;
      s.wobV += (s.p.x < x ? -1 : 1) * amp * (0.6 + Math.random() * 0.6);
    }
    this.cam.pulseV += 0.25 * strength;
  }

  private imagesFor(c: ContainerSpec): ContainerImgBundle {
    const cached = this.containerImages.get(c.id);
    if (cached) return cached;
    const out: ContainerImgBundle = { back: null, front: null, wallShadow: null };

    const back = new Image();
    back.decoding = 'async';
    back.onload = () => {
      out.back = back;
      out.wallShadow = bakeWallShadow(back);
      this.onAssetLoaded();
    };
    back.src = joinRoot(this.root, c.back);

    const front = new Image();
    front.decoding = 'async';
    front.onload = () => {
      out.front = bakeLiftShadow(front);
      this.onAssetLoaded();
    };
    front.src = joinRoot(this.root, c.front);

    this.containerImages.set(c.id, out);
    return out;
  }

  /* ------------------------------------------------------------- physics */

  private step(dt: number): void {
    const stiff = this.reduced ? 300 : 140;
    const damp = this.reduced ? 35 : 15;

    for (const [uid, s] of this.live) {
      const isDragged = this.drag?.dragging && this.drag.uid === uid;
      const targetScale = s.leaving || this.time < s.delay ? 0 : 1;
      const kPos = isDragged ? 520 : stiff;
      const cPos = isDragged ? 40 : damp;

      s.vx += (kPos * (s.p.x - s.x) - cPos * s.vx) * dt;
      s.vy += (kPos * (s.p.y - s.y) - cPos * s.vy) * dt;
      s.vrot += (stiff * (s.p.rotation - s.rot) - damp * s.vrot) * dt;
      s.vs += (220 * (targetScale - s.s) - 13 * s.vs) * dt;
      s.wobV += (-80 * s.wob - 3.2 * s.wobV) * dt;

      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.rot += s.vrot * dt;
      s.s += s.vs * dt;
      s.wob += s.wobV * dt;

      if (s.leaving && s.s < 0.02) this.live.delete(uid);
    }

    this.cam.pulseV += (-160 * this.cam.pulse - 9 * this.cam.pulseV) * dt;
    this.cam.pulse += this.cam.pulseV * dt;

    if (this.scene) {
      const target = containerScale(this.scene.container, this.scene.geometry.radius);
      const swapped = this.scene.container.id !== this.shownContainer;
      this.shownContainer = this.scene.container.id;
      this.containerScaled = swapped
        ? target
        : this.containerScaled + (target - this.containerScaled) * (1 - Math.exp(-dt * 7));
    }

    // Pause camera drift while actively dragging so cursor mapping stays rock-steady
    if (!this.drag?.dragging) {
      const b = this.bounds();
      const fit = Math.min(this.size.w / (b.x1 - b.x0), this.size.h / (b.y1 - b.y0));
      const k = 1 - Math.exp(-dt * 4);
      this.cam.x += ((b.x0 + b.x1) / 2 - this.cam.x) * k;
      this.cam.y += ((b.y0 + b.y1) / 2 - this.cam.y) * k;
      this.cam.s += (fit - this.cam.s) * k;
    }
  }

  private swing(s: LiveStem): number {
    if (this.reduced) return s.wob * 0.3;
    if (this.drag?.dragging && this.drag.uid === s.p.uid) return s.wob * 0.2;
    const fill = Math.min(this.scene?.fill ?? 0, 1.2);
    const amp = 0.001 + 0.0045 * fill * fill;
    const freq = 1.2 + 2.2 * fill;
    const t = this.time;
    let a =
      amp * Math.sin(t * freq + s.phase) +
      amp * 0.5 * Math.sin(t * freq * 1.7 + s.phase2);
    if (fill > 0.75) {
      a += ((fill - 0.75) / 0.25) * 0.0012 * Math.sin(t * 24 + s.phase * 3);
    }
    return a + s.wob;
  }

  private pose(s: LiveStem): Pose {
    const a = this.swing(s);
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const dx = s.x;
    const dy = s.y;
    const bx = s.p.baseX - s.p.x + s.x;
    const by = s.p.baseY - s.p.y + s.y;
    return {
      l: s,
      x: dx * c - dy * sn,
      y: dx * sn + dy * c,
      rot: s.rot + a,
      baseX: bx * c - by * sn,
      baseY: bx * sn + by * c,
      bindX: Math.sin(a) * 6,
      bindY: 0,
    };
  }

  private bounds(): { x0: number; x1: number; y0: number; y1: number } {
    if (!this.scene) return { x0: -300, x1: 300, y0: -700, y1: 300 };
    const c = this.scene.container;
    const cb = containerBounds(c, this.scene.geometry.radius);
    let { x0, x1, y0 } = cb;
    const bottom = cb.y1 + 12;

    for (const s of this.live.values()) {
      if (s.leaving || s.p.role === 'backing') continue;
      const ext = s.p.asset.bloomFile
        ? headRadius(s.p.asset) * s.p.scale * 1.6
        : Math.max(s.p.asset.width, s.p.asset.height) * s.p.scale * 0.55;
      x0 = Math.min(x0, s.p.x - ext);
      x1 = Math.max(x1, s.p.x + ext);
      y0 = Math.min(y0, s.p.y - ext);
    }

    const padX = (x1 - x0) * 0.06;
    const padY = Math.max(bottom - y0, 1140) * 0.06;
    const topMult = this.size.w < 768 ? 1.9 : 3;
    const botMult = this.size.w < 768 ? 1.1 : 1;
    const box = { x0: x0 - padX, x1: x1 + padX, y0: y0 - padY * topMult, y1: bottom + padY * botMult };
    const grow = Math.max(0, 640 - (box.x1 - box.x0));
    return {
      x0: box.x0 - grow / 2,
      x1: box.x1 + grow / 2,
      y0: Math.min(box.y0, box.y1 - 1266),
      y1: box.y1,
    };
  }

  /* ---------------------------------------------------------- interaction */

  private clientToWorld(clientX: number, clientY: number): { wx: number; wy: number } {
    const rect = this.canvas.getBoundingClientRect();
    const z = this.cam.s * (1 + this.cam.pulse * 0.03) || 1;
    const scaleX = this.size.w / Math.max(rect.width, 1);
    const scaleY = this.size.h / Math.max(rect.height, 1);
    return {
      wx: ((clientX - rect.left) * scaleX - this.size.w / 2) / z + this.cam.x,
      wy: ((clientY - rect.top) * scaleY - this.size.h / 2) / z + this.cam.y,
    };
  }

  screenToWorldOffset(clientX: number, clientY: number): { dx: number; dy: number } {
    if (!this.scene) return { dx: 0, dy: 0 };
    const { wx, wy } = this.clientToWorld(clientX, clientY);
    const { cx, cy, radius } = this.scene.geometry;
    const { px, py } = clampDomePosition(wx - cx, wy - cy, cy, radius, 1.45);
    return {
      dx: Math.round(px * 10) / 10,
      dy: Math.round(py * 10) / 10,
    };
  }

  private hit(clientX: number, clientY: number): number | null {
    const { wx, wy } = this.clientToWorld(clientX, clientY);
    const list = [...this.live.values()]
      .filter((s) => !s.leaving && s.p.userPick && s.p.role !== 'backing')
      .sort((a, b) => b.p.z - a.p.z);

    for (const s of list) {
      const p = this.pose(s);
      const r =
        s.p.role === 'greenery' || s.p.role === 'filler'
          ? Math.min(s.p.asset.width, s.p.asset.height) * s.p.scale * 0.3
          : headRadius(s.p.asset) * s.p.scale;
      if (Math.hypot(p.x - wx, p.y - wy) < r) return s.p.uid;
    }
    return null;
  }

  private setHover(uid: number | null): void {
    if (uid === this.hovered) return;
    this.hovered = uid;
    if (!this.drag?.dragging) {
      this.canvas.style.cursor = uid === null ? 'default' : 'grab';
    }
    const s = uid === null ? null : this.live.get(uid);
    if (s) s.wobV += (Math.random() < 0.5 ? -1 : 1) * 0.7;
  }

  private applyLiveDragOffset(live: LiveStem, proposedDx: number, proposedDy: number): { dx: number; dy: number } {
    if (!this.scene) return { dx: proposedDx, dy: proposedDy };
    const { cx, cy, radius } = this.scene.geometry;
    const { px, py } = clampDomePosition(
      live.p.baseDomeX + proposedDx,
      live.p.baseDomeY + proposedDy,
      cy,
      radius,
      1.45,
    );
    const clampedDx = px - live.p.baseDomeX;
    const clampedDy = py - live.p.baseDomeY;
    const wx = cx + px;
    const wy = cy + py;

    let asset = live.p.asset;
    let flip = live.p.flip;
    let scale = live.p.scale;

    if (live.p.role === 'focal' || live.p.role === 'secondary') {
      const wanted = chooseView(live.p.views, px, py, radius, live.p.defaultAsset);
      this.sprites.load(wanted.file);
      if (wanted.bloomFile) this.sprites.load(wanted.bloomFile);

      // Switch view immediately once its sprite is ready so there is never a blank frame
      const bloomReady = !wanted.bloomFile || this.sprites.isLoaded(wanted.bloomFile);
      if (this.sprites.isLoaded(wanted.file) && bloomReady) {
        asset = wanted;
      }
      flip = asset.view === 'side' ? px < 0 : live.p.randFlip;
      scale = (live.p.bloomDiameter * live.p.scaleJitter) / (asset.span ?? headRadius(asset) * 2);
    }

    const kin = computeStemKinematics(
      asset,
      wx,
      wy,
      scale,
      flip,
      live.p.strut,
      live.p.jitterRot,
    );

    live.p = {
      ...live.p,
      asset,
      flip,
      scale,
      x: wx,
      y: wy,
      dx: clampedDx,
      dy: clampedDy,
      rotation: kin.rotation,
      baseX: kin.baseX,
      baseY: kin.baseY,
    };

    return { dx: clampedDx, dy: clampedDy };
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const uid = this.hit(e.clientX, e.clientY);

    if (uid !== null) {
      const live = this.live.get(uid);
      if (live) {
        // Preload alternate views so view-switching mid-drag is instantaneous
        for (const v of live.p.views) {
          this.sprites.load(v.file);
          if (v.bloomFile) this.sprites.load(v.bloomFile);
        }
        this.drag = {
          pointerId: e.pointerId,
          uid,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startDx: live.p.dx,
          startDy: live.p.dy,
          currentDx: live.p.dx,
          currentDy: live.p.dy,
          dragging: false,
        };
        return;
      }
    }

    this.drag = {
      pointerId: e.pointerId,
      uid: null,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startDx: 0,
      startDy: 0,
      currentDx: 0,
      currentDy: 0,
      dragging: false,
    };
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (this.drag && this.drag.pointerId === e.pointerId) {
      if (this.drag.uid !== null) {
        const live = this.live.get(this.drag.uid);
        if (!live) return;
        const movePx = Math.hypot(
          e.clientX - this.drag.startClientX,
          e.clientY - this.drag.startClientY,
        );
        if (!this.drag.dragging && movePx > 6) {
          this.drag.dragging = true;
          try {
            this.canvas.setPointerCapture(e.pointerId);
          } catch {
            // Pointer capture may not be active for synthetic events
          }
          this.canvas.style.cursor = 'grabbing';
          this.knock(live.p.x, live.p.y, 0.55);
        }

        if (this.drag.dragging) {
          const rect = this.canvas.getBoundingClientRect();
          const z = this.cam.s * (1 + this.cam.pulse * 0.03) || 1;
          const scaleX = this.size.w / Math.max(rect.width, 1);
          const scaleY = this.size.h / Math.max(rect.height, 1);
          const deltaWX = ((e.clientX - this.drag.startClientX) * scaleX) / z;
          const deltaWY = ((e.clientY - this.drag.startClientY) * scaleY) / z;
          const applied = this.applyLiveDragOffset(
            live,
            this.drag.startDx + deltaWX,
            this.drag.startDy + deltaWY,
          );
          this.drag.currentDx = applied.dx;
          this.drag.currentDy = applied.dy;
          this.canvas.style.cursor = 'grabbing';
        }
      }
      return;
    }

    if (e.pointerType !== 'touch') {
      this.setHover(this.hit(e.clientX, e.clientY));
    }
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (!this.drag || this.drag.pointerId !== e.pointerId) return;
    const d = this.drag;
    this.drag = null;

    try {
      if (this.canvas.hasPointerCapture(e.pointerId)) {
        this.canvas.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    if (d.dragging && d.uid !== null) {
      const dx = Math.round(d.currentDx * 10) / 10;
      const dy = Math.round(d.currentDy * 10) / 10;
      this.onMoveEnd?.(d.uid, dx, dy);
      this.onSelect?.(d.uid);
    } else {
      const dist = Math.hypot(e.clientX - d.startClientX, e.clientY - d.startClientY);
      if (dist <= 6) {
        this.onSelect?.(d.uid);
      }
    }

    if (e.pointerType !== 'touch') {
      const hovered = this.hit(e.clientX, e.clientY);
      this.hovered = hovered;
      this.canvas.style.cursor = hovered === null ? 'default' : 'grab';
    } else {
      this.hovered = null;
      this.canvas.style.cursor = 'default';
    }
  };

  private readonly handlePointerCancel = (e: PointerEvent): void => {
    if (!this.drag || this.drag.pointerId !== e.pointerId) return;
    const d = this.drag;
    this.drag = null;
    try {
      if (this.canvas.hasPointerCapture(e.pointerId)) {
        this.canvas.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    if (d.dragging && d.uid !== null) {
      const live = this.live.get(d.uid);
      if (live) this.applyLiveDragOffset(live, d.startDx, d.startDy);
    }
    this.canvas.style.cursor = 'default';
  };

  private readonly handlePointerLeave = (): void => {
    if (!this.drag) this.setHover(null);
  };

  /* --------------------------------------------------------------- draw */

  private drawSprite(
    live: LiveStem,
    x: number,
    y: number,
    rot: number,
    file: string,
    ctx: CanvasRenderingContext2D = this.ctx,
  ): void {
    const sprite = this.sprites.get(file);
    if (!sprite || live.s <= 0.01) return;
    const { asset, scale, flip } = live.p;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(scale * live.s * (flip ? -1 : 1), scale * live.s);
    ctx.drawImage(
      sprite.canvas,
      -asset.head[0] - sprite.pad,
      -asset.head[1] - sprite.pad,
      sprite.canvas.width / sprite.bake,
      sprite.canvas.height / sprite.bake,
    );
    ctx.restore();
  }

  draw(options?: { hideSelection?: boolean }): void {
    const ctx = this.ctx;
    const { w, h, dpr } = this.size;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const scene = this.scene;
    if (!scene) return;

    const z = this.cam.s * (1 + this.cam.pulse * 0.03);
    ctx.setTransform(
      dpr * z,
      0,
      0,
      dpr * z,
      dpr * (w / 2 - this.cam.x * z),
      dpr * (h / 2 - this.cam.y * z),
    );

    const poses: Pose[] = [...this.live.values()]
      .sort((a, b) => a.p.z - b.p.z)
      .map((s) => this.pose(s));
    const isBloom = (r: FlowerRole) => r === 'focal' || r === 'secondary';
    const c = scene.container;
    const imgs = this.imagesFor(c);

    /* 1. contact shadow (wraps) or wall shadow (vases) ------------------ */
    if (c.kind !== 'vase') drawFloorShadow(ctx, c, this.containerScaled);
    else drawWallShadow(ctx, c, imgs.wallShadow, this.containerScaled);

    /* 2. container back photo ------------------------------------------- */
    drawContainer(ctx, c, imgs.back, this.containerScaled);

    /* 3. cut stem ends hanging below binding ---------------------------- */
    for (const p of poses) {
      const below = p.baseY >= p.bindY - 20;
      if (!(p.l.p.role === 'greenery' || p.l.p.role === 'backing') && !below) {
        drawStemLine(ctx, p.baseX, p.baseY, p.bindX, p.bindY, p.l.s);
      }
    }

    /* 4. filler and greenery: full sprites, no head/body split ---------- */
    for (const p of poses) {
      if (p.l.p.role === 'filler' || p.l.p.role === 'greenery') {
        this.drawSprite(p.l, p.x, p.y, p.rot + p.l.p.bloomSpin, p.l.p.asset.file);
      }
    }

    /* 5. dim stems + backing clipped inside container interior ---------- */
    const dim = poses.filter(
      (p) => p.l.p.role === 'backing' || (isBloom(p.l.p.role) && Boolean(p.l.p.asset.bloomFile)),
    );
    this.drawDimStems(dim, scene, ctx.getTransform());

    /* 6. ambient occlusion where blooms meet ---------------------------- */
    this.shadeBehindBlooms(poses);

    /* 7 & 8. lit bloom heads + container front photo -------------------- */
    const frontBeforeBlooms = c.kind === 'vase';
    if (frontBeforeBlooms) {
      drawContainer(ctx, c, imgs.front, this.containerScaled);
      this.drawLitBlooms(poses, scene, ctx.getTransform());
    } else {
      this.drawLitBlooms(poses, scene, ctx.getTransform());
      drawContainer(ctx, c, imgs.front, this.containerScaled);
    }

    /* 8.5. decorative animated ribbon on wrap collar -------------------- */
    if (c.kind === 'wrap' && scene.ribbon && this.containerScaled > 0) {
      drawRibbon(ctx, c, scene.ribbon, this.containerScaled, this.time, this.reduced);
    }

    /* 9. soft selection ring (suppressed on export) --------------------- */
    if (!options?.hideSelection && this.selectedUid !== null) {
      const selectedPose = poses.find(
        (p) => p.l.p.uid === this.selectedUid && !p.l.leaving && p.l.s > 0.05,
      );
      if (selectedPose) {
        this.drawSelectionRing(ctx, selectedPose, z, dpr);
      }
    }
  }

  private drawSelectionRing(
    ctx: CanvasRenderingContext2D,
    p: Pose,
    camZoom: number,
    dpr: number,
  ): void {
    const { asset, role, scale } = p.l.p;
    const r =
      role === 'greenery' || role === 'filler'
        ? Math.min(asset.width, asset.height) * scale * p.l.s * 0.34
        : headRadius(asset) * scale * p.l.s * 1.08;
    if (r <= 2) return;

    const invZ = 1 / Math.max(camZoom, 0.05);

    ctx.save();
    // Soft white outer glow ring
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, TAU);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 4.5 * invZ;
    ctx.shadowColor = 'rgba(255, 255, 255, 0.95)';
    ctx.shadowBlur = 8 * dpr;
    ctx.stroke();

    // Crisp dashed forest-green ring
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, TAU);
    ctx.strokeStyle = 'rgba(47, 74, 60, 0.75)';
    ctx.lineWidth = 2.2 * invZ;
    ctx.setLineDash([7 * invZ, 5 * invZ]);
    if (!this.reduced) {
      ctx.lineDashOffset = -(this.time * 10) * invZ;
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawDimStems(list: Pose[], scene: BouquetScene, transform: DOMMatrix): void {
    const layer = this.stemLayer;
    if (layer.width !== this.canvas.width || layer.height !== this.canvas.height) {
      layer.width = this.canvas.width;
      layer.height = this.canvas.height;
    }
    const g = layer.getContext('2d');
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, layer.width, layer.height);
    g.setTransform(transform);

    for (const p of list) {
      this.drawSprite(p.l, p.x, p.y, p.rot, p.l.p.asset.file, g);
    }

    const { container: c, geometry } = scene;
    g.globalCompositeOperation = 'source-atop';
    const shade = g.createRadialGradient(
      geometry.cx,
      geometry.cy,
      geometry.radius * 0.4,
      geometry.cx,
      geometry.cy,
      geometry.radius * 1.15,
    );
    shade.addColorStop(0, 'rgba(10,16,8,0.42)');
    shade.addColorStop(0.65, 'rgba(10,16,8,0.28)');
    shade.addColorStop(1, 'rgba(10,16,8,0)');
    g.fillStyle = shade;
    g.fillRect(-1e4, -1e4, 2e4, 2e4);
    g.globalCompositeOperation = 'source-over';

    const ctx = this.ctx;
    ctx.save();
    ctx.clip(interiorPath(c, this.containerScaled));
    if (c.isSeeThrough) {
      const rim = containerBounds(c, geometry.radius).y1 - geometry.radius * 0.1;
      for (const p of list) {
        if (p.l.p.role !== 'backing') {
          drawStemLine(ctx, p.baseX, p.baseY, -p.x * 0.28, rim, p.l.s);
        }
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(layer, 0, 0);
    ctx.restore();

    const rimY = -(c.binding[1] - c.rimLowest) * this.containerScaled;
    const fade = g.createLinearGradient(0, rimY - geometry.radius * 0.3, 0, rimY);
    fade.addColorStop(0, 'rgba(0,0,0,1)');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalCompositeOperation = 'destination-in';
    g.fillStyle = fade;
    g.fillRect(-1e4, -1e4, 2e4, 2e4);
    g.globalCompositeOperation = 'source-over';

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(layer, 0, 0);
    ctx.restore();
  }

  private shadeBehindBlooms(poses: Pose[]): void {
    const ctx = this.ctx;
    const n = poses.filter((p) => p.l.p.role === 'focal' || p.l.p.role === 'secondary').length;
    const alpha = Math.max(0, Math.min(1, (n - 1) / 7));
    if (alpha <= 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.globalAlpha = alpha;
    const blob = aoBlob();
    for (const p of poses) {
      if (p.l.p.role !== 'focal' && p.l.p.role !== 'secondary') continue;
      const r = headRadius(p.l.p.asset) * p.l.p.scale * p.l.s * 1.45;
      if (r <= 1) continue;
      ctx.drawImage(blob, p.x - r, p.y - r, r * 2, r * 2);
    }
    ctx.restore();
  }

  private drawLitBlooms(poses: Pose[], scene: BouquetScene, transform: DOMMatrix): void {
    const layer = this.bloomLayer;
    if (layer.width !== this.canvas.width || layer.height !== this.canvas.height) {
      layer.width = this.canvas.width;
      layer.height = this.canvas.height;
    }
    const g = layer.getContext('2d');
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, layer.width, layer.height);
    g.setTransform(transform);

    for (const p of poses) {
      if (p.l.p.role !== 'focal' && p.l.p.role !== 'secondary') continue;
      const { bloomFile, file } = p.l.p.asset;
      this.drawSprite(p.l, p.x, p.y, p.rot + p.l.p.bloomSpin, bloomFile ?? file, g);
    }

    const { cx, cy, radius } = scene.geometry;
    g.globalCompositeOperation = 'source-atop';
    const vignette = g.createRadialGradient(
      cx - radius * 0.15,
      cy - radius * 0.2,
      radius * 0.35,
      cx,
      cy,
      radius * 1.25,
    );
    vignette.addColorStop(0, 'rgba(20,10,15,0)');
    vignette.addColorStop(1, 'rgba(20,10,15,0.2)');
    g.fillStyle = vignette;
    g.fillRect(-1e4, -1e4, 2e4, 2e4);

    const sheen = g.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
    sheen.addColorStop(0, 'rgba(255,245,230,0.10)');
    sheen.addColorStop(0.5, 'rgba(255,245,230,0)');
    sheen.addColorStop(1, 'rgba(25,15,25,0.07)');
    g.fillStyle = sheen;
    g.fillRect(-1e4, -1e4, 2e4, 2e4);
    g.globalCompositeOperation = 'source-over';

    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(layer, 0, 0);
    ctx.restore();
  }

  exportPng(maxEdge = 900): string | null {
    if (!this.canvas.width || !this.canvas.height) return null;

    this.draw({ hideSelection: true });
    const dataUrl = cropCanvasToPng(this.canvas, maxEdge);
    this.draw();
    return dataUrl;
  }

  private readonly frame = (now: number): void => {
    this.rafId = null;
    if (this.destroyed || !this.visible) return;
    const dt = Math.min((now - (this.last || now)) / 1000, 1 / 30);
    this.last = now;
    this.time += dt;
    this.step(dt);
    this.draw();
    this.rafId = requestAnimationFrame(this.frame);
  };

  destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;
    this.reducedMotionQuery?.removeEventListener?.('change', this.handleReducedMotionChange);
    this.reducedMotionQuery = null;

    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerCancel);
    this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
  }
}

/* ------------------------------------------------------------- primitives */

export function drawContainer(
  ctx: CanvasRenderingContext2D,
  c: ContainerSpec,
  img: CanvasImageSource | null,
  scale: number,
): void {
  if (!img) return;
  ctx.drawImage(
    img,
    -(c.binding[0] * scale),
    -(c.binding[1] * scale),
    c.width * scale,
    c.height * scale,
  );
}

export function drawRibbon(
  ctx: CanvasRenderingContext2D,
  c: ContainerSpec,
  ribbon: RibbonSpec,
  scale: number,
  time: number,
  reduced: boolean,
): void {
  const w = Math.max((c.right - c.left) * scale, 120);
  const breath = reduced ? 1 : 1 + 0.03 * Math.sin(time * 2.1);
  const knotW = w * 0.072;
  const knotH = w * 0.062;
  const bandHalfW = w * 0.195;
  const bandH = w * 0.036;
  const loopSpan = w * 0.215;
  const loopH = w * 0.098;
  const tailLen = w * 0.44;
  const tailWidth = w * 0.056;

  ctx.save();
  ctx.translate(0, 0);

  // Soft drop shadow behind ribbon onto wrap paper
  ctx.save();
  ctx.shadowColor = 'rgba(22, 8, 12, 0.34)';
  ctx.shadowBlur = w * 0.025;
  ctx.shadowOffsetY = w * 0.012;

  // 1. Curved wrap band hugging the collar
  const bandGrad = ctx.createLinearGradient(-bandHalfW, 0, bandHalfW, 0);
  bandGrad.addColorStop(0, ribbon.shade);
  bandGrad.addColorStop(0.28, ribbon.color);
  bandGrad.addColorStop(0.5, ribbon.velvet ? ribbon.color : ribbon.sheen);
  bandGrad.addColorStop(0.72, ribbon.color);
  bandGrad.addColorStop(1, ribbon.shade);

  ctx.beginPath();
  ctx.moveTo(-bandHalfW, -bandH * 0.55);
  ctx.quadraticCurveTo(0, bandH * 0.35, bandHalfW, -bandH * 0.55);
  ctx.lineTo(bandHalfW * 0.94, bandH * 0.55);
  ctx.quadraticCurveTo(0, bandH * 1.25, -bandHalfW * 0.94, bandH * 0.55);
  ctx.closePath();
  ctx.fillStyle = bandGrad;
  ctx.fill();

  // 2. Flowing animated ribbon tails with V-cut ends
  const drawTail = (dir: -1 | 1, idx: number) => {
    const sway = reduced ? 0 : Math.sin(time * 1.6 + idx * 1.1) * 0.04 * w;
    const flutter = reduced ? 0 : Math.sin(time * 3.3 + idx * 1.7) * 0.015 * w;
    const startX = dir * knotW * 0.25;
    const startY = knotH * 0.2;
    const tipX = dir * w * 0.145 + sway + flutter * 0.5;
    const tipY = tailLen + (idx === 1 ? w * 0.03 : 0);
    const ctrlX = dir * w * 0.11 + sway * 0.7;
    const ctrlY = tailLen * 0.48;
    const halfTip = tailWidth * 0.5;
    const vDepth = tailWidth * 0.48;

    const tailGrad = ctx.createLinearGradient(startX, startY, tipX, tipY);
    tailGrad.addColorStop(0, ribbon.shade);
    tailGrad.addColorStop(0.35, ribbon.color);
    tailGrad.addColorStop(0.72, ribbon.velvet ? ribbon.color : ribbon.sheen);
    tailGrad.addColorStop(1, ribbon.shade);

    ctx.beginPath();
    ctx.moveTo(startX - tailWidth * 0.22, startY);
    ctx.quadraticCurveTo(ctrlX - halfTip, ctrlY, tipX - halfTip + flutter * 0.25, tipY);
    ctx.lineTo(tipX + flutter * 0.15, tipY - vDepth);
    ctx.lineTo(tipX + halfTip + flutter * 0.25, tipY + dir * w * 0.008);
    ctx.quadraticCurveTo(ctrlX + halfTip, ctrlY * 0.92, startX + tailWidth * 0.22, startY);
    ctx.closePath();
    ctx.fillStyle = tailGrad;
    ctx.fill();

    // Crisp specular edge
    ctx.strokeStyle = ribbon.velvet ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.22)';
    ctx.lineWidth = Math.max(1, w * 0.003);
    ctx.stroke();
  };

  drawTail(-1, 0);
  drawTail(1, 1);

  // 3. Left & right bow loops with subtle breathing motion
  ctx.save();
  ctx.scale(breath, breath);
  const drawLoop = (dir: -1 | 1) => {
    const loopGrad = ctx.createLinearGradient(0, -loopH, dir * loopSpan, loopH);
    loopGrad.addColorStop(0, ribbon.shade);
    loopGrad.addColorStop(0.42, ribbon.color);
    loopGrad.addColorStop(0.7, ribbon.velvet ? ribbon.color : ribbon.sheen);
    loopGrad.addColorStop(1, ribbon.shade);

    ctx.beginPath();
    ctx.moveTo(0, -knotH * 0.15);
    ctx.bezierCurveTo(
      dir * loopSpan * 0.45,
      -loopH * 1.15,
      dir * loopSpan * 1.06,
      -loopH * 0.72,
      dir * loopSpan,
      0,
    );
    ctx.bezierCurveTo(
      dir * loopSpan * 1.04,
      loopH * 0.76,
      dir * loopSpan * 0.42,
      loopH * 0.95,
      0,
      knotH * 0.22,
    );
    ctx.closePath();
    ctx.fillStyle = loopGrad;
    ctx.fill();

    // Inner pleat shadow fold
    ctx.beginPath();
    ctx.moveTo(dir * knotW * 0.35, 0);
    ctx.quadraticCurveTo(
      dir * loopSpan * 0.56,
      -loopH * 0.22,
      dir * loopSpan * 0.78,
      0,
    );
    ctx.quadraticCurveTo(
      dir * loopSpan * 0.54,
      loopH * 0.22,
      dir * knotW * 0.35,
      knotH * 0.08,
    );
    ctx.closePath();
    ctx.fillStyle = 'rgba(18, 4, 8, 0.22)';
    ctx.fill();
  };

  drawLoop(-1);
  drawLoop(1);
  ctx.restore();

  // 4. Center rounded knot
  const knotGrad = ctx.createLinearGradient(-knotW * 0.5, -knotH * 0.5, knotW * 0.5, knotH * 0.5);
  knotGrad.addColorStop(0, ribbon.velvet ? ribbon.color : ribbon.sheen);
  knotGrad.addColorStop(0.45, ribbon.color);
  knotGrad.addColorStop(1, ribbon.shade);

  const rx = -knotW * 0.5;
  const ry = -knotH * 0.5;
  const rad = knotW * 0.34;
  ctx.beginPath();
  ctx.roundRect(rx, ry, knotW, knotH, rad);
  ctx.fillStyle = knotGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = Math.max(1, w * 0.003);
  ctx.stroke();

  ctx.restore();
  ctx.restore();
}

export function interiorPath(c: ContainerSpec, scale: number): Path2D {
  const p = new Path2D();
  c.interior.forEach(([x, y], i) => {
    const px = (x - c.binding[0]) * scale;
    const py = (y - c.binding[1]) * scale;
    if (i === 0) p.moveTo(px, py);
    else p.lineTo(px, py);
  });
  p.closePath();
  return p;
}

export function drawFloorShadow(ctx: CanvasRenderingContext2D, c: ContainerSpec, scale: number): void {
  const x = ((c.left + c.right) / 2 - c.binding[0]) * scale;
  const y = (c.bottom - c.binding[1]) * scale;
  const r = ((c.right - c.left) / 2) * scale * 1.24;
  ctx.save();
  ctx.translate(x + 8 * scale, y);
  ctx.scale(1.12, 0.12);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, 'rgba(34,34,34,0.28)');
  g.addColorStop(0.55, 'rgba(34,34,34,0.12)');
  g.addColorStop(1, 'rgba(34,34,34,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();
}

export function bakeWallShadow(img: HTMLImageElement): HTMLCanvasElement {
  const pad = 140;
  const c = document.createElement('canvas');
  c.width = img.width + pad * 2;
  c.height = img.height + pad * 2;
  const g = c.getContext('2d');
  if (g) {
    g.shadowColor = 'rgba(34,34,34,0.20)';
    g.shadowBlur = 64;
    g.shadowOffsetX = c.width + 38;
    g.shadowOffsetY = 44;
    g.drawImage(img, pad - c.width, pad);
  }
  return c;
}

export function drawWallShadow(
  ctx: CanvasRenderingContext2D,
  c: ContainerSpec,
  img: HTMLCanvasElement | null,
  scale: number,
): void {
  if (!img) return;
  ctx.drawImage(
    img,
    -(c.binding[0] + 140) * scale,
    -(c.binding[1] + 140) * scale,
    img.width * scale,
    img.height * scale,
  );
}

export function bakeLiftShadow(img: HTMLImageElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d');
  if (g) {
    g.shadowColor = 'rgba(45,25,10,0.26)';
    g.shadowBlur = 20;
    g.shadowOffsetY = -7;
    g.drawImage(img, 0, 0);
  }
  return c;
}

export function drawStemLine(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  alpha: number,
): void {
  if (alpha < 0.05) return;
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, '#4f6d36');
  g.addColorStop(1, '#3c5528');
  ctx.strokeStyle = g;
  ctx.lineCap = 'round';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo((x0 + x1) / 2 + (x0 - x1) * 0.12, (y0 + y1) / 2, x1, y1 - 4);
  ctx.stroke();
}

let cachedAoBlob: HTMLCanvasElement | null = null;
export function aoBlob(): HTMLCanvasElement {
  if (cachedAoBlob) return cachedAoBlob;
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const g = c.getContext('2d');
  if (g) {
    const r = g.createRadialGradient(s / 2, s / 2, s * 0.2, s / 2, s / 2, s / 2);
    r.addColorStop(0, 'rgba(14,12,8,0.42)');
    r.addColorStop(0.7, 'rgba(14,12,8,0.26)');
    r.addColorStop(1, 'rgba(14,12,8,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, s, s);
  }
  cachedAoBlob = c;
  return cachedAoBlob;
}

function cropCanvasToPng(canvas: HTMLCanvasElement, maxEdge = 900): string | null {
  if (!canvas.width || !canvas.height) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  let box: { x0: number; y0: number; x1: number; y1: number } | null = null;
  try {
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let x0 = canvas.width;
    let y0 = canvas.height;
    let x1 = 0;
    let y1 = 0;
    const W = canvas.width;
    for (let y = 0; y < canvas.height; y += 2) {
      for (let x = 0; x < W; x += 2) {
        if (data[(y * W + x) * 4 + 3] < 24) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    if (x1 > x0 && y1 > y0) box = { x0, y0, x1, y1 };
  } catch {
    box = null;
  }

  const margin = 12;
  const src = box
    ? {
        x: Math.max(0, box.x0 - margin),
        y: Math.max(0, box.y0 - margin),
        w: Math.min(canvas.width, box.x1 + margin) - Math.max(0, box.x0 - margin),
        h: Math.min(canvas.height, box.y1 + margin) - Math.max(0, box.y0 - margin),
      }
    : { x: 0, y: 0, w: canvas.width, h: canvas.height };

  const fit = Math.min(1, maxEdge / Math.max(src.w, src.h, 1));
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(src.w * fit));
  out.height = Math.max(1, Math.round(src.h * fit));
  const outCtx = out.getContext('2d');
  if (!outCtx) return null;
  outCtx.drawImage(canvas, src.x, src.y, src.w, src.h, 0, 0, out.width, out.height);
  try {
    return out.toDataURL('image/png');
  } catch {
    return null;
  }
}
