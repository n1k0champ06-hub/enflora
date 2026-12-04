import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Icon } from './Icon'
import { vnd } from '../data/catalog'
import {
  DELIVERY_SLOTS,
  getVietnamDateInfo,
  isSlotAvailableForDate,
} from '../data/sharedCatalog'
import { useShopStore } from '../shopStore'
import type { ConfigStatus, OrderResult, SessionUser } from '../types/shop'

interface CartDrawerProps {
  user: SessionUser | null
  configStatus: ConfigStatus | null
  onLogout: () => void
  onExploreCollection?: () => void
}

export function CartDrawer({
  user,
  configStatus,
  onLogout,
  onExploreCollection,
}: CartDrawerProps) {
  const cart = useShopStore((s) => s.cart)
  const drawerOpen = useShopStore((s) => s.drawerOpen)
  const setDrawerOpen = useShopStore((s) => s.setDrawerOpen)
  const setQty = useShopStore((s) => s.setQty)
  const removeItem = useShopStore((s) => s.removeItem)
  const clearCart = useShopStore((s) => s.clear)

  const {
    minDate,
    maxDate,
    todayStr,
    availableTodaySlots,
  } = useMemo(() => {
    const info = getVietnamDateInfo()
    return {
      minDate: info.minDateStr,
      maxDate: info.maxDateStr,
      todayStr: info.todayStr,
      availableTodaySlots: info.availableTodaySlots,
    }
    // Re-evaluate slot cutoffs whenever drawer opens
  }, [drawerOpen])

  const [customerName, setCustomerName] = useState('')
  const [customerEmail, setCustomerEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [deliveryDate, setDeliveryDate] = useState(minDate)
  const [deliverySlot, setDeliverySlot] = useState<string>(
    minDate === todayStr && availableTodaySlots.length > 0
      ? availableTodaySlots[0]
      : DELIVERY_SLOTS[0],
  )
  const [giftNote, setGiftNote] = useState('')

  useEffect(() => {
    if (deliveryDate < minDate || deliveryDate > maxDate) {
      setDeliveryDate(minDate)
    }
    const targetDate = deliveryDate < minDate || deliveryDate > maxDate ? minDate : deliveryDate
    if (
      targetDate === todayStr &&
      availableTodaySlots.length > 0 &&
      !availableTodaySlots.includes(deliverySlot)
    ) {
      setDeliverySlot(availableTodaySlots[0])
    }
  }, [minDate, maxDate, todayStr, availableTodaySlots, deliveryDate, deliverySlot])

  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [orderResult, setOrderResult] = useState<OrderResult | null>(null)
  const [showEmailPreview, setShowEmailPreview] = useState(false)

  useEffect(() => {
    if (user?.name && !customerName) {
      setCustomerName(user.name)
    }
    if (user?.email && !customerEmail) {
      setCustomerEmail(user.email)
    }
  }, [user, customerName, customerEmail])

  useEffect(() => {
    if (!drawerOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [drawerOpen, setDrawerOpen])

  const totalVnd = cart.reduce(
    (sum, item) => sum + item.unitPriceVnd * item.qty,
    0,
  )

  const handleSubmitOrder = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    const cleanName = customerName.trim()
    const cleanEmail = (user?.email || customerEmail).trim()
    const cleanPhone = phone.trim()
    const cleanAddress = address.trim()

    if (!cleanName) {
      setErrorMsg('Vui lòng nhập tên người nhận hoa.')
      return
    }
    if (!/^0\d{9}$/.test(cleanPhone)) {
      setErrorMsg('Số điện thoại Việt Nam gồm 10 chữ số và bắt đầu bằng số 0.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Vui lòng nhập địa chỉ email hợp lệ để nhận xác nhận đơn.')
      return
    }
    if (!cleanAddress) {
      setErrorMsg('Vui lòng nhập địa chỉ nhận hoa cụ thể.')
      return
    }
    if (!deliveryDate || deliveryDate < minDate || deliveryDate > maxDate) {
      setErrorMsg(`Vui lòng chọn ngày nhận từ ${minDate} đến ${maxDate}.`)
      return
    }
    if (!isSlotAvailableForDate(deliveryDate, deliverySlot)) {
      setErrorMsg('Khung giờ này hôm nay đã qua giờ nhận đơn, vui lòng chọn khung giờ sau hoặc ngày khác.')
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: cleanName,
          customerEmail: cleanEmail,
          phone: cleanPhone,
          address: cleanAddress,
          deliveryDate,
          deliverySlot,
          giftNote: giftNote.trim(),
          items: cart.map((it) => ({
            id: it.id,
            name: it.name,
            qty: it.qty,
            unitPriceVnd: it.unitPriceVnd,
            summary: it.summary,
            orderSpec: it.orderSpec,
          })),
        }),
      })
      const data = (await res.json()) as OrderResult & { error?: string }
      if (!res.ok) {
        throw new Error(data.error || 'Không thể tạo đơn hàng lúc này.')
      }
      setOrderResult(data)
      setShowEmailPreview(false)
      clearCart()
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Có lỗi xảy ra khi đặt hàng.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  if (!drawerOpen) return null

  return (
    <div
      id="dat-hang"
      className="drawer-backdrop"
      role="presentation"
      onClick={() => setDrawerOpen(false)}
    >
      <aside
        className="cart-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-drawer-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-header">
          <div className="drawer-brand-row">
            <img
              src="/assets/en/logo-en.png"
              alt="Logo ÉN"
              className="drawer-brand-logo"
            />
            <div>
              <p className="modal-eyebrow">ÉN · Đặt hoa &amp; Thanh toán</p>
              <h2 id="cart-drawer-title" className="drawer-title">
                {orderResult ? 'Đặt hoa thành công' : 'Giỏ hàng của bạn'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setDrawerOpen(false)}
            aria-label="Đóng giỏ hàng"
          >
            <Icon name="close" size={20} />
          </button>
        </div>

        <div className="drawer-body">
          {orderResult ? (
            <div className="order-success-box">
              <div className="order-success-head">
                <span className="order-code-pill">
                  Mã đơn: {orderResult.orderCode}
                </span>
                <p className="order-success-total">
                  Tổng thanh toán: <strong>{vnd(orderResult.totalVnd)}</strong>
                </p>
                <p className="order-success-meta">
                  Ngày giao dự kiến: <strong>{orderResult.deliveryDate}</strong>{' '}
                  · {orderResult.deliverySlot}
                </p>
              </div>

              <div className="qr-card">
                <p className="qr-title">Quét VietQR chuyển khoản</p>
                <img
                  src={orderResult.qrUrl}
                  alt={`Mã VietQR cho đơn ${orderResult.orderCode}`}
                  className="qr-image"
                />
                <p className="qr-bank-info">
                  Ngân hàng <strong>{orderResult.bankInfo.bankId}</strong> · STK{' '}
                  <strong>{orderResult.bankInfo.accountNo}</strong> ·{' '}
                  {orderResult.bankInfo.accountName}
                </p>
                <p className="qr-note">
                  Nội dung CK: <strong>{orderResult.orderCode}</strong> · Vui
                  lòng giữ nguyên nội dung để ÉN đối chiếu và tiến hành bó hoa.
                </p>
                {orderResult.bankInfo.accountNo === '000088886666' && (
                  <p className="qr-note">
                    (Mã VietQR mẫu để minh hoạ &amp; quét thử — chưa gắn tài khoản ngân hàng thật của tiệm.)
                  </p>
                )}
              </div>

              <div
                className={`email-status-box${orderResult.emailSent ? ' is-sent' : ''}`}
              >
                <Icon name="mail" size={18} />
                <div>
                  <p>{orderResult.emailNotice}</p>
                  <button
                    type="button"
                    className="email-preview-toggle"
                    onClick={() => setShowEmailPreview((v) => !v)}
                  >
                    {showEmailPreview
                      ? 'Ẩn phiếu xác nhận đơn'
                      : 'Xem phiếu xác nhận đơn'}
                  </button>
                </div>
              </div>

              {showEmailPreview && (
                <iframe
                  title="Xem trước phiếu xác nhận đơn"
                  className="email-preview-frame"
                  sandbox=""
                  srcDoc={orderResult.previewHtml}
                />
              )}

              <button
                type="button"
                className="btn-primary drawer-full-btn"
                onClick={() => {
                  setOrderResult(null)
                  setDrawerOpen(false)
                }}
              >
                <span>Hoàn tất &amp; đóng</span>
              </button>
            </div>
          ) : cart.length === 0 ? (
            <div className="cart-empty">
              <Icon name="bag" size={32} />
              <p>Giỏ hàng của bạn đang trống.</p>
              <a
                href="/main#bo-co-san"
                className="btn-secondary"
                onClick={(e) => {
                  setDrawerOpen(false)
                  if (onExploreCollection) {
                    e.preventDefault()
                    onExploreCollection()
                  }
                }}
              >
                Xem sản phẩm mẫu
              </a>
            </div>
          ) : (
            <>
              <div className="cart-items-list">
                {cart.map((item) => (
                  <div key={item.id} className="cart-item-card">
                    {item.thumb ? (
                      <img
                        src={item.thumb}
                        alt=""
                        className="cart-item-thumb"
                      />
                    ) : (
                      <div className="cart-item-thumb-fallback">
                        <Icon name="flower" size={20} />
                      </div>
                    )}
                    <div className="cart-item-info">
                      <div className="cart-item-top">
                        <strong className="cart-item-name">{item.name}</strong>
                        <button
                          type="button"
                          className="cart-remove-btn"
                          onClick={() => removeItem(item.id)}
                          aria-label={`Xoá ${item.name}`}
                        >
                          <Icon name="trash" size={16} />
                        </button>
                      </div>
                      <p className="cart-item-summary">{item.summary}</p>
                      <div className="cart-item-bottom">
                        <div className="cart-stepper">
                          <button
                            type="button"
                            className="cart-step-btn"
                            onClick={() => setQty(item.id, item.qty - 1)}
                            aria-label="Giảm số lượng"
                          >
                            <Icon name="minus" size={14} />
                          </button>
                          <span className="cart-qty">×{item.qty}</span>
                          <button
                            type="button"
                            className="cart-step-btn"
                            onClick={() => setQty(item.id, item.qty + 1)}
                            aria-label="Tăng số lượng"
                          >
                            <Icon name="plus" size={14} />
                          </button>
                        </div>
                        <span className="cart-item-price">
                          {vnd(item.unitPriceVnd * item.qty)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="cart-total-bar">
                <span>Tổng cộng</span>
                <strong>{vnd(totalVnd)}</strong>
              </div>

              <form className="checkout-form" onSubmit={handleSubmitOrder}>
                {user ? (
                  <div className="checkout-user-banner">
                    <div>
                      <strong>{user.name}</strong>
                      <span>{user.email}</span>
                    </div>
                    <button
                      type="button"
                      className="checkout-switch-btn"
                      onClick={onLogout}
                    >
                      Đăng xuất
                    </button>
                  </div>
                ) : configStatus?.googleOAuthConfigured ? (
                  <div className="checkout-user-banner">
                    <span>Đăng nhập Google để tự điền họ tên &amp; email</span>
                    <a
                      href="/api/auth/google/start"
                      className="checkout-switch-btn"
                    >
                      Đăng nhập Google
                    </a>
                  </div>
                ) : null}

                <div className="form-field">
                  <label htmlFor="co-name">Tên người nhận hoa</label>
                  <input
                    id="co-name"
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Nguyễn Minh Anh"
                  />
                </div>

                <div className="form-row-2">
                  <div className="form-field">
                    <label htmlFor="co-phone">Số điện thoại (VN)</label>
                    <input
                      id="co-phone"
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="0901234567"
                    />
                  </div>

                  <div className="form-field">
                    <label htmlFor="co-email">Email nhận xác nhận</label>
                    <input
                      id="co-email"
                      type="email"
                      required
                      value={user ? user.email : customerEmail}
                      disabled={Boolean(user)}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="ten@gmail.com"
                    />
                  </div>
                </div>

                <div className="form-field">
                  <label htmlFor="co-address">Địa chỉ nhận hoa</label>
                  <input
                    id="co-address"
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Số nhà, tên đường, phường/xã, quận/huyện"
                  />
                </div>

                <div className="form-row-stack">
                  <div className="form-field">
                    <label htmlFor="co-date">Ngày nhận hàng</label>
                    <input
                      id="co-date"
                      type="date"
                      required
                      min={minDate}
                      max={maxDate}
                      value={deliveryDate}
                      onChange={(e) => {
                        const nextDate = e.target.value
                        setDeliveryDate(nextDate)
                        if (
                          nextDate === todayStr &&
                          availableTodaySlots.length > 0 &&
                          !availableTodaySlots.includes(deliverySlot)
                        ) {
                          setDeliverySlot(availableTodaySlots[0])
                        }
                      }}
                    />
                  </div>

                  <div className="form-field">
                    <label>Khung giờ giao</label>
                    <div
                      className="ed-checkout-radio-group"
                      role="radiogroup"
                      aria-label="Khung giờ giao"
                    >
                      {DELIVERY_SLOTS.map((slot) => {
                        const unavailableToday =
                          deliveryDate === todayStr && !availableTodaySlots.includes(slot)
                        const selected = deliverySlot === slot
                        return (
                          <button
                            key={slot}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            disabled={unavailableToday}
                            className={`ed-checkout-radio-row${selected ? ' is-selected' : ''}`}
                            onClick={() => setDeliverySlot(slot)}
                          >
                            <span className="ed-radio-indicator" aria-hidden="true" />
                            <span className="ed-radio-label">
                              {unavailableToday ? `${slot} · Đã qua giờ nhận` : slot}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>

                <div className="form-field">
                  <label htmlFor="co-note">Lời nhắn viết thiệp (tuỳ chọn)</label>
                  <textarea
                    id="co-note"
                    rows={2}
                    value={giftNote}
                    onChange={(e) => setGiftNote(e.target.value)}
                    placeholder="Gửi lời chúc yêu thương..."
                  />
                </div>

                {errorMsg && (
                  <div className="checkout-error" role="alert">
                    {errorMsg}
                  </div>
                )}

                <button
                  type="submit"
                  className="ed-btn-solid is-full ed-checkout-cta"
                  disabled={submitting}
                >
                  {submitting
                    ? 'Đang xác nhận đơn...'
                    : `Hoàn tất đặt hoa · ${vnd(totalVnd)}`}
                </button>
              </form>
            </>
          )}
        </div>
      </aside>
    </div>
  )
}
