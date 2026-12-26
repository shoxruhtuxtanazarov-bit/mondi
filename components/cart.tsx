'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { track } from '@/lib/track'
import Link from 'next/link'
import { AnimatePresence, motion } from 'motion/react'
import { formatPrice, num } from '@/lib/format'
import { plural } from '@/lib/i18n'
import { lockScroll, useI18n } from './app'
import { loadLiveMenu } from './live'
import { useOrdering } from './ordering'
import { Icon } from './ui'

// Корзина хранится в браузере и переживает перезагрузку страницы.

export type CartItem = { id: number; name: string; price: number; src: string | null; qty: number }
type AddInput = { id: number; name: string; price: number; img: { src: string } | null }

type CartValue = {
  items: CartItem[]
  count: number
  total: number
  ready: boolean
  bump: number
  add: (dish: AddInput, from?: Element | null) => void
  setQty: (id: number, qty: number) => void
  qty: (id: number) => number
  addMany: (dishes: CartItem[]) => void
  setPrices: (priceOf: (id: number) => number | undefined) => void
  clear: () => void
  isOpen: boolean
  open: () => void
  close: () => void
}

const CartContext = createContext<CartValue | null>(null)
const STORAGE_KEY = 'mondi-cart'
// Больше backend не принимает в одной строке заказа.
const MAX_QTY = 50

function load(): CartItem[] {
  try {
    const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
    // Старая или повреждённая запись без цены дала бы «NaN» в итоге: приводим её к числам.
    return Array.isArray(list) ? list.filter((x) => x && typeof x.id === 'number' && num(x.qty) > 0).map((x) => ({ ...x, qty: Math.min(MAX_QTY, Math.round(num(x.qty))), price: num(x.price) })) : []
  } catch {
    return []
  }
}

/** Видимая на экране кнопка корзины — туда «летит» добавленное блюдо. */
function cartTarget() {
  return [...document.querySelectorAll('[data-cart-target]')].find((el) => {
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight
  })
}

type Toast = { key: number; name: string } | { key: number; gone: number }
type Flyer = { key: number; src: string | null; x0: number; y0: number; x1: number; y1: number }

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([])
  const [ready, setReady] = useState(false)
  const [flyers, setFlyers] = useState<Flyer[]>([])
  const [toast, setToast] = useState<Toast | null>(null)
  const [bump, setBump] = useState(0)
  const [isOpen, setOpen] = useState(false)
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  // Что уже лежит в корзине: в отчёт посещений идёт только первое добавление блюда.
  const inCart = useRef(new Set<number>())
  useEffect(() => {
    inCart.current = new Set(items.map((x) => x.id))
  }, [items])
  const countNew = (id: number) => {
    if (inCart.current.has(id)) return
    inCart.current.add(id)
    track({ type: 'cart', menu_id: id })
  }

  // Сохранённую корзину читаем после первой отрисовки: на сервере её нет.
  useEffect(() => {
    setItems(load())
    setReady(true)
    const onStorage = (e: StorageEvent) => e.key === STORAGE_KEY && setItems(load())
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  // Меню на backend могли перезалить: у блюд тогда новые номера, а старые из корзины заказать нельзя.
  // При открытии сайта сверяем корзину с меню: чего в нём нет — убираем, остальному обновляем цену и название.
  useEffect(() => {
    if (!ready) return
    let stop = false
    void loadLiveMenu().then((menu) => {
      if (stop || !menu?.size) return
      const saved = load()
      const gone = saved.filter((x) => !menu.has(x.id)).length
      if (gone) {
        clearTimeout(toastTimer.current)
        setToast({ key: Date.now(), gone })
        toastTimer.current = setTimeout(() => setToast(null), 7000)
      }
      setItems((list) => {
        const kept = list.filter((x) => menu.has(x.id))
        const next = kept.map((x) => {
          const dish = menu.get(x.id)!
          return dish.price === x.price ? x : { ...x, price: dish.price }
        })
        return kept.length !== list.length || next.some((x, i) => x !== kept[i]) ? next : list
      })
    })
    return () => {
      stop = true
    }
  }, [ready])

  useEffect(() => {
    if (!ready) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
    } catch {
      /* приватный режим — корзина живёт до закрытия вкладки */
    }
  }, [items, ready])

  useEffect(() => {
    lockScroll(isOpen)
    if (!isOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      lockScroll(false)
    }
  }, [isOpen])

  const setQty = useCallback((id: number, qty: number) => {
    setItems((list) => (qty <= 0 ? list.filter((x) => x.id !== id) : list.map((x) => (x.id === id ? { ...x, qty: Math.min(MAX_QTY, qty) } : x))))
  }, [])

  /** «Повторить заказ»: блюда добавляются к тому, что уже лежит в корзине. */
  const addMany = useCallback((dishes: CartItem[]) => {
    dishes.forEach((x) => countNew(x.id))
    setItems((list) => {
      const next = [...list]
      for (const dish of dishes) {
        const i = next.findIndex((x) => x.id === dish.id)
        if (i < 0) next.push({ ...dish, qty: Math.min(MAX_QTY, dish.qty) })
        else next[i] = { ...next[i], qty: Math.min(MAX_QTY, next[i].qty + dish.qty) }
      }
      return next
    })
  }, [])

  /** Корзина могла пролежать неделю — подтягиваем свежие цены. */
  const setPrices = useCallback((priceOf: (id: number) => number | undefined) => {
    setItems((list) => {
      const next = list.map((x) => ({ ...x, price: num(priceOf(x.id), num(x.price)) }))
      return next.some((x, i) => x.price !== list[i].price) ? next : list
    })
  }, [])

  const add = useCallback((dish: AddInput, from?: Element | null) => {
    countNew(dish.id)
    setItems((list) => {
      if (list.some((x) => x.id === dish.id)) return list.map((x) => (x.id === dish.id ? { ...x, qty: Math.min(MAX_QTY, x.qty + 1) } : x))
      return [...list, { id: dish.id, name: dish.name, price: dish.price, src: dish.img?.src ?? null, qty: 1 }]
    })

    // Фото блюда улетает в кнопку корзины.
    const target = cartTarget()
    if (from && target) {
      const a = from.getBoundingClientRect()
      const b = target.getBoundingClientRect()
      setFlyers((f) => [
        ...f,
        { key: Date.now() + Math.random(), src: dish.img?.src ?? null, x0: a.left + a.width / 2, y0: a.top + a.height / 2, x1: b.left + b.width / 2, y1: b.top + b.height / 2 },
      ])
    } else {
      setBump((n) => n + 1)
    }

    clearTimeout(toastTimer.current)
    setToast({ key: Date.now(), name: dish.name })
    toastTimer.current = setTimeout(() => setToast(null), 2400)
  }, [])

  const value = useMemo<CartValue>(() => {
    const count = items.reduce((n, x) => n + x.qty, 0)
    const total = items.reduce((n, x) => n + num(x.qty) * num(x.price), 0)
    return {
      items,
      count,
      total,
      ready,
      bump,
      add,
      setQty,
      qty: (id) => items.find((x) => x.id === id)?.qty ?? 0,
      addMany,
      setPrices,
      clear: () => setItems([]),
      isOpen,
      open: () => {
        setToast(null)
        setOpen(true)
      },
      close: () => setOpen(false),
    }
  }, [items, ready, bump, add, setQty, addMany, setPrices, isOpen])

  return (
    <CartContext.Provider value={value}>
      {children}

      <div className="flyers" aria-hidden="true">
        {flyers.map((f) => (
          <motion.span
            key={f.key}
            className="flyer"
            style={{ backgroundImage: f.src ? `url("${f.src}")` : undefined }}
            initial={{ x: f.x0 - 30, y: f.y0 - 30, scale: 0.7, opacity: 0 }}
            animate={{
              x: [f.x0 - 30, (f.x0 + f.x1) / 2 - 30, f.x1 - 30],
              y: [f.y0 - 30, Math.min(f.y0, f.y1) - 130, f.y1 - 30],
              scale: [0.7, 1.15, 0.25],
              opacity: [0, 1, 0.85],
            }}
            transition={{ duration: 0.75, ease: [0.5, 0, 0.3, 1], times: [0, 0.45, 1] }}
            onAnimationComplete={() => {
              setFlyers((list) => list.filter((x) => x.key !== f.key))
              setBump((n) => n + 1)
            }}
          />
        ))}
      </div>

      <CartToast toast={isOpen ? null : toast} onOpen={value.open} />
      <CartDrawer cart={value} />
    </CartContext.Provider>
  )
}

export function useCart() {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart: нет провайдера')
  return ctx
}

function CartToast({ toast, onOpen }: { toast: Toast | null; onOpen: () => void }) {
  const { t } = useI18n()
  return (
    <AnimatePresence>
      {toast && (
        <motion.div
          key={toast.key}
          className="toast"
          role="status"
          initial={{ y: 30, opacity: 0, scale: 0.96 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 16, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 380, damping: 30 }}
        >
          <span className="toast__check" aria-hidden="true">
            <Icon name="check" size={14} />
          </span>
          <span className="toast__text">
            <small>{'gone' in toast ? t.cart.menuChanged : t.cart.toastAdded}</small>
            <b>{'gone' in toast ? t.cart.gone(toast.gone) : toast.name}</b>
          </span>
          <button type="button" className="toast__link" onClick={onOpen}>
            {t.cart.open}
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** Кнопки «− 2 +» для блюда в корзине и на карточке. */
export function Stepper({ value, onChange, small = false }: { value: number; onChange: (next: number) => void; small?: boolean }) {
  const { t } = useI18n()
  return (
    <div className={`stepper ${small ? 'stepper--small' : ''}`}>
      <button type="button" onClick={() => onChange(value - 1)} aria-label={t.cart.decrease}>
        <Icon name="minus" size={16} />
      </button>
      <span aria-live="polite">{value}</span>
      <button type="button" onClick={() => onChange(value + 1)} aria-label={t.cart.increase}>
        <Icon name="plus" size={16} />
      </button>
    </div>
  )
}

export function CartLines({ compact = false }: { compact?: boolean }) {
  const { items, setQty } = useCart()
  return (
    <ul className={`lines ${compact ? 'lines--compact' : ''}`}>
      <AnimatePresence initial={false}>
        {items.map((item) => (
          <motion.li
            key={item.id}
            className="line"
            layout
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.28 }}
          >
            <div className="line__inner">
              <span className="line__photo" style={{ backgroundImage: item.src ? `url("${item.src}")` : undefined }} />
              <div className="line__body">
                <b>{item.name}</b>
                <span>{formatPrice(item.price * item.qty)}</span>
              </div>
              <Stepper small value={item.qty} onChange={(qty) => setQty(item.id, qty)} />
            </div>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  )
}

/** Кнопка «Оформить». Живёт только в открытой корзине, поэтому о приёме заказов сайт спрашивает лишь тогда, когда это нужно. */
function Checkout({ onGo }: { onGo: () => void }) {
  const { t, lang } = useI18n()
  const ordering = useOrdering()
  // Доставка, самовывоз и зал остановлены разом — оформлять нечего. Бронь столов сюда не относится.
  if (!ordering.delivery.is_open && !ordering.pickup.is_open && !ordering.dine_in.is_open) {
    return (
      <div className="paused paused--all" role="status" data-paused="all">
        <b>{t.paused.all}</b>
        <p>{t.paused.allText}</p>
      </div>
    )
  }
  return (
    <Link href={`/${lang}/order`} className="btn btn--primary btn--wide" onClick={onGo}>
      {t.cart.checkout}
      <Icon name="arrow" size={18} />
    </Link>
  )
}

function CartDrawer({ cart }: { cart: CartValue }) {
  const { t, lang } = useI18n()
  const { items, count, total, isOpen, close, clear } = cart

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div className="drawer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
          <button type="button" className="drawer__backdrop" onClick={close} aria-label={t.cart.close} />
          <motion.aside
            className="drawer__panel"
            role="dialog"
            aria-modal="true"
            aria-label={t.cart.title}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 36 }}
          >
            <header className="drawer__head">
              <div>
                <h2>{t.cart.title}</h2>
                {count > 0 && (
                  <p>
                    {count} {plural(count, t.cart.items)}
                  </p>
                )}
              </div>
              <button type="button" className="icon-btn" onClick={close} aria-label={t.cart.close}>
                <Icon name="close" />
              </button>
            </header>

            {items.length === 0 ? (
              <div className="drawer__empty">
                <span className="drawer__plate" aria-hidden="true">
                  <Icon name="bag" size={30} />
                </span>
                <h3>{t.cart.empty}</h3>
                <p>{t.cart.emptyText}</p>
                <Link href={`/${lang}/menu`} className="btn btn--primary" onClick={close}>
                  {t.cart.toMenu}
                </Link>
                <Link href={`/${lang}/profile`} className="link-btn" onClick={close}>
                  {t.mine.title}
                </Link>
              </div>
            ) : (
              <>
                <div className="drawer__list">
                  <CartLines />
                  <button type="button" className="link-btn" onClick={clear}>
                    {t.cart.clear}
                  </button>
                </div>
                <footer className="drawer__foot">
                  <div className="drawer__total">
                    <span>
                      {t.cart.total}
                      <small>{t.cart.deliveryNote}</small>
                    </span>
                    <strong>
                      {formatPrice(total)} <small>{t.currency}</small>
                    </strong>
                  </div>
                  <Checkout onGo={close} />
                  <Link href={`/${lang}/menu`} className="btn btn--quiet btn--wide" onClick={close}>
                    {t.cart.more}
                  </Link>
                </footer>
              </>
            )}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
