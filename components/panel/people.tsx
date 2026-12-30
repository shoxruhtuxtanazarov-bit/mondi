'use client'

import { useState } from 'react'
import { Box, Button, Flex, Grid, HStack, Stack, Text } from '@chakra-ui/react'
import { Armchair, CalendarCheck, ChartColumn, Clock, MapPin, Phone, UserRound, Users, UserX, Wallet } from 'lucide-react'
import { ORDER_TYPE, pages, PAYMENT, query, formatMoment, type OrderType, type PaymentMethod } from '@/lib/api'
import { formatPrice } from '@/lib/format'
import { Bars, decimal, Delta, HourStrip, Lines, numberOf as n, shortDay, StatTile, Table } from './charts'
import { prettyPhone, searchTerm, useLater, useLoad, usePanel } from './core'
import { CustomerDrawer } from './customers'
import { Await, Card, Empty, Mark, Pager, SearchField, Seg, Tap, type Range } from './ui'

/* ---------- Гости: кто, что, как и откуда заказывал (ТЗ 10, B12) ---------- */

type Share = { key: string; orders?: number; revenue?: number }
type Place = { lat: number; lng: number; address: string | null; orders?: number; customers?: number; revenue?: number }
type Person = {
  customer_id: number | null; full_name: string | null; phone: string
  orders?: number; delivered?: number; cancelled?: number; spent?: number; average_check?: number
  types?: Partial<Record<OrderType, number>>; payment_method?: PaymentMethod | null; last_address?: string | null
  first_order_at?: string; last_order_at?: string; top_dishes?: Array<{ name: string; quantity: number }>
}
type CustomersData = { types?: Share[]; payments?: Share[]; places?: Place[]; records?: Person[]; pagination?: unknown }
type Sort = 'spent' | 'orders' | 'last'
const TYPES: OrderType[] = ['delivery', 'pickup', 'dine_in']
const PLACES_SHOWN = 6

export function CustomersReport({ range }: { range: Range }) {
  const { t, lang, call } = usePanel()
  const p = t.buyers
  const [type, setType] = useState<'all' | OrderType>('all')
  const [sort, setSort] = useState<Sort>('spent')
  const [text, setText] = useState('')
  const [page, setPage] = useState(1)
  const [allPlaces, setAllPlaces] = useState(false)
  const [opened, setOpened] = useState<Person | null>(null)
  const q = useLater(searchTerm(text))
  const path = '/staff/orders/analytics/customers' + query({ ...range, ...(type === 'all' ? {} : { type }), q, sort, page })
  const { data, error, busy } = useLoad(() => call<CustomersData>(path), path)
  const list = data?.records ?? []
  const places = data?.places ?? []
  const money = (v: unknown) => `${formatPrice(n(v))} ${t.currency}`
  const shares = (rows: Share[] | undefined, names: Record<string, string>) =>
    (rows ?? []).map((r) => ({ key: r.key, label: names[r.key] ?? r.key, value: n(r.orders), text: `${p.ordersN(n(r.orders))} · ${money(r.revenue)}` }))
  const reset = () => setPage(1)

  return (
    <Stack gap="5" data-people>
      <Flex gap="3" align="center" wrap="wrap" pt="2" borderTopWidth="1px" borderColor="gray.200">
        <Seg size="sm" label={t.analytics.filter} value={type} onChange={(v) => (setType(v), reset())} items={[{ value: 'all', label: t.analytics.allTypes }, ...TYPES.map((k) => ({ value: k, label: ORDER_TYPE[lang][k] }))]} />
      </Flex>
      <Await error={error} ready={Boolean(data)} rows={3} height="120px">
        <Stack gap="5" opacity={busy ? 0.6 : 1} transition="opacity .2s">
          <Grid templateColumns={{ base: 'minmax(0, 1fr)', lg: 'repeat(2, minmax(0, 1fr))' }} gap="5">
            <Card p={{ base: '4', md: '6' }} data-how="types">
              <HStack gap="2" fontWeight="700" fontSize="lg" mb="3"><Users size={20} /> {p.howOrder}</HStack>
              {data?.types?.length ? <Lines rows={shares(data.types, ORDER_TYPE[lang])} /> : <Text color="gray.600">{p.none}</Text>}
            </Card>
            <Card p={{ base: '4', md: '6' }} data-how="payments">
              <HStack gap="2" fontWeight="700" fontSize="lg" mb="3"><Wallet size={20} /> {p.howPay}</HStack>
              {data?.payments?.length ? <Lines rows={shares(data.payments, PAYMENT[lang])} /> : <Text color="gray.600">{p.none}</Text>}
            </Card>
          </Grid>

          <Card p={{ base: '4', md: '6' }} data-places>
            <HStack gap="2" fontWeight="700" fontSize="lg" mb="1"><MapPin size={20} /> {p.where}</HStack>
            <Text color="gray.600" fontSize="sm" mb="3">{p.whereHint}</Text>
            {places.length === 0 ? <Text color="gray.600">{p.noPlaces}</Text> : (
              <>
                <Table head={[p.place, p.orders, p.guests, `${t.analytics.revenue}, ${t.currency}`]} minW="460px">
                  {(allPlaces ? places : places.slice(0, PLACES_SHOWN)).map((x, i) => (
                    <tr key={`${x.lat}-${x.lng}-${i}`} data-place>
                      <td>
                        <Text as="span" color="gray.500" mr="2">{i + 1}.</Text>
                        <a href={`https://yandex.uz/maps/?pt=${x.lng},${x.lat}&z=16&l=map`} target="_blank" rel="noopener noreferrer" title={p.onMap} style={{ fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 3 }}>{x.address || p.noAddress}</a>
                      </td>
                      <td><b>{formatPrice(n(x.orders))}</b></td>
                      <td>{formatPrice(n(x.customers))}</td>
                      <td>{formatPrice(n(x.revenue))}</td>
                    </tr>
                  ))}
                </Table>
                {places.length > PLACES_SHOWN && <Button mt="3" size="sm" variant="surface" onClick={() => setAllPlaces(!allPlaces)}>{allPlaces ? p.less : p.allPlaces(places.length)}</Button>}
              </>
            )}
          </Card>

          <Box>
            <HStack gap="2" fontWeight="700" fontSize="lg" mb="1"><UserRound size={20} /> {p.who}</HStack>
            <Text color="gray.600" fontSize="sm" mb="3">{p.whoHint}</Text>
            <Flex gap="3" align="center" wrap="wrap" mb="4">
              <SearchField value={text} onChange={(v) => (setText(v), reset())} placeholder={p.search} busy={busy} />
              <Seg size="sm" label={p.sort} value={sort} onChange={(v) => (setSort(v), reset())} items={(['spent', 'orders', 'last'] as const).map((k) => ({ value: k, label: p.sorts[k] }))} />
              {pages(data).count !== null && <Text color="gray.600">{t.found(pages(data).count!)}</Text>}
            </Flex>
            {list.length === 0 ? <Empty icon={UserX} title={p.none} /> : (
              <Grid templateColumns="repeat(auto-fill, minmax(min(100%, 380px), 1fr))" gap="3" alignItems="start">
                {list.map((c, i) => {
                  const body = (
                    <Stack gap="2.5" textAlign="start">
                      <Flex gap="3" align="start" justify="space-between">
                        <Box minW="0">
                          <Text fontWeight="700" fontSize="lg" lineHeight="1.25" truncate>{c.full_name || t.noName}</Text>
                          <HStack gap="1.5" color="gray.600" fontVariantNumeric="tabular-nums"><Phone size={14} /> {prettyPhone(c.phone)}</HStack>
                        </Box>
                        <Box textAlign="end" flex="none">
                          <Text fontWeight="700" fontSize="lg" lineHeight="1.25" fontVariantNumeric="tabular-nums" data-spent>{formatPrice(n(c.spent))}</Text>
                          <Text color="gray.600" fontSize="sm">{t.currency}</Text>
                        </Box>
                      </Flex>
                      <Flex gap="2" wrap="wrap" fontSize="sm">
                        <Mark tone="brand">{p.ordersN(n(c.orders))}</Mark>
                        {n(c.cancelled) > 0 && <Mark tone="red">{p.cancelledN(n(c.cancelled))}</Mark>}
                        {n(c.average_check) > 0 && <Mark>{p.average}: {formatPrice(n(c.average_check))}</Mark>}
                        {c.payment_method && <Mark icon={Wallet}>{PAYMENT[lang][c.payment_method] ?? c.payment_method}</Mark>}
                      </Flex>
                      <Text color="gray.700" fontSize="sm">{TYPES.filter((k) => n(c.types?.[k]) > 0).map((k) => `${ORDER_TYPE[lang][k]}: ${n(c.types?.[k])}`).join(' · ')}</Text>
                      {Boolean(c.top_dishes?.length) && <Text fontSize="sm" data-dishes><Text as="span" color="gray.600">{p.dishes}: </Text>{c.top_dishes!.map((d) => `${d.name} × ${d.quantity}`).join(', ')}</Text>}
                      {c.last_address && <HStack gap="1.5" align="start" fontSize="sm" color="gray.700"><Box mt="0.5" flex="none"><MapPin size={14} /></Box> {c.last_address}</HStack>}
                      {c.last_order_at && <HStack gap="1.5" fontSize="sm" color="gray.600"><Clock size={14} /> {p.last}: {formatMoment(c.last_order_at, lang, true)}</HStack>}
                    </Stack>
                  )
                  // Гость без записи в базе (заказ без входа): открывать нечего, карточка остаётся просто карточкой.
                  return c.customer_id ? <Tap key={`${c.customer_id}-${i}`} type="button" data-person onClick={() => setOpened(c)}>{body}</Tap> : <Card key={`${c.phone}-${i}`} data-person>{body}</Card>
                })}
              </Grid>
            )}
            <Pager page={page} total={pages(data).total} onPage={setPage} />
          </Box>
        </Stack>
      </Await>
      {opened?.customer_id && <CustomerDrawer key={opened.customer_id} customer={{ id: opened.customer_id, phone: opened.phone, full_name: opened.full_name }} canBlock={false} onClose={() => setOpened(null)} onBlock={() => {}} />}
    </Stack>
  )
}

/* ---------- Пришли в кафе: сколько гостей было в зале (ТЗ 10, B13) ---------- */

type Came = { parties?: number; guests?: number; booking?: number; booking_guests?: number; walk_in?: number; walk_in_guests?: number; no_show?: number; estimated?: number }
type GuestsData = {
  summary?: Came & { average_guests_per_day?: number; best_day?: { date: string; guests: number } | null }
  previous?: Came
  daily?: Array<Came & { date: string; pickup_orders?: number; dine_in_orders?: number }>
  hours?: Array<{ hour: number; parties?: number; guests?: number }>
  /** Сколько сидят за столом. skipped — меньше 5 минут или больше 6 часов: в среднее не входят. unknown — старые записи без времени. */
  stay?: { average_minutes: number | null; counted?: number; skipped?: number; unknown?: number; tables?: Array<{ table_id: number; label: string; hall_name: string; parties: number; average_minutes: number }> }
}
const DAYS_SHOWN = 10
const TABLES_SHOWN = 10

export function ArrivalsReport({ range }: { range: Range }) {
  const { t, lang, call } = usePanel()
  const a = t.arrivals
  const [allDays, setAllDays] = useState(false)
  const [allTables, setAllTables] = useState(false)
  const path = '/staff/orders/analytics/guests' + query(range)
  const { data, error, busy } = useLoad(() => call<GuestsData>(path), path)
  const now = data?.summary ?? {}
  const was = data?.previous
  const days = data?.daily ?? []
  const stay = data?.stay
  const stays = stay?.tables ?? []
  // В таблице свежие дни сверху; график идёт слева направо, как календарь.
  const table = [...days].reverse()
  return (
    <Stack gap="5" data-arrivals>
      <Text color="gray.600" fontSize="sm" pt="2" borderTopWidth="1px" borderColor="gray.200">{a.source}</Text>
      <Await error={error} ready={Boolean(data)} rows={3} height="120px">
        <Stack gap="5" opacity={busy ? 0.6 : 1} transition="opacity .2s">
          <Grid templateColumns={{ base: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(5, minmax(0, 1fr))' }} gap="3">
            <StatTile data-tile="guests" label={a.guests} value={`${n(now.estimated) ? '≈ ' : ''}${formatPrice(n(now.guests))}`} delta={<Delta now={n(now.guests)} before={was?.guests} />}
              hint={n(now.average_guests_per_day) ? a.perDay(decimal(n(now.average_guests_per_day), lang)) : undefined} />
            <StatTile data-tile="parties" label={a.parties} value={formatPrice(n(now.parties))} delta={<Delta now={n(now.parties)} before={was?.parties} />} />
            <StatTile data-tile="booking" label={a.booking} value={formatPrice(n(now.booking_guests))} delta={<Delta now={n(now.booking_guests)} before={was?.booking_guests} />} hint={a.tables(n(now.booking))} />
            <StatTile data-tile="walk_in" label={a.walkIn} value={formatPrice(n(now.walk_in_guests))} delta={<Delta now={n(now.walk_in_guests)} before={was?.walk_in_guests} />} hint={a.tables(n(now.walk_in))} />
            <StatTile data-tile="no_show" label={a.noShow} value={formatPrice(n(now.no_show))} delta={<Delta good="down" now={n(now.no_show)} before={was?.no_show} />} />
          </Grid>
          {n(now.estimated) > 0 && <Text color="gray.600" fontSize="sm" data-estimated>{a.estimated(n(now.estimated))}</Text>}

          {days.length > 1 && (
            <Card p={{ base: '4', md: '6' }} data-daily>
              <HStack gap="2" fontWeight="700" fontSize="lg" mb={now.best_day ? '1' : '3'}><ChartColumn size={20} /> {a.daily}</HStack>
              {now.best_day && <Text color="gray.600" fontSize="sm" mb="3" data-best>{a.best(shortDay(now.best_day.date), now.best_day.guests)}</Text>}
              <Bars label={a.daily} rows={days.map((d) => ({ key: d.date, axis: shortDay(d.date), value: n(d.guests), title: `${shortDay(d.date)} · ${a.people(n(d.guests))}`, note: a.dayNote(n(d.parties), n(d.booking_guests), n(d.walk_in_guests)) }))} />
            </Card>
          )}

          <Card p={{ base: '4', md: '6' }} data-hours-card>
            <HStack gap="2" fontWeight="700" fontSize="lg" mb="1"><Clock size={20} /> {a.when}</HStack>
            <Text color="gray.600" fontSize="sm" mb="3">{a.whenHint}</Text>
            <HourStrip label={a.when} rows={(data?.hours ?? []).map((h) => ({ hour: h.hour, value: n(h.guests) }))} unit={a.people} />
          </Card>

          {stay && (
            <Card p={{ base: '4', md: '6' }} data-stay-card>
              <HStack gap="2" fontWeight="700" fontSize="lg" mb="1"><Armchair size={20} /> {t.stay.title}</HStack>
              <Text color="gray.600" fontSize="sm" mb="3">{t.stay.hint}</Text>
              {stay.average_minutes === null ? <Text color="gray.600" data-stay-none>{t.stay.none}</Text> : (
                <>
                  <Text fontSize="3xl" fontWeight="700" lineHeight="1.2" data-stay-average>{t.stay.time(stay.average_minutes)}</Text>
                  <Text color="gray.600" mb="4">{t.stay.average(n(stay.counted))}</Text>
                  <Table head={[t.stay.table, t.stay.times, t.stay.mean]} minW="320px">
                    {(allTables ? stays : stays.slice(0, TABLES_SHOWN)).map((x) => (
                      <tr key={x.table_id} data-stay-table={x.table_id}>
                        <td><Text as="span" fontWeight="600">{t.floor.table(x.label)}</Text> <Text as="span" color="gray.600" fontSize="sm">· {x.hall_name}</Text></td>
                        <td>{n(x.parties)}</td>
                        <td><b>{t.stay.time(n(x.average_minutes))}</b></td>
                      </tr>
                    ))}
                  </Table>
                  {stays.length > TABLES_SHOWN && <Button mt="3" size="sm" variant="surface" data-all-tables onClick={() => setAllTables(!allTables)}><Armchair /> {allTables ? a.less : t.stay.all(stays.length)}</Button>}
                </>
              )}
              {n(stay.skipped) + n(stay.unknown) > 0 && <Text color="gray.600" fontSize="sm" mt="3" data-stay-left>{[n(stay.unknown) > 0 && t.stay.left(n(stay.unknown)), n(stay.skipped) > 0 && t.stay.skipped(n(stay.skipped))].filter(Boolean).join(' ')}</Text>}
            </Card>
          )}

          <Card p={{ base: '4', md: '6' }} data-days>
            <HStack gap="2" fontWeight="700" fontSize="lg" mb="1"><CalendarCheck size={20} /> {a.byDay}</HStack>
            <Text color="gray.600" fontSize="sm" mb="3">{a.ordersHint}</Text>
            <Table head={[a.day, a.guests, a.parties, a.booking, a.walkIn, a.noShow, a.pickup, a.dineIn]} minW="720px">
              {(allDays ? table : table.slice(0, DAYS_SHOWN)).map((d) => (
                <tr key={d.date} data-day={d.date} style={{ opacity: n(d.parties) || n(d.no_show) ? 1 : 0.55 }}>
                  <td><Text fontWeight="600">{shortDay(d.date)}</Text></td>
                  <td><b>{n(d.estimated) ? '≈ ' : ''}{n(d.guests)}</b></td>
                  <td>{n(d.parties)}</td>
                  <td>{n(d.booking) ? <>{n(d.booking_guests)} <Text as="span" color="gray.600" fontSize="sm">· {a.tables(n(d.booking))}</Text></> : '0'}</td>
                  <td>{n(d.walk_in) ? <>{n(d.walk_in_guests)} <Text as="span" color="gray.600" fontSize="sm">· {a.tables(n(d.walk_in))}</Text></> : '0'}</td>
                  <td>{n(d.no_show) > 0 ? <Mark tone="yellow" icon={UserX}>{n(d.no_show)}</Mark> : '0'}</td>
                  <td>{n(d.pickup_orders)}</td>
                  <td>{n(d.dine_in_orders)}</td>
                </tr>
              ))}
            </Table>
            {table.length > DAYS_SHOWN && <Button mt="3" size="sm" variant="surface" data-all-days onClick={() => setAllDays(!allDays)}><Armchair /> {allDays ? a.less : a.allDays(table.length)}</Button>}
          </Card>
        </Stack>
      </Await>
    </Stack>
  )
}
