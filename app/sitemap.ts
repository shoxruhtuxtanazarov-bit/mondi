import type { MetadataRoute } from 'next'
import { locales } from '@/lib/i18n'
import { getMenu } from '@/lib/menu'
import { site } from '@/lib/site'

export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const menu = await getMenu()
  const pages: Array<[path: string, priority: number]> = [['', 1], ['/menu', 0.9], ['/booking', 0.8], ...menu.map((c) => [`/menu/${c.slug}`, 0.7] as [string, number])]
  return pages.flatMap(([path, priority]) =>
    locales.map((lang) => ({
      url: `${site.url}/${lang}${path}`,
      changeFrequency: 'weekly' as const,
      priority,
      alternates: { languages: Object.fromEntries(locales.map((l) => [l, `${site.url}/${l}${path}`])) },
    })),
  )
}
