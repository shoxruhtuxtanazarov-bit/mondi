'use client'

import { useEffect, useMemo, useState } from 'react'
import { Box, Button, Center, chakra, Flex, Grid, Heading, HStack, IconButton, Input, Link, Stack, Text, Timeline, useBreakpointValue } from '@chakra-ui/react'
import { Archive, ArrowRight, Ban, Bike, Check, CircleAlert, CircleUser, Clock, Copy, History, Layers, MapPin, MessageSquare, Navigation, PartyPopper, Phone, PhoneCall, ReceiptText, RefreshCw, SearchX, Timer, Truck, Wallet } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { errorText, formatMoment, isFinal, ORDER_STATUS, ORDER_TYPE, orderPath, PAYMENT, type OrderStatus, type OrderType, type PaymentMethod } from '@/lib/api'
import { formatPrice } from '@/lib/format'
import { LINK_NAME, readComment } from '@/lib/pay'
import { copyText, goTo, guestName, guestPhone, matchOrder, person, prettyPhone, telHref, useLoad, usePanel, type StaffOrder } from './core'
import { pollEvery } from './live'
import { Await, callPartner, Card, Chips, DISPATCH_TONE, DispatchMark, Empty, Failure, Labeled, linkPaid, Mark, Modal, MoneyField, ORDER_LOOK, partnerEta, partnerStage, PayMark, SearchField, Seg, sendsLater, TYPE_ICON, TypeMark, unpaidOnline } from './ui'

const COLUMNS = ['pending', 'preparing', 'ready', 'on_the_way'] as const
type Column = (typeof COLUMNS)[number]

function useStatus(onDone?: () => void) {
  const { call, say, lang, refresh } = usePanel()
  const [busy, setBusy] = useState(false)
  const change = async (id: number, status: OrderStatus, note?: string) => {
    setBusy(true)
    try {
      await call(`/staff/orders/${id}/status`, { method: 'PATCH', body: { status, ...(note ? { note } : {}) } })
      say(`№ ${id}: ${ORDER_STATUS[lang][status]}`)
      return true
    } catch (err) {
      say(errorText(err, lang), true)
      return false
    } finally {
      setBusy(false)
      onDone?.()
      refresh()
    }
  }
  return { busy, change }
}

/** «Отправить ещё раз» в Tez Yetkaz. */
function useResend(onDone?: () => void) {
  const { t, call, say, lang, refresh } = usePanel()
  const [busy, setBusy] = useState(false)
  const resend = async (id: number) => {
    setBusy(true)
    try {
      await call(`/staff/orders/${id}/dispatch`, { method: 'POST' })
      say(`№ ${id}: ${t.dispatch.retried}`)
    } catch (err) {
      say(errorText(err, lang), true)
    } finally {
      setBusy(false)
      onDone?.()
      refresh()
    }
  }
  return { busy, resend }
}
const canResend = (o: StaffOrder) => (o.dispatch?.status === 'failed' || o.dispatch?.status === 'not_configured') && (o.status === 'preparing' || o.status === 'ready')
/** После подтверждения доставку ведёт Tez Yetkaz: статусы приходят от них, кнопки оператора — запасные. */
const partnerLed = (o: StaffOrder) => o.type === 'delivery' && o.status !== 'pending'

/* ---------- доска ---------- */

export function Board() {
  const { t, lang, orders } = usePanel()
  const [q, setQ] = useState('')
  const [type, setType] = useState<OrderType | 'all'>('all')
  const [column, setColumn] = useState<Column>('pending')
  const narrow = useBreakpointValue({ base: true, xl: false }, { ssr: false })
  // «12 мин» на карточках пересчитывается с каждым опросом.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => setNow(Date.now()), [orders])

  const found = useMemo(() => (orders ?? []).filter((o) => matchOrder(o, q)), [orders, q])
  const shown = type === 'all' ? found : found.filter((o) => o.type === type)
  const by = (status: Column) => shown.filter((o) => o.status === status).sort((a, b) => String(a.scheduled_at ?? a.createdAt ?? '').localeCompare(String(b.scheduled_at ?? b.createdAt ?? '')))
  // На телефоне видна одна колонка: если искомый заказ в другой, показываем её.
  const visible = narrow && !by(column).length && q ? (COLUMNS.find((s) => by(s).length) ?? column) : column

  return (
    <Stack gap="5">
      <Flex gap="3" wrap="wrap" align="center">
        <SearchField value={q} onChange={setQ} placeholder={t.searchOrders} />
        <Seg
          label={t.type}
          value={type}
          onChange={setType}
          items={[{ value: 'all', label: t.all, icon: Layers, count: found.length }, ...(['delivery', 'pickup', 'dine_in'] as const).map((key) => ({ value: key, label: ORDER_TYPE[lang][key], icon: TYPE_ICON[key], count: found.filter((o) => o.type === key).length }))]}
        />
      </Flex>
      {narrow && (
        <Seg label={t.status} value={visible} onChange={setColumn} items={COLUMNS.map((s) => ({ value: s, label: ORDER_STATUS[lang][s], icon: ORDER_LOOK[s].icon, count: by(s).length, tone: s === 'pending' ? 'warm' : undefined }))} />
      )}
      <Await ready={Boolean(orders)} rows={3} height="180px">
        {q && !found.length ? (
          <Empty icon={SearchX} title={t.nothingActive}>
            <Button variant="outline" bg="white" rounded="full" onClick={() => goTo(`/panel/archive?q=${encodeURIComponent(q)}`)}><Archive /> {t.inArchive}</Button>
          </Empty>
        ) : (
          <Grid templateColumns={{ base: 'minmax(0, 1fr)', xl: 'repeat(4, minmax(0, 1fr))' }} gap="4" alignItems="start">
            {(narrow ? [visible] : COLUMNS).map((status) => {
              const list = by(status)
              const { icon: Icon, tone } = ORDER_LOOK[status]
              return (
                <Stack as="section" key={status} gap="3" minW="0" aria-label={ORDER_STATUS[lang][status]}>
                  <HStack hideBelow="xl" gap="2.5" colorPalette={tone} px="1">
                    <Center boxSize="9" rounded="l1" bg="colorPalette.muted" color="colorPalette.fg"><Icon size={19} /></Center>
                    <Heading as="h2" size="md" lineHeight="1.2">{ORDER_STATUS[lang][status]}</Heading>
                    <Center ml="auto" minW="7" h="7" px="2" rounded="full" bg={list.length ? 'colorPalette.muted' : 'gray.200'} color={list.length ? 'colorPalette.fg' : 'gray.600'} fontWeight="700" fontSize="sm">{list.length}</Center>
                  </HStack>
                  <AnimatePresence mode="popLayout" initial={false}>
                    {list.map((o) => (
                      <motion.div key={o.id} layout layoutId={`order-${o.id}`} initial={{ opacity: 0, scale: 0.92, y: 16 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.92 }} transition={{ type: 'spring', stiffness: 420, damping: 36 }}>
                        <OrderCard order={o} now={now} />
                      </motion.div>
                    ))}
                    {!list.length && (
                      <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                        {status === 'pending' && !q ? (
                          <Stack align="center" textAlign="center" gap="2" p="6" rounded="l3" borderWidth="2px" borderStyle="dashed" borderColor="gray.200" color="gray.600"><PartyPopper size={26} /><Text>{t.calm}</Text></Stack>
                        ) : (
                          <Text textAlign="center" p="5" rounded="l3" borderWidth="2px" borderStyle="dashed" borderColor="gray.200" color="gray.600">{t.empty}</Text>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </Stack>
              )
            })}
          </Grid>
        )}
      </Await>
    </Stack>
  )
}

function OrderCard({ order: o, now }: { order: StaffOrder; now: number }) {
  const { t, lang, openOrder } = usePanel()
  const { busy, change } = useStatus()
  const { busy: sending, resend } = useResend()
  const [rejecting, setRejecting] = useState(false)
  const next = o.allowed_statuses?.find((s) => s !== 'cancelled' && s !== 'pending')
  const fresh = o.status === 'pending'
  // Без времени создания таймер не показываем: «NaN мин» хуже, чем его отсутствие.
  const made = new Date(o.createdAt).getTime()
  const timed = Number.isFinite(made)
  const minutes = timed ? Math.max(0, Math.floor((now - made) / 60_000)) : 0
  // Заказ «к времени» не опаздывает, пока время не подошло.
  const late = !o.scheduled_at && (o.status === 'pending' ? minutes >= 10 : o.status === 'preparing' && minutes >= 45)
  const Icon = TYPE_ICON[o.type]
  const look = ORDER_LOOK[o.status]
  const extra = (o.items?.length ?? 0) - 4
  return (
    <Card position="relative" p="0" overflow="hidden" transition="box-shadow .25s" _hover={{ shadow: 'lift' }} colorPalette={look.tone} borderTopWidth="4px" borderTopColor="colorPalette.solid">
      <Stack gap="2.5" p="4" pb="3">
        <HStack gap="2.5">
          <Center boxSize="9" rounded="l1" bg="colorPalette.muted" color="colorPalette.fg" flex="none" title={ORDER_TYPE[lang][o.type]}><Icon size={18} /></Center>
          {/* Нажать можно на всю карточку: кнопка с номером растянута поверх неё. */}
          <chakra.button type="button" fontWeight="700" fontSize="lg" cursor="pointer" onClick={() => openOrder(o.id)} _after={{ content: '""', position: 'absolute', inset: '0' }} focusVisibleRing="outside" aria-label={`${t.order} № ${o.id}`}>№ {o.id}</chakra.button>
          <HStack ml="auto" gap="1" px="2.5" py="1" rounded="full" fontSize="sm" fontWeight="600" bg={late ? 'red.100' : 'gray.100'} color={late ? 'red.700' : 'gray.600'} whiteSpace="nowrap" visibility={timed ? undefined : 'hidden'}>
            <Box animation={late ? 'swing 2.4s infinite' : undefined}><Timer size={15} /></Box>{t.minutes(minutes)}
          </HStack>
        </HStack>
        {o.scheduled_at && <HStack gap="1.5" fontWeight="700" color="warm.700"><Clock size={16} /> {t.by} {formatMoment(o.scheduled_at, lang)}</HStack>}
        <Box>
          <Text fontWeight="700">{guestName(o) || t.noName}</Text>
          {guestPhone(o) && <Link position="relative" zIndex="1" href={telHref(guestPhone(o))} color="brand.700" fontWeight="600" fontVariantNumeric="tabular-nums"><Phone size={14} /> {prettyPhone(guestPhone(o))}</Link>}
        </Box>
        <Stack as="ul" gap="0.5" listStyleType="none">
          {o.items?.slice(0, 4).map((x, i) => <li key={i}><chakra.b color="brand.700" mr="1">{x.quantity}×</chakra.b> {x.name}</li>)}
          {extra > 0 && <chakra.li color="gray.600">{t.moreItems(extra)}</chakra.li>}
        </Stack>
        {o.address && <HStack align="start" gap="1.5" color="gray.600" lineHeight="1.35"><Box mt="0.5" flex="none"><MapPin size={16} /></Box> {o.address}</HStack>}
        {readComment(o.comment).text && <HStack align="start" gap="2" px="3" py="2" rounded="l1" bg="warm.50" color="warm.800" lineHeight="1.35"><Box mt="0.5" flex="none"><MessageSquare size={15} /></Box> {readComment(o.comment).text}</HStack>}
        <Flex wrap="wrap" gap="1.5">
          <DispatchMark order={o} />
          <PayMark order={o} />
          {o.dispatch?.courier_name && <Mark icon={Bike} tone="purple">{o.dispatch.courier_name}</Mark>}
        </Flex>
      </Stack>
      <HStack px="4" pb="4" gap="2.5" wrap="wrap">
        <Text fontWeight="700" fontSize="xl" fontVariantNumeric="tabular-nums" mr="auto">{formatPrice(o.total)}</Text>
        {canResend(o) && <Button position="relative" zIndex="1" flex="1 1 auto" colorPalette="red" loading={sending} onClick={() => resend(o.id)}><RefreshCw /> {t.dispatch.retry}</Button>}
        {fresh && o.allowed_statuses?.includes('cancelled') && <Button position="relative" zIndex="1" variant="outline" colorPalette="red" bg="white" onClick={() => setRejecting(true)}><Ban /> {t.reject}</Button>}
        {next && !canResend(o) && (
          <Button position="relative" zIndex="1" flex="1 1 auto" variant={partnerLed(o) ? 'outline' : 'solid'} bg={partnerLed(o) ? 'white' : undefined} loading={busy} onClick={() => change(o.id, next)}>
            {fresh && <Check />} {t.act[next]} {!fresh && <ArrowRight />}
          </Button>
        )}
      </HStack>
      {rejecting && <RejectDialog id={o.id} onClose={() => setRejecting(false)} />}
    </Card>
  )
}

/* ---------- заказ целиком ---------- */

export function OrderDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const { t, lang, call, say, refresh, version, live } = usePanel()
  const { data: o, error, reload } = useLoad(() => call<StaffOrder>(`/staff/orders/${id}`), `${id}#${version}`, pollEvery(live))
  const { busy, change } = useStatus(() => void reload())
  const { busy: sending, resend } = useResend(() => void reload())
  const [cancelling, setCancelling] = useState(false)
  const [reason, setReason] = useState('')
  const [reasonBad, setReasonBad] = useState(false)
  const [fee, setFee] = useState<string | null>(null)

  const patch = async (body: { delivery_fee?: number; payment_method?: PaymentMethod }) => {
    try {
      await call(`/staff/orders/${id}`, { method: 'PATCH', body })
      say(t.saved)
      setFee(null)
    } catch (err) {
      say(errorText(err, lang), true)
      // Сервер отказал (например, цену доставки уже назначает Tez Yetkaz): возвращаем в поле настоящее значение.
      setFee(null)
    }
    void reload()
    refresh()
  }
  const cancel = async () => {
    if (reason.trim().length < 2) return setReasonBad(true)
    if (await change(id, 'cancelled', reason.trim())) setCancelling(false)
  }
  const next = o?.allowed_statuses?.filter((s) => s !== 'cancelled') ?? []
  const canCancel = o?.allowed_statuses?.includes('cancelled')
  const fresh = o?.status === 'pending'
  const led = Boolean(o && partnerLed(o))
  const d = o?.dispatch

  return (
    <Modal
      size="xl"
      title={`${t.order} № ${id}`}
      hint={o && formatMoment(o.createdAt, lang)}
      icon={o ? TYPE_ICON[o.type] : ReceiptText}
      tone={o ? ORDER_LOOK[o.status].tone : 'brand'}
      onClose={onClose}
      footer={
        o && (canCancel || next.length > 0) ? (
          cancelling ? (
            <>
              <Button variant="ghost" colorPalette="gray" mr="auto" onClick={() => setCancelling(false)}>{t.cancel}</Button>
              <Button colorPalette="red" size="lg" loading={busy} onClick={cancel}><Ban /> {fresh ? t.reject : t.confirmCancel}</Button>
            </>
          ) : (
            <>
              {canCancel && <Button variant={fresh ? 'outline' : 'ghost'} size={fresh ? 'lg' : 'md'} colorPalette="red" mr="auto" onClick={() => setCancelling(true)}><Ban /> {fresh ? t.reject : t.act.cancelled}</Button>}
              {next.map((s) => (
                <Button key={s} size="lg" flex={{ base: '1', md: 'none' }} variant={led ? 'outline' : 'solid'} loading={busy} onClick={() => change(id, s)}>
                  {fresh && <Check />} {t.act[s]} {!fresh && <ArrowRight />}
                </Button>
              ))}
            </>
          )
        ) : undefined
      }
    >
      <Await error={o ? '' : error} ready={Boolean(o)} rows={3}>
        {o && (
          <Stack gap="5">
            {o.status === 'cancelled' ? <Failure>{[ORDER_STATUS[lang].cancelled, o.cancel_reason].filter(Boolean).join(': ')}</Failure> : <Steps order={o} />}

            {cancelling && (
              <Stack gap="3" p="4" rounded="l3" bg="red.50" animation="rise .3s">
                <Labeled label={t.reason} error={reasonBad && t.reasonNeed}>
                  <Input size="lg" autoFocus placeholder={t.reasonPh} value={reason} maxLength={300} onChange={(e) => (setReason(e.target.value), setReasonBad(false))} onKeyDown={(e) => e.key === 'Enter' && void cancel()} />
                </Labeled>
                <Chips options={t.reasons} value={reason} onPick={(v) => (setReason(v), setReasonBad(false))} />
              </Stack>
            )}

            {callPartner(o) && (
              <HStack role="alert" gap="3" p="4" rounded="l3" bg="red.600" color="white" fontWeight="700" animation="rise .3s"><PhoneCall size={22} /> <Text>{t.dispatch.callRequired}</Text></HStack>
            )}
            {d && (
              <Flex wrap="wrap" align="center" gap="3" p="4" rounded="l3" colorPalette={DISPATCH_TONE[d.status] ?? 'gray'} bg="colorPalette.subtle" color="colorPalette.fg" data-dispatch={d.status}>
                <Center boxSize="10" rounded="l2" bg="colorPalette.muted" flex="none" animation={(d.status === 'queued' || d.status === 'sending') && !sendsLater(d) ? 'pulse 1.4s infinite' : undefined}>{d.status === 'failed' ? <CircleAlert size={21} /> : sendsLater(d) ? <Clock size={21} /> : <Truck size={21} />}</Center>
                <Box flex="1 1 220px" minW="0">
                  <Text fontWeight="700">{sendsLater(d) ? t.dispatch.later(formatMoment(sendsLater(d), lang, new Date(sendsLater(d)!).toDateString() !== new Date().toDateString())) : (t.dispatch.status[d.status] ?? d.status)}</Text>
                  {partnerStage(d) && <Text fontWeight="600" data-partner={d.partner_status}>{t.dispatch.partner[partnerStage(d)!]}{partnerEta(d) > 0 && ` · ${t.dispatch.eta(partnerEta(d))}`}</Text>}
                  <Text fontSize="sm">{[d.external_id && `${t.dispatch.number}: ${d.external_id}`, d.last_error, (d.attempts ?? 0) > 1 && t.dispatch.attempts(d.attempts!)].filter(Boolean).join(' · ')}</Text>
                </Box>
                {canResend(o) && <Button colorPalette="red" loading={sending} onClick={() => resend(id)}><RefreshCw /> {t.dispatch.retry}</Button>}
              </Flex>
            )}
            {led && !d && next.length > 0 && <Text fontSize="sm" color="gray.600">{t.dispatch.auto}</Text>}

            {unpaidOnline(o) && (
              <Flex wrap="wrap" align="center" gap="3" p="4" rounded="l3" bg="warm.50" color="warm.800">
                <Wallet size={20} /> <Text flex="1 1 200px" fontWeight="600">{t.switchPay}</Text>
                {(['cash', 'card_on_delivery'] as const).map((m) => <Button key={m} colorPalette="warm" onClick={() => patch({ payment_method: m })}>{PAYMENT[lang][m]}</Button>)}
              </Flex>
            )}

            <Grid templateColumns={{ base: 'minmax(0, 1fr)', md: 'minmax(0, 1.1fr) minmax(0, 1fr)' }} gap="5" alignItems="start">
              <Stack gap="3" p="4" rounded="l3" bg="gray.50">
                <HStack gap="2" fontWeight="700"><ReceiptText size={18} /> {t.bill}</HStack>
                <Stack gap="2">
                  {o.items.map((x, i) => (
                    <Flex key={i} justify="space-between" gap="4"><Text><chakra.b color="brand.700">{x.quantity}×</chakra.b> {x.name}</Text><Text fontVariantNumeric="tabular-nums" whiteSpace="nowrap">{formatPrice(x.sum)}</Text></Flex>
                  ))}
                  {o.type === 'delivery' && <Flex justify="space-between" color="gray.600"><Text>{t.delivery}</Text><Text fontVariantNumeric="tabular-nums">{formatPrice(o.delivery_fee)}</Text></Flex>}
                </Stack>
                <Flex justify="space-between" align="baseline" borderTopWidth="1px" pt="3"><Text fontWeight="700">{t.total}</Text><Text fontWeight="700" fontSize="2xl" fontVariantNumeric="tabular-nums">{formatPrice(o.total)} <chakra.small fontSize="sm" fontWeight="600">{t.currency}</chakra.small></Text></Flex>
                <Flex wrap="wrap" gap="1.5"><PayMark order={o} /><TypeMark type={o.type} /></Flex>
              </Stack>

              <Stack gap="4">
                <Fact icon={CircleUser} label={t.guest}>
                  <Text fontWeight="700">{guestName(o) || t.noName}</Text>
                  {guestPhone(o) && <Button asChild mt="1.5" size="sm" variant="surface" rounded="full"><a href={telHref(guestPhone(o))}><Phone /> {prettyPhone(guestPhone(o))}</a></Button>}
                </Fact>
                <Fact icon={Clock} label={t.when}><Text fontWeight="600">{o.scheduled_at ? formatMoment(o.scheduled_at, lang) : t.asap}</Text></Fact>
                {o.address && (
                  <Fact icon={MapPin} label={t.address}>
                    <Text fontWeight="600">{o.address}</Text>
                    <HStack mt="1.5">
                      {o.lat != null && <Button asChild size="sm" variant="surface" rounded="full"><a href={`https://yandex.uz/maps/?pt=${o.lng},${o.lat}&z=17`} target="_blank" rel="noopener noreferrer"><Navigation /> {t.onMap}</a></Button>}
                      <IconButton size="sm" variant="surface" rounded="full" aria-label={t.copyAddress} title={t.copyAddress} onClick={async () => (await copyText(o.address!)) && say(t.copied)}><Copy /></IconButton>
                    </HStack>
                  </Fact>
                )}
                {d?.courier_name && (
                  <Fact icon={Bike} label={t.courier}>
                    <Text fontWeight="700">{d.courier_name}</Text>
                    {d.courier_phone && <Button asChild mt="1.5" size="sm" variant="surface" rounded="full"><a href={telHref(d.courier_phone)}><Phone /> {prettyPhone(d.courier_phone)}</a></Button>}
                  </Fact>
                )}
                {linkPaid(o) && !isFinal(o.status) && <Fact icon={Wallet} label={t.linkPay}><Text data-linkpay px="3" py="2" rounded="l1" bg="warm.100" color="warm.900" fontWeight="600" lineHeight="1.4">{t.linkPayHint(LINK_NAME[linkPaid(o)!], o.id)}</Text></Fact>}
                {readComment(o.comment).text && <Fact icon={MessageSquare} label={t.comment}><Text px="3" py="2" rounded="l1" bg="warm.50" color="warm.800" fontWeight="600">{readComment(o.comment).text}</Text></Fact>}
              </Stack>
            </Grid>

            {/* Цена доставки меняется только до подтверждения: потом заказ уже у Tez Yetkaz. */}
            {fresh && o.type === 'delivery' && o.payment_status === 'unpaid' && (
              <Grid templateColumns={{ base: 'minmax(0, 1fr)', md: '240px minmax(0, 1fr)' }} gap="4" alignItems="end">
                <form onSubmit={(e) => {
                  e.preventDefault()
                  if (fee !== null) void patch({ delivery_fee: Number(fee) || 0 })
                }}>
                  <Labeled label={t.fee}>
                    <MoneyField value={fee ?? String(Number(o.delivery_fee) || 0)} onChange={setFee} end={fee !== null && Number(fee) !== Number(o.delivery_fee) ? <IconButton type="submit" size="xs" aria-label={t.save} animation="pop-in .25s"><Check /></IconButton> : <Text fontSize="sm">{t.currency}</Text>} />
                  </Labeled>
                </form>
                <Text fontSize="sm" color="gray.600" pb="2">{t.dispatch.beforeConfirm}</Text>
              </Grid>
            )}

            {Boolean(o.history?.length) && (
              <Box>
                <HStack gap="2" fontWeight="700" mb="3"><History size={18} /> {t.history}</HStack>
                <Timeline.Root size="sm" variant="subtle">
                  {o.history!.map((h, i) => {
                    const { icon: Icon, tone } = ORDER_LOOK[h.status] ?? ORDER_LOOK.pending
                    return (
                      <Timeline.Item key={h.id ?? i}>
                        <Timeline.Connector>
                          <Timeline.Separator />
                          <Timeline.Indicator colorPalette={tone} bg="colorPalette.muted" color="colorPalette.fg"><Icon /></Timeline.Indicator>
                        </Timeline.Connector>
                        <Timeline.Content pb="4">
                          <Timeline.Title>{ORDER_STATUS[lang][h.status] ?? h.status} <chakra.time fontWeight="400" color="gray.600">{formatMoment(h.createdAt, lang)}</chakra.time></Timeline.Title>
                          <Timeline.Description>{[person(h.changed_by ?? h.admin), h.note].filter(Boolean).join(' · ')}</Timeline.Description>
                        </Timeline.Content>
                      </Timeline.Item>
                    )
                  })}
                </Timeline.Root>
              </Box>
            )}
          </Stack>
        )}
      </Await>
    </Modal>
  )
}

/** Путь заказа: видно, где он сейчас и что дальше. */
function Steps({ order: o }: { order: StaffOrder }) {
  const { lang } = usePanel()
  const path = orderPath(o.type)
  const at = path.indexOf(o.status)
  return (
    <Grid as="ol" listStyleType="none" templateColumns={`repeat(${path.length}, minmax(0, 1fr))`} aria-label={ORDER_STATUS[lang][o.status]}>
      {path.map((s, i) => {
        const Icon = i < at ? Check : ORDER_LOOK[s].icon
        return (
          <Stack as="li" key={s} align="center" gap="1.5" position="relative" textAlign="center" aria-current={i === at ? 'step' : undefined}>
            {i > 0 && (
              <Box position="absolute" top="18px" right="50%" w="100%" h="4px" bg="gray.200" overflow="hidden" zIndex="0">
                <Box h="100%" bg="brand.500" transformOrigin="left" transition="transform .6s" transform={`scaleX(${i <= at ? 1 : 0})`} />
              </Box>
            )}
            <Center position="relative" zIndex="1" boxSize="10" rounded="full" transition="all .4s" bg={i <= at ? 'brand.600' : 'gray.200'} color={i <= at ? 'white' : 'gray.500'} ring={i === at ? '4px' : undefined} ringColor="brand.100" scale={i === at ? '1.08' : undefined}><Icon size={19} /></Center>
            <Text fontSize={{ base: '2xs', md: 'sm' }} fontWeight={i === at ? '700' : '500'} color={i <= at ? 'gray.950' : 'gray.600'} lineHeight="1.2">{ORDER_STATUS[lang][s]}</Text>
          </Stack>
        )
      })}
    </Grid>
  )
}

function Fact({ icon: Icon, label, children }: { icon: typeof Clock; label: string; children: React.ReactNode }) {
  return (
    <HStack align="start" gap="3">
      <Center boxSize="9" rounded="l1" bg="brand.50" color="brand.700" flex="none"><Icon size={18} /></Center>
      <Box minW="0" flex="1"><Text fontSize="sm" color="gray.600">{label}</Text>{children}</Box>
    </HStack>
  )
}

/** «Отказать» прямо с доски: причина обязательна, её увидит гость. */
function RejectDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const { t } = usePanel()
  const { busy, change } = useStatus()
  const [reason, setReason] = useState('')
  const [bad, setBad] = useState(false)
  const submit = async (close: () => void) => {
    if (reason.trim().length < 2) return setBad(true)
    if (await change(id, 'cancelled', reason.trim())) close()
  }
  return (
    <Modal
      alert
      size="sm"
      title={`${t.rejectTitle} № ${id}`}
      hint={t.rejectHint}
      icon={Ban}
      tone="red"
      onClose={onClose}
      footer={(close) => (
        <>
          <Button variant="ghost" colorPalette="gray" mr="auto" onClick={close}>{t.cancel}</Button>
          <Button colorPalette="red" size="lg" loading={busy} onClick={() => void submit(close)}><Ban /> {t.reject}</Button>
        </>
      )}
    >
      {(close) => (
        <Stack gap="3">
          <Labeled label={t.reason} error={bad && t.reasonNeed}>
            <Input size="lg" data-autofocus placeholder={t.reasonPh} value={reason} maxLength={300} onChange={(e) => (setReason(e.target.value), setBad(false))} onKeyDown={(e) => e.key === 'Enter' && void submit(close)} />
          </Labeled>
          <Chips options={t.reasons} value={reason} onPick={(v) => (setReason(v), setBad(false))} />
        </Stack>
      )}
    </Modal>
  )
}
