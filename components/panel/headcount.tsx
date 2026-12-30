'use client'

import { useEffect, useState } from 'react'
import { Button, Flex, Grid, Input, Stack, Text } from '@chakra-ui/react'
import { formatMoment } from '@/lib/api'
import { Check, Clock, Pencil, Users } from 'lucide-react'
import { LONG_STAY, stayMinutes, usePanel, type StaffReservation } from './core'
import { Mark, Modal } from './ui'

const QUICK = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

/**
 * Сколько человек пришло на самом деле. Ничего не выбрано заранее: иначе в отчёт попадали бы места за столом, а не гости.
 * Одно нажатие на число сразу отправляет ответ; для больших компаний есть поле.
 */
export function HeadCount({ busy, onPick }: { busy: boolean; onPick: (n: number) => void }) {
  const { t } = usePanel()
  const [more, setMore] = useState('')
  const [picked, setPicked] = useState(0)
  const send = (n: number) => {
    if (n < 1 || n > 50) return
    setPicked(n)
    onPick(n)
  }
  return (
    <Stack gap="3" data-headcount>
      <Grid templateColumns="repeat(5, minmax(0, 1fr))" gap="2">
        {QUICK.map((n) => (
          <Button key={n} type="button" h="14" fontSize="xl" fontWeight="700" variant="surface" data-came={n} disabled={busy && picked !== n} loading={busy && picked === n} onClick={() => send(n)}>{n}</Button>
        ))}
      </Grid>
      <Flex gap="2" align="center">
        <Input size="lg" flex="1" inputMode="numeric" value={more} placeholder={t.came.more} aria-label={t.came.more} data-came-more
          onChange={(e) => setMore(e.target.value.replace(/\D/g, '').slice(0, 2))}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            if (!busy) send(Number(more))
          }} />
        <Button type="button" size="lg" data-came-send disabled={busy || !(Number(more) >= 1 && Number(more) <= 50)} onClick={() => send(Number(more))}><Check /> {t.came.ok}</Button>
      </Flex>
    </Stack>
  )
}

/** То же отдельным окном: для списка броней. */
export function HeadCountDialog({ booking: r, onSave, onClose }: { booking: StaffReservation; onSave: (n: number) => Promise<boolean>; onClose: () => void }) {
  const { t } = usePanel()
  const [busy, setBusy] = useState(false)
  return (
    <Modal size="sm" icon={Users} title={t.came.ask} hint={r.guests_came != null ? t.came.now(r.guests_came) : r.source !== 'site' && r.status !== 'confirmed' ? undefined : t.came.booked(r.guests)} onClose={onClose}>
      {(close) => (
        <HeadCount
          busy={busy}
          onPick={async (n) => {
            setBusy(true)
            if (await onSave(n)) close()
            setBusy(false)
          }}
        />
      )}
    </Modal>
  )
}

/** Сколько гость просидел: у сидящих счёт идёт сам, у ушедших — итог. Старым записям честно пишем «неизвестно». */
export function Stay({ r }: { r: StaffReservation }) {
  const { t, lang } = usePanel()
  const [now, setNow] = useState(() => Date.now())
  const sits = r.status === 'seated'
  useEffect(() => {
    if (!sits) return
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [sits])
  if (!sits && r.status !== 'completed') return null
  const m = stayMinutes(r, now)
  const at = (iso: string) => formatMoment(iso, lang, false)
  return (
    <Flex align="center" wrap="wrap" gap="2" rowGap="1" fontWeight="600" color={m === null ? 'gray.500' : 'gray.700'} data-stay={m ?? 'unknown'}>
      <Flex align="center" gap="1.5"><Clock size={17} /> {m === null ? t.stay.unknown : sits ? `${t.floor.since(at(r.seated_at!))} · ${t.stay.time(m)}` : `${at(r.seated_at!)}–${at(r.left_at!)} · ${t.stay.time(m)}`}</Flex>
      {sits && m !== null && m >= LONG_STAY && <Mark tone="yellow">{t.stay.long}</Mark>}
    </Flex>
  )
}

/** Число гостей в карточке. Гость уже пришёл — показываем пришедших, и число можно поправить нажатием. */
export function People({ r, onEdit }: { r: StaffReservation; onEdit?: () => void }) {
  const { t } = usePanel()
  const came = r.status === 'seated' || r.status === 'completed'
  if (!came || !onEdit) return <Flex align="center" gap="1.5"><Users size={17} /> {t.people(r.guests)}</Flex>
  return (
    <Button type="button" size="xs" variant="surface" colorPalette={r.guests_came == null ? 'yellow' : 'brand'} data-fix-came onClick={onEdit}>
      <Users />
      <Text as="span">{r.guests_came == null ? t.came.unknown : r.source !== 'staff' && r.guests_came !== r.guests ? t.came.of(r.guests_came, r.guests) : t.came.done(r.guests_came)}</Text>
      <Pencil />
    </Button>
  )
}
