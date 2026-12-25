'use client'

import { useRef, useState } from 'react'
import { Avatar, Box, Button, chakra, Flex, Grid, HStack, IconButton, Input, Stack, Switch, Text } from '@chakra-ui/react'
import { Bike, Copy, Crown, Headset, KeyRound, Layers, PartyPopper, Pencil, Phone, ShieldCheck, Trash2, UserPlus, UserX, type LucideIcon } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { errorText, rows } from '@/lib/api'
import { normalize, phoneDigits } from '@/lib/format'
import { copyText, prettyPhone, searchTerm, telHref, useLoad, useOrderFromUrl, usePanel, type Role, type Staff } from './core'
import { Await, Card, Confirm, Empty, Failure, Labeled, Mark, Modal, PasswordField, PhoneField, ROLE_TONE, SearchField, Seg } from './ui'

const ROLE_ICON: Record<Role, LucideIcon> = { SUPER_ADMIN: Crown, ADMIN: ShieldCheck, OPERATOR: Headset, COURIER: Bike }
const GOOD_PASSWORD = /^(?=.*\p{L})(?=.*\d).{8,}$/u

/** Легко продиктовать: без похожих букв и цифр вроде O и 0. */
function inventPassword() {
  const pick = (set: string, n: number) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => set[x % set.length]).join('')
  return `${pick('ABCDEFGHJKMNPQRSTUVWXYZ', 1)}${pick('abcdefghjkmnpqrstuvwxyz', 5)}${pick('23456789', 4)}`
}

type Made = { name: string; phone: string; password: string }

export function Users() {
  const { t, lang, me, call, say } = usePanel()
  const { data, error, reload } = useLoad(async () => rows<Staff>(await call('/admin')), 'users')
  const [q, setQ] = useState('')
  const [role, setRole] = useState<Role | 'all'>('all')
  const [editing, setEditing] = useState<Staff | 'new' | null>(null)
  const [removing, setRemoving] = useState<Staff | null>(null)
  const [ready, setReady] = useState<Made | null>(null)
  useOrderFromUrl('new', () => setEditing('new'))

  const term = normalize(searchTerm(q))
  const found = (data ?? []).filter((u) => !term || normalize(`${u.name} ${u.phone}`).includes(term))
  const list = role === 'all' ? found : found.filter((u) => u.role === role)
  const act = async (run: () => Promise<unknown>) => {
    try {
      await run()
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
      <Flex gap="3" wrap="wrap" align="center">
        <SearchField value={q} onChange={setQ} placeholder={t.searchUser} />
        <Button size="lg" ml={{ md: 'auto' }} onClick={() => setEditing('new')}><UserPlus /> {t.newUser}</Button>
      </Flex>
      <Seg label={t.role} value={role} onChange={setRole} items={[{ value: 'all', label: t.all, icon: Layers, count: found.length }, ...(['OPERATOR', 'ADMIN', 'SUPER_ADMIN'] as const).map((r) => ({ value: r, label: t.roles[r], icon: ROLE_ICON[r], count: found.filter((u) => u.role === r).length }))]} />
      <Await error={error} ready={Boolean(data)} empty={!list.length && <Empty icon={UserX} title={t.nothing} />}>
        <Grid templateColumns="repeat(auto-fill, minmax(min(100%, 330px), 1fr))" gap="4">
          <AnimatePresence mode="popLayout" initial={false}>
            {list.map((u) => {
              const on = u.is_active !== false
              const mine = u.id === me.id
              return (
                <motion.div key={u.id} layout initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.94 }} transition={{ type: 'spring', stiffness: 420, damping: 36 }}>
                  <Card display="grid" gap="4">
                    <HStack gap="3">
                      <Avatar.Root size="lg" colorPalette={on ? (ROLE_TONE[u.role] ?? 'gray') : 'gray'}><Avatar.Fallback name={u.name} /></Avatar.Root>
                      <Box flex="1" minW="0">
                        <Text fontWeight="700" fontSize="lg" lineHeight="1.25">{u.name} {mine && <chakra.span color="gray.600" fontWeight="500" fontSize="sm">({t.you})</chakra.span>}</Text>
                        <Mark mt="1" icon={ROLE_ICON[u.role]} tone={ROLE_TONE[u.role]}>{t.roles[u.role] ?? u.role}</Mark>
                      </Box>
                      {!mine && (
                        <Switch.Root checked={on} colorPalette="green" aria-label={`${u.name}: ${on ? t.active : t.inactive}`} title={on ? t.turnOff : t.turnOn} onCheckedChange={(e) => void act(() => call(`/admin/${u.id}`, { method: 'PUT', body: { is_active: e.checked } }))}>
                          <Switch.HiddenInput /><Switch.Control><Switch.Thumb /></Switch.Control>
                        </Switch.Root>
                      )}
                    </HStack>
                    <HStack gap="2">
                      <Button asChild size="sm" variant="surface" flex="1" justifyContent="flex-start"><a href={telHref(u.phone)}><Phone /> {prettyPhone(u.phone)}</a></Button>
                      <IconButton size="sm" variant="surface" aria-label={`${t.editUser}: ${u.name}`} title={t.editUser} onClick={() => setEditing(u)}><Pencil /></IconButton>
                      {!mine && <IconButton size="sm" variant="surface" colorPalette="red" aria-label={`${t.remove}: ${u.name}`} title={t.remove} onClick={() => setRemoving(u)}><Trash2 /></IconButton>}
                    </HStack>
                    {!on && <Text color="red.600" fontWeight="600" fontSize="sm">{t.inactive}</Text>}
                  </Card>
                </motion.div>
              )
            })}
          </AnimatePresence>
        </Grid>
      </Await>
      {editing && <UserDialog user={editing === 'new' ? null : editing} onClose={(made) => (setEditing(null), made && setReady(made))} onDone={(made) => (void reload(), !made && say(t.saved))} />}
      {removing && <Confirm icon={Trash2} title={t.remove} hint={t.removeSure(removing.name)} yes={t.remove} onYes={() => act(() => call(`/admin/${removing.id}`, { method: 'DELETE' }))} onClose={() => setRemoving(null)} />}
      {ready && <ReadyDialog {...ready} onClose={() => setReady(null)} />}
    </Stack>
  )
}

function UserDialog({ user, onClose, onDone }: { user: Staff | null; onClose: (made?: Made) => void; onDone: (made?: Made) => void }) {
  // Окно с паролем открываем, только когда это совсем закрылось: открытое поверх закрылось бы вместе с ним.
  const made = useRef<Made>(undefined)
  const { t, lang, me, call } = usePanel()
  const before = user ? phoneDigits(user.phone) : ''
  const [name, setName] = useState(user?.name ?? '')
  const [phone, setPhone] = useState(before)
  const [password, setPassword] = useState('')
  const [shown, setShown] = useState(false)
  const [current, setCurrent] = useState('')
  const roles: Role[] = me.role === 'SUPER_ADMIN' ? ['OPERATOR', 'ADMIN', 'SUPER_ADMIN'] : ['OPERATOR']
  const [role, setRole] = useState<Role>('OPERATOR')
  const [tried, setTried] = useState(false)
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  // Backend требует пароль того, кто меняет, а не того, кого меняют.
  const needCurrent = Boolean(user) && (phone !== before || password !== '')
  const bad = { name: name.trim().length < 2, phone: phone.length !== 9, password: user && !password ? false : !GOOD_PASSWORD.test(password), current: needCurrent && !current }

  const submit = async (close: () => void) => {
    setTried(true)
    if (Object.values(bad).some(Boolean)) return
    setBusy(true)
    setFailure('')
    try {
      if (user) {
        const body = {
          ...(name.trim() !== user.name ? { name: name.trim() } : {}),
          ...(phone !== before ? { phone: `+998${phone}` } : {}),
          ...(password ? { password } : {}),
          ...(needCurrent ? { current_password: current } : {}),
        }
        if (Object.keys(body).length) await call(`/admin/${user.id}`, { method: 'PUT', body })
        onDone()
      } else {
        await call('/admin', { method: 'POST', body: { name: name.trim(), phone: `+998${phone}`, password, role } })
        made.current = { name: name.trim(), phone: prettyPhone(phone), password }
        onDone(made.current)
      }
      close()
    } catch (err) {
      setFailure(errorText(err, lang))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      icon={user ? Pencil : UserPlus}
      title={user ? user.name : t.newUser}
      hint={user && t.roles[user.role]}
      onClose={() => onClose(made.current)}
      onSubmit={submit}
      footer={(close) => (
        <>
          <Button type="button" variant="ghost" colorPalette="gray" mr="auto" onClick={close}>{t.cancel}</Button>
          <Button type="submit" size="lg" loading={busy}>{user ? t.save : t.create}</Button>
        </>
      )}
    >
      <Stack gap="4">
        {failure && <Failure>{failure}</Failure>}
        {!user && (
          <Grid role="radiogroup" aria-label={t.role} templateColumns="repeat(2, minmax(0, 1fr))" gap="2.5">
            {roles.map((r) => {
              const Icon = ROLE_ICON[r]
              return (
                <chakra.button key={r} type="button" role="radio" aria-checked={role === r} colorPalette={ROLE_TONE[r]} onClick={() => setRole(r)} textAlign="start" p="3.5" rounded="l2" borderWidth="2px" cursor="pointer" transition="all .2s" borderColor={role === r ? 'colorPalette.solid' : 'gray.200'} bg={role === r ? 'colorPalette.subtle' : 'white'} _active={{ scale: '0.97' }} focusVisibleRing="outside">
                  <Box color="colorPalette.fg"><Icon size={22} /></Box>
                  <Text fontWeight="700" mt="1.5">{t.roles[r]}</Text>
                  <Text fontSize="xs" color="gray.600" lineHeight="1.35">{t.roleHints[r]}</Text>
                </chakra.button>
              )
            })}
          </Grid>
        )}
        <Labeled label={t.name} error={tried && bad.name && t.errors.name}><Input size="lg" data-autofocus={user ? undefined : true} value={name} maxLength={150} autoComplete="off" onChange={(e) => setName(e.target.value)} /></Labeled>
        <Labeled label={t.phone} error={tried && bad.phone && t.errors.phone}><PhoneField value={phone} onChange={setPhone} /></Labeled>
        <Box>
          <Labeled label={user ? t.newPassword : t.password} hint={user ? t.passwordKeep : t.passwordHint} error={tried && bad.password && t.errors.password}>
            <PasswordField t={t} shown={shown} autoComplete="new-password" value={password} onChange={(v) => (setPassword(v), setShown(false))} />
          </Labeled>
          <Button type="button" mt="2" size="sm" variant="surface" rounded="full" onClick={() => (setPassword(inventPassword()), setShown(true))}><KeyRound /> {t.makePassword}</Button>
        </Box>
        {needCurrent && (
          <Box animation="rise .3s"><Labeled label={t.currentPassword} hint={t.currentHint} error={tried && bad.current && t.errors.current}><PasswordField t={t} autoComplete="current-password" value={current} onChange={setCurrent} /></Labeled></Box>
        )}
      </Stack>
    </Modal>
  )
}

/** Данные для входа показываем один раз: их остаётся переслать сотруднику. */
function ReadyDialog({ name, phone, password, onClose }: { name: string; phone: string; password: string; onClose: () => void }) {
  const { t, say } = usePanel()
  const url = `${location.origin}/panel`
  return (
    <Modal
      size="sm"
      icon={PartyPopper}
      tone="green"
      title={t.ready}
      hint={t.readyHint}
      onClose={onClose}
      footer={(close) => (
        <>
          <Button variant="ghost" colorPalette="gray" mr="auto" onClick={close}>{t.okay}</Button>
          <Button onClick={async () => (await copyText(t.readyText(name, url, phone, password))) && say(t.copied)}><Copy /> {t.readyCopy}</Button>
        </>
      )}
    >
      <Stack gap="2" p="4" rounded="l2" bg="gray.50" fontWeight="600" overflowWrap="anywhere">
        <Text color="brand.700">{url}</Text>
        <Text>{t.phone}: {phone}</Text>
        <Text>{t.password}: <chakra.span fontFamily="mono">{password}</chakra.span></Text>
      </Stack>
    </Modal>
  )
}
