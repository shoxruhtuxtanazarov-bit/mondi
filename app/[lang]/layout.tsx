import type { Metadata, Viewport } from 'next'
import { notFound } from 'next/navigation'
import { Providers } from '@/components/app'
import { Footer } from '@/components/Footer'
import { Dock, Header } from '@/components/Header'
import { JsonLd } from '@/components/JsonLd'
import { fontClass } from '@/lib/fonts'
import { getDict, isLocale, locales } from '@/lib/i18n'
import { getMenu } from '@/lib/menu'
import { backdropColors, backdropVars, getSeason, THEMES } from '@/lib/season'
import { restaurantLd } from '@/lib/seo'
import { site } from '@/lib/site'
import '../globals.css'

export const revalidate = 300
export const generateStaticParams = () => locales.map((lang) => ({ lang }))

/**
 * Цвет строки браузера на телефоне идёт за темой: зимой синий, на Навруз зелёный.
 * colorScheme: сайт всегда светлый. Без этого браузер при тёмной теме телефона сам перекрашивает страницу в серую.
 */
export async function generateViewport(): Promise<Viewport> {
  const { theme, background } = await getSeason()
  return { themeColor: background ? backdropColors(background).bar : THEMES[theme].bar, width: 'device-width', initialScale: 1, viewportFit: 'cover', colorScheme: 'only light' }
}

export async function generateMetadata({ params }: LayoutProps<'/[lang]'>): Promise<Metadata> {
  const { lang } = await params
  if (!isLocale(lang)) return {}
  return {
    metadataBase: new URL(site.url),
    applicationName: site.fullName,
    keywords: [...getDict(lang).seo.keywords],
    formatDetection: { telephone: false },
    // Расширение Dark Reader тоже не должно перекрашивать сайт.
    other: { 'darkreader-lock': 'true' },
    robots: { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large' } },
  }
}

export default async function RootLayout({ children, params }: LayoutProps<'/[lang]'>) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()
  const [menu, { theme, effect, greeting, why, background, toys }] = await Promise.all([getMenu(), getSeason()])
  return (
    // Тему и свой фон браузер перечитывает сам после открытия (SeasonProvider), поэтому атрибуты могут разойтись с собранной страницей.
    <html lang={lang} className={fontClass} data-theme={theme} style={backdropVars(background)} suppressHydrationWarning>
      <body>
        <Providers lang={lang} season={{ theme, effect, greeting, why, background, toys }}>
          <Header />
          <main>{children}</main>
          <Footer lang={lang} menu={menu} />
          <Dock />
        </Providers>
        <JsonLd data={restaurantLd(lang)} />
      </body>
    </html>
  )
}
