import { Golos_Text, Yeseva_One } from 'next/font/google'

// Yeseva One перекликается с буквами логотипа Mondi, Golos Text спокойный и хорошо читается.
// Шрифты скачиваются при сборке и раздаются с нашего сайта — запросов к Google нет.
export const display = Yeseva_One({ weight: '400', subsets: ['cyrillic', 'latin'], variable: '--font-display', display: 'swap' })
export const body = Golos_Text({ subsets: ['cyrillic', 'latin'], variable: '--font-body', display: 'swap' })
export const fontClass = `${display.variable} ${body.variable}`
