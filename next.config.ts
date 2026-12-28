import type { NextConfig } from 'next'
import { CATEGORY_META } from './lib/categories'
import { linkRedirects } from './lib/links'

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Своя страница 404: корневой layout лежит в app/[lang], поэтому нужна глобальная.
  // Chakra UI нужна только панели: берём из пакетов лишь то, что используем.
  experimental: { globalNotFound: true, optimizePackageImports: ['@chakra-ui/react'] },

  async redirects() {
    return [
      // Главная: телефон на узбекском → узбекская версия, остальные → русская.
      { source: '/', has: [{ type: 'header', key: 'accept-language', value: '(uz.*)' }], destination: '/uz', permanent: false },
      { source: '/', destination: '/ru', permanent: false },
      // Адреса прежнего сайта (/category/22) ведём на новые страницы, чтобы не потерять их в поиске.
      ...CATEGORY_META.map(([id, slug]) => ({ source: `/category/${id}`, destination: `/ru/menu/${slug}`, permanent: true })),
      { source: '/category/:id', destination: '/ru/menu', permanent: false },
      { source: '/menu', destination: '/ru/menu', permanent: false },
      { source: '/:lang(ru|uz)/orders', destination: '/:lang/profile', permanent: true },
      { source: '/booking', destination: '/ru/booking', permanent: false },
      // Короткие ссылки для рекламы: /ig, /tg/yangi-yil, /qr-menu.
      ...linkRedirects(),
      // Адрес из QR-кода для отзывов: язык выбирается по телефону гостя, номер официанта (?w=) сохраняется.
      { source: '/review', has: [{ type: 'header', key: 'accept-language', value: '(uz.*)' }], destination: '/uz/review', permanent: false },
      { source: '/review', destination: '/ru/review', permanent: false },
    ]
  },

  async headers() {
    return [
      { source: '/panel/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
      { source: '/cup/:file*', headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' }] },
      { source: '/photos/:file*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        ],
      },
    ]
  },
}

export default nextConfig
