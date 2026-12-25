'use client'

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { api, ApiError, errorText } from '@/lib/api'
import { fullPhone } from '@/lib/format'
import { site } from '@/lib/site'
import { useI18n } from './app'
import { Field, loadCustomer, PhoneInput } from './fields'
import { Modal } from './Modal'
import { enter, getSession, saveName, useCountdown, useLoginAsk, useSession } from './session'
import { Icon } from './ui'

const CODE_LENGTH = 5
const RESEND_SECONDS = 60

type OtpReply = { status: 'sent' | 'telegram_required'; expires_in: number; bot_url: string | null }
type VerifyReply = { customer_token: string; expires_in: number; customer: { phone: string; full_name: string | null } }

// Гость уходит за кодом в Telegram, и телефон может выгрузить вкладку.
// Помним, что код уже запрошен, чтобы после возвращения сразу показать поле для него.
const OTP_KEY = 'mondi-otp'
type Pending = { phone: string; needBot: boolean; botUrl: string | null; until: number; sentAt: number }

function loadPending(): Pending | null {
  try {
    const p = JSON.parse(sessionStorage.getItem(OTP_KEY) || 'null') as Pending | null
    return p && p.until > Date.now() ? p : null
  } catch {
    return null
  }
}
function savePending(p: Pending | null) {
  try {
    if (p) sessionStorage.setItem(OTP_KEY, JSON.stringify(p))
    else sessionStorage.removeItem(OTP_KEY)
  } catch {
    /* приватный режим */
  }
}

/** Включён ли бот с кодами. null — ещё не знаем или не дозвонились до backend. */
export function useBotEnabled() {
  const [enabled, setEnabled] = useState<boolean | null>(null)
  useEffect(() => {
    let live = true
    api<{ enabled: boolean }>('/customer/telegram')
      .then((r) => live && setEnabled(r.enabled !== false))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  return enabled
}

/** Бот с кодами выключен: онлайн-заказ невозможен, поэтому честно даём телефон. */
export function CallInstead() {
  const { t } = useI18n()
  return (
    <div className="call-instead">
      <p>{t.verify.off}</p>
      <a className="btn btn--primary btn--wide btn--big" href={site.phoneHref}>
        <Icon name="phone" size={20} />
        {site.phone}
      </a>
    </div>
  )
}

/** Телефон → код из Telegram. */
function CodeSteps() {
  const { t, lang } = useI18n()
  const [phone, setPhone] = useState(() => loadCustomer().phone ?? '')
  const [pending, setPending] = useState<Pending | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [wait, startWait] = useCountdown()
  const started = useRef(false)
  const input = useRef<HTMLInputElement>(null)

  const request = useCallback(
    async (digits: string) => {
      setBusy(true)
      setError('')
      try {
        const r = await api<OtpReply>('/customer/otp/request', { method: 'POST', body: { phone: `+998${digits}` } })
        const next: Pending = { phone: digits, needBot: r.status === 'telegram_required', botUrl: r.bot_url, until: Date.now() + r.expires_in * 1000, sentAt: Date.now() }
        savePending(next)
        setPending(next)
        setCode('')
        startWait(RESEND_SECONDS)
      } catch (err) {
        setError(errorText(err, lang))
        if (err instanceof ApiError && err.retryAfter) startWait(err.retryAfter)
      } finally {
        setBusy(false)
      }
    },
    // startWait каждый раз новая, но делает одно и то же
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang],
  )

  useEffect(() => {
    if (started.current) return
    started.current = true
    const saved = loadPending()
    if (saved) {
      setPhone(saved.phone)
      setPending(saved)
      startWait(Math.max(0, RESEND_SECONDS - (Date.now() - saved.sentAt) / 1000))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (pending) input.current?.focus()
  }, [pending])

  const check = async (value: string) => {
    if (!pending || busy) return
    setBusy(true)
    setError('')
    try {
      const r = await api<VerifyReply>('/customer/otp/verify', { method: 'POST', body: { phone: `+998${pending.phone}`, code: value } })
      savePending(null)
      enter(r.customer_token, r.expires_in, r.customer)
    } catch (err) {
      setError(errorText(err, lang))
      setCode('')
      if (err instanceof ApiError && err.retryAfter) startWait(err.retryAfter)
      input.current?.focus()
    } finally {
      setBusy(false)
    }
  }

  if (!pending) {
    const submit = (e: FormEvent) => {
      e.preventDefault()
      // Окно открыто поверх формы заказа: её отправлять сейчас не нужно.
      e.stopPropagation()
      if (phone.length !== 9) setError(t.order.errors.phone)
      else void request(phone)
    }
    return (
      <form className="verify" onSubmit={submit} noValidate>
        <p>{t.verify.why}</p>
        <Field label={t.order.phone} error={error || false}>
          <PhoneInput value={phone} onChange={(v) => (setPhone(v), setError(''))} />
        </Field>
        <button className="btn btn--primary btn--wide btn--big" disabled={busy || wait > 0}>
          {busy ? t.verify.sending : wait > 0 ? t.verify.wait(wait) : t.verify.send}
        </button>
      </form>
    )
  }

  return (
    <form
      className="verify"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        if (code.length === CODE_LENGTH) void check(code)
      }}
    >
      {pending.needBot ? (
        <>
          <p>{t.verify.needBot}</p>
          <ol className="verify__steps">
            <li>{t.verify.step1}</li>
            <li>{t.verify.step2}</li>
            <li>{t.verify.step3}</li>
          </ol>
        </>
      ) : (
        <p>{t.verify.sent(fullPhone(pending.phone))}</p>
      )}
      {pending.botUrl && (
        <a className={`btn btn--wide ${pending.needBot ? 'btn--primary btn--big' : 'btn--quiet'}`} href={pending.botUrl} target="_blank" rel="noopener">
          <Icon name="telegram" size={20} />
          {t.verify.openBot}
        </a>
      )}
      <label className={`code ${error ? 'has-error' : ''}`}>
        <span className="field__label">{t.verify.code}</span>
        <input
          ref={input}
          className="input"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="•••••"
          value={code}
          maxLength={CODE_LENGTH}
          aria-invalid={Boolean(error)}
          onChange={(e) => {
            const value = e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH)
            setCode(value)
            setError('')
            if (value.length === CODE_LENGTH) void check(value)
          }}
        />
        {error && (
          <small className="field__error" role="alert">
            {error}
          </small>
        )}
      </label>
      <button className="btn btn--primary btn--wide btn--big" disabled={busy || code.length !== CODE_LENGTH}>
        {busy ? t.verify.checking : t.verify.confirm}
      </button>
      <div className="verify__foot">
        <button type="button" className="link-btn" disabled={busy || wait > 0} onClick={() => request(pending.phone)}>
          {wait > 0 ? t.verify.resendIn(wait) : t.verify.resend}
        </button>
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            savePending(null)
            setPending(null)
            setError('')
          }}
        >
          {t.verify.otherPhone}
        </button>
      </div>
    </form>
  )
}

/** Новый гость: кафе должно знать, как к нему обращаться. */
function NameStep() {
  const { t, lang } = useI18n()
  const [name, setName] = useState(() => loadCustomer().name ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (name.trim().length < 2) return setError(t.order.errors.name)
    setBusy(true)
    try {
      await saveName(name.trim())
    } catch (err) {
      setError(errorText(err, lang))
      setBusy(false)
    }
  }
  return (
    <form className="verify" onSubmit={submit} noValidate>
      <p>{t.verify.nameWhy}</p>
      <Field label={t.order.name} error={error || false}>
        <input className="input" type="text" autoComplete="name" autoFocus placeholder={t.order.namePh} value={name} maxLength={150} onChange={(e) => (setName(e.target.value), setError(''))} />
      </Field>
      <button className="btn btn--primary btn--wide btn--big" disabled={busy}>
        {busy ? t.verify.checking : t.verify.next}
      </button>
    </form>
  )
}

/** Окно входа. Открывается из любого места сайта вызовом login(), страница под ним остаётся как была. */
export function LoginDialog() {
  const { t } = useI18n()
  const ask = useLoginAsk()
  const session = useSession()
  const bot = useBotEnabled()
  const ready = Boolean(session?.name)
  useEffect(() => {
    if (ask && ready) ask.done(getSession())
  }, [ask, ready])
  if (!ask || ready) return null
  return (
    <Modal title={session ? t.verify.nameTitle : ask.again ? t.verify.again : t.verify.title} closeLabel={t.cart.close} onClose={() => ask.done(null)}>
      {session ? <NameStep /> : bot === false ? <CallInstead /> : <CodeSteps />}
    </Modal>
  )
}
