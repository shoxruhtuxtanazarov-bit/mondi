import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { DishCard } from '@/components/DishCard'
import { JsonLd } from '@/components/JsonLd'
import { getDict, isLocale } from '@/lib/i18n'
import { getMenu } from '@/lib/menu'
import { breadcrumbsLd, categoryLd, pageMeta } from '@/lib/seo'

// У каждой категории своя страница: по запросу «роллы Гулистан» в поиске найдётся именно она.
export const generateStaticParams = async () => (await getMenu()).map((c) => ({ slug: c.slug }))

async function load(params: PageProps<'/[lang]/menu/[slug]'>['params']) {
  const { lang, slug } = await params
  if (!isLocale(lang)) return null
  const menu = await getMenu()
  const category = menu.find((c) => c.slug === slug)
  return category ? { lang, menu, category, t: getDict(lang) } : null
}

export async function generateMetadata({ params }: PageProps<'/[lang]/menu/[slug]'>): Promise<Metadata> {
  const data = await load(params)
  if (!data) return {}
  const { lang, category, t } = data
  const name = category.name[lang]
  return pageMeta({ lang, path: `/menu/${category.slug}`, title: t.seo.categoryTitle(name), description: t.menu.categoryLead(name), image: category.dishes[0]?.img?.src })
}

export default async function CategoryPage({ params }: PageProps<'/[lang]/menu/[slug]'>) {
  const data = await load(params)
  if (!data) notFound()
  const { lang, menu, category, t } = data
  const name = category.name[lang]
  return (
    <>
      <header className="page-head container">
        <nav className="crumbs" aria-label="breadcrumb">
          <Link href={`/${lang}`}>{t.nav.home}</Link>
          <Link href={`/${lang}/menu`}>{t.menu.title}</Link>
          <span aria-current="page">{name}</span>
        </nav>
        <h1>{name}</h1>
        <p>{t.menu.categoryLead(name)}</p>
      </header>
      <div className="container menu__list">
        <ul className="dishes">
          {category.dishes.map((d, i) => (
            <DishCard key={d.id} dish={d} eager={i < 4} />
          ))}
        </ul>
        <p className="menu__note">{t.menu.note}</p>
        <nav className="other" aria-label={t.menu.other}>
          <h2>{t.menu.other}</h2>
          <div className="chips">
            {menu
              .filter((c) => c.id !== category.id)
              .map((c) => (
                <Link key={c.id} href={`/${lang}/menu/${c.slug}`} className="chip">
                  {c.name[lang]}
                </Link>
              ))}
          </div>
        </nav>
      </div>
      <JsonLd data={categoryLd(category, lang)} />
      <JsonLd data={breadcrumbsLd([{ name: t.nav.home, path: `/${lang}` }, { name: t.menu.title, path: `/${lang}/menu` }, { name, path: `/${lang}/menu/${category.slug}` }])} />
    </>
  )
}
