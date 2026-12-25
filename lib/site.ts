// Контакты и настройки кафе — меняйте здесь, сайт подхватит сам.

export const site = {
  name: 'Mondi',
  fullName: 'Mondi Cafe',
  // Адрес сайта в интернете. Нужен для SEO: sitemap, canonical, Open Graph.
  // На Vercel и Netlify адрес подставляется сам и сменится, когда подключите свой домен.
  // Задать вручную можно переменной окружения NEXT_PUBLIC_SITE_URL.
  url: (process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`) || process.env.URL || 'https://mondicafe.uz').replace(/\/+$/, ''),
  // Backend с меню и фотографиями (тот же, что у прежнего сайта mondicafe.uz).
  api: (process.env.MENU_API || 'https://dev.mondicafe.uz').replace(/\/+$/, ''),

  phone: '+998 91 501 24 24',
  phoneHref: 'tel:+998915012424',

  // Часы работы: с 7:00 до 00:00 каждый день (как в Instagram кафе).
  hours: { open: 7, close: 24, label: '07:00 — 00:00' },
  timeZone: 'Asia/Tashkent',

  city: { ru: 'Гулистан', uz: 'Guliston' },
  address: {
    ru: 'г. Гулистан, микрорайон 2, ул.\u00a0Гагарина (напротив суда)',
    uz: 'Guliston sh., 2-mikrorayon, Gagarin ko‘chasi (sud ro‘parasida)',
  },
  // Точные координаты здания: из канала t.me/MondiLocation, совпадают с меткой Mondi Cafe на Google Картах.
  // От этой точки строятся маршруты, начинается карта доставки и считается расстояние до гостя.
  geo: { lat: 40.501465, lng: 68.775675 },

  instagram: 'https://www.instagram.com/mondi.cafe/',
  telegramLocation: 'https://t.me/MondiLocation',
} as const

// Ссылки ведут на точные координаты, а не на поиск по названию: поиск мог показать другое место.
export const mapLinks = {
  yandex: `https://yandex.uz/maps/?pt=${site.geo.lng},${site.geo.lat}&z=18&l=map`,
  google: `https://www.google.com/maps/dir/?api=1&destination=${site.geo.lat},${site.geo.lng}`,
}
