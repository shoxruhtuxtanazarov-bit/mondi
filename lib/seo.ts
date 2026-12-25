import type { Metadata } from 'next'
import { getDict, locales, type Locale } from './i18n'
import type { Category } from './menu'
import { site } from './site'

const OG_LOCALE: Record<Locale, string> = { ru: 'ru_RU', uz: 'uz_UZ' }

/** Общие метаданные страницы: заголовок, описание, canonical, языковые версии, превью ссылки. */
export function pageMeta({ lang, path, title, description, image, index = true }: { lang: Locale; path: string; title: string; description: string; image?: string; index?: boolean }): Metadata {
  const url = `/${lang}${path}`
  const images = [image ? { url: image } : { url: '/og.jpg', width: 1200, height: 630, alt: site.fullName }]
  return {
    title,
    description,
    alternates: {
      canonical: url,
      languages: { ...Object.fromEntries(locales.map((l) => [l, `/${l}${path}`])), 'x-default': `/ru${path}` },
    },
    openGraph: { type: 'website', siteName: site.fullName, title, description, url, locale: OG_LOCALE[lang], alternateLocale: locales.filter((l) => l !== lang).map((l) => OG_LOCALE[l]), images },
    twitter: { card: 'summary_large_image', title, description, images },
    ...(index ? {} : { robots: { index: false, follow: true } }),
  }
}

const abs = (path: string) => (path.startsWith('http') ? path : site.url + path)

/** Карточка кафе для Google и Яндекса: адрес, часы, телефон, бронь, доставка. */
export function restaurantLd(lang: Locale) {
  const t = getDict(lang)
  return {
    '@context': 'https://schema.org',
    '@type': 'CafeOrCoffeeShop',
    '@id': `${site.url}/#cafe`,
    name: site.fullName,
    alternateName: ['Mondi', 'Монди', 'Кафе Монди'],
    description: t.seo.homeDescription,
    url: `${site.url}/${lang}`,
    logo: abs('/icon-512.png'),
    image: [abs('/og.jpg')],
    telephone: site.phoneHref.replace('tel:', ''),
    currenciesAccepted: 'UZS',
    paymentAccepted: 'Cash, Card',
    servesCuisine: ['European', 'Japanese', 'Sushi', 'Pizza', 'Desserts', 'Coffee'],
    hasMenu: `${site.url}/${lang}/menu`,
    acceptsReservations: `${site.url}/${lang}/booking`,
    address: { '@type': 'PostalAddress', streetAddress: site.address[lang], addressLocality: site.city[lang], addressRegion: lang === 'ru' ? 'Сырдарьинская область' : 'Sirdaryo viloyati', addressCountry: 'UZ' },
    geo: { '@type': 'GeoCoordinates', latitude: site.geo.lat, longitude: site.geo.lng },
    areaServed: { '@type': 'City', name: site.city[lang] },
    openingHoursSpecification: [
      { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], opens: '07:00', closes: '00:00' },
    ],
    sameAs: [site.instagram],
    potentialAction: [
      { '@type': 'OrderAction', target: { '@type': 'EntryPoint', urlTemplate: `${site.url}/${lang}/menu`, inLanguage: lang } },
      { '@type': 'ReserveAction', target: { '@type': 'EntryPoint', urlTemplate: `${site.url}/${lang}/booking`, inLanguage: lang } },
    ],
  }
}

const sectionLd = (c: Category, lang: Locale) => ({
  '@type': 'MenuSection',
  name: c.name[lang],
  url: `${site.url}/${lang}/menu/${c.slug}`,
  hasMenuItem: c.dishes.map((d) => ({
    '@type': 'MenuItem',
    name: d.name,
    ...(d.description ? { description: d.description } : {}),
    ...(d.img ? { image: abs(d.img.src) } : {}),
    offers: { '@type': 'Offer', price: d.price, priceCurrency: 'UZS' },
  })),
})

export const menuLd = (menu: Category[], lang: Locale) => ({
  '@context': 'https://schema.org',
  '@type': 'Menu',
  name: getDict(lang).seo.menuTitle,
  url: `${site.url}/${lang}/menu`,
  inLanguage: lang,
  provider: { '@id': `${site.url}/#cafe` },
  hasMenuSection: menu.map((c) => sectionLd(c, lang)),
})

export const categoryLd = (c: Category, lang: Locale) => ({ '@context': 'https://schema.org', ...sectionLd(c, lang) })

export const breadcrumbsLd = (items: Array<{ name: string; path: string }>) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map((item, i) => ({ '@type': 'ListItem', position: i + 1, name: item.name, item: abs(item.path) })),
})
