import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { OrderForm } from '@/components/OrderForm'
import { getDict, isLocale } from '@/lib/i18n'
import { pageMeta } from '@/lib/seo'

// Оформление заказа в поиске не нужно: без корзины это пустая страница.
export async function generateMetadata({ params }: PageProps<'/[lang]/order'>): Promise<Metadata> {
  const { lang } = await params
  if (!isLocale(lang)) return {}
  const { seo } = getDict(lang)
  return pageMeta({ lang, path: '/order', title: seo.orderTitle, description: seo.orderDescription, index: false })
}

export default async function OrderPage({ params }: PageProps<'/[lang]/order'>) {
  const { lang } = await params
  if (!isLocale(lang)) notFound()
  const t = getDict(lang)
  return (
    <>
      <header className="page-head container">
        <h1>{t.order.title}</h1>
        <p>{t.order.lead}</p>
      </header>
      <div className="container page-body">
        <OrderForm />
      </div>
    </>
  )
}
