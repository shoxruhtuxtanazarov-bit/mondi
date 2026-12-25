'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { AnimatePresence, motion } from 'motion/react'
import { formatPrice } from '@/lib/format'
import { locales, getDict } from '@/lib/i18n'
import { site } from '@/lib/site'
import { useI18n } from './app'
import { useCart } from './cart'
import { cafeNow } from './fields'
import { HeaderTrim } from './seasonDecor'
import { useSession } from './session'
import { Icon, type IconName } from './ui'

/** Открыто ли кафе прямо сейчас (по ташкентскому времени). До загрузки — null. */
export function useOpenNow() {
  const [open, setOpen] = useState<boolean | null>(null)
  useEffect(() => {
    const check = () => setOpen(cafeNow().minutes >= site.hours.open * 60)
    check()
    const timer = setInterval(check, 60_000)
    return () => clearInterval(timer)
  }, [])
  return open
}

export function Header() {
  const { t, lang } = useI18n()
  const pathname = usePathname()
  const cart = useCart()
  const me = useSession()
  const path = pathname.replace(/^\/(ru|uz)(?=\/|$)/, '')

  const onProfile = path.startsWith('/profile')
  const links = [
    { href: `/${lang}/menu`, label: t.nav.menu, active: path.startsWith('/menu') },
    { href: `/${lang}/booking`, label: t.nav.booking, active: path.startsWith('/booking') },
    { href: `/${lang}#contacts`, label: t.nav.contacts, active: false },
  ]

  return (
    <header className="header">
      <div className="header__bar">
        <HeaderTrim />
        <Link href={`/${lang}`} className="logo" aria-label={`${site.fullName} — ${t.nav.home}`}>
          <span className="logo__mark" />
        </Link>

        <nav className="header__nav" aria-label={t.footer.sections}>
          {links.map((l) => (
            <Link key={l.href} href={l.href} className={l.active ? 'is-active' : ''} aria-current={l.active ? 'page' : undefined}>
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="header__side">
          <div className="langs" role="group" aria-label="Til / Язык">
            {locales.map((code) => (
              <Link key={code} href={`/${code}${path}`} hrefLang={code} scroll={false} className={code === lang ? 'is-active' : ''} aria-current={code === lang ? 'true' : undefined}>
                {getDict(code).langName}
              </Link>
            ))}
          </div>
          <a href={site.phoneHref} className="header__phone" aria-label={`${t.nav.call}: ${site.phone}`}>
            <Icon name="phone" size={18} />
            <span>{site.phone}</span>
          </a>
          <button type="button" className="header__cart" onClick={cart.open} data-cart-target aria-label={t.nav.cart}>
            <motion.span key={cart.bump} animate={cart.bump ? { scale: [1, 1.3, 1] } : undefined} transition={{ duration: 0.35 }}>
              <Icon name="bag" size={20} />
            </motion.span>
            {cart.count > 0 ? (
              <span>
                {formatPrice(cart.total)} {t.currency}
              </span>
            ) : (
              <span>{t.nav.cart}</span>
            )}
          </button>
          <Link href={`/${lang}/profile`} className={`header__me ${onProfile ? 'is-active' : ''}`} aria-label={me ? `${t.mine.title}: ${me.name}` : t.verify.enter} title={me ? me.name : t.verify.enter} aria-current={onProfile ? 'page' : undefined}>
            {me?.name ? <b aria-hidden="true">{me.name.trim()[0].toUpperCase()}</b> : <Icon name="user" size={24} />}
          </Link>
        </div>
      </div>
    </header>
  )
}

/** Нижняя панель на телефоне: всё главное под большим пальцем. */
export function Dock() {
  const { t, lang } = useI18n()
  const pathname = usePathname()
  const cart = useCart()
  const path = pathname.replace(/^\/(ru|uz)(?=\/|$)/, '')
  // На оформлении заказа своя большая кнопка — панель не должна её загораживать.
  if (path === '/order') return null

  const items: Array<{ href: string; label: string; icon: IconName; active: boolean }> = [
    { href: `/${lang}`, label: t.nav.home, icon: 'home', active: path === '' },
    { href: `/${lang}/menu`, label: t.nav.menu, icon: 'book', active: path.startsWith('/menu') },
    { href: `/${lang}/booking`, label: t.nav.booking, icon: 'calendar', active: path.startsWith('/booking') },
  ]

  return (
    <nav className="dock" aria-label={t.nav.menu}>
      {items.map((item) => (
        <Link key={item.href} href={item.href} className={item.active ? 'is-active' : ''} aria-current={item.active ? 'page' : undefined}>
          <Icon name={item.icon} size={22} />
          <span>{item.label}</span>
        </Link>
      ))}
      <button type="button" onClick={cart.open} data-cart-target className={cart.count ? 'has-items' : ''}>
        <motion.span className="dock__bag" key={cart.bump} animate={cart.bump ? { scale: [1, 1.3, 1] } : undefined} transition={{ duration: 0.35 }}>
          <Icon name="bag" size={22} />
          <AnimatePresence>
            {cart.count > 0 && (
              <motion.b initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}>
                {cart.count}
              </motion.b>
            )}
          </AnimatePresence>
        </motion.span>
        <span>{cart.count > 0 ? formatPrice(cart.total) : t.nav.cart}</span>
      </button>
      <Link href={`/${lang}/profile`} className={path.startsWith('/profile') ? 'is-active' : ''} aria-current={path.startsWith('/profile') ? 'page' : undefined}>
        <Icon name="user" size={22} />
        <span>{t.nav.profile}</span>
      </Link>
    </nav>
  )
}
