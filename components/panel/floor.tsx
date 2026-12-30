'use client'

import { useEffect, useMemo, useState } from 'react'
import { Box, Button, Flex, Grid, HStack, Input, Link, Stack, Text, Textarea } from '@chakra-ui/react'
import { Armchair, CalendarPlus, DoorOpen, LayoutGrid, Phone, StickyNote, TriangleAlert, UserCheck, Users } from 'lucide-react'
import { ApiError, cafeIso, errorText, formatMoment, pages, query, rows } from '@/lib/api'
import type { Locale } from '@/lib/i18n'
import { isTable, toHall, type Hall, type PlanItem } from '@/lib/plan'
import { HallCanvas } from '../hall/HallCanvas'
import { HeadCount, People, Stay } from './headcount'
import { bookingGuest, cafeDay, guestPhone, LONG_STAY, prettyPhone, stayMinutes, telHref, useLoad, usePanel, type StaffReservation } from './core'
import { pollEvery } from './live'
import type { PanelText } from './text'
import { Await, BookedBy, BookingMark, Card, Empty, Failure, Labeled, Mark, Modal, PhoneField, Pick, Seg, Tap } from './ui'

/** Что сейчас со столом: кто сидит, какая бронь скоро и что ещё записано на сегодня. */
type TableState = { seated?: StaffReservation; soon?: StaffReservation; today: StaffReservation[] }
const FREE: TableState = { today: [] }
/** Бронь считается «скорой» за два часа до времени и ещё полчаса после: гость мог опоздать. */
const SOON_MS = 2 * 3_600_000
const LATE_MS = 30 * 60_000
const tableOf = (r: StaffReservation) => r.table_id ?? r.table?.id ?? null
const dayOf = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date(iso))
/** «Занят с 18:40». Если время посадки не записано — так и пишем, время брони сбивало бы с толку. */
const sinceOf = (r: StaffReservation, t: PanelText, lang: Locale) => (r.seated_at ? t.floor.since(formatMoment(r.seated_at, lang, false)) : t.floor.busy)
const byLabel = (a: PlanItem, b: PlanItem) => (a.label ?? '').localeCompare(b.label ?? '', 'ru', { numeric: true })

/** Зал глазами оператора: какие столы свободны, заняты или скоро понадобятся. По нажатию стол можно занять, забронировать, освободить. */
export function Floor() {
  const { t, lang, call, version, live } = usePanel()
  const halls = useLoad(async () => {
    const list = await call<unknown>('/staff/halls')
    return (Array.isArray(list) ? list : rows<unknown>(list)).map((h) => toHall(h as Parameters<typeof toHall>[0])).filter((h) => h.items.some(isTable))
  }, 'floor-halls')
  const today = cafeDay()
  // Со вчерашнего дня: гость мог сесть вечером и остаться после полуночи.
  const bookings = useLoad(async () => {
    const out: StaffReservation[] = []
    for (let page = 1; page <= 20; page++) {
      const data = await call<unknown>('/reservations' + query({ status: 'seated,confirmed,pending', from: cafeDay(-1), to: today, page }))
      out.push(...rows<StaffReservation>(data))
      if (page >= pages(data).total) break
    }
    return out
  }, `floor-bookings#${today}#${version}`, pollEvery(live))
  const [hallId, setHallId] = useState(0)
  const [look, setLook] = useState<'3d' | 'top'>('3d')
  const [picked, setPicked] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])

  const states = useMemo(() => {
    const map = new Map<number, TableState>()
    for (const r of bookings.data ?? []) {
      const id = tableOf(r)
      if (!id) continue
      const s = map.get(id) ?? { today: [] }
      const at = Date.parse(r.reserved_at)
      if (r.status === 'seated') s.seated = r
      else if (dayOf(r.reserved_at) === today) {
        s.today.push(r)
        if (at > now - LATE_MS && at < now + SOON_MS && (!s.soon || at < Date.parse(s.soon.reserved_at))) s.soon = r
      }
      map.set(id, s)
    }
    for (const s of map.values()) s.today.sort((a, b) => a.reserved_at.localeCompare(b.reserved_at))
    return map
  }, [bookings.data, now, today])

  const hall = halls.data?.find((h) => h.id === hallId) ?? halls.data?.[0]
  const tables = useMemo(() => (hall?.items.filter(isTable) ?? []).sort(byLabel), [hall])
  const stateOf = (x: PlanItem) => (x.id ? states.get(x.id) : undefined) ?? FREE
  const keys = (test: (s: TableState) => boolean) => new Set(tables.filter((x) => test(stateOf(x))).map((x) => x.key))
  const seated = keys((s) => Boolean(s.seated))
  const soon = keys((s) => !s.seated && Boolean(s.soon))
  const chosen = tables.find((x) => x.id === picked)
  const line = (s: TableState) =>
    s.seated ? sinceOf(s.seated, t, lang) : s.soon ? t.floor.soonAt(formatMoment(s.soon.reserved_at, lang, false)) : t.floor.free

  return (
    <Await error={halls.error || bookings.error} ready={Boolean(halls.data && bookings.data)} rows={2} height="220px" empty={halls.data?.length === 0 && <Empty icon={LayoutGrid} title={t.floor.noHalls}>{t.floor.noHallsHint}</Empty>}>
      {hall && (
        <Stack gap="4" data-floor>
          <Flex gap="3" wrap="wrap" align="center">
            {(halls.data?.length ?? 0) > 1 && <Seg label={t.sections.halls} value={String(hall.id)} onChange={(v) => setHallId(Number(v))} items={halls.data!.map((h) => ({ value: String(h.id), label: h.name }))} />}
            <Seg size="sm" label={t.floor.lookLabel} value={look} onChange={setLook} items={[{ value: '3d', label: t.floor.looks['3d'] }, { value: 'top', label: t.floor.looks.top }]} />
            <HStack ml={{ md: 'auto' }} gap="2" wrap="wrap">
              <Mark tone="green">{t.floor.legend.free}: {tables.length - seated.size - soon.size}</Mark>
              <Mark tone="yellow">{t.floor.legend.soon}: {soon.size}</Mark>
              <Mark tone="red">{t.floor.legend.seated}: {seated.size}</Mark>
            </HStack>
          </Flex>
          <Card p="0" overflow="hidden">
            <Box w="100%" h={{ base: '300px', md: '440px' }} css={{ background: 'radial-gradient(120% 90% at 50% 0%, #ffffff 0%, #e4f2f6 55%, #cfe6ec 100%)' }}>
              <HallCanvas key={hall.id} hall={hall} mode="pick" view={look} look={{ selected: chosen?.key ?? null, seated, soon }} canPick={isTable} onPick={(x) => x?.id && setPicked(x.id)} label={t.hall.plan(hall.name)} />
            </Box>
            <Text px="4" py="2.5" color="gray.600" fontSize="sm">{t.floor.planHint}</Text>
          </Card>
          <Grid templateColumns="repeat(auto-fill, minmax(min(100%, 190px), 1fr))" gap="3">
            {tables.map((x) => {
              const s = stateOf(x)
              const tone = s.seated ? 'red' : s.soon ? 'yellow' : 'green'
              return (
                <Tap key={x.key} p="3" data-table={x.id} data-state={s.seated ? 'seated' : s.soon ? 'soon' : 'free'} onClick={() => x.id && setPicked(x.id)} colorPalette={tone} borderLeftWidth="5px" borderLeftColor="colorPalette.solid">
                  <HStack justify="space-between" gap="2">
                    <Text fontWeight="700" fontSize="lg">{t.floor.table(x.label ?? '')}</Text>
                    <HStack gap="1" color="gray.600" fontSize="sm"><Users size={15} /> {x.seats ?? '—'}</HStack>
                  </HStack>
                  <Text fontWeight="600" color="colorPalette.fg">{line(s)}</Text>
                  {s.seated && <Sat r={s.seated} now={now} />}
                  {(s.seated ?? s.soon) && <Text color="gray.600" fontSize="sm" truncate>{bookingGuest((s.seated ?? s.soon)!, t.floor.guest)}</Text>}
                </Tap>
              )
            })}
          </Grid>
          {chosen && <TableDialog key={chosen.key} hall={hall} table={chosen} state={stateOf(chosen)} onClose={() => setPicked(null)} />}
        </Stack>
      )}
    </Await>
  )
}

/** Сколько уже сидят, строкой на карточке стола. Дольше трёх часов — заметная метка: стол могли забыть освободить. */
function Sat({ r, now }: { r: StaffReservation; now: number }) {
  const { t } = usePanel()
  const m = stayMinutes(r, now)
  if (m !== null && m >= LONG_STAY) return <Box my="1" data-sat={m}><Mark tone="yellow" icon={TriangleAlert}>{t.stay.time(m)}</Mark></Box>
  return <Text fontWeight="600" fontSize="sm" color="gray.700" data-sat={m ?? 'unknown'}>{m === null ? t.stay.unknown : t.stay.time(m)}</Text>
}

/** Время для брони по телефону: каждые полчаса с 07:00 до 23:30, сегодня — только то, что ещё впереди. */
function slots(day: string) {
  const out: string[] = []
  for (let m = 7 * 60; m <= 23 * 60 + 30; m += 30) {
    const time = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
    if (Date.parse(cafeIso(day, time)) > Date.now() + 5 * 60_000) out.push(time)
  }
  return out
}

function TableDialog({ hall, table, state, onClose }: { hall: Hall; table: PlanItem; state: TableState; onClose: () => void }) {
  const { t, lang, call, say, refresh } = usePanel()
  const label = table.label ?? ''
  const [busy, setBusy] = useState('')
  const [failure, setFailure] = useState('')
  // Сервер ответил «на это время есть бронь»: показываем причину и даём занять всё равно.
  const [clash, setClash] = useState<{ text: string; again: () => void } | null>(null)
  const [form, setForm] = useState(false)
  // Спрашиваем, сколько пришло: 'now' — гость без брони, бронь — гость по брони, сидящий — поправить число.
  const [ask, setAsk] = useState<'now' | StaffReservation | null>(null)
  const [day, setDay] = useState(() => cafeDay())
  const times = useMemo(() => slots(day), [day])
  const [time, setTime] = useState('')
  const [guests, setGuests] = useState(String(table.seats ?? 2))
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [note, setNote] = useState('')
  const at = times.includes(time) ? time : (times[0] ?? '')

  const run = async (what: string, send: (force: boolean) => Promise<unknown>, done: string, close?: () => void, force = false) => {
    setBusy(what)
    setFailure('')
    setClash(null)
    try {
      await send(force)
      say(done)
      close?.()
    } catch (err) {
      const code = err instanceof ApiError && err.status === 409 ? err.code : ''
      if (code === 'TableBooked') {
        const when = (err as ApiError).message.match(/\d{1,2}:\d{2}/)?.[0]
        setClash({ text: lang === 'uz' && (err as ApiError).message ? (err as ApiError).message : `${t.floor.errBooked}${when ? ` (${when})` : ''}`, again: () => void run(what, send, done, close, true) })
      } else setFailure(code === 'TableSeated' ? t.floor.errSeated : errorText(err, lang))
    } finally {
      setBusy('')
      refresh()
    }
  }
  const seatNow = (n: number, close: () => void) => run('seat', (force) => call('/reservations/staff', { method: 'POST', body: { table_id: table.id, guests: n, ...(force ? { force: true } : {}) } }), t.floor.seatedDone(label), close)
  const book = (close: () => void) =>
    run(
      'book',
      (force) =>
        call('/reservations/staff', {
          method: 'POST',
          body: {
            table_id: table.id,
            reserved_at: cafeIso(day, at),
            guests: Math.min(50, Math.max(1, Number(guests) || 1)),
            ...(name.trim().length >= 2 ? { full_name: name.trim() } : {}),
            ...(phone.length === 9 ? { phone: `+998${phone}` } : {}),
            ...(note.trim() ? { staff_note: note.trim() } : {}),
            ...(force ? { force: true } : {}),
          },
        }),
      t.floor.booked,
      close,
    )
  const count = (n: number, close: () => void) => {
    if (ask === 'now') return void seatNow(n, close)
    if (!ask) return
    if (ask.status === 'seated') void run('came', () => call(`/reservations/${ask.id}`, { method: 'PATCH', body: { guests_came: n } }), t.saved, () => setAsk(null))
    else void setStatus(ask, 'seated', t.floor.seatedDone(label), close, n)
  }
  const setStatus = (r: StaffReservation, status: 'seated' | 'completed', done: string, close?: () => void, came?: number) =>
    run(`${status}${r.id}`, (force) => call(`/reservations/${r.id}`, { method: 'PATCH', body: { status, ...(came ? { guests_came: came } : {}), ...(force ? { force: true } : {}) } }), done, close)

  const sits = state.seated
  const who = (r: StaffReservation) => bookingGuest(r, t.floor.guest)
  return (
    <Modal
      icon={Armchair}
      tone={sits ? 'red' : 'brand'}
      title={`${hall.name} · ${t.floor.table(label)}`}
      hint={form ? t.floor.bookHint : `${t.floor.seats(table.seats ?? 0)} · ${sits ? sinceOf(sits, t, lang) : state.soon ? t.floor.soonAt(formatMoment(state.soon.reserved_at, lang, false)) : t.floor.free}`}
      onClose={onClose}
      onSubmit={form ? (close) => at && void book(close) : undefined}
      footer={(close) =>
        ask ? (
          <Button type="button" variant="ghost" colorPalette="gray" mr="auto" data-ask-back disabled={Boolean(busy)} onClick={() => (setAsk(null), setClash(null), setFailure(''))}>{t.cancel}</Button>
        ) : sits ? (
          <>
            <Button type="button" variant="ghost" colorPalette="gray" mr="auto" onClick={close}>{t.cancel}</Button>
            <Button type="button" size="lg" colorPalette="green" data-free loading={busy === `completed${sits.id}`} onClick={() => void setStatus(sits, 'completed', t.floor.freed(label), close)}><DoorOpen /> {t.bookingAct.completed}</Button>
          </>
        ) : form ? (
          <>
            <Button type="button" variant="ghost" colorPalette="gray" mr="auto" onClick={() => (setForm(false), setClash(null), setFailure(''))}>{t.cancel}</Button>
            <Button type="submit" size="lg" data-book-send loading={busy === 'book'} disabled={!at}><CalendarPlus /> {t.floor.book}</Button>
          </>
        ) : (
          <>
            <Button type="button" variant="ghost" colorPalette="gray" mr="auto" onClick={close}>{t.cancel}</Button>
            <Button type="button" size="lg" variant="surface" data-book onClick={() => (setForm(true), setClash(null), setFailure(''))}><CalendarPlus /> {t.floor.book}</Button>
            <Button type="button" size="lg" data-seat onClick={() => (setAsk('now'), setClash(null), setFailure(''))}><UserCheck /> {t.floor.seatNow}</Button>
          </>
        )
      }
    >
      {(close) => (
      <Stack gap="4">
        {failure && <Failure>{failure}</Failure>}
        {clash && (
          <Flex data-clash align="center" gap="3" wrap="wrap" px="4" py="3" rounded="l2" bg="yellow.100" color="yellow.900">
            <Box flex="none"><TriangleAlert size={20} /></Box>
            <Text flex="1" minW="180px" fontWeight="600">{clash.text}</Text>
            <Button type="button" size="sm" colorPalette="yellow" variant="solid" data-force onClick={clash.again}>{t.floor.force}</Button>
          </Flex>
        )}
        {ask ? (
          <Stack gap="3">
            <Box>
              <Text fontWeight="700" fontSize="lg">{t.came.ask}</Text>
              {ask !== 'now' && <Text color="gray.600">{who(ask)} · {ask.guests_came != null ? t.came.now(ask.guests_came) : ask.status === 'confirmed' ? t.came.booked(ask.guests) : t.came.unknown}</Text>}
            </Box>
            <HeadCount busy={Boolean(busy)} onPick={(n) => count(n, close)} />
          </Stack>
        ) : sits ? (
          <Stack gap="2" px="4" py="3" rounded="l2" bg="red.50">
            <Text fontWeight="700" fontSize="lg">{who(sits)}</Text>
            <Flex wrap="wrap" gap="4" rowGap="1" fontWeight="600" color="gray.700">
              <People r={sits} onEdit={() => (setAsk(sits), setClash(null), setFailure(''))} />
              {guestPhone(sits) && <Link href={telHref(guestPhone(sits))} color="brand.700"><Phone size={14} /> {prettyPhone(guestPhone(sits))}</Link>}
            </Flex>
            <Stay r={sits} />
            <BookedBy r={sits} />
            {sits.staff_note && <HStack align="start" gap="2" color="gray.700"><Box mt="0.5" flex="none"><StickyNote size={15} /></Box> {sits.staff_note}</HStack>}
            <Text color="gray.600" fontSize="sm">{t.floor.freeHint}</Text>
          </Stack>
        ) : form ? (
          <Stack gap="4">
            <Text fontWeight="700">{t.floor.bookTitle}</Text>
            <Grid templateColumns={{ base: 'minmax(0, 1fr)', md: 'repeat(3, minmax(0, 1fr))' }} gap="3">
              <Labeled label={t.floor.day}><Input size="lg" type="date" value={day} min={cafeDay()} max={cafeDay(30)} onChange={(e) => e.target.value && setDay(e.target.value)} /></Labeled>
              <Labeled label={t.floor.time} error={!times.length && t.floor.noSlots}><Pick label={t.floor.time} value={at} onChange={setTime} options={times.length ? times.map((x): [string, string] => [x, x]) : [['', '—']]} /></Labeled>
              <Labeled label={t.guests}><Input size="lg" inputMode="numeric" value={guests} onChange={(e) => setGuests(e.target.value.replace(/\D/g, '').slice(0, 2))} /></Labeled>
            </Grid>
            <Grid templateColumns={{ base: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' }} gap="3">
              <Labeled label={t.floor.guestName} hint={t.floor.optional}><Input size="lg" value={name} maxLength={150} data-autofocus onChange={(e) => setName(e.target.value)} /></Labeled>
              <Labeled label={t.phone} hint={t.floor.optional}><PhoneField value={phone} onChange={setPhone} /></Labeled>
            </Grid>
            <Labeled label={t.note}><Textarea rows={2} autoresize value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></Labeled>
          </Stack>
        ) : (
          <Text color="gray.600">{t.floor.seatNowHint}</Text>
        )}
        {!form && !ask && state.today.length > 0 && (
          <Stack gap="2">
            <Text fontWeight="700">{t.floor.todayList}</Text>
            {state.today.map((r) => (
              <Flex key={r.id} data-today={r.id} align="center" gap="3" wrap="wrap" px="3" py="2" rounded="l2" bg="gray.50">
                <Text fontWeight="700" fontVariantNumeric="tabular-nums">{formatMoment(r.reserved_at, lang, false)}</Text>
                <Box flex="1" minW="120px">
                  <Text fontWeight="600" lineHeight="1.25">{who(r)} · {t.people(r.guests)}</Text>
                  {guestPhone(r) && <Link href={telHref(guestPhone(r))} color="brand.700" fontSize="sm">{prettyPhone(guestPhone(r))}</Link>}
                  <BookedBy r={r} mt="1" />
                </Box>
                {r.status === 'confirmed' && !sits ? (
                  <Button type="button" size="sm" colorPalette="green" data-arrived onClick={() => (setAsk(r), setClash(null), setFailure(''))}><UserCheck /> {t.bookingAct.seated}</Button>
                ) : (
                  <BookingMark status={r.status} />
                )}
              </Flex>
            ))}
          </Stack>
        )}
      </Stack>
      )}
    </Modal>
  )
}
