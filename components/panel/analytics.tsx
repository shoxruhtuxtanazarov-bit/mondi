'use client'

import { useState } from 'react'
import { Box, Button, Flex, Grid, HStack, Stack, Text } from '@chakra-ui/react'
import { CalendarClock, ChartColumn, Download, Gauge, Scale, TriangleAlert, Trophy, Users } from 'lucide-react'
import { errorText, ORDER_TYPE, query, type OrderType } from '@/lib/api'
import { formatPrice } from '@/lib/format'
import { Bars, decimal, Delta, HourStrip, Lines, numberOf as n, shortDay, StatTile, Table } from './charts'
import { useLoad, usePanel } from './core'
import { Await, Card, Mark, Seg, type Range } from './ui'

/** Расширенный отчёт (ТЗ, B3): сравнение с прошлым периодом, дни, блюда, скорость, часы и гости. */
type Sum = { orders_total?: number; delivered_count?: number; cancelled_count?: number; items_revenue?: number; average_check?: number }
type Stage = 'accept' | 'prepare' | 'courier_wait' | 'delivery' | 'pickup_wait' | 'full'
type Data = {
  summary?: Sum
  previous?: Sum
  daily?: Array<{ date: string; orders?: number; delivered?: number; cancelled?: number; items_revenue?: number }>
  hours?: Array<{ hour: number; orders?: number }>
  weekdays?: Array<{ weekday: number; orders?: number }>
  top_dishes?: Array<{ menu_id: number | null; name: string; quantity?: number; orders?: number; revenue?: number }>
  speed?: Array<{ stage: Stage; count?: number; median_min?: number | null; avg_min?: number | null; norm_min?: number | null; late_count?: number }>
  customers?: { total?: number; new?: number; returning?: number }
}
type Filter = 'all' | OrderType

export function Analytics({ range }: { range: Range }) {
  const { t, lang, call, download, say } = usePanel()
  const [type, setType] = useState<Filter>('all')
  const [saving, setSaving] = useState('')
  const ask = { ...range, ...(type === 'all' ? {} : { type }) }
  const path = '/staff/orders/analytics' + query(ask)
  const { data, error, busy } = useLoad(() => call<Data>(path), path)
  const a = t.analytics
  const now = data?.summary ?? {}
  const was = data?.previous
  const days = data?.daily ?? []
  const dishes = data?.top_dishes ?? []
  const speed = data?.speed ?? []
  const hours = data?.hours ?? []
  const weekdays = data?.weekdays ?? []
  const guests = data?.customers
  const min = (v: number | null | undefined) => (v === null || v === undefined ? '—' : a.min(decimal(v, lang)))

  const save = async (kind: 'orders' | 'dishes') => {
    setSaving(kind)
    try {
      await download('/staff/orders/export' + query({ kind, ...ask }), `mondi-${a.files[kind]}-${range.from}_${range.to}.csv`)
    } catch (err) {
      say(errorText(err, lang) || a.excelFail, true)
    }
    setSaving('')
  }

  return (
    <Stack gap="5" data-analytics>
      <Flex gap="3" rowGap="3" align="center" justify="space-between" wrap="wrap" pt="2" borderTopWidth="1px" borderColor="gray.200">
        <Seg size="sm" label={a.filter} value={type} onChange={setType} items={[{ value: 'all', label: a.allTypes }, ...(['delivery', 'pickup', 'dine_in'] as const).map((k) => ({ value: k, label: ORDER_TYPE[lang][k] }))]} />
        <HStack gap="2" wrap="wrap">
          <Text color="gray.600" fontSize="sm" hideBelow="md">{a.excel}:</Text>
          {(['orders', 'dishes'] as const).map((kind) => (
            <Button key={kind} size="sm" variant="outline" bg="white" rounded="full" data-export={kind} loading={saving === kind} title={a.noPii} onClick={() => void save(kind)}><Download /> {a.kinds[kind]}</Button>
          ))}
        </HStack>
      </Flex>
      <Await error={error} ready={Boolean(data)} rows={3} height="120px">
        <Stack gap="5" opacity={busy ? 0.6 : 1} transition="opacity .2s">
          <Box>
            <HStack gap="2" fontWeight="700" fontSize="lg" mb="1"><Scale size={20} /> {a.compare}</HStack>
            <Text color="gray.600" fontSize="sm" mb="3">{a.compareHint}</Text>
            <Grid templateColumns={{ base: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(5, minmax(0, 1fr))' }} gap="3" data-compare>
              <StatTile data-tile="revenue" label={t.stats.items} value={formatPrice(n(now.items_revenue))} delta={<Delta now={n(now.items_revenue)} before={was?.items_revenue} />} />
              <StatTile data-tile="average" label={t.average} value={formatPrice(n(now.average_check))} delta={<Delta now={n(now.average_check)} before={was?.average_check} />} hint={a.avgHint} />
              <StatTile data-tile="orders" label={t.stats.orders} value={formatPrice(n(now.orders_total))} delta={<Delta now={n(now.orders_total)} before={was?.orders_total} />} />
              <StatTile data-tile="delivered" label={t.stats.delivered} value={formatPrice(n(now.delivered_count))} delta={<Delta now={n(now.delivered_count)} before={was?.delivered_count} />} />
              <StatTile data-tile="cancelled" label={t.stats.cancelled} value={formatPrice(n(now.cancelled_count))} delta={<Delta good="down" now={n(now.cancelled_count)} before={was?.cancelled_count} />} />
            </Grid>
          </Box>

          {days.length > 1 && (
            <Card p={{ base: '4', md: '6' }} data-daily>
              <HStack gap="2" fontWeight="700" fontSize="lg" mb="3"><ChartColumn size={20} /> {a.daily}</HStack>
              <Bars label={a.daily} rows={days.map((d) => ({ key: d.date, axis: shortDay(d.date), value: n(d.items_revenue), title: `${shortDay(d.date)} · ${formatPrice(n(d.items_revenue))} ${t.currency}`, note: a.dayNote(n(d.orders), n(d.cancelled)) }))} />
            </Card>
          )}

          <Card p={{ base: '4', md: '6' }} data-top>
            <HStack gap="2" fontWeight="700" fontSize="lg" mb="3"><Trophy size={20} /> {a.top}</HStack>
            {dishes.length === 0 ? <Text color="gray.600">{a.noOrders}</Text> : (
              <Table head={[a.dish, a.qty, a.inOrders, `${a.revenue}, ${t.currency}`]}>
                {dishes.map((d, i) => (
                  <tr key={`${d.menu_id}-${i}`}>
                    <td><Text as="span" color="gray.500" mr="2">{i + 1}.</Text><Text as="span" fontWeight="600">{d.name}</Text></td>
                    <td><b>{formatPrice(n(d.quantity))}</b></td>
                    <td>{formatPrice(n(d.orders))}</td>
                    <td>{formatPrice(n(d.revenue))}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>

          {speed.length > 0 && (
            <Card p={{ base: '4', md: '6' }} data-speed>
              <HStack gap="2" fontWeight="700" fontSize="lg" mb="1"><Gauge size={20} /> {a.speed}</HStack>
              <Text color="gray.600" fontSize="sm" mb="3">{a.speedHint}</Text>
              <Table head={[a.stage, a.usually, a.inAverage, a.norm, a.late, a.counted]} minW="620px">
                {speed.map((s) => (
                  <tr key={s.stage} data-stage={s.stage} style={{ opacity: n(s.count) ? 1 : 0.55 }}>
                    <td><Text fontWeight="600">{a.stages[s.stage] ?? s.stage}</Text></td>
                    <td><Text as="b" fontSize="lg">{min(s.median_min)}</Text></td>
                    <td>{min(s.avg_min)}</td>
                    <td>{s.norm_min ? a.min(decimal(s.norm_min, lang)) : '—'}</td>
                    <td>{!s.norm_min ? '—' : n(s.late_count) > 0 ? <Mark tone="yellow" icon={TriangleAlert} data-late>{n(s.late_count)}</Mark> : '0'}</td>
                    <td>{n(s.count)}</td>
                  </tr>
                ))}
              </Table>
            </Card>
          )}

          <Grid templateColumns={{ base: 'minmax(0, 1fr)', xl: 'minmax(0, 2fr) minmax(0, 1fr)' }} gap="5">
            <Card p={{ base: '4', md: '6' }}>
              <HStack gap="2" fontWeight="700" fontSize="lg" mb="1"><CalendarClock size={20} /> {a.when}</HStack>
              <Text color="gray.600" fontSize="sm" mb="3">{a.byHour}</Text>
              <HourStrip label={a.byHour} rows={hours.map((h) => ({ hour: h.hour, value: n(h.orders) }))} unit={a.ordersN} />
            </Card>
            <Card p={{ base: '4', md: '6' }} data-weekdays>
              <Text fontWeight="700" fontSize="lg" mb="3">{a.byWeekday}</Text>
              <Lines rows={weekdays.map((w) => ({ key: String(w.weekday), label: a.weekdays[w.weekday - 1] ?? w.weekday, value: n(w.orders), text: String(n(w.orders)) }))} />
            </Card>
          </Grid>

          {guests && (
            <Card p={{ base: '4', md: '6' }} data-guests>
              <HStack gap="2" fontWeight="700" fontSize="lg" mb="1"><Users size={20} /> {a.guests}</HStack>
              <Text color="gray.600" fontSize="sm" mb="3">{a.guestsHint}</Text>
              <Grid templateColumns="repeat(3, minmax(0, 1fr))" gap="3">
                {([['total', a.guestsAll], ['new', a.guestsNew], ['returning', a.guestsBack]] as const).map(([key, label]) => (
                  <Box key={key} px="4" py="3" rounded="l2" bg="gray.50"><Text color="gray.700" fontWeight="600">{label}</Text><Text fontWeight="700" fontSize="2xl" fontVariantNumeric="tabular-nums">{n(guests[key])}</Text></Box>
                ))}
              </Grid>
            </Card>
          )}
        </Stack>
      </Await>
    </Stack>
  )
}
