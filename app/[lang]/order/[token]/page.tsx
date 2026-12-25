import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { OrderTrack } from '@/components/orders'
import { getDict, isLocale } from '@/lib/i18n'

// Адрес содержит личный ключ заказа: страницу не кешируем и не отдаём поисковикам.
export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: PageProps<'/[lang]/order/[token]'>): Promise<Metadata> {
  const { lang } = await params
  if (!isLocale(lang)) return {}
  return { title: `${getDict(lang).track.order} | Mondi Cafe`, robots: { index: false, follow: false }, referrer: 'no-referrer' }
}

export default async function TrackPage({ params }: PageProps<'/[lang]/order/[token]'>) {
  const { lang, token } = await params
  if (!isLocale(lang)) notFound()
  return (
    <div className="container page-body track-page">
      <OrderTrack token={token} />
    </div>
  )
}
