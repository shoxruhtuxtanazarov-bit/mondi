'use client'

import { useRef } from 'react'
import Link from 'next/link'
import { useI18n, scrollToId } from '../app'
import { useOpenNow } from '../Header'
import { Greeting } from '../season'
import { HeroDecor, HeroToys } from '../seasonDecor'
import { Icon, ramp, useRest, useScrub } from '../ui'
import { Cup, type CupHandle } from './Cup'

export function Hero() {
  const { t, lang } = useI18n()
  const ref = useRef<HTMLElement>(null)
  const cup = useRef<CupHandle>(null)
  const content = useRef<HTMLDivElement>(null)
  const open = useOpenNow()

  useRest(ref)
  useScrub(ref, (raw) => {
    // Следующий блок целиком закрыл первый экран — чашке, зёрнам и украшениям двигаться незачем.
    ref.current?.toggleAttribute('data-covered', raw >= 1)
    // Первые 110 из 210 экранных процентов — движение чашки, дальше на неё наезжает следующий блок.
    const p = Math.min(1, raw * (210 / 110))
    cup.current?.draw(p)
    const el = content.current
    if (!el) return
    const opacity = 1 - ramp(p, 0.08, 0.36)
    el.style.opacity = opacity.toFixed(3)
    el.style.visibility = opacity ? 'visible' : 'hidden'
    if (!opacity) return
    // Строки заголовка расходятся с разной скоростью, остальное уходит вверх.
    const go = Math.min(1, p / 0.5)
    const [line1, line2] = el.querySelectorAll<HTMLElement>('.hero__line')
    line1.style.transform = `translate3d(${(-16 * go).toFixed(2)}vw, 0, 0)`
    line2.style.transform = `translate3d(${(14 * go).toFixed(2)}vw, 0, 0)`
    el.querySelector<HTMLElement>('.hero__text')!.style.transform = `translate3d(0, ${(-120 * go).toFixed(1)}px, 0)`
  })

  return (
    <section className="hero" ref={ref}>
      <div className="hero__sticky">
        <div className="hero__bg" aria-hidden="true" />
        <HeroDecor />
        <Cup ref={cup} />
        <HeroToys />
        <div className="container hero__content" ref={content}>
          <Greeting />
          <h1>
            <span className="hero__eyebrow">{t.hero.eyebrow}</span>
            {t.hero.title.map((line) => (
              <span className="hero__line" key={line}>
                <span className="mask mask--intro">
                  <span>{line}</span>
                </span>
              </span>
            ))}
          </h1>
          <div className="hero__text">
            <p>{t.hero.lead}</p>
            <div className="hero__actions">
              <Link href={`/${lang}/menu`} className="btn btn--light btn--big">
                {t.hero.order}
                <Icon name="arrow" size={18} />
              </Link>
              <a
                href="#booking"
                className="btn btn--outline btn--big"
                onClick={(e) => {
                  e.preventDefault()
                  scrollToId('booking')
                }}
              >
                {t.hero.book}
              </a>
            </div>
            <p className="hero__status" data-open={open ?? undefined}>
              <i />
              {open === false ? t.status.closed : `${open === null ? t.contacts.daily : t.status.open}, ${open === null ? t.hero.facts[0][0] : t.status.until}`}
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
