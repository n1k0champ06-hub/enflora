import { useEffect, useMemo, useState } from 'react'
import { Icon } from './Icon'
import {
  RIBBON_META,
  RIBBON_OPTIONS,
  WRAP_META,
  calculatePricing,
  vnd,
  type BouquetPreset,
} from '../data/catalog'
import { useBouquetStore } from '../store'
import { useShopStore } from '../shopStore'

interface ProductQuickViewModalProps {
  preset: BouquetPreset | null
  onClose: () => void
  onCustomizeInStudio: (presetId: string) => void
}

const WRAP_CHOICES = [
  'wrap_blush',
  'wrap_ivory',
  'wrap_sage',
  'wrap_kraft',
  'wrap_charcoal',
]

export function ProductQuickViewModal({
  preset,
  onClose,
  onCustomizeInStudio,
}: ProductQuickViewModalProps) {
  const productsByKey = useBouquetStore((s) => s.productsByKey)
  const addItem = useShopStore((s) => s.addItem)
  const setDrawerOpen = useShopStore((s) => s.setDrawerOpen)

  const [selectedHolder, setSelectedHolder] = useState('')
  const [selectedRibbon, setSelectedRibbon] = useState('')
  const [activeTab, setActiveTab] = useState<'details' | 'care'>('details')

  useEffect(() => {
    if (!preset) return
    setSelectedHolder(preset.holder)
    setSelectedRibbon(preset.ribbon)
    setActiveTab('details')
  }, [preset])

  useEffect(() => {
    if (!preset) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [preset, onClose])

  const stemSummary = useMemo(() => {
    if (!preset) return []
    const counts = new Map<string, number>()
    for (const key of preset.picks) {
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    const rows: Array<{ key: string; name: string; count: number }> = []
    for (const [key, count] of counts.entries()) {
      const prod = productsByKey.get(key)
      rows.push({ key, name: prod?.nameVi ?? key, count })
    }
    return rows
  }, [preset, productsByKey])

  const totalVnd = useMemo(() => {
    if (!preset) return 0
    if (productsByKey.size === 0) return preset.priceHintVnd ?? 450000
    const holder = selectedHolder || preset.holder
    const ribbon = selectedRibbon || preset.ribbon
    const pickItems = preset.picks.map((product, i) => ({ uid: i + 1, product }))
    return calculatePricing(pickItems, productsByKey, holder, ribbon).total
  }, [preset, productsByKey, selectedHolder, selectedRibbon])

  if (!preset) return null

  const activeHolder = selectedHolder || preset.holder
  const activeRibbon = selectedRibbon || preset.ribbon
  const wrapChoices = WRAP_CHOICES.includes(preset.holder)
    ? WRAP_CHOICES
    : [preset.holder, ...WRAP_CHOICES.slice(0, 4)]

  const ribbonChoices = RIBBON_OPTIONS.filter(
    (r) => r.id === preset.ribbon || r.id === 'ribbon_cream' || r.id === 'ribbon_wine' || r.id === 'none',
  )

  const handleAddToCart = () => {
    const wrapName = WRAP_META[activeHolder]?.nameVi ?? 'Giấy gói'
    const ribbonName =
      activeRibbon !== 'none' ? RIBBON_META[activeRibbon]?.nameVi ?? '' : ''
    addItem(
      {
        id: `preset-${preset.id}-${activeHolder}-${activeRibbon}`,
        name: preset.nameVi,
        unitPriceVnd: totalVnd,
        summary: `${preset.noteVi} · Giấy ${wrapName}${ribbonName ? ` · ${ribbonName}` : ''}`,
        thumb: `/assets/en/presets/${preset.id}.webp`,
        orderSpec: {
          kind: 'preset',
          presetId: preset.id,
          holder: activeHolder,
          ribbon: activeRibbon,
        },
      },
      1,
    )
    onClose()
    setDrawerOpen(true)
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="bw-qv-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bw-qv-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="bw-qv-close"
          onClick={onClose}
          aria-label="Đóng xem nhanh"
        >
          <Icon name="close" size={20} />
        </button>

        <div className="bw-qv-media">
          <img
            src={`/assets/en/presets/${preset.id}.webp`}
            alt={preset.nameVi}
            className="bw-qv-img"
          />
        </div>

        <div className="bw-qv-body">
          <div className="bw-qv-head">
            <p className="bw-qv-eyebrow">Bộ sưu tập ÉN · {preset.picks.length} cành</p>
            <h2 id="bw-qv-title" className="bw-qv-title">
              {preset.nameVi}
            </h2>
            <p className="bw-qv-price">{vnd(totalVnd)}</p>
          </div>

          <div className="bw-qv-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'details'}
              className={`bw-qv-tab${activeTab === 'details' ? ' is-active' : ''}`}
              onClick={() => setActiveTab('details')}
            >
              Thành phần hoa
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'care'}
              className={`bw-qv-tab${activeTab === 'care' ? ' is-active' : ''}`}
              onClick={() => setActiveTab('care')}
            >
              Giao &amp; Bảo quản
            </button>
          </div>

          <div className="bw-qv-tabpanels">
            <div className={`bw-qv-tabpane${activeTab !== 'details' ? ' is-hidden' : ''}`} aria-hidden={activeTab !== 'details'}>
              <p className="bw-qv-desc">{preset.noteVi}.</p>
              {stemSummary.length > 0 && (
                <ul className="bw-qv-stems">
                  {stemSummary.slice(0, 6).map((s) => (
                    <li key={s.key}>
                      <span>{s.name}</span>
                      <span>×{s.count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className={`bw-qv-tabpane${activeTab !== 'care' ? ' is-hidden' : ''}`} aria-hidden={activeTab !== 'care'}>
              <p className="bw-qv-desc">
                Hoa tươi được cắt gốc giữ ẩm trong ống nước sinh học, kèm gói dưỡng hoa và thiệp viết tay. ÉN chụp ảnh thành phẩm gửi bạn duyệt trước khi giao trong ngày tại TP.HCM.
              </p>
            </div>
          </div>

          <div className="bw-qv-options">
            <p className="bw-qv-opt-label">Chọn giấy gói</p>
            <div className="bw-qv-variant-box" role="radiogroup" aria-label="Chọn giấy gói">
              {wrapChoices.map((wrapId) => {
                const meta = WRAP_META[wrapId]
                if (!meta) return null
                const checked = activeHolder === wrapId
                return (
                  <button
                    key={wrapId}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    className={`bw-qv-variant-row${checked ? ' is-selected' : ''}`}
                    onClick={() => setSelectedHolder(wrapId)}
                  >
                    <span className="bw-qv-variant-left">
                      <span
                        className="bw-qv-radio-dot"
                        aria-hidden="true"
                      />
                      <span
                        className="swatch-dot"
                        style={{ backgroundColor: meta.swatch }}
                        aria-hidden="true"
                      />
                      <span>{meta.nameVi}</span>
                    </span>
                    <span className="bw-qv-variant-note">
                      {wrapId === preset.holder ? 'Mặc định' : 'Đổi miễn phí'}
                    </span>
                  </button>
                )
              })}
            </div>

            <p className="bw-qv-opt-label">Dây nơ lụa</p>
            <div className="bw-qv-ribbon-row">
              {ribbonChoices.map((r) => {
                const checked = activeRibbon === r.id
                return (
                  <button
                    key={r.id}
                    type="button"
                    className={`bw-qv-ribbon-chip${checked ? ' is-selected' : ''}`}
                    aria-pressed={checked}
                    onClick={() => setSelectedRibbon(r.id)}
                  >
                    <span
                      className="swatch-dot"
                      style={{ backgroundColor: r.color }}
                      aria-hidden="true"
                    />
                    <span>{r.nameVi}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="bw-qv-actions">
            <button
              type="button"
              className="btn-primary bw-qv-add"
              onClick={handleAddToCart}
            >
              Thêm vào giỏ hàng · {vnd(totalVnd)}
            </button>
            <button
              type="button"
              className="btn-secondary bw-qv-studio"
              onClick={() => {
                onClose()
                onCustomizeInStudio(preset.id)
              }}
            >
              Tùy chỉnh từng cành trong Studio
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
