import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Profile } from '@/components/Profile'
import { getDict, isLocale } from '@/lib/i18n'
import { pageMeta } from '@/lib/seo'

export async function generateMetadata({ params }: PageProps<'/[lang]/profile'>): Promise<Metadata> {
  const { lang } = await params
  if (!isLocale(lang)) return {}
  const { mine } = getDict(lang)
  return pageMeta({ lang, path: '/profile', title: `${mine.title} | Mondi Cafe`, description: mine.lead, index: false })
}

export default async function ProfilePage({ params }: PageProps<'/[lang]/profile'>) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()
  return (
    <div className="container page-body profile-page">
      <Profile />
    </div>
  )
}
