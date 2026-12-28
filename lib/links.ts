/**
 * Короткие ссылки для рекламы: mondicafe.uz/ig, /ig/yangi-yil, /ig-menu/yangi-yil.
 * Сайт сам переводит их на нужную страницу с меткой utm, по ней отчёт узнаёт источник.
 * Напечатанные QR-коды ведут сюда же, поэтому старые сокращения не переименовываем и не убираем.
 */
export const LINK_CODES = {
  instagram: 'ig',
  telegram: 'tg',
  telegram_bot: 'bot',
  tiktok: 'tt',
  facebook: 'fb',
  youtube: 'yt',
  google_maps: 'gmap',
  yandex_maps: 'ymap',
  qr: 'qr',
  sms: 'sms',
} as const
export type LinkPlace = keyof typeof LINK_CODES

export const LINK_TARGETS = {
  home: { suffix: '', page: '' },
  menu: { suffix: '-menu', page: '/menu' },
  booking: { suffix: '-bron', page: '/booking' },
} as const
export type LinkTarget = keyof typeof LINK_TARGETS

export const shortPath = (place: LinkPlace, target: LinkTarget, campaign: string) =>
  `/${LINK_CODES[place]}${LINK_TARGETS[target].suffix}${campaign ? `/${encodeURIComponent(campaign)}` : ''}`

/** Правила для next.config: язык, как и у главной, выбирается по телефону гостя. */
export const linkRedirects = () =>
  Object.entries(LINK_CODES).flatMap(([place, code]) =>
    Object.values(LINK_TARGETS).flatMap(({ suffix, page }) =>
      ['', '/:campaign'].flatMap((tail) => {
        const source = `/${code}${suffix}${tail}`
        const query = `?utm_source=${place}${tail ? '&utm_campaign=:campaign' : ''}`
        return [
          { source, has: [{ type: 'header' as const, key: 'accept-language', value: '(uz.*)' }], destination: `/uz${page}${query}`, permanent: false },
          { source, destination: `/ru${page}${query}`, permanent: false },
        ]
      }),
    ),
  )
