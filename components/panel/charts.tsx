'use client'

import { useState, type ReactNode } from 'react'
import { Box, Flex, HStack, Text } from '@chakra-ui/react'
import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import { formatPrice } from '@/lib/format'
import type { Locale } from '@/lib/i18n'

/** Графики отчётов. Один ряд — один цвет панели; что именно показано, говорит подпись, а не цвет. */

/** Дробное число так, как его пишут здесь: 3,5 */
export const decimal = (n: number, lang: Locale) => (Number.isInteger(n) ? formatPrice(n) : n.toFixed(1).replace('.', lang === 'ru' ? ',' : '.'))
/** «2026-12-01» → «01.12» */
export const shortDay = (day: string) => day.split('-').reverse().slice(0, 2).join('.')
export const numberOf = (v: unknown) => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : 0)

/**
 * Рост или падение к прошлому такому же периоду. Если раньше было 0, процента нет: делить не на что.
 * good="down" — для чисел, где меньше значит лучше (отмены).
 */
export function Delta({ now, before, good = 'up', light = false }: { now: number; before: number | null | undefined; good?: 'up' | 'down'; light?: boolean }) {
  if (!before || !Number.isFinite(before)) return null
  const change = Math.round(((now - before) / before) * 100)
  if (!Number.isFinite(change) || change === 0) return null
  const up = change > 0
  const fine = up === (good === 'up')
  const Icon = up ? ArrowUpRight : ArrowDownRight
  return (
    <HStack as="span" display="inline-flex" gap="0.5" px="1.5" py="0.5" rounded="full" fontSize="sm" fontWeight="700" lineHeight="1.2" fontVariantNumeric="tabular-nums" data-delta={change}
      bg={light ? 'whiteAlpha.300' : fine ? 'green.100' : 'red.100'} color={light ? 'white' : fine ? 'green.800' : 'red.800'}>
      <Icon size={15} /> {Math.abs(change)}%
    </HStack>
  )
}

export type Bar = { key: string; axis: string; value: number; title: string; note?: string }

/**
 * Столбцы по дням. Подсказка — в строке над графиком: её видно и под пальцем, и с клавиатуры.
 * Пока столбец не выбран, строка показывает последний день.
 */
export function Bars({ rows, label, height = 170 }: { rows: Bar[]; label: string; height?: number }) {
  const [picked, setPicked] = useState<number | null>(null)
  const max = Math.max(1, ...rows.map((r) => r.value))
  const shown = rows[picked ?? rows.length - 1]
  // Подписей дней немного: все не поместятся, а первый, средние и последний дают масштаб.
  const every = Math.max(1, Math.ceil(rows.length / 7))
  return (
    <Box data-bars>
      <Flex minH="12" mb="2" gap="3" rowGap="0" align="baseline" wrap="wrap" aria-live="polite">
        <Text fontWeight="700" fontSize="lg" fontVariantNumeric="tabular-nums" data-bar-title>{shown?.title}</Text>
        {shown?.note && <Text color="gray.600" fontVariantNumeric="tabular-nums">{shown.note}</Text>}
      </Flex>
      <Flex role="group" aria-label={label} align="end" gap={rows.length > 45 ? '1px' : '2px'} h={`${height}px`} borderBottomWidth="1px" borderColor="gray.300" onMouseLeave={() => setPicked(null)}>
        {rows.map((r, i) => (
          <Box as="button" key={r.key} flex="1 1 0" minW="0" h="100%" display="flex" alignItems="flex-end" cursor="pointer" aria-label={`${r.title}${r.note ? `, ${r.note}` : ''}`}
            onMouseEnter={() => setPicked(i)} onFocus={() => setPicked(i)} onClick={() => setPicked(i)} _focusVisible={{ outline: '2px solid', outlineColor: 'brand.700', outlineOffset: '1px' }}>
            <Box w="100%" maxW="34px" mx="auto" roundedTop="4px" transition="background .15s" bg={picked === i ? 'brand.700' : r.value ? 'brand.500' : 'gray.200'} style={{ height: r.value ? `max(3px, ${(r.value / max) * 100}%)` : '2px' }} />
          </Box>
        ))}
      </Flex>
      <Flex mt="1.5" gap={rows.length > 45 ? '1px' : '2px'} color="gray.600" fontSize="xs" fontVariantNumeric="tabular-nums" aria-hidden="true">
        {rows.map((r, i) => (
          <Box key={r.key} flex="1 1 0" minW="0" textAlign="center" whiteSpace="nowrap" overflow="visible">{i % every === 0 ? r.axis : ''}</Box>
        ))}
      </Flex>
    </Box>
  )
}

/** Сутки одной полосой: чем темнее час, тем больше в нём заказов или визитов. Число видно в клетке и в подсказке. */
export function HourStrip({ rows, label, unit }: { rows: Array<{ hour: number; value: number }>; label: string; unit: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  // Один цвет, пять ступеней от светлого к тёмному.
  const steps = ['gray.100', 'brand.100', 'brand.300', 'brand.500', 'brand.700']
  const step = (v: number) => (v === 0 ? 0 : Math.min(4, 1 + Math.floor((v / max) * 3.999)))
  return (
    <Box overflowX="auto" data-hours>
      <Box role="img" aria-label={`${label}: ${rows.filter((r) => r.value).map((r) => `${r.hour}:00 — ${unit(r.value)}`).join(', ')}`} display="grid" gridTemplateColumns="repeat(24, minmax(26px, 1fr))" gap="2px" minW="660px">
        {rows.map((r) => (
          <Box key={r.hour} title={`${String(r.hour).padStart(2, '0')}:00 — ${unit(r.value)}`}>
            <Box h="9" rounded="4px" bg={steps[step(r.value)]} color={step(r.value) >= 3 ? 'white' : 'gray.800'} display="grid" placeItems="center" fontSize="xs" fontWeight="600" fontVariantNumeric="tabular-nums">{r.value || ''}</Box>
            <Text mt="1" textAlign="center" fontSize="xs" color="gray.600" fontVariantNumeric="tabular-nums">{r.hour}</Text>
          </Box>
        ))}
      </Box>
    </Box>
  )
}

/** Строки с полосой: доли, ступени воронки, дни недели. */
export function Lines({ rows }: { rows: Array<{ key: string; label: ReactNode; value: number; text: string }> }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <Box display="grid" gap="3">
      {rows.map((r) => (
        <Box key={r.key} data-line={r.key}>
          <Flex justify="space-between" gap="3" mb="1"><Text fontWeight="600">{r.label}</Text><Text fontVariantNumeric="tabular-nums" fontWeight="600">{r.text}</Text></Flex>
          <Box h="8px" rounded="full" bg="gray.100"><Box h="100%" rounded="full" bg="brand.500" style={{ width: `${(r.value / max) * 100}%`, minWidth: r.value ? 4 : 0 }} /></Box>
        </Box>
      ))}
    </Box>
  )
}

/** Таблица отчёта: первый столбец слева, числа справа. */
export function Table({ head, children, minW = '520px' }: { head: string[]; children: ReactNode; minW?: string }) {
  return (
    <Box overflowX="auto">
      <Box as="table" w="100%" minW={minW} fontVariantNumeric="tabular-nums" css={{ borderCollapse: 'collapse', '& th, & td': { padding: '10px 8px', textAlign: 'end', verticalAlign: 'top' }, '& th:first-of-type, & td:first-of-type': { textAlign: 'start', paddingInlineStart: 0 }, '& th': { color: 'var(--chakra-colors-gray-600)', fontWeight: 600, fontSize: '0.875rem', borderBottom: '1px solid var(--chakra-colors-gray-200)' }, '& tbody tr + tr td': { borderTop: '1px solid var(--chakra-colors-gray-100)' } }}>
        <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </Box>
    </Box>
  )
}

/** Плитка с числом: подпись, само число, сравнение с прошлым периодом и пояснение. */
export function StatTile({ label, value, hint, delta, ...rest }: { label: string; value: ReactNode; hint?: string; delta?: ReactNode } & Record<`data-${string}`, string>) {
  return (
    <Box bg="white" rounded="l3" shadow="card" p="4" minW="0" {...rest}>
      <Text color="gray.600" fontWeight="600">{label}</Text>
      <Flex mt="1" gap="2" align="center" wrap="wrap">
        <Text fontSize="2xl" fontWeight="700" lineHeight="1.15" fontVariantNumeric="tabular-nums">{value}</Text>
        {delta}
      </Flex>
      {hint && <Text mt="1" color="gray.600" fontSize="sm">{hint}</Text>}
    </Box>
  )
}
