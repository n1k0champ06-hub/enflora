import { useEffect, useMemo, useState, type DragEvent, type FormEvent } from 'react'
import { Icon } from './Icon'
import {
  ASSET_ROOT,
  RIBBON_OPTIONS,
  ROLE_LABELS,
  VASE_META,
  WRAP_META,
  vnNorm,
  vnd,
} from '../data/catalog'
import { DESCRIBE_EXAMPLES, type DescribeResult } from '../lib/describe'
import {
  MAX_PICKS,
  useBouquetStore,
  type PanelTab,
  type RoleFilter,
} from '../store'

const TABS: { id: PanelTab; step: string; label: string }[] = [
  { id: 'flowers', step: '01', label: 'Hoa' },
  { id: 'wrap', step: '02', label: 'Giấy gói' },
  { id: 'ribbon', step: '03', label: 'Dây nơ' },
  { id: 'vase', step: '04', label: 'Bình gốm' },
]

const ROLE_FILTERS: { id: RoleFilter; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'focal', label: ROLE_LABELS.focal },
  { id: 'secondary', label: ROLE_LABELS.secondary },
  { id: 'filler', label: ROLE_LABELS.filler },
  { id: 'greenery', label: ROLE_LABELS.greenery },
]

const INITIAL_FLOWERS = 9
const FLOWER_STEP = 12

export function Panel() {
  const ready = useBouquetStore((s) => s.ready)
  const products = useBouquetStore((s) => s.products)
  const containers = useBouquetStore((s) => s.containers)
  const picks = useBouquetStore((s) => s.picks)
  const paper = useBouquetStore((s) => s.paper)
  const holder = useBouquetStore((s) => s.holder)
  const ribbon = useBouquetStore((s) => s.ribbon)
  const autoGreenery = useBouquetStore((s) => s.autoGreenery)
  const tab = useBouquetStore((s) => s.tab)
  const roleFilter = useBouquetStore((s) => s.roleFilter)
  const search = useBouquetStore((s) => s.search)

  const addProduct = useBouquetStore((s) => s.addProduct)
  const describeFromText = useBouquetStore((s) => s.describeFromText)
  const setHolder = useBouquetStore((s) => s.setHolder)
  const setRibbon = useBouquetStore((s) => s.setRibbon)
  const setAutoGreenery = useBouquetStore((s) => s.setAutoGreenery)
  const setTab = useBouquetStore((s) => s.setTab)
  const setRoleFilter = useBouquetStore((s) => s.setRoleFilter)
  const setSearch = useBouquetStore((s) => s.setSearch)

  const [visibleCount, setVisibleCount] = useState(INITIAL_FLOWERS)
  const [describeOpen, setDescribeOpen] = useState(false)
  const [describeText, setDescribeText] = useState('')
  const [describeFeedback, setDescribeFeedback] = useState<DescribeResult | null>(null)

  const countsByKey = useMemo(() => {
    const map = new Map<string, number>()
    for (const p of picks) {
      map.set(p.product, (map.get(p.product) ?? 0) + 1)
    }
    return map
  }, [picks])

  const filteredProducts = useMemo(() => {
    const q = vnNorm(search.trim())
    return products.filter((p) => {
      if (roleFilter !== 'all' && p.role !== roleFilter) return false
      if (!q) return true
      const hay = vnNorm(
        `${p.nameVi} ${p.varietyVi} ${p.colourVi} ${p.name} ${p.variety}`,
      )
      return hay.includes(q)
    })
  }, [products, roleFilter, search])

  const wraps = useMemo(
    () => containers.filter((c) => c.kind === 'wrap'),
    [containers],
  )
  const vases = useMemo(
    () => containers.filter((c) => c.kind === 'vase'),
    [containers],
  )

  useEffect(() => {
    setVisibleCount(INITIAL_FLOWERS)
  }, [search, roleFilter])

  const shownProducts = useMemo(
    () => filteredProducts.slice(0, visibleCount),
    [filteredProducts, visibleCount],
  )

  const remainingFlowers = Math.max(0, filteredProducts.length - shownProducts.length)
  const isUsingVase = holder.startsWith('vase_')
  const isAtCap = picks.length >= MAX_PICKS

  const handleDragStart = (e: DragEvent<HTMLButtonElement>, key: string) => {
    e.dataTransfer.setData('text/flower-key', key)
    e.dataTransfer.effectAllowed = 'copy'
  }

  const runDescribe = (raw: string) => {
    const clean = raw.trim()
    if (!clean) return
    const res = describeFromText(clean)
    if (res) {
      setDescribeFeedback(res)
    }
  }

  const handleDescribeSubmit = (e: FormEvent) => {
    e.preventDefault()
    runDescribe(describeText)
  }

  return (
    <section className="studio-catalog" aria-label="Kho nguyên liệu hoa">
      <div className="studio-step-tabs" role="tablist" aria-label="Các bước phối bó hoa">
        {TABS.map((t) => {
          const active = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`studio-tab-btn${active ? ' is-active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              <span className="studio-tab-step" aria-hidden="true">
                {t.step}
              </span>
              <span>{t.label}</span>
            </button>
          )
        })}
      </div>

      {tab === 'flowers' && (
        <div className="studio-catalog-pane">
          <div className="describe-box">
            <button
              type="button"
              className={`describe-toggle${describeOpen ? ' is-open' : ''}`}
              aria-expanded={describeOpen}
              onClick={() => setDescribeOpen((v) => !v)}
            >
              <span className="describe-toggle-label">
                <Icon name="sparkle" size={16} />
                <span>Phối nhanh bằng mô tả tiếng Việt</span>
              </span>
              <Icon
                name="chevronDown"
                size={16}
                className={describeOpen ? 'describe-chevron is-open' : 'describe-chevron'}
              />
            </button>

            {describeOpen && (
              <div className="describe-panel">
                <form className="describe-form" onSubmit={handleDescribeSubmit}>
                  <input
                    id="en-studio-describe"
                    name="studioDescribe"
                    type="text"
                    className="describe-input"
                    value={describeText}
                    onChange={(e) => setDescribeText(e.target.value)}
                    placeholder="Ví dụ: Bó sinh nhật tông hồng trắng có mẫu đơn, tầm 800k"
                    aria-label="Mô tả bó hoa mong muốn"
                  />
                  <button
                    type="submit"
                    className="btn-primary describe-submit"
                    disabled={!ready || !describeText.trim()}
                  >
                    Phối ngay
                  </button>
                </form>

                <div className="describe-examples" aria-label="Gợi ý mô tả mẫu">
                  {DESCRIBE_EXAMPLES.slice(0, 3).map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      className="describe-example-btn"
                      onClick={() => {
                        setDescribeText(sample)
                        runDescribe(sample)
                      }}
                    >
                      {sample}
                    </button>
                  ))}
                </div>

                {describeFeedback && (
                  <div className="describe-result" role="status">
                    {describeFeedback.summaryVi && (
                      <p className="describe-summary">{describeFeedback.summaryVi}</p>
                    )}
                    {describeFeedback.notesVi.map((n) => (
                      <p key={n} className="describe-note">
                        • {n}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="studio-filter-row">
            <div className="search-wrap studio-search-box">
              <span className="search-icon" aria-hidden="true">
                <Icon name="search" size={17} />
              </span>
              <input
                id="en-studio-search"
                name="studioSearch"
                type="search"
                className="search-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm hoa hồng, mẫu đơn, tulip..."
                aria-label="Tìm kiếm loài hoa"
              />
              {search && (
                <button
                  type="button"
                  className="search-clear"
                  onClick={() => setSearch('')}
                  aria-label="Xoá từ khoá tìm kiếm"
                >
                  <Icon name="close" size={16} />
                </button>
              )}
            </div>

            <div className="role-chips" role="group" aria-label="Lọc nhóm hoa">
              {ROLE_FILTERS.map((f) => {
                const active = roleFilter === f.id
                return (
                  <button
                    key={f.id}
                    type="button"
                    className={`chip-btn${active ? ' is-active' : ''}`}
                    aria-pressed={active}
                    onClick={() => setRoleFilter(f.id)}
                  >
                    {f.label}
                  </button>
                )
              })}
            </div>
          </div>

          {isAtCap && (
            <p className="cap-notice" role="status">
              Bó hoa đã đạt tối đa {MAX_PICKS} cành. Gỡ bớt cành bên sân khấu trái để thêm loài hoa mới.
            </p>
          )}

          {!ready ? (
            <div className="panel-loading">Đang chuẩn bị vườn hoa ÉN...</div>
          ) : filteredProducts.length === 0 ? (
            <div className="panel-empty">
              <p>Không tìm thấy loài hoa phù hợp với “{search}”.</p>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setSearch('')
                  setRoleFilter('all')
                }}
              >
                Xem tất cả các loài hoa
              </button>
            </div>
          ) : (
            <>
              <div className="studio-cards-grid">
                {shownProducts.map((p) => {
                  const count = countsByKey.get(p.key) ?? 0
                  const stockReached = count >= p.stock
                  const cardDisabled = isAtCap || stockReached
                  return (
                    <button
                      key={p.key}
                      type="button"
                      className={`studio-item-card${count > 0 ? ' is-picked' : ''}${stockReached ? ' is-stock-limit' : ''}`}
                      onClick={() => addProduct(p.key)}
                      disabled={cardDisabled}
                      draggable={!cardDisabled}
                      onDragStart={(e) => handleDragStart(e, p.key)}
                      aria-label={`Thêm ${p.nameVi}, ${vnd(p.priceVnd)}${stockReached ? ' (Đã đạt giới hạn kho)' : ''}`}
                    >
                      <div className="studio-item-media">
                        <img
                          src={p.thumb}
                          alt={p.nameVi}
                          className="studio-item-img"
                          loading="lazy"
                          decoding="async"
                        />
                        {count > 0 && (
                          <span className="studio-item-count-box" aria-hidden="true">
                            {count}
                          </span>
                        )}
                      </div>
                      <div className="studio-item-body">
                        <span className="studio-item-name">{p.nameVi}</span>
                        <span className="studio-item-price">
                          {stockReached
                            ? `${vnd(p.priceVnd)} · Đủ tồn kho (${p.stock})`
                            : vnd(p.priceVnd)}
                        </span>
                      </div>
                    </button>
                  )
                })}
              </div>

              {(remainingFlowers > 0 || visibleCount > INITIAL_FLOWERS) && (
                <div className="studio-expand-row">
                  {remainingFlowers > 0 && (
                    <button
                      type="button"
                      className="btn-secondary studio-more-btn"
                      onClick={() => setVisibleCount((n) => n + FLOWER_STEP)}
                    >
                      Xem thêm {Math.min(FLOWER_STEP, remainingFlowers)} loài hoa ({remainingFlowers})
                    </button>
                  )}
                  {visibleCount > INITIAL_FLOWERS && (
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => setVisibleCount(INITIAL_FLOWERS)}
                    >
                      Thu gọn
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'wrap' && (
        <div className="studio-catalog-pane">
          <div className="toggle-card">
            <div className="toggle-copy">
              <span className="toggle-title">Tự động thêm lá xanh đệm</span>
              <span className="toggle-desc">
                Tự phối lá bạch đàn và tán xanh giúp bó hoa xòe tự nhiên
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoGreenery}
              aria-label="Tự động thêm lá xanh đệm"
              className={`switch-btn${autoGreenery ? ' is-on' : ''}`}
              onClick={() => setAutoGreenery(!autoGreenery)}
            >
              <span className="switch-track" aria-hidden="true">
                <span className="switch-thumb" />
              </span>
            </button>
          </div>

          <p className="studio-sub-label">Chọn chất liệu &amp; tông giấy gói</p>
          <div className="studio-cards-grid">
            {wraps.map((c) => {
              const meta = WRAP_META[c.id] ?? {
                nameVi: c.id,
                swatch: '#D8CFC2',
              }
              const active = holder === c.id
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`studio-item-card${active ? ' is-picked' : ''}`}
                  aria-pressed={active}
                  onClick={() => setHolder(c.id)}
                >
                  <div className="studio-item-media">
                    <img
                      src={`${ASSET_ROOT}${c.front}`}
                      alt={meta.nameVi}
                      className="studio-item-img"
                      loading="lazy"
                      decoding="async"
                    />
                    {active && (
                      <span className="studio-item-count-box" aria-hidden="true">
                        ✓
                      </span>
                    )}
                  </div>
                  <div className="studio-item-body">
                    <div className="holder-name-row">
                      <span
                        className="swatch-dot"
                        style={{ backgroundColor: meta.swatch }}
                        aria-hidden="true"
                      />
                      <span className="studio-item-name">{meta.nameVi}</span>
                    </div>
                    <span className="studio-item-sub">Đã gồm công gói</span>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {tab === 'ribbon' && (
        <div className="studio-catalog-pane">
          {isUsingVase && (
            <div className="ribbon-vase-notice">
              <p>
                Dây nơ chỉ đính lên cổ bó hoa giấy gói. Hiện bạn đang cắm trong bình gốm.
              </p>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setHolder(paper)}
              >
                Đổi sang giấy gói ({WRAP_META[paper]?.nameVi ?? 'Giấy gói'})
              </button>
            </div>
          )}

          <p className="studio-sub-label">Chọn dây nơ lụa hoặc nhung thắt cổ bó</p>
          <div className="studio-cards-grid">
            {RIBBON_OPTIONS.map((r) => {
              const active = ribbon === r.id
              const isNone = r.id === 'none'
              return (
                <button
                  key={r.id}
                  type="button"
                  className={`studio-item-card${active ? ' is-picked' : ''}`}
                  aria-pressed={active}
                  onClick={() => setRibbon(r.id)}
                >
                  <div className="studio-item-media ribbon-stage-mat">
                    {isNone ? (
                      <span className="ribbon-none-mark" aria-hidden="true">
                        <Icon name="close" size={22} />
                      </span>
                    ) : (
                      <span
                        className="ribbon-bow-swatch"
                        style={{
                          background: `linear-gradient(135deg, ${r.sheen} 0%, ${r.color} 52%, ${r.shade} 100%)`,
                        }}
                        aria-hidden="true"
                      >
                        <Icon name="ribbon" size={24} />
                      </span>
                    )}
                    {active && (
                      <span className="studio-item-count-box" aria-hidden="true">
                        ✓
                      </span>
                    )}
                  </div>
                  <div className="studio-item-body">
                    <div className="holder-name-row">
                      <span
                        className="swatch-dot"
                        style={{ backgroundColor: r.color }}
                        aria-hidden="true"
                      />
                      <span className="studio-item-name">{r.nameVi}</span>
                    </div>
                    <span className="studio-item-sub">
                      {r.priceVnd === 0 ? 'Miễn phí' : `+${vnd(r.priceVnd)}`}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {tab === 'vase' && (
        <div className="studio-catalog-pane">
          {isUsingVase && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setHolder(paper)}
            >
              Quay lại giấy gói ({WRAP_META[paper]?.nameVi ?? 'Giấy gói'})
            </button>
          )}

          <p className="studio-sub-label">Cắm sẵn trong bình thuỷ tinh &amp; gốm thủ công</p>
          <div className="studio-cards-grid">
            {vases.map((c) => {
              const meta = VASE_META[c.id] ?? {
                nameVi: c.id,
                priceVnd: 140000,
                swatch: '#D8CFC2',
              }
              const active = holder === c.id
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`studio-item-card${active ? ' is-picked' : ''}`}
                  aria-pressed={active}
                  onClick={() => setHolder(c.id)}
                >
                  <div className="studio-item-media">
                    <img
                      src={`${ASSET_ROOT}${c.front}`}
                      alt={meta.nameVi}
                      className="studio-item-img"
                      loading="lazy"
                      decoding="async"
                    />
                    {active && (
                      <span className="studio-item-count-box" aria-hidden="true">
                        ✓
                      </span>
                    )}
                  </div>
                  <div className="studio-item-body">
                    <div className="holder-name-row">
                      <span
                        className="swatch-dot"
                        style={{ backgroundColor: meta.swatch }}
                        aria-hidden="true"
                      />
                      <span className="studio-item-name">{meta.nameVi}</span>
                    </div>
                    <span className="studio-item-sub">+{vnd(meta.priceVnd)}</span>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}
