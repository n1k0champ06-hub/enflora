import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { About } from './components/About'
import { BloomIntro } from './components/BloomIntro'
import { CartDrawer } from './components/CartDrawer'
import { Icon } from './components/Icon'
import { LegalModal } from './components/LegalModal'
import { MainHero } from './components/MainHero'
import { ReadyBouquets } from './components/ReadyBouquets'
import { SiteFooter } from './components/SiteFooter'
import { SiteHeader } from './components/SiteHeader'
import { Studio } from './components/Studio'
import type { LegalDocId } from './data/legal'
import { warmEditorialMedia } from './data/editorialMedia'
import { decodeBouquetState } from './lib/share'
import { useShopStore } from './shopStore'
import { useBouquetStore } from './store'
import type { ConfigStatus, SessionUser } from './types/shop'

const MonarchBeautyStage = lazy(() =>
  import('./components/MonarchBeautyStage').then((m) => ({
    default: m.MonarchBeautyStage,
  })),
)

type AppRoute = 'gioithieu' | 'main' | 'studio' | 'monarch-studio'

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  missing_google_config:
    'Chưa cấu hình GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET trên Worker.',
  google_denied: 'Bạn đã huỷ đăng nhập bằng Google.',
  invalid_state: 'Phiên xác thực Google đã hết hạn, vui lòng thử lại.',
  token_exchange_failed: 'Không thể xác thực mã đăng nhập với Google.',
  missing_access_token: 'Google không trả về access token hợp lệ.',
  userinfo_failed: 'Không đọc được thông tin tài khoản Google.',
}

function parseLegalHash(hash: string): LegalDocId | null {
  if (hash === '#/dieu-khoan') return 'dieu-khoan'
  if (hash === '#/bao-mat') return 'bao-mat'
  if (hash === '#/giao-hang') return 'giao-hang'
  return null
}

function isStudioHash(hash: string): boolean {
  if (hash === '#/studio' || hash === '#thiet-ke') return true
  const raw = hash.replace(/^#/, '').trim()
  if (!raw || raw.startsWith('/')) return false
  return decodeBouquetState(raw) !== null
}

function resolveInitialRoute(): AppRoute {
  if (typeof window === 'undefined') return 'gioithieu'
  const path = window.location.pathname.replace(/\/+$/, '') || '/'
  const hash = window.location.hash
  const params = new URLSearchParams(window.location.search)

  if (params.get('monarchStudio') === '1' || path === '/monarch-studio') {
    return 'monarch-studio'
  }
  if (path === '/studio' || isStudioHash(hash)) return 'studio'
  if (
    path === '/main' ||
    params.get('auth') === 'ok' ||
    Boolean(params.get('auth_error')) ||
    hash === '#dat-hang' ||
    hash === '#bo-co-san' ||
    hash === '#ve-en'
  ) {
    return 'main'
  }
  return 'gioithieu'
}

export default function App() {
  const initCatalog = useBouquetStore((s) => s.init)
  const setDrawerOpen = useShopStore((s) => s.setDrawerOpen)

  const [route, setRoute] = useState<AppRoute>(resolveInitialRoute)
  const [portalRevealMounted, setPortalRevealMounted] = useState(false)
  const introLayerRef = useRef<HTMLDivElement | null>(null)
  const setPortalRevealActive = useCallback((active: boolean) => {
    introLayerRef.current?.classList.toggle('is-portal-open', active)
  }, [])

  const [user, setUser] = useState<SessionUser | null>(null)
  const [configStatus, setConfigStatus] = useState<ConfigStatus | null>(null)
  const [legalDoc, setLegalDoc] = useState<LegalDocId | null>(() =>
    typeof window !== 'undefined' ? parseLegalHash(window.location.hash) : null,
  )
  const [toastMsg, setToastMsg] = useState<string | null>(null)

  useEffect(() => {
    if (route === 'studio') {
      void initCatalog()
      return
    }
    if (route === 'main') {
      warmEditorialMedia('all')
    }
    const win = window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void }
    if (win.requestIdleCallback) {
      const id = win.requestIdleCallback(() => void initCatalog(), { timeout: 1400 })
      return () => win.cancelIdleCallback?.(id)
    }
    const tid = window.setTimeout(() => void initCatalog(), 350)
    return () => window.clearTimeout(tid)
  }, [initCatalog, route])

  // Normalize root "/" cleanly to "/gioithieu" or "/main" on mount
  useEffect(() => {
    const path = window.location.pathname.replace(/\/+$/, '') || '/'
    if (route === 'gioithieu' && path !== '/gioithieu') {
      try {
        window.history.replaceState(null, '', '/gioithieu')
      } catch {
        // Ignore history restrictions
      }
    } else if (route === 'main' && path === '/') {
      try {
        window.history.replaceState(
          null,
          '',
          `/main${window.location.hash}`,
        )
      } catch {
        // Ignore
      }
    }
  }, [route])

  const refreshSession = useCallback(async () => {
    try {
      const [meRes, cfgRes] = await Promise.all([
        fetch('/api/auth/me'),
        fetch('/api/config-status'),
      ])
      if (meRes.ok) {
        const me = (await meRes.json()) as { user: SessionUser | null }
        setUser(me.user)
      }
      if (cfgRes.ok) {
        const cfg = (await cfgRes.json()) as ConfigStatus
        setConfigStatus(cfg)
      }
    } catch {
      // Ignore transient offline errors
    }
  }, [])

  useEffect(() => {
    void refreshSession()
  }, [refreshSession])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const authOk = params.get('auth') === 'ok'
    const authErr = params.get('auth_error')
    if (authOk || window.location.hash === '#dat-hang') {
      setDrawerOpen(true)
    }
    if (authErr) {
      setToastMsg(
        AUTH_ERROR_MESSAGES[authErr] ??
          'Đăng nhập Google chưa thành công, vui lòng thử lại.',
      )
      setDrawerOpen(true)
    }
    if (authOk || authErr) {
      const targetPath =
        window.location.pathname === '/' ? '/main' : window.location.pathname
      window.history.replaceState(null, '', `${targetPath}${window.location.hash}`)
    }
  }, [setDrawerOpen])

  useEffect(() => {
    const syncFromLocation = () => {
      const path = window.location.pathname.replace(/\/+$/, '') || '/'
      const hash = window.location.hash
      setLegalDoc(parseLegalHash(hash))

      if (path === '/studio' || isStudioHash(hash)) {
        setPortalRevealMounted(false)
        setPortalRevealActive(false)
        setRoute('studio')
      } else if (
        path === '/main' ||
        hash === '#bo-co-san' ||
        hash === '#ve-en' ||
        hash === '#dat-hang'
      ) {
        setPortalRevealMounted(false)
        setPortalRevealActive(false)
        setRoute('main')
      } else if (path === '/gioithieu' || path === '/') {
        setPortalRevealMounted(false)
        setPortalRevealActive(false)
        setRoute('gioithieu')
      }

      if (hash === '#dat-hang') {
        setDrawerOpen(true)
      }
    }

    window.addEventListener('popstate', syncFromLocation)
    window.addEventListener('hashchange', syncFromLocation)
    return () => {
      window.removeEventListener('popstate', syncFromLocation)
      window.removeEventListener('hashchange', syncFromLocation)
    }
  }, [setDrawerOpen])

  useEffect(() => {
    if (!toastMsg) return
    const t = window.setTimeout(() => setToastMsg(null), 5000)
    return () => window.clearTimeout(t)
  }, [toastMsg])

  useEffect(() => {
    if (route !== 'main') return
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('.ed-reveal'))
    if (!nodes.length) return
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight) {
            entry.target.classList.add('is-visible')
            io.unobserve(entry.target)
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' },
    )
    for (const n of nodes) io.observe(n)
    return () => io.disconnect()
  }, [route])

  const finishIntroTransition = useCallback(() => {
    const html = document.documentElement
    const prevBehavior = html.style.scrollBehavior
    html.style.scrollBehavior = 'auto'
    window.scrollTo({ top: 0, behavior: 'instant' })
    html.scrollTop = 0
    document.body.scrollTop = 0

    setPortalRevealMounted(false)
        setPortalRevealActive(false)
    setRoute('main')
    try {
      window.history.pushState(null, '', '/main')
    } catch {
      // Ignore
    }
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'instant' })
      html.style.scrollBehavior = prevBehavior
    })
  }, [])

  const openIntro = useCallback(() => {
    setPortalRevealMounted(false)
        setPortalRevealActive(false)
    setRoute('gioithieu')
    try {
      window.history.pushState(null, '', '/gioithieu')
    } catch {
      // Ignore
    }
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [])

  const openStudio = useCallback(() => {
    setPortalRevealMounted(false)
        setPortalRevealActive(false)
    setRoute('studio')
    try {
      const hash = isStudioHash(window.location.hash) ? window.location.hash : ''
      window.history.pushState(null, '', `/studio${hash}`)
    } catch {
      // Ignore
    }
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [])

  const navigateMainSection = useCallback((sectionId: string) => {
    setPortalRevealMounted(false)
        setPortalRevealActive(false)
    setRoute('main')
    const targetHash = sectionId === 'top' ? '' : `#${sectionId}`
    try {
      window.history.pushState(null, '', `/main${targetHash}`)
    } catch {
      // Ignore
    }
    window.requestAnimationFrame(() => {
      if (sectionId === 'top') {
        window.scrollTo({ top: 0, behavior: 'smooth' })
        return
      }
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' })
    })
  }, [])

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' })
    } catch {
      // Ignore
    }
    setUser(null)
  }

  const handleOpenLegal = (docId: LegalDocId) => {
    setLegalDoc(docId)
    try {
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}#/${docId}`,
      )
    } catch {
      // Ignore
    }
  }

  const handleCloseLegal = () => {
    setLegalDoc(null)
    if (parseLegalHash(window.location.hash)) {
      try {
        window.history.replaceState(null, '', window.location.pathname)
      } catch {
        // Ignore
      }
    }
  }

  const renderMainShell = () => (
    <>
      <SiteHeader
        activeView="main"
        user={user}
        configStatus={configStatus}
        onLogout={() => void handleLogout()}
        onOpenStudio={openStudio}
        onOpenIntro={openIntro}
        onNavigateMainSection={navigateMainSection}
      />
      <main>
        <MainHero
          onExploreCollection={() => navigateMainSection('bo-co-san')}
          onOpenStudio={openStudio}
        />
        <ReadyBouquets onOpenStudio={openStudio} />
        <About onOpenStudio={openStudio} />
      </main>
      <SiteFooter
        onOpenLegal={handleOpenLegal}
        onOpenIntro={openIntro}
        onOpenStudio={openStudio}
        onNavigateMainSection={navigateMainSection}
      />
    </>
  )

  const renderRevealPreview = () => (
    <>
      <SiteHeader
        activeView="main"
        isPreview
        user={user}
        configStatus={configStatus}
        onLogout={() => void handleLogout()}
        onOpenStudio={openStudio}
        onOpenIntro={openIntro}
        onNavigateMainSection={navigateMainSection}
      />
      <MainHero
        onExploreCollection={() => navigateMainSection('bo-co-san')}
        onOpenStudio={openStudio}
      />
    </>
  )

  return (
    <div className={`en-page${route === 'studio' ? ' is-studio-route' : ''}`}>
      {route === 'monarch-studio' ? (
        <Suspense fallback={null}>
          <MonarchBeautyStage />
        </Suspense>
      ) : route === 'gioithieu' ? (
        <>
          {portalRevealMounted && (
            <div className="bf-main-reveal" aria-hidden="true">
              <div className="bf-main-reveal-inner">
                {renderRevealPreview()}
              </div>
            </div>
          )}

          <div ref={introLayerRef} className="bf-intro-layer">
            <main>
              <BloomIntro
                onCompleteIntro={finishIntroTransition}
                onPortalActiveChange={setPortalRevealActive}
                onPortalMountChange={setPortalRevealMounted}
              />
            </main>
          </div>
        </>
      ) : route === 'studio' ? (
        <>
          <SiteHeader
            activeView="studio"
            user={user}
            configStatus={configStatus}
            onLogout={() => void handleLogout()}
            onOpenStudio={openStudio}
            onOpenIntro={openIntro}
            onNavigateMainSection={navigateMainSection}
          />
          <main>
            <Studio onBackToShop={() => navigateMainSection('bo-co-san')} />
          </main>
        </>
      ) : (
        renderMainShell()
      )}

      {toastMsg && (
        <div className="en-toast" role="status">
          <span>{toastMsg}</span>
          <button
            type="button"
            className="en-toast-close"
            onClick={() => setToastMsg(null)}
            aria-label="Đóng thông báo"
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      )}

      <CartDrawer
        user={user}
        configStatus={configStatus}
        onLogout={() => void handleLogout()}
        onExploreCollection={() => navigateMainSection('bo-co-san')}
      />

      <LegalModal
        docId={legalDoc}
        onClose={handleCloseLegal}
        onSelectDoc={handleOpenLegal}
      />
    </div>
  )
}
