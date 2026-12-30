'use client'

import { useEffect, useRef, useState } from 'react'
import { Box, Button, Center, Flex, Grid, Heading, HStack, Input, Link, Spinner, Stack, Text, Textarea } from '@chakra-ui/react'
import { Armchair, Ban, CalendarCheck, CalendarX, Check, DoorOpen, Hourglass, Layers, LayoutGrid, List, ListChecks, MessageSquare, Pencil, Phone, ReceiptText, StickyNote, UserCheck, UserX } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { ApiError, errorText, formatMoment, pages, query, rows, type ReservationStatus } from '@/lib/api'
import { normalize } from '@/lib/format'
import { isTable, toHall, type Hall } from '@/lib/plan'
import { HallCanvas } from '../hall/HallCanvas'
import { BOOKINGS_AT_ONCE, bookingGuest, cafeDay, guestName, guestPhone, prettyPhone, searchTerm, telHref, useLoad, usePanel, WORK_STATUSES, type StaffReservation } from './core'
import { Floor } from './floor'
import { HeadCountDialog, People, Stay } from './headcount'
import { pollEvery } from './live'
import { Await, BookedBy, BookingMark, Card, Chips, Confirm, Empty, Labeled, Modal, Period, SearchField, Seg } from './ui'

type Change = { status?: ReservationStatus; table_label?: string; table_id?: number | null; staff_note?: string; guests_came?: number }
type Filter = 'work' | 'pending' | 'confirmed' | 'seated' | 'past' | 'all'
const STATUS: Record<Filter, string> = { work: WORK_STATUSES, pending: 'pending', confirmed: 'confirmed', seated: 'seated', past: 'completed,no_show,cancelled', all: '' }
const VIEW_KEY = 'mondi-panel-bookings-view'

/** Брони списком или на плане зала: на плане видно, какие столы свободны, и стол занимают одним нажатием. */
export function Bookings() {
  const { t } = usePanel()
  const [view, setView] = useState<'list' | 'floor'>(() => {
    try {
      return localStorage.getItem(VIEW_KEY) === 'floor' ? 'floor' : 'list'
    } catch {
      return 'list'
    }
  })
  const pick = (v: 'list' | 'floor') => {
    setView(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      /* приватный режим */
    }
  }
  return (
    <Stack gap="4">
      <Seg label={t.sections.bookings} value={view} onChange={pick} items={[{ value: 'list', label: t.views.list, icon: List }, { value: 'floor', label: t.views.floor, icon: LayoutGrid }]} />
      {view === 'floor' ? <Floor /> : <BookingList />}
    </Stack>
  )
}

function BookingList() {
  const { t, lang, call, say, refresh, version, openOrder, live } = usePanel()
  const [filter, setFilter] = useState<Filter>('work')
  const [range, setRange] = useState(() => ({ from: cafeDay(), to: '' }))
  const [q, setQ] = useState('')
  const [part, setPart] = useState(1)
  const [seating, setSeating] = useState<{ booking: StaffReservation; confirm: boolean } | null>(null)
  const [counting, setCounting] = useState<StaffReservation | null>(null)
  const [cancelling, setCancelling] = useState<StaffReservation | null>(null)
  const path = '/reservations' + query({ status: STATUS[filter], ...range, page: 1, limit: BOOKINGS_AT_ONCE })
  // Без страниц: текущие брони нужны все сразу, а история догружается сама, когда список долистали до конца.
  const depth = filter === 'past' || filter === 'all' ? (searchTerm(q) ? Math.max(5, part) : part) : 5
  const { data, error, busy } = useLoad<unknown>(
    async () => {
      const first = await call<unknown>(path)
      const all = rows<StaffReservation>(first)
      for (let page = 2; page <= Math.min(depth, pages(first).total); page++)
        all.push(...rows<StaffReservation>(await call<unknown>('/reservations' + query({ status: STATUS[filter], ...range, page, limit: BOOKINGS_AT_ONCE }))))
      // Пока грузили, бронь могла переехать на соседнюю страницу.
      return { data: [...new Map(all.map((r) => [r.id, r])).values()], total_pages: pages(first).total }
    },
    `${path}#${depth}#${version}`,
    pollEvery(live),
  )
  const more = Boolean(data) && pages(data).total > depth

  const term = normalize(searchTerm(q))
  const list = rows<StaffReservation>(data)
    .filter((r) => !term || normalize(`${guestName(r)} ${guestPhone(r)} ${r.table_label ?? ''} ${r.id}`).includes(term))
    .sort((a, b) => a.reserved_at.localeCompare(b.reserved_at))
  // Дни подряд: «сегодня», «завтра», дальше — дата.
  const days = new Map<string, StaffReservation[]>()
  for (const r of list) {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date(r.reserved_at))
    days.set(day, [...(days.get(day) ?? []), r])
  }
  const dayName = (day: string) => (day === cafeDay() ? t.today : day === cafeDay(1) ? t.tomorrow : formatMoment(`${day}T12:00:00+05:00`, lang).split(',')[0])

  const patch = async (r: StaffReservation, body: Change) => {
    try {
      await call(`/reservations/${r.id}`, { method: 'PATCH', body })
      say(t.saved)
      return true
    } catch (err) {
      const code = err instanceof ApiError && err.status === 409 ? err.code : ''
      say(code === 'TableSeated' ? t.floor.errSeated : code === 'TableBooked' ? t.floor.errBooked : errorText(err, lang), true)
      return false
    } finally {
      refresh()
    }
  }

  return (
    <Stack gap="4">
      <Flex gap="3" wrap="wrap" align="center">
        <SearchField value={q} onChange={setQ} placeholder={t.search} busy={busy} />
        <Seg
          label={t.status}
          value={filter}
          onChange={(v) => (setFilter(v), setPart(1))}
          items={([['work', ListChecks], ['pending', Hourglass], ['confirmed', CalendarCheck], ['seated', Armchair], ['past', CalendarX], ['all', Layers]] as const).map(([value, icon]) => ({ value, icon, label: t.bookingFilters[value] }))}
        />
      </Flex>
      <Period
        value={range}
        onChange={(v) => (setRange(v), setPart(1))}
        presets={[{ label: t.upcoming, from: cafeDay(), to: '' }, { label: t.today, from: cafeDay(), to: cafeDay() }, { label: t.tomorrow, from: cafeDay(1), to: cafeDay(1) }, { label: t.week, from: cafeDay(), to: cafeDay(6) }, { label: t.anyDate, from: '', to: '' }]}
      />
      <Await error={error} ready={Boolean(data)} rows={3} height="160px" empty={!list.length && <Empty icon={CalendarX} title={t.nothing} />}>
        {[...days].map(([day, group]) => (
          <Stack key={day} as="section" gap="3" pt="2">
            <HStack><Heading as="h2" size="lg">{dayName(day)}</Heading><Text color="gray.600">{t.people(group.reduce((n, r) => n + (r.guests_came ?? r.guests), 0))}</Text></HStack>
            <Grid templateColumns="repeat(auto-fill, minmax(min(100%, 340px), 1fr))" gap="4" alignItems="start">
              <AnimatePresence mode="popLayout" initial={false}>
                {group.map((r) => (
                  <motion.div key={r.id} layout initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.94 }} transition={{ type: 'spring', stiffness: 420, damping: 36 }}>
                    <Booking booking={r} onSeat={(confirm) => setSeating({ booking: r, confirm })} onStatus={(status) => patch(r, { status })} onCount={() => setCounting(r)} onCancel={() => setCancelling(r)} onOrder={openOrder} />
                  </motion.div>
                ))}
              </AnimatePresence>
            </Grid>
          </Stack>
        ))}
      </Await>
      {more && <More key={depth} onSeen={() => setPart((x) => x + 1)} />}
      {seating && <SeatDialog {...seating} onClose={() => setSeating(null)} onSave={(body) => patch(seating.booking, body)} />}
      {counting && <HeadCountDialog booking={counting} onSave={(n) => patch(counting, { ...(counting.status === 'confirmed' ? { status: 'seated' as const } : {}), guests_came: n })} onClose={() => setCounting(null)} />}
      {cancelling && <Confirm icon={Ban} title={t.cancelBooking} hint={t.cancelBookingHint} yes={t.bookingAct.cancelled} onYes={() => patch(cancelling, { status: 'cancelled' })} onClose={() => setCancelling(null)} />}
    </Stack>
  )
}

/** Конец списка: показался на экране — просим следующую часть. */
function More({ onSeen }: { onSeen: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const seen = useRef(onSeen)
  useEffect(() => {
    seen.current = onSeen
  })
  useEffect(() => {
    const eye = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && seen.current(), { rootMargin: '400px' })
    if (box.current) eye.observe(box.current)
    return () => eye.disconnect()
  }, [])
  return <Center ref={box} py="4" data-more><Spinner color="brand.600" /></Center>
}

function Booking({ booking: r, onSeat, onStatus, onCount, onCancel, onOrder }: { booking: StaffReservation; onSeat: (confirm: boolean) => void; onStatus: (s: ReservationStatus) => Promise<boolean>; onCount: () => void; onCancel: () => void; onOrder: (id: number) => void }) {
  const { t, lang } = usePanel()
  const [busy, setBusy] = useState(false)
  const set = async (s: ReservationStatus) => {
    setBusy(true)
    await onStatus(s)
    setBusy(false)
  }
  const live = r.status === 'pending' || r.status === 'confirmed' || r.status === 'seated'
  return (
    <Card display="grid" gap="3" opacity={live ? 1 : 0.85}>
      <HStack gap="3" align="start">
        <Center flexDirection="column" px="3" py="2" rounded="l2" bg="brand.50" color="brand.800" flex="none"><Text fontSize="xl" fontWeight="700" lineHeight="1.1" fontVariantNumeric="tabular-nums">{formatMoment(r.reserved_at, lang, false)}</Text></Center>
        <Box flex="1" minW="0">
          <Text fontWeight="700" fontSize="lg" lineHeight="1.25">{bookingGuest(r, t.floor.guest)}</Text>
          {guestPhone(r) && <Link href={telHref(guestPhone(r))} color="brand.700" fontWeight="600"><Phone size={14} /> {prettyPhone(guestPhone(r))}</Link>}
        </Box>
      </HStack>
      <Flex wrap="wrap" align="center" gap="4" rowGap="1.5" fontWeight="600" color="gray.700">
        <People r={r} onEdit={onCount} />
        <HStack gap="1.5" color={r.table_label ? undefined : 'gray.500'}><Armchair size={17} /> {r.table_label || '—'}</HStack>
        <Box ml="auto"><BookingMark status={r.status} /></Box>
      </Flex>
      <Stay r={r} />
      <BookedBy r={r} />
      {r.comment && <HStack align="start" gap="2" px="3" py="2" rounded="l1" bg="warm.50" color="warm.800"><Box mt="0.5" flex="none"><MessageSquare size={15} /></Box> {r.comment}</HStack>}
      {r.staff_note && <HStack align="start" gap="2" color="gray.600"><Box mt="0.5" flex="none"><StickyNote size={15} /></Box> {r.staff_note}</HStack>}
      {r.order_id && <Button variant="surface" justifyContent="flex-start" onClick={() => onOrder(r.order_id!)}><ReceiptText /> {t.preorder} № {r.order_id}</Button>}
      {live && (
        // Две строки: сверху главное действие, снизу «изменить» и «отменить». Так ни одна кнопка не повисает одна на отдельной строке.
        <Stack gap="2" data-booking-actions>
          <Flex gap="2">
            {r.status === 'pending' ? (
              <Button flex="1" minW="0" onClick={() => onSeat(true)}><Check /> {t.bookingAct.confirmed}</Button>
            ) : r.status === 'seated' ? (
              // Гость сидит: остаётся только освободить стол, когда он уйдёт.
              <Button flex="1" minW="0" colorPalette="green" data-free loading={busy} onClick={() => set('completed')}><DoorOpen /> {t.bookingAct.completed}</Button>
            ) : (
              <>
                <Button flex="1.4 1 0" minW="0" px="3" colorPalette="green" data-arrived disabled={busy} onClick={onCount}><UserCheck /> {t.bookingAct.seated}</Button>
                <Button flex="1 1 0" minW="0" px="3" variant="surface" colorPalette="gray" disabled={busy} onClick={() => set('no_show')}><UserX /> {t.bookingAct.no_show}</Button>
              </>
            )}
          </Flex>
          <Flex gap="2">
            <Button flex="1 1 0" minW="0" size="sm" variant="surface" data-edit-booking onClick={() => onSeat(false)}><Pencil /> {t.editBooking}</Button>
            {r.status !== 'seated' && <Button flex="1 1 0" minW="0" size="sm" variant="surface" colorPalette="red" data-cancel-booking onClick={onCancel}><Ban /> {t.bookingAct.cancelled}</Button>}
          </Flex>
        </Stack>
      )}
    </Card>
  )
}

function SeatDialog({ booking: r, confirm, onClose, onSave }: { booking: StaffReservation; confirm: boolean; onClose: () => void; onSave: (body: Change) => Promise<boolean> }) {
  const { t, lang, call } = usePanel()
  const [table, setTable] = useState(r.table_label ?? '')
  // Стол с плана: undefined — не трогали, null — сняли, число — выбрали.
  const [tableId, setTableId] = useState<number | null | undefined>(undefined)
  const [note, setNote] = useState(r.staff_note ?? '')
  const [busy, setBusy] = useState(false)
  // Залы и занятые столы на время этой брони. Backend о залах не знает — плана в окне просто нет.
  const [halls, setHalls] = useState<Hall[]>([])
  const [taken, setTaken] = useState<Set<number>>(new Set())
  const [hallId, setHallId] = useState(0)
  useEffect(() => {
    let off = false
    Promise.all([call<unknown>('/staff/halls'), call<{ table_ids?: number[] }>('/halls/busy' + query({ at: r.reserved_at, except: r.id }))])
      .then(([list, state]) => {
        if (off || !Array.isArray(list)) return
        const all = list.map(toHall).filter((h) => h.items.some(isTable))
        setHalls(all)
        setTaken(new Set(state.table_ids ?? []))
        setHallId(all.find((h) => h.items.some((x) => x.id === r.table_id))?.id ?? all[0]?.id ?? 0)
      })
      .catch(() => {})
    return () => {
      off = true
    }
  }, [call, r.id, r.reserved_at, r.table_id])
  const hall = halls.find((h) => h.id === hallId)
  const chosenId = tableId === undefined ? (r.table_id ?? null) : tableId
  const fromPlan = tableId != null
  const body: Change = {
    ...(confirm ? { status: 'confirmed' as const } : {}),
    // Стол с плана: название брони сервер составит сам.
    ...(fromPlan ? { table_id: tableId } : {}),
    ...(!fromPlan && tableId === null && r.table_id ? { table_id: null } : {}),
    ...(!fromPlan && table.trim() !== (r.table_label ?? '') ? { table_label: table.trim() } : {}),
    ...(note.trim() !== (r.staff_note ?? '') ? { staff_note: note.trim() } : {}),
  }
  return (
    <Modal
      icon={Armchair}
      title={confirm ? t.seat : t.editBooking}
      hint={`${bookingGuest(r, t.floor.guest)} · ${formatMoment(r.reserved_at, lang)} · ${t.people(r.guests)}`}
      onClose={onClose}
      onSubmit={async (close) => {
        setBusy(true)
        if (await onSave(body)) close()
        setBusy(false)
      }}
      footer={(close) => (
        <>
          <Button type="button" variant="ghost" colorPalette="gray" mr="auto" onClick={close}>{t.cancel}</Button>
          <Button type="submit" size="lg" loading={busy} disabled={!Object.keys(body).length}><Check /> {confirm ? t.bookingAct.confirmed : t.save}</Button>
        </>
      )}
    >
      <Stack gap="4">
        <Labeled label={t.table}>
          <Input
            size="lg"
            data-autofocus
            value={table}
            placeholder={t.tablePh}
            maxLength={50}
            onChange={(e) => {
              setTable(e.target.value)
              // Название набрали руками — стол с плана больше не привязан.
              if (chosenId !== null) setTableId(null)
            }}
          />
        </Labeled>
        {hall ? (
          <Labeled label={t.hall.onPlan} hint={t.hall.busy}>
            {halls.length > 1 && <Seg size="sm" label={t.sections.halls} value={String(hall.id)} onChange={(v) => setHallId(Number(v))} items={halls.map((h) => ({ value: String(h.id), label: h.name }))} />}
            <Box w="100%" h={{ base: '240px', md: '280px' }} rounded="l2" overflow="hidden" borderWidth="1px" css={{ background: 'radial-gradient(120% 90% at 50% 0%, #ffffff 0%, #e4f2f6 55%, #cfe6ec 100%)' }}>
              <HallCanvas
                key={hall.id}
                hall={hall}
                mode="pick"
                view="3d"
                look={{ selected: hall.items.find((x) => x.id === chosenId)?.key ?? null, busy: new Set(hall.items.filter((x) => x.id && taken.has(x.id)).map((x) => x.key)) }}
                canPick={(x) => isTable(x) && !(x.id && taken.has(x.id))}
                onPick={(x) => {
                  if (!x?.id) return
                  setTableId(x.id)
                  setTable(`${hall.name} · ${x.label ?? ''}`)
                }}
                label={t.hall.plan(hall.name)}
              />
            </Box>
          </Labeled>
        ) : (
          <Chips options={Array.from({ length: 12 }, (_, i) => t.tableN(i + 1))} value={table} onPick={setTable} />
        )}
        <Labeled label={t.note}><Textarea rows={2} autoresize value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></Labeled>
        {confirm && <Text color="gray.600">{t.seatHint}</Text>}
      </Stack>
    </Modal>
  )
}
