'use client'

import { useEffect, useState } from 'react'
import { Box, Button, Center, Flex, HStack, Input, Stack, Text } from '@chakra-ui/react'
import { Armchair, Bike, CalendarDays, CirclePause, CirclePlay, Power, ShoppingBag, type LucideIcon } from 'lucide-react'
import { errorText, formatMoment } from '@/lib/api'
import { SERVICES, type Service } from '@/components/ordering'
import { cafeDay, useLoad, usePanel, type Actor } from './core'
import { pollEvery, useLiveEvent } from './live'
import { Failure, Labeled, Modal, Seg } from './ui'

/**
 * Приём заказов и броней с сайта. Оператор останавливает услугу, когда кафе не справляется:
 * нет газа, курьеры заняты, кухня перегружена. Принятые заказы идут дальше, стол можно занять вручную.
 */
type ServiceState = { is_open: boolean; reopen_at: string | null; message_uz: string | null; message_ru: string | null; updated_by: Actor | null; updated_at: string | null }
type State = Record<Service, ServiceState>
type Patch = { is_open: boolean; reopen_at?: string; message_uz?: string; message_ru?: string }
export type Intake = { state: State | null; closed: Service[]; change: (patch: Partial<Record<Service, Patch>>) => Promise<string> }

const ICON: Record<Service, LucideIcon> = { delivery: Bike, pickup: ShoppingBag, dine_in: Armchair, booking: CalendarDays }
const MINUTES = [30, 60, 120, 0] as const
const REASON_MAX = 200

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
function parse(raw: unknown): State {
  const box = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return Object.fromEntries(
    SERVICES.map((key) => {
      const s = (box[key] && typeof box[key] === 'object' ? box[key] : {}) as Record<string, unknown>
      const at = typeof s.reopen_at === 'string' && !Number.isNaN(Date.parse(s.reopen_at)) ? s.reopen_at : null
      const by = s.updated_by && typeof s.updated_by === 'object' && text((s.updated_by as Actor).name) ? (s.updated_by as Actor) : null
      // Назначенное время прошло — сервер уже открыл услугу сам.
      const open = s.is_open !== false || Boolean(at && Date.parse(at) <= Date.now())
      return [key, { is_open: open, reopen_at: open ? null : at, message_uz: open ? null : text(s.message_uz), message_ru: open ? null : text(s.message_ru), updated_by: by, updated_at: text(s.updated_at) }]
    }),
  ) as State
}

/** Состояние приёма: читается при входе, по сигналу ordering:updated, раз в минуту и в момент, когда услуга должна открыться сама. */
export function useIntake(): Intake {
  const { call, live, lang } = usePanel()
  const { data, setData, reload } = useLoad(async () => parse(await call('/staff/ordering')), 'intake', pollEvery(live))
  useLiveEvent('ordering:updated', () => void reload())
  const closed = data ? SERVICES.filter((key) => !data[key].is_open) : []
  const next = data ? Math.min(...closed.map((key) => (data[key].reopen_at ? Date.parse(data[key].reopen_at!) : Infinity))) : Infinity
  useEffect(() => {
    if (!Number.isFinite(next)) return
    const timer = setTimeout(() => void reload(), Math.min(Math.max(next - Date.now(), 0) + 1_500, 2_000_000_000))
    return () => clearTimeout(timer)
  }, [next, reload])
  /** Меняет только названные услуги. Возвращает текст ошибки или пустую строку. */
  const change: Intake['change'] = async (patch) => {
    try {
      setData(parse(await call('/staff/ordering', { method: 'PATCH', body: patch })))
      return ''
    } catch (err) {
      void reload()
      return errorText(err, lang)
    }
  }
  return { state: data, closed, change }
}

const when = (iso: string, lang: 'ru' | 'uz') => formatMoment(iso, lang, new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date(iso)) !== cafeDay())

/** Строка под остановленной услугой: кто и когда остановил, когда откроется. */
function ClosedLine({ s }: { s: ServiceState }) {
  const { t, lang } = usePanel()
  const parts = [
    s.updated_by && s.updated_at ? t.intake.by(s.updated_by.name, when(s.updated_at, lang)) : '',
    s.reopen_at ? t.intake.reopen(when(s.reopen_at, lang)) : t.intake.manual,
  ].filter(Boolean)
  return <>{parts.join('. ')}</>
}

/** Кнопка в шапке панели: видна из любого раздела, краснеет, когда что-то остановлено. */
export function IntakeButton({ intake, onOpen }: { intake: Intake; onOpen: () => void }) {
  const { t } = usePanel()
  if (!intake.state) return null
  const n = intake.closed.length
  return (
    <Button data-intake-open variant={n ? 'solid' : 'outline'} colorPalette={n ? 'red' : undefined} bg={n ? undefined : 'white'} color={n ? undefined : 'gray.600'} rounded="full" px={{ base: n ? '3' : '0', md: '4' }} minW="10" aria-label={t.intake.title} title={t.intake.title} onClick={onOpen}>
      <Power /> <Text hideBelow="md" fontWeight="500">{t.intake.short}</Text>
      {n > 0 && <Center as="b" minW="5" h="5" px="1.5" rounded="full" bg="white" color="red.700" fontSize="xs">{n}</Center>}
    </Button>
  )
}

/** Постоянное напоминание над разделом, пока хоть одна услуга остановлена: чтобы не забыли открыть. */
export function IntakeBanner({ intake }: { intake: Intake }) {
  const { t, say } = usePanel()
  const [busy, setBusy] = useState<Service | null>(null)
  if (!intake.state || !intake.closed.length) return null
  const open = async (key: Service) => {
    setBusy(key)
    const failure = await intake.change({ [key]: { is_open: true } })
    setBusy(null)
    say(failure || t.intake.started, Boolean(failure))
  }
  return (
    <Stack role="alert" data-intake-banner gap="1.5" mb="4" p="2" rounded="l2" bg="red.600" color="white">
      {intake.closed.map((key) => (
        <Flex key={key} data-closed={key} align="center" gap="3" rowGap="1" wrap="wrap" pl="2">
          <CirclePause size={20} />
          <Box flex="1" minW="180px">
            <Text fontWeight="700" lineHeight="1.3">{t.intake.stoppedBanner(t.intake.names[key])}</Text>
            <Text fontSize="sm" color="red.100" lineHeight="1.3"><ClosedLine s={intake.state![key]} /></Text>
          </Box>
          <Button size="sm" bg="white" color="red.700" _hover={{ bg: 'red.50' }} loading={busy === key} onClick={() => void open(key)}><CirclePlay /> {t.intake.start}</Button>
        </Flex>
      ))}
    </Stack>
  )
}

export function IntakeDialog({ intake, onClose }: { intake: Intake; onClose: () => void }) {
  const { t, lang, say } = usePanel()
  // Какие услуги сейчас останавливаем: открыта форма «на сколько и почему».
  const [pausing, setPausing] = useState<Service[] | null>(null)
  const [minutes, setMinutes] = useState<(typeof MINUTES)[number]>(60)
  const [reasonRu, setReasonRu] = useState('')
  const [reasonUz, setReasonUz] = useState('')
  const [busy, setBusy] = useState('')
  const [failure, setFailure] = useState('')
  const state = intake.state
  if (!state) return null
  const opened = SERVICES.filter((key) => state[key].is_open)

  const send = async (key: string, patch: Partial<Record<Service, Patch>>, done: string) => {
    setBusy(key)
    setFailure('')
    const bad = await intake.change(patch)
    setBusy('')
    if (bad) return setFailure(bad)
    say(done)
    setPausing(null)
  }
  const stop = () => {
    if (!pausing) return
    // Причину на одном языке показываем гостям на обоих: это лучше, чем безликое «временно недоступно».
    const ru = reasonRu.trim() || reasonUz.trim()
    const uz = reasonUz.trim() || reasonRu.trim()
    const one: Patch = { is_open: false, ...(minutes ? { reopen_at: new Date(Date.now() + minutes * 60_000).toISOString() } : {}), ...(ru ? { message_ru: ru, message_uz: uz } : {}) }
    void send('stop', Object.fromEntries(pausing.map((key) => [key, one])), t.intake.stopped)
  }

  return (
    <Modal
      icon={Power}
      tone={intake.closed.length ? 'red' : 'brand'}
      size="lg"
      title={pausing ? t.intake.stopTitle(pausing.map((key) => t.intake.names[key]).join(', ')) : t.intake.title}
      hint={t.intake.hint}
      onClose={onClose}
      footer={(close) =>
        pausing ? (
          <>
            <Button type="button" variant="ghost" colorPalette="gray" mr="auto" onClick={() => (setPausing(null), setFailure(''))}>{t.cancel}</Button>
            <Button type="button" size="lg" colorPalette="red" data-stop-send loading={busy === 'stop'} onClick={stop}><CirclePause /> {t.intake.stop}</Button>
          </>
        ) : (
          <>
            <Button type="button" variant="ghost" colorPalette="gray" mr="auto" onClick={close}>{t.cancel}</Button>
            {intake.closed.length > 0 && <Button type="button" variant="surface" colorPalette="green" data-start-all loading={busy === 'all'} onClick={() => void send('all', Object.fromEntries(intake.closed.map((key) => [key, { is_open: true }])), t.intake.started)}><CirclePlay /> {t.intake.startAll}</Button>}
            {opened.length > 1 && <Button type="button" variant="surface" colorPalette="red" data-stop-all onClick={() => (setPausing(opened), setFailure(''))}><CirclePause /> {t.intake.stopAll}</Button>}
          </>
        )
      }
    >
      <Stack gap="3" data-intake>
        {failure && <Failure>{failure}</Failure>}
        {pausing ? (
          <Stack gap="4">
            <Box>
              <Text fontWeight="600" mb="2">{t.intake.howLong}</Text>
              <Seg label={t.intake.howLong} value={String(minutes)} onChange={(v) => setMinutes(Number(v) as (typeof MINUTES)[number])} items={MINUTES.map((m) => ({ value: String(m), label: t.intake.spans[m] }))} />
            </Box>
            <Labeled label={t.intake.reasonRu} hint={t.intake.reasonHint}><Input size="lg" value={reasonRu} maxLength={REASON_MAX} data-reason-ru onChange={(e) => setReasonRu(e.target.value)} /></Labeled>
            <Labeled label={t.intake.reasonUz} hint={t.intake.reasonHint}><Input size="lg" value={reasonUz} maxLength={REASON_MAX} onChange={(e) => setReasonUz(e.target.value)} /></Labeled>
          </Stack>
        ) : (
          SERVICES.map((key) => {
            const s = state[key]
            const Icon = ICON[key]
            const reason = lang === 'ru' ? s.message_ru : s.message_uz
            return (
              <Flex key={key} data-service={key} data-open={s.is_open} align="center" gap="3" rowGap="2" wrap="wrap" p="3" rounded="l2" borderWidth="2px" borderColor={s.is_open ? 'gray.200' : 'red.300'} bg={s.is_open ? 'white' : 'red.50'}>
                <Center w="11" h="11" flex="none" rounded="l2" bg={s.is_open ? 'green.100' : 'red.100'} color={s.is_open ? 'green.700' : 'red.700'}><Icon size={22} /></Center>
                <Box flex="1" minW="170px">
                  <HStack gap="2" wrap="wrap">
                    <Text fontWeight="700" fontSize="lg" lineHeight="1.25">{t.intake.names[key]}</Text>
                    <Text fontSize="sm" fontWeight="700" color={s.is_open ? 'green.700' : 'red.700'}>{s.is_open ? t.intake.open : t.intake.closed}</Text>
                  </HStack>
                  {!s.is_open && <Text fontSize="sm" color="gray.700" lineHeight="1.35"><ClosedLine s={s} /></Text>}
                  {!s.is_open && reason && <Text fontSize="sm" color="gray.600" lineHeight="1.35">«{reason}»</Text>}
                </Box>
                {s.is_open ? (
                  <Button type="button" variant="surface" colorPalette="red" data-stop onClick={() => (setPausing([key]), setFailure(''))}><CirclePause /> {t.intake.stop}</Button>
                ) : (
                  <Button type="button" colorPalette="green" data-start loading={busy === key} onClick={() => void send(key, { [key]: { is_open: true } }, t.intake.started)}><CirclePlay /> {t.intake.start}</Button>
                )}
              </Flex>
            )
          })
        )}
      </Stack>
    </Modal>
  )
}
