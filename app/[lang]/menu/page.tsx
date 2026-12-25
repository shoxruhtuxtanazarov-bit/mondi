import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { JsonLd } from '@/components/JsonLd'
import { MenuBrowser } from '@/components/MenuBrowser'
import { getDict, isLocale } from '@/lib/i18n'
import { getMenu } from '@/lib/menu'
import { breadcrumbsLd, menuLd, pageMeta } from '@/lib/seo'

export async function generateMetadata({ params }: PageProps<'/[lang]/menu'>): Promise<Metadata> {
  const { lang } = await params
  if (!isLocale(lang)) return {}
  const { seo } = getDict(lang)
  return pageMeta({ lang, path: '/menu', title: seo.menuTitle, description: seo.menuDescription })
}

export default async function MenuPage({ params }: PageProps<'/[lang]/menu'>) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()
  const t = getDict(lang)
  const menu = await getMenu()
  return (
    <>
      <header className="page-head container">
        <h1>{t.menu.title}</h1>
        <p>{t.menu.lead}</p>
      </header>
      <MenuBrowser menu={menu} />
      <JsonLd data={menuLd(menu, lang)} />
      <JsonLd data={breadcrumbsLd([{ name: t.nav.home, path: `/${lang}` }, { name: t.menu.title, path: `/${lang}/menu` }])} />
    </>
  )
}
