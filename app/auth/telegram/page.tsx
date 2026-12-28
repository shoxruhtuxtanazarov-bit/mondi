import { TelegramReturn } from '@/components/TelegramReturn'

/** Сюда Telegram возвращает гостя после «Разрешить»: страница завершает вход и отправляет его туда, откуда он ушёл. */
export default function TelegramReturnPage() {
  return <TelegramReturn />
}
