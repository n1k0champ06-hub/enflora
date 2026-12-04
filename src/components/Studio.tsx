import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BouquetCanvas,
  type BouquetCanvasHandle,
} from './BouquetCanvas'
import { Icon } from './Icon'
import { Panel } from './Panel'
import type { BouquetSceneInput } from '../engine/types'
import {
  PRESETS_VI,
  RIBBON_META,
  RIBBON_OPTIONS,
  VASE_META,
  WRAP_META,
  calculatePricing,
  sizeForCount,
  vnd,
} from '../data/catalog'
import { MAX_PICKS, useBouquetStore } from '../store'
import { useShopStore } from '../shopStore'

interface StudioProps {
  onBackToShop: () => void
}

export function Studio({ onBackToShop }: StudioProps) {
  const canvasRef = useRef<BouquetCanvasHandle | null>(null)
  const presetsWrapRef = useRef<HTMLDivElement | null>(null)
  const stemsMenuRef = useRef<HTMLDivElement | null>(null)

  const [presetsOpen, setPresetsOpen] = useState(false)
  const [stemsOpen, setStemsOpen] = useState(false)
  const [orderOpen, setOrderOpen] = useState(false)
  const [previewPng, setPreviewPng] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [addedFeedback, setAddedFeedback] = useState(false)

  const ready = useBouquetStore((s) => s.ready)
  const loadingError = useBouquetStore((s) => s.loadingError)
  const productsByKey = useBouquetStore((s) => s.productsByKey)
  const containersById = useBouquetStore((s) => s.containersById)
  const greeneryPool = useBouquetStore((s) => s.greeneryPool)
  const picks = useBouquetStore((s) => s.picks)
  const holder = useBouquetStore((s) => s.holder)
  const ribbon = useBouquetStore((s) => s.ribbon)
  const autoGreenery = useBouquetStore((s) => s.autoGreenery)
  const seed = useBouquetStore((s) => s.seed)
  const note = useBouquetStore((s) => s.note)
  const selectedUid = useBouquetStore((s) => s.selectedUid)
  const canUndo = useBouquetStore((s) => s.past.length > 0)
  const canRedo = useBouquetStore((s) => s.future.length > 0)

  const init = useBouquetStore((s) => s.init)
  const addProduct = useBouquetStore((s) => s.addProduct)
  const removeUid = useBouquetStore((s) => s.removeUid)
  const removeOneKey = useBouquetStore((s) => s.removeOneKey)
  const duplicateUid = useBouquetStore((s) => s.duplicateUid)
  const moveUid = useBouquetStore((s) => s.moveUid)
  const spinUid = useBouquetStore((s) => s.spinUid)
  const resetUidPosition = useBouquetStore((s) => s.resetUidPosition)
  const shuffle = useBouquetStore((s) => s.shuffle)
  const applyPreset = useBouquetStore((s) => s.applyPreset)
  const clear = useBouquetStore((s) => s.clear)
  const undo = useBouquetStore((s) => s.undo)
  const redo = useBouquetStore((s) => s.redo)
  const select = useBouquetStore((s) => s.select)
  const setNote = useBouquetStore((s) => s.setNote)
  const getShareHash = useBouquetStore((s) => s.getShareHash)

  const addToCart = useShopStore((s) => s.addItem)
  const setDrawerOpen = useShopStore((s) => s.setDrawerOpen)

  useEffect(() => {
    void init()
  }, [init])

  useEffect(() => {
    if (!presetsOpen && !stemsOpen) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (
        presetsOpen &&
        presetsWrapRef.current &&
        !presetsWrapRef.current.contains(target)
      ) {
        setPresetsOpen(false)
      }
      if (
        stemsOpen &&
        stemsMenuRef.current &&
        !stemsMenuRef.current.contains(target)
      ) {
        setStemsOpen(false)
      }
    }
    window.addEventListener('pointerdown', onPointerDown)
    return () => window.removeEventListener('pointerdown', onPointerDown)
  }, [presetsOpen, stemsOpen])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const inEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (inEditable) return
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        if (inEditable) return
        e.preventDefault()
        redo()
        return
      }
      if (e.key === 'Escape') {
        setPresetsOpen(false)
        setStemsOpen(false)
        setOrderOpen(false)
        select(null)
        return
      }
      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        !inEditable &&
        selectedUid !== null
      ) {
        e.preventDefault()
        removeUid(selectedUid)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undo, redo, select, removeUid, selectedUid])

  const scene = useMemo<BouquetSceneInput | null>(() => {
    if (!ready) return null
    const container =
      containersById.get(holder) ?? containersById.values().next().value
    if (!container) return null
    const tier = sizeForCount(picks.length)
    const ribbonMeta =
      ribbon !== 'none' ? RIBBON_META[ribbon] ?? RIBBON_META.ribbon_wine : null
    return {
      picks,
      productsByKey,
      greeneryPool,
      seed,
      autoGreenery,
      container,
      sizeCap: tier.cap,
      ribbon: ribbonMeta
        ? {
            id: ribbonMeta.id,
            color: ribbonMeta.color,
            shade: ribbonMeta.shade,
            sheen: ribbonMeta.sheen,
            velvet: ribbonMeta.velvet,
          }
        : null,
    }
  }, [
    ready,
    picks,
    productsByKey,
    greeneryPool,
    seed,
    autoGreenery,
    containersById,
    holder,
    ribbon,
  ])

  const pricing = useMemo(
    () => calculatePricing(picks, productsByKey, holder, ribbon),
    [picks, productsByKey, holder, ribbon],
  )

  const countsByKey = useMemo(() => {
    const map = new Map<string, number>()
    for (const p of picks) {
      map.set(p.product, (map.get(p.product) ?? 0) + 1)
    }
    return map
  }, [picks])

  const groupedStems = useMemo(() => {
    const items: {
      key: string
      nameVi: string
      thumb: string
      count: number
      stock: number
      unitPrice: number
      subtotal: number
    }[] = []
    for (const [key, count] of countsByKey.entries()) {
      const prod = productsByKey.get(key)
      if (!prod) continue
      items.push({
        key,
        nameVi: prod.nameVi,
        thumb: prod.thumb,
        count,
        stock: prod.stock,
        unitPrice: prod.priceVnd,
        subtotal: prod.priceVnd * count,
      })
    }
    items.sort((a, b) => b.subtotal - a.subtotal)
    return items
  }, [countsByKey, productsByKey])

  const selectedPick = useMemo(
    () => picks.find((p) => p.uid === selectedUid) ?? null,
    [picks, selectedUid],
  )
  const selectedProduct = selectedPick
    ? productsByKey.get(selectedPick.product) ?? null
    : null

  const isSelectedMoved =
    selectedPick !== null &&
    (selectedPick.dx !== undefined ||
      selectedPick.dy !== undefined ||
      selectedPick.spin !== undefined)

  const isUsingVase = holder.startsWith('vase_')
  const activeRibbon = RIBBON_META[ribbon] ?? RIBBON_OPTIONS[0]

  const handleDropProduct = (
    productKey: string,
    clientX: number,
    clientY: number,
  ) => {
    const offset =
      canvasRef.current?.screenToWorldOffset(clientX, clientY) ?? undefined
    addProduct(productKey, offset)
  }

  const openOrderModal = () => {
    const png = canvasRef.current?.exportPng(900) ?? null
    setPreviewPng(png)
    setCopied(false)
    setOrderOpen(true)
  }

  const handleAddCustomToCart = () => {
    if (picks.length === 0) return
    const thumb = canvasRef.current?.exportPng(240) ?? undefined
    const topNames = groupedStems
      .slice(0, 3)
      .map((r) => `${r.nameVi} ×${r.count}`)
      .join(', ')
    const containerText = isUsingVase
      ? VASE_META[holder]?.nameVi ?? 'Bình gốm'
      : `Giấy ${WRAP_META[holder]?.nameVi ?? 'gói hoa'}`
    const ribbonText =
      !isUsingVase && ribbon !== 'none' ? ` · ${activeRibbon.nameVi}` : ''
    const noteText = note.trim() ? ` · Thiệp: “${note.trim()}”` : ''
    const summary = `${pricing.size.nameVi} (${picks.length} cành: ${topNames}${
      groupedStems.length > 3 ? '...' : ''
    }) · ${containerText}${ribbonText}${noteText}`

    addToCart(
      {
        id: `custom-${getShareHash().slice(0, 20)}-${Date.now()}`,
        name: `Bó hoa tự thiết kế (${pricing.size.nameVi})`,
        unitPriceVnd: pricing.total,
        summary,
        thumb,
        orderSpec: {
          kind: 'custom',
          picks: picks.map((p) => p.product),
          holder,
          ribbon: isUsingVase ? 'none' : ribbon,
        },
      },
      1,
    )
    setAddedFeedback(true)
    setDrawerOpen(true)
    window.setTimeout(() => setAddedFeedback(false), 2200)
  }

  const handleCopyLink = async () => {
    const rawHash = getShareHash()
    const hash = rawHash.startsWith('#') ? rawHash : `#${rawHash}`
    const url = `${window.location.origin}/studio${hash}`
    try {
      window.history.replaceState(null, '', `/studio${hash}`)
    } catch {
      // Ignore history restriction
    }
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2600)
    } catch {
      const input = document.createElement('input')
      input.value = url
      document.body.appendChild(input)
      input.select()
      document.execCommand('copy')
      document.body.removeChild(input)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2600)
    }
  }

  const handleDownloadPng = () => {
    const dataUrl = previewPng ?? canvasRef.current?.exportPng(1100)
    if (!dataUrl) return
    const link = document.createElement('a')
    link.href = dataUrl
    link.download = 'en-bo-hoa.png'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  return (
    <section
      id="thiet-ke"
      className="studio-atelier"
      aria-label="Phòng tự thiết kế bó hoa"
    >
      {/* Minimalist Atelier Sub-Bar */}
      <div className="studio-utility-bar">
        <div className="studio-utility-inner">
          <button
            type="button"
            className="studio-back-link"
            onClick={onBackToShop}
          >
            <Icon name="arrow" size={16} className="flip-arrow" />
            <span>Bộ sưu tập</span>
          </button>

          <h1 className="studio-utility-title">Atelier Tự Thiết Kế</h1>

          <div className="studio-toolbar" aria-label="Công cụ chỉnh sửa nhanh">
            <button
              type="button"
              className="studio-tool-btn"
              onClick={undo}
              disabled={!canUndo}
              aria-label="Hoàn tác"
              title="Hoàn tác"
            >
              <Icon name="undo" size={16} />
              <span className="tool-label-md">Hoàn tác</span>
            </button>

            <button
              type="button"
              className="studio-tool-btn"
              onClick={redo}
              disabled={!canRedo}
              aria-label="Làm lại"
              title="Làm lại"
            >
              <Icon name="redo" size={16} />
              <span className="tool-label-md">Làm lại</span>
            </button>

            <div className="presets-wrap" ref={presetsWrapRef}>
              <button
                type="button"
                className={`studio-tool-btn${presetsOpen ? ' is-open' : ''}`}
                aria-expanded={presetsOpen}
                aria-haspopup="menu"
                onClick={() => setPresetsOpen((v) => !v)}
              >
                <Icon name="presets" size={16} />
                <span>Bó mẫu</span>
              </button>

              {presetsOpen && (
                <div className="presets-popover" role="menu">
                  <div className="presets-heading">Nạp nhanh công thức ÉN</div>
                  {PRESETS_VI.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      role="menuitem"
                      className="preset-item"
                      onClick={() => {
                        applyPreset(preset.id)
                        setPresetsOpen(false)
                      }}
                    >
                      <span className="preset-name">{preset.nameVi}</span>
                      <span className="preset-note">{preset.noteVi}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              className="studio-tool-btn"
              onClick={shuffle}
              disabled={picks.length < 2}
              aria-label="Xáo bố cục"
              title="Xáo bố cục"
            >
              <Icon name="shuffle" size={16} />
              <span className="tool-label-lg">Xáo</span>
            </button>

            <button
              type="button"
              className="studio-tool-btn"
              onClick={clear}
              disabled={picks.length === 0}
              aria-label="Xoá hết"
              title="Xoá hết"
            >
              <Icon name="trash" size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* 50/50 Bloom & Wolf Atelier Split */}
      <div className="studio-workspace">
        <div className="studio-stage-col">
          <div className="studio-stage-surface">
            <div className="studio-stage-meta-top">
              <span className="studio-tier-label">
                {pricing.size.nameVi} · {picks.length}/{pricing.size.cap} cành
              </span>
              <span className="studio-stage-gesture-hint">
                Chạm cành để xoay · Kéo để xếp
              </span>
            </div>

            <div className="studio-stage-box">
              {loadingError ? (
                <div className="stage-message" role="alert">
                  <p>{loadingError}</p>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => void init()}
                  >
                    Thử tải lại
                  </button>
                </div>
              ) : (
                <BouquetCanvas
                  ref={canvasRef}
                  scene={scene}
                  selectedUid={selectedUid}
                  onSelect={select}
                  onMoveEnd={moveUid}
                  onDropProduct={handleDropProduct}
                />
              )}

              {ready && picks.length === 0 && (
                <div className="stage-empty-overlay">
                  <p className="stage-empty-title">Bắt đầu bó hoa của riêng bạn</p>
                  <p className="stage-empty-sub">
                    Chọn từng cành hoa bên phải hoặc nạp thử một công thức ÉN.
                  </p>
                  {PRESETS_VI[0] && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => applyPreset(PRESETS_VI[0].id)}
                    >
                      Thử mẫu {PRESETS_VI[0].nameVi}
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="studio-stage-dock">
              {selectedPick && selectedProduct ? (
                <div
                  className="studio-selected-bar"
                  role="toolbar"
                  aria-label={`Tuỳ chỉnh ${selectedProduct.nameVi}`}
                >
                  <div className="dock-selected-info">
                    <img
                      src={selectedProduct.thumb}
                      alt=""
                      className="dock-thumb"
                    />
                    <span className="dock-selected-name">
                      {selectedProduct.nameVi}
                    </span>
                  </div>
                  <div className="studio-selected-actions">
                    <button
                      type="button"
                      className="dock-action-btn"
                      onClick={() => spinUid(selectedPick.uid, -0.3)}
                      aria-label="Xoay trái"
                      title="Xoay trái"
                    >
                      <Icon name="rotateLeft" size={16} />
                    </button>
                    <button
                      type="button"
                      className="dock-action-btn"
                      onClick={() => spinUid(selectedPick.uid, 0.3)}
                      aria-label="Xoay phải"
                      title="Xoay phải"
                    >
                      <Icon name="rotateRight" size={16} />
                    </button>
                    <button
                      type="button"
                      className="dock-action-btn"
                      onClick={() => duplicateUid(selectedPick.uid)}
                      disabled={
                        picks.length >= MAX_PICKS ||
                        (countsByKey.get(selectedPick.product) ?? 0) >= selectedProduct.stock
                      }
                      aria-label="Nhân đôi"
                      title="Nhân đôi"
                    >
                      <Icon name="copy" size={16} />
                    </button>
                    <button
                      type="button"
                      className="dock-action-btn"
                      onClick={() => resetUidPosition(selectedPick.uid)}
                      disabled={!isSelectedMoved}
                      aria-label="Về vị trí cũ"
                      title="Về vị trí cũ"
                    >
                      <Icon name="reset" size={16} />
                    </button>
                    <button
                      type="button"
                      className="dock-action-btn is-danger"
                      onClick={() => removeUid(selectedPick.uid)}
                      aria-label="Gỡ cành"
                      title="Gỡ cành"
                    >
                      <Icon name="trash" size={16} />
                    </button>
                    <button
                      type="button"
                      className="dock-action-btn"
                      onClick={() => select(null)}
                      aria-label="Bỏ chọn"
                      title="Bỏ chọn"
                    >
                      <Icon name="close" size={16} />
                    </button>
                  </div>
                </div>
              ) : (
                groupedStems.length > 0 && (
                  <div className="studio-stems-summary" ref={stemsMenuRef}>
                    <div className="studio-stems-trigger-wrap">
                      <button
                        type="button"
                        className={`studio-stems-btn${
                          stemsOpen ? ' is-open' : ''
                        }`}
                        aria-expanded={stemsOpen}
                        onClick={() => setStemsOpen((v) => !v)}
                      >
                        <span>
                          Danh sách hoa ({picks.length} cành · {groupedStems.length} loài)
                        </span>
                        <Icon name="chevronDown" size={16} />
                      </button>

                      {stemsOpen && (
                        <div
                          className="stems-popover"
                          role="dialog"
                          aria-label="Danh sách hoa trong bó"
                        >
                          <div className="stems-popover-head">
                            <span>Hoa đang có ({picks.length} cành)</span>
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => setStemsOpen(false)}
                              aria-label="Đóng danh sách hoa"
                            >
                              <Icon name="close" size={16} />
                            </button>
                          </div>
                          <div className="stems-popover-list">
                            {groupedStems.map((item) => (
                              <div key={item.key} className="stems-popover-row">
                                <div className="stems-popover-info">
                                  <img
                                    src={item.thumb}
                                    alt=""
                                    className="stem-chip-thumb"
                                  />
                                  <span className="stems-popover-name">
                                    {item.nameVi}
                                  </span>
                                </div>
                                <div className="stems-popover-stepper">
                                  <button
                                    type="button"
                                    className="stem-step-btn"
                                    onClick={() => removeOneKey(item.key)}
                                    aria-label={`Giảm 1 cành ${item.nameVi}`}
                                  >
                                    <Icon name="minus" size={15} />
                                  </button>
                                  <span className="stem-chip-qty">
                                    ×{item.count}
                                  </span>
                                  <button
                                    type="button"
                                    className="stem-step-btn"
                                    onClick={() => addProduct(item.key)}
                                    disabled={picks.length >= MAX_PICKS || item.count >= item.stock}
                                    aria-label={`Thêm 1 cành ${item.nameVi}`}
                                  >
                                    <Icon name="plus" size={15} />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )
              )}

              <div className="studio-summary-footer">
                <div className="studio-total-row">
                  <span className="footer-total-label">Tạm tính thành phẩm</span>
                  <span className="studio-total-price">{vnd(pricing.total)}</span>
                </div>
                <div className="footer-btn-group">
                  <button
                    type="button"
                    className="btn-secondary footer-preview-btn"
                    disabled={picks.length === 0}
                    onClick={openOrderModal}
                  >
                    Xem trước
                  </button>
                  <button
                    type="button"
                    className="btn-primary footer-cta"
                    disabled={picks.length === 0}
                    onClick={handleAddCustomToCart}
                  >
                    {addedFeedback ? 'Đã thêm vào giỏ ✓' : 'Thêm vào giỏ hàng'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="studio-picker-col">
          <Panel />
        </div>
      </div>

      {orderOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => setOrderOpen(false)}
        >
          <div
            className="bw-qv-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="bw-qv-close"
              onClick={() => setOrderOpen(false)}
              aria-label="Đóng bảng chi tiết"
            >
              <Icon name="close" size={20} />
            </button>

            <div className="bw-qv-media studio-modal-media">
              {previewPng ? (
                <img
                  src={previewPng}
                  alt="Xem trước bó hoa ÉN"
                  className="studio-modal-preview-img"
                />
              ) : (
                <div className="modal-preview-empty">Đang tạo ảnh xem trước...</div>
              )}
            </div>

            <div className="bw-qv-body">
              <div className="bw-qv-head">
                <p className="bw-qv-eyebrow">
                  {pricing.size.nameVi} · {picks.length} cành ·{' '}
                  {isUsingVase
                    ? VASE_META[holder]?.nameVi ?? 'Bình hoa'
                    : `Giấy ${WRAP_META[holder]?.nameVi ?? 'gói hoa'}`}
                  {!isUsingVase && ribbon !== 'none'
                    ? ` · ${activeRibbon.nameVi}`
                    : ''}
                </p>
                <h2 id="order-modal-title" className="bw-qv-title">
                  Bó hoa thiết kế riêng
                </h2>
                <p className="bw-qv-price">{vnd(pricing.total)}</p>
              </div>

              <div className="bill-list">
                <div className="bill-row">
                  <span>Công thiết kế &amp; gói ({pricing.size.nameVi})</span>
                  <span className="bill-price">{vnd(pricing.basePrice)}</span>
                </div>
                {groupedStems.map((row) => (
                  <div key={row.key} className="bill-row">
                    <span>
                      {row.nameVi} × {row.count}
                    </span>
                    <span className="bill-price">{vnd(row.subtotal)}</span>
                  </div>
                ))}
                {pricing.ribbonPrice > 0 && (
                  <div className="bill-row">
                    <span>Dây nơ ({activeRibbon.nameVi})</span>
                    <span className="bill-price">{vnd(pricing.ribbonPrice)}</span>
                  </div>
                )}
                {pricing.vasePrice > 0 && (
                  <div className="bill-row">
                    <span>Bình hoa ({VASE_META[holder]?.nameVi ?? holder})</span>
                    <span className="bill-price">{vnd(pricing.vasePrice)}</span>
                  </div>
                )}
                <div className="bill-row bill-total">
                  <span>Tổng cộng</span>
                  <span className="bill-price">{vnd(pricing.total)}</span>
                </div>
              </div>

              <div className="note-field">
                <label htmlFor="en-gift-note" className="note-label">
                  Lời nhắn viết thiệp chúc mừng (tuỳ chọn)
                </label>
                <textarea
                  id="en-gift-note"
                  className="note-textarea"
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Chúc mừng sinh nhật thật rực rỡ..."
                />
              </div>

              <div className="bw-qv-actions">
                <button
                  type="button"
                  className="btn-primary bw-qv-add"
                  onClick={() => {
                    handleAddCustomToCart()
                    setOrderOpen(false)
                  }}
                >
                  Thêm vào giỏ hàng · {vnd(pricing.total)}
                </button>
                <div className="studio-modal-secondary-row">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handleCopyLink}
                  >
                    <Icon name={copied ? 'check' : 'share'} size={16} />
                    <span>{copied ? 'Đã sao chép' : 'Sao chép link'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handleDownloadPng}
                  >
                    <Icon name="download" size={16} />
                    <span>Tải ảnh PNG</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
