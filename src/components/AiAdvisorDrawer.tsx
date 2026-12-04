import { useEffect, useState } from 'react'
import { Icon } from './Icon'
import { useBouquetStore } from '../store'
import type { AdvisorCriteria, AiRecommendation } from '../types/shop'

export const OCCASIONS = [
  'Sinh nhật',
  'Kỷ niệm / Tình yêu',
  'Khai trương',
  'Chúc mừng / Tốt nghiệp',
  'Cưới hỏi',
  'Cảm ơn',
  'Dịp khác',
]

export const FLOWER_TYPES = [
  'Hoa hồng',
  'Hoa tulip',
  'Hoa cúc',
  'Hướng dương',
  'Cẩm tú cầu',
  'Hoa lan',
  'Mix nhiều loại',
]

export const COLORS = [
  'Hồng pastel',
  'Đỏ',
  'Trắng',
  'Vàng / Cam',
  'Tím',
  'Xanh pastel',
  'Nhiều màu',
]

export const BUDGETS = [
  'Dưới 300.000đ',
  '300.000đ – 500.000đ',
  '500.000đ – 1.000.000đ',
  'Trên 1.000.000đ',
]

interface AiAdvisorDrawerProps {
  open: boolean
  filterActive: AdvisorCriteria | null
  onClose: () => void
  onApplyFilter: (criteria: AdvisorCriteria) => void
  onClearFilter: () => void
  onOpenStudio: () => void
}

export function AiAdvisorDrawer({
  open,
  filterActive,
  onClose,
  onApplyFilter,
  onClearFilter,
  onOpenStudio,
}: AiAdvisorDrawerProps) {
  const applyRecipe = useBouquetStore((s) => s.applyRecipe)
  const setRibbon = useBouquetStore((s) => s.setRibbon)

  const [occasion, setOccasion] = useState(OCCASIONS[0])
  const [flowerType, setFlowerType] = useState(FLOWER_TYPES[6])
  const [color, setColor] = useState(COLORS[6])
  const [budget, setBudget] = useState(BUDGETS[1])
  const [note, setNote] = useState('')
  const [openGroup, setOpenGroup] = useState<'color' | 'occasion' | 'flower' | 'budget'>('color')

  const [loadingAi, setLoadingAi] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)
  const [aiResult, setAiResult] = useState<AiRecommendation | null>(null)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const handleApplyFilter = () => {
    onApplyFilter({ occasion, flowerType, color, budget, note })
    onClose()
  }

  const handleResetAll = () => {
    setOccasion(OCCASIONS[0])
    setFlowerType(FLOWER_TYPES[6])
    setColor(COLORS[6])
    setBudget(BUDGETS[1])
    setNote('')
    onClearFilter()
    onClose()
  }

  const handleAskAi = async () => {
    setLoadingAi(true)
    setAiError(null)
    try {
      const res = await fetch('/api/ai/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ occasion, flowerType, color, budget, note }),
      })
      if (!res.ok) {
        throw new Error('Không thể nhận gợi ý lúc này, vui lòng thử lại.')
      }
      const data = (await res.json()) as AiRecommendation
      setAiResult(data)
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Có lỗi xảy ra khi gọi AI gợi ý.',
      )
    } finally {
      setLoadingAi(false)
    }
  }

  const handleOpenAiInStudio = () => {
    if (!aiResult) return
    applyRecipe({
      picks: aiResult.customRecipe.picks,
      holder: aiResult.customRecipe.holder,
      ribbon: aiResult.customRecipe.ribbon,
    })
    if (aiResult.customRecipe.ribbon) {
      setRibbon(aiResult.customRecipe.ribbon)
    }
    onClose()
    onOpenStudio()
  }

  return (
    <div className="drawer-backdrop" role="presentation" onClick={onClose}>
      <aside
        className="cart-drawer advisor-drawer ed-filter-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="advisor-drawer-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-header ed-filter-head">
          <h2 id="advisor-drawer-title" className="ed-filter-title">
            Bộ lọc &amp; Tư vấn AI
          </h2>
          <button
            type="button"
            className="ed-icon-btn"
            onClick={onClose}
            aria-label="Đóng bảng tư vấn"
          >
            <Icon name="close" size={20} />
          </button>
        </div>

        <div className="ed-filter-body">
          {/* Quick Mood / Budget top tiles (mirrors Bloom & Wolf "Sort by" rectangle bar) */}
          <div className="ed-filter-section">
            <p className="ed-filter-label">Ngân sách dự kiến</p>
            <div className="ed-filter-tiles" role="group" aria-label="Ngân sách dự kiến">
              {BUDGETS.map((opt) => {
                const active = budget === opt
                return (
                  <button
                    key={opt}
                    type="button"
                    aria-pressed={active}
                    className={`ed-filter-tile${active ? ' is-active' : ''}`}
                    onClick={() => setBudget(opt)}
                  >
                    {opt}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Hairline Collapsible Accordions (Colour, Occasion, Flower Type) */}
          <div className="ed-filter-accordions">
            <div className="ed-filter-acc-item">
              <button
                type="button"
                className="ed-filter-acc-trigger"
                aria-expanded={openGroup === 'color'}
                onClick={() => setOpenGroup(openGroup === 'color' ? 'budget' : 'color')}
              >
                <span>Sắc độ ({color})</span>
                <Icon name="chevronDown" size={16} />
              </button>
              {openGroup === 'color' && (
                <div className="ed-filter-tiles is-compact">
                  {COLORS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      aria-pressed={color === opt}
                      className={`ed-filter-tile${color === opt ? ' is-active' : ''}`}
                      onClick={() => setColor(opt)}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="ed-filter-acc-item">
              <button
                type="button"
                className="ed-filter-acc-trigger"
                aria-expanded={openGroup === 'occasion'}
                onClick={() => setOpenGroup(openGroup === 'occasion' ? 'budget' : 'occasion')}
              >
                <span>Dịp tặng ({occasion})</span>
                <Icon name="chevronDown" size={16} />
              </button>
              {openGroup === 'occasion' && (
                <div className="ed-filter-tiles is-compact">
                  {OCCASIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      aria-pressed={occasion === opt}
                      className={`ed-filter-tile${occasion === opt ? ' is-active' : ''}`}
                      onClick={() => setOccasion(opt)}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="ed-filter-acc-item">
              <button
                type="button"
                className="ed-filter-acc-trigger"
                aria-expanded={openGroup === 'flower'}
                onClick={() => setOpenGroup(openGroup === 'flower' ? 'budget' : 'flower')}
              >
                <span>Loài hoa ({flowerType})</span>
                <Icon name="chevronDown" size={16} />
              </button>
              {openGroup === 'flower' && (
                <div className="ed-filter-tiles is-compact">
                  {FLOWER_TYPES.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      aria-pressed={flowerType === opt}
                      className={`ed-filter-tile${flowerType === opt ? ' is-active' : ''}`}
                      onClick={() => setFlowerType(opt)}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="ed-filter-note-box">
            <label htmlFor="adv-note" className="ed-filter-label">
              Ghi chú cho AI ÉN (tuỳ chọn)
            </label>
            <textarea
              id="adv-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ví dụ: phong cách kiến trúc tối giản, ít hoa sặc sỡ..."
              className="ed-filter-textarea"
            />
            <button
              type="button"
              className="ed-btn-solid is-outline is-full"
              onClick={() => void handleAskAi()}
              disabled={loadingAi}
            >
              {loadingAi ? 'Đang soạn công thức...' : 'Nhờ AI ÉN đề xuất công thức 3D'}
            </button>
          </div>

          {aiError && (
            <div className="checkout-error" role="alert">
              {aiError}
            </div>
          )}

          {aiResult && (
            <div className="ed-ai-result" aria-live="polite">
              <span className="ed-ai-tag">
                {aiResult.source === 'gemini-3.8-flash'
                  ? 'GEMINI 3.8 FLASH'
                  : aiResult.source === 'openai/gpt-oss-120b'
                    ? 'AI ÉN · GROQ'
                    : 'ĐỀ XUẤT RIÊNG'}
              </span>
              <h3 className="ed-ai-result-title">{aiResult.title}</h3>
              <p className="ed-ai-result-desc">{aiResult.explanation}</p>
              <button
                type="button"
                className="ed-btn-solid is-full"
                onClick={handleOpenAiInStudio}
              >
                Mở công thức này trong Atelier 3D
              </button>
            </div>
          )}
        </div>

        {/* 50/50 Split Sticky Bottom Action Bar matching Bloom & Wolf Screenshot 1 */}
        <div className="ed-split-footer">
          <button
            type="button"
            className="ed-split-btn is-secondary"
            onClick={filterActive ? handleResetAll : onClose}
          >
            {filterActive ? 'Xoá lọc' : 'Đóng'}
          </button>
          <button
            type="button"
            className="ed-split-btn is-primary"
            onClick={handleApplyFilter}
          >
            Áp dụng lọc
          </button>
        </div>
      </aside>
    </div>
  )
}
