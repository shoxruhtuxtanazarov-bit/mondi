import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ReviewPage } from '@/components/Review'
import { getDict, isLocale } from '@/lib/i18n'
import { pageMeta } from '@/lib/seo'

// Сюда ведёт QR-код со стола: гость оценивает кафе или официанта. В поиске странице делать нечего.
export async function generateMetadata({ params }: PageProps<'/[lang]/review'>): Promise<Metadata> {
  const { lang } = await params
  if (!isLocale(lang)) return {}
  const { review } = getDict(lang)
  return pageMeta({ lang, path: '/review', title: review.seoTitle, description: review.textSite, index: false })
}

export default async function Review({ params }: PageProps<'/[lang]/review'>) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()
  return (
    <div className="container page-body review-wrap">
      <ReviewPage />
    </div>
  )
}
