export interface EditorialHeroConfig {
  desktopSrc: string
  mobileSrc: string
  alt: string
  theme: 'light' | 'dark' | 'blush-noir'
  titlePrimary: string
  titleEmphasis: string
  subtitle: string
  primaryCta: string
  secondaryCta: string
}

export interface MonoSplitConfig {
  src: string
  alt: string
  title: string
  subtitle: string
  cta: string
  presetId: string
}

export interface CuratedAtelierWork {
  id: string
  presetId: string
  nameVi: string
  subtitleVi: string
  priceLabel: string
  imageSrc: string
}

export interface LivingSpaceSlide {
  id: string
  src: string
  alt: string
  caption: string
  location: string
}

export interface JournalTile {
  id: string
  src: string
  alt: string
  presetId: string
}

export const ANNOUNCEMENTS: string[] = [
  'Hoa tươi Sài Gòn · Giao nhanh 2 giờ',
  'Phối thử bó hoa 3D trong Atelier',
  'Tặng thiệp viết tay & ruy-băng lụa',
]

export const EDITORIAL_HERO: EditorialHeroConfig = {
  desktopSrc: '/assets/en/hero-blush-noir.webp',
  mobileSrc: '/assets/en/hero-blush-noir-mobile.webp',
  alt: 'Bình gốm mộc cắm hoa rum đỏ rượu, hồng vườn và lan hồ điệp phớt trên cột đá bazan đen giữa mặt nước tối phản chiếu nền hồng phấn tại ÉN Floral Studio',
  theme: 'blush-noir',
  titlePrimary: 'Nghệ thuật từ',
  titleEmphasis: 'nhành hoa sống.',
  subtitle:
    'Cắt tỉa thủ công mỗi sớm tại Sài Gòn, cân bằng đường nét kiến trúc và ánh sáng tự nhiên.',
  primaryCta: 'Xem bộ sưu tập',
  secondaryCta: 'Mở Atelier 3D',
}

export const MONO_SPLIT_BANNER: MonoSplitConfig = {
  src: '/assets/en/tulips-editorial.webp',
  alt: 'Cận cảnh những đóa tulip đỏ rượu nhung và hoa rum trầm dưới ánh sáng viền hồng phấn dịu trên nền tím than tối',
  title: 'Ngôn ngữ đằng sau mỗi nhành hoa',
  subtitle:
    'Khi bỏ đi lớp giấy gói rườm rà, một sắc hoa thuần nhất tự nó đủ tạo nên chiều sâu tĩnh tại cho cả căn phòng.',
  cta: 'Khám phá biểu tượng hoa',
  presetId: 'do-ruou-quyen-ru',
}

export const MANIFESTO_CONTENT = {
  title: 'Tại sao chọn ÉN',
  handwrittenNote: 'Chậm rãi & chuẩn xác.',
  imageSrc: '/assets/en/manifesto-blush-ikebana.webp',
  imageAlt: 'Bát gốm đen cắm lan hồ điệp phớt, tulip đỏ rượu và hoa rum trắng trên bệ đá bazan bậc thang soi bóng mặt nước tối nền hồng phấn',
  cta: 'Mở Atelier phối hoa 3D',
  rows: [
    {
      icon: 'flower' as const,
      text: 'Độ nở tuyển chọn · cắt cành tươi mới mỗi sáng',
    },
    {
      icon: 'sparkle' as const,
      text: 'Thử nghiệm 3D trực quan · xoay ngắm chuẩn từng góc nhìn',
    },
    {
      icon: 'ribbon' as const,
      text: 'Giấy mỹ thuật & ruy-băng lụa · chụp ảnh duyệt trước khi giao',
    },
  ],
}

export const ATELIER_CURATED_WORKS: CuratedAtelierWork[] = [
  {
    id: 'work-sculpt',
    presetId: 'do-ruou-quyen-ru',
    nameVi: 'Tĩnh Vật Bệ Đá',
    subtitleVi: 'Lan hồ điệp trầm · Cành mộc · Bát kenzan đen',
    priceLabel: '745.000đ',
    imageSrc: '/assets/en/curated-1.webp',
  },
  {
    id: 'work-orchid',
    presetId: 'trang-nga-thanh-lich',
    nameVi: 'Lan Sứ Ánh Sáng',
    subtitleVi: 'Phalaenopsis phớt kem · Bình đá travertine',
    priceLabel: '620.000đ',
    imageSrc: '/assets/en/curated-2.webp',
  },
  {
    id: 'work-atelier',
    presetId: 'hong-phan-lang-man',
    nameVi: 'Hồng Rum Bazan',
    subtitleVi: 'Rum đỏ rượu · Hồng phấn · Bình gốm rãnh',
    priceLabel: '585.000đ',
    imageSrc: '/assets/en/curated-3.webp',
  },
  {
    id: 'work-bench',
    presetId: 'sac-tim-mong-mo',
    nameVi: 'Bình Gốm Khói Đêm',
    subtitleVi: 'Rum trắng · Mao lương tím khói · Cành bạc',
    priceLabel: '640.000đ',
    imageSrc: '/assets/en/curated-4.webp',
  },
]

export const PRESS_QUOTE = {
  quote:
    '“ÉN chọn lối đi tĩnh lặng của kiến trúc: để từng cành hoa tự cất lời thay cho những lớp giấy gói phô trương.”',
  source: 'TỪ XƯỞNG HOA ÉN · SÀI GÒN',
  handwrittenTab: 'Ngôn ngữ chất liệu',
  logos: ['GỐM BÁT TRÀNG', 'LỤA BẢO LỘC', 'HOA ĐÀ LẠT'],
}

export const LIVING_SPACES_STACK: LivingSpaceSlide[] = [
  {
    id: 'space-1',
    src: '/assets/en/space-1.webp',
    alt: 'Góc phòng khách tối giản Sài Gòn với bình gốm cắm rum đỏ rượu trên bàn đá bazan cạnh rèm lanh nắng chiều',
    caption: 'Bàn đá bazan cạnh rèm lanh nắng chiều, giữ phom rum đỏ rượu và hồng phấn thanh thoát.',
    location: 'Thảo Điền, TP.HCM',
  },
  {
    id: 'space-2',
    src: '/assets/en/space-2.webp',
    alt: 'Bàn ăn gỗ sồi hun tối trong căn hộ Quận 1 với bình gốm mộc ngà cắm lan hồ điệp phớt kem dưới nắng sáng',
    caption: 'Bình gốm trụ ngà với nhành lan hồ điệp đổ nhẹ trên mặt bàn gỗ sồi hun tối.',
    location: 'Quận 1, TP.HCM',
  },
  {
    id: 'space-3',
    src: '/assets/en/space-3.webp',
    alt: 'Quầy đá bazan tại xưởng ÉN Quận 3 với bát gốm đen kenzan cắm tulip đỏ rượu và hồng kem trong nắng muộn',
    caption: 'Bát gốm đen cắm tulip đỏ rượu, hồng kem và cành mộc trên quầy đá bazan xưởng ÉN.',
    location: 'Xưởng hoa ÉN · Quận 3',
  },
]

export const JOURNAL_GALLERY: JournalTile[] = [
  {
    id: 'journal-1',
    src: '/assets/en/journal-1.webp',
    alt: 'Hoa rum đỏ rượu còn đọng sương sớm và lan hồ điệp phớt hồng trên mặt đá phiến tối',
    presetId: 'do-ruou-quyen-ru',
  },
  {
    id: 'journal-2',
    src: '/assets/en/journal-2.webp',
    alt: 'Bát gốm mộc, kenzan đồng thau và nhành mộc lan trên bàn đá travertine dưới nắng sớm',
    presetId: 'trang-nga-thanh-lich',
  },
  {
    id: 'journal-3',
    src: '/assets/en/journal-3.webp',
    alt: 'Dải ruy-băng lụa màu rượu vang và hồng bụi bên hoa hồng vườn kem trên vải lanh thô',
    presetId: 'hong-phan-lang-man',
  },
  {
    id: 'journal-4',
    src: '/assets/en/journal-4.webp',
    alt: 'Cận cảnh hoa hồng môn trắng ngà và mao lương đỏ rượu ngược sáng phông hồng phấn dịu',
    presetId: 'sac-tim-mong-mo',
  },
]

export const FAQ_ITEMS_EDITORIAL = [
  {
    q: 'Bó hoa thực tế có giống bản phối trong Atelier 3D không?',
    a: 'Có. Dữ liệu cành, bảng màu và loại giấy gói bạn chốt trên Atelier 3D được gửi trực tiếp tới thợ cắm chính. Trước khi giao xe lạnh, ÉN chụp ảnh thành phẩm thực tế dưới ánh sáng ban ngày để bạn duyệt.',
  },
  {
    q: 'ÉN giao hoa trong bao lâu và khu vực nào ở TP.HCM?',
    a: 'Các mẫu trong bộ sưu tập sẵn được cắm mới và giao hỏa tốc trong 2–3 giờ tại các quận nội thành TP.HCM (Quận 1, 2/Thủ Đức, 3, 4, 5, 7, Bình Thạnh, Phú Nhuận). Bó tự phối 3D cần 3–4 giờ chuẩn bị.',
  },
  {
    q: 'Tôi có thể đặt cắm sẵn trong bình gốm thay vì bó giấy không?',
    a: 'Có. Trong Atelier Tự Thiết Kế, chuyển sang bước 04 (Bình gốm) để chọn bình thủy tinh trong, gốm đất nung hoặc sứ mờ — thành phẩm được cắm xốp hoặc nước dưỡng chuyên dụng để trưng bày ngay.',
  },
  {
    q: 'Hoa tươi giữ được bao lâu sau khi nhận?',
    a: 'Mỗi nhành hoa được nhập và xử lý gốc trong sáng sớm cùng ngày, kèm ống tiếp nước sinh học và gói dưỡng hoa. Trong điều kiện phòng mát 22–26°C, hoa giữ phom tươi đẹp từ 4 đến 7 ngày.',
  },
]

const warmedEditorialUrls = new Set<string>()
let warmupRunning = false
const warmupQueue: string[] = []

function pumpEditorialWarmup() {
  if (typeof window === 'undefined' || warmupRunning) return
  warmupRunning = true
  const schedule = (fn: () => void) => {
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback
    if (ric) ric(fn, { timeout: 900 })
    else window.setTimeout(fn, 24)
  }
  const step = () => {
    const url = warmupQueue.shift()
    if (!url) {
      warmupRunning = false
      return
    }
    const img = new Image()
    img.decoding = 'async'
    ;(img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = 'low'
    const done = () => schedule(step)
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(done)
      } else {
        done()
      }
    }
    img.onerror = done
    img.src = url
  }
  schedule(step)
}

export function warmEditorialMedia(scope: 'hero' | 'all' = 'hero'): void {
  if (typeof window === 'undefined') return
  const heroSrc = window.innerWidth <= 900 ? EDITORIAL_HERO.mobileSrc : EDITORIAL_HERO.desktopSrc
  const list: string[] = [
    heroSrc,
    '/assets/en/presets/hong-phan-lang-man.webp',
    '/assets/en/presets/trang-nga-thanh-lich.webp',
    '/assets/en/presets/nang-ha-ruc-ro.webp',
    '/assets/en/presets/do-ruou-quyen-ru.webp',
  ]
  if (scope === 'all') {
    list.push(
      '/assets/en/presets/sac-tim-mong-mo.webp',
      '/assets/en/presets/gio-xanh-binh-yen.webp',
      MONO_SPLIT_BANNER.src,
      MANIFESTO_CONTENT.imageSrc,
      ...ATELIER_CURATED_WORKS.map((w) => w.imageSrc),
      ...LIVING_SPACES_STACK.map((s) => s.src),
      ...JOURNAL_GALLERY.map((j) => j.src),
    )
  }
  for (const url of list) {
    if (!warmedEditorialUrls.has(url)) {
      warmedEditorialUrls.add(url)
      warmupQueue.push(url)
    }
  }
  pumpEditorialWarmup()
}
