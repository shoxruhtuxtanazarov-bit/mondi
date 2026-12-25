'use client'

import { useState } from 'react'
import { Box, Button, Flex, Grid, Stack, Text } from '@chakra-ui/react'
import { FilterX, Hash, SearchX } from 'lucide-react'
import { formatMoment, ORDER_STATUS, ORDER_TYPE, pages, query, rows, type OrderType } from '@/lib/api'
import { formatPrice } from '@/lib/format'
import { guestName, guestPhone, matchOrder, prettyPhone, searchTerm, useLater, useLoad, useOrderFromUrl, usePanel, type StaffOrder } from './core'
import { Await, Empty, lastDays, OrderMark, Pager, PayMark, Period, Pick, SearchField, DispatchMark, Tap, TypeMark } from './ui'

const CLEAN = { status: '', type: '', from: '', to: '' }

export function Archive() {
  const { t, lang, call, version, openOrder } = usePanel()
  const [filter, setFilter] = useState(CLEAN)
  const [text, setText] = useState('')
  const [page, setPage] = useState(1)
  useOrderFromUrl('q', setText)
  // Backend ищет в архиве по телефону; имя и блюдо отбираем сами среди загруженной страницы.
  const term = searchTerm(text)
  const phone = useLater(/^\d{3,}$/.test(term) ? term : '')
  const path = '/staff/orders' + query({ ...filter, phone, page })
  const { data, error, busy } = useLoad(() => call<unknown>(path), `${path}#${version}`)
  const set = (patch: Partial<typeof filter>) => {
    setFilter((f) => ({ ...f, ...patch }))
    setPage(1)
  }
  const list = rows<StaffOrder>(data).filter((o) => phone || matchOrder(o, text))
  const { total, count } = pages(data)
  const number = text.trim().replace(/^[№#]\s*/, '')
  const dirty = text || JSON.stringify(filter) !== JSON.stringify(CLEAN)
  const numberButton = /^\d{1,6}$/.test(number) && <Button rounded="full" animation="pop-in .3s" onClick={() => openOrder(Number(number))}><Hash /> {t.openNumber(number)}</Button>
  return (
    <Stack gap="4">
      <Flex gap="3" wrap="wrap" align="center">
        <SearchField value={text} onChange={(v) => (setText(v), setPage(1))} placeholder={t.searchOrders} busy={busy} />
        {numberButton}
        <Pick w="auto" minW="170px" flex={{ base: '1 1 140px', md: 'none' }} label={t.status} value={filter.status} onChange={(status) => set({ status })} options={[['', `${t.status}: ${t.all.toLowerCase()}`], ...Object.entries(ORDER_STATUS[lang])]} />
        <Pick w="auto" minW="150px" flex={{ base: '1 1 140px', md: 'none' }} label={t.type} value={filter.type} onChange={(type) => set({ type })} options={[['', `${t.type}: ${t.all.toLowerCase()}`], ...(Object.entries(ORDER_TYPE[lang]) as Array<[OrderType, string]>)]} />
      </Flex>
      <Flex gap="3" wrap="wrap" align="center">
        <Period value={filter} onChange={set} presets={[{ label: t.anyDate, from: '', to: '' }, ...lastDays(t)]} />
        {dirty && <Button size="sm" variant="ghost" colorPalette="gray" rounded="full" onClick={() => (set(CLEAN), setText(''))}><FilterX /> {t.clear}</Button>}
        {count !== null && <Text ml={{ md: 'auto' }} color="gray.600">{t.found(count)}</Text>}
      </Flex>
      <Await error={error} ready={Boolean(data)} empty={!list.length && <Empty icon={SearchX} title={t.nothing} />}>
        <Stack gap="2.5">
          {list.map((o) => (
            <Tap key={o.id} type="button" onClick={() => openOrder(o.id)}>
              <Grid templateColumns={{ base: 'minmax(0, 1fr) auto', lg: '120px minmax(0, 1fr) minmax(0, 2fr) 110px' }} gap="2" columnGap="5" alignItems="center">
                <Box><Text fontWeight="700">№ {o.id}</Text><Text fontSize="sm" color="gray.600">{formatMoment(o.createdAt, lang)}</Text></Box>
                <Box gridColumn={{ base: '1 / -1', lg: 'auto' }} gridRow={{ base: 2, lg: 'auto' }}><Text fontWeight="600">{guestName(o) || t.noName}</Text><Text fontSize="sm" color="gray.600">{prettyPhone(guestPhone(o))}</Text></Box>
                <Flex wrap="wrap" gap="1.5" gridColumn={{ base: '1 / -1', lg: 'auto' }}><OrderMark status={o.status} /><TypeMark type={o.type} /><DispatchMark order={o} /><PayMark order={o} /></Flex>
                <Text gridColumn={{ base: 2, lg: 'auto' }} gridRow={{ base: 1, lg: 'auto' }} textAlign="end" fontWeight="700" fontSize="lg" fontVariantNumeric="tabular-nums">{formatPrice(o.total)}</Text>
              </Grid>
            </Tap>
          ))}
        </Stack>
      </Await>
      <Pager page={page} total={total} onPage={setPage} />
    </Stack>
  )
}
