'use client'

import Link from 'next/link'
import { useI18n } from '@/components/app'

export default function NotFound() {
  const { t, lang } = useI18n()
  return (
    <div className="lost">
      <h1>{t.notFound.title}</h1>
      <p>{t.notFound.text}</p>
      <div className="hero__actions">
        <Link href={`/${lang}/menu`} className="btn btn--light">
          {t.cart.toMenu}
        </Link>
        <Link href={`/${lang}`} className="btn btn--outline">
          {t.notFound.home}
        </Link>
      </div>
    </div>
  )
}
