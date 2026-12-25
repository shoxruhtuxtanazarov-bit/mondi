'use client'

import { useState } from 'react'
import { Avatar, Box, Button, CloseButton, Drawer, Flex, Grid, HStack, Input, Portal, Stack, Text } from '@chakra-ui/react'
import { Ban, Phone, ShieldCheck, ShoppingBag, UserX } from 'lucide-react'
import { errorText, formatMoment, pages, query, rows } from '@/lib/api'
import { formatPrice, phoneDigits } from '@/lib/format'
import { prettyPhone, searchTerm, telHref, useLater, useLoad, useOrderFromUrl, usePanel, type StaffOrder } from './core'
import { Await, Chips, Empty, Labeled, Mark, Modal, OrderMark, Pager, SearchField, Tap, TypeMark } from './ui'

type Customer = { id: number; phone: string; full_name: string | null; is_blocked?: boolean; block_reason?: string | null; blocked_reason?: string | null; createdAt?: string }

export function Customers() {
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

function CustomerDrawer({ customer: c, canBlock, onClose, onBlock }: { customer: Customer; canBlock: boolean; onClose: () => void; onBlock: () => void }) {
  const { t, lang, call, openOrder } = usePanel()
  const [open, setOpen] = useState(true)
  const path = '/staff/orders' + query({ phone: phoneDigits(c.phone), page: 1 })
  const { data, error } = useLoad(() => call<unknown>(path), path)
  const orders = rows<StaffOrder>(data)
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
              <Stack gap="5">
                <Button asChild size="lg"><a href={telHref(c.phone)}><Phone /> {prettyPhone(c.phone)}</a></Button>
                {c.is_blocked && <Box p="4" rounded="l2" bg="red.50" color="red.700"><Text fontWeight="700">{t.blocked}</Text><Text>{c.block_reason ?? c.blocked_reason}</Text></Box>}
                <Stack gap="2.5">
                  <HStack fontWeight="700"><ShoppingBag size={18} /> {t.orderHistory} {data !== null && `(${pages(data).count ?? orders.length})`}</HStack>
                  <Await error={error} ready={data !== null} rows={3} empty={!orders.length && <Text color="gray.600">{t.noOrders}</Text>}>
                    {orders.map((o) => (
                      <Tap key={o.id} type="button" p="3" borderWidth="1px" shadow="none" onClick={() => openOrder(o.id)}>
                        <Flex justify="space-between" gap="3"><Text fontWeight="700">№ {o.id}</Text><Text fontWeight="700" fontVariantNumeric="tabular-nums">{formatPrice(o.total)}</Text></Flex>
                        <Text fontSize="sm" color="gray.600" mb="2">{formatMoment(o.createdAt, lang)}</Text>
                        <Flex gap="1.5" wrap="wrap"><OrderMark status={o.status} /><TypeMark type={o.type} /></Flex>
                      </Tap>
                    ))}
                  </Await>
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
