import type { Metadata, Viewport } from 'next'
import { PanelApp } from '@/components/panel/PanelApp'
import { fontClass } from '@/lib/fonts'
import './panel.css'

// Панель сотрудников — отдельное приложение: без шапки сайта и без его стилей.
export const metadata: Metadata = { title: 'Mondi · панель', robots: { index: false, follow: false }, other: { 'darkreader-lock': 'true' } }
export const viewport: Viewport = { themeColor: '#06303d', width: 'device-width', initialScale: 1, viewportFit: 'cover', colorScheme: 'only light' }

export default function PanelLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className={fontClass}>
      <body>
        <PanelApp />
        {children}
      </body>
    </html>
  )
}
