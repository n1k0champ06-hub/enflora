import { useMemo, useRef, useState, type CSSProperties } from 'react'
import { AiAdvisorDrawer } from './AiAdvisorDrawer'
import { ProductQuickViewModal } from './ProductQuickViewModal'
import {
  PRESETS_VI,
  calculatePricing,
  vnd,
  type BouquetPreset,
} from '../data/catalog'
import { calculatePricingFromKeys } from '../data/sharedCatalog'
import { MONO_SPLIT_BANNER, PRESS_QUOTE } from '../data/editorialMedia'
import { useBouquetStore } from '../store'
import type { AdvisorCriteria } from '../types/shop'

interface ReadyBouquetsProps {
  onOpenStudio: () => void
}

function matchesAdvisorFilter(
  preset: BouquetPreset,
  criteria: AdvisorCriteria,
): boolean {
  const { occasion, flowerType, color, budget } = criteria
  const occMatch =
    !occasion || occasion === 'Dịp khác' || preset.tags.occasions.includes(occasion)
  const flowerMatch =
    !flowerType ||
    flowerType === 'Mix nhiều loại' ||
    preset.tags.flowerTypes.includes(flowerType)
  const colorMatch =
    !color || color === 'Nhiều màu' || preset.tags.colors.includes(color)

  const approxVnd = preset.priceHintVnd ?? 500000
  let budgetMatch = true
  if (budget === 'Dưới 300.000đ') budgetMatch = approxVnd <= 350000
  else if (budget === '300.000đ – 500.000đ')
    budgetMatch = approxVnd >= 280000 && approxVnd <= 560000
  else if (budget === '500.000đ – 1.000.000đ')
    budgetMatch = approxVnd >= 480000 && approxVnd <= 1050000
  else if (budget === 'Trên 1.000.000đ') budgetMatch = approxVnd >= 900000

  return occMatch && flowerMatch && colorMatch && budgetMatch
}

export function ReadyBouquets({ onOpenStudio }: ReadyBouquetsProps) {
  const productsByKey = useBouquetStore((s) => s.productsByKey)
  const applyPreset = useBouquetStore((s) => s.applyPreset)

  const trackRef = useRef<HTMLDivElement | null>(null)
  const [advisorOpen, setAdvisorOpen] = useState(false)
  const [filterCriteria, setFilterCriteria] = useState<AdvisorCriteria | null>(null)
  const [quickViewPreset, setQuickViewPreset] = useState<BouquetPreset | null>(null)

  const getPresetPrice = (preset: BouquetPreset): number => {
    if (productsByKey.size === 0) {
      return calculatePricingFromKeys(preset.picks, preset.holder, preset.ribbon).total
    }
    const pickItems = preset.picks.map((product, i) => ({ uid: i + 1, product }))
    return calculatePricing(pickItems, productsByKey, preset.holder, preset.ribbon).total
  }

  const visiblePresets = useMemo(() => {
    if (!filterCriteria) return PRESETS_VI
    return PRESETS_VI.filter((p) => matchesAdvisorFilter(p, filterCriteria))
  }, [filterCriteria])

  const handleCustomizeInStudio = (presetId: string) => {
    applyPreset(presetId)
    onOpenStudio()
  }

  const scrollRow = (dir: -1 | 1) => {
    const el = trackRef.current
    if (!el) return
    const delta = Math.max(260, Math.round(el.clientWidth * 0.62)) * dir
    el.scrollBy({ left: delta, behavior: 'smooth' })
  }

  return (
    <>
      {/* Band 2: Single-Row Collection Carousel (Centered Subject · Clean Minimal Ground) */}
      <section
        id="bo-co-san"
        className="ed-shelf"
        aria-label="Bộ sưu tập hoa theo mùa"
      >
        <div className="ed-shelf-head">
          <h2 className="ed-h2">Bộ sưu tập theo mùa</h2>

          <div className="ed-shelf-tools">
            {filterCriteria && (
              <button
                type="button"
                className="ed-filter-clear"
                onClick={() => setFilterCriteria(null)}
              >
                Xóa bộ lọc ({visiblePresets.length})
              </button>
            )}
            <div className="ed-carousel-nav" aria-label="Điều hướng hàng sản phẩm">
              <button
                type="button"
                className="ed-nav-arrow"
                onClick={() => scrollRow(-1)}
                aria-label="Xem tác phẩm phía trước"
              >
                ←
              </button>
              <button
                type="button"
                className="ed-nav-arrow"
                onClick={() => scrollRow(1)}
                aria-label="Xem thêm tác phẩm tiếp theo"
              >
                →
              </button>
            </div>
            <button
              type="button"
              className="ed-btn-solid"
              onClick={() => setAdvisorOpen(true)}
            >
              Lọc &amp; Tư vấn AI
            </button>
          </div>
        </div>

        {visiblePresets.length === 0 ? (
          <div style={{ padding: '40px var(--ed-gutter)' }}>
            <p className="ed-card-sub" style={{ marginBottom: 16 }}>
              Chưa có mẫu bó sẵn trùng mọi tiêu chí bạn chọn.
            </p>
            <button
              type="button"
              className="ed-btn-solid"
              onClick={() => setFilterCriteria(null)}
            >
              Hiển thị tất cả tác phẩm
            </button>
          </div>
        ) : (
          <div className="ed-carousel-viewport" ref={trackRef}>
            <div className="ed-carousel-track">
              {visiblePresets.map((preset, index) => {
                const priceVnd = getPresetPrice(preset)
                return (
                  <article
                    key={preset.id}
                    className="ed-card ed-reveal"
                    data-reveal="card"
                    style={{ '--stagger': index } as CSSProperties}
                  >
                    <button
                      type="button"
                      className="ed-card-btn"
                      onClick={() => setQuickViewPreset(preset)}
                      aria-label={`Xem nhanh tác phẩm ${preset.nameVi}, giá ${vnd(priceVnd)}`}
                    >
                      <div className="ed-card-media">
                        <img
                          src={`/assets/en/presets/${preset.id}.webp`}
                          alt={preset.nameVi}
                          width={1086}
                          height={1448}
                          className="ed-card-img"
                          loading="eager"
                          decoding="async"
                          fetchPriority={index < 4 ? 'high' : 'low'}
                        />
                      </div>
                      <div className="ed-card-info">
                        <h3 className="ed-card-title">{preset.nameVi}</h3>
                        <p className="ed-card-price">{vnd(priceVnd)}</p>
                      </div>
                    </button>
                  </article>
                )
              })}
            </div>
          </div>
        )}

        <div className="ed-mobile-shelf-cta">
          <button
            type="button"
            className="ed-btn-solid is-full"
            onClick={() => setAdvisorOpen(true)}
          >
            {filterCriteria ? `Lọc lại (${visiblePresets.length})` : 'Lọc & Tư vấn AI'}
          </button>
        </div>
      </section>

      {/* Architectural 1px Horizontal Divider + 62/38 Asymmetric Image-Left Split */}
      <div className="ed-divider-wrap" aria-hidden="true">
        <hr className="ed-divider-line" />
      </div>

      <section
        className="ed-asymmetric-section ed-reveal"
        data-reveal="banner"
        aria-label="Ý nghĩa đằng sau mỗi nhành hoa"
      >
        <div className="ed-asymmetric-grid">
          <div className="ed-asymmetric-media">
            <img
              src={MONO_SPLIT_BANNER.src}
              alt={MONO_SPLIT_BANNER.alt}
              width={1586}
              height={992}
              className="ed-asymmetric-img"
              loading="eager"
              decoding="async"
              fetchPriority="low"
            />
          </div>

          <div className="ed-asymmetric-copy">
            <h2 className="ed-asymmetric-title">{MONO_SPLIT_BANNER.title}</h2>
            <p className="ed-asymmetric-sub">{MONO_SPLIT_BANNER.subtitle}</p>
            <button
              type="button"
              className="ed-btn-solid"
              onClick={() => handleCustomizeInStudio(MONO_SPLIT_BANNER.presetId)}
            >
              {MONO_SPLIT_BANNER.cta}
            </button>
          </div>
        </div>
      </section>

      {/* Band 4: Centered Editorial Quote + Architectural Hairline Materials Frame */}
      <section className="ed-quotes ed-reveal" data-reveal="quote" aria-label="Nhận định biên tập">
        <blockquote className="ed-quote-text">{PRESS_QUOTE.quote}</blockquote>
        <p className="ed-quote-by">{PRESS_QUOTE.source}</p>

        <div className="ed-press-box">
          <div className="ed-press-tab-row">
            <span className="ed-handwritten">{PRESS_QUOTE.handwrittenTab}</span>
          </div>
          <div className="ed-press-logos" aria-label="Chất liệu đặc trưng">
            {PRESS_QUOTE.logos.map((logo) => (
              <span key={logo} className="ed-press-wordmark">
                {logo}
              </span>
            ))}
          </div>
        </div>
      </section>

      <AiAdvisorDrawer
        open={advisorOpen}
        filterActive={filterCriteria}
        onClose={() => setAdvisorOpen(false)}
        onApplyFilter={(c) => setFilterCriteria(c)}
        onClearFilter={() => setFilterCriteria(null)}
        onOpenStudio={onOpenStudio}
      />

      <ProductQuickViewModal
        preset={quickViewPreset}
        onClose={() => setQuickViewPreset(null)}
        onCustomizeInStudio={handleCustomizeInStudio}
      />
    </>
  )
}
