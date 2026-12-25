import Link from 'next/link'
import { getDict, type Locale } from '@/lib/i18n'
import { GROUP_ICONS } from '@/lib/icons'
import { GROUPS, type Category } from '@/lib/menu'
import { site } from '@/lib/site'
import { ReviewLink } from './Review'
import { FxToggle } from './season'
import { Icon } from './ui'

/** Подвал со ссылками на все категории: удобно гостям и помогает поисковикам найти каждую страницу. */
export function Footer({ lang, menu }: { lang: Locale; menu: Category[] }) {
  const t = getDict(lang)
  return (
    <footer className="footer">
      <div className="container footer__grid">
        <div className="footer__about">
          <span className="logo__mark logo__mark--light" role="img" aria-label={site.fullName} />
          <p>{t.footer.about}</p>
          <a className="footer__phone" href={site.phoneHref}>
            <Icon name="phone" size={20} /> {site.phone}
          </a>
          <address>
            <Icon name="pin" size={18} /> {site.address[lang]}
          </address>
          <Link className="footer__orders" href={`/${lang}/profile`}>
            <Icon name="user" size={18} /> {t.mine.title}
          </Link>
          <ReviewLink />
          <div className="footer__social">
            <a href={site.instagram} target="_blank" rel="noopener" aria-label="Instagram">
              <Icon name="instagram" />
            </a>
            <a href={site.telegramLocation} target="_blank" rel="noopener" aria-label={t.contacts.telegram}>
              <Icon name="telegram" />
            </a>
          </div>
        </div>

        <nav className="footer__menu" aria-label={t.footer.categories}>
          {GROUPS.map((group) => (
            <div key={group}>
              <h2>
                <Icon name={GROUP_ICONS[group]} size={18} /> {t.groups.names[group]}
              </h2>
              <ul>
                {menu
                  .filter((c) => c.group === group)
                  .map((c) => (
                    <li key={c.id}>
                      <Link href={`/${lang}/menu/${c.slug}`}>{c.name[lang]}</Link>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
      <div className="container footer__bottom">
        <span>
          © {site.fullName}. {t.footer.rights}
        </span>
        <FxToggle />
        <span>{t.footer.tagline}</span>
      </div>
    </footer>
  )
}
