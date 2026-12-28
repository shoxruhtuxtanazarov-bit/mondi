'use client'

import { useEffect, useState } from 'react'
import { Box, Center, Flex, Grid, HStack, Stack, Text } from '@chakra-ui/react'
import { ArrowLeftRight, Ban, Bike, ChartColumn, CircleCheckBig, ClipboardList, Coins, ReceiptText, TriangleAlert, Wallet, type LucideIcon } from 'lucide-react'
import { animate, motion, useReducedMotion } from 'motion/react'
import { ORDER_STATUS, ORDER_TYPE, PAYMENT, PAYMENT_METHODS, query, type PaymentMethod } from '@/lib/api'
import { formatPrice } from '@/lib/format'
import { Analytics } from './analytics'
import { cafeDay, useLoad, usePanel } from './core'
import { ArrivalsReport, CustomersReport } from './people'
import { Await, Card, lastDays, Period, Seg } from './ui'

type Dict = Record<string, unknown>
// В ТЗ не названы поля отчёта, поэтому узнаём их по смыслу имени.
function pick(data: Dict, pattern: RegExp) {
  const hit = Object.entries(data).find(([key, v]) => pattern.test(key) && v !== null && typeof v !== 'object' && Number.isFinite(Number(v)))
  return hit ? Number(hit[1]) : null
}
const COUNT = /count|orders|soni|total_orders/i
const SUM = /revenue|sum|amount|tushum|total(?!_?(orders|count))/i

/** Число из ответа или null, если поля нет: старый сервер новых полей не присылает. */
const num = (v: unknown) => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null)
type PayRow = { method: PaymentMethod; count: number; items: number; fees: number; total: number; held: number }
/** Строки по способам оплаты: всегда все четыре, даже если заказов не было. */
function payRows(data: unknown): PayRow[] | null {
  if (!Array.isArray(data)) return null
  return PAYMENT_METHODS.map((method) => {
    const r = (data as Dict[]).find((x) => x?.method === method) ?? {}
    return { method, count: num(r.count) ?? 0, items: num(r.items_revenue) ?? 0, fees: num(r.delivery_fees) ?? 0, total: num(r.total) ?? 0, held: num(r.held_by_courier) ?? 0 }
  })
}

type Line = { label: string; count: number | null; sum: number | null }
function breakdown(data: unknown): Line[] {
  if (Array.isArray(data)) {
    return data.map((row: Dict) => ({
      label: Object.values(row).filter((v) => typeof v === 'string' && !Number.isFinite(Number(v))).join(' · '),
      count: pick(row, COUNT),
      sum: pick(row, SUM),
    }))
  }
  if (data && typeof data === 'object') {
    return Object.entries(data as Dict).flatMap(([key, v]) => {
      if (Array.isArray(v)) return breakdown(v)
      if (v && typeof v === 'object') {
        const own = { label: key, count: pick(v as Dict, COUNT), sum: pick(v as Dict, SUM) }
        return own.count === null && own.sum === null ? breakdown(v) : [own]
      }
      // Дата периода, подпись или пустое значение — не строка отчёта.
      const n = typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? Number(v) : NaN
      return Number.isFinite(n) ? [{ label: key, count: n, sum: null }] : []
    })
  }
  return []
}

export function Stats() {
  const { t, lang, call } = usePanel()
  const [range, setRange] = useState(() => ({ from: cafeDay(), to: cafeDay() }))
  const [view, setView] = useState<'sales' | 'people' | 'arrivals'>('sales')
  const path = '/staff/orders/stats' + query(range)
  const { data, error, busy } = useLoad(() => call<Dict>(path), path)
  const names: Record<string, string> = { ...ORDER_TYPE[lang], ...ORDER_STATUS[lang], ...PAYMENT[lang], ...t.sources }
  const list = breakdown(data?.breakdown).filter((r) => r.label && (r.count !== null || r.sum !== null))
  const max = Math.max(1, ...list.map((r) => r.count ?? 0))
  const orders = data && pick(data, /^(orders?(_?count)?|total_?orders|orders_?total|count|total_?count)$/i)
  const delivered = data && (num(data.delivered_count) ?? pick(data, /deliver|complet/i))
  const cancelled = data && (num(data.cancelled_count) ?? pick(data, /cancel/i))
  // Главное число — деньги за блюда: доставка уходит Tez Yetkaz и выручкой кафе не считается.
  const items = data && num(data.items_revenue)
  const fees = data && num(data.delivery_fees)
  const total = data && (num(data.revenue) ?? pick(data, /^(revenue|income|tushum|amount|sum)$/i))
  const main = items ?? total
  const pays = payRows(data?.payments)
  const ty = data?.tez_yetkaz && typeof data.tez_yetkaz === 'object' ? (data.tez_yetkaz as Dict) : null
  const balance = ty ? (num(ty.balance) ?? 0) : 0
  const refund = data?.refund_required && typeof data.refund_required === 'object' ? (data.refund_required as Dict) : null
  const money = (n: number) => `${formatPrice(n)} ${t.currency}`
  return (
    <Stack gap="5">
      <Period value={range} onChange={setRange} presets={lastDays(t)} />
      <Seg label={t.report.view} value={view} onChange={setView} items={(['sales', 'people', 'arrivals'] as const).map((k) => ({ value: k, label: t.report.views[k] }))} />
      {view === 'people' ? <CustomersReport range={range} /> : view === 'arrivals' ? <ArrivalsReport range={range} /> : (
      <>
      <Await error={error} ready={Boolean(data)} rows={2} height="140px">
        <Grid templateColumns={{ base: 'repeat(2, minmax(0, 1fr))', lg: 'minmax(0, 1.7fr) repeat(3, minmax(0, 1fr))' }} gap="4" opacity={busy ? 0.6 : 1} transition="opacity .2s">
          <Card gridColumn={{ base: '1 / -1', lg: 'auto' }} p="6" color="white" bg="linear-gradient(120deg, #0093b5, #06303d)">
            <HStack gap="2" opacity="0.9"><Coins size={20} /> {items !== null ? t.stats.items : t.stats.revenue}</HStack>
            <Text mt="3" fontWeight="700" fontSize={{ base: '4xl', md: '5xl' }} lineHeight="1.1" fontVariantNumeric="tabular-nums" data-main><Number_ value={main} /> <Box as="span" fontSize="lg">{t.currency}</Box></Text>
            <Flex mt="3" gap="4" rowGap="1" wrap="wrap" opacity="0.9" fontVariantNumeric="tabular-nums">
              {items !== null && fees !== null && <HStack gap="2"><Bike size={17} /> {t.stats.fees}: {formatPrice(fees)}</HStack>}
              {items !== null && total !== null && <HStack gap="2"><Wallet size={17} /> {t.stats.total}: {formatPrice(total)}</HStack>}
              {Boolean(main && delivered) && <HStack gap="2"><ReceiptText size={17} /> {t.average}: {formatPrice(main! / delivered!)}</HStack>}
            </Flex>
          </Card>
          <Tile icon={ClipboardList} tone="brand" label={t.stats.orders} value={orders} />
          <Tile icon={CircleCheckBig} tone="green" label={t.stats.delivered} value={delivered} />
          <Tile icon={Ban} tone="red" label={t.stats.cancelled} value={cancelled} />
        </Grid>
        {items !== null && <Text color="gray.600" fontSize="sm">{t.report.onlyDelivered}</Text>}
        {refund && (num(refund.count) ?? 0) > 0 && (
          <Card data-refund p={{ base: '4', md: '5' }} bg="red.50" borderWidth="1px" borderColor="red.200" color="red.900">
            <Flex gap="3" align="center" wrap="wrap">
              <Box flex="none"><TriangleAlert size={22} /></Box>
              <Box flex="1" minW="200px"><Text fontWeight="700" fontSize="lg">{t.report.refund}</Text><Text>{t.report.refundHint(num(refund.count) ?? 0)}</Text></Box>
              <Text fontWeight="700" fontSize="2xl" fontVariantNumeric="tabular-nums">{money(num(refund.total) ?? 0)}</Text>
            </Flex>
          </Card>
        )}
        {pays && (
          <Card data-payments p={{ base: '4', md: '6' }}>
            <HStack gap="2" fontWeight="700" fontSize="lg" mb="4"><Wallet size={20} /> {t.report.payments}</HStack>
            <Box overflowX="auto">
              <Box as="table" w="100%" minW="520px" fontVariantNumeric="tabular-nums" css={{ borderCollapse: 'collapse', '& th, & td': { padding: '10px 8px', textAlign: 'end' }, '& th:first-of-type, & td:first-of-type': { textAlign: 'start', paddingInlineStart: 0 }, '& th': { color: 'var(--chakra-colors-gray-600)', fontWeight: 600, fontSize: '14px' }, '& tbody tr': { borderTop: '1px solid var(--chakra-colors-gray-100)' } }}>
                <thead><tr><th>{t.report.method}</th><th>{t.report.count}</th><th>{t.report.items}</th><th>{t.report.delivery}</th><th>{t.report.sum}</th></tr></thead>
                <tbody>
                  {pays.map((r) => (
                    <tr key={r.method} style={{ opacity: r.count ? 1 : 0.55 }}>
                      <td>
                        <Text fontWeight="600">{PAYMENT[lang][r.method]}</Text>
                        {r.method === 'cash' && r.held > 0 && <Text color="gray.600" fontSize="sm">{t.report.held(money(r.held))} · {t.report.inCash(money(r.total - r.held))}</Text>}
                      </td>
                      <td>{r.count}</td>
                      <td>{formatPrice(r.items)}</td>
                      <td>{formatPrice(r.fees)}</td>
                      <td><b>{formatPrice(r.total)}</b></td>
                    </tr>
                  ))}
                </tbody>
              </Box>
            </Box>
          </Card>
        )}
        {ty && (
          <Card data-ty p={{ base: '4', md: '6' }}>
            <HStack gap="2" fontWeight="700" fontSize="lg" mb="4"><ArrowLeftRight size={20} /> {t.report.ty}</HStack>
            <Grid templateColumns={{ base: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' }} gap="4">
              <Box px="4" py="3" rounded="l2" bg="green.50">
                <Text color="gray.700" fontWeight="600">{t.report.theyOwe}</Text>
                <Text fontWeight="700" fontSize="2xl" fontVariantNumeric="tabular-nums">{money(num(ty.they_owe) ?? 0)}</Text>
                <Text color="gray.600" fontSize="sm">{t.report.theyOweHint}</Text>
              </Box>
              <Box px="4" py="3" rounded="l2" bg="warm.50">
                <Text color="gray.700" fontWeight="600">{t.report.weOwe}</Text>
                <Text fontWeight="700" fontSize="2xl" fontVariantNumeric="tabular-nums">{money(num(ty.we_owe) ?? 0)}</Text>
                <Text color="gray.600" fontSize="sm">{t.report.weOweHint}</Text>
              </Box>
            </Grid>
            <Flex mt="4" pt="4" borderTopWidth="1px" gap="3" align="baseline" justify="space-between" wrap="wrap">
              <Text fontWeight="700" fontSize="lg">{balance > 0 ? t.report.balancePlus : balance < 0 ? t.report.balanceMinus : t.report.balanceZero}</Text>
              {balance !== 0 && <Text fontWeight="700" fontSize="2xl" fontVariantNumeric="tabular-nums" color={balance > 0 ? 'green.700' : 'warm.700'} data-balance>{money(Math.abs(balance))}</Text>}
            </Flex>
            <Text mt="2" color="gray.600" fontSize="sm">{t.report.noFee}</Text>
          </Card>
        )}
        {list.length > 0 && (
          <Card p={{ base: '4', md: '6' }}>
            <HStack gap="2" fontWeight="700" fontSize="lg" mb="5"><ChartColumn size={20} /> {t.breakdown}</HStack>
            <Stack gap="5">
              {list.map((r, i) => (
                <Box key={i}>
                  <Flex justify="space-between" gap="4" mb="1.5" wrap="wrap"><Text fontWeight="600">{r.label.split(' · ').map((x) => names[x] ?? x).join(' · ')}</Text><Text fontVariantNumeric="tabular-nums"><b>{r.count ?? '—'}</b>{r.sum !== null && ` · ${formatPrice(r.sum)} ${t.currency}`}</Text></Flex>
                  <Box h="10px" rounded="full" bg="gray.100" overflow="hidden">
                    <motion.div initial={{ width: 0 }} animate={{ width: `${((r.count ?? 0) / max) * 100}%` }} transition={{ duration: 0.7, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] }} style={{ height: '100%', borderRadius: 99, background: 'var(--chakra-colors-brand-500)' }} />
                  </Box>
                </Box>
              ))}
            </Stack>
          </Card>
        )}
      </Await>
      <Analytics range={range} />
      </>
      )}
    </Stack>
  )
}

function Tile({ icon: Icon, tone, label, value }: { icon: LucideIcon; tone: string; label: string; value: number | null }) {
  return (
    <Card p="5" colorPalette={tone}>
      <Center boxSize="10" rounded="l1" bg="colorPalette.subtle" color="colorPalette.fg"><Icon size={21} /></Center>
      <Text mt="3" fontSize="3xl" fontWeight="700" lineHeight="1.1" fontVariantNumeric="tabular-nums"><Number_ value={value} /></Text>
      <Text color="gray.600">{label}</Text>
    </Card>
  )
}

/** Число добегает до значения. */
function Number_({ value }: { value: number | null }) {
  const still = useReducedMotion()
  const [shown, setShown] = useState(0)
  useEffect(() => {
    if (value === null || still) return
    const run = animate(0, value, { duration: 0.8, ease: [0.22, 1, 0.36, 1], onUpdate: setShown })
    return () => run.stop()
  }, [value, still])
  if (value === null) return <>—</>
  return <>{formatPrice(still ? value : shown)}</>
}
