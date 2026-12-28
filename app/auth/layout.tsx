import type { Metadata, Viewport } from 'next'
import { fontClass } from '@/lib/fonts'
import '../globals.css'

// Служебные страницы входа. Адрес без языка (/auth/telegram) записан в Telegram, поэтому у них своя обёртка, без шапки сайта.
export const metadata: Metadata = { title: 'Mondi Cafe', robots: { index: false, follow: false }, other: { 'darkreader-lock': 'true' } }
export const viewport: Viewport = { themeColor: '#007d9b', width: 'device-width', initialScale: 1, viewportFit: 'cover', colorScheme: 'only light' }

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className={fontClass}>
      <body>{children}</body>
    </html>
  )
}
