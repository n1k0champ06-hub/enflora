import type {
  CatalogProduct,
  ContainerSpec,
  FlowerRole,
  PickItem,
  StemAsset,
} from '../engine/types';
import {
  PRESETS_VI,
  RIBBON_META,
  RIBBON_OPTIONS,
  SIZE_TIERS,
  VASE_META,
  WRAP_META,
  sizeForCount,
  toVndPrice,
  vnd,
  type BouquetPreset,
  type RibbonMeta,
  type SharedBouquetPricing,
  type SizeTier,
} from './sharedCatalog';

export {
  PRESETS_VI,
  RIBBON_META,
  RIBBON_OPTIONS,
  SIZE_TIERS,
  VASE_META,
  WRAP_META,
  sizeForCount,
  vnd,
  type BouquetPreset,
  type RibbonMeta,
  type SizeTier,
};

export const ASSET_ROOT = '/assets/';

export const ROLE_LABELS = {
  focal: 'Hoa chính',
  secondary: 'Hoa phụ',
  filler: 'Hoa điểm',
  greenery: 'Lá xanh',
} as const;

export const VARIETY_VI: Record<string, string> = {
  rose: 'Hoa hồng',
  peony: 'Mẫu đơn',
  ranunculus: 'Mao lương',
  dahlia: 'Thược dược',
  sunflower: 'Hướng dương',
  hydrangea: 'Cẩm tú cầu',
  tulip: 'Tulip',
  lily: 'Hoa ly',
  anemone: 'Anemone',
  protea: 'Protea hoàng đế',
  gerbera: 'Đồng tiền',
  poppy: 'Hoa Poppy',
  carnation: 'Cẩm chướng',
  lisianthus: 'Cát tường',
  alstroemeria: 'Thủy tiên Peru',
  chrysanthemum: 'Hoa cúc',
  snapdragon: 'Mõm sói',
  delphinium: 'Phi yến',
  cosmos: 'Sao nhái',
  iris: 'Diên vĩ',
  freesia: 'Lan Nam Phi',
  sweetpea: 'Đậu thơm',
  hyacinth: 'Dạ lan hương',
  narcissus: 'Thủy tiên',
  gypsophila: 'Hoa baby',
  waxflower: 'Thanh liễu',
  craspedia: 'Cúc nút áo',
  eryngium: 'Hoa kế xanh',
  statice: 'Hoa sao',
  lavender: 'Oải hương',
  forgetmenot: 'Lưu ly',
  orchid: 'Hoa lan',
  stock: 'Hoa Stock',
  amaryllis: 'Lan huệ',
  calla: 'Loa kèn Calla',
  gardenrose: 'Hồng vườn',
  sprayrose: 'Hồng chùm',
  gladiolus: 'Lay ơn',
  scabiosa: 'Scabiosa',
  sweetwilliam: 'Cẩm chướng chùm',
  ilex: 'Quả đông thanh',
  skimmia: 'Skimmia',
  hypericum: 'Quả Hypericum',
  queenanneslace: 'Hoa ren trắng',
  solidago: 'Hoàng anh',
  astilbe: 'Astilbe',
  eucalyptus: 'Lá bạch đàn',
  seededeucalyptus: 'Bạch đàn hạt',
  ruscus: 'Lá Ruscus',
  fern: 'Lá dương xỉ',
  olive: 'Cành ô liu',
  pittosporum: 'Lá hải đồng',
  pine: 'Cành thông',
  salal: 'Lá Salal',
  asparagusfern: 'Lá măng tây',
  ivy: 'Lá thường xuân',
  pistache: 'Lá hồ trăn',
  myrtle: 'Cành sim thơm',
  monstera: 'Lá Monstera',
  aspidistra: 'Lá tỏi rừng',
  beargrass: 'Cỏ gấu',
  silverdollar: 'Bạch đàn lá tròn',
  willoweucalyptus: 'Bạch đàn lá liễu',
  dustymiller: 'Lá bạc',
  bupleurum: 'Lá Bupleurum',
  laurel: 'Lá nguyệt quế',
};

export const COLOUR_VI: Record<string, string> = {
  red: 'Đỏ',
  blush: 'Hồng phấn',
  white: 'Trắng',
  peach: 'Cam đào',
  pink: 'Hồng',
  coral: 'San hô',
  orange: 'Cam',
  burgundy: 'Đỏ rượu',
  yellow: 'Vàng',
  blue: 'Xanh dương',
  purple: 'Tím',
  lilac: 'Tím nhạt',
  bronze: 'Nâu đồng',
  green: 'Xanh lá',
};

const NAME_VI_OVERRIDES: Record<string, string> = {
  'rose:blush': 'Hoa hồng phấn',
  'rose:pink': 'Hoa hồng cánh sen',
  'gardenrose:blush': 'Hồng vườn phấn',
  'sprayrose:pink': 'Hồng chùm phấn',
  'sunflower:yellow': 'Hướng dương',
  'protea:pink': 'Protea hoàng đế',
  'eryngium:blue': 'Hoa kế xanh',
  'queenanneslace:white': 'Hoa ren trắng',
  'forgetmenot:blue': 'Lưu ly xanh',
  'hydrangea:blue': 'Cẩm tú cầu xanh',
  'delphinium:blue': 'Phi yến xanh',
  'hyacinth:blue': 'Dạ lan hương xanh',
  'iris:blue': 'Diên vĩ xanh',
};

const GREENERY_VARIETIES = [
  'eucalyptus',
  'seededeucalyptus',
  'ruscus',
  'fern',
  'olive',
  'pittosporum',
] as const;

interface RawCatalogItem {
  key: string;
  variety: string;
  colour: string;
  name: string;
  role: Exclude<FlowerRole, 'backing'>;
  price: number;
  stock: number;
}

export type BouquetPricing = SharedBouquetPricing;

export interface LoadedBouquetData {
  products: CatalogProduct[];
  productsByKey: Map<string, CatalogProduct>;
  containers: ContainerSpec[];
  containersById: Map<string, ContainerSpec>;
  greeneryPool: StemAsset[];
  lexicons: unknown;
}

export function vnNorm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase();
}

export function calculatePricing(
  picks: PickItem[],
  productsByKey: Map<string, CatalogProduct>,
  holderId: string,
  ribbonId = 'none',
): BouquetPricing {
  const size = sizeForCount(picks.length);
  let stemsTotal = 0;
  for (const pick of picks) {
    stemsTotal += productsByKey.get(pick.product)?.priceVnd ?? 0;
  }
  const hasStems = picks.length > 0;
  const basePrice = hasStems ? size.basePriceVnd : 0;
  const vasePrice = hasStems ? (VASE_META[holderId]?.priceVnd ?? 0) : 0;
  const isWrap = holderId.startsWith('wrap_');
  const ribbonPrice =
    hasStems && isWrap && ribbonId !== 'none'
      ? (RIBBON_META[ribbonId]?.priceVnd ?? 0)
      : 0;
  return {
    size,
    basePrice,
    stemsTotal,
    vasePrice,
    ribbonPrice,
    total: basePrice + stemsTotal + vasePrice + ribbonPrice,
  };
}

function buildNameVi(
  item: RawCatalogItem,
  varietyVi: string,
  colourVi: string,
): string {
  const override = NAME_VI_OVERRIDES[item.key];
  if (override) return override;
  if (item.role === 'greenery') return varietyVi;
  const colourLower = colourVi.toLowerCase();
  if (vnNorm(varietyVi).includes(vnNorm(colourLower))) return varietyVi;
  return `${varietyVi} ${colourLower}`;
}

export async function loadBouquetData(): Promise<LoadedBouquetData> {
  const [rawCatalog, rawStems, rawContainers, lexicons] = await Promise.all([
    fetch(`${ASSET_ROOT}catalog.json`).then((r) => {
      if (!r.ok) throw new Error(`Failed to load catalog.json (${r.status})`);
      return r.json() as Promise<RawCatalogItem[]>;
    }),
    fetch(`${ASSET_ROOT}stems.generated.json`).then((r) => {
      if (!r.ok) throw new Error(`Failed to load stems.generated.json (${r.status})`);
      return r.json() as Promise<StemAsset[]>;
    }),
    fetch(`${ASSET_ROOT}containers.json`).then((r) => {
      if (!r.ok) throw new Error(`Failed to load containers.json (${r.status})`);
      return r.json() as Promise<ContainerSpec[]>;
    }),
    fetch(`${ASSET_ROOT}describe-lexicons.json`)
      .then((r) => (r.ok ? (r.json() as Promise<unknown>) : null))
      .catch(() => null),
  ]);

  const stemsByKey = new Map<string, StemAsset[]>();
  for (const stem of rawStems) {
    const k = `${stem.variety}:${stem.colour}`;
    const list = stemsByKey.get(k);
    if (list) list.push(stem);
    else stemsByKey.set(k, [stem]);
  }

  const products: CatalogProduct[] = [];
  for (const item of rawCatalog) {
    const views = stemsByKey.get(item.key) ?? [];
    if (views.length === 0) continue;
    const varietyVi = VARIETY_VI[item.variety] ?? item.name;
    const colourVi = COLOUR_VI[item.colour] ?? item.colour;
    const nameVi = buildNameVi(item, varietyVi, colourVi);
    products.push({
      key: item.key,
      variety: item.variety,
      colour: item.colour,
      name: item.name,
      nameVi,
      varietyVi,
      colourVi,
      role: item.role,
      priceVnd: toVndPrice(item.price),
      stock: item.stock,
      hex: views[0].hex,
      thumb: `${ASSET_ROOT}${views[0].thumbFile}`,
      views,
    });
  }

  const productsByKey = new Map<string, CatalogProduct>(
    products.map((p) => [p.key, p]),
  );

  const containersById = new Map<string, ContainerSpec>(
    rawContainers.map((c) => [c.id, c]),
  );

  const greeneryPool: StemAsset[] = GREENERY_VARIETIES.flatMap(
    (v) => stemsByKey.get(`${v}:green`) ?? [],
  );

  return {
    products,
    productsByKey,
    containers: rawContainers,
    containersById,
    greeneryPool,
    lexicons,
  };
}
