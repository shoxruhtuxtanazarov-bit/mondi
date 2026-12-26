'use client'

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { Box, Button, ChakraProvider, chakra, Center, Flex, Grid, Heading, Input, SegmentGroup, Stack, Text } from '@chakra-ui/react'
import { ArrowLeft, ArrowRight, LogOut, RefreshCw, Send } from 'lucide-react'
import { api, ApiError, errorText } from '@/lib/api'
import type { Locale } from '@/lib/i18n'
import { forgetWarm, makeCall, makeDownload, PanelProvider, useCountdown, type Staff, type StaffOrder } from './core'
import { unlockSound, useLive } from './live'
import { panelText } from './text'
import { system } from './theme'
import { Failure, Labeled, PasswordField, PhoneField, toaster, Toasts } from './ui'

const TOKEN_KEY = 'mondi-staff'
const LANG_KEY = 'mondi-panel-lang'

const Splash = () => <Center minH="100dvh"><span className="mark" role="img" aria-label="Mondi" /></Center>
const Office = dynamic(() => import('./Office').then((m) => m.Office), { ssr: false, loading: Splash })

const store = {
  get: (key: string) => {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  },
  set: (key: string, value: string | null) => {
    try {
      if (value === null) localStorage.removeItem(key)
      else localStorage.setItem(key, value)
    } catch {
      /* приватный режим */
    }
  },
}
function firstLang(): Locale {
  const saved = store.get(LANG_KEY)
  return saved === 'ru' || saved === 'uz' ? saved : navigator.language.startsWith('uz') ? 'uz' : 'ru'
}

export function Panel() {
  return (
    <ChakraProvider value={system}>
      <Session />
      <Toasts />
    </ChakraProvider>
  )
}

function Session() {
  const [lang, setLang] = useState<Locale>(firstLang)
  const [token, setToken] = useState<string | null>(() => store.get(TOKEN_KEY))
  const [me, setMe] = useState<Staff | null>(null)
  const [note, setNote] = useState('')
  const [orders, setOrders] = useState<StaffOrder[] | null>(null)
  const [opened, openOrder] = useState<number | null>(null)
  const [version, setVersion] = useState(0)
  const t = panelText[lang]

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  const drop = useCallback((message = '') => {
    store.set(TOKEN_KEY, null)
    forgetWarm()
    setToken(null)
    setMe(null)
    setOrders(null)
    openOrder(null)
    setNote(message)
  }, [])
  const expired = t.expired
  const call = useMemo(() => makeCall(token ?? '', () => drop(expired)), [token, drop, expired])
  const download = useMemo(() => makeDownload(token ?? '', () => drop(expired)), [token, drop, expired])
  // Соединяемся после входа; выход, смена пароля и блокировка его закрывают.
  const live = useLive(me ? token : null, useCallback(() => drop(expired), [drop, expired]))
  const say = useCallback((title: string, bad = false) => void toaster.create({ title, type: bad ? 'error' : 'success' }), [])
  const refresh = useCallback(() => setVersion((n) => n + 1), [])

  // Роль всегда берём у backend, а не из памяти браузера: её могли поменять.
  const loadMe = useCallback(async () => {
    setNote('')
    try {
      const r = await call<Staff & { admin?: Staff }>('/admin/me')
      setMe(r.admin ?? r)
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) setNote(errorText(err, lang))
    }
  }, [call, lang])
  useEffect(() => {
    if (token && !me) void loadMe()
  }, [token, me, loadMe])

  const pickLang = useCallback((next: Locale) => {
    setLang(next)
    store.set(LANG_KEY, next)
  }, [])
  const langs = <Langs lang={lang} onPick={pickLang} label={t.language} />

  if (!token) {
    return (
      <Login lang={lang} note={note} langs={langs} onDone={(next, staff) => {
        store.set(TOKEN_KEY, next)
        setNote('')
        setMe(staff)
        setToken(next)
      }} />
    )
  }
  if (!me) {
    return (
      <Center minH="100dvh" p="6">
        {note ? (
          <Stack gap="4" maxW="360px">
            <Failure>{note}</Failure>
            <Button size="lg" onClick={loadMe}><RefreshCw /> {t.retry}</Button>
            <Button size="lg" variant="ghost" onClick={() => drop()}><LogOut /> {t.logout}</Button>
          </Stack>
        ) : (
          <Box animation="pulse 1.4s infinite"><span className="mark" role="img" aria-label="Mondi" /></Box>
        )}
      </Center>
    )
  }

  const logout = () => {
    void api('/admin/logout', { method: 'POST', body: {}, token }).catch(() => {})
    drop()
  }
  return (
    <PanelProvider value={{ t, lang, me, call, download, say, orders, openOrder, version, refresh, live }}>
      {me.role === 'COURIER' ? (
        <Center minH="100dvh" p="6">
          <Stack gap="4" maxW="360px">
            <Failure>{t.courierOff}</Failure>
            <Button size="lg" variant="ghost" onClick={logout}><LogOut /> {t.logout}</Button>
          </Stack>
        </Center>
      ) : (
        <Office langs={langs} onLogout={logout} onOrders={setOrders} opened={opened} onCloseOrder={() => openOrder(null)} />
      )}
    </PanelProvider>
  )
}

function Langs({ lang, onPick, label }: { lang: Locale; onPick: (l: Locale) => void; label: string }) {
  return (
    <SegmentGroup.Root size="sm" value={lang} aria-label={label} onValueChange={(e) => onPick(e.value as Locale)} css={{ '--segment-radius': 'radii.full' }}>
      <SegmentGroup.Indicator />
      <SegmentGroup.Items items={[{ value: 'uz', label: 'O‘zb' }, { value: 'ru', label: 'Рус' }]} fontWeight="600" color="gray.800" px="3" />
    </SegmentGroup.Root>
  )
}

type LoginDone = { tokens?: { access_token?: string }; admin?: Staff }
/** Ответ супер-админу вместо токена: нужен код из Telegram (FRONTEND_TZ, B1). */
type TwoFactor = { two_factor: true; status: 'code_sent' | 'telegram_required'; login_token: string; phone?: string; resend_in?: number; bot_url?: string | null }
type CodeStep = { token: string; status: TwoFactor['status']; phone: string; bot: string | null }
const CODE_LENGTH = 5
/** Одна попытка входа живёт на сервере не дольше 15 минут. */
const LOGIN_LIFE = 15 * 60_000
/** Чужую ссылку вместо бота не открываем. */
const botLink = (url?: string | null) => (url && /^https:\/\/t\.me\//.test(url) ? url : null)

function Login({ lang, note, langs, onDone }: { lang: Locale; note: string; langs: ReactNode; onDone: (token: string, staff: Staff) => void }) {
  const t = panelText[lang]
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [wait, startWait] = useCountdown()
  // Второй шаг супер-админа. Ключ входа держим только в памяти страницы: в localStorage он не попадает.
  const [step, setStep] = useState<CodeStep | null>(null)
  const [code, setCode] = useState('')
  const [resendIn, startResend] = useCountdown()

  const accept = (r: LoginDone | TwoFactor) => {
    if ('two_factor' in r && r.two_factor && r.login_token) {
      setStep({ token: r.login_token, status: r.status === 'telegram_required' ? 'telegram_required' : 'code_sent', phone: r.phone ?? '', bot: botLink(r.bot_url) })
      setCode('')
      startResend(r.resend_in ?? 60)
      return
    }
    const done = r as LoginDone
    if (!done.tokens?.access_token || !done.admin) throw new ApiError(500, '')
    onDone(done.tokens.access_token, done.admin)
  }
  const back = (message = '') => {
    setStep(null)
    setCode('')
    setError(message)
  }
  useEffect(() => {
    if (!step) return
    const timer = setTimeout(() => back(t.code.expired), LOGIN_LIFE)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step?.token])

  const verify = async (value = code) => {
    if (!step || busy) return
    if (value.length !== CODE_LENGTH) return setError(t.code.need)
    setBusy(true)
    setError('')
    try {
      accept(await api<LoginDone>('/admin/login/verify', { method: 'POST', body: { login_token: step.token, code: value } }))
    } catch (err) {
      const e = err instanceof ApiError ? err : new ApiError(0, '')
      const text = e.status === 503 ? t.code.botDown : errorText(e, lang)
      setCode('')
      if (e.retryAfter) startWait(e.retryAfter)
      // Попытки или время вышли: сервер ждёт пароль заново.
      if (/urinishlar tugadi|muddati tugagan|login_token/i.test(e.message)) return back(text)
      if (/hali yuborilmagan/i.test(e.message)) setStep({ ...step, status: 'telegram_required' })
      setError(text)
    } finally {
      setBusy(false)
    }
  }
  const resend = async () => {
    if (!step || busy) return
    setBusy(true)
    setError('')
    try {
      const r = await api<TwoFactor>('/admin/login/resend', { method: 'POST', body: { login_token: step.token } })
      setStep({ token: r.login_token ?? step.token, status: r.status === 'telegram_required' ? 'telegram_required' : 'code_sent', phone: r.phone ?? step.phone, bot: botLink(r.bot_url) ?? step.bot })
      setCode('')
      startResend(r.resend_in ?? 60)
      if (r.status !== 'telegram_required') toaster.create({ type: 'success', title: t.code.resent })
    } catch (err) {
      const e = err instanceof ApiError ? err : new ApiError(0, '')
      if (e.retryAfter) startResend(e.retryAfter)
      if (/urinishlar tugadi|muddati tugagan|login_token/i.test(e.message)) return back(errorText(e, lang))
      setError(e.status === 503 ? t.code.botDown : errorText(e, lang))
    } finally {
      setBusy(false)
    }
  }

  const submit = async () => {
    if (phone.length !== 9) return setError(t.errors.phone)
    // Нажатие «Войти» заодно разрешает браузеру звук новых заказов.
    void unlockSound()
    setBusy(true)
    setError('')
    try {
      accept(await api<LoginDone | TwoFactor>('/admin/login', { method: 'POST', body: { phone: `+998${phone}`, password } }))
    } catch (err) {
      if (err instanceof ApiError && err.retryAfter) startWait(err.retryAfter)
      setError(err instanceof ApiError && err.status === 503 ? t.code.botDown : errorText(err, lang))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Grid minH="100dvh" templateColumns={{ base: '1fr', lg: '1.1fr 1fr' }} templateRows={{ base: 'auto 1fr', lg: '1fr' }}>
      <Flex position="relative" overflow="hidden" direction="column" justify="space-between" color="white" p={{ base: '6', lg: '12' }} minH={{ base: '210px', lg: 'auto' }} bg="linear-gradient(150deg, #0aa7cb 0%, #007a97 46%, #06303d 100%)">
        <span className="mark mark--light" role="img" aria-label="Mondi" />
        <chakra.img
          src="/cup/l/0.webp"
          alt=""
          position="absolute"
          pointerEvents="none"
          right={{ base: '-34px', lg: '50%' }}
          top={{ base: '-12px', lg: '50%' }}
          w={{ base: '240px', lg: 'min(78%, 640px)' }}
          transform={{ lg: 'translate(50%, -54%)' }}
          animation="float 7s ease-in-out infinite"
        />
        <Heading position="relative" fontFamily="display" fontWeight="400" fontSize={{ base: '2xl', lg: '5xl' }} lineHeight="1.08" maxW={{ base: '170px', lg: '14ch' }}>{t.welcome}</Heading>
      </Flex>
      <Center p={{ base: '5', lg: '10' }} alignItems={{ base: 'start', lg: 'center' }}>
        <chakra.form
          noValidate
          w="100%"
          maxW="420px"
          mt={{ base: '-44px', lg: '0' }}
          position="relative"
          bg="white"
          rounded="l3"
          shadow="lift"
          p={{ base: '6', md: '8' }}
          animation="pop-in .6s cubic-bezier(.22,1.2,.36,1) backwards"
          onSubmit={(e) => {
            e.preventDefault()
            void (step ? verify() : submit())
          }}
        >
          {step ? (
            <Stack gap="5" key="code" animation="rise .35s" data-login-step="code">
              <Box>
                <Heading as="h1" size="2xl" lineHeight="1.2">{t.code.title}</Heading>
                <Text color="gray.600" mt="1.5">{step.status === 'code_sent' ? t.code.sent(step.phone) : t.code.connect}</Text>
              </Box>
              {step.status === 'telegram_required' && step.bot && (
                <Button asChild size="lg" variant="surface">
                  <a href={step.bot} target="_blank" rel="noopener noreferrer"><Send /> {t.code.openBot}</a>
                </Button>
              )}
              <Labeled label={t.code.label}>
                <Input
                  size="lg"
                  h="16"
                  textAlign="center"
                  fontSize="2xl"
                  fontWeight="700"
                  letterSpacing="0.45em"
                  ps="0.45em"
                  fontVariantNumeric="tabular-nums"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={CODE_LENGTH}
                  placeholder="•••••"
                  autoFocus
                  disabled={busy}
                  value={code}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH)
                    setCode(digits)
                    setError('')
                    // Пятая цифра сразу отправляет код: лишнее нажатие не нужно.
                    if (digits.length === CODE_LENGTH) void verify(digits)
                  }}
                />
              </Labeled>
              {error && <Failure>{error}</Failure>}
              <Button type="submit" size="xl" loading={busy} disabled={wait > 0 || code.length !== CODE_LENGTH}>{wait > 0 ? t.wait(wait) : <>{t.enter} <ArrowRight /></>}</Button>
              <Flex justify="space-between" align="center" gap="2" wrap="wrap">
                <Button type="button" variant="ghost" size="sm" onClick={() => back()}><ArrowLeft /> {t.code.back}</Button>
                <Button type="button" variant="ghost" size="sm" disabled={resendIn > 0 || busy} onClick={() => void resend()}>{resendIn > 0 ? t.code.resendIn(resendIn) : t.code.resend}</Button>
              </Flex>
            </Stack>
          ) : (
          <Stack gap="5" key="password" data-login-step="password">
            <Box>
              <Heading as="h1" size="2xl" lineHeight="1.2">{t.login}</Heading>
              <Text color="gray.600" mt="1.5">{t.loginHint}</Text>
            </Box>
            {note && <Text fontWeight="600" color="warm.700">{note}</Text>}
            <Labeled label={t.phone}><PhoneField value={phone} onChange={(v) => (setPhone(v), setError(''))} /></Labeled>
            <Labeled label={t.password}><PasswordField t={t} autoComplete="current-password" value={password} onChange={(v) => (setPassword(v), setError(''))} /></Labeled>
            {error && <Failure>{error}</Failure>}
            <Button type="submit" size="xl" loading={busy} disabled={wait > 0 || !password}>{wait > 0 ? t.wait(wait) : <>{t.enter} <ArrowRight /></>}</Button>
            <Center>{langs}</Center>
          </Stack>
          )}
        </chakra.form>
      </Center>
    </Grid>
  )
}
