import type { PickItem } from '../engine/types';

export interface ShareableBouquetState {
  picks: PickItem[];
  paper: string;
  holder: string;
  ribbon?: string;
  autoGreenery: boolean;
  seed: number;
  note?: string;
}

type EncodedPick = string | [string, number, number, number];

interface EncodedPayload {
  p: EncodedPick[];
  w: string;
  h?: string;
  b?: string;
  v?: string | null;
  g: 0 | 1;
  r: number;
  n?: string;
}

function round(n: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

function encodePick(pick: PickItem): EncodedPick {
  const dx = pick.dx ? round(pick.dx, 1) : 0;
  const dy = pick.dy ? round(pick.dy, 1) : 0;
  const spin = pick.spin ? round(pick.spin, 3) : 0;
  if (dx === 0 && dy === 0 && spin === 0) return pick.product;
  return [pick.product, dx, dy, spin];
}

function decodePick(entry: unknown, index: number): PickItem | null {
  if (typeof entry === 'string' && entry.length > 0) {
    return { uid: index + 1, product: entry };
  }
  if (
    Array.isArray(entry) &&
    typeof entry[0] === 'string' &&
    entry[0].length > 0
  ) {
    const item: PickItem = { uid: index + 1, product: entry[0] };
    if (typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] !== 0) {
      item.dx = entry[1];
    }
    if (typeof entry[2] === 'number' && Number.isFinite(entry[2]) && entry[2] !== 0) {
      item.dy = entry[2];
    }
    if (typeof entry[3] === 'number' && Number.isFinite(entry[3]) && entry[3] !== 0) {
      item.spin = entry[3];
    }
    return item;
  }
  return null;
}

export function encodeBouquetState(state: ShareableBouquetState): string {
  const payload: EncodedPayload = {
    p: state.picks.map(encodePick),
    w: state.paper,
    h: state.holder,
    b: state.ribbon ?? 'ribbon_wine',
    g: state.autoGreenery ? 1 : 0,
    r: state.seed,
  };
  if (state.note && state.note.trim()) {
    payload.n = state.note.slice(0, 200);
  }

  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const NON_SHARE_HASHES = new Set([
  'tu-van',
  'bo-co-san',
  'thiet-ke',
  've-en',
  'dat-hang',
]);

export function decodeBouquetState(str: string): ShareableBouquetState | null {
  if (!str || typeof str !== 'string') return null;
  if (str.startsWith('/') || NON_SHARE_HASHES.has(str)) return null;
  try {
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
    const bin = atob(b64 + pad);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<EncodedPayload>;

    if (!Array.isArray(parsed.p) || !Number.isFinite(parsed.r)) return null;

    const picks: PickItem[] = [];
    for (let i = 0; i < parsed.p.length; i++) {
      const decoded = decodePick(parsed.p[i], i);
      if (!decoded) return null;
      picks.push(decoded);
    }

    const paper = typeof parsed.w === 'string' && parsed.w ? parsed.w : 'wrap_blush';
    const holder =
      typeof parsed.h === 'string' && parsed.h
        ? parsed.h
        : typeof parsed.v === 'string' && parsed.v
          ? parsed.v
          : paper;
    const ribbon =
      typeof parsed.b === 'string' && parsed.b ? parsed.b : 'ribbon_wine';

    return {
      picks,
      paper,
      holder,
      ribbon,
      autoGreenery: parsed.g === 1,
      seed: parsed.r as number,
      note: typeof parsed.n === 'string' ? parsed.n.slice(0, 200) : '',
    };
  } catch {
    return null;
  }
}

export function canvasPreviewPng(
  canvas: HTMLCanvasElement,
  maxEdge = 900,
): string | null {
  if (!canvas?.width || !canvas?.height) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  let box: { x0: number; y0: number; x1: number; y1: number } | null = null;
  try {
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let x0 = canvas.width;
    let y0 = canvas.height;
    let x1 = 0;
    let y1 = 0;
    const width = canvas.width;
    for (let y = 0; y < canvas.height; y += 2) {
      for (let x = 0; x < width; x += 2) {
        if (data[(y * width + x) * 4 + 3] < 24) continue;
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

  const fit = Math.min(1, maxEdge / Math.max(src.w, src.h));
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
