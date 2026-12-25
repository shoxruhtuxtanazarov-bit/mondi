/**
 * Число из ответа сервера. Backend отдаёт суммы то числом, то строкой («52000.00»), а иногда не отдаёт вовсе —
 * без этой проверки на экране появляется «NaN».
 */
export function num(value: unknown, fallback = 0): number {
  const n = typeof value === 'string' ? Number(value.replace(/\s/g, '').replace(',', '.')) : typeof value === 'number' ? value : NaN
  return Number.isFinite(n) ? n : fallback
}

/** 59000 → «59 000». Не число показываем нулём, а не «NaN». */
export const formatPrice = (n: number | string | null | undefined) => String(Math.round(num(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')

/** Оставляет от введённого телефона 9 цифр после кода страны (+998). */
export function phoneDigits(value: string) {
  let d = value.replace(/\D/g, '')
  if (d.startsWith('998')) d = d.slice(3)
  else if (d.length > 9 && d.startsWith('8')) d = d.slice(1)
  return d.slice(0, 9)
}

/** 915012424 → «91 501 24 24» (то, что видно в поле после «+998»). */
export function formatPhone(digits: string) {
  const d = digits.slice(0, 9)
  return [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(' ')
}

export const fullPhone = (digits: string) => `+998 ${formatPhone(digits)}`

/** Поиск не должен спотыкаться о регистр, «ё» и разные апострофы. */
export const normalize = (s: string) =>
  (s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[‘’ʻʼ`´']/g, "'")
    .trim()
