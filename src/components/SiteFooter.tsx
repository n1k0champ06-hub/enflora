import { useState, type FormEvent } from 'react'
import { STORE_CONFIG } from '../data/storeConfig'
import type { LegalDocId } from '../data/legal'

interface SiteFooterProps {
  onOpenLegal: (doc: LegalDocId) => void
  onOpenIntro: () => void
  onOpenStudio: () => void
  onNavigateMainSection: (sectionId: string) => void
}

export function SiteFooter({
  onOpenLegal,
  onOpenIntro,
  onOpenStudio,
  onNavigateMainSection,
}: SiteFooterProps) {
  const [email, setEmail] = useState('')
  const [subscribed, setSubscribed] = useState(false)

  const handleSubscribe = (e: FormEvent) => {
    e.preventDefault()
    if (!email.trim()) return
    setSubscribed(true)
    setEmail('')
  }

  return (
    <footer className="ed-footer" aria-label="Chân trang ÉN Floral Studio">
      <div className="ed-footer-top">
        <div>
          <h2 className="ed-footer-news-title">
            Nhận bản tin mùa hoa &amp; lịch workshop riêng.
          </h2>
          <form className="ed-footer-form" onSubmit={handleSubscribe}>
            <label htmlFor="ed-newsletter-email" className="sr-only">
              Email nhận bản tin
            </label>
            <input
              id="ed-newsletter-email"
              type="email"
              className="ed-footer-input"
              placeholder="Nhập email của bạn"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <button
              type="submit"
              className="ed-footer-submit"
              aria-label="Đăng ký nhận bản tin"
            >
              →
            </button>
          </form>
          {subscribed && (
            <p className="ed-footer-note" role="status">
              Đã ghi nhận địa chỉ của bạn cho mùa hoa kế tiếp.
            </p>
          )}
        </div>

        <div className="ed-footer-cols">
          <div>
            <p className="ed-footer-col-title">Liên hệ</p>
            <div className="ed-footer-links">
              <span className="ed-footer-link" style={{ cursor: 'default' }}>
                {STORE_CONFIG.serviceArea}
              </span>
              <a
                href={`mailto:${STORE_CONFIG.contactEmail}`}
                className="ed-footer-link"
              >
                {STORE_CONFIG.instagramHandle} · {STORE_CONFIG.contactEmail}
              </a>
              <span className="ed-footer-link" style={{ cursor: 'default' }}>
                {STORE_CONFIG.openHours}
              </span>
            </div>
          </div>

          <div>
            <p className="ed-footer-col-title">Khám phá</p>
            <div className="ed-footer-links">
              <button
                type="button"
                className="ed-footer-link"
                onClick={() => onNavigateMainSection('bo-co-san')}
              >
                Bộ sưu tập hoa
              </button>
              <button
                type="button"
                className="ed-footer-link"
                onClick={onOpenStudio}
              >
                Atelier tự thiết kế 3D
              </button>
              <button
                type="button"
                className="ed-footer-link"
                onClick={() => onNavigateMainSection('triet-ly')}
              >
                Triết lý xưởng hoa
              </button>
              <button
                type="button"
                className="ed-footer-link"
                onClick={onOpenIntro}
              >
                Khởi đầu sen lụa 3D
              </button>
            </div>
          </div>

          <div>
            <p className="ed-footer-col-title">Hỗ trợ</p>
            <div className="ed-footer-links">
              <button
                type="button"
                className="ed-footer-link"
                onClick={() => onNavigateMainSection('hoi-dap')}
              >
                Câu hỏi thường gặp
              </button>
              <button
                type="button"
                className="ed-footer-link"
                onClick={() => onOpenLegal('giao-hang')}
              >
                Giao hàng hỏa tốc
              </button>
              <button
                type="button"
                className="ed-footer-link"
                onClick={() => onOpenLegal('dieu-khoan')}
              >
                Đổi trả &amp; Bảo hành
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="ed-footer-bar">
        <div className="ed-footer-cell">
          <span>ÉN Floral Studio · Sài Gòn</span>
        </div>
        <div className="ed-footer-cell">
          <span>Việt Nam (VND ₫)</span>
        </div>
        <div className="ed-footer-cell">
          <button
            type="button"
            className="ed-footer-legal-btn"
            onClick={() => onOpenLegal('dieu-khoan')}
          >
            Điều khoản
          </button>
          <button
            type="button"
            className="ed-footer-legal-btn"
            onClick={() => onOpenLegal('bao-mat')}
          >
            Bảo mật
          </button>
        </div>
      </div>
    </footer>
  )
}
