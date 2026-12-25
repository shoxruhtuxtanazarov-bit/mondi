'use client'

import { useRef } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { formatPrice } from '@/lib/format'
import type { Dish } from '@/lib/menu'
import { useI18n } from './app'
import { Stepper, useCart } from './cart'
import { useAvailable } from './live'
import { Photo } from './Photo'
import { Icon } from './ui'

/** Кнопка «+», которая после первого нажатия превращается в «− 1 +». */
export function AddButton({ dish, from, label = false }: { dish: Dish; from: React.RefObject<Element | null>; label?: boolean }) {
  const { t } = useI18n()
  const { qty, add, setQty } = useCart()
  const count = qty(dish.id)
  const available = useAvailable(dish)
  if (dish.price <= 0) return null
  if (!available) return <span className="soldout">{t.menu.soldOut}</span>
  return (
    <div className="add">
      <AnimatePresence mode="popLayout" initial={false}>
        {count > 0 ? (
          <motion.div key="stepper" initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.85 }} transition={{ duration: 0.18 }}>
            <Stepper small value={count} onChange={(next) => (next > count ? add(dish) : setQty(dish.id, next))} />
          </motion.div>
        ) : (
          <motion.button
            key="add"
            type="button"
            className={`add__btn ${label ? 'add__btn--label' : ''}`}
            onClick={() => add(dish, from.current)}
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
  if (!dish.isNew && !dish.discount) return null
  return (
    <span className="badges">
      {dish.discount > 0 && (
        <span className="badge badge--warm">
          {t.menu.discount} {dish.discount}%
        </span>
      )}
      {dish.isNew && <span className="badge">{t.menu.isNew}</span>}
    </span>
  )
}

export function DishCard({ dish, eager = false }: { dish: Dish; eager?: boolean }) {
  const { t } = useI18n()
  const photo = useRef<HTMLDivElement>(null)
  return (
    <li className="dish">
      <div className="dish__photo" ref={photo}>
        <Photo img={dish.img} alt={dish.name} eager={eager} sizes="(max-width: 860px) 173px, 280px" />
        <Badges dish={dish} />
      </div>
      <div className="dish__body">
        <h3>{dish.name}</h3>
        {dish.description && <p>{dish.description}</p>}
        <div className="dish__foot">
          <span className="price">
            {formatPrice(dish.price)} <small>{t.currency}</small>
          </span>
          <AddButton dish={dish} from={photo} label />
        </div>
      </div>
    </li>
  )
}
