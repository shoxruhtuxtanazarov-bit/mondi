'use client'

import { useState } from 'react'
import { Avatar, Box, Button, Flex, Grid, HStack, IconButton, Input, Stack, Text } from '@chakra-ui/react'
import { MessageSquareOff, MessagesSquare, Pencil, Phone, QrCode, Star, Store, Trash2, UserPlus, UserRound, UserX } from 'lucide-react'
import { errorText, formatMoment, rows } from '@/lib/api'
import { phoneDigits } from '@/lib/format'
import { cafeDay, prettyPhone, telHref, useLoad, usePanel } from './core'
import { QrDialog } from './qr'
import { Await, Card, Confirm, Empty, Failure, Labeled, Modal, PhoneField, Seg, Stars } from './ui'

type Span = 'day' | 'week' | 'month' | 'year' | 'all'
const SPANS: Span[] = ['day', 'week', 'month', 'year', 'all']
type Review = { id: number; full_name?: string | null; comment?: string | null; rating?: number | string | null; createdAt?: string | null }
type ReviewList = { totalComments?: number | string; avgRating?: number | string; comments?: Review[] }
type Waiter = { id: number; full_name?: string | null; phone_number?: string | null; role?: string | null; birthday?: string | null; totalComments?: number | string | null; avgRating?: number | string | null }

/** День, месяц или год «сегодня» по времени кафе: им сервер отбирает оценки за период. */
const spanValue = (span: Span) => (span === 'month' ? cafeDay().slice(0, 7) : span === 'year' ? cafeDay().slice(0, 4) : cafeDay())
const cafePath = (span: Span) => (span === 'all' ? '/comments/comment' : `/comments/comment-${span}/${spanValue(span)}`)
const waitersPath = (span: Span) => (span === 'all' ? '/employee' : `/employee/${span}/${spanValue(span)}`)
const waiterPath = (id: number, span: Span) => (span === 'all' ? `/comments/employee/${id}` : `/comments/employee-${span}/${id}/${spanValue(span)}`)

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const starsOf = (r: Review) => Math.min(5, Math.max(0, Math.round(num(r.rating))))
const average = (n: number) => n.toFixed(1).replace('.', ',')
const listOf = (data: unknown) => {
  const box = (data && typeof data === 'object' ? data : {}) as ReviewList
  const list = Array.isArray(box.comments) ? box.comments : rows<Review>(data)
  // Сервер отдаёт от старых к новым — на экране наоборот.
  return [...list].sort((a, b) => (Date.parse(b.createdAt ?? '') || 0) - (Date.parse(a.createdAt ?? '') || 0) || b.id - a.id)
}
/** Планшет подписывает отзыв без имени словом Anonymous. */
const nameOf = (v?: string | null) => (v && v.trim() && !/^anonymous$/i.test(v.trim()) ? v.trim() : '')

export function Reviews() {
  const { t } = usePanel()
  const [tab, setTab] = useState<'cafe' | 'waiters'>('cafe')
  // О кафе сначала показываем этот месяц, официантов — всех, иначе новых не видно.
  const [cafeSpan, setCafeSpan] = useState<Span>('month')
  const [waiterSpan, setWaiterSpan] = useState<Span>('all')
  const span = tab === 'cafe' ? cafeSpan : waiterSpan
  const [qr, setQr] = useState(false)
  return (
    <Stack gap="4" data-reviews={tab}>
      <Flex gap="3" wrap="wrap" align="center">
        <Seg label={t.reviews.view} value={tab} onChange={setTab} items={[{ value: 'cafe', label: t.reviews.tabs.cafe, icon: Store }, { value: 'waiters', label: t.reviews.tabs.waiters, icon: UserRound }]} />
        <Seg size="sm" label={t.reviews.period} value={span} onChange={tab === 'cafe' ? setCafeSpan : setWaiterSpan} items={SPANS.map((s) => ({ value: s, label: t.reviews.spans[s] }))} />
        <Button ml="auto" variant="outline" bg="white" rounded="full" data-qr-open onClick={() => setQr(true)}><QrCode /> {t.qr.open}</Button>
      </Flex>
      {qr && <QrDialog onClose={() => setQr(false)} />}
      {tab === 'cafe' ? <Cafe span={cafeSpan} /> : <Waiters span={waiterSpan} />}
    </Stack>
  )
}

/** Средняя оценка, число оценок и сколько каких звёзд поставили. */
function Summary({ list }: { list: Review[] }) {
  const { t } = usePanel()
  const total = list.length
  const avg = total ? list.reduce((sum, r) => sum + starsOf(r), 0) / total : 0
  return (
    <Card display="grid" gridTemplateColumns={{ base: 'minmax(0, 1fr)', md: 'auto minmax(0, 1fr)' }} gap={{ base: '4', md: '8' }} alignItems="center" data-summary>
      <Stack gap="1.5" align={{ base: 'center', md: 'start' }}>
        <Text color="gray.600" fontWeight="600" fontSize="sm">{t.reviews.average}</Text>
        <HStack gap="3" align="center">
          <Text data-avg fontSize="5xl" fontWeight="700" lineHeight="1" fontVariantNumeric="tabular-nums">{total ? average(avg) : '—'}</Text>
          <Stack gap="1">
            <Stars value={avg} size={20} />
            <Text data-count color="gray.600" fontWeight="600">{t.reviews.count(total)}</Text>
          </Stack>
        </HStack>
      </Stack>
      <Stack gap="1.5" minW="0">
        {[5, 4, 3, 2, 1].map((n) => {
          const count = list.filter((r) => starsOf(r) === n).length
          return (
            <HStack key={n} gap="2.5" data-bar={n} data-n={count}>
              <HStack gap="1" w="34px" flex="none" fontWeight="700" fontVariantNumeric="tabular-nums">{n} <Box color="warm.500" lineHeight="0"><Star size={14} fill="currentColor" /></Box></HStack>
              <Box flex="1" h="10px" rounded="full" bg="gray.100" overflow="hidden"><Box h="full" rounded="full" bg="warm.400" w={`${total ? (count / total) * 100 : 0}%`} transition="width .5s cubic-bezier(.22, 1, .36, 1)" /></Box>
              <Text w="34px" flex="none" textAlign="end" color="gray.700" fontWeight="600" fontVariantNumeric="tabular-nums">{count}</Text>
            </HStack>
          )
        })}
      </Stack>
    </Card>
  )
}

/** Один отзыв. Текст гостя выводится как обычный текст: разметка из него не работает. */
function ReviewCard({ r, onRemove }: { r: Review; onRemove: () => void }) {
  const { t, lang } = usePanel()
  const text = (r.comment ?? '').trim()
  return (
    <Card display="grid" gap="2" data-review={r.id}>
      <Flex align="center" gap="3" rowGap="1" wrap="wrap">
        <Stars value={starsOf(r)} size={18} />
        <Text fontWeight="700" color={nameOf(r.full_name) ? undefined : 'gray.600'}>{nameOf(r.full_name) || t.reviews.noName}</Text>
        <Text ml="auto" color="gray.600" fontSize="sm" fontVariantNumeric="tabular-nums">{r.createdAt ? formatMoment(r.createdAt, lang) : ''}</Text>
        <IconButton size="sm" variant="ghost" colorPalette="red" aria-label={t.reviews.remove} title={t.reviews.remove} data-remove-review onClick={onRemove}><Trash2 /></IconButton>
      </Flex>
      {text && <Text whiteSpace="pre-wrap">{text}</Text>}
    </Card>
  )
}

function useRemoveReview(after: () => void) {
  const { t, lang, call, say } = usePanel()
  const [removing, setRemoving] = useState<Review | null>(null)
  const dialog = removing && (
    <Confirm
      icon={Trash2}
      title={t.reviews.removeTitle}
      hint={t.reviews.removeHint}
      yes={t.remove}
      onClose={() => setRemoving(null)}
      onYes={async () => {
        try {
          await call(`/comments/${removing.id}`, { method: 'DELETE' })
          say(t.reviews.removed)
          after()
          return true
        } catch (err) {
          say(errorText(err, lang), true)
          return false
        }
      }}
    />
  )
  return { setRemoving, dialog }
}

function Cafe({ span }: { span: Span }) {
  const { t, call } = usePanel()
  const path = cafePath(span)
  const { data, error, reload } = useLoad(() => call<unknown>(path), path)
  const list = listOf(data)
  const { setRemoving, dialog } = useRemoveReview(() => void reload())
  return (
    <Await error={error} ready={data !== null} rows={4} height="92px">
      <Stack gap="4">
        <Summary list={list} />
        {list.length ? list.map((r) => <ReviewCard key={r.id} r={r} onRemove={() => setRemoving(r)} />) : <Empty icon={MessageSquareOff} title={span === 'all' ? t.reviews.none : t.reviews.noneSpan} />}
      </Stack>
      {dialog}
    </Await>
  )
}

function Waiters({ span }: { span: Span }) {
  const { t, lang, call, say } = usePanel()
  const path = waitersPath(span)
  const { data, error, reload } = useLoad(async () => rows<Waiter>(await call(path)), path)
  const [editing, setEditing] = useState<Waiter | 'new' | null>(null)
  const [removing, setRemoving] = useState<Waiter | null>(null)
  const [reading, setReading] = useState<Waiter | null>(null)
  // Сначала лучшие; те, кого ещё не оценивали, — в конце.
  const list = [...(data ?? [])].sort((a, b) => num(b.avgRating) - num(a.avgRating) || num(b.totalComments) - num(a.totalComments) || a.id - b.id)
  return (
    <Stack gap="4">
      <Flex gap="3" wrap="wrap" align="center">
        <Text flex="1" minW="240px" color="gray.600" fontSize="sm" lineHeight="1.45">{span === 'all' ? t.reviews.waiterHint : t.reviews.onlyRated}</Text>
        <Button size="lg" data-new-waiter onClick={() => setEditing('new')}><UserPlus /> {t.reviews.newWaiter}</Button>
      </Flex>
      <Await error={error} ready={Boolean(data)} empty={!list.length && <Empty icon={UserX} title={span === 'all' ? t.reviews.noWaiters : t.reviews.noRated} />}>
        <Grid templateColumns="repeat(auto-fill, minmax(min(100%, 320px), 1fr))" gap="4">
          {list.map((w) => {
            const count = num(w.totalComments)
            const name = w.full_name?.trim() || t.reviews.noName
            return (
              <Card key={w.id} display="grid" gap="4" data-waiter={w.id}>
                <HStack gap="3">
                  <Avatar.Root size="lg" colorPalette={count ? 'warm' : 'gray'}><Avatar.Fallback name={name} /></Avatar.Root>
                  <Box flex="1" minW="0">
                    <Text fontWeight="700" fontSize="lg" lineHeight="1.25">{name}</Text>
                    {count ? (
                      <HStack gap="2" mt="1" wrap="wrap">
                        <Stars value={num(w.avgRating)} />
                        <Text fontWeight="700" fontVariantNumeric="tabular-nums">{average(num(w.avgRating))}</Text>
                        <Text color="gray.600" fontSize="sm">{t.reviews.count(count)}</Text>
                      </HStack>
                    ) : (
                      <Text mt="1" color="gray.600" fontSize="sm">{t.reviews.notRated}</Text>
                    )}
                  </Box>
                </HStack>
                {w.phone_number && <Button asChild size="sm" variant="surface" justifyContent="flex-start"><a href={telHref(w.phone_number)}><Phone /> {prettyPhone(w.phone_number)}</a></Button>}
                <HStack gap="2">
                  <Button size="sm" variant="surface" flex="1" justifyContent="flex-start" disabled={!count} data-open-waiter onClick={() => setReading(w)}><MessagesSquare /> {t.reviews.open}</Button>
                  <IconButton size="sm" variant="surface" aria-label={`${t.reviews.edit}: ${name}`} title={t.reviews.edit} data-edit-waiter onClick={() => setEditing(w)}><Pencil /></IconButton>
                  <IconButton size="sm" variant="surface" colorPalette="red" aria-label={`${t.remove}: ${name}`} title={t.remove} data-remove-waiter onClick={() => setRemoving(w)}><Trash2 /></IconButton>
                </HStack>
              </Card>
            )
          })}
        </Grid>
      </Await>
      {editing && <WaiterDialog waiter={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onDone={() => (say(t.saved), void reload())} />}
      {reading && <WaiterReviews waiter={reading} span={span} onClose={() => setReading(null)} onChange={() => void reload()} />}
      {removing && (
        <Confirm
          icon={Trash2}
          title={t.reviews.removeWaiterTitle(removing.full_name?.trim() || t.reviews.noName)}
          hint={t.reviews.removeWaiterHint}
          yes={t.remove}
          onClose={() => setRemoving(null)}
          onYes={async () => {
            try {
              await call(`/employee/${removing.id}`, { method: 'DELETE' })
              say(t.reviews.waiterRemoved)
              return true
            } catch (err) {
              say(errorText(err, lang), true)
              return false
            } finally {
              void reload()
            }
          }}
        />
      )}
    </Stack>
  )
}

/** Что гости написали об одном официанте — за тот же период, что выбран в списке. */
function WaiterReviews({ waiter, span, onClose, onChange }: { waiter: Waiter; span: Span; onClose: () => void; onChange: () => void }) {
  const { t, call } = usePanel()
  const path = waiterPath(waiter.id, span)
  const { data, error, reload } = useLoad(() => call<unknown>(path), path)
  const list = listOf(data)
  const { setRemoving, dialog } = useRemoveReview(() => (void reload(), onChange()))
  return (
    <Modal icon={MessagesSquare} size="lg" title={waiter.full_name?.trim() || t.reviews.noName} hint={t.reviews.spans[span]} onClose={onClose}>
      <Await error={error} ready={data !== null} rows={3} height="92px">
        <Stack gap="3" data-waiter-reviews>
          <Summary list={list} />
          {list.length ? list.map((r) => <ReviewCard key={r.id} r={r} onRemove={() => setRemoving(r)} />) : <Empty icon={MessageSquareOff} title={t.reviews.noneSpan} />}
        </Stack>
      </Await>
      {dialog}
    </Modal>
  )
}

function WaiterDialog({ waiter, onClose, onDone }: { waiter: Waiter | null; onClose: () => void; onDone: () => void }) {
  const { t, lang, call } = usePanel()
  const before = { name: waiter?.full_name?.trim() ?? '', phone: waiter?.phone_number ? phoneDigits(waiter.phone_number) : '', birthday: (waiter?.birthday ?? '').slice(0, 10) }
  const [name, setName] = useState(before.name)
  const [phone, setPhone] = useState(before.phone)
  const [birthday, setBirthday] = useState(before.birthday)
  const [tried, setTried] = useState(false)
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  // Телефон у старых записей сервер может не отдать: при правке пустое поле значит «не трогать».
  const bad = { name: name.trim().length < 2, phone: waiter && !phone ? false : phone.length !== 9 }

  const submit = async (close: () => void) => {
    setTried(true)
    if (bad.name || bad.phone) return
    setBusy(true)
    setFailure('')
    try {
      if (waiter) {
        const body = {
          ...(name.trim() !== before.name ? { full_name: name.trim() } : {}),
          ...(phone && phone !== before.phone ? { phone_number: `+998${phone}` } : {}),
          ...(birthday && birthday !== before.birthday ? { birthday } : {}),
        }
        if (Object.keys(body).length) await call(`/employee/${waiter.id}`, { method: 'PUT', body })
      } else {
        await call('/employee', { method: 'POST', body: { full_name: name.trim(), phone_number: `+998${phone}`, role: 'ofitsiant', ...(birthday ? { birthday } : {}) } })
      }
      onDone()
      close()
    } catch (err) {
      setFailure(errorText(err, lang))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      icon={waiter ? Pencil : UserPlus}
      title={waiter ? before.name || t.reviews.edit : t.reviews.newWaiter}
      hint={t.reviews.waiterRole}
      onClose={onClose}
      onSubmit={submit}
      footer={(close) => (
        <>
          <Button type="button" variant="ghost" colorPalette="gray" mr="auto" onClick={close}>{t.cancel}</Button>
          <Button type="submit" size="lg" loading={busy} data-save-waiter>{waiter ? t.save : t.create}</Button>
        </>
      )}
    >
      <Stack gap="4">
        {failure && <Failure>{failure}</Failure>}
        <Labeled label={t.name} error={tried && bad.name && t.reviews.errName}><Input size="lg" data-autofocus={waiter ? undefined : true} value={name} maxLength={100} autoComplete="off" onChange={(e) => setName(e.target.value)} /></Labeled>
        <Labeled label={t.phone} error={tried && bad.phone && t.errors.phone}><PhoneField value={phone} onChange={setPhone} /></Labeled>
        <Labeled label={t.reviews.birthday} hint={t.reviews.optional}><Input size="lg" type="date" value={birthday} max={cafeDay()} onChange={(e) => setBirthday(e.target.value)} /></Labeled>
      </Stack>
    </Modal>
  )
}
