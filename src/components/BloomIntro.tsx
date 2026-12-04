import { Fragment, startTransition, useEffect, useRef, useState } from 'react'
import { warmEditorialMedia } from '../data/editorialMedia'
import type { BloomIntro3DEngine } from '../engine/bloomIntro3d'

const HERO_CHARS = [
  { ch: 'É', dx: -30, dy: -52, rx: -65, ry: -55 },
  { ch: 'n', dx: -20, dy: -66, rx: 85, ry: -35 },
  { ch: '\u00A0', dx: -10, dy: -36, rx: 0, ry: 0 },
  { ch: 'F', dx: -4, dy: -54, rx: -95, ry: 45 },
  { ch: 'l', dx: 6, dy: -74, rx: 70, ry: -60 },
  { ch: 'o', dx: 14, dy: -42, rx: -80, ry: 55 },
  { ch: 'r', dx: 22, dy: -62, rx: 90, ry: 40 },
  { ch: 'a', dx: 30, dy: -48, rx: -70, ry: -45 },
  { ch: 'l', dx: 38, dy: -68, rx: 80, ry: 50 },
] as const

const SCENES_META = [
  { id: 'bi-top', nav: 'Mở đầu', figPrefix: 'Trang 01 — ', figEm: 'Nụ hồng sớm', figSuffix: ', vừa hé sương' },
  { id: 'bi-a1', nav: 'I · Khởi đầu', figPrefix: 'Trang 02 — ', figEm: 'Hương ban mai', figSuffix: ', nhẹ mở lòng' },
  { id: 'bi-wind', nav: 'Gió mùa', figPrefix: 'Trang 03 — Cơn gió lướt qua hiên tiệm', figEm: '', figSuffix: '' },
  { id: 'bi-a2', nav: 'II · Lắng lại', figPrefix: 'Trang 04 — ', figEm: 'Sen trắng', figSuffix: ', bên mặt nước' },
  { id: 'bi-dive', nav: 'Sâu thẳm', figPrefix: 'Trang 05 — Lắng nghe nhịp thở của hoa', figEm: '', figSuffix: '' },
  { id: 'bi-a3', nav: 'III · Gửi trao', figPrefix: 'Trang 06 — ', figEm: 'Cánh én', figSuffix: ', mang lời chưa nói' },
  { id: 'bi-end', nav: 'Lời ngỏ', figPrefix: 'Trang 07 — Lời ngỏ từ bàn hoa Én', figEm: '', figSuffix: '' },
  { id: 'bi-portal', nav: 'IV · Mở lối', figPrefix: 'Trang 08 — ', figEm: 'Mở lối', figSuffix: ' · bước vào vườn Én' },
] as const

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a || 1))
  return t * t * (3 - 2 * t)
}

interface SplitPart {
  text: string
  em?: boolean
}

function SplitWords({ parts }: { parts: SplitPart[] }) {
  let idx = 0
  return (
    <>
      {parts.map((part, pIdx) => {
        const words = part.text.split(/(\s+)/)
        const nodes = words.map((tok, wIdx) => {
          if (!tok) return null
          if (/^\s+$/.test(tok)) return <Fragment key={wIdx}> </Fragment>
          const wi = idx++
          return (
            <span key={wIdx} className="bi-w">
              <span
                className="bi-wi"
                style={{ '--i': wi } as React.CSSProperties}
              >
                {tok}
              </span>
            </span>
          )
        })
        return part.em ? (
          <em key={pIdx}>{nodes}</em>
        ) : (
          <Fragment key={pIdx}>{nodes}</Fragment>
        )
      })}
    </>
  )
}

interface BloomIntroProps {
  onCompleteIntro: () => void
  onPortalActiveChange?: (active: boolean) => void
  onPortalMountChange?: (mounted: boolean) => void
}

export function BloomIntro({
  onCompleteIntro,
  onPortalActiveChange,
  onPortalMountChange,
}: BloomIntroProps) {
  const [noGl, setNoGl] = useState(false)

  const [loadDisplayPct, setLoadDisplayPct] = useState(0)
  const [loadMsg, setLoadMsg] = useState('đang đánh thức cánh hoa')
  const [loaderDone, setLoaderDone] = useState(() =>
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  )

  const introRef = useRef<HTMLElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const engineRef = useRef<BloomIntro3DEngine | null>(null)
  const chromeStickyRef = useRef<HTMLDivElement | null>(null)
  const cursorRef = useRef<HTMLDivElement | null>(null)
  const cursorDotRef = useRef<HTMLSpanElement | null>(null)
  const cursorRingRef = useRef<HTMLSpanElement | null>(null)
  const railFillRef = useRef<HTMLSpanElement | null>(null)
  const railPctRef = useRef<HTMLSpanElement | null>(null)
  const figPrefixRef = useRef<HTMLSpanElement | null>(null)
  const figEmRef = useRef<HTMLElement | null>(null)
  const figSuffixRef = useRef<HTMLSpanElement | null>(null)
  const activeIdxRef = useRef(0)
  const heroTitleRef = useRef<HTMLHeadingElement | null>(null)
  const heroBottomRef = useRef<HTMLDivElement | null>(null)
  const lastPctIntRef = useRef(-1)
  const lastExitedRef = useRef(false)
  const lastPortalRevealRef = useRef(false)
  const lastPortalMountRef = useRef(false)
  const lastPortalFadedRef = useRef(false)

  const targetPctRef = useRef(0)
  const engineDoneRef = useRef(false)
  const resizeObserverRef = useRef<ResizeObserver | null>(null)
  const onCompleteRef = useRef(onCompleteIntro)
  const onPortalActiveRef = useRef(onPortalActiveChange)
  const onPortalMountRef = useRef(onPortalMountChange)
  const hasScrolledRef = useRef(false)
  const autoGlidingRef = useRef(false)
  const triggeredRef = useRef(false)
  const lastPortalPRef = useRef(0)
  const portalBoundsRef = useRef({ endTop: 0, bottomStop: 1 })
  const autoScrollRafRef = useRef(0)
  const settleTimerRef = useRef<number>(0)

  onCompleteRef.current = onCompleteIntro
  onPortalActiveRef.current = onPortalActiveChange
  onPortalMountRef.current = onPortalMountChange

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    let cancelled = false
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    let loaderRaf = 0
    let smoothPct = 0

    const failsafe = window.setTimeout(() => {
      if (!cancelled && !engineDoneRef.current) {
        engineDoneRef.current = true
        setLoadDisplayPct(100)
        setLoaderDone(true)
      }
    }, 9000)
    let heroWarmTimer = 0
    const scheduleHeroPreload = () => {
      if (cancelled || heroWarmTimer) return
      heroWarmTimer = window.setTimeout(() => {
        if (!cancelled) warmEditorialMedia('hero')
      }, 320)
    }

    const tickLoader = () => {
      if (cancelled) return
      const target = engineDoneRef.current ? 100 : Math.min(98, targetPctRef.current)
      smoothPct += (target - smoothPct) * (engineDoneRef.current ? 0.36 : 0.22)
      const shown = engineDoneRef.current && target - smoothPct < 1.2 ? 100 : Math.round(smoothPct)
      setLoadDisplayPct(shown)

      if (engineDoneRef.current && (reduced || shown >= 100)) {
        setLoadDisplayPct(100)
        setLoaderDone(true)
        scheduleHeroPreload()
        return
      }
      loaderRaf = requestAnimationFrame(tickLoader)
    }

    if (!reduced) {
      loaderRaf = requestAnimationFrame(tickLoader)
    }

    import('../engine/bloomIntro3d').then(({ BloomIntro3DEngine }) => {
      if (cancelled || !canvasRef.current) return
      const engine = new BloomIntro3DEngine(canvasRef.current, {
        reducedMotion: reduced,
        onAccentChange: (hex) => {
          if (!cancelled) introRef.current?.style.setProperty('--bi-accent', hex)
        },
        onPortalFallbackClip: (openProgress, active) => {
          if (cancelled || !introRef.current) return
          if (!active || openProgress <= 0.004) {
            introRef.current.style.clipPath = ''
            introRef.current.style.setProperty('-webkit-clip-path', '')
            return
          }
          const cut = Math.min(100, openProgress * 100)
          const poly = `polygon(0% 0%, ${100 - cut}% 0%, 0% ${100 - cut}%, 0% 100%, 100% 100%, 100% ${cut}%, ${cut}% 100%, 0% 100%)`
          introRef.current.style.clipPath = poly
          introRef.current.style.setProperty('-webkit-clip-path', poly)
        },
        onLoadProgress: (s) => {
          if (cancelled) return
          targetPctRef.current = Math.max(targetPctRef.current, s.pct)
          if (s.msg) setLoadMsg(s.msg.toLowerCase())
          if (s.failed) {
            setNoGl(true)
            engineDoneRef.current = true
            setLoadDisplayPct(100)
            setLoaderDone(true)
          } else if (s.done) {
            engineDoneRef.current = true
            targetPctRef.current = 100
            if (reduced) {
              setLoadDisplayPct(100)
              setLoaderDone(true)
              scheduleHeroPreload()
            }
          }
        },
      })
      engineRef.current = engine

      const introEl = introRef.current
      if (introEl) {
        if (!hasScrolledRef.current && window.scrollY > 0) {
          window.scrollTo({ top: 0, behavior: 'instant' })
        }
        const vh = Math.max(window.innerHeight, 1)
        const sy = window.scrollY
        const rect = introEl.getBoundingClientRect()
        const endEl = document.getElementById('bi-end')
        const endTop = endEl ? endEl.getBoundingClientRect().top + sy : rect.top + sy + Math.max(rect.height - vh, 1)
        const bottomStop = Math.max(endTop + 1, rect.top + sy + Math.max(rect.height - vh, 1))
        const introTravel = Math.max(endTop - (rect.top + sy), 1)
        const portalTravel = Math.max(bottomStop - endTop, 1)
        engine.setProgress(clamp((sy - (rect.top + sy)) / introTravel))
        engine.setPortalProgress(clamp((sy - endTop) / portalTravel))
        engine.setVisible(rect.bottom > 8 && rect.top < vh)
      }
      const wrap = canvasRef.current.parentElement
      if (wrap) {
        engine.resize(wrap.clientWidth, wrap.clientHeight)
        const ro = new ResizeObserver(() => {
          if (wrap) engine.resize(wrap.clientWidth, wrap.clientHeight)
        })
        ro.observe(wrap)
        resizeObserverRef.current = ro
      }
    })

    return () => {
      cancelled = true
      clearTimeout(failsafe)
      clearTimeout(heroWarmTimer)
      cancelAnimationFrame(loaderRaf)
      resizeObserverRef.current?.disconnect()
      resizeObserverRef.current = null
      engineRef.current?.destroy()
      engineRef.current = null
    }
  }, [])

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    let rafPending = false
    let introTop = 0
    let introHeight = 1
    let vh = Math.max(window.innerHeight, 1)
    let endSceneTop = 1
    let introTravel = 1
    let portalTravel = 1
    let totalTravel = 1
    let lastHeroSettled = false
    const warmHeroImgAndMount = () => {
      warmEditorialMedia('all')
      if (!lastPortalMountRef.current) {
        lastPortalMountRef.current = true
        startTransition(() => {
          onPortalMountRef.current?.(true)
        })
      }
    }

    interface CachedScene {
      el: HTMLElement
      inner: HTMLElement | null
      isDive: boolean
      isPortal: boolean
      top: number
      height: number
      wasIn: boolean
      settledOff: boolean
    }
    let cachedScenes: CachedScene[] = []

    const measureLayout = () => {
      const introEl = introRef.current
      if (!introEl) return
      const sy = window.scrollY
      const r = introEl.getBoundingClientRect()
      vh = Math.max(window.innerHeight, 1)
      introTop = r.top + sy
      introHeight = r.height
      totalTravel = Math.max(introHeight - vh, 1)

      const endEl = document.getElementById('bi-end')
      endSceneTop = endEl ? endEl.getBoundingClientRect().top + sy : introTop + totalTravel
      const bottomStop = Math.max(endSceneTop + 1, introTop + totalTravel)
      introTravel = Math.max(endSceneTop - introTop, 1)
      portalTravel = Math.max(bottomStop - endSceneTop, 1)
      portalBoundsRef.current = { endTop: endSceneTop, bottomStop }

      cachedScenes = Array.from(introEl.querySelectorAll<HTMLElement>('.bi-scene')).map((el) => {
        const b = el.getBoundingClientRect()
        return {
          el,
          inner: el.querySelector<HTMLElement>(
            '.bi-scene-inner, .bi-scatter-inner, .bi-dive-inner, .bi-finale-inner',
          ),
          isDive: el.id === 'bi-dive',
          isPortal: el.id === 'bi-portal',
          top: b.top + sy,
          height: b.height,
          wasIn: el.classList.contains('is-in'),
          settledOff: false,
        }
      })
    }

    const tryTriggerTransition = (immediate = false) => {
      if (triggeredRef.current || (!hasScrolledRef.current && !autoGlidingRef.current)) return
      window.clearTimeout(settleTimerRef.current)
      const fire = () => {
        if (triggeredRef.current) return
        if (lastPortalPRef.current >= 0.965) {
          triggeredRef.current = true
          onCompleteRef.current()
        }
      }
      if (immediate || lastPortalPRef.current >= 0.992) {
        fire()
      } else {
        settleTimerRef.current = window.setTimeout(fire, 60)
      }
    }

    const update = () => {
      rafPending = false
      const introEl = introRef.current
      if (!introEl) return

      const sy = window.scrollY
      const top = introTop - sy
      const bottom = top + introHeight

      // Preserve exact Act 1 -> Act 3 introP ∈ [0, 1] up to #bi-end, then scrub portalP ∈ [0, 1] across #bi-portal
      const introP = clamp((sy - introTop) / introTravel)
      const portalP = sy <= endSceneTop ? 0 : clamp((sy - endSceneTop) / portalTravel)
      const totalP = clamp((sy - introTop) / totalTravel)

      if ((totalP > 0.68 || portalP > 0.01) && !lastPortalMountRef.current) {
        warmHeroImgAndMount()
      }

      lastPortalPRef.current = portalP

      engineRef.current?.setProgress(introP)
      engineRef.current?.setPortalProgress(portalP)
      engineRef.current?.setVisible(bottom > 8 && top < vh)

      if (railFillRef.current) {
        railFillRef.current.style.transform = `scaleY(${totalP.toFixed(4)})`
      }
      const pctStep = Math.round(totalP * 20) * 5
      if (pctStep !== lastPctIntRef.current && railPctRef.current) {
        lastPctIntRef.current = pctStep
        railPctRef.current.textContent = String(pctStep).padStart(3, '0') + '%'
      }

      // Single-focus Program IV handoff: gently fade chrome & #bi-end text across portalP ∈ [0, 0.08]
      const portalChromeOp = 1 - smooth(0.0, 0.08, portalP)
      introEl.style.setProperty('--portal-chrome-op', portalChromeOp.toFixed(4))

      const revealDepth = smooth(0.41, 0.94, portalP)
      document.documentElement.style.setProperty('--bf-reveal-p', revealDepth.toFixed(4))

      const nextReveal = portalP >= 0.32
      if (nextReveal !== lastPortalRevealRef.current && (portalP >= 0.32 || portalP < 0.25)) {
        lastPortalRevealRef.current = nextReveal
        introEl.classList.toggle('is-portal-open', nextReveal)
        onPortalActiveRef.current?.(nextReveal)
      }

      const nextFaded = portalP >= 0.08
      if (nextFaded !== lastPortalFadedRef.current) {
        lastPortalFadedRef.current = nextFaded
        introEl.classList.toggle('is-portal-faded', nextFaded)
      }

      const nextHx = clamp(sy / (vh * 0.85))
      const heroDone = nextHx >= 1
      if (!heroDone || !lastHeroSettled) {
        lastHeroSettled = heroDone
        heroTitleRef.current?.style.setProperty('--hx', nextHx.toFixed(4))
        if (heroBottomRef.current) {
          heroBottomRef.current.style.opacity = String(Math.max(0, 1 - nextHx * 2.2))
        }
      }

      const nextExited = bottom <= vh * 0.72
      if (nextExited !== lastExitedRef.current) {
        lastExitedRef.current = nextExited
        chromeStickyRef.current?.classList.toggle('is-exited', nextExited)
        introEl.classList.toggle('has-bi-cursor', !nextExited)
      }

      if (portalP >= 0.965) {
        tryTriggerTransition(autoGlidingRef.current)
      } else if (portalP < 0.94 && settleTimerRef.current) {
        window.clearTimeout(settleTimerRef.current)
      }

      let best = 0
      let bestK = 99

      for (let idx = 0; idx < cachedScenes.length; idx++) {
        const sc = cachedScenes[idx]
        const bTop = sc.top - sy
        const k = (vh * 0.5 - (bTop + sc.height * 0.5)) / (sc.height * 0.5 + vh * 0.5)
        const absK = Math.abs(k)

        if (absK < bestK) {
          bestK = absK
          best = idx
        }

        if (sc.isPortal) {
          if (portalP > 0.01 && !sc.wasIn) {
            sc.wasIn = true
            sc.el.classList.add('is-in')
          } else if (portalP <= 0.01 && sc.wasIn) {
            sc.wasIn = false
            sc.el.classList.remove('is-in')
          }
          continue
        }

        if (absK > 1.05 && sc.settledOff) {
          continue
        }
        sc.settledOff = absK > 1.05

        const kc = clamp(k, -1.05, 1.05)
        if (!reduced && sc.inner) {
          const op = ((1 - smooth(0.5, 0.92, absK)) * portalChromeOp).toFixed(3)
          sc.inner.style.setProperty('--k', kc.toFixed(4))
          sc.inner.style.setProperty('--o', op)
          if (sc.isDive) {
            sc.inner.style.setProperty('--dv', clamp((k + 0.05) / 0.62, 0, 1).toFixed(4))
          }
        } else if (sc.isDive && sc.inner) {
          sc.inner.style.setProperty('--dv', clamp((k + 0.05) / 0.62, 0, 1).toFixed(4))
        }

        if (absK < 0.65 && !sc.wasIn) {
          sc.wasIn = true
          sc.el.classList.add('is-in')
        } else if (absK > 0.98 && sc.wasIn) {
          sc.wasIn = false
          sc.el.classList.remove('is-in')
        }
      }

      if (portalP > 0.04 && cachedScenes.length > 7) {
        best = 7
      }
      if (best !== activeIdxRef.current) {
        activeIdxRef.current = best
        const meta = SCENES_META[best] ?? SCENES_META[0]
        if (figPrefixRef.current) figPrefixRef.current.textContent = meta.figPrefix
        if (figEmRef.current) figEmRef.current.textContent = meta.figEm ?? ''
        if (figSuffixRef.current) figSuffixRef.current.textContent = meta.figSuffix ?? ''
      }
    }

    const cancelAutoGlide = () => {
      if (autoScrollRafRef.current) {
        cancelAnimationFrame(autoScrollRafRef.current)
        autoScrollRafRef.current = 0
        autoGlidingRef.current = false
      }
    }

    const markUserInteracted = () => {
      hasScrolledRef.current = true
      cancelAutoGlide()
    }

    const onWheel = (e: WheelEvent) => {
      hasScrolledRef.current = true
      cancelAutoGlide()
      if (e.deltaY > 4 && lastPortalPRef.current >= 0.985) {
        tryTriggerTransition(true)
      }
    }

    let touchStartY = 0
    const onTouchStart = (e: TouchEvent) => {
      hasScrolledRef.current = true
      cancelAutoGlide()
      touchStartY = e.touches[0]?.clientY ?? 0
    }
    const onTouchMove = (e: TouchEvent) => {
      hasScrolledRef.current = true
      cancelAutoGlide()
      const curY = e.touches[0]?.clientY ?? touchStartY
      if (touchStartY - curY > 18 && lastPortalPRef.current >= 0.985) {
        tryTriggerTransition(true)
      }
    }

    const onScroll = () => {
      if (rafPending) return
      rafPending = true
      requestAnimationFrame(update)
    }

    const onResize = () => {
      measureLayout()
      onScroll()
    }

    if (!hasScrolledRef.current && window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
    measureLayout()
    const onPageShow = () => {
      if (!hasScrolledRef.current) {
        window.scrollTo({ top: 0, behavior: 'instant' })
        measureLayout()
        update()
      }
    }
    window.addEventListener('pageshow', onPageShow)
    update()
    const introRo = introRef.current ? new ResizeObserver(onResize) : null
    if (introRo && introRef.current) introRo.observe(introRef.current)

    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize, { passive: true })
    window.addEventListener('wheel', onWheel, { passive: true })
    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchmove', onTouchMove, { passive: true })
    window.addEventListener('pointerdown', markUserInteracted, { passive: true })
    window.addEventListener('keydown', markUserInteracted, { passive: true })
    return () => {
      cancelAutoGlide()
      window.clearTimeout(settleTimerRef.current)
      document.documentElement.style.removeProperty('--bf-reveal-p')
      introRo?.disconnect()
      window.removeEventListener('pageshow', onPageShow)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('pointerdown', markUserInteracted)
      window.removeEventListener('keydown', markUserInteracted)
    }
  }, [])

  useEffect(() => {
    const fine = window.matchMedia?.('(pointer: fine)').matches
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (!fine || reduced) return

    let tx = -120
    let ty = -120
    let rx = -120
    let ry = -120
    let rafId = 0

    const onMove = (e: PointerEvent) => {
      if (cursorRef.current && !cursorRef.current.classList.contains('is-active')) {
        cursorRef.current.classList.add('is-active')
      }
      tx = e.clientX
      ty = e.clientY
      if (cursorDotRef.current) {
        cursorDotRef.current.style.transform = `translate3d(${tx}px, ${ty}px, 0)`
      }
      const target = e.target as HTMLElement | null
      cursorRef.current?.classList.toggle('is-hover', !!target?.closest('a, button'))
    }

    const trail = () => {
      if (cursorRef.current?.classList.contains('is-active') && cursorRingRef.current) {
        rx += (tx - rx) * 0.16
        ry += (ty - ry) * 0.16
        cursorRingRef.current.style.transform = `translate3d(${rx.toFixed(1)}px, ${ry.toFixed(1)}px, 0)`
      }
      rafId = requestAnimationFrame(trail)
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    rafId = requestAnimationFrame(trail)
    return () => {
      window.removeEventListener('pointermove', onMove)
      cancelAnimationFrame(rafId)
    }
  }, [])

  const scrollToScene = (sceneId: string) => {
    const el = document.getElementById(sceneId)
    if (!el) return
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
  }

  const handleStageClick = (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null
    if (target?.closest('a, button, input, select')) return
    engineRef.current?.triggerPulse()
  }

  const triggerPortalCinematic = () => {
    if (triggeredRef.current || autoGlidingRef.current) return
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    if (reduced) {
      triggeredRef.current = true
      onCompleteRef.current()
      return
    }
    const { endTop, bottomStop } = portalBoundsRef.current
    const startY = Math.max(window.scrollY, endTop)
    if (window.scrollY < endTop - 16) {
      window.scrollTo({ top: endTop, behavior: 'instant' })
    }
    autoGlidingRef.current = true
    const t0 = performance.now()
    const dur = 1850
    const stepGlide = (now: number) => {
      if (!autoGlidingRef.current || triggeredRef.current) return
      const u = clamp((now - t0) / dur)
      const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2
      const nextY = startY + (bottomStop - startY) * ease
      window.scrollTo({ top: nextY, behavior: 'instant' })
      if (u >= 0.995) {
        autoGlidingRef.current = false
        if (!triggeredRef.current) {
          triggeredRef.current = true
          onCompleteRef.current()
        }
        return
      }
      autoScrollRafRef.current = requestAnimationFrame(stepGlide)
    }
    autoScrollRafRef.current = requestAnimationFrame(stepGlide)
  }

  const figMeta = SCENES_META[0]

  return (
    <section
      id="top"
      ref={introRef}
      className={`bi-intro${loaderDone ? ' is-ready' : ''} has-bi-cursor${noGl ? ' is-no-gl' : ''}`}
      style={{ '--bi-accent': '#ff4a6c' } as React.CSSProperties}
      aria-label="Câu chuyện thương hiệu Én Floral Studio"
      onClick={handleStageClick}
    >
      {/* Opening loader */}
      <div
        className={`bi-loader${loaderDone ? ' is-done' : ''}`}
        role="status"
        aria-live="polite"
      >
        <div className="bi-loader-inner">
          <span className="bi-seed" aria-hidden="true" />
          <p className="bi-mono bi-load-row">
            <span>Én Floral · {loadMsg}</span> ·{' '}
            <span className="bi-load-pct">{loadDisplayPct}%</span>
          </p>
        </div>
      </div>

      {/* Floating sticky intro chrome */}
      <div
        ref={chromeStickyRef}
        className="bi-chrome-sticky"
        style={{ opacity: 'var(--portal-chrome-op, 1)' }}
      >
        <header className="bi-chrome">
          <a
            href="#top"
            className="bi-brand"
            onClick={(e) => {
              e.preventDefault()
              scrollToScene('bi-top')
            }}
          >
            <span className="bi-brand-word">Én</span>
            <span className="bi-mono bi-brand-spec">Câu chuyện hoa</span>
          </a>

          <button
            type="button"
            className="bi-skip-top"
            onClick={triggerPortalCinematic}
          >
            <span>Vào cửa hàng</span>
            <span aria-hidden="true">→</span>
          </button>
        </header>

        <aside className="bi-fig">
          <span>
            <span ref={figPrefixRef}>{figMeta.figPrefix}</span>
            <b ref={figEmRef}>{figMeta.figEm ?? ''}</b>
            <span ref={figSuffixRef}>{figMeta.figSuffix ?? ''}</span>
          </span>
        </aside>

        <div className="bi-rail" aria-hidden="true">
          <div className="bi-rail-track">
            <span
              ref={railFillRef}
              className="bi-rail-fill"
              style={{ transform: 'scaleY(0)' }}
            />
          </div>
          <span ref={railPctRef} className="bi-mono bi-rail-pct">
            000%
          </span>
        </div>

        <div className="bi-corners" aria-hidden="true">
          <span className="bi-plus is-bl">+</span>
          <span className="bi-plus is-br">+</span>
        </div>
      </div>

      {/* Custom trailing cursor */}
      <div ref={cursorRef} className="bi-cursor" aria-hidden="true">
        <span ref={cursorDotRef} className="bi-cursor-dot" />
        <span ref={cursorRingRef} className="bi-cursor-ring" />
      </div>

      {/* Sticky full-viewport WebGL canvas */}
      <div className="bi-stage-wrap" aria-hidden="true">
        <canvas ref={canvasRef} className="bi-canvas" />
      </div>

      {/* 7 quiet editorial scenes */}
      <div className="bi-story">
        {/* Scene 0: Hero */}
        <section id="bi-top" className="bi-scene is-hero is-in">
          <h1
            ref={heroTitleRef}
            className="bi-hero-title"
            aria-label="Én Floral"
            style={{ '--hx': '0' } as React.CSSProperties}
          >
            {HERO_CHARS.map((item, idx) => (
              <span
                key={idx}
                className="bi-l"
                aria-hidden="true"
                style={
                  {
                    '--dx': item.dx,
                    '--dy': item.dy,
                    '--rx': item.rx,
                    '--ry': item.ry,
                  } as React.CSSProperties
                }
              >
                <span
                  className="bi-li"
                  style={{ '--i': idx } as React.CSSProperties}
                >
                  {item.ch}
                </span>
              </span>
            ))}
          </h1>

          <div
            ref={heroBottomRef}
            className="bi-hero-bottom"
            style={{ opacity: 1 }}
          >
            <p className="bi-hero-lede">
              Mỗi đóa hoa đều mang theo một bức thư chưa kịp viết thành lời —
              cuộn nhẹ để theo dấu hành trình của Én.
            </p>
            <span className="bi-mono bi-scroll-cue">
              Cuộn xuống để bắt đầu ↓
            </span>
          </div>
        </section>

        {/* Scene 1: First movement */}
        <section id="bi-a1" className="bi-scene is-chapter is-left">
          <div className="bi-scene-inner">
            <span className="bi-watermark" aria-hidden="true">
              I
            </span>
            <p className="bi-mono bi-eyebrow">Chương I · Khởi nguồn</p>
            <h2 className="bi-chapter-title">
              <SplitWords
                parts={[
                  { text: 'Bắt đầu từ một ' },
                  { text: 'nụ chờ.', em: true },
                ]}
              />
            </h2>
            <p className="bi-chapter-body">
              Từ 05:30 mỗi sớm, Én chọn lại những cành hoa còn nguyên lớp sương
              mai để từng lớp cánh mở lòng thật chậm.
            </p>
          </div>
        </section>

        {/* Scene 2: Wind interlude */}
        <section id="bi-wind" className="bi-scene is-scatter">
          <div className="bi-scatter-inner">
            <div className="bi-marquee-wrap" aria-hidden="true">
              <p className="bi-marquee">
                <span>Rồi một cơn gió ngang qua — </span>
                <span>Rồi một cơn gió ngang qua — </span>
                <span>Rồi một cơn gió ngang qua — </span>
                <span>Rồi một cơn gió ngang qua — </span>
              </p>
            </div>
            <div className="bi-scatter-caption">
              <p>
                Những cánh hoa tưởng chừng tản mác thực ra đang tìm đường ghép
                lại thành một dáng hình dịu dàng hơn.
              </p>
            </div>
          </div>
        </section>

        {/* Scene 3: Second movement */}
        <section id="bi-a2" className="bi-scene is-chapter is-right">
          <div className="bi-scene-inner">
            <span className="bi-watermark" aria-hidden="true">
              II
            </span>
            <p className="bi-mono bi-eyebrow">Chương II · Bên khung cửa</p>
            <h2 className="bi-chapter-title">
              <SplitWords
                parts={[
                  { text: 'An yên như hoa ' },
                  { text: 'lặng bên mặt nước.', em: true },
                ]}
              />
            </h2>
            <p className="bi-chapter-body">
              Chỉ còn tiếng kéo tỉa gốc và làn nước mát lành, để sắc đỏ lắng
              xuống thành gam trắng dịu êm gửi tặng người thương.
            </p>
          </div>
        </section>

        {/* Scene 4: Dive */}
        <section id="bi-dive" className="bi-scene is-dive">
          <div className="bi-dive-inner">
            <h2 className="bi-dive-title">
              <SplitWords
                parts={[
                  { text: 'Chạm vào ' },
                  { text: 'sâu thẳm.', em: true },
                ]}
              />
            </h2>
            <p className="bi-mono bi-dive-sub">
              Qua lớp hương mỏng · chạm tới điều chân thành
            </p>
          </div>
        </section>

        {/* Scene 5: Third movement */}
        <section id="bi-a3" className="bi-scene is-chapter is-left">
          <div className="bi-scene-inner">
            <span className="bi-watermark" aria-hidden="true">
              III
            </span>
            <p className="bi-mono bi-eyebrow">Chương III · Cánh én</p>
            <h2 className="bi-chapter-title">
              <SplitWords
                parts={[
                  { text: 'Khi đóa hoa thành ' },
                  { text: 'một ký ức.', em: true },
                ]}
              />
            </h2>
            <p className="bi-chapter-body">
              Hoa rồi sẽ có ngày khép cánh, nhưng tấm thiệp viết tay còn thơm
              mùi giấy và khoảnh khắc trao hoa sẽ ở lại rất lâu.
            </p>
          </div>
        </section>

        {/* Scene 6: Finale */}
        <section id="bi-end" className="bi-scene is-finale">
          <div className="bi-finale-inner">
            <p className="bi-mono bi-eyebrow">Én Floral Studio · Sài Gòn</p>
            <h2 className="bi-finale-title">
              <SplitWords
                parts={[
                  { text: 'Hoa gửi lời, ' },
                  { text: 'Én gửi tình.', em: true },
                ]}
              />
            </h2>
            <p className="bi-finale-body">
              Chẳng cần đợi một dịp thật lớn — đôi khi chỉ một bó hoa vừa ý lúc
              bất chợt đã đủ sưởi ấm cả một ngày dài.
            </p>
            <div className="bi-finale-actions">
              <button
                type="button"
                className="bi-finale-cue"
                onClick={triggerPortalCinematic}
              >
                <span>Cuộn tiếp để cánh bướm mở lối vào cửa hàng →</span>
              </button>
            </div>
          </div>
        </section>

        {/* Scene 7: Chương IV — Butterfly Slash Portal (Single-Focus 3D Stage, 0 blocking UI) */}
        <section id="bi-portal" className="bi-scene is-portal" aria-hidden="true" />
      </div>
    </section>
  )
}
