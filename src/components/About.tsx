import { useRef, useState, type CSSProperties } from 'react'
import { Icon } from './Icon'
import {
  ATELIER_CURATED_WORKS,
  FAQ_ITEMS_EDITORIAL,
  JOURNAL_GALLERY,
  LIVING_SPACES_STACK,
  MANIFESTO_CONTENT,
} from '../data/editorialMedia'
import { useBouquetStore } from '../store'

interface AboutProps {
  onOpenStudio: () => void
}

export function About({ onOpenStudio }: AboutProps) {
  const applyPreset = useBouquetStore((s) => s.applyPreset)
  const shelfTrackRef = useRef<HTMLDivElement | null>(null)
  const [openFaq, setOpenFaq] = useState<number | null>(0)
  const [spaceIdx, setSpaceIdx] = useState(0)

  const handleOpenPresetInStudio = (presetId: string) => {
    applyPreset(presetId)
    onOpenStudio()
  }

  const nextSpace = () => {
    setSpaceIdx((i) => (i + 1) % LIVING_SPACES_STACK.length)
  }

  const prevSpace = () => {
    setSpaceIdx((i) => (i - 1 + LIVING_SPACES_STACK.length) % LIVING_SPACES_STACK.length)
  }

  const scrollWorks = (dir: -1 | 1) => {
    const el = shelfTrackRef.current
    if (!el) return
    el.scrollBy({ left: Math.max(240, Math.round(el.clientWidth * 0.6)) * dir, behavior: 'smooth' })
  }

  const currentSlide = LIVING_SPACES_STACK[spaceIdx]

  return (
    <>
      {/* Band 5: Split Architectural Manifesto ("Tại sao chọn ÉN") */}
      <section
        id="triet-ly"
        className="ed-manifesto"
        aria-label="Triết lý thẩm mỹ và chất lượng ÉN"
      >
        <div className="ed-manifesto-left">
          <div className="ed-manifesto-inner ed-reveal" data-reveal="manifesto">
            <h2 className="ed-manifesto-title">{MANIFESTO_CONTENT.title}</h2>

            <div className="ed-usp-table">
              {MANIFESTO_CONTENT.rows.map((row) => (
                <div key={row.text} className="ed-usp-row">
                  <Icon name={row.icon} size={17} />
                  <span>{row.text}</span>
                </div>
              ))}
            </div>

            <span className="ed-handwritten ed-manifesto-sign">
              {MANIFESTO_CONTENT.handwrittenNote}
            </span>

            <button
              type="button"
              className="ed-btn-solid is-full"
              onClick={onOpenStudio}
            >
              {MANIFESTO_CONTENT.cta}
            </button>
          </div>
        </div>

        <div className="ed-manifesto-right">
          <img
            src={MANIFESTO_CONTENT.imageSrc}
            alt={MANIFESTO_CONTENT.imageAlt}
            width={860}
            height={960}
            className="ed-manifesto-img"
            loading="eager"
            decoding="async"
            fetchPriority="low"
          />
        </div>
      </section>

      {/* Band 6: Hairline Rule + Single-Row Florist Curated Atelier Editions */}
      <section
        className="ed-shelf"
        aria-label="Tuyển chọn từ nghệ nhân ÉN"
      >
        <div className="ed-shelf-head">
          <h2 className="ed-h2">Tuyển chọn từ nghệ nhân</h2>
          <div className="ed-shelf-tools">
            <div className="ed-carousel-nav" aria-label="Điều hướng hàng tuyển chọn">
              <button
                type="button"
                className="ed-nav-arrow"
                onClick={() => scrollWorks(-1)}
                aria-label="Tác phẩm nghệ nhân trước"
              >
                ←
              </button>
              <button
                type="button"
                className="ed-nav-arrow"
                onClick={() => scrollWorks(1)}
                aria-label="Tác phẩm nghệ nhân sau"
              >
                →
              </button>
            </div>
            <button type="button" className="ed-btn-solid" onClick={onOpenStudio}>
              Thử phối trong 3D
            </button>
          </div>
        </div>

        <div className="ed-carousel-viewport" ref={shelfTrackRef}>
          <div className="ed-carousel-track is-four-fit">
            {ATELIER_CURATED_WORKS.map((work, index) => (
              <article
                key={work.id}
                className="ed-card ed-reveal"
                data-reveal="work"
                style={{ '--stagger': index } as CSSProperties}
              >
                <button
                  type="button"
                  className="ed-card-btn"
                  onClick={() => handleOpenPresetInStudio(work.presetId)}
                  aria-label={`Tải bản phối ${work.nameVi} vào Atelier 3D`}
                >
                  <div className="ed-card-media">
                    <img
                      src={work.imageSrc}
                      alt={work.nameVi}
                      width={1086}
                      height={1448}
                      className="ed-card-img"
                      loading="eager"
                      decoding="async"
                      fetchPriority="low"
                    />
                  </div>
                  <div className="ed-card-info">
                    <h3 className="ed-card-title">{work.nameVi}</h3>
                    <p className="ed-card-sub">{work.subtitleVi}</p>
                    <p className="ed-card-price">{work.priceLabel}</p>
                  </div>
                </button>
              </article>
            ))}
          </div>
        </div>

        <div className="ed-mobile-shelf-cta">
          <button
            type="button"
            className="ed-btn-solid is-full"
            onClick={onOpenStudio}
          >
            Thử phối trong 3D
          </button>
        </div>
      </section>

      {/* Band 7: Deep Burgundy Living Spaces Stack Showcase */}
      <section
        className="ed-spaces-band"
        aria-label="Hoa ÉN trong không gian sống"
      >
        <div className="ed-spaces-grid">
          <div className="ed-spaces-copy ed-reveal" data-reveal="spaces">
            <h2 className="ed-h2">Hiện diện trong không gian sống.</h2>
            <p className="ed-spaces-lead">
              Mỗi bình hoa được tính toán tỷ lệ theo ánh sáng và chất liệu nội thất thực tế tại Sài Gòn.
            </p>

            <div className="ed-spaces-controls">
              <button
                type="button"
                className="ed-stack-btn"
                onClick={prevSpace}
                aria-label="Ảnh không gian trước"
              >
                ←
              </button>
              <button
                type="button"
                className="ed-stack-btn"
                onClick={nextSpace}
                aria-label="Ảnh không gian tiếp theo"
              >
                →
              </button>
              <span className="ed-stack-index">
                0{spaceIdx + 1} / 0{LIVING_SPACES_STACK.length}
              </span>
            </div>
          </div>

          <div className="ed-spaces-stage">
            <div
              className="ed-stack-deck"
              role="button"
              tabIndex={0}
              onClick={nextSpace}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  nextSpace()
                }
              }}
              aria-label={`Chuyển ảnh tiếp theo: ${currentSlide.caption}`}
            >
              {LIVING_SPACES_STACK.map((slide, idx) => {
                const offset =
                  (idx - spaceIdx + LIVING_SPACES_STACK.length) %
                  LIVING_SPACES_STACK.length
                const posClass =
                  offset === 0 ? 'is-front' : offset === 1 ? 'is-next' : 'is-back'
                return (
                  <div key={slide.id} className={`ed-stack-card ${posClass}`}>
                    <img
                      src={slide.src}
                      alt={slide.alt}
                      width={1514}
                      height={1040}
                      loading="eager"
                      decoding="async"
                      fetchPriority={offset === 0 ? 'auto' : 'low'}
                    />
                  </div>
                )
              })}
            </div>
            <p className="ed-spaces-caption">
              {currentSlide.caption} — <span>{currentSlide.location}</span>
            </p>
          </div>
        </div>
      </section>

      {/* Band 8: Framed Journal Row (Follow us / @enfloral.saigon) */}
      <section className="ed-journal ed-reveal" data-reveal="journal" aria-label="Nhật ký xưởng hoa">
        <div className="ed-journal-head">
          <h2 className="ed-h2">Nhật ký xưởng hoa</h2>
          <span className="ed-handwritten">@enfloral.saigon</span>
        </div>

        <div className="ed-journal-frame">
          {JOURNAL_GALLERY.map((tile) => (
            <button
              key={tile.id}
              type="button"
              className="ed-journal-tile"
              onClick={() => handleOpenPresetInStudio(tile.presetId)}
              aria-label={`Mở tác phẩm ${tile.alt} trong Atelier 3D`}
            >
              <img
                src={tile.src}
                alt={tile.alt}
                width={1254}
                height={1254}
                loading="eager"
                decoding="async"
                fetchPriority="low"
              />
            </button>
          ))}
        </div>
      </section>

      {/* Band 9: Centered Architectural FAQ Accordion */}
      <section id="hoi-dap" className="ed-faq-section" aria-label="Câu hỏi thường gặp">
        <div className="ed-faq-inner">
          <h2 className="ed-h2">Câu hỏi thường gặp</h2>

          <div className="ed-faq-list">
            {FAQ_ITEMS_EDITORIAL.map((item, idx) => {
              const isOpen = openFaq === idx
              return (
                <div
                  key={item.q}
                  className={`ed-faq-item${isOpen ? ' is-open' : ''}`}
                >
                  <button
                    type="button"
                    className="ed-faq-trigger"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                  >
                    <span>{item.q}</span>
                    <span className="ed-faq-chevron" aria-hidden="true">
                      <Icon name="chevronDown" size={16} />
                    </span>
                  </button>
                  {isOpen && <div className="ed-faq-panel">{item.a}</div>}
                </div>
              )
            })}
          </div>
        </div>
      </section>
    </>
  )
}
