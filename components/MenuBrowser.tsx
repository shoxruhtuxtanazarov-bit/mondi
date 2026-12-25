'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { normalize } from '@/lib/format'
import { GROUP_ICONS } from '@/lib/icons'
import { plural } from '@/lib/i18n'
import type { Category, GroupKey } from '@/lib/menu'
import { scrollToId, useI18n } from './app'
import { DishCard } from './DishCard'
import { Icon } from './ui'

const GROUP_ORDER: GroupKey[] = ['kitchen', 'sushi', 'dessert', 'drinks']

/** Отступ при прокрутке к категории: шапка и липкая панель поиска. */
const offset = () => -((document.querySelector('.menu-bar') as HTMLElement | null)?.getBoundingClientRect().height ?? 120) - 92

/** Полное меню: поиск, четыре раздела и липкая лента категорий. */
export function MenuBrowser({ menu }: { menu: Category[] }) {
  const { t, lang } = useI18n()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(menu[0]?.slug ?? '')
  const chips = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const q = normalize(query)
  const group = menu.find((c) => c.slug === active)?.group ?? 'kitchen'

  // Какая категория сейчас под панелью — её и подсвечиваем.
  useEffect(() => {
    if (q) return
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (hit) setActive(hit.target.id)
      },
      // Чуть ниже точки, к которой прокручивает go(): иначе подсветится предыдущая категория.
      { rootMargin: `${Math.round(offset()) - 4}px 0px -50% 0px` },
    )
    menu.forEach((c) => {
      const el = document.getElementById(c.slug)
      if (el) io.observe(el)
    })
    return () => io.disconnect()
  }, [menu, q])

  useEffect(() => {
    const bar = chips.current
    const chip = bar?.querySelector<HTMLElement>(`[data-slug="${active}"]`)
    if (bar && chip) bar.scrollTo({ left: chip.offsetLeft - bar.clientWidth / 2 + chip.offsetWidth / 2, behavior: 'smooth' })
  }, [active])

  // Пришли с главной по ссылке /menu#set-rolly — докручиваем с учётом липкой панели.
  useEffect(() => {
    const slug = decodeURIComponent(window.location.hash.slice(1))
    if (!slug) return
    const timer = setTimeout(() => scrollToId(slug, offset()), 120)
    return () => clearTimeout(timer)
  }, [])

  // Начали искать из середины меню: список стал коротким, поэтому показываем его с начала, а не подвал.
  const searching = q !== ''
  useEffect(() => {
    if (searching && (list.current?.getBoundingClientRect().top ?? 0) < 0) scrollToId('menu-list', offset(), true)
  }, [searching])

  const go = (slug: string) => {
    setQuery('')
    requestAnimationFrame(() => requestAnimationFrame(() => scrollToId(slug, offset())))
  }

  const results = useMemo(() => {
    if (!q) return null
    const words = q.split(/\s+/)
    return menu.flatMap((c) => {
      // Ищем и по названию категории: «десерты» найдёт все десерты, «пицца» — все пиццы.
      const where = normalize(`${c.name.ru} ${c.name.uz}`)
      return c.dishes.filter((d) => {
        const text = `${normalize(d.name)} ${where}`
        return words.every((w) => text.includes(w))
      })
    })
  }, [q, menu])

  return (
    <div className="menu">
      <div className="menu-bar">
        <div className="container">
          <div className="menu-bar__top">
            <label className="search">
              <Icon name="search" size={20} />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.menu.search} aria-label={t.menu.search} enterKeyHint="search" />
              {query && (
                <button type="button" onClick={() => setQuery('')} aria-label={t.menu.clear}>
                  <Icon name="close" size={16} />
                </button>
              )}
            </label>
            <div className="tabs">
              {GROUP_ORDER.map((key) => {
                const first = menu.find((c) => c.group === key)
                if (!first) return null
                const on = !q && group === key
                return (
                  <button key={key} type="button" className={on ? 'is-active' : ''} aria-pressed={on} onClick={() => go(first.slug)}>
                    {on && <motion.span layoutId="menu-tab" className="tabs__pill" transition={{ type: 'spring', stiffness: 380, damping: 34 }} />}
                    <span>
                      <Icon name={GROUP_ICONS[key]} size={18} />
                      {t.groups.names[key]}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
          <div className="menu-bar__chips" ref={chips}>
            {menu
              .filter((c) => c.group === group)
              .map((c) => (
                <button key={c.id} type="button" data-slug={c.slug} className={`chip ${!q && active === c.slug ? 'is-active' : ''}`} onClick={() => go(c.slug)}>
                  {c.name[lang]}
                </button>
              ))}
          </div>
        </div>
      </div>

      <div className="container menu__list" id="menu-list" ref={list}>
        {results ? (
          <section className="menu-cat" aria-live="polite">
            <h2>
              {t.menu.results} <small>{results.length}</small>
            </h2>
            {results.length ? (
              <ul className="dishes">
                {results.map((d) => (
                  <DishCard key={d.id} dish={d} />
                ))}
              </ul>
            ) : (
              <p className="menu__nothing">{t.menu.nothing}</p>
            )}
          </section>
        ) : (
          menu.map((c, ci) => (
            <section className="menu-cat" id={c.slug} key={c.id}>
              <h2>
                {c.name[lang]}{' '}
                <small>
                  {c.dishes.length} {plural(c.dishes.length, t.groups.dishes)}
                </small>
              </h2>
              <ul className="dishes">
                {c.dishes.map((d, i) => (
                  <DishCard key={d.id} dish={d} eager={ci === 0 && i < 4} />
                ))}
              </ul>
            </section>
          ))
        )}
        <p className="menu__note">{t.menu.note}</p>
      </div>
    </div>
  )
}
