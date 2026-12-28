import type { Metadata, Viewport } from 'next'
import Link from 'next/link'
import { fontClass } from '@/lib/fonts'
import { getDict } from '@/lib/i18n'
import './globals.css'

export const metadata: Metadata = { title: '404 | Mondi Cafe', robots: { index: false } }
export const viewport: Viewport = { colorScheme: 'only light' }

export default function GlobalNotFound() {
  const ru = getDict('ru')
  const uz = getDict('uz')
  return (
    <html lang="ru" className={fontClass}>
      <body>
        <NotFoundBody title={ru.notFound.title} text={ru.notFound.text}>
          <Link href="/ru/menu" className="btn btn--light">{ru.cart.toMenu}</Link>
          <Link href="/uz/menu" className="btn btn--outline">{uz.cart.toMenu}</Link>
        </NotFoundBody>
      </body>
    </html>
  )
}

function NotFoundBody({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="lost">
      <span className="logo__mark logo__mark--light" role="img" aria-label="Mondi" />
      <h1>{title}</h1>
      <p>{text}</p>
      <div className="hero__actions">{children}</div>
    </div>
  )
}
