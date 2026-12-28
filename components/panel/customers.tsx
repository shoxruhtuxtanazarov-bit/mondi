'use client'

import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Avatar, Box, Button, CloseButton, Drawer, Flex, Grid, HStack, Input, Portal, Stack, Text } from '@chakra-ui/react'
import { Armchair, Ban, Bike, CalendarDays, History, Phone, ShieldCheck, ShoppingBag, UserX } from 'lucide-react'
import { errorText, formatMoment, pages, query, rows, type OrderStatus, type OrderType, type ReservationStatus } from '@/lib/api'
import { formatPrice, phoneDigits } from '@/lib/format'
import { CustomersReport } from './people'
import { cafeDay, prettyPhone, searchTerm, telHref, useLater, useLoad, useOrderFromUrl, usePanel } from './core'
import { Await, BookingMark, Chips, Empty, Labeled, lastDays, Mark, Modal, OrderMark, Pager, Period, SearchField, Seg, Tap, TypeMark } from './ui'

export type Customer = { id: number; phone: string; full_name: string | null; is_blocked?: boolean; block_reason?: string | null; blocked_reason?: string | null; createdAt?: string }

/** Всё о гостях в одном разделе: список с историей и блокировкой, а для админа ещё и отчёт «кто что заказывает». */
export function Customers() {
  const { t, me } = usePanel()
  const [view, setView] = useState<'list' | 'report'>('list')
  const [range, setRange] = useState(() => ({ from: cafeDay(-29), to: cafeDay() }))
  // Общий поиск открывает гостя в списке, даже если сейчас открыт отчёт.
  const wanted = useSearchParams().get('open')
  useEffect(() => {
    if (wanted !== null) setView('list')
  }, [wanted])
  // Отчёт с суммами backend отдаёт только админам.
  if (me.role === 'OPERATOR') return <CustomerList />
  return (
    <Stack gap="4">
      <Seg label={t.guestViews.label} value={view} onChange={setView} items={(['list', 'report'] as const).map((key) => ({ value: key, label: t.guestViews[key] }))} />
      {view === 'list' ? <CustomerList /> : (
        <>
          <Period value={range} onChange={setRange} presets={lastDays(t)} />
          <CustomersReport range={range} />
        </>
      )}
    </Stack>
  )
}

function CustomerList() {
  const { t, lang, me, call, say } = usePanel()
  const [text, setText] = useState('')
  const [page, setPage] = useState(1)
  const [openId, setOpenId] = useState<number | null>(null)
  const [wanted, setWanted] = useState('')
  const [blocking, setBlocking] = useState<Customer | null>(null)
  // Из общего поиска приходит номер гостя: находим его и сразу раскрываем.
  useOrderFromUrl('open', (phone) => (setText(phone), setWanted(phone)))
  const path = '/customer' + query({ q: useLater(searchTerm(text)), page })
  const { data, error, busy, reload } = useLoad(() => call<unknown>(path), path)
  const list = rows<Customer>(data)
  const opened = list.find((c) => c.id === openId) ?? (wanted ? list.find((c) => phoneDigits(c.phone) === wanted) : undefined)

  const block = async (c: Customer, is_blocked: boolean, reason = '') => {
    try {
      await call(`/customer/${c.id}/block`, { method: 'PUT', body: { is_blocked, ...(reason ? { reason } : {}) } })
      say(t.saved)
      return true
    } catch (err) {
      say(errorText(err, lang), true)
      return false
    } finally {
      void reload()
    }
  }
  return (
    <Stack gap="4">
      <Flex gap="3" align="center" wrap="wrap">
        <SearchField value={text} onChange={(v) => (setText(v), setPage(1), setWanted(''))} placeholder={t.search} busy={busy} />
        {pages(data).count !== null && <Text color="gray.600">{t.found(pages(data).count!)}</Text>}
      </Flex>
      <Await error={error} ready={Boolean(data)} empty={!list.length && <Empty icon={UserX} title={t.nothing} />}>
        <Grid templateColumns="repeat(auto-fill, minmax(min(100%, 320px), 1fr))" gap="3">
          {list.map((c) => (
            <Tap key={c.id} type="button" onClick={() => setOpenId(c.id)}>
              <HStack gap="3">
                <Avatar.Root colorPalette={c.is_blocked ? 'red' : 'brand'}><Avatar.Fallback name={c.full_name || undefined} /></Avatar.Root>
                <Box flex="1" minW="0"><Text fontWeight="700" truncate>{c.full_name || t.noName}</Text><Text color="gray.600" fontVariantNumeric="tabular-nums">{prettyPhone(c.phone)}</Text></Box>
                {c.is_blocked && <Mark icon={Ban} tone="red">{t.blocked}</Mark>}
              </HStack>
            </Tap>
          ))}
        </Grid>
      </Await>
      <Pager page={page} total={pages(data).total} onPage={setPage} />
      {opened && (
        <CustomerDrawer
          key={opened.id}
          customer={opened}
          canBlock={me.role !== 'OPERATOR'}
          onClose={() => (setOpenId(null), setWanted(''))}
          onBlock={() => (opened.is_blocked ? void block(opened, false) : setBlocking(opened))}
        />
      )}
      {blocking && <BlockDialog customer={blocking} onClose={() => setBlocking(null)} onBlock={(why) => block(blocking, true, why)} />}
    </Stack>
  )
}

/** Запись истории гостя: заказ или бронь. Номера у заказа и брони могут совпасть, поэтому ключ — вид и номер вместе. */
type Kind = OrderType | 'booking'
type Entry = {
  kind: Kind; id: number; status: string; created_at: string; planned_at: string | null
  total: number | null; payment_status: string | null; cancel_reason: string | null
  guests: number | null; table_label: string | null; linked_id: number | null
}
type History = { summary?: Partial<Record<'all' | Kind | 'spent', number>>; records?: Entry[]; pagination?: unknown }
const KINDS: Kind[] = ['delivery', 'pickup', 'dine_in', 'booking']
const KIND_ICON: Record<Kind, typeof Bike> = { delivery: Bike, pickup: ShoppingBag, dine_in: Armchair, booking: CalendarDays }

export function CustomerDrawer({ customer: c, canBlock, onClose, onBlock }: { customer: Customer; canBlock: boolean; onClose: () => void; onBlock: () => void }) {
  const { t, lang, call, openOrder } = usePanel()
  const h = t.guestLog
  const [open, setOpen] = useState(true)
  const [kind, setKind] = useState<'all' | Kind>('all')
  const [page, setPage] = useState(1)
  // Заказы и брони гостя одним списком, новые сверху, по 10 на страницу.
  const path = `/customer/${c.id}/history` + query({ page, kind: kind === 'all' ? '' : kind })
  const { data, error, busy } = useLoad(() => call<History>(path), path)
  const list = (data?.records ?? []).filter((x) => x && Number.isInteger(x.id))
  const sum = data?.summary ?? {}
  const count = (key: 'all' | Kind) => Number(sum[key]) || 0
  const pick = (key: 'all' | Kind) => (setKind(key), setPage(1))
  return (
    <Drawer.Root open={open} onOpenChange={(e) => setOpen(e.open)} onExitComplete={onClose} size="md" lazyMount unmountOnExit>
      <Portal>
        <Drawer.Backdrop />
        <Drawer.Positioner>
          <Drawer.Content roundedLeft={{ md: 'l3' }}>
            <Drawer.Header>
              <HStack gap="4">
                <Avatar.Root size="xl" colorPalette={c.is_blocked ? 'red' : 'brand'}><Avatar.Fallback name={c.full_name || undefined} /></Avatar.Root>
                <Box minW="0"><Drawer.Title fontSize="xl" overflowWrap="anywhere">{c.full_name || t.noName}</Drawer.Title>{c.createdAt && <Text color="gray.600">{t.since} {formatMoment(c.createdAt, lang).split(',')[0]}</Text>}</Box>
              </HStack>
            </Drawer.Header>
            <Drawer.Body>
              <Stack gap="5" data-history={kind}>
                <Button asChild size="lg"><a href={telHref(c.phone)}><Phone /> {prettyPhone(c.phone)}</a></Button>
                {c.is_blocked && <Box p="4" rounded="l2" bg="red.50" color="red.700"><Text fontWeight="700">{t.blocked}</Text><Text>{c.block_reason ?? c.blocked_reason}</Text></Box>}
                <Stack gap="3">
                  <Flex align="baseline" justify="space-between" gap="3" wrap="wrap">
                    <HStack fontWeight="700"><History size={18} /> {h.title}</HStack>
                    {data && <Text color="gray.700" title={h.spentHint} data-spent>{h.spent}: <b style={{ fontVariantNumeric: 'tabular-nums' }}>{formatPrice(Number(sum.spent) || 0)}</b> {t.currency}</Text>}
                  </Flex>
                  {data && (
                    <Flex gap="1.5" wrap="wrap" role="group" aria-label={h.filter}>
                      {(['all', ...KINDS] as const).map((key) => (
                        <Button key={key} type="button" size="sm" rounded="full" variant={kind === key ? 'solid' : 'surface'} colorPalette={kind === key ? 'brand' : 'gray'} aria-pressed={kind === key} disabled={key !== 'all' && !count(key) && kind !== key} data-kind={key} onClick={() => pick(key)}>
                          {key === 'all' ? h.all : h.kinds[key]} <b style={{ fontVariantNumeric: 'tabular-nums' }}>{count(key)}</b>
                        </Button>
                      ))}
                    </Flex>
                  )}
                  <Await error={error} ready={data !== null} rows={3} empty={!list.length && <Text color="gray.600">{kind === 'all' ? h.empty : h.emptyKind}</Text>}>
                    <Stack gap="2.5" opacity={busy ? 0.6 : 1} transition="opacity .2s">
                      {list.map((x) => (x.kind === 'booking' ? <BookingEntry key={`${x.kind}-${x.id}`} x={x} onOrder={openOrder} /> : <OrderEntry key={`${x.kind}-${x.id}`} x={x} onOpen={openOrder} />))}
                    </Stack>
                  </Await>
                  <Pager page={page} total={pages(data).total} onPage={setPage} />
                </Stack>
              </Stack>
            </Drawer.Body>
            {canBlock && (
              <Drawer.Footer borderTopWidth="1px" justifyContent="space-between">
                <Text fontSize="sm" color="gray.600">{c.is_blocked ? t.unblockSure : t.blockWhy}</Text>
                <Button variant="surface" colorPalette={c.is_blocked ? 'green' : 'red'} onClick={onBlock}>{c.is_blocked ? <ShieldCheck /> : <Ban />} {c.is_blocked ? t.unblock : t.block}</Button>
              </Drawer.Footer>
            )}
            <Drawer.CloseTrigger asChild><CloseButton rounded="full" aria-label={t.close} /></Drawer.CloseTrigger>
          </Drawer.Content>
        </Drawer.Positioner>
      </Portal>
    </Drawer.Root>
  )
}

/** Заказ в истории: по нажатию открывается окно заказа, как в разделе «Заказы». */
function OrderEntry({ x, onOpen }: { x: Entry; onOpen: (id: number) => void }) {
  const { t, lang } = usePanel()
  const h = t.guestLog
  return (
    <Tap type="button" p="3" borderWidth="1px" shadow="none" data-entry={x.kind} onClick={() => onOpen(x.id)}>
      <Flex justify="space-between" gap="3"><Text fontWeight="700">№ {x.id}</Text><Text fontWeight="700" fontVariantNumeric="tabular-nums">{formatPrice(Number(x.total) || 0)}</Text></Flex>
      <Text fontSize="sm" color="gray.600" mb="2">{formatMoment(x.created_at, lang)}{x.planned_at ? ` · ${h.onTime(formatMoment(x.planned_at, lang))}` : ''}</Text>
      <Flex gap="1.5" wrap="wrap"><OrderMark status={x.status as OrderStatus} /><TypeMark type={x.kind as OrderType} />{x.linked_id && <Mark icon={CalendarDays}>{h.booking(x.linked_id)}</Mark>}</Flex>
      {x.status === 'cancelled' && x.cancel_reason && <Text fontSize="sm" color="red.700" mt="2" overflowWrap="anywhere">{h.reason} {x.cancel_reason}</Text>}
    </Tap>
  )
}

/** Бронь в истории: на какой день и час, сколько гостей и какой стол. */
function BookingEntry({ x, onOrder }: { x: Entry; onOrder: (id: number) => void }) {
  const { t, lang } = usePanel()
  const h = t.guestLog
  const Icon = KIND_ICON.booking
  return (
    <Box p="3" rounded="l2" borderWidth="1px" borderColor="gray.200" bg="brand.50" data-entry="booking">
      <Flex justify="space-between" align="center" gap="3"><HStack gap="2" fontWeight="700"><Icon size={17} /> {h.booking(x.id)}</HStack><BookingMark status={x.status as ReservationStatus} /></Flex>
      <Text fontWeight="600" mt="1.5">{x.planned_at ? formatMoment(x.planned_at, lang, true) : '—'}</Text>
      <Text fontSize="sm" color="gray.700">{[x.guests ? t.people(x.guests) : '', x.table_label?.trim() || h.noTable].filter(Boolean).join(' · ')}</Text>
      {x.status === 'cancelled' && x.cancel_reason && <Text fontSize="sm" color="red.700" mt="1.5" overflowWrap="anywhere">{h.reason} {x.cancel_reason}</Text>}
      {x.linked_id && <Button type="button" size="xs" variant="surface" colorPalette="gray" mt="2" onClick={() => onOrder(x.linked_id!)}><ShoppingBag /> {h.order(x.linked_id)}</Button>}
    </Box>
  )
}

function BlockDialog({ customer, onClose, onBlock }: { customer: Customer; onClose: () => void; onBlock: (why: string) => Promise<boolean> }) {
  const { t } = usePanel()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Modal
      size="sm"
      icon={Ban}
      tone="red"
      title={`${t.block}: ${customer.full_name || prettyPhone(customer.phone)}`}
      hint={t.blockWhy}
      onClose={onClose}
      onSubmit={async (close) => {
        if (!reason.trim()) return
        setBusy(true)
        if (await onBlock(reason.trim())) close()
        setBusy(false)
      }}
      footer={(close) => (
        <>
          <Button type="button" variant="ghost" colorPalette="gray" mr="auto" onClick={close}>{t.cancel}</Button>
          <Button type="submit" colorPalette="red" loading={busy} disabled={!reason.trim()}><Ban /> {t.block}</Button>
        </>
      )}
    >
      <Stack gap="3">
        <Labeled label={t.blockReason}><Input size="lg" data-autofocus placeholder={t.blockPh} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></Labeled>
        <Chips options={t.blockReasons} value={reason} onPick={setReason} />
      </Stack>
    </Modal>
  )
}
