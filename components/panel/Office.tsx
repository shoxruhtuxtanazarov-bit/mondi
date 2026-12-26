'use client'

import { Activity, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import { Avatar, Box, Button, Center, Drawer, Flex, Grid, Heading, HStack, IconButton, Kbd, Portal, Stack, Text } from '@chakra-ui/react'
import { Archive as ArchiveIcon, CalendarDays, ChartColumn, ClipboardList, Ellipsis, Eye, IdCard, LayoutGrid, LogOut, Search, Sparkles, Star, Users as UsersIcon, UtensilsCrossed, WifiOff, type LucideIcon } from 'lucide-react'
import { motion, MotionConfig } from 'motion/react'
import { errorText, pages, query, rows } from '@/lib/api'
import { bySort, cafeDay, FIRST, goTo, usePanel, useTicker, warm, type Role, type StaffOrder } from './core'
import { LiveLost, pollEvery, SoundButton, useAlarm, useHeard, useHidden, useLiveEvent, useSoon } from './live'
import { IntakeBanner, IntakeButton, IntakeDialog, useIntake } from './intake'
import { Board, OrderDialog } from './orders'
import { Palette } from './Palette'
import { Await, ROLE_TONE } from './ui'

export type Section = 'orders' | 'archive' | 'bookings' | 'customers' | 'menu' | 'halls' | 'theme' | 'stats' | 'visits' | 'reviews' | 'users'
const ADMIN: Section[] = ['orders', 'archive', 'bookings', 'customers', 'menu', 'halls', 'theme', 'stats', 'visits', 'reviews', 'users']
export const ACCESS: Record<Role, Section[]> = { SUPER_ADMIN: ADMIN, ADMIN, OPERATOR: ['orders', 'archive', 'bookings', 'customers'], COURIER: [] }
export const SECTION_ICON: Record<Section, LucideIcon> = { orders: ClipboardList, archive: ArchiveIcon, bookings: CalendarDays, customers: UsersIcon, menu: UtensilsCrossed, halls: LayoutGrid, theme: Sparkles, stats: ChartColumn, visits: Eye, reviews: Star, users: IdCard }
export const sectionHref = (key: Section) => (key === 'orders' ? '/panel' : `/panel/${key}`)

// Доска заказов появляется сразу, код остальных разделов догружается следом (см. ready).
const loading = () => <Await ready={false}>{null}</Await>
const VIEWS: Record<Section, React.ComponentType> = {
  orders: Board,
  archive: dynamic(() => import('./archive').then((m) => m.Archive), { ssr: false, loading }),
  bookings: dynamic(() => import('./bookings').then((m) => m.Bookings), { ssr: false, loading }),
  customers: dynamic(() => import('./customers').then((m) => m.Customers), { ssr: false, loading }),
  menu: dynamic(() => import('./menu').then((m) => m.Menu), { ssr: false, loading }),
  halls: dynamic(() => import('./halls').then((m) => m.Halls), { ssr: false, loading }),
  theme: dynamic(() => import('./decor').then((m) => m.Decor), { ssr: false, loading }),
  stats: dynamic(() => import('./stats').then((m) => m.Stats), { ssr: false, loading }),
  visits: dynamic(() => import('./visits').then((m) => m.Visits), { ssr: false, loading }),
  reviews: dynamic(() => import('./reviews').then((m) => m.Reviews), { ssr: false, loading }),
  users: dynamic(() => import('./users').then((m) => m.Users), { ssr: false, loading }),
}

const REPEAT_MS = 25_000
/** Ждёт ответа оператора. Неоплаченный онлайн-заказ принять нельзя, поэтому о нём не звоним. */
const needsAnswer = (o: StaffOrder) => o.status === 'pending' && !(['payme', 'click'].includes(o.payment_method) && o.payment_status !== 'paid')
/** Обычное нажатие меняет раздел на месте; с Ctrl или колёсиком — открывается новая вкладка, как у любой ссылки. */
const stay = (e: React.MouseEvent<HTMLAnchorElement>) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return
  e.preventDefault()
  goTo(e.currentTarget.pathname)
}

type Props = { langs: ReactNode; onLogout: () => void; onOrders: (list: StaffOrder[]) => void; opened: number | null; onCloseOrder: () => void }

/** Экран оператора и администратора: меню, раздел, общий поиск и опрос заказов — во всех разделах. */
export function Office({ langs, onLogout, onOrders, opened, onCloseOrder }: Props) {
  const { t, lang, me, call, say, orders, version, refresh, live } = usePanel()
  const path = usePathname()
  const [pendingBookings, setPendingBookings] = useState(0)
  const [offline, setOffline] = useState('')
  const [finding, setFinding] = useState(false)
  const [more, setMore] = useState(false)
  // Приём заказов с сайта: кнопка в шапке и напоминание видны из любого раздела.
  const intake = useIntake()
  const [intakeOpen, setIntakeOpen] = useState(false)
  const sound = useAlarm()
  const { alarm } = sound
  const heard = useHeard()
  const heardBookings = useHeard()
  const hidden = useHidden()

  const allowed = ACCESS[me.role] ?? []
  const wanted = path.split('/')[2] as Section | undefined
  const section = wanted && allowed.includes(wanted) ? wanted : 'orders'
  // Адрес раздела набрали руками, а роль его не открывает — возвращаем к заказам, ничего не запрашивая.
  useEffect(() => {
    if (wanted && wanted !== section) window.history.replaceState(null, '', '/panel')
  }, [wanted, section])
  useEffect(() => setMore(false), [section])

  // Раздел готовим заранее и больше не убираем: переход мгновенный, а поиск и фильтры остаются как были.
  const [ready, setReady] = useState<Section[]>([])
  const keep = useCallback((key: Section) => setReady((list) => (list.includes(key) ? list : [...list, key])), [])
  useEffect(() => keep(section), [keep, section])
  // Наступил новый день — «сегодня» в фильтрах устарело, при следующем переходе открываем разделы с начала.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const day = useMemo(() => cafeDay(), [section])
  useEffect(() => {
    let stop = false
    const first = async (key: Section) => {
      if (key === 'menu') {
        const [dishes, categories] = await Promise.all([call('/menu'), call('/category')])
        warm('menu', rows(dishes))
        warm('category', rows<{ id: number; sort?: number | null }>(categories).sort(bySort))
      } else if (key === 'users') warm('users', rows(await call('/admin')))
      else if (key === 'halls' || key === 'theme' || key === 'reviews' || key === 'visits') return
      else if (key !== 'orders') warm(FIRST[key](), await call(FIRST[key]()))
    }
    void (async () => {
      for (const key of ACCESS[me.role] ?? []) {
        // По одному, чтобы не мешать доске заказов. Не вышло — раздел загрузит своё сам, когда его откроют.
        await first(key).catch(() => {})
        if (stop) return
        keep(key)
      }
    })()
    return () => {
      stop = true
    }
  }, [me.role, call, keep])

  const poll = useCallback(async () => {
    try {
      const list = rows<StaffOrder>(await call('/staff/orders/active'))
      onOrders(list)
      setOffline('')
      if (heard.list(list.filter(needsAnswer).map((o) => String(o.id))).length) void alarm('order', t.newOrder)
    } catch (err) {
      setOffline(errorText(err, lang))
    }
  }, [call, lang, t, alarm, heard, onOrders])
  const pollBookings = useCallback(async () => {
    try {
      const data = await call('/reservations' + query({ status: 'pending', from: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10), page: 1 }))
      const list = rows<{ id: number }>(data)
      setPendingBookings(pages(data).count ?? list.length)
      if (heardBookings.list(list.map((r) => String(r.id))).length) void alarm('short', t.newBooking)
    } catch {
      /* о связи уже сообщает опрос заказов */
    }
  }, [call, t, alarm, heardBookings])
  useTicker(pollEvery(live), poll)
  useTicker(pollEvery(live), pollBookings)
  // Что-то изменили руками или пришло событие — не ждём следующего опроса.
  useEffect(() => {
    if (!version) return
    void poll()
    void pollBookings()
    // Обновляем по номеру версии, а не из-за смены языка.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version])

  const soon = useSoon(refresh)
  // После обрыва связи перечитываем всё: события за это время прошли мимо.
  useLiveEvent('ready', soon)
  useLiveEvent('order:updated', (o) => {
    // Сбой отправки и отмена со стороны Tez Yetkaz требуют действий оператора — о них звоним. Остальные изменения тихие.
    const trouble = o.reason === 'dispatch_failed' ? t.dispatch.failedAlarm : o.reason === 'partner_cancelled' ? t.dispatch.partnerCancelled : ''
    if (trouble && heard.once(`${o.reason}:${o.id}:${Math.floor(Date.now() / 5000)}`)) {
      void alarm('warn', `${trouble} · № ${o.id}`)
      say(`№ ${o.id}: ${trouble}`, true)
    }
    soon()
  })
  useLiveEvent('reservation:updated', soon)
  useLiveEvent('order:new', (o) => {
    if (heard.once(String(o.id))) void alarm('order', [t.newOrder, `№ ${o.id}`, o.customer_name].filter(Boolean).join(' · '))
    soon()
  })
  useLiveEvent('reservation:new', (r) => {
    if (heardBookings.once(String(r.id))) void alarm('short', [t.newBooking, r.customer_name, r.guests && t.people(r.guests)].filter(Boolean).join(' · '))
    soon()
  })

  // Заказ никто не принял — напоминаем, пока не примут.
  const unanswered = orders?.some(needsAnswer) ?? false
  useTicker(5000, () => {
    if (unanswered && Date.now() - sound.last.current >= REPEAT_MS) void alarm('order')
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyK' || e.key === 'k')) {
        e.preventDefault()
        setFinding(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const waiting = orders?.filter((o) => o.status === 'pending').length ?? 0
  useEffect(() => {
    document.title = waiting && hidden ? `(${waiting}) ${t.newOrder}` : `${waiting ? `(${waiting}) ` : ''}Mondi · ${t.sections[section]}`
  }, [waiting, hidden, section, t])

  const badge: Partial<Record<Section, number>> = { orders: waiting, bookings: pendingBookings }
  // Внизу телефона помещаются четыре раздела, остальные — под кнопкой «Ещё».
  const bar = allowed.length > 4 ? (['orders', 'bookings', 'menu'] as Section[]) : allowed.slice(0, 3)
  const rest = allowed.filter((key) => !bar.includes(key))

  return (
    <MotionConfig reducedMotion="user">
      <Grid templateColumns={{ base: 'minmax(0, 1fr)', lg: '248px minmax(0, 1fr)' }} minH="100dvh">
        <Flex as="aside" hideBelow="lg" direction="column" gap="7" position="sticky" top="0" h="100dvh" p="4" pt="7" color="white" bg="linear-gradient(190deg, #0a4658 0%, #06303d 55%, #04232d 100%)">
          <Box px="3"><span className="mark mark--light" role="img" aria-label="Mondi" /></Box>
          <Stack as="nav" gap="1">
            {allowed.map((key) => <SideLink key={key} section={key} active={section === key} count={badge[key]} />)}
          </Stack>
          <Me onLogout={onLogout} langs={langs} />
        </Flex>

        <Box as="main" minW="0" px={{ base: '4', md: '6', xl: '8' }} pt={{ base: '4', md: '6' }} pb={{ base: 'calc(96px + env(safe-area-inset-bottom))', lg: '12' }}>
          <Flex align="center" gap="3" mb="5" wrap="wrap">
            <Heading as="h1" size={{ base: '2xl', md: '3xl' }} mr="auto">{t.sections[section]}</Heading>
            <IntakeButton intake={intake} onOpen={() => setIntakeOpen(true)} />
            <SoundButton sound={sound} />
            <Button variant="outline" bg="white" color="gray.600" rounded="full" px={{ base: '0', md: '4' }} minW="10" aria-label={t.findAll} onClick={() => setFinding(true)}>
              <Search /> <Text hideBelow="md" fontWeight="500">{t.find}</Text> <Kbd size="sm" hideBelow="md">⌘K</Kbd>
            </Button>
          </Flex>
          {!offline && <LiveLost />}
          <IntakeBanner intake={intake} onOpen={() => setIntakeOpen(true)} />
          {offline && (
            <HStack role="alert" mb="4" p="3.5" gap="3" rounded="l2" bg="red.600" color="white" fontWeight="600" animation="rise .3s"><WifiOff size={20} /> {orders ? t.offline : offline}</HStack>
          )}
          {allowed.map((key) => {
            if (key !== section && !ready.includes(key)) return null
            const View = VIEWS[key]
            return (
              <Activity key={`${key}-${day}`} mode={key === section ? 'visible' : 'hidden'}>
                <Box animation="glide .28s cubic-bezier(.22,1,.36,1)"><View /></Box>
              </Activity>
            )
          })}
        </Box>
      </Grid>

      <HStack as="nav" hideFrom="lg" position="fixed" insetX="3" bottom="calc(10px + env(safe-area-inset-bottom))" zIndex="docked" gap="1" p="1.5" rounded="l3" bg="gray.950" color="white" shadow="lift">
        {bar.map((key) => <BarLink key={key} section={key} active={section === key} count={badge[key]} />)}
        <Button flex="1" h="14" flexDirection="column" gap="1" variant="plain" fontSize="xs" rounded="l2" px="1" color={rest.includes(section) ? 'white' : 'gray.300'} bg={rest.includes(section) ? 'brand.600' : undefined} onClick={() => setMore(true)}>
          <Ellipsis size={22} /> {t.more}
        </Button>
      </HStack>

      <Drawer.Root open={more} onOpenChange={(e) => setMore(e.open)} placement="bottom" lazyMount unmountOnExit>
        <Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            <Drawer.Content roundedTop="l3" color="white" bg="gray.950" aria-label={t.more}>
              <Drawer.Body pt="5" pb="calc(20px + env(safe-area-inset-bottom))">
                <Stack gap="1" mb="4">{rest.map((key) => <SideLink key={key} section={key} active={section === key} count={badge[key]} plain />)}</Stack>
                <Me onLogout={onLogout} langs={langs} />
              </Drawer.Body>
            </Drawer.Content>
          </Drawer.Positioner>
        </Portal>
      </Drawer.Root>

      {intakeOpen && <IntakeDialog intake={intake} onClose={() => setIntakeOpen(false)} />}
      {finding && <Palette sections={allowed} onClose={() => setFinding(false)} />}
      {opened !== null && <OrderDialog key={opened} id={opened} onClose={onCloseOrder} />}
    </MotionConfig>
  )
}

function Count({ n }: { n?: number }) {
  if (!n) return null
  return <Center as="b" minW="6" h="6" px="1.5" rounded="full" bg="warm.300" color="gray.950" fontSize="xs" animation="pop-in .4s cubic-bezier(.22,1.2,.36,1)" key={n}>{n}</Center>
}

function SideLink({ section, active, count, plain = false }: { section: Section; active: boolean; count?: number; plain?: boolean }) {
  const { t } = usePanel()
  const Icon = SECTION_ICON[section]
  return (
    <Box asChild position="relative" display="flex" alignItems="center" gap="3" h="12" px="3.5" rounded="l2" fontWeight={active ? '700' : '500'} color={active ? 'white' : 'gray.300'} bg={active && plain ? 'brand.600' : undefined} transition="color .2s, background-color .2s" _hover={active ? undefined : { bg: 'whiteAlpha.100', color: 'white' }} focusVisibleRing="inside">
      <a href={sectionHref(section)} onClick={stay} aria-current={active ? 'page' : undefined}>
        {active && !plain && <motion.span layoutId="side-pill" transition={{ type: 'spring', stiffness: 420, damping: 36 }} style={{ position: 'absolute', inset: 0, borderRadius: 13, background: 'linear-gradient(100deg, #0093b5, #007a97)' }} />}
        <HStack position="relative" gap="3" flex="1">
          <Icon size={20} /> <Box flex="1">{t.sections[section]}</Box> <Count n={count} />
        </HStack>
      </a>
    </Box>
  )
}

function BarLink({ section, active, count }: { section: Section; active: boolean; count?: number }) {
  const { t } = usePanel()
  const Icon = SECTION_ICON[section]
  return (
    <Box asChild position="relative" flex="1" minW="0" h="14" rounded="l2" display="grid" placeContent="center" justifyItems="center" gap="1" fontSize="xs" fontWeight="600" color={active ? 'white' : 'gray.300'}>
      <a href={sectionHref(section)} onClick={stay} aria-current={active ? 'page' : undefined}>
        {active && <motion.span layoutId="bar-pill" transition={{ type: 'spring', stiffness: 420, damping: 36 }} style={{ position: 'absolute', inset: 0, borderRadius: 13, background: '#007a97' }} />}
        <Box position="relative"><Icon size={22} />{Boolean(count) && <Box position="absolute" top="-2" left="3"><Count n={count} /></Box>}</Box>
        <Box position="relative" maxW="100%" truncate>{t.sections[section]}</Box>
      </a>
    </Box>
  )
}

function Me({ onLogout, langs }: { onLogout: () => void; langs: ReactNode }) {
  const { t, me } = usePanel()
  return (
    <Stack mt="auto" gap="4">
      <Box>{langs}</Box>
      <HStack gap="3" p="2.5" rounded="l2" bg="whiteAlpha.100">
        <Avatar.Root size="sm" colorPalette={ROLE_TONE[me.role]}><Avatar.Fallback name={me.name} /></Avatar.Root>
        <Box flex="1" minW="0">
          <Text fontWeight="600" truncate>{me.name}</Text>
          <Text fontSize="xs" color="gray.300">{t.roles[me.role]}</Text>
        </Box>
        <IconButton variant="ghost" size="sm" color="white" _hover={{ bg: 'whiteAlpha.200' }} aria-label={t.logout} title={t.logout} onClick={onLogout}><LogOut /></IconButton>
      </HStack>
    </Stack>
  )
}
