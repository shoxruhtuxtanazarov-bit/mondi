'use client'

import { useEffect, useState } from 'react'
import { Box, Center, Flex, Grid, HStack, Stack, Text } from '@chakra-ui/react'
import { Ban, ChartColumn, CircleCheckBig, ClipboardList, Coins, ReceiptText, type LucideIcon } from 'lucide-react'
import { animate, motion, useReducedMotion } from 'motion/react'
import { ORDER_STATUS, ORDER_TYPE, PAYMENT, query } from '@/lib/api'
import { formatPrice } from '@/lib/format'
import { cafeDay, useLoad, usePanel } from './core'
import { Await, Card, lastDays, Period } from './ui'

type Dict = Record<string, unknown>
// В ТЗ не названы поля отчёта, поэтому узнаём их по смыслу имени.
function pick(data: Dict, pattern: RegExp) {
  const hit = Object.entries(data).find(([key, v]) => pattern.test(key) && v !== null && typeof v !== 'object' && Number.isFinite(Number(v)))
  return hit ? Number(hit[1]) : null
}
const COUNT = /count|orders|soni|total_orders/i
const SUM = /revenue|sum|amount|tushum|total(?!_?(orders|count))/i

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
  const path = '/staff/orders/stats' + query(range)
  const { data, error, busy } = useLoad(() => call<Dict>(path), path)
  const names: Record<string, string> = { ...ORDER_TYPE[lang], ...ORDER_STATUS[lang], ...PAYMENT[lang], ...t.sources }
  const list = breakdown(data?.breakdown).filter((r) => r.label && (r.count !== null || r.sum !== null))
  const max = Math.max(1, ...list.map((r) => r.count ?? 0))
  const orders = data && pick(data, /^(orders?(_?count)?|total_?orders|orders_?total|count|total_?count)$/i)
  const delivered = data && pick(data, /deliver|complet/i)
  const revenue = data && pick(data, /revenue|income|tushum|amount|sum/i)
  const cancelled = data && pick(data, /cancel/i)
  return (
    <Stack gap="5">
      <Period value={range} onChange={setRange} presets={lastDays(t)} />
      <Await error={error} ready={Boolean(data)} rows={2} height="140px">
        <Grid templateColumns={{ base: 'repeat(2, minmax(0, 1fr))', lg: 'minmax(0, 1.7fr) repeat(3, minmax(0, 1fr))' }} gap="4" opacity={busy ? 0.6 : 1} transition="opacity .2s">
          <Card gridColumn={{ base: '1 / -1', lg: 'auto' }} p="6" color="white" bg="linear-gradient(120deg, #0093b5, #06303d)">
            <HStack gap="2" opacity="0.9"><Coins size={20} /> {t.stats.revenue}</HStack>
            <Text mt="3" fontWeight="700" fontSize={{ base: '4xl', md: '5xl' }} lineHeight="1.1" fontVariantNumeric="tabular-nums"><Number_ value={revenue} /> <Box as="span" fontSize="lg">{t.currency}</Box></Text>
            {Boolean(revenue && delivered) && <HStack mt="3" gap="2" opacity="0.9"><ReceiptText size={17} /> {t.average}: {formatPrice(revenue! / delivered!)}</HStack>}
          </Card>
          <Tile icon={ClipboardList} tone="brand" label={t.stats.orders} value={orders} />
          <Tile icon={CircleCheckBig} tone="green" label={t.stats.delivered} value={delivered} />
          <Tile icon={Ban} tone="red" label={t.stats.cancelled} value={cancelled} />
        </Grid>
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
