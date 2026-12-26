'use client'

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { plural } from '@/lib/i18n'
import { GROUP_ICONS, PERK_ICONS } from '@/lib/icons'
import type { Dish, GroupKey, Img } from '@/lib/menu'
import { mapLinks, site } from '@/lib/site'
import { useI18n } from '../app'
import { BookingForm } from '../BookingForm'
import { AddButton, Badges, Price, useDishView } from '../DishCard'
import { Photo } from '../Photo'
import { Icon, Parallax, ramp, Reveal, RevealTitle, Tilt, useRest, useScrub, type IconName } from '../ui'

/* ---------- бегущая строка ---------- */

export function Marquee() {
  const { t } = useI18n()
  const row = (hidden: boolean) => (
    <ul aria-hidden={hidden || undefined}>
      {t.marquee.map((word) => (
        <li key={word}>{word}</li>
      ))}
    </ul>
  )
  const box = useRef<HTMLDivElement>(null)
  useRest(box)
  return (
    <div className="marquee" ref={box}>
      <div className="marquee__track">
        {row(false)}
        {row(true)}
      </div>
    </div>
  )
}

/* ---------- четыре раздела меню ---------- */

export type GroupCard = { key: GroupKey; slug: string; count: number; img: Img | null }

export function Groups({ groups }: { groups: GroupCard[] }) {
  const { t, lang } = useI18n()
  return (
    <section className="section groups">
      <div className="container">
        <div className="section__head">
          <RevealTitle lines={[t.groups.title]} className="title" />
          <Reveal delay={0.1} className="section__lead">
            <p>{t.groups.lead}</p>
            <Link href={`/${lang}/menu`} className="text-link">
              {t.groups.all} <Icon name="arrow" size={16} />
            </Link>
          </Reveal>
        </div>
        <div className="groups__grid">
          {groups.map((g, i) => (
            <Reveal key={g.key} delay={i * 0.07} y={50} className={`groups__cell groups__cell--${g.key}`}>
              <Tilt max={7}>
                <Link href={`/${lang}/menu#${g.slug}`} className="group">
                  <Parallax amount={36} className="group__photo">
                    <Photo img={g.img} alt="" sizes="(max-width: 860px) 240px, 50vw" />
                  </Parallax>
                  <span className="group__text">
                    <h3>
                      <Icon name={GROUP_ICONS[g.key]} size={26} />
                      {t.groups.names[g.key]}
                    </h3>
                    <span>{t.groups.notes[g.key]}</span>
                  </span>
                  <span className="group__count">
                    {g.count} {plural(g.count, t.groups.dishes)}
                  </span>
                </Link>
              </Tilt>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ---------- карусель с объёмом ---------- */

function PickCard({ dish }: { dish: Dish }) {
  const photo = useRef<HTMLDivElement>(null)
  const { show, view } = useDishView(dish)
  return (
    <div className="pick">
      <div className="pick__photo" ref={photo}>
        <Photo img={dish.img} alt={dish.name} sizes="(max-width: 860px) 170px, 320px" />
        <Badges dish={dish} />
      </div>
      <h3>
        <button type="button" className="dish__open" onClick={show}>
          {dish.name}
        </button>
      </h3>
      <div className="pick__foot">
        <Price dish={dish} />
        <AddButton dish={dish} from={photo} label />
      </div>
      {view}
    </div>
  )
}

/** Карточки стоят дугой: чем дальше от центра, тем сильнее повёрнуты и утоплены вглубь. */
export function Picks({ dishes }: { dishes: Dish[] }) {
  const { t } = useI18n()
  const track = useRef<HTMLUListElement>(null)

  useEffect(() => {
    const el = track.current
    if (!el) return
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    const draw = () => {
      frame = 0
      // Положение карточек берём из вёрстки один раз на кадр, без замеров вперемешку с записью.
      const width = el.clientWidth
      const middle = el.scrollLeft + width / 2
      const places = [...el.children].map((li) => (li as HTMLElement).offsetLeft + (li as HTMLElement).offsetWidth / 2)
      places.forEach((x, i) => {
        const d = Math.max(-1.6, Math.min(1.6, (x - middle) / Math.max(420, width * 0.42)))
        ;(el.children[i].firstElementChild as HTMLElement).style.transform = `rotateY(${(-d * 24).toFixed(2)}deg) translateZ(${(-Math.abs(d) * 110).toFixed(1)}px)`
      })
    }
    const request = () => {
      if (!frame) frame = requestAnimationFrame(draw)
    }
    // Начинаем с середины, чтобы дуга была видна сразу.
    const middleCard = el.children[Math.floor((el.children.length - 1) / 2)] as HTMLElement | undefined
    if (middleCard) el.scrollLeft = middleCard.offsetLeft + middleCard.offsetWidth / 2 - el.clientWidth / 2
    if (!calm) {
      draw()
      el.addEventListener('scroll', request, { passive: true })
      window.addEventListener('resize', request)
    }
    return () => {
      cancelAnimationFrame(frame)
      el.removeEventListener('scroll', request)
      window.removeEventListener('resize', request)
    }
  }, [])

  const shift = (dir: 1 | -1) => {
    const el = track.current
    const first = el?.firstElementChild as HTMLElement | null
    if (el && first) el.scrollBy({ left: dir * (first.offsetWidth + 20), behavior: 'smooth' })
  }

  return (
    <section className="section picks">
      <div className="container section__head">
        <RevealTitle lines={[t.picks.title]} className="title" />
        <Reveal delay={0.1} className="section__lead">
          <p>{t.picks.lead}</p>
          <div className="picks__arrows">
            <button type="button" className="icon-btn icon-btn--line" onClick={() => shift(-1)} aria-label="←">
              <Icon name="arrow" className="flip" />
            </button>
            <button type="button" className="icon-btn icon-btn--line" onClick={() => shift(1)} aria-label="→">
              <Icon name="arrow" />
            </button>
          </div>
        </Reveal>
      </div>
      <ul className="picks__track" ref={track}>
        {dishes.map((dish) => (
          <li key={dish.id}>
            <PickCard dish={dish} />
          </li>
        ))}
      </ul>
    </section>
  )
}

/* ---------- один день в Mondi ---------- */

// Когда на экран ложится следующий слой неба (и цвет солнца): утро → день → закат → ночь.
// Слои готовы заранее, меняется только их прозрачность — экран не перекрашивается каждый кадр.
const SKY: Array<[number, number]> = [[0.12, 0.28], [0.45, 0.55], [0.7, 0.8]]
const SUN: Array<[number, number]> = [[0.1, 0.4], [0.42, 0.62], [0.64, 0.8]]

// Тарелки катятся по дуге, каждая со своей скоростью: [поворот, сдвиг].
const ROLL = [[26, 50], [-38, 170], [48, 280]]

export function Day({ slots }: { slots: Dish[][] }) {
  const { t, lang } = useI18n()
  const ref = useRef<HTMLElement>(null)
  const sticky = useRef<HTMLDivElement>(null)
  const total = t.day.slots.length

  useScrub(ref, (p) => {
    const box = sticky.current
    if (!box) return
    const w = box.clientWidth
    const h = box.clientHeight
    box.classList.toggle('is-dark', p > 0.75)
    const fade = (selector: string, ranges: Array<[number, number]>) =>
      box.querySelectorAll<HTMLElement>(selector).forEach((el, i) => {
        el.style.opacity = ramp(p, ...ranges[i]).toFixed(3)
      })
    fade('.day__sky i', SKY)
    fade('.day__sun i + i', SUN)
    // Солнце идёт по дуге слева направо и к ночи становится луной.
    const sun = box.querySelector<HTMLElement>('.day__sun')!
    sun.style.transform = `translate3d(${(w * (0.34 + 0.54 * p)).toFixed(1)}px, ${(h * (0.74 - Math.sin(Math.min(1, p * 1.02) * Math.PI) * 0.62)).toFixed(1)}px, 0)`
    box.querySelector<HTMLElement>('.day__line i')!.style.transform = `scaleX(${p.toFixed(4)})`

    const step = 1 / total
    // На телефоне под тарелками сразу стоит время — сдвигаем их меньше, чтобы не закрыть его.
    const travel = w < 860 ? 0.22 : 1
    box.querySelectorAll<HTMLElement>('.day__slot').forEach((slot, i) => {
      const last = i === total - 1
      const start = i * step
      const enter = i === 0 ? 1 : ramp(p, start - step * 0.18, start + step * 0.18)
      const leave = last ? 0 : ramp(p, start + step * 0.82, start + step * 1.18)
      const opacity = Math.min(enter, 1 - leave)
      slot.style.visibility = opacity < 0.01 ? 'hidden' : 'visible'
      if (opacity < 0.01) return
      slot.style.opacity = opacity.toFixed(3)
      ;(slot.firstElementChild as HTMLElement).style.transform = `translate3d(0, ${((1 - enter) * 60 - leave * 60).toFixed(1)}px, 0)`
      const roll = 1 - (2 * (p - start + step * 0.3)) / (step * 1.6)
      slot.querySelectorAll<HTMLElement>('.plate').forEach((plate, n) => {
        const [turn, shift] = ROLL[n]
        // Последний слайд остаётся на экране дольше всех — верхняя тарелка не должна уехать под шапку.
        const y = n === 2 ? Math.max(roll, last ? -0.1 : -1) : roll
        plate.style.transform = `translate3d(0, ${(y * shift * travel).toFixed(1)}px, 0) rotate(${(roll * turn).toFixed(2)}deg)`
      })
    })
  })

  return (
    <section className="day" ref={ref}>
      <div className="day__sticky" ref={sticky}>
        <div className="day__sky" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <span className="day__sun" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
        <div className="container day__inner">
          <h2 className="day__title">{t.day.title}</h2>
          {t.day.slots.map((slot, i) => (
            <article key={slot.time} className={`day__slot ${i === total - 1 ? 'is-dark' : ''}`} style={i ? { visibility: 'hidden' } : undefined}>
              <div className="day__text">
                <time>{slot.time}</time>
                <h3>{slot.name}</h3>
                <p>{slot.text}</p>
              </div>
              <div className="day__plates" aria-hidden="true">
                {(slots[i] ?? []).map((dish, n) => (
                  <span key={dish.id} className={`plate plate--${n + 1}`}>
                    <Photo img={dish.img} alt="" sizes="(max-width: 860px) 170px, 420px" />
                  </span>
                ))}
              </div>
            </article>
          ))}
          <Link href={`/${lang}/menu`} className="btn btn--ink day__cta">
            {t.day.cta}
            <Icon name="arrow" size={18} />
          </Link>
          <span className="day__line" aria-hidden="true">
            <i />
          </span>
        </div>
      </div>
    </section>
  )
}

/* ---------- как заказать ---------- */

const HOW_ICONS: Record<string, IconName> = { delivery: 'scooter', pickup: 'bag', table: 'table' }

export function How() {
  const { t, lang } = useI18n()
  return (
    <section className="section how">
      <div className="container">
        <div className="section__head">
          <RevealTitle lines={[t.how.title]} className="title" />
          <Reveal delay={0.1} className="section__lead">
            <ol className="how__steps">
              {t.how.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </Reveal>
        </div>
        <div className="how__grid">
          {t.how.cards.map((card, i) => (
            <Reveal key={card.key} delay={i * 0.08} y={50}>
              <Tilt max={8}>
                <Link href={card.key === 'table' ? '#booking' : `/${lang}/menu`} className={`way way--${card.key}`}>
                  <span className="way__icon">
                    <Icon name={HOW_ICONS[card.key]} size={34} />
                  </span>
                  <h3>{card.title}</h3>
                  <p>{card.text}</p>
                  <span className="text-link">
                    {card.cta} <Icon name="arrow" size={16} />
                  </span>
                </Link>
              </Tilt>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ---------- бронь ---------- */

export function Booking({ photos }: { photos: Array<Img | null> }) {
  const { t } = useI18n()
  return (
    <section className="section booking" id="booking">
      {photos.map((img, i) => (
        <Parallax key={i} amount={90 + i * 70} rotate={14} className={`booking__plate booking__plate--${i + 1}`}>
          <span className="plate">
            <Photo img={img} alt="" sizes="(max-width: 860px) 170px, 360px" />
          </span>
        </Parallax>
      ))}
      <div className="container booking__grid">
        <div className="booking__text">
          <RevealTitle lines={[t.bookingSection.title]} className="title" />
          <Reveal delay={0.1}>
            <p>{t.bookingSection.lead}</p>
            <ul className="perks">
              {t.bookingSection.perks.map((perk, i) => (
                <li key={perk}>
                  <Icon name={PERK_ICONS[i] ?? 'check'} size={20} /> {perk}
                </li>
              ))}
            </ul>
            <a href={site.phoneHref} className="booking__phone">
              <Icon name="phone" size={20} /> {site.phone}
            </a>
          </Reveal>
        </div>
        <Reveal y={60} className="booking__card">
          <BookingForm />
        </Reveal>
      </div>
    </section>
  )
}

/* ---------- контакты ---------- */

export function Contacts() {
  const { t, lang } = useI18n()
  return (
    <section className="section contacts" id="contacts">
      <div className="container">
        <RevealTitle lines={[t.contacts.title]} className="title" />
        <div className="contacts__grid">
          <Reveal className="contacts__main">
            <address>{site.address[lang]}</address>
            <div className="contacts__maps">
              <a className="btn btn--primary" href={mapLinks.yandex} target="_blank" rel="noopener">
                <Icon name="map" size={18} /> {t.contacts.yandex}
              </a>
              <a className="btn btn--quiet" href={mapLinks.google} target="_blank" rel="noopener">
                <Icon name="pin" size={18} /> {t.contacts.google}
              </a>
              <a className="btn btn--quiet" href={site.telegramLocation} target="_blank" rel="noopener">
                <Icon name="telegram" size={18} /> {t.contacts.telegram}
              </a>
            </div>
          </Reveal>
          <Reveal delay={0.1}>
            <dl className="contacts__list">
              <div>
                <dt><Icon name="phone" size={18} /> {t.contacts.phone}</dt>
                <dd>
                  <a href={site.phoneHref}>{site.phone}</a>
                </dd>
              </div>
              <div>
                <dt><Icon name="clock" size={18} /> {t.contacts.hours}</dt>
                <dd>
                  {site.hours.label} <small>{t.contacts.daily.toLowerCase()}</small>
                </dd>
              </div>
              <div>
                <dt><Icon name="scooter" size={18} /> {t.contacts.delivery}</dt>
                <dd>{t.contacts.deliveryText}</dd>
              </div>
              <div>
                <dt><Icon name="instagram" size={18} /> {t.contacts.instagram}</dt>
                <dd>
                  <a href={site.instagram} target="_blank" rel="noopener">
                    @mondi.cafe
                  </a>
                </dd>
              </div>
            </dl>
          </Reveal>
        </div>
      </div>
    </section>
  )
}
