import { create } from 'zustand'
import type { OrderItemSpec } from './data/sharedCatalog'

export interface CartItem {
  id: string
  name: string
  qty: number
  unitPriceVnd: number
  summary: string
  thumb?: string
  orderSpec?: OrderItemSpec
}

interface ShopStore {
  cart: CartItem[]
  drawerOpen: boolean
  addItem: (item: Omit<CartItem, 'qty'>, qty?: number) => void
  setQty: (id: string, qty: number) => void
  removeItem: (id: string) => void
  clear: () => void
  setDrawerOpen: (open: boolean) => void
}

const CART_STORAGE_KEY = 'en-cart-v1'

function readCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (it): it is CartItem =>
        Boolean(it) &&
        typeof it.id === 'string' &&
        typeof it.name === 'string' &&
        typeof it.qty === 'number' &&
        it.qty > 0 &&
        typeof it.unitPriceVnd === 'number' &&
        it.unitPriceVnd >= 0 &&
        typeof it.summary === 'string',
    )
  } catch {
    return []
  }
}

function persistCart(cart: CartItem[]): void {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart))
  } catch {
    // Retry without thumbs if storage quota is tight
    try {
      const compact = cart.map(({ thumb: _thumb, ...rest }) => rest)
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(compact))
    } catch {
      // Ignore storage errors
    }
  }
}

export const useShopStore = create<ShopStore>((set, get) => ({
  cart: typeof window !== 'undefined' ? readCart() : [],
  drawerOpen: false,

  addItem: (item, qty = 1) => {
    const safeQty = Math.max(1, Math.round(qty))
    const current = get().cart
    const existing = current.find((c) => c.id === item.id)
    const next = existing
      ? current.map((c) =>
          c.id === item.id
            ? {
                ...c,
                qty: c.qty + safeQty,
                thumb: item.thumb ?? c.thumb,
                orderSpec: item.orderSpec ?? c.orderSpec,
              }
            : c,
        )
      : [...current, { ...item, qty: safeQty }]
    set({ cart: next })
    persistCart(next)
  },

  setQty: (id, qty) => {
    const safeQty = Math.round(qty)
    const next =
      safeQty <= 0
        ? get().cart.filter((c) => c.id !== id)
        : get().cart.map((c) => (c.id === id ? { ...c, qty: safeQty } : c))
    set({ cart: next })
    persistCart(next)
  },

  removeItem: (id) => {
    const next = get().cart.filter((c) => c.id !== id)
    set({ cart: next })
    persistCart(next)
  },

  clear: () => {
    set({ cart: [] })
    persistCart([])
  },

  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
}))
