import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Hero } from '@/components/home/Hero'
import { Booking, Contacts, Day, Groups, How, Marquee, Picks } from '@/components/home/Sections'
import { getDict, isLocale } from '@/lib/i18n'
import { DAY_CATEGORIES, firstDish, getMenu, GROUP_COVERS, GROUPS, PICK_CATEGORIES } from '@/lib/menu'
import { pageMeta } from '@/lib/seo'

export async function generateMetadata({ params }: PageProps<'/[lang]'>): Promise<Metadata> {
  const { lang } = await params
  if (!isLocale(lang)) return {}
  const { seo } = getDict(lang)
  return pageMeta({ lang, path: '', title: seo.homeTitle, description: seo.homeDescription })
}

export default async function Home({ params }: PageProps<'/[lang]'>) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()
  const menu = await getMenu()

  const groups = GROUPS.map((key) => {
    const list = menu.filter((c) => c.group === key)
    return {
      key,
      slug: list[0]?.slug ?? '',
      count: list.reduce((n, c) => n + c.dishes.length, 0),
      img: (firstDish(menu, GROUP_COVERS[key]) ?? list[0]?.dishes[0])?.img ?? null,
    }
  })
  const pick = (slugs: string[]) => slugs.map((slug) => firstDish(menu, slug)).filter((d) => d !== null)

  return (
    <>
      <Hero />
      <div className="sheet">
        <Marquee />
        <Groups groups={groups} />
        <Picks dishes={pick(PICK_CATEGORIES)} />
        <Day slots={DAY_CATEGORIES.map(pick)} />
        <How />
        <Booking photos={pick(['fondyu', 'burgery']).map((d) => d.img)} />
        <Contacts />
      </div>
    </>
  )
}
