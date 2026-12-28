'use client'

import { useEffect, useRef, useState } from 'react'
import { api, errorText } from '@/lib/api'
import { getDict, type Locale } from '@/lib/i18n'
import { saveCustomer } from './fields'
import { askLoginAfterReturn, enter, TG_KEY } from './session'

type Finish = { customer_token: string; expires_in: number; customer: { phone: string; full_name: string | null }; telegram_name?: string | null }

/** Возвращаем только на свою страницу: адрес начинается с одной косой черты, иначе это может быть чужой сайт. */
const safeBack = (path: unknown) => (typeof path === 'string' && /^\/(?![/\\])/.test(path) ? path : '/')

// Код из Telegram одноразовый: в режиме разработки React запускает эффект дважды, второй раз пропускаем.
let started = false

export function TelegramReturn() {
  const [lang, setLang] = useState<Locale | null>(null)
  const [error, setError] = useState('')
  const back = useRef('/')

  const leave = (askLogin: false | 'open' | 'failed') => {
    if (askLogin) askLoginAfterReturn(askLogin === 'failed')
    location.replace(back.current)
  }

  useEffect(() => {
    if (started) return
    started = true
    const q = new URLSearchParams(location.search)
    let saved: { state?: string; back?: string } | null = null
    try {
      saved = JSON.parse(sessionStorage.getItem(TG_KEY) || 'null')
      sessionStorage.removeItem(TG_KEY)
    } catch {
      /* приватный режим: записи нет, входа не будет */
    }
    back.current = safeBack(saved?.back)
    const locale: Locale = /^\/uz(\/|$|\?)/.test(back.current) || (back.current === '/' && navigator.language.toLowerCase().startsWith('uz')) ? 'uz' : 'ru'
    document.documentElement.lang = locale
    setLang(locale)
    // Код не должен остаться в адресе и в истории браузера.
    history.replaceState(null, '', location.pathname)

    const code = q.get('code')
    const state = q.get('state')
    // Гость отказался или пришёл по чужой ссылке (метка не совпала с нашей): запрос не отправляем, открываем обычный вход.
    if (q.get('error') || !code || !state || !saved?.state || saved.state !== state) return leave('open')

    api<Finish>('/customer/telegram/finish', { method: 'POST', body: { code, state } })
      .then(async (r) => {
        await enter(r.customer_token, r.expires_in, r.customer)
        if (r.customer.full_name) return leave(false)
        // Новому гостю подставляем имя из Telegram: окно спросит, как к нему обращаться, и имя можно поправить.
        const name = r.telegram_name?.trim()
        if (name) saveCustomer({ name: name.slice(0, 150) })
        leave('open')
      })
      .catch((err) => setError(errorText(err, locale)))
  }, [])

  const t = lang ? getDict(lang).verify : null
  return (
    <main className="tg-return">
      <div className="tg-return__box" data-tg-return={error ? 'error' : 'wait'}>
        <span className="logo__mark" role="img" aria-label="Mondi" />
        {error && t ? (
          <>
            <p role="alert">{error}</p>
            <button type="button" className="btn btn--primary btn--big" onClick={() => leave('failed')}>{t.tgByCode}</button>
            <button type="button" className="link-btn" onClick={() => leave(false)}>{t.tgHome}</button>
          </>
        ) : (
          <>
            <span className="tg-return__spin" aria-hidden="true" />
            <p role="status">{t?.tgWait}</p>
          </>
        )}
      </div>
    </main>
  )
}
