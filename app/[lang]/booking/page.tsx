import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { BookingForm } from '@/components/BookingForm'
import { Photo } from '@/components/Photo'
import { Icon } from '@/components/ui'
import { PERK_ICONS } from '@/lib/icons'
import { getDict, isLocale } from '@/lib/i18n'
import { firstDish, getMenu } from '@/lib/menu'
import { pageMeta } from '@/lib/seo'
import { site } from '@/lib/site'

export async function generateMetadata({ params }: PageProps<'/[lang]/booking'>): Promise<Metadata> {
  const { lang } = await params
  if (!isLocale(lang)) return {}
  const { seo } = getDict(lang)
  return pageMeta({ lang, path: '/booking', title: seo.bookingTitle, description: seo.bookingDescription })
}

export default async function BookingPage({ params }: PageProps<'/[lang]/booking'>) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()
  const t = getDict(lang)
  const cover = firstDish(await getMenu(), 'fondyu')
  return (
    <div className="container page-body booking-page">
      <div className="booking-page__text">
        <h1>{t.booking.title}</h1>
        <p>{t.booking.lead}</p>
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
        <span className="plate booking-page__plate">
          <Photo img={cover?.img ?? null} alt="" eager sizes="340px" />
        </span>
      </div>
      <div className="booking__card">
        <BookingForm />
      </div>
    </div>
  )
}
