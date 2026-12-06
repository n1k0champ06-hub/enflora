import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'
import { useShopStore } from '../shopStore'
import type { ConfigStatus, SessionUser } from '../types/shop'
import { ANNOUNCEMENTS, EDITORIAL_HERO } from '../data/editorialMedia'

interface SiteHeaderProps {
  activeView: 'main' | 'studio'
  isPreview?: boolean
  user: SessionUser | null
  configStatus: ConfigStatus | null
  onLogout: () => void
  onOpenStudio: () => void
  onOpenIntro: () => void
  onNavigateMainSection: (sectionId: string) => void
}

export function SiteHeader({
  activeView,
  isPreview = false,
  user,
  configStatus,
  onLogout,
  onOpenStudio,
  onOpenIntro,
  onNavigateMainSection,
}: SiteHeaderProps) {
  const totalCount = useShopStore((s) =>
    s.cart.reduce((sum, item) => sum + item.qty, 0),
  )
  const setDrawerOpen = useShopStore((s) => s.setDrawerOpen)

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [announceIdx, setAnnounceIdx] = useState(0)

  const accountRef = useRef<HTMLDivElement | null>(null)
  const lastScrollY = useRef(0)
  const scrolledRef = useRef(false)
  const hiddenRef = useRef(false)

  useEffect(() => {
    setMobileMenuOpen(false)
    setAccountOpen(false)
  }, [activeView])

  useEffect(() => {
    if (activeView !== 'main' || isPreview) return
    const timer = window.setInterval(() => {
      setAnnounceIdx((prev) => (prev + 1) % ANNOUNCEMENTS.length)
    }, 4500)
    return () => window.clearInterval(timer)
  }, [activeView, isPreview])

  useEffect(() => {
    if (isPreview) {
      scrolledRef.current = false
      hiddenRef.current = false
      setScrolled(false)
      setHidden(false)
      return
    }
    if (activeView !== 'main') {
      scrolledRef.current = true
      hiddenRef.current = false
      setScrolled(true)
      setHidden(false)
      return
    }
    let rafId = 0
    const syncScroll = () => {
      rafId = 0
      const y = window.scrollY || 0
      const nextScrolled = y > 32
      if (nextScrolled !== scrolledRef.current) {
        scrolledRef.current = nextScrolled
        setScrolled(nextScrolled)
      }
      const delta = y - lastScrollY.current
      let nextHidden = hiddenRef.current
      if (y > 220 && delta > 12) {
        nextHidden = true
      } else if (delta < -8 || y < 80) {
        nextHidden = false
      }
      if (nextHidden !== hiddenRef.current) {
        hiddenRef.current = nextHidden
        setHidden(nextHidden)
      }
      lastScrollY.current = y
    }
    const handleScroll = () => {
      if (rafId) return
      rafId = requestAnimationFrame(syncScroll)
    }
    syncScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      window.removeEventListener('scroll', handleScroll)
    }
  }, [activeView, isPreview])

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (
        accountOpen &&
        accountRef.current &&
        !accountRef.current.contains(e.target as Node)
      ) {
        setAccountOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAccountOpen(false)
        setMobileMenuOpen(false)
      }
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [accountOpen])

  const handleLogin = () => {
    const returnTo = `${window.location.pathname}${window.location.search}`
    window.location.href = `/api/auth/google/start?returnTo=${encodeURIComponent(
      returnTo,
    )}`
  }

  const handleSection = (id: string) => {
    setMobileMenuOpen(false)
    onNavigateMainSection(id)
  }

  const handleOpenStudio = () => {
    setMobileMenuOpen(false)
    onOpenStudio()
  }

  const handleOpenIntro = () => {
    setMobileMenuOpen(false)
    onOpenIntro()
  }

  const isHeroDark = activeView === 'main' && EDITORIAL_HERO.theme === 'dark'

  const headerClasses = [
    'ed-header',
    activeView === 'studio' ? 'is-solid' : '',
    scrolled ? 'is-scrolled' : '',
    mobileMenuOpen ? 'is-drawer-open' : '',
    isHeroDark ? 'is-hero-dark' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const chromeClasses = [
    'ed-top-chrome',
    activeView === 'studio' ? 'is-studio' : '',
    hidden && !mobileMenuOpen && activeView === 'main' ? 'is-hidden' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={chromeClasses}>
      {activeView === 'main' && (
        <div className="ed-announcement" role="region" aria-label="Thông báo xưởng hoa">
          <p key={announceIdx} className="ed-announcement-text is-entering">
            {ANNOUNCEMENTS[announceIdx]}
          </p>
        </div>
      )}

      <header className={headerClasses} role="banner">
        <button
          type="button"
          className="ed-wordmark-btn"
          onClick={() => handleSection('top')}
          aria-label="ÉN Floral Studio — Trang chủ"
        >
          <img
            src="/assets/en/logo-en.png"
            alt=""
            width={220}
            height={218}
            className="ed-wordmark-logo"
            aria-hidden="true"
            decoding="async"
          />
          <span className="ed-wordmark-text">ÉN</span>
          <span className="ed-wordmark-sub">Sài Gòn</span>
        </button>

        <nav className="ed-desktop-nav" aria-label="Điều hướng chính">
          <button
            type="button"
            className="ed-text-link"
            onClick={() => handleSection('bo-co-san')}
          >
            Bộ sưu tập
          </button>
          <button
            type="button"
            className={`ed-text-link${activeView === 'studio' ? ' is-active' : ''}`}
            onClick={handleOpenStudio}
          >
            Atelier 3D
          </button>
          <button
            type="button"
            className="ed-text-link"
            onClick={() => handleSection('triet-ly')}
          >
            Triết lý
          </button>
        </nav>

        <div className="ed-header-actions">
          <div className="header-account-wrap" ref={accountRef}>
            {user ? (
              <>
                <button
                  type="button"
                  className="ed-icon-btn"
                  onClick={() => setAccountOpen((o) => !o)}
                  aria-expanded={accountOpen}
                  aria-haspopup="menu"
                  aria-label="Tài khoản của bạn"
                >
                  {user.picture ? (
                    <img
                      src={user.picture}
                      alt={user.name}
                      className="ed-avatar-mini"
                    />
                  ) : (
                    <Icon name="user" size={18} />
                  )}
                </button>
                {accountOpen && (
                  <div className="account-menu" role="menu">
                    <div className="account-meta">
                      <strong>{user.name}</strong>
                      <span>{user.email}</span>
                    </div>
                    <button
                      type="button"
                      className="account-menu-item"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false)
                        onLogout()
                      }}
                    >
                      <Icon name="logout" size={15} />
                      <span>Đăng xuất</span>
                    </button>
                  </div>
                )}
              </>
            ) : configStatus?.googleOAuthConfigured ? (
              <button
                type="button"
                className="ed-icon-btn"
                onClick={handleLogin}
                aria-label="Đăng nhập"
              >
                <Icon name="user" size={18} />
              </button>
            ) : null}
          </div>

          <button
            type="button"
            className="ed-icon-btn"
            onClick={() => setDrawerOpen(true)}
            aria-label={`Giỏ hàng, đang có ${totalCount} sản phẩm`}
          >
            <Icon name="bag" size={18} />
            {totalCount > 0 && <span className="ed-bag-count">({totalCount})</span>}
          </button>

          <button
            type="button"
            className="ed-icon-btn ed-mobile-menu-toggle"
            onClick={() => setMobileMenuOpen((o) => !o)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Đóng menu' : 'Mở menu'}
          >
            <Icon name={mobileMenuOpen ? 'close' : 'menu'} size={20} />
          </button>
        </div>
      </header>

      {mobileMenuOpen && (
        <div
          className="ed-mobile-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Menu điều hướng"
        >
          <div className="ed-mobile-nav-list">
            <button
              type="button"
              className="ed-mobile-nav-item"
              onClick={() => handleSection('bo-co-san')}
            >
              <span>Bộ sưu tập hoa</span>
              <Icon name="arrow" size={18} />
            </button>
            <button
              type="button"
              className="ed-mobile-nav-item"
              onClick={handleOpenStudio}
            >
              <span>Atelier tự thiết kế 3D</span>
              <Icon name="arrow" size={18} />
            </button>
            <button
              type="button"
              className="ed-mobile-nav-item"
              onClick={() => handleSection('triet-ly')}
            >
              <span>Tại sao chọn ÉN</span>
              <Icon name="arrow" size={18} />
            </button>
            <button
              type="button"
              className="ed-mobile-nav-item"
              onClick={() => handleSection('hoi-dap')}
            >
              <span>Câu hỏi thường gặp</span>
              <Icon name="arrow" size={18} />
            </button>
            <button
              type="button"
              className="ed-mobile-nav-item"
              onClick={handleOpenIntro}
            >
              <span>Khởi đầu sen lụa 3D</span>
              <Icon name="arrow" size={18} />
            </button>
          </div>

          <div className="ed-mobile-nav-foot">
            <button
              type="button"
              className="ed-btn-solid is-full"
              onClick={handleOpenStudio}
            >
              Mở Atelier 3D ngay
            </button>
            {user ? (
              <button
                type="button"
                className="ed-btn-solid is-outline is-full"
                onClick={() => {
                  setMobileMenuOpen(false)
                  onLogout()
                }}
              >
                Đăng xuất ({user.name})
              </button>
            ) : configStatus?.googleOAuthConfigured ? (
              <button
                type="button"
                className="ed-btn-solid is-outline is-full"
                onClick={handleLogin}
              >
                Đăng nhập Google
              </button>
            ) : null}
          </div>
        </div>
      )}
    </div>
  )
}
