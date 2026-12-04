export type SharedFlowerRole = 'focal' | 'secondary' | 'filler' | 'greenery' | 'backing'

export type OrderItemSpec =
  | {
      kind: 'preset'
      presetId: string
      holder: string
      ribbon: string
    }
  | {
      kind: 'custom'
      picks: string[]
      holder: string
      ribbon: string
    }

export const SIZE_TIERS = [
  { id: 'petite', nameVi: 'Bó nhỏ', cap: 9, basePriceVnd: 50000 },
  { id: 'classic', nameVi: 'Tiêu chuẩn', cap: 15, basePriceVnd: 70000 },
  { id: 'grand', nameVi: 'Bó lớn', cap: 25, basePriceVnd: 100000 },
] as const

export type SizeTier = (typeof SIZE_TIERS)[number]
export const MAX_BOUQUET_PICKS = SIZE_TIERS[SIZE_TIERS.length - 1].cap

export const WRAP_META: Record<string, { nameVi: string; swatch: string }> = {
  wrap_kraft: { nameVi: 'Giấy Kraft', swatch: '#C6A37C' },
  wrap_blush: { nameVi: 'Hồng phấn', swatch: '#E9C5C8' },
  wrap_ivory: { nameVi: 'Trắng ngà', swatch: '#EFE7D8' },
  wrap_charcoal: { nameVi: 'Xám than', swatch: '#3C4043' },
  wrap_white: { nameVi: 'Trắng tinh', swatch: '#F7F6F2' },
  wrap_sage: { nameVi: 'Xanh xô thơm', swatch: '#9EB39F' },
  wrap_lilac: { nameVi: 'Tím oải hương', swatch: '#C9B9D8' },
  wrap_butter: { nameVi: 'Vàng bơ', swatch: '#F1DF9F' },
  wrap_burgundy: { nameVi: 'Đỏ rượu', swatch: '#6F2633' },
  wrap_newsprint: { nameVi: 'Giấy báo cổ điển', swatch: '#DDD5C5' },
}

export const VASE_META: Record<
  string,
  { nameVi: string; priceVnd: number; swatch: string }
> = {
  vase_glass: { nameVi: 'Bình thủy tinh trong', priceVnd: 120000, swatch: '#DCE7EC' },
  vase_ribbed: { nameVi: 'Bình thủy tinh sọc', priceVnd: 140000, swatch: '#D3DFE3' },
  vase_amber: { nameVi: 'Bình thủy tinh hổ phách', priceVnd: 160000, swatch: '#B87434' },
  vase_terracotta: { nameVi: 'Bình gốm đất nung', priceVnd: 160000, swatch: '#C47555' },
  vase_white: { nameVi: 'Bình sứ trắng', priceVnd: 160000, swatch: '#F2EFEA' },
  vase_stoneware: { nameVi: 'Bình gốm mộc', priceVnd: 180000, swatch: '#C8BFB2' },
  vase_black: { nameVi: 'Bình sứ đen mờ', priceVnd: 180000, swatch: '#2D2E30' },
  vase_blush: { nameVi: 'Bình sứ hồng phấn', priceVnd: 190000, swatch: '#E4C4C6' },
}

export const VALID_WRAPS = Object.keys(WRAP_META)
export const VALID_VASES = Object.keys(VASE_META)
export const VALID_HOLDERS = [...VALID_WRAPS, ...VALID_VASES]

export interface RibbonMeta {
  id: string
  nameVi: string
  color: string
  shade: string
  sheen: string
  priceVnd: number
  velvet?: boolean
}

export const RIBBON_OPTIONS: RibbonMeta[] = [
  {
    id: 'none',
    nameVi: 'Không thắt nơ',
    color: '#E3D6BF',
    shade: '#CBBCA2',
    sheen: '#F5EFE3',
    priceVnd: 0,
  },
  {
    id: 'ribbon_wine',
    nameVi: 'Nơ lụa đỏ rượu',
    color: '#933B5B',
    shade: '#560417',
    sheen: '#C46888',
    priceVnd: 20000,
  },
  {
    id: 'ribbon_rose',
    nameVi: 'Nơ lụa hồng đất',
    color: '#B5728A',
    shade: '#7E4459',
    sheen: '#DCA7BA',
    priceVnd: 20000,
  },
  {
    id: 'ribbon_cream',
    nameVi: 'Nơ lụa kem ngà',
    color: '#E3D6BF',
    shade: '#B8A68B',
    sheen: '#FAF5EB',
    priceVnd: 15000,
  },
  {
    id: 'ribbon_sage',
    nameVi: 'Nơ ruy-băng xanh rêu',
    color: '#AABAAE',
    shade: '#748779',
    sheen: '#D5E2D8',
    priceVnd: 15000,
  },
  {
    id: 'ribbon_gold',
    nameVi: 'Nơ satin vàng đồng',
    color: '#B89B5E',
    shade: '#836A34',
    sheen: '#E5CE9A',
    priceVnd: 25000,
  },
  {
    id: 'ribbon_velvet',
    nameVi: 'Nơ nhung rượu vang',
    color: '#560417',
    shade: '#2D010B',
    sheen: '#8E2A42',
    priceVnd: 30000,
    velvet: true,
  },
]

export const RIBBON_META: Record<string, RibbonMeta> = Object.fromEntries(
  RIBBON_OPTIONS.map((r) => [r.id, r]),
)

export const VALID_RIBBONS = RIBBON_OPTIONS.map((r) => r.id)

export interface BouquetPreset {
  id: string
  nameVi: string
  noteVi: string
  holder: string
  ribbon: string
  picks: string[]
  seed: number
  priceHintVnd?: number
  tags: {
    occasions: string[]
    flowerTypes: string[]
    colors: string[]
  }
}

export const PRESETS_VI: BouquetPreset[] = [
  {
    id: 'hong-phan-lang-man',
    nameVi: 'Hồng phấn lãng mạn',
    noteVi: 'Mẫu đơn hồng, tulip phấn, hồng vườn và cát tường trắng',
    holder: 'wrap_blush',
    ribbon: 'ribbon_rose',
    seed: 4242,
    priceHintVnd: 615000,
    tags: {
      occasions: ['Sinh nhật', 'Kỷ niệm / Tình yêu', 'Cưới hỏi', 'Cảm ơn'],
      flowerTypes: ['Hoa hồng', 'Hoa tulip', 'Mix nhiều loại'],
      colors: ['Hồng pastel', 'Nhiều màu'],
    },
    picks: [
      'peony:pink',
      'peony:pink',
      'gardenrose:blush',
      'rose:blush',
      'rose:blush',
      'tulip:pink',
      'tulip:pink',
      'tulip:pink',
      'lisianthus:white',
      'lisianthus:white',
      'snapdragon:pink',
      'gypsophila:white',
    ],
  },
  {
    id: 'trang-nga-thanh-lich',
    nameVi: 'Trắng ngà thanh lịch',
    noteVi: 'Cẩm tú cầu trắng, mẫu đơn trắng, hồng trắng và mao lương',
    holder: 'wrap_ivory',
    ribbon: 'ribbon_cream',
    seed: 1824,
    priceHintVnd: 685000,
    tags: {
      occasions: ['Cưới hỏi', 'Cảm ơn', 'Kỷ niệm / Tình yêu', 'Dịp khác'],
      flowerTypes: ['Cẩm tú cầu', 'Hoa hồng', 'Hoa lan', 'Mix nhiều loại'],
      colors: ['Trắng'],
    },
    picks: [
      'hydrangea:white',
      'peony:white',
      'peony:white',
      'rose:white',
      'rose:white',
      'rose:white',
      'ranunculus:white',
      'ranunculus:white',
      'calla:white',
      'anemone:white',
      'lisianthus:white',
      'orchid:white',
    ],
  },
  {
    id: 'nang-ha-ruc-ro',
    nameVi: 'Nắng hạ rực rỡ',
    noteVi: 'Hướng dương, mao lương cam, tulip vàng và hồng cam đào',
    holder: 'wrap_kraft',
    ribbon: 'ribbon_gold',
    seed: 7319,
    priceHintVnd: 455000,
    tags: {
      occasions: ['Chúc mừng / Tốt nghiệp', 'Khai trương', 'Sinh nhật', 'Dịp khác'],
      flowerTypes: ['Hướng dương', 'Hoa tulip', 'Hoa hồng', 'Mix nhiều loại'],
      colors: ['Vàng / Cam', 'Nhiều màu'],
    },
    picks: [
      'sunflower:yellow',
      'sunflower:yellow',
      'rose:peach',
      'rose:peach',
      'rose:yellow',
      'ranunculus:orange',
      'ranunculus:yellow',
      'tulip:yellow',
      'tulip:orange',
      'freesia:yellow',
      'craspedia:yellow',
      'alstroemeria:orange',
    ],
  },
  {
    id: 'do-ruou-quyen-ru',
    nameVi: 'Đỏ rượu quyến rũ',
    noteVi: 'Hồng đỏ nhung, thược dược đỏ rượu, mao lương đỏ và quả mọng',
    holder: 'wrap_charcoal',
    ribbon: 'ribbon_wine',
    seed: 9051,
    priceHintVnd: 545000,
    tags: {
      occasions: ['Kỷ niệm / Tình yêu', 'Khai trương', 'Sinh nhật'],
      flowerTypes: ['Hoa hồng', 'Hoa tulip', 'Mix nhiều loại'],
      colors: ['Đỏ'],
    },
    picks: [
      'rose:red',
      'rose:red',
      'rose:red',
      'rose:red',
      'dahlia:burgundy',
      'dahlia:burgundy',
      'ranunculus:red',
      'ranunculus:red',
      'anemone:red',
      'tulip:red',
      'hypericum:red',
      'skimmia:red',
    ],
  },
  {
    id: 'sac-tim-mong-mo',
    nameVi: 'Sắc tím mộng mơ',
    noteVi: 'Hồng tím lilac, cát tường tím, tulip tím và oải hương thơm dịu',
    holder: 'wrap_lilac',
    ribbon: 'ribbon_rose',
    seed: 3108,
    priceHintVnd: 325000,
    tags: {
      occasions: ['Sinh nhật', 'Cảm ơn', 'Chúc mừng / Tốt nghiệp', 'Dịp khác'],
      flowerTypes: ['Hoa hồng', 'Hoa tulip', 'Mix nhiều loại'],
      colors: ['Tím'],
    },
    picks: [
      'rose:lilac',
      'rose:lilac',
      'lisianthus:purple',
      'tulip:purple',
      'tulip:purple',
      'anemone:purple',
      'lavender:purple',
      'lavender:purple',
      'eucalyptus:green',
    ],
  },
  {
    id: 'gio-xanh-binh-yen',
    nameVi: 'Gió xanh bình yên',
    noteVi: 'Cẩm tú cầu xanh, hồng trắng, hoa lưu ly xanh và cành ô liu',
    holder: 'wrap_sage',
    ribbon: 'ribbon_sage',
    seed: 6412,
    priceHintVnd: 365000,
    tags: {
      occasions: ['Cảm ơn', 'Sinh nhật', 'Chúc mừng / Tốt nghiệp', 'Dịp khác'],
      flowerTypes: ['Cẩm tú cầu', 'Hoa hồng', 'Mix nhiều loại'],
      colors: ['Xanh pastel', 'Trắng'],
    },
    picks: [
      'hydrangea:blue',
      'rose:white',
      'rose:white',
      'lisianthus:white',
      'forgetmenot:blue',
      'forgetmenot:blue',
      'anemone:white',
      'olive:green',
    ],
  },
]

export const PRESETS_BY_ID: Record<string, BouquetPreset> = Object.fromEntries(
  PRESETS_VI.map((p) => [p.id, p]),
)

export function toVndPrice(gbpPrice: number): number {
  const rounded = Math.round((gbpPrice * 11000) / 5000) * 5000
  return Math.max(15000, rounded)
}

export interface CatalogRule {
  key: string
  role: Exclude<SharedFlowerRole, 'backing'>
  priceVnd: number
  stock: number
}

const RAW_CATALOG_RULES: ReadonlyArray<
  readonly [string, Exclude<SharedFlowerRole, 'backing'>, number, number]
> = [
  ['rose:red', 'focal', 3.5, 40],
  ['rose:blush', 'focal', 3.5, 30],
  ['rose:white', 'focal', 3.5, 24],
  ['rose:peach', 'focal', 4, 18],
  ['rose:pink', 'focal', 3.5, 24],
  ['peony:pink', 'focal', 6, 12],
  ['peony:white', 'focal', 6, 8],
  ['peony:coral', 'focal', 7, 6],
  ['ranunculus:pink', 'focal', 3, 20],
  ['ranunculus:orange', 'focal', 3, 16],
  ['ranunculus:white', 'focal', 3, 14],
  ['dahlia:burgundy', 'focal', 3.5, 10],
  ['dahlia:peach', 'focal', 3.5, 10],
  ['dahlia:pink', 'focal', 3.5, 10],
  ['sunflower:yellow', 'focal', 2.5, 15],
  ['hydrangea:blue', 'focal', 6, 6],
  ['hydrangea:white', 'focal', 6, 6],
  ['tulip:red', 'focal', 2, 50],
  ['tulip:pink', 'focal', 2, 50],
  ['tulip:yellow', 'focal', 2, 40],
  ['tulip:white', 'focal', 2, 30],
  ['lily:white', 'focal', 5, 9],
  ['lily:pink', 'focal', 5, 9],
  ['anemone:white', 'focal', 2.5, 14],
  ['protea:pink', 'focal', 9, 4],
  ['gerbera:orange', 'focal', 2, 20],
  ['poppy:red', 'focal', 3, 12],
  ['carnation:pink', 'secondary', 2, 30],
  ['carnation:red', 'secondary', 2, 30],
  ['carnation:white', 'secondary', 2, 30],
  ['lisianthus:purple', 'secondary', 3.5, 15],
  ['lisianthus:white', 'secondary', 3.5, 15],
  ['alstroemeria:pink', 'secondary', 2, 25],
  ['chrysanthemum:white', 'focal', 2, 25],
  ['snapdragon:pink', 'secondary', 3, 15],
  ['delphinium:blue', 'secondary', 3.5, 10],
  ['cosmos:pink', 'secondary', 1.5, 20],
  ['iris:blue', 'secondary', 2.5, 18],
  ['freesia:yellow', 'secondary', 2, 20],
  ['sweetpea:lilac', 'secondary', 2, 15],
  ['hyacinth:blue', 'secondary', 2.5, 12],
  ['narcissus:yellow', 'secondary', 1.5, 20],
  ['gypsophila:white', 'filler', 1.5, 30],
  ['waxflower:pink', 'filler', 2, 20],
  ['craspedia:yellow', 'filler', 2, 20],
  ['eryngium:blue', 'filler', 3, 12],
  ['statice:purple', 'filler', 1.5, 20],
  ['lavender:purple', 'filler', 1.5, 25],
  ['forgetmenot:blue', 'filler', 2, 15],
  ['orchid:white', 'secondary', 6, 8],
  ['stock:lilac', 'secondary', 3, 15],
  ['amaryllis:red', 'focal', 8, 8],
  ['amaryllis:white', 'focal', 8, 8],
  ['calla:white', 'focal', 5, 12],
  ['gardenrose:blush', 'focal', 6.5, 12],
  ['rose:yellow', 'focal', 3.5, 24],
  ['rose:lilac', 'focal', 4, 18],
  ['gerbera:pink', 'focal', 2, 20],
  ['gerbera:red', 'focal', 2, 20],
  ['gerbera:yellow', 'focal', 2, 20],
  ['chrysanthemum:yellow', 'focal', 2, 20],
  ['chrysanthemum:bronze', 'focal', 2, 20],
  ['anemone:red', 'focal', 2.5, 14],
  ['anemone:blue', 'focal', 2.5, 14],
  ['anemone:purple', 'focal', 2.5, 14],
  ['lily:orange', 'focal', 5, 9],
  ['tulip:purple', 'focal', 2, 30],
  ['tulip:orange', 'focal', 2, 30],
  ['hydrangea:pink', 'focal', 6, 6],
  ['ranunculus:red', 'focal', 3, 14],
  ['ranunculus:yellow', 'focal', 3, 14],
  ['sprayrose:pink', 'secondary', 3.5, 20],
  ['gladiolus:pink', 'secondary', 3, 15],
  ['alstroemeria:white', 'secondary', 2, 25],
  ['alstroemeria:orange', 'secondary', 2, 25],
  ['scabiosa:lilac', 'secondary', 2.5, 15],
  ['sweetwilliam:pink', 'secondary', 2, 20],
  ['ilex:red', 'filler', 4, 15],
  ['skimmia:red', 'filler', 3.5, 15],
  ['hypericum:red', 'filler', 2.5, 20],
  ['queenanneslace:white', 'filler', 2.5, 15],
  ['solidago:yellow', 'filler', 1.5, 20],
  ['astilbe:pink', 'filler', 3, 12],
  ['eucalyptus:green', 'greenery', 2, 40],
  ['seededeucalyptus:green', 'greenery', 2, 30],
  ['ruscus:green', 'greenery', 1.5, 40],
  ['fern:green', 'greenery', 1.25, 30],
  ['olive:green', 'greenery', 2.5, 20],
  ['pittosporum:green', 'greenery', 1.5, 30],
  ['pine:green', 'greenery', 3, 15],
  ['salal:green', 'greenery', 1.5, 30],
  ['asparagusfern:green', 'greenery', 2, 20],
  ['ivy:green', 'greenery', 1.5, 25],
  ['pistache:green', 'greenery', 1.5, 30],
  ['myrtle:green', 'greenery', 2, 20],
  ['monstera:green', 'greenery', 3.5, 10],
  ['aspidistra:green', 'greenery', 2, 15],
  ['beargrass:green', 'greenery', 1, 30],
  ['silverdollar:green', 'greenery', 2.5, 25],
  ['willoweucalyptus:green', 'greenery', 2.5, 25],
  ['dustymiller:green', 'greenery', 2, 20],
  ['bupleurum:green', 'greenery', 2, 20],
  ['laurel:green', 'greenery', 2, 20],
]

export const CATALOG_RULES: CatalogRule[] = RAW_CATALOG_RULES.map(
  ([key, role, gbpPrice, stock]) => ({
    key,
    role,
    priceVnd: toVndPrice(gbpPrice),
    stock,
  }),
)

export const CATALOG_RULE_MAP = new Map<string, CatalogRule>(
  CATALOG_RULES.map((r) => [r.key, r]),
)

export const VALID_FLOWER_KEYS: readonly string[] = CATALOG_RULES.map((r) => r.key)

export function vnd(n: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(n))}đ`
}

export function sizeForCount(n: number): SizeTier {
  for (const tier of SIZE_TIERS) {
    if (n <= tier.cap) return tier
  }
  return SIZE_TIERS[SIZE_TIERS.length - 1]
}

export interface SharedBouquetPricing {
  size: SizeTier
  basePrice: number
  stemsTotal: number
  vasePrice: number
  ribbonPrice: number
  total: number
}

export function calculatePricingFromKeys(
  flowerKeys: string[],
  holderId: string,
  ribbonId = 'none',
): SharedBouquetPricing {
  const size = sizeForCount(flowerKeys.length)
  let stemsTotal = 0
  for (const key of flowerKeys) {
    stemsTotal += CATALOG_RULE_MAP.get(key)?.priceVnd ?? 0
  }
  const hasStems = flowerKeys.length > 0
  const basePrice = hasStems ? size.basePriceVnd : 0
  const vasePrice = hasStems ? (VASE_META[holderId]?.priceVnd ?? 0) : 0
  const isWrap = holderId.startsWith('wrap_')
  const ribbonPrice =
    hasStems && isWrap && ribbonId !== 'none'
      ? (RIBBON_META[ribbonId]?.priceVnd ?? 0)
      : 0
  return {
    size,
    basePrice,
    stemsTotal,
    vasePrice,
    ribbonPrice,
    total: basePrice + stemsTotal + vasePrice + ribbonPrice,
  }
}

export const DELIVERY_SLOTS_META = [
  { label: 'Buổi sáng (08:30 – 11:30)', cutoffMinutes: 9 * 60 + 30 },
  { label: 'Buổi chiều (13:30 – 17:00)', cutoffMinutes: 15 * 60 },
  { label: 'Buổi tối (18:00 – 20:30)', cutoffMinutes: 18 * 60 + 30 },
] as const

export const DELIVERY_SLOTS = DELIVERY_SLOTS_META.map((s) => s.label)

function formatDateYmd(year: number, month1: number, day: number): string {
  return `${year}-${String(month1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays))
  return formatDateYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
}

export function getVietnamDateInfo(nowMs = Date.now()): {
  todayStr: string
  tomorrowStr: string
  maxDateStr: string
  minutesNow: number
  availableTodaySlots: string[]
  minDateStr: string
} {
  const vn = new Date(nowMs + 7 * 60 * 60 * 1000)
  const todayStr = formatDateYmd(
    vn.getUTCFullYear(),
    vn.getUTCMonth() + 1,
    vn.getUTCDate(),
  )
  const minutesNow = vn.getUTCHours() * 60 + vn.getUTCMinutes()
  const availableTodaySlots = DELIVERY_SLOTS_META.filter(
    (s) => minutesNow < s.cutoffMinutes,
  ).map((s) => s.label)
  const tomorrowStr = addDaysYmd(todayStr, 1)
  const minDateStr = availableTodaySlots.length > 0 ? todayStr : tomorrowStr
  const maxDateStr = addDaysYmd(todayStr, 30)
  return {
    todayStr,
    tomorrowStr,
    maxDateStr,
    minutesNow,
    availableTodaySlots,
    minDateStr,
  }
}

export function isSlotAvailableForDate(
  dateStr: string,
  slotLabel: string,
  nowMs = Date.now(),
): boolean {
  const info = getVietnamDateInfo(nowMs)
  if (dateStr < info.minDateStr || dateStr > info.maxDateStr) return false
  if (!(DELIVERY_SLOTS as readonly string[]).includes(slotLabel)) return false
  if (dateStr === info.todayStr) {
    return info.availableTodaySlots.includes(slotLabel)
  }
  return true
}
