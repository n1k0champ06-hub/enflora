import { useEffect, useRef, useState } from 'react'
import type { MonarchBeautyStudio, StudioViewPreset } from '../engine/monarchBeautyStudio'

const VIEW_TABS: Array<{ id: StudioViewPreset; label: string }> = [
  { id: 'hero_sanctuary', label: '01 · Beauty Đậu Cánh' },
  { id: 'hero_ascent', label: '02 · Beauty Cất Cánh' },
  { id: 'dorsal_plan', label: '03 · Mặt Lưng Gân' },
  { id: 'clay_wings', label: '04 · Clay 2× Lưới' },
  { id: 'closeup_body', label: '05 · Cận Thân Obsidian' },
  { id: 'closeup_optical', label: '06 · Quang Học Sapphire' },
]

export function MonarchBeautyStage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const studioRef = useRef<MonarchBeautyStudio | null>(null)
  const [preset, setPreset] = useState<StudioViewPreset>('hero_sanctuary')
  const [hudStats, setHudStats] = useState<string>('Initializing WebGL2 Studio…')

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let active = true
    let timer = 0
    let ro: ResizeObserver | null = null

    import('../engine/monarchBeautyStudio').then(({ MonarchBeautyStudio }) => {
      if (!active || !canvasRef.current) return
      const st = new MonarchBeautyStudio(canvasRef.current)
      studioRef.current = st
      const p = canvasRef.current.parentElement
      if (p) {
        ro = new ResizeObserver(() => {
          if (p) st.resize(p.clientWidth, p.clientHeight)
        })
        ro.observe(p)
      }
      timer = window.setInterval(() => {
        const tm = st.getTelemetry()
        setHudStats(
          `Calls: ${tm.calls} · Tris: ${tm.tris.toLocaleString()} · Shaders: ${tm.programs} · Tex: ${tm.textures} · Build: ${tm.buildMs}ms · ${tm.avgFrameMs}ms (${tm.fps} FPS)`,
        )
      }, 250)
    })

    return () => {
      active = false
      clearInterval(timer)
      ro?.disconnect()
      studioRef.current?.dispose()
      studioRef.current = null
    }
  }, [])

  const selectPreset = (id: StudioViewPreset) => {
    setPreset(id)
    studioRef.current?.applyPreset(id)
  }

  const [hudHidden, setHudHidden] = useState(
    () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('clean') === '1',
  )

  return (
    <main
      style={{
        position: 'fixed',
        inset: 0,
        background: '#030818',
        color: '#e6effc',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        overflow: 'hidden',
      }}
    >
      <canvas
        ref={canvasRef}
        style={{ width: '100%', height: '100%', display: 'block', touchAction: 'none' }}
      />

      {!hudHidden && (
        <header
          style={{
            position: 'fixed',
            top: 14,
            left: 16,
            right: 16,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            pointerEvents: 'none',
          }}
        >
        <div
          style={{
            background: 'rgba(6, 14, 34, 0.72)',
            border: '1px solid rgba(132, 186, 255, 0.22)',
            backdropFilter: 'blur(10px)',
            borderRadius: 10,
            padding: '8px 14px',
            pointerEvents: 'auto',
          }}
        >
          <div style={{ fontSize: 12, letterSpacing: '0.14em', textTransform: 'uppercase', color: '#8ac4ff' }}>
            Celestial Monarch · Standalone Beauty Render Stage
          </div>
          <div style={{ fontSize: 12, opacity: 0.85, marginTop: 2 }}>{hudStats}</div>
        </div>

        <nav
          aria-label="Beauty Studio Camera Presets"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            pointerEvents: 'auto',
          }}
        >
          {VIEW_TABS.map((t) => {
            const on = t.id === preset
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => selectPreset(t.id)}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 8,
                  border: on ? '1px solid rgba(140, 205, 255, 0.85)' : '1px solid rgba(132, 186, 255, 0.22)',
                  background: on ? 'rgba(26, 78, 178, 0.72)' : 'rgba(6, 14, 34, 0.72)',
                  color: '#eef5ff',
                  fontSize: 12,
                  fontWeight: on ? 600 : 400,
                  cursor: 'pointer',
                }}
              >
                {t.label}
              </button>
            )
          })}
          <button
            type="button"
            onClick={() => setHudHidden(true)}
            style={{
              minHeight: 44,
              padding: '0 12px',
              borderRadius: 8,
              border: '1px solid rgba(132, 186, 255, 0.22)',
              background: 'rgba(6, 14, 34, 0.72)',
              color: '#a8c8f0',
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            Ẩn HUD
          </button>
        </nav>
      </header>
      )}
    </main>
  )
}
