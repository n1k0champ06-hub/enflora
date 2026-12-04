import type { CatalogProduct, ContainerSpec, PickItem } from '../engine/types';
import {
  COLOUR_VI,
  SIZE_TIERS,
  VASE_META,
  VARIETY_VI,
  calculatePricing,
  sizeForCount,
  vnNorm,
  vnd,
} from '../data/catalog';

interface LexiconBundle {
  oe?: Record<string, string[]>;
  F?: Record<string, string[]>;
  me?: Record<string, string[]>;
  V?: Record<string, string[]>;
  be?: Record<string, string[]>;
  fe?: Record<string, string[]>;
  ye?: Record<string, string[]>;
  ne?: Record<string, number>;
  neverRe?: string;
}

interface ParsedPrefs {
  colours: string[];
  avoidColours: string[];
  include: string[];
  avoid: string[];
  onlyIncluded: boolean;
  mood: string | null;
  size: 'small' | 'medium' | 'large' | null;
  stems: number | null;
  budget: number | null;
  occasion: string | null;
  holder: 'vase' | 'wrap' | null;
  vaseHint: string | null;
  wrapHint: string | null;
}

export interface DescribeOptions {
  products: CatalogProduct[];
  containers: ContainerSpec[];
  lexicons: unknown;
  currentPaper: string;
  seed: number;
  nextUid: () => number;
}

export interface DescribeResult {
  picks: PickItem[];
  holder: string;
  paper: string;
  summaryVi: string;
  notesVi: string[];
}

export const DESCRIBE_EXAMPLES: string[] = [
  'Bó sinh nhật tông hồng trắng có mẫu đơn và tulip, tầm 800k',
  'Bó sang trọng kỷ niệm ngày cưới với hồng đỏ, không lấy hoa ly',
  'Bình hoa tươi tắn rực rỡ gồm hướng dương và hoa vàng cam dưới 700k',
  'Bó nhỏ dịu dàng tặng mẹ tông tím nhạt và trắng, khoảng 9 cành',
];

/* ---------------------------------------------------------------- lexicons */

const VI_VARIETY_ALIASES: Record<string, string[]> = {
  rose: [
    'hoa hong',
    'bong hong',
    'hong nhung',
    'hong ecuador',
    'hong dalat',
    'hong ngoai',
    'hong kem',
    'rose',
    'roses',
  ],
  gardenrose: ['hong vuon', 'hoa hong vuon', 'david austin', 'garden rose'],
  sprayrose: ['hong chum', 'hoa hong chum', 'hong tia', 'spray rose'],
  peony: ['mau don', 'hoa mau don', 'peony', 'peonies'],
  tulip: ['tulip', 'hoa tulip', 'uat kim huong', 'tulips'],
  hydrangea: ['cam tu cau', 'hoa cam tu cau', 'tu cau', 'hydrangea', 'hydrangeas'],
  dahlia: ['thuoc duoc', 'hoa thuoc duoc', 'dahlia', 'dahlias'],
  ranunculus: ['mao luong', 'hoa mao luong', 'ranunculus'],
  lisianthus: ['cat tuong', 'hoa cat tuong', 'eustoma', 'lisianthus'],
  sunflower: ['huong duong', 'hoa huong duong', 'hoa mat troi', 'sunflower', 'sunflowers'],
  lily: ['hoa ly', 'bong ly', 'bach hop', 'hoa bach hop', 'lily', 'lilies'],
  carnation: ['cam chuong', 'hoa cam chuong', 'carnation', 'carnations'],
  sweetwilliam: ['cam chuong chum', 'sweet william'],
  gerbera: ['dong tien', 'hoa dong tien', 'cuc dong tien', 'gerbera', 'gerberas'],
  gypsophila: [
    'hoa baby',
    'hoa bi',
    'bi trang',
    'baby trang',
    'cham bi',
    'gypsophila',
    'babys breath',
    "baby's breath",
    'baby breath',
  ],
  orchid: ['hoa lan', 'lan ho diep', 'phong lan', 'lan trang', 'orchid', 'orchids'],
  anemone: ['anemone', 'hoa anemone', 'phong quy', 'hoa phong quy', 'anemones'],
  calla: ['loa ken', 'hoa loa ken', 'calla', 'calla lily', 'calla lilies', 'rum trang'],
  hyacinth: ['da lan huong', 'hoa da lan huong', 'tien ong', 'hyacinth', 'hyacinths'],
  snapdragon: ['mom soi', 'hoa mom soi', 'kim nguu thao', 'snapdragon', 'snapdragons'],
  delphinium: ['phi yen', 'hoa phi yen', 'delphinium', 'delphiniums'],
  chrysanthemum: ['hoa cuc', 'cuc dai', 'cuc trang', 'cuc vang', 'chrysanthemum', 'chrysanth'],
  cosmos: ['sao nhai', 'hoa sao nhai', 'cuc buom', 'cosmos'],
  iris: ['dien vi', 'hoa dien vi', 'iris', 'irises'],
  freesia: ['lan nam phi', 'hoa lan nam phi', 'freesia', 'freesias'],
  sweetpea: ['dau thom', 'hoa dau thom', 'dau hoa', 'sweet pea', 'sweet peas'],
  narcissus: ['thuy tien', 'hoa thuy tien', 'narcissus', 'daffodil', 'daffodils'],
  alstroemeria: ['thuy tien peru', 'alstroemeria', 'peruvian lily'],
  poppy: ['poppy', 'hoa poppy', 'anh tuc', 'ngu my nhan', 'poppies'],
  protea: ['protea', 'hoa protea', 'protea hoang de'],
  amaryllis: ['lan hue', 'hoa lan hue', 'hue do', 'amaryllis'],
  gladiolus: ['lay on', 'hoa lay on', 'hue kiem', 'gladiolus'],
  waxflower: ['thanh lieu', 'hoa thanh lieu', 'waxflower'],
  craspedia: ['cuc nut ao', 'hoa nut ao', 'craspedia', 'billy buttons'],
  eryngium: ['hoa ke xanh', 'ke xanh', 'eryngium', 'sea holly'],
  statice: ['hoa sao', 'hoa sao tim', 'bat tu', 'statice'],
  lavender: ['oai huong', 'hoa oai huong', 'lavender'],
  forgetmenot: ['luu ly', 'hoa luu ly', 'forget me not', 'forget-me-not'],
  stock: ['hoa stock', 'tu la lan', 'stock'],
  scabiosa: ['scabiosa', 'hoa scabiosa'],
  ilex: ['dong thanh', 'qua dong thanh', 'ilex', 'holly berries'],
  skimmia: ['skimmia', 'hoa skimmia'],
  hypericum: ['hypericum', 'qua mong', 'qua mong do'],
  queenanneslace: ['hoa ren trang', 'ren trang', 'queen annes lace', "queen anne's lace"],
  solidago: ['hoang anh', 'hoa hoang anh', 'solidago'],
  astilbe: ['astilbe', 'hoa astilbe'],
  eucalyptus: ['bach dan', 'la bach dan', 'khuynh diep', 'eucalyptus'],
  seededeucalyptus: ['bach dan hat', 'seeded eucalyptus'],
  ruscus: ['ruscus', 'la ruscus'],
  fern: ['duong xi', 'la duong xi', 'fern'],
  olive: ['canh o liu', 'o liu', 'olive'],
  pittosporum: ['hai dong', 'la hai dong', 'pittosporum'],
  monstera: ['monstera', 'la monstera', 'trau ba nam my'],
  laurel: ['nguyet que', 'la nguyet que', 'laurel'],
};

const VI_COLOURS: Record<string, string[]> = {
  burgundy: [
    'do ruou',
    'do do',
    'do tham',
    'do dam',
    'do man',
    'ruou vang',
    'burgundy',
    'wine',
    'maroon',
    'dark red',
    'deep red',
  ],
  blush: [
    'hong phan',
    'hong nhat',
    'hong pastel',
    'hong diu',
    'hong kem',
    'blush',
    'pale pink',
    'light pink',
    'baby pink',
    'soft pink',
  ],
  pink: ['mau hong', 'tong hong', 'hong sen', 'hong tuoi', 'hong dam', 'hong', 'pink', 'pinks'],
  red: ['mau do', 'tong do', 'do tuoi', 'do nhung', 'do', 'red', 'reds', 'crimson'],
  white: [
    'trang tinh',
    'trang nga',
    'trang kem',
    'mau trang',
    'tong trang',
    'trang',
    'kem',
    'nga',
    'white',
    'whites',
    'cream',
    'ivory',
  ],
  peach: ['cam dao', 'hong dao', 'mau dao', 'dao', 'peach', 'peachy', 'apricot'],
  coral: ['san ho', 'cam san ho', 'hong san ho', 'coral', 'salmon'],
  orange: ['mau cam', 'tong cam', 'cam tuoi', 'cam', 'orange', 'oranges', 'tangerine'],
  yellow: [
    'mau vang',
    'tong vang',
    'vang tuoi',
    'vang nang',
    'vang chanh',
    'vang bo',
    'vang',
    'yellow',
    'yellows',
    'gold',
    'golden',
  ],
  lilac: [
    'tim nhat',
    'tim oai huong',
    'tim pastel',
    'tim phan',
    'tim mong mo',
    'lilac',
    'mauve',
    'light purple',
    'pale purple',
  ],
  purple: ['mau tim', 'tong tim', 'tim dam', 'tim than', 'tim', 'purple', 'purples', 'violet'],
  blue: [
    'xanh duong',
    'xanh bien',
    'xanh da troi',
    'xanh troi',
    'xanh coban',
    'xanh lam',
    'xanh pastel',
    'blue',
    'blues',
    'navy',
    'sky blue',
  ],
  bronze: ['nau dong', 'mau dong', 'nau cam', 'dat nung', 'bronze', 'copper', 'rust'],
  green: ['xanh la', 'la xanh', 'xanh reu', 'green', 'greens'],
};

const NEAR_COLOURS: Record<string, string[]> = {
  red: ['burgundy', 'coral', 'pink'],
  blush: ['pink', 'peach', 'white'],
  pink: ['blush', 'coral', 'lilac'],
  white: ['blush', 'peach'],
  peach: ['coral', 'blush', 'orange'],
  orange: ['peach', 'coral', 'bronze', 'yellow'],
  yellow: ['orange', 'peach', 'white'],
  burgundy: ['red', 'purple'],
  purple: ['lilac', 'burgundy', 'blue'],
  lilac: ['purple', 'blue', 'blush'],
  blue: ['lilac', 'purple', 'white'],
  coral: ['peach', 'pink', 'orange'],
  bronze: ['orange', 'burgundy', 'peach'],
  green: ['white'],
};

const VI_MOODS: Record<string, string[]> = {
  soft: [
    'nhe nhang',
    'diu dang',
    'pastel',
    'mong mo',
    'ngot ngao',
    'lang man',
    'tinh te',
    'nu tinh',
    'de thuong',
    'thanh thoat',
    'soft',
    'gentle',
    'romantic',
    'delicate',
    'dreamy',
  ],
  bright: [
    'ruc ro',
    'tuoi tan',
    'tuoi sang',
    'nang dong',
    'vui tuoi',
    'tre trung',
    'noi bat',
    'sac so',
    'am ap',
    'bright',
    'colorful',
    'colourful',
    'cheerful',
    'vibrant',
    'happy',
  ],
  moody: [
    'quyen ru',
    'huyen bi',
    'tram am',
    'ca tinh',
    'sang chanh',
    'bi an',
    'moody',
    'dramatic',
    'dark',
    'deep',
  ],
  classic: [
    'sang trong',
    'thanh lich',
    'toi gian',
    'trang nha',
    'lich su',
    'quy phai',
    'cao cap',
    'classic',
    'elegant',
    'minimal',
    'chic',
    'timeless',
  ],
  wild: [
    'hoang da',
    'tu nhien',
    'dong noi',
    'moc mac',
    'san vuon',
    'phong khoang',
    'vintage',
    'wild',
    'meadow',
    'garden',
    'natural',
    'rustic',
  ],
};

const MOOD_PALETTES: Record<string, string[]> = {
  soft: ['blush', 'pink', 'white', 'peach', 'lilac'],
  bright: ['yellow', 'orange', 'pink', 'coral', 'red'],
  moody: ['burgundy', 'red', 'purple', 'blue'],
  classic: ['white', 'blush'],
  wild: ['blue', 'yellow', 'white', 'lilac', 'pink'],
};

const VI_OCCASIONS: Record<string, string[]> = {
  birthday: ['sinh nhat', 'mung tuoi', 'birthday', 'bday', 'b-day'],
  anniversary: ['ky niem', 'ki niem', 'ngay cuoi', 'anniversary'],
  romance: [
    'tinh yeu',
    'nguoi yeu',
    'ban gai',
    'vo yeu',
    'tang vo',
    'tang nguoi yeu',
    'valentine',
    'cau hon',
    'hen ho',
    'to tinh',
    '14/2',
    '8/3',
    '20/10',
    'romance',
    'girlfriend',
    'wife',
  ],
  sympathy: [
    'chia buon',
    'vieng',
    'dam tang',
    'tang le',
    'phung dieu',
    'tuong niem',
    'sympathy',
    'funeral',
    'condolence',
  ],
  thanks: [
    'cam on',
    'tri an',
    'thay co',
    'co giao',
    'thay giao',
    '20/11',
    'tang me',
    'me yeu',
    'thank',
    'thanks',
    'grateful',
  ],
  newbaby: ['chao doi', 'em be', 'day thang', 'thoi noi', 'new baby', 'newborn'],
  getwell: ['mau khoe', 'chong khoe', 'tham benh', 'suc khoe', 'get well', 'recovering'],
  wedding: ['dam cuoi', 'co dau', 'hoa cuoi', 'dinh hon', 'an hoi', 'wedding', 'bridal'],
  congrats: [
    'chuc mung',
    'khai truong',
    'tot nghiep',
    'thang chuc',
    'tan gia',
    'congrats',
    'congratulations',
    'graduation',
  ],
  sorry: ['xin loi', 'lam hoa', 'sorry', 'apology'],
};

const OCCASION_PALETTES: Record<string, string[]> = {
  anniversary: ['red', 'blush', 'pink', 'white'],
  romance: ['red', 'pink', 'blush'],
  sympathy: ['white', 'blush', 'lilac'],
  newbaby: ['blush', 'white', 'lilac', 'blue', 'yellow'],
  getwell: ['yellow', 'orange', 'white', 'peach'],
  wedding: ['white', 'blush', 'peach'],
  thanks: ['yellow', 'pink', 'peach', 'orange'],
  congrats: ['yellow', 'orange', 'pink', 'coral'],
  birthday: ['pink', 'yellow', 'orange', 'peach', 'coral'],
  sorry: ['blush', 'white', 'peach', 'lilac'],
};

const VI_NUM_WORDS: Record<string, number> = {
  mot: 1,
  hai: 2,
  ba: 3,
  bon: 4,
  nam: 5,
  sau: 6,
  bay: 7,
  tam: 8,
  chin: 9,
  muoi: 10,
  chuc: 10,
  'mot chuc': 10,
  'muoi mot': 11,
  'muoi hai': 12,
  'mot ta': 12,
  ta: 12,
  'muoi lam': 15,
  'hai muoi': 20,
  'hai lam': 25,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  dozen: 12,
  'a dozen': 12,
  'half a dozen': 6,
};

const VI_NEGATION_RE =
  /\b(khong|ko|tranh|dung|loai|tru|ghet|di ung|khong thich|khong lay|khong can|khong dung|khong muon|no|not|without|avoid|except|never|skip|exclude|dislike|hate)\b/;

/* --------------------------------------------------------------- utilities */

function esc(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function listVi(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} và ${items[items.length - 1]}`;
}

function scanLexicon(
  text: string,
  lexicon: [string, string][],
): { start: number; end: number; value: string }[] {
  const taken: [number, number][] = [];
  const hits: { start: number; end: number; value: string }[] = [];
  for (const [phrase, value] of lexicon) {
    if (!phrase) continue;
    const re = new RegExp(`(^|[^a-z0-9])(${esc(phrase)})(?=$|[^a-z0-9])`, 'g');
    for (const m of text.matchAll(re)) {
      const start = (m.index ?? 0) + m[1].length;
      const end = start + phrase.length;
      if (taken.some(([a, b]) => start < b && end > a)) continue;
      taken.push([start, end]);
      hits.push({ start, end, value });
    }
  }
  return hits.sort((a, b) => a.start - b.start);
}

function isNegated(text: string, at: number, extraNeverRe: RegExp | null): boolean {
  const clause = (
    text
      .slice(0, at)
      .split(/[.,;!?]|\b(?:nhung|ma|con|but)\b/)
      .pop() ?? ''
  ).trim();
  const tail = clause.split(/\s+/).slice(-6).join(' ');
  if (VI_NEGATION_RE.test(tail)) return true;
  return extraNeverRe ? extraNeverRe.test(tail) : false;
}

function buildVarietyLexicon(
  products: CatalogProduct[],
  lex: LexiconBundle | null,
): [string, string][] {
  const map = new Map<string, string>();
  const add = (phrase: string, variety: string) => {
    const key = vnNorm(phrase).replace(/[^a-z0-9' -]/g, ' ').replace(/\s+/g, ' ').trim();
    if (key.length > 2 && !map.has(key)) map.set(key, variety);
  };

  const present = new Set(products.map((p) => p.variety));
  for (const [variety, aliases] of Object.entries(VI_VARIETY_ALIASES)) {
    if (!present.has(variety)) continue;
    for (const a of aliases) add(a, variety);
  }
  if (lex?.ye) {
    for (const [variety, aliases] of Object.entries(lex.ye)) {
      if (!present.has(variety)) continue;
      for (const a of aliases) add(a, variety);
    }
  }
  for (const p of products) {
    add(p.variety, p.variety);
    add(p.varietyVi, p.variety);
  }

  return [...map.entries()].sort((a, b) => b[0].length - a[0].length);
}

function buildColourLexicon(lex: LexiconBundle | null): [string, string][] {
  const map = new Map<string, string>();
  const add = (phrase: string, colour: string) => {
    const key = vnNorm(phrase).replace(/[^a-z0-9 -]/g, ' ').replace(/\s+/g, ' ').trim();
    if (key.length >= 2 && !map.has(key)) map.set(key, colour);
  };
  for (const [colour, words] of Object.entries(VI_COLOURS)) {
    for (const w of words) add(w, colour);
  }
  if (lex?.oe) {
    for (const [colour, words] of Object.entries(lex.oe)) {
      for (const w of words) add(w, colour);
    }
  }
  return [...map.entries()].sort((a, b) => b[0].length - a[0].length);
}

/* ------------------------------------------------------------- VND budget */

function parseVndBudget(normText: string): number | null {
  // 1. "1tr2" or "1tr5" shorthand -> 1,200,000 / 1,500,000
  const compactTr = normText.match(/(?:^|[^0-9])(\d{1,2})\s*tr(?:ieu)?\s*(\d)(?![0-9])/);
  if (compactTr) {
    const val = Number(compactTr[1]) * 1_000_000 + Number(compactTr[2]) * 100_000;
    if (val >= 100_000 && val <= 50_000_000) return val;
  }

  // 2. "1.2tr", "1,5 trieu", "2 tr"
  const trieu = normText.match(
    /(?:^|[^0-9])(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:tr|trieu)(?![a-z0-9])/,
  );
  if (trieu) {
    const val = Math.round(Number(trieu[1].replace(',', '.')) * 1_000_000);
    if (Number.isFinite(val) && val >= 100_000 && val <= 50_000_000) return val;
  }

  // 3. "500k", "800 k", "750 nghin", "750 ngan"
  const thousands = normText.match(
    /(?:^|[^0-9])(\d{2,4}(?:[.,]\d{1,2})?)\s*(?:k|nghin|ngan)(?![a-z0-9])/,
  );
  if (thousands) {
    const val = Math.round(Number(thousands[1].replace(',', '.')) * 1_000);
    if (Number.isFinite(val) && val >= 50_000 && val <= 50_000_000) return val;
  }

  // 4. Full VND amount: "700.000d", "700,000 vnd", "1.200.000 d"
  const fullVnd = normText.match(
    /(?:^|[^0-9])(\d{1,3}(?:[.,]\d{3})+|\d{5,8})\s*(?:d|vnd|dong)(?![a-z])/,
  );
  if (fullVnd) {
    const val = Number(fullVnd[1].replace(/[.,]/g, ''));
    if (Number.isFinite(val) && val >= 50_000 && val <= 50_000_000) return val;
  }

  // 5. Bare budget after prefix: "tam 800000", "duoi 700.000", "ngan sach 800"
  const bare = normText.match(
    /\b(?:tam|khoang|duoi|toi da|ngan sach|gia|budget|under|around|max)\s+(\d{1,3}(?:[.,]\d{3})+|\d{3,8})(?![0-9])(?!\s*(?:canh|bong|hoa|stems?|flowers?))/,
  );
  if (bare) {
    const raw = Number(bare[1].replace(/[.,]/g, ''));
    const val = raw >= 100 && raw <= 5000 ? raw * 1000 : raw;
    if (Number.isFinite(val) && val >= 50_000 && val <= 50_000_000) return val;
  }

  return null;
}

/* ------------------------------------------------------------------ parse */

function parsePrefsVi(
  text: string,
  products: CatalogProduct[],
  lex: LexiconBundle | null,
): ParsedPrefs {
  const norm = ` ${vnNorm(text).replace(/[’‘]/g, "'").replace(/\s+/g, ' ').slice(0, 320)} `;
  const extraNeverRe = lex?.neverRe ? new RegExp(lex.neverRe) : null;

  const prefs: ParsedPrefs = {
    colours: [],
    avoidColours: [],
    include: [],
    avoid: [],
    onlyIncluded: false,
    mood: null,
    size: null,
    stems: null,
    budget: null,
    occasion: null,
    holder: null,
    vaseHint: null,
    wrapHint: null,
  };

  let s = norm;

  // 1. Size inversions & explicit size
  const inversions: [RegExp, 'small' | 'large'][] = [
    [
      /\b(?:khong|ko|dung)\s+(?:qua\s+|can\s+)?(?:lon|to|bu|hoanh trang|nhieu hoa)\b/,
      'small',
    ],
    [/\b(?:khong|ko|dung)\s+(?:qua\s+)?(?:nho|mini|be|it)\b/, 'large'],
    [/\b(?:nothing|not)\s+(?:too\s+|very\s+)?(?:big|large|huge|grand)\b/, 'small'],
    [/\b(?:nothing|not)\s+(?:too\s+|very\s+)?(?:small|tiny|little)\b/, 'large'],
  ];
  for (const [re, value] of inversions) {
    if (re.test(s)) {
      prefs.size ??= value;
      s = s.replace(re, ' ');
    }
  }
  if (!prefs.size) {
    if (/\b(bo nho|nho xinh|nho|mini|xinh xinh|gon|petite|small|tiny|little)\b/.test(s)) {
      prefs.size = 'small';
    } else if (
      /\b(bo lon|hoanh trang|to|lon|day dan|sum sue|grand|large|big|huge|statement)\b/.test(s)
    ) {
      prefs.size = 'large';
    } else if (/\b(bo vua|tieu chuan|trung binh|vua phai|classic|medium|standard)\b/.test(s)) {
      prefs.size = 'medium';
    }
  }

  // 2. Special Vietnamese rose+colour shorthands like "hồng đỏ" (red roses)
  const hongDoMatch = s.match(/(?:^|[^a-z])(hong do)(?=$|[^a-z])/);
  if (hongDoMatch && hongDoMatch.index !== undefined) {
    const neg = isNegated(s, hongDoMatch.index, extraNeverRe);
    if (neg) {
      if (!prefs.avoid.includes('rose')) prefs.avoid.push('rose');
    } else {
      if (!prefs.include.includes('rose')) prefs.include.push('rose');
      if (!prefs.colours.includes('red')) prefs.colours.push('red');
    }
    s = s.replace(/(?:^|[^a-z])hong do(?=$|[^a-z])/, ' ');
  }

  // 3. Flower varieties
  const flowerHits = scanLexicon(s, buildVarietyLexicon(products, lex));
  for (const hit of flowerHits) {
    const bucket = isNegated(s, hit.start, extraNeverRe) ? prefs.avoid : prefs.include;
    if (!bucket.includes(hit.value)) bucket.push(hit.value);
  }
  prefs.include = prefs.include.filter((v) => !prefs.avoid.includes(v));

  // 4. Colours (skip ranges already consumed as flower names)
  const colourHits = scanLexicon(s, buildColourLexicon(lex)).filter(
    (c) => !flowerHits.some((f) => c.start < f.end && c.end > f.start),
  );
  for (const hit of colourHits) {
    const bucket = isNegated(s, hit.start, extraNeverRe)
      ? prefs.avoidColours
      : prefs.colours;
    if (!bucket.includes(hit.value)) bucket.push(hit.value);
  }
  prefs.colours = prefs.colours.filter(
    (c) => !prefs.avoidColours.includes(c) && c !== 'green',
  );

  // 5. Stem count: "9 canh", "12 bong", "mot ta hoa hong"
  const numKeys = Object.keys(VI_NUM_WORDS)
    .sort((a, b) => b.length - a.length)
    .map(esc)
    .join('|');
  const flowerTerms = flowerHits.map((f) => esc(s.slice(f.start, f.end)));
  const countTail = ['canh', 'bong', 'hoa', 'stems?', 'flowers?', 'blooms?', ...flowerTerms].join(
    '|',
  );
  const countRe = new RegExp(
    `(?:^|[^a-z0-9])(\\d{1,2}|${numKeys})\\s+(?:(?:[a-z]+)\\s+){0,2}?(${countTail})(?=$|[^a-z])`,
  );
  const countMatch = s.match(countRe);
  if (countMatch) {
    const rawNum = countMatch[1].trim();
    const n = /^\d+$/.test(rawNum) ? Number(rawNum) : (VI_NUM_WORDS[rawNum] ?? null);
    if (n && n >= 1 && n <= 40) {
      prefs.stems = n;
      if (!/^(?:canh|bong|hoa|stems?|flowers?|blooms?)$/.test(countMatch[2]) && prefs.include.length === 1) {
        prefs.onlyIncluded = true;
      }
    }
  }

  // 6. Exclusive flower request ("chi lay hoa hong", "toan tulip")
  if (prefs.include.length > 0 && flowerTerms.length > 0) {
    const onlyRe = new RegExp(
      `\\b(?:chi|chi lay|toan|toan bo|only|just|purely|nothing but)\\b\\s+(?:[a-z]+\\s+){0,2}?(?:${flowerTerms.join('|')})`,
    );
    if (onlyRe.test(s)) prefs.onlyIncluded = true;
  }

  // 7. Budget in VND
  prefs.budget = parseVndBudget(s);

  // 8. Mood & Occasion (strip flower names first so "hồng vườn" doesn't force "wild")
  const stripped = flowerHits.reduceRight(
    (acc, f) => `${acc.slice(0, f.start)} ${acc.slice(f.end)}`,
    s,
  );
  for (const [mood, words] of Object.entries(VI_MOODS)) {
    const combined = [...words, ...(lex?.me?.[mood] ?? []).map(vnNorm)];
    if (combined.some((w) => new RegExp(`(^|[^a-z])${esc(w)}(?=$|[^a-z])`).test(stripped))) {
      prefs.mood = mood;
      break;
    }
  }
  for (const [occasion, words] of Object.entries(VI_OCCASIONS)) {
    const combined = [...words, ...(lex?.be?.[occasion] ?? []).map(vnNorm)];
    if (combined.some((w) => new RegExp(`(^|[^a-z])${esc(w)}(?=$|[^a-z])`).test(s))) {
      prefs.occasion = occasion;
      break;
    }
  }

  // 9. Holder (wrap vs vase) & specific hints
  if (/\b(?:khong|ko|dung|tranh|no|without)\s+(?:can\s+|lay\s+|a\s+)?(?:binh|lo|vase)\b/.test(s)) {
    prefs.holder = 'wrap';
  } else if (/\b(binh hoa|cam binh|trong binh|binh|lo hoa|lo|vase)\b/.test(s)) {
    prefs.holder = 'vase';
    if (/\b(ho phach|amber)\b/.test(s)) prefs.vaseHint = 'vase_amber';
    else if (/\b(soc|ribbed)\b/.test(s)) prefs.vaseHint = 'vase_ribbed';
    else if (/\b(dat nung|terracotta)\b/.test(s)) prefs.vaseHint = 'vase_terracotta';
    else if (/\b(su den|den)\b/.test(s)) prefs.vaseHint = 'vase_black';
    else if (/\b(su trang)\b/.test(s)) prefs.vaseHint = 'vase_white';
    else if (/\b(su hong)\b/.test(s)) prefs.vaseHint = 'vase_blush';
    else if (/\b(binh gom|gom moc|gom su|stoneware)\b/.test(s)) prefs.vaseHint = 'vase_stoneware';
    else if (/\b(thuy tinh|glass)\b/.test(s)) prefs.vaseHint = 'vase_glass';
  } else if (/\b(giay goi|goi giay|wrap|paper)\b/.test(s)) {
    prefs.holder = 'wrap';
  }

  if (/\b(kraft|giay kraft)\b/.test(s)) prefs.wrapHint = 'wrap_kraft';
  else if (/\b(giay bao|newsprint)\b/.test(s)) prefs.wrapHint = 'wrap_newsprint';
  else if (/\b(xam than|charcoal)\b/.test(s)) prefs.wrapHint = 'wrap_charcoal';
  else if (/\b(xo thom|sage)\b/.test(s)) prefs.wrapHint = 'wrap_sage';

  return prefs;
}

/* --------------------------------------------------------------- generator */

function seeded(seed: number) {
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
    pick<T>(arr: T[]): T {
      return arr[Math.floor(next() * arr.length)];
    },
  };
}

function targetStems(prefs: ParsedPrefs): number {
  const maxCap = SIZE_TIERS[SIZE_TIERS.length - 1].cap;
  if (prefs.stems) return Math.min(prefs.stems, maxCap);
  if (prefs.size === 'small') return SIZE_TIERS[0].cap;
  if (prefs.size === 'large') return maxCap;
  if (prefs.size === 'medium') return SIZE_TIERS[1].cap;
  return prefs.budget ? Math.min(18, maxCap) : 12;
}

function fillRest(
  available: CatalogProduct[],
  colours: string[],
  want: number,
  seed: number,
  nextUid: () => number,
): PickItem[] {
  if (want <= 0 || available.length === 0) return [];
  const rnd = seeded(seed);
  const allowed = available.filter((p) => colours.includes(p.colour));
  const pool = allowed.length ? allowed : available;
  const byRole = (role: CatalogProduct['role']) => pool.filter((p) => p.role === role);

  const focalCount = Math.round(want * 0.45);
  const secondaryCount = Math.round(want * 0.35);
  const fillerCount = Math.max(0, want - focalCount - secondaryCount);

  const plan: [CatalogProduct[], number, number][] = [
    [byRole('focal'), focalCount, 3],
    [byRole('secondary'), secondaryCount, 3],
    [byRole('filler'), fillerCount, 1],
  ];

  const picks: PickItem[] = [];
  const used = new Map<string, number>();

  for (const [list, count, maxVarieties] of plan) {
    if (!list.length || count <= 0) continue;
    const shuffled = [...list];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rnd.next() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const short = shuffled.slice(0, maxVarieties);
    for (let i = 0; i < count && short.length; i++) {
      const open = short.filter((p) => (used.get(p.key) ?? 0) < p.stock);
      if (!open.length) break;
      const pick = open[Math.floor(rnd.next() ** 1.4 * open.length)];
      used.set(pick.key, (used.get(pick.key) ?? 0) + 1);
      picks.push({ uid: nextUid(), product: pick.key });
    }
  }

  while (picks.length < want) {
    const open = pool.filter((p) => (used.get(p.key) ?? 0) < p.stock);
    if (!open.length) break;
    const pick = rnd.pick(open);
    used.set(pick.key, (used.get(pick.key) ?? 0) + 1);
    picks.push({ uid: nextUid(), product: pick.key });
  }

  return picks;
}

function pickWrap(
  containers: ContainerSpec[],
  currentPaper: string,
  prefs: ParsedPrefs,
): string {
  const wraps = containers.filter((c) => c.kind === 'wrap');
  const has = (id: string) => wraps.some((w) => w.id === id);
  if (prefs.wrapHint && has(prefs.wrapHint)) return prefs.wrapHint;

  const wanted =
    prefs.occasion === 'sympathy' || prefs.mood === 'classic'
      ? ['wrap_ivory', 'wrap_white']
      : prefs.mood === 'moody'
        ? ['wrap_charcoal', 'wrap_burgundy']
        : prefs.mood === 'wild'
          ? ['wrap_newsprint', 'wrap_kraft']
          : prefs.mood === 'bright'
            ? ['wrap_kraft', 'wrap_butter']
            : prefs.occasion === 'romance' || prefs.mood === 'soft'
              ? ['wrap_blush', 'wrap_ivory']
              : [];

  return (
    wanted.find(has) ??
    (currentPaper && has(currentPaper) ? currentPaper : wraps[0]?.id ?? 'wrap_blush')
  );
}

function pickVase(containers: ContainerSpec[], prefs: ParsedPrefs): string | null {
  if (prefs.holder !== 'vase') return null;
  const vases = containers.filter((c) => c.kind === 'vase');
  if (!vases.length) return null;
  if (prefs.vaseHint && vases.some((v) => v.id === prefs.vaseHint)) {
    return prefs.vaseHint;
  }
  if (prefs.mood === 'moody' && vases.some((v) => v.id === 'vase_black')) return 'vase_black';
  if (prefs.mood === 'wild' && vases.some((v) => v.id === 'vase_terracotta')) {
    return 'vase_terracotta';
  }
  if (prefs.mood === 'classic' && vases.some((v) => v.id === 'vase_white')) return 'vase_white';
  const sorted = [...vases].sort(
    (a, b) => (VASE_META[a.id]?.priceVnd ?? 150000) - (VASE_META[b.id]?.priceVnd ?? 150000),
  );
  return sorted[0].id;
}

function summariseVi(
  productsByKey: Map<string, CatalogProduct>,
  picks: PickItem[],
  holderId: string,
  total: number,
): string {
  if (!picks.length) return '';
  const varieties = new Map<string, number>();
  const colours = new Map<string, number>();
  for (const pick of picks) {
    const p = productsByKey.get(pick.product);
    if (!p) continue;
    varieties.set(p.varietyVi, (varieties.get(p.varietyVi) ?? 0) + 1);
    colours.set(p.colour, (colours.get(p.colour) ?? 0) + 1);
  }
  const top = (m: Map<string, number>, n: number) =>
    [...m.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([k]) => k);

  const colourNames = top(colours, 2).map((c) => (COLOUR_VI[c] ?? c).toLowerCase());
  const varietyNames = top(varieties, 3).map((v) => v.toLowerCase());
  const vaseName = VASE_META[holderId]?.nameVi.toLowerCase() ?? null;
  const tier = sizeForCount(picks.length);

  const varietyPart =
    varieties.size > 3
      ? `${varietyNames.join(', ')} và các hoa điểm`
      : listVi(varietyNames);

  return `${tier.nameVi} (${picks.length} cành) tông ${listVi(colourNames)}, gồm ${varietyPart}${vaseName ? `, cắm ${vaseName}` : ''} — ${vnd(total)}.`;
}

export function describeBouquetVi(text: string, opts: DescribeOptions): DescribeResult {
  const { products, containers, lexicons, currentPaper, seed, nextUid } = opts;
  const lex = (lexicons && typeof lexicons === 'object' ? lexicons : null) as LexiconBundle | null;
  const prefs = parsePrefsVi(text, products, lex);
  const productsByKey = new Map<string, CatalogProduct>(products.map((p) => [p.key, p]));
  const notesVi: string[] = [];
  const rnd = seeded((seed ^ 1540483477) >>> 0);

  const blockedVariety = new Set(prefs.avoid);
  const usable = products.filter((p) => p.role !== 'greenery' && p.stock > 0);
  const allowed = usable.filter(
    (p) => !blockedVariety.has(p.variety) && !prefs.avoidColours.includes(p.colour),
  );
  const availableColours = new Set(allowed.map((p) => p.colour));

  // 1. Colour palette
  const nearMap = lex?.F ?? NEAR_COLOURS;
  let colours: string[] = [];
  for (const wanted of prefs.colours) {
    if (availableColours.has(wanted)) {
      colours.push(wanted);
      continue;
    }
    const near = (nearMap[wanted] ?? NEAR_COLOURS[wanted] ?? []).find(
      (c) => availableColours.has(c) && !prefs.avoidColours.includes(c),
    );
    const wantedVi = (COLOUR_VI[wanted] ?? wanted).toLowerCase();
    if (near) {
      colours.push(near);
      const nearVi = (COLOUR_VI[near] ?? near).toLowerCase();
      notesVi.push(`Hôm nay không có hoa màu ${wantedVi}, tiệm đã phối màu ${nearVi} gần tông.`);
    } else {
      notesVi.push(`Hôm nay tiệm tạm hết hoa màu ${wantedVi}.`);
    }
  }
  colours = [...new Set(colours)];
  const fallbackPalette =
    (prefs.mood && (lex?.V?.[prefs.mood] ?? MOOD_PALETTES[prefs.mood])) ||
    (prefs.occasion && (lex?.fe?.[prefs.occasion] ?? OCCASION_PALETTES[prefs.occasion])) ||
    MOOD_PALETTES.soft;

  if (!colours.length) {
    colours = fallbackPalette.filter(
      (c) => availableColours.has(c) && !prefs.avoidColours.includes(c),
    );
  }
  if (!colours.length) colours = [...availableColours];

  // 2. Requested flower varieties
  const mustHave: CatalogProduct[][] = [];
  for (const variety of prefs.include) {
    const matches = allowed.filter((p) => p.variety === variety);
    const vName = (VARIETY_VI[variety] ?? variety).toLowerCase();
    if (!matches.length) {
      notesVi.push(
        `Hôm nay không có ${vName}${prefs.onlyIncluded ? '' : ', tiệm đã chọn hoa tương tự thay thế'}.`,
      );
      continue;
    }
    const inColour = matches.filter((p) => colours.includes(p.colour));
    if (!inColour.length && prefs.colours.length) {
      const altCol = (COLOUR_VI[matches[0].colour] ?? matches[0].colour).toLowerCase();
      notesVi.push(`Không có ${vName} đúng tông màu yêu cầu nên tiệm dùng màu ${altCol}.`);
    }
    mustHave.push(inColour.length ? inColour : matches);
  }

  const chosenPaper = pickWrap(containers, currentPaper, prefs);
  const vaseId = pickVase(containers, prefs);
  const holder = vaseId ?? chosenPaper;

  const want = Math.max(1, targetStems(prefs));
  const onlyNamed = prefs.onlyIncluded && mustHave.length > 0;

  // 3. Build picks: named flowers first, then role-balanced filler
  const build = (n: number): PickItem[] => {
    const picks: PickItem[] = [];
    const used = new Map<string, number>();
    const free = (p: CatalogProduct) => p.stock - (used.get(p.key) ?? 0);
    const namedTarget = onlyNamed
      ? n
      : mustHave.length
        ? Math.min(n, Math.max(mustHave.length, Math.round(n * 0.5)))
        : 0;

    for (let i = 0, misses = 0; picks.length < namedTarget && misses < mustHave.length; i++) {
      const pool = mustHave[i % mustHave.length].filter((p) => free(p) > 0);
      if (!pool.length) {
        misses++;
        continue;
      }
      misses = 0;
      const pick = pool[Math.floor(rnd.next() * pool.length)];
      used.set(pick.key, (used.get(pick.key) ?? 0) + 1);
      picks.push({ uid: nextUid(), product: pick.key });
    }

    if (onlyNamed) return picks;
    const rest = fillRest(allowed, colours, n - picks.length, Math.floor(rnd.next() * 1e6), nextUid).filter(
      (item) => {
        const prod = productsByKey.get(item.product);
        return prod ? free(prod) > 0 : false;
      },
    );
    return [...picks, ...rest].slice(0, n);
  };

  let picks = build(want);

  // 4. Budget walk-down (VND)
  if (prefs.budget && calculatePricing(picks, productsByKey, holder).total > prefs.budget) {
    for (let n = picks.length - 1; n >= 1; n--) {
      picks = build(n);
      if (calculatePricing(picks, productsByKey, holder).total <= prefs.budget) break;
    }
    const currentTotal = calculatePricing(picks, productsByKey, holder).total;
    if (currentTotal > prefs.budget) {
      const cheapest = [...allowed].sort(
        (a, b) =>
          (colours.includes(b.colour) ? 1 : 0) - (colours.includes(a.colour) ? 1 : 0) ||
          a.priceVnd - b.priceVnd,
      )[0];
      if (cheapest) picks = [{ uid: nextUid(), product: cheapest.key }];
      const minTotal = calculatePricing(picks, productsByKey, holder).total;
      notesVi.push(`Bó nhỏ nhất theo lựa chọn này có giá ${vnd(minTotal)}.`);
    } else if (picks.length < 6 && want > picks.length) {
      notesVi.push(`Với ngân sách ${vnd(prefs.budget)}, tiệm thiết kế bó nhỏ gọn xinh xắn.`);
    }
  }

  if (!picks.length) {
    notesVi.push('Không tìm thấy hoa phù hợp với yêu cầu. Bạn thử đổi màu sắc hoặc loại hoa nhé.');
  }

  const total = calculatePricing(picks, productsByKey, holder).total;

  return {
    picks,
    holder,
    paper: chosenPaper,
    summaryVi: summariseVi(productsByKey, picks, holder, total),
    notesVi: notesVi.slice(0, 3),
  };
}
