import { create } from 'zustand'
import type {
  CatalogProduct,
  ContainerSpec,
  PickItem,
  StemAsset,
} from './engine/types'
import {
  PRESETS_VI,
  RIBBON_META,
  SIZE_TIERS,
  loadBouquetData,
} from './data/catalog'
import { describeBouquetVi, type DescribeResult } from './lib/describe'
import { decodeBouquetState, encodeBouquetState } from './lib/share'

export type PanelTab = 'flowers' | 'wrap' | 'ribbon' | 'vase'
export type RoleFilter = 'all' | 'focal' | 'secondary' | 'filler' | 'greenery'

interface BouquetSnapshot {
  picks: PickItem[]
  paper: string
  holder: string
  ribbon: string
  autoGreenery: boolean
  seed: number
}

interface PersistedState {
  picks: PickItem[]
  paper: string
  holder: string
  ribbon: string
  autoGreenery: boolean
  seed: number
  note: string
}

const STORAGE_KEY = 'en-v1'
const MAX_HISTORY = 40
export const MAX_PICKS = SIZE_TIERS[SIZE_TIERS.length - 1].cap

let uidCounter = 1
const nextUid = () => uidCounter++

let hashListenerBound = false
let initStarted = false

function clonePicks(picks: PickItem[]): PickItem[] {
  return picks.map((p) => ({ ...p }))
}

function makeSnapshot(s: BouquetSnapshot): BouquetSnapshot {
  return {
    picks: clonePicks(s.picks),
    paper: s.paper,
    holder: s.holder,
    ribbon: s.ribbon,
    autoGreenery: s.autoGreenery,
    seed: s.seed,
  }
}

function persistLocal(state: PersistedState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Ignore storage quota/privacy errors
  }
}

function readLocal(): Partial<PersistedState> | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

function sanitizePicks(
  rawPicks: PickItem[] | undefined,
  productsByKey: Map<string, CatalogProduct>,
): PickItem[] {
  if (!Array.isArray(rawPicks)) return []
  const out: PickItem[] = []
  for (const item of rawPicks) {
    if (!item || typeof item.product !== 'string') continue
    if (!productsByKey.has(item.product)) continue
    const uid =
      typeof item.uid === 'number' && Number.isFinite(item.uid) && item.uid > 0
        ? item.uid
        : nextUid()
    if (uid >= uidCounter) uidCounter = uid + 1
    const clean: PickItem = { uid, product: item.product }
    if (typeof item.dx === 'number' && Number.isFinite(item.dx)) clean.dx = item.dx
    if (typeof item.dy === 'number' && Number.isFinite(item.dy)) clean.dy = item.dy
    if (typeof item.spin === 'number' && Number.isFinite(item.spin)) clean.spin = item.spin
    out.push(clean)
    if (out.length >= MAX_PICKS) break
  }
  return out
}

function resolveHolder(
  candidate: string | undefined,
  containersById: Map<string, ContainerSpec>,
  fallback: string,
): string {
  if (candidate && containersById.has(candidate)) return candidate
  if (containersById.has(fallback)) return fallback
  const first = containersById.keys().next()
  return first.done ? fallback : first.value
}

function resolveRibbon(candidate: string | undefined, fallback = 'ribbon_wine'): string {
  if (candidate && RIBBON_META[candidate]) return candidate
  return fallback
}

function buildPresetState(
  presetId: string,
  productsByKey: Map<string, CatalogProduct>,
  containersById: Map<string, ContainerSpec>,
): BouquetSnapshot {
  const preset = PRESETS_VI.find((p) => p.id === presetId) ?? PRESETS_VI[0]
  const picks: PickItem[] = []
  if (preset) {
    for (const key of preset.picks) {
      if (productsByKey.has(key) && picks.length < MAX_PICKS) {
        picks.push({ uid: nextUid(), product: key })
      }
    }
  }
  const holder = resolveHolder(preset?.holder, containersById, 'wrap_blush')
  const paper = holder.startsWith('wrap_')
    ? holder
    : resolveHolder('wrap_blush', containersById, holder)
  const ribbon = resolveRibbon(preset?.ribbon, 'ribbon_wine')
  return {
    picks,
    paper,
    holder,
    ribbon,
    autoGreenery: true,
    seed: preset?.seed ?? 1337,
  }
}

export interface BouquetStore {
  // Loaded catalog data
  ready: boolean
  loadingError: string | null
  products: CatalogProduct[]
  productsByKey: Map<string, CatalogProduct>
  containers: ContainerSpec[]
  containersById: Map<string, ContainerSpec>
  greeneryPool: StemAsset[]
  lexicons: unknown

  // Bouquet state
  picks: PickItem[]
  paper: string
  holder: string
  ribbon: string
  autoGreenery: boolean
  seed: number
  note: string

  // UI state
  selectedUid: number | null
  tab: PanelTab
  roleFilter: RoleFilter
  search: string
  past: BouquetSnapshot[]
  future: BouquetSnapshot[]

  // Actions
  init: () => Promise<void>
  restoreFromHash: () => boolean
  addProduct: (key: string, offset?: { dx: number; dy: number }) => void
  removeUid: (uid: number) => void
  removeOneKey: (key: string) => void
  duplicateUid: (uid: number) => void
  moveUid: (uid: number, dx: number, dy: number) => void
  spinUid: (uid: number, deltaRad: number) => void
  resetUidPosition: (uid: number) => void
  setHolder: (id: string) => void
  setRibbon: (id: string) => void
  setAutoGreenery: (v: boolean) => void
  shuffle: () => void
  applyPreset: (presetId: string) => void
  applyRecipe: (recipe: { picks: string[]; holder: string; ribbon?: string }) => void
  describeFromText: (text: string) => DescribeResult | null
  clear: () => void
  undo: () => void
  redo: () => void
  select: (uid: number | null) => void
  setTab: (tab: PanelTab) => void
  setRoleFilter: (role: RoleFilter) => void
  setSearch: (search: string) => void
  setNote: (note: string) => void
  getShareHash: () => string
}

export const useBouquetStore = create<BouquetStore>((set, get) => {
  const pushAndSet = (
    patch: Partial<BouquetSnapshot> & {
      selectedUid?: number | null
    },
    recordHistory = true,
  ) => {
    const cur = get()
    const nextPast = recordHistory
      ? [...cur.past.slice(-(MAX_HISTORY - 1)), makeSnapshot(cur)]
      : cur.past

    const nextPicks = patch.picks ?? cur.picks
    const nextPaper = patch.paper ?? cur.paper
    const nextHolder = patch.holder ?? cur.holder
    const nextRibbon = patch.ribbon ?? cur.ribbon
    const nextAuto = patch.autoGreenery ?? cur.autoGreenery
    const nextSeed = patch.seed ?? cur.seed

    set({
      picks: nextPicks,
      paper: nextPaper,
      holder: nextHolder,
      ribbon: nextRibbon,
      autoGreenery: nextAuto,
      seed: nextSeed,
      selectedUid:
        patch.selectedUid !== undefined ? patch.selectedUid : cur.selectedUid,
      past: nextPast,
      future: recordHistory ? [] : cur.future,
    })

    persistLocal({
      picks: nextPicks,
      paper: nextPaper,
      holder: nextHolder,
      ribbon: nextRibbon,
      autoGreenery: nextAuto,
      seed: nextSeed,
      note: cur.note,
    })
  }

  return {
    ready: false,
    loadingError: null,
    products: [],
    productsByKey: new Map(),
    containers: [],
    containersById: new Map(),
    greeneryPool: [],
    lexicons: null,

    picks: [],
    paper: 'wrap_blush',
    holder: 'wrap_blush',
    ribbon: 'ribbon_wine',
    autoGreenery: true,
    seed: 1337,
    note: '',

    selectedUid: null,
    tab: 'flowers',
    roleFilter: 'all',
    search: '',
    past: [],
    future: [],

    init: async () => {
      if (get().ready || initStarted) return
      initStarted = true

      try {
        const data = await loadBouquetData()
        const productsByKey = new Map<string, CatalogProduct>()
        for (const p of data.products) productsByKey.set(p.key, p)
        const containersById = new Map<string, ContainerSpec>()
        for (const c of data.containers) containersById.set(c.id, c)

        set({
          products: data.products,
          productsByKey,
          containers: data.containers,
          containersById,
          greeneryPool: data.greeneryPool,
          lexicons: data.lexicons,
        })

        // 1. Try restoring from URL hash
        const restoredHash = get().restoreFromHash()

        if (!restoredHash) {
          // 2. Try restoring from localStorage
          const saved = readLocal()
          const savedPicks = saved ? sanitizePicks(saved.picks, productsByKey) : []
          if (saved && savedPicks.length > 0) {
            const paper = resolveHolder(saved.paper, containersById, 'wrap_blush')
            const holder = resolveHolder(saved.holder, containersById, paper)
            const ribbon = resolveRibbon(saved.ribbon, 'ribbon_wine')
            set({
              picks: savedPicks,
              paper,
              holder,
              ribbon,
              autoGreenery:
                typeof saved.autoGreenery === 'boolean' ? saved.autoGreenery : true,
              seed:
                typeof saved.seed === 'number' && Number.isFinite(saved.seed)
                  ? saved.seed
                  : 1337,
              note: typeof saved.note === 'string' ? saved.note : '',
            })
          } else {
            // 3. Default preset
            const presetState = buildPresetState(
              PRESETS_VI[0]?.id ?? '',
              productsByKey,
              containersById,
            )
            set({ ...presetState })
          }
        }

        set({ ready: true, loadingError: null })

        if (!hashListenerBound && typeof window !== 'undefined') {
          hashListenerBound = true
          window.addEventListener('hashchange', () => {
            get().restoreFromHash()
          })
        }
      } catch (err) {
        initStarted = false
        set({
          loadingError:
            err instanceof Error
              ? err.message
              : 'Không thể tải dữ liệu hoa. Vui lòng thử tải lại trang.',
        })
      }
    },

    restoreFromHash: () => {
      if (typeof window === 'undefined') return false
      const rawHash = window.location.hash.replace(/^#/, '').trim()
      if (!rawHash) return false
      const { productsByKey, containersById } = get()
      if (productsByKey.size === 0) return false

      const decoded = decodeBouquetState(rawHash)
      if (!decoded) return false

      const picks = sanitizePicks(decoded.picks, productsByKey)
      const paper = resolveHolder(decoded.paper, containersById, 'wrap_blush')
      const holder = resolveHolder(decoded.holder, containersById, paper)
      const ribbon = resolveRibbon(decoded.ribbon, 'ribbon_wine')
      const autoGreenery =
        typeof decoded.autoGreenery === 'boolean' ? decoded.autoGreenery : true
      const seed =
        typeof decoded.seed === 'number' && Number.isFinite(decoded.seed)
          ? decoded.seed
          : 1337
      const note = typeof decoded.note === 'string' ? decoded.note : ''

      set({
        picks,
        paper,
        holder,
        ribbon,
        autoGreenery,
        seed,
        note,
        selectedUid: null,
      })

      persistLocal({ picks, paper, holder, ribbon, autoGreenery, seed, note })
      return true
    },

    addProduct: (key, offset) => {
      const { picks, productsByKey } = get()
      const prod = productsByKey.get(key)
      if (!prod) return
      if (picks.length >= MAX_PICKS) return
      const existingCount = picks.filter((p) => p.product === key).length
      if (existingCount >= prod.stock) return

      const item: PickItem = { uid: nextUid(), product: key }
      if (offset && Number.isFinite(offset.dx) && Number.isFinite(offset.dy)) {
        item.dx = Math.round(offset.dx)
        item.dy = Math.round(offset.dy)
      }
      pushAndSet({ picks: [...picks, item] })
    },

    removeUid: (uid) => {
      const { picks, selectedUid } = get()
      if (!picks.some((p) => p.uid === uid)) return
      pushAndSet({
        picks: picks.filter((p) => p.uid !== uid),
        selectedUid: selectedUid === uid ? null : selectedUid,
      })
    },

    removeOneKey: (key) => {
      const { picks, selectedUid } = get()
      let idx = -1
      for (let i = picks.length - 1; i >= 0; i--) {
        if (picks[i].product === key) {
          idx = i
          break
        }
      }
      if (idx === -1) return
      const removedUid = picks[idx].uid
      const next = [...picks.slice(0, idx), ...picks.slice(idx + 1)]
      pushAndSet({
        picks: next,
        selectedUid: selectedUid === removedUid ? null : selectedUid,
      })
    },

    duplicateUid: (uid) => {
      const { picks, productsByKey } = get()
      if (picks.length >= MAX_PICKS) return
      const src = picks.find((p) => p.uid === uid)
      if (!src) return
      const prod = productsByKey.get(src.product)
      const existingCount = picks.filter((p) => p.product === src.product).length
      if (prod && existingCount >= prod.stock) return
      const newUid = nextUid()
      const clone: PickItem = {
        uid: newUid,
        product: src.product,
        dx: (src.dx ?? 0) + 22,
        dy: (src.dy ?? 0) - 16,
        spin: src.spin,
      }
      pushAndSet({
        picks: [...picks, clone],
        selectedUid: newUid,
      })
    },

    moveUid: (uid, dx, dy) => {
      const { picks } = get()
      const target = picks.find((p) => p.uid === uid)
      if (!target) return
      const rdx = Math.round(dx)
      const rdy = Math.round(dy)
      if ((target.dx ?? 0) === rdx && (target.dy ?? 0) === rdy) return
      pushAndSet({
        picks: picks.map((p) =>
          p.uid === uid ? { ...p, dx: rdx, dy: rdy } : p,
        ),
      })
    },

    spinUid: (uid, deltaRad) => {
      const { picks } = get()
      if (!picks.some((p) => p.uid === uid)) return
      pushAndSet({
        picks: picks.map((p) =>
          p.uid === uid
            ? { ...p, spin: Number(((p.spin ?? 0) + deltaRad).toFixed(3)) }
            : p,
        ),
      })
    },

    resetUidPosition: (uid) => {
      const { picks } = get()
      const target = picks.find((p) => p.uid === uid)
      if (!target) return
      if (
        target.dx === undefined &&
        target.dy === undefined &&
        target.spin === undefined
      ) {
        return
      }
      pushAndSet({
        picks: picks.map((p) =>
          p.uid === uid ? { uid: p.uid, product: p.product } : p,
        ),
      })
    },

    setHolder: (id) => {
      const { containersById, paper, holder } = get()
      const spec = containersById.get(id)
      if (!spec || id === holder) return
      pushAndSet({
        holder: id,
        paper: spec.kind === 'wrap' ? id : paper,
      })
    },

    setRibbon: (id) => {
      if (!RIBBON_META[id] || id === get().ribbon) return
      pushAndSet({ ribbon: id })
    },

    setAutoGreenery: (v) => {
      if (get().autoGreenery === v) return
      pushAndSet({ autoGreenery: v })
    },

    shuffle: () => {
      const { picks } = get()
      const freshSeed = Math.floor(Math.random() * 900_000_000) + 1
      const cleaned = picks.map((p) => ({ uid: p.uid, product: p.product }))
      pushAndSet({
        picks: cleaned,
        seed: freshSeed,
        selectedUid: null,
      })
    },

    applyPreset: (presetId) => {
      const { productsByKey, containersById } = get()
      const next = buildPresetState(presetId, productsByKey, containersById)
      pushAndSet({
        ...next,
        selectedUid: null,
      })
    },

    applyRecipe: (recipe) => {
      const { productsByKey, containersById, ribbon: currentRibbon } = get()
      const picks: PickItem[] = []
      const counts = new Map<string, number>()
      for (const key of recipe.picks) {
        const prod = productsByKey.get(key)
        if (!prod || picks.length >= MAX_PICKS) continue
        const curCount = counts.get(key) ?? 0
        if (curCount >= prod.stock) continue
        counts.set(key, curCount + 1)
        picks.push({ uid: nextUid(), product: key })
      }
      if (picks.length === 0) return
      const holder = resolveHolder(recipe.holder, containersById, 'wrap_blush')
      const paper = holder.startsWith('wrap_')
        ? holder
        : resolveHolder('wrap_blush', containersById, holder)
      const ribbon = resolveRibbon(recipe.ribbon, currentRibbon)
      pushAndSet({
        picks,
        paper,
        holder,
        ribbon,
        autoGreenery: true,
        seed: Math.floor(Math.random() * 900_000_000) + 1,
        selectedUid: null,
      })
    },

    describeFromText: (text) => {
      const { ready, products, containers, lexicons, paper, seed } = get()
      if (!ready || !text.trim()) return null
      const nextSeed = Math.floor(Math.random() * 900_000_000) + 1
      const result = describeBouquetVi(text, {
        products,
        containers,
        lexicons,
        currentPaper: paper,
        seed: seed ^ nextSeed,
        nextUid,
      })
      if (result.picks.length > 0) {
        pushAndSet({
          picks: result.picks,
          paper: result.paper,
          holder: result.holder,
          seed: nextSeed,
          selectedUid: null,
        })
      }
      return result
    },

    clear: () => {
      const { picks } = get()
      if (picks.length === 0) return
      pushAndSet({
        picks: [],
        selectedUid: null,
      })
    },

    undo: () => {
      const { past, future } = get()
      if (past.length === 0) return
      const previous = past[past.length - 1]
      const current = makeSnapshot(get())
      set({
        ...previous,
        selectedUid: null,
        past: past.slice(0, -1),
        future: [...future.slice(-(MAX_HISTORY - 1)), current],
      })
      persistLocal({ ...previous, note: get().note })
    },

    redo: () => {
      const { past, future } = get()
      if (future.length === 0) return
      const next = future[future.length - 1]
      const current = makeSnapshot(get())
      set({
        ...next,
        selectedUid: null,
        past: [...past.slice(-(MAX_HISTORY - 1)), current],
        future: future.slice(0, -1),
      })
      persistLocal({ ...next, note: get().note })
    },

    select: (uid) => set({ selectedUid: uid }),
    setTab: (tab) => set({ tab }),
    setRoleFilter: (roleFilter) => set({ roleFilter }),
    setSearch: (search) => set({ search }),
    setNote: (note) => {
      set({ note })
      const cur = get()
      persistLocal({
        picks: cur.picks,
        paper: cur.paper,
        holder: cur.holder,
        ribbon: cur.ribbon,
        autoGreenery: cur.autoGreenery,
        seed: cur.seed,
        note,
      })
    },

    getShareHash: () => {
      const { picks, paper, holder, ribbon, autoGreenery, seed, note } = get()
      return encodeBouquetState({
        picks,
        paper,
        holder,
        ribbon,
        autoGreenery,
        seed,
        note,
      })
    },
  }
})
