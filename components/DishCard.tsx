'use client'

import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { formatPrice } from '@/lib/format'
import type { Dish } from '@/lib/menu'
import { track } from '@/lib/track'
import { useI18n } from './app'
import { Stepper, useCart } from './cart'
import { useAvailable, useLivePrice } from './live'
import { Modal } from './Modal'
import { Photo } from './Photo'
import { Icon } from './ui'

/** Кнопка «+», которая после первого нажатия превращается в «− 1 +». */
export function AddButton({ dish, from, label = false }: { dish: Dish; from: React.RefObject<Element | null>; label?: boolean }) {
  const { t } = useI18n()
  const { qty, add, setQty } = useCart()
  const count = qty(dish.id)
  const available = useAvailable(dish)
  const { price } = useLivePrice(dish)
  if (price <= 0) return null
  if (!available) return <span className="soldout">{t.menu.soldOut}</span>
  return (
    <div className="add">
      <AnimatePresence mode="popLayout" initial={false}>
        {count > 0 ? (
          <motion.div key="stepper" initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.85 }} transition={{ duration: 0.18 }}>
            <Stepper small value={count} onChange={(next) => (next > count ? add({ ...dish, price }) : setQty(dish.id, next))} />
          </motion.div>
        ) : (
          <motion.button
            key="add"
            type="button"
            className={`add__btn ${label ? 'add__btn--label' : ''}`}
            onClick={() => add({ ...dish, price }, from.current)}
            aria-label={`${t.menu.add}: ${dish.name}`}
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.85 }}
            whileTap={{ scale: 0.9 }}
            transition={{ duration: 0.18 }}
          >
            <Icon name="plus" size={18} />
            {label && <span>{t.menu.add}</span>}
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  )
}

export function Badges({ dish }: { dish: Dish }) {
  const { t } = useI18n()
  const { discount } = useLivePrice(dish)
  if (!dish.isNew && !discount) return null
  return (
    <span className="badges">
      {discount > 0 && (
        <span className="badge badge--warm">
          {t.menu.discount} {discount}%
        </span>
      )}
      {dish.isNew && <span className="badge">{t.menu.isNew}</span>}
    </span>
  )
}

/** Цена блюда. Со скидкой — новая цена, а над ней зачёркнутая прежняя. */
export function Price({ dish }: { dish: Dish }) {
  const { t } = useI18n()
  const { price, oldPrice } = useLivePrice(dish)
  return (
    <span className="price">
      {oldPrice > price && (
        <del>
          <span className="visually-hidden">{t.menu.oldPrice} </span>
          {formatPrice(oldPrice)}
        </del>
      )}
      <span>
        {formatPrice(price)} <small>{t.currency}</small>
      </span>
    </span>
  )
}

/** Окно блюда: крупное фото и полное описание. Открытие считается в отчёте посещений. */
export function useDishView(dish: Dish) {
  const [open, setOpen] = useState(false)
  const show = () => {
    setOpen(true)
    track({ type: 'dish', menu_id: dish.id })
  }
  // Окно живёт в body: стили карточки на него не действуют.
  const view = open ? createPortal(<DishView dish={dish} onClose={() => setOpen(false)} />, document.body) : null
  return { show, view }
}

function DishView({ dish, onClose }: { dish: Dish; onClose: () => void }) {
  const { t } = useI18n()
  const photo = useRef<HTMLDivElement>(null)
  return (
    <Modal title={dish.name} closeLabel={t.cart.close} onClose={onClose} wide>
      <div className="dish-view" data-dish-view={dish.id}>
        <div className="dish-view__photo" ref={photo}>
          <Photo img={dish.img} alt={dish.name} eager sizes="(max-width: 860px) 92vw, 360px" />
          <Badges dish={dish} />
        </div>
        <div className="dish-view__body">
          {dish.description && <p>{dish.description}</p>}
          <div className="dish-view__foot">
            <Price dish={dish} />
            <AddButton dish={dish} from={photo} label />
          </div>
        </div>
      </div>
    </Modal>
  )
}

export function DishCard({ dish, eager = false }: { dish: Dish; eager?: boolean }) {
  const photo = useRef<HTMLDivElement>(null)
  const { show, view } = useDishView(dish)
  return (
    <li className="dish">
      <div className="dish__photo" ref={photo} onClick={show}>
        <Photo img={dish.img} alt={dish.name} eager={eager} sizes="(max-width: 860px) 173px, 280px" />
        <Badges dish={dish} />
      </div>
      <div className="dish__body">
        <h3>
          <button type="button" className="dish__open" onClick={show}>
            {dish.name}
          </button>
        </h3>
        {dish.description && <p>{dish.description}</p>}
        <div className="dish__foot">
          <Price dish={dish} />
          <AddButton dish={dish} from={photo} label />
        </div>
      </div>
      {view}
    </li>
  )
}
