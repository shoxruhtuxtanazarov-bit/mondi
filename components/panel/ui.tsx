'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Badge, Box, Button, Center, chakra, CloseButton, createToaster, Dialog, EmptyState, Field, Flex, HStack, IconButton, Input, InputGroup, Kbd, NativeSelect, Popover, Portal,
  SegmentGroup, Skeleton, Spinner, Stack, Text, Toast, Toaster, type BadgeProps, type BoxProps,
} from '@chakra-ui/react'
import {
  Armchair, Ban, Banknote, Bike, CalendarDays, ChefHat, ChevronLeft, ChevronRight, CircleAlert, CircleCheckBig, Clock, CreditCard, Eye, EyeOff, Globe, Headset, Hourglass, Inbox, PackageCheck, PhoneCall, Search, ShoppingBag, Star, Tablet, Truck, UserCheck,
  UserX, X, type LucideIcon,
} from 'lucide-react'
import { LINK_NAME, readComment } from '@/lib/pay'
import { formatMoment, isFinal, isOnline, ORDER_STATUS, ORDER_TYPE, PAYMENT, PAYMENT_STATUS, RESERVATION_STATUS, type OrderStatus, type OrderType, type ReservationStatus } from '@/lib/api'
import { formatPhone, formatPrice, phoneDigits } from '@/lib/format'
import { cafeDay, usePanel, type Role, type StaffOrder, type StaffReservation } from './core'
import type { PanelText } from './text'

/* ---------- сообщения ---------- */

export const toaster = createToaster({ placement: 'top', pauseOnPageIdle: true, max: 3, duration: 4200, offsets: { top: '18px', bottom: '18px', left: '18px', right: '18px' } })

export function Toasts() {
  return (
    <Portal>
      <Toaster toaster={toaster}>
        {(toast) => (
          <Toast.Root w="fit-content" maxW="calc(100vw - 32px)" px="4" py="3" alignItems="center">
            <Toast.Indicator />
            <Toast.Title whiteSpace="pre-line">{toast.title}</Toast.Title>
            <Toast.CloseTrigger position="static" />
          </Toast.Root>
        )}
      </Toaster>
    </Portal>
  )
}

/* ---------- окно ---------- */

type Close = () => void
const WIDTH = { xs: '380px', sm: '460px', md: '560px', lg: '760px', xl: '900px' }
type ModalProps = {
  title: ReactNode
  /** Маленькая строка под заголовком. */
  hint?: ReactNode
  icon?: LucideIcon
  tone?: string
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
  /** Окно сообщает о закрытии, когда анимация выхода закончилась. */
  onClose: () => void
  children?: ReactNode | ((close: Close) => ReactNode)
  footer?: ReactNode | ((close: Close) => ReactNode)
  onSubmit?: (close: Close) => void
  alert?: boolean
}

/** Окно: на компьютере всплывает в центре, на телефоне выезжает снизу, чтобы кнопки были под большим пальцем. */
export function Modal({ title, hint, icon: Icon, tone = 'brand', size = 'md', onClose, children, footer, onSubmit, alert = false }: ModalProps) {
  const { t } = usePanel()
  const [open, setOpen] = useState(true)
  const box = useRef<HTMLDivElement>(null)
  const close = () => setOpen(false)
  const slot = (x: ModalProps['children']) => (typeof x === 'function' ? x(close) : x)
  const inner = (
    <>
      <Dialog.Header gap="3" alignItems="center" pr="14" pt={{ base: '7', md: '6' }}>
        {Icon && (
          <Center boxSize="11" rounded="l2" colorPalette={tone} bg="colorPalette.subtle" color="colorPalette.fg" flex="none" animation="pop-in .5s .05s cubic-bezier(.22,1.2,.36,1) backwards">
            <Icon size={22} />
          </Center>
        )}
        <Box minW="0">
          <Dialog.Title overflowWrap="anywhere">{title}</Dialog.Title>
          {hint && <Dialog.Description mt="0.5" textStyle="sm">{hint}</Dialog.Description>}
        </Box>
      </Dialog.Header>
      <Dialog.Body pt="1">{slot(children)}</Dialog.Body>
      {footer && (
        <Dialog.Footer borderTopWidth="1px" pt="4" flexWrap="wrap" pb={{ base: 'calc(16px + env(safe-area-inset-bottom))', md: '4' }}>
          {slot(footer)}
        </Dialog.Footer>
      )}
    </>
  )
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(e) => setOpen(e.open)}
      onExitComplete={onClose}
      // Курсор сразу в нужном поле — только с мышью: на телефоне клавиатура закрыла бы окно.
      initialFocusEl={() => (matchMedia('(pointer: fine)').matches && box.current?.querySelector<HTMLElement>('[data-autofocus]')) || box.current}
      role={alert ? 'alertdialog' : 'dialog'}
      placement={{ base: 'bottom', md: 'center' }}
      motionPreset="none"
      scrollBehavior="inside"
      lazyMount
      unmountOnExit
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content
            maxH={{ base: '92dvh', md: 'calc(100dvh - 48px)' }}
            my={{ base: '0', md: 'auto' }}
            roundedBottom={{ base: '0', md: 'l3' }}
            ref={box}
            maxW={{ base: '100%', md: WIDTH[size] }}
            overflow="hidden"
            _open={{ animationName: { base: 'sheet-in', md: 'pop-in' }, animationDuration: { base: '.36s', md: '.34s' } }}
            _closed={{ animationName: { base: 'sheet-out', md: 'pop-out' }, animationDuration: '.18s' }}
            _before={{ content: '""', display: { base: 'block', md: 'none' }, position: 'absolute', top: '2.5', left: '50%', ml: '-20px', w: '40px', h: '4px', rounded: 'full', bg: 'gray.200' }}
          >
            {onSubmit ? (
              <chakra.form
                noValidate
                display="flex"
                flexDirection="column"
                minH="0"
                onSubmit={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  onSubmit(close)
                }}
              >
                {inner}
              </chakra.form>
            ) : (
              inner
            )}
            <Dialog.CloseTrigger asChild top="4" insetEnd="4">
              <CloseButton size="sm" rounded="full" aria-label={t.close} />
            </Dialog.CloseTrigger>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  )
}

/** «Точно?» перед тем, что нельзя вернуть. */
export function Confirm({ title, hint, yes, icon, onYes, onClose, extra }: { title: string; hint?: string; yes: string; icon: LucideIcon; onYes: () => Promise<boolean>; onClose: () => void; extra?: (close: Close) => ReactNode }) {
  const { t } = usePanel()
  const [busy, setBusy] = useState(false)
  return (
    <Modal
      alert
      size="sm"
      title={title}
      hint={hint}
      icon={icon}
      tone="red"
      onClose={onClose}
      footer={(close) => (
        <>
          <Button variant="ghost" colorPalette="gray" mr="auto" onClick={close}>{t.cancel}</Button>
          {extra?.(close)}
          <Button
            colorPalette="red"
            loading={busy}
            onClick={async () => {
              setBusy(true)
              if (await onYes()) close()
              setBusy(false)
            }}
          >
            {yes}
          </Button>
        </>
      )}
    />
  )
}

/* ---------- поиск и фильтры ---------- */

/** Поле поиска: клавиша «/» ставит в него курсор, крестик очищает. */
export function SearchField({ value, onChange, placeholder, busy = false, digits = false, ...box }: { value: string; onChange: (v: string) => void; placeholder: string; busy?: boolean; digits?: boolean } & Omit<BoxProps, 'onChange'>) {
  const { t } = usePanel()
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.key !== '/' || e.ctrlKey || e.metaKey || el.closest('input, textarea, select, [role=dialog]') || document.querySelector('[role=dialog], [role=alertdialog]')) return
      e.preventDefault()
      ref.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <Box flex="1 1 260px" maxW={{ md: '460px' }} minW="0" {...box}>
      <InputGroup
        startElement={busy && value ? <Spinner size="sm" color="brand.500" /> : <Search size={18} />}
        endElement={
          value ? (
            <IconButton size="xs" variant="ghost" colorPalette="gray" rounded="full" aria-label={t.clear} onClick={() => (onChange(''), ref.current?.focus())}><X /></IconButton>
          ) : (
            <Kbd size="sm" hideBelow="md">/</Kbd>
          )
        }
      >
        <Input ref={ref} size="lg" rounded="full" aria-label={placeholder} placeholder={placeholder} inputMode={digits ? 'numeric' : 'search'} enterKeyHint="search" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && value && (e.stopPropagation(), onChange(''))} />
      </InputGroup>
    </Box>
  )
}

export type SegItem<K extends string> = { value: K; label: string; icon?: LucideIcon; count?: number; tone?: string }

/** Переключатель с бегунком. Не помещается на телефоне — прокручивается пальцем. */
export function Seg<K extends string>({ value, onChange, items, label, size = 'md' }: { value: K; onChange: (v: K) => void; items: SegItem<K>[]; label: string; size?: 'sm' | 'md' }) {
  return (
    <Box overflowX="auto" maxW="100%" scrollbarWidth="none" p="1" m="-1">
      <SegmentGroup.Root size={size} value={value} aria-label={label} onValueChange={(e) => e.value && onChange(e.value as K)} bg="white" shadow="card" p="1" css={{ '--segment-indicator-bg': 'colors.brand.600', '--segment-radius': 'radii.l2' }}>
        <SegmentGroup.Indicator />
        {items.map(({ value: key, label: text, icon: Icon, count, tone }) => (
          <SegmentGroup.Item key={key} value={key} px="3.5" minH={size === 'sm' ? '8' : '10'} fontWeight="600" color="gray.600" transition="color .2s" _before={{ display: 'none' }} _checked={{ color: 'white' }}>
            <SegmentGroup.ItemText display="inline-flex" alignItems="center" gap="2" whiteSpace="nowrap">
              {Icon && <Icon size={17} />}
              {text}
              {count !== undefined && (
                <Center as="span" minW="5" h="5" px="1.5" rounded="full" fontSize="xs" bg={count && tone ? `${tone}.300` : 'blackAlpha.100'} color={count && tone ? 'gray.950' : 'inherit'}>{count}</Center>
              )}
            </SegmentGroup.ItemText>
            <SegmentGroup.ItemHiddenInput />
          </SegmentGroup.Item>
        ))}
      </SegmentGroup.Root>
    </Box>
  )
}

/** Список выбора — родной: на телефоне он удобнее любого нарисованного. */
export function Pick<K extends string>({ value, onChange, options, label, invalid, size = 'lg', ...box }: { value: K; onChange: (v: K) => void; options: Array<[K, string]>; label: string; invalid?: boolean; size?: 'md' | 'lg' } & Omit<BoxProps, 'onChange'>) {
  return (
    <NativeSelect.Root size={size} invalid={invalid} {...box}>
      <NativeSelect.Field aria-label={label} bg="white" rounded="l2" value={value} onChange={(e) => onChange(e.target.value as K)}>
        {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </NativeSelect.Field>
      <NativeSelect.Indicator />
    </NativeSelect.Root>
  )
}

export type Range = { from: string; to: string }
/** Готовые отрезки одной кнопкой и свои даты — в окошке рядом. */
export function Period({ value, onChange, presets }: { value: Range; onChange: (v: Range) => void; presets: Array<{ label: string; from: string; to: string }> }) {
  const { t, lang } = usePanel()
  const active = presets.findIndex((p) => p.from === value.from && p.to === value.to)
  const short = (d: string) => (d ? d.split('-').reverse().slice(0, 2).join('.') : '…')
  return (
    <Flex gap="2" wrap="wrap">
      {presets.map((p, i) => (
        <Button key={p.label} size="sm" rounded="full" variant={active === i ? 'solid' : 'outline'} bg={active === i ? undefined : 'white'} aria-pressed={active === i} onClick={() => onChange({ from: p.from, to: p.to })}>{p.label}</Button>
      ))}
      <Popover.Root positioning={{ placement: 'bottom-start' }} lazyMount>
        <Popover.Trigger asChild>
          <Button size="sm" rounded="full" variant={active < 0 ? 'solid' : 'outline'} bg={active < 0 ? undefined : 'white'}>
            <CalendarDays /> {active < 0 ? `${short(value.from)} – ${short(value.to)}` : t.dates}
          </Button>
        </Popover.Trigger>
        <Portal>
          <Popover.Positioner>
            <Popover.Content w="280px" rounded="l3" lang={lang}>
              <Popover.Body display="grid" gap="3">
                <Labeled label={t.from}><Input type="date" value={value.from} max={value.to || undefined} onChange={(e) => onChange({ ...value, from: e.target.value })} /></Labeled>
                <Labeled label={t.to}><Input type="date" value={value.to} min={value.from || undefined} onChange={(e) => onChange({ ...value, to: e.target.value })} /></Labeled>
              </Popover.Body>
            </Popover.Content>
          </Popover.Positioner>
        </Portal>
      </Popover.Root>
    </Flex>
  )
}
export const lastDays = (t: PanelText) => [
  { label: t.today, from: cafeDay(), to: cafeDay() },
  { label: t.yesterday, from: cafeDay(-1), to: cafeDay(-1) },
  { label: t.week, from: cafeDay(-6), to: cafeDay() },
  { label: t.month, from: cafeDay(-29), to: cafeDay() },
]

/** Готовые ответы: нажать быстрее, чем печатать. */
export function Chips({ options, value, onPick }: { options: readonly string[]; value: string; onPick: (v: string) => void }) {
  return (
    <Flex wrap="wrap" gap="2">
      {options.map((x) => (
        <Button key={x} type="button" size="sm" rounded="full" variant={value === x ? 'solid' : 'surface'} aria-pressed={value === x} onClick={() => onPick(value === x ? '' : x)}>{x}</Button>
      ))}
    </Flex>
  )
}

/* ---------- поля ---------- */

export function Labeled({ label, hint, error, children, ...box }: { label: string; hint?: string; error?: string | false; children: ReactNode } & BoxProps) {
  return (
    <Field.Root invalid={Boolean(error)} {...(box as object)}>
      <Field.Label>{label}</Field.Label>
      {children}
      {error ? <Field.ErrorText animation="rise .25s">{error}</Field.ErrorText> : hint && <Field.HelperText>{hint}</Field.HelperText>}
    </Field.Root>
  )
}

export function PhoneField({ value, onChange, autoFocus }: { value: string; onChange: (digits: string) => void; autoFocus?: boolean }) {
  return (
    <InputGroup startElement={<Text color="gray.600" fontWeight="600">+998</Text>} startElementProps={{ px: '4' }}>
      <Input size="lg" ps="4.5rem !important" type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="90 123 45 67" autoFocus={autoFocus} value={formatPhone(value)} onChange={(e) => onChange(phoneDigits(e.target.value))} />
    </InputGroup>
  )
}

/**
 * Сумма: пока поле открыто, в нём голые цифры, и прежнее число сразу выделено — новое его заменяет.
 * Пробелы между тысячами ставим, когда из поля вышли: иначе курсор прыгает и цифры встают не туда.
 */
export function MoneyField({ value, onChange, end, label, bold }: { value: string; onChange: (digits: string) => void; end: ReactNode; label?: string; bold?: boolean }) {
  const [inside, setInside] = useState(false)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (inside) ref.current?.select()
  }, [inside])
  return (
    <InputGroup endElement={end}>
      <Input ref={ref} size="lg" inputMode="numeric" autoComplete="off" aria-label={label} fontWeight={bold ? '700' : undefined} value={inside || !value ? value : formatPrice(Number(value))} onFocus={() => setInside(true)} onBlur={() => setInside(false)} onChange={(e) => onChange(e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 8))} />
    </InputGroup>
  )
}

export function PasswordField({ value, onChange, autoComplete, t, shown = false }: { value: string; onChange: (v: string) => void; autoComplete: string; t: PanelText; shown?: boolean }) {
  const [peek, setPeek] = useState(false)
  const show = shown || peek
  return (
    <InputGroup endElement={<IconButton type="button" size="sm" variant="ghost" colorPalette="gray" rounded="full" me="-2" aria-label={show ? t.hidePassword : t.showPassword} onClick={() => setPeek(!peek)}>{show ? <EyeOff /> : <Eye />}</IconButton>}>
      <Input size="lg" type={show ? 'text' : 'password'} autoComplete={autoComplete} autoCapitalize="off" spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} />
    </InputGroup>
  )
}

/* ---------- состояния ---------- */

export function Failure({ children }: { children: ReactNode }) {
  return (
    <HStack role="alert" gap="3" p="3.5" rounded="l2" bg="red.50" color="red.700" fontWeight="600" whiteSpace="pre-line" animation="rise .3s">
      <CircleAlert size={20} />
      <Box>{children}</Box>
    </HStack>
  )
}

export function Empty({ icon: Icon = Inbox, title, children }: { icon?: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <EmptyState.Root animation="rise .4s">
      <EmptyState.Content>
        <EmptyState.Indicator color="brand.500" bg="white" rounded="full" p="5" shadow="card"><Icon size={34} strokeWidth={1.6} /></EmptyState.Indicator>
        <Text fontWeight="600" fontSize="lg" color="gray.700" textAlign="center">{title}</Text>
        {children}
      </EmptyState.Content>
    </EmptyState.Root>
  )
}

/** Пока грузится — серые заготовки, при ошибке — текст, пусто — картинка. */
export function Await({ error, ready, empty, rows = 5, height = '76px', children }: { error?: string; ready: boolean; empty?: ReactNode | false; rows?: number; height?: string; children: ReactNode }) {
  return (
    <>
      {error && <Failure>{error}</Failure>}
      {!ready ? !error && <Stack gap="3">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} h={height} rounded="l3" />)}</Stack> : empty || children}
    </>
  )
}

export function Pager({ page, total, onPage }: { page: number; total: number; onPage: (n: number) => void }) {
  const { t } = usePanel()
  if (total < 2) return null
  return (
    <HStack as="nav" justify="center" gap="4" pt="2">
      <Button variant="outline" bg="white" rounded="full" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft /> {t.prev}</Button>
      <Text fontWeight="600" fontVariantNumeric="tabular-nums">{t.page(page, total)}</Text>
      <Button variant="outline" bg="white" rounded="full" disabled={page >= total} onClick={() => onPage(page + 1)}>{t.next} <ChevronRight /></Button>
    </HStack>
  )
}

/* ---------- метки ---------- */

export const ORDER_LOOK: Record<OrderStatus, { icon: LucideIcon; tone: string }> = {
  pending: { icon: Hourglass, tone: 'warm' },
  preparing: { icon: ChefHat, tone: 'brand' },
  ready: { icon: PackageCheck, tone: 'green' },
  on_the_way: { icon: Bike, tone: 'purple' },
  delivered: { icon: CircleCheckBig, tone: 'gray' },
  cancelled: { icon: Ban, tone: 'red' },
}
export const TYPE_ICON: Record<OrderType, LucideIcon> = { delivery: Bike, pickup: ShoppingBag, dine_in: Armchair }
const BOOKING_LOOK: Record<ReservationStatus, { icon: LucideIcon; tone: string }> = {
  pending: { icon: Hourglass, tone: 'warm' },
  confirmed: { icon: CircleCheckBig, tone: 'brand' },
  seated: { icon: Armchair, tone: 'green' },
  completed: { icon: UserCheck, tone: 'gray' },
  cancelled: { icon: Ban, tone: 'red' },
  no_show: { icon: UserX, tone: 'gray' },
}
export const ROLE_TONE: Record<Role, string> = { SUPER_ADMIN: 'purple', ADMIN: 'brand', OPERATOR: 'green', COURIER: 'warm' }

export function Mark({ icon: Icon, tone = 'gray', children, ...rest }: { icon?: LucideIcon; tone?: string; children: ReactNode } & BadgeProps) {
  return (
    <Badge size="md" variant="subtle" colorPalette={tone} px="2.5" py="1" gap="1.5" {...rest}>
      {Icon && <Icon size={14} />}
      {children}
    </Badge>
  )
}
export function OrderMark({ status }: { status: OrderStatus }) {
  const { lang } = usePanel()
  const look = ORDER_LOOK[status] ?? ORDER_LOOK.pending
  return <Mark {...look}>{ORDER_STATUS[lang][status] ?? status}</Mark>
}
export function TypeMark({ type }: { type: OrderType }) {
  const { lang } = usePanel()
  return <Mark icon={TYPE_ICON[type]}>{ORDER_TYPE[lang][type]}</Mark>
}
/** Откуда бронь и кто ею занимался: «С сайта», «Оператор: Нодира», а если гостя посадил другой человек — ещё и он. */
export function BookedBy({ r, mt }: { r: StaffReservation; mt?: BoxProps['mt'] }) {
  const { t } = usePanel()
  if (r.source !== 'site' && r.source !== 'staff' && r.source !== 'tablet') return null
  const by = r.created_by?.name ? r.created_by : null
  const sat = r.seated_by?.name && (r.seated_by.id !== by?.id || r.seated_by.role !== by?.role) ? r.seated_by : null
  return (
    <Flex data-source={r.source} wrap="wrap" align="center" gap="2" rowGap="1" mt={mt}>
      {r.source === 'site' ? (
        <Mark icon={Globe} tone="blue">{t.bookedBy.site}</Mark>
      ) : r.source === 'tablet' ? (
        // Гость сам отметился на планшете в кафе.
        <Mark icon={Tablet} tone="blue" data-tablet>{t.bookedBy.tablet(by?.name ?? '')}</Mark>
      ) : (
        <Mark icon={Headset} tone="yellow" data-created-by={by?.id}>{by ? `${t.roles[by.role] ?? t.bookedBy.worker}: ${by.name}` : t.bookedBy.staff}</Mark>
      )}
      {sat && <Text data-seated-by={sat.id} fontSize="sm" fontWeight="500" color="gray.600">{t.bookedBy.seatedBy(sat.name, (t.roles[sat.role] ?? t.bookedBy.worker).toLowerCase())}</Text>}
    </Flex>
  )
}

/** Оценка звёздами: закрашено столько, сколько поставил гость. */
export function Stars({ value, size = 16 }: { value: number; size?: number }) {
  const { t } = usePanel()
  const n = Math.min(5, Math.max(0, Math.round(Number(value) || 0)))
  return (
    <HStack gap="0.5" role="img" aria-label={t.reviews.of(n)} flex="none">
      {[1, 2, 3, 4, 5].map((i) => (
        <Box key={i} color={i <= n ? 'warm.500' : 'gray.300'} lineHeight="0"><Star size={size} fill={i <= n ? 'currentColor' : 'none'} /></Box>
      ))}
    </HStack>
  )
}

export function BookingMark({ status }: { status: ReservationStatus }) {
  const { lang } = usePanel()
  return <Mark {...(BOOKING_LOOK[status] ?? BOOKING_LOOK.pending)}>{RESERVATION_STATUS[lang][status] ?? status}</Mark>
}

/** Гость платит по ссылке кафе (lib/pay.ts): сервер считает заказ наличным, оплату проверяет оператор. */
export const linkPaid = (o: StaffOrder) => {
  const method = readComment(o.comment).method
  return method && !isOnline(o.payment_method) && o.payment_status === 'unpaid' ? method : null
}
export const unpaidOnline = (o: StaffOrder) => isOnline(o.payment_method) && o.payment_status === 'unpaid' && !isFinal(o.status)

export function PayMark({ order: o }: { order: StaffOrder }) {
  const { t, lang } = usePanel()
  const icon = o.payment_method === 'cash' ? Banknote : CreditCard
  const name = PAYMENT[lang][o.payment_method]
  const linked = linkPaid(o)
  if (linked) return isFinal(o.status) ? <Mark icon={CreditCard}>{LINK_NAME[linked]}</Mark> : <Mark icon={CircleAlert} tone="warm" variant="solid">{LINK_NAME[linked]} · {t.checkPay}</Mark>
  if (o.payment_status === 'refund_required') return <Mark icon={CircleAlert} tone="red" variant="solid">{PAYMENT_STATUS[lang].refund_required}</Mark>
  if (unpaidOnline(o)) return <Mark icon={Clock} tone="warm" variant="solid">{name} · {t.waitPay}</Mark>
  if (o.payment_status === 'paid') return <Mark icon={icon} tone="green">{name} · {PAYMENT_STATUS[lang].paid}</Mark>
  return <Mark icon={icon}>{o.payment_status === 'refunded' ? PAYMENT_STATUS[lang].refunded : name}</Mark>
}
export const DISPATCH_TONE: Record<string, string> = { queued: 'yellow', sending: 'yellow', sent: 'green', failed: 'red', not_configured: 'gray', cancelled: 'gray' }
/** Нужно ли оператору самому звонить в Tez Yetkaz: отмена до них не дошла. */
export const callPartner = (o: StaffOrder) => o.dispatch?.cancel_state === 'call_required'
/** Заказ ко времени подтверждён, но партнёру уйдёт позже: возвращает, когда. */
export const sendsLater = (d?: StaffOrder['dispatch']) =>
  d?.status === 'queued' && !d.attempts && d.next_attempt_at && new Date(d.next_attempt_at).getTime() > Date.now() + 60_000 ? d.next_attempt_at : null
/** Этап у партнёра, пока доставка идёт. */
export const partnerStage = (d?: StaffOrder['dispatch']) => (d?.status === 'sent' && (d.partner_status === 'new' || d.partner_status === 'assigned' || d.partner_status === 'onway') ? d.partner_status : null)
const eta = (d?: StaffOrder['dispatch']) => (Number(d?.eta_min) > 0 ? Math.round(Number(d!.eta_min)) : 0)
export const partnerEta = eta
/** Что с заказом у Tez Yetkaz — коротко, для карточки. */
export function DispatchMark({ order: o }: { order: StaffOrder }) {
  const { t, lang } = usePanel()
  const d = o.dispatch
  if (!d) return null
  if (callPartner(o)) return <Mark icon={PhoneCall} tone="red" variant="solid">{t.dispatch.title}</Mark>
  const bad = d.status === 'failed'
  const later = sendsLater(d)
  if (later) return <Mark icon={Clock} tone="gray">{t.dispatch.laterShort(formatMoment(later, lang, false))}</Mark>
  const stage = partnerStage(d)
  if (stage) return <Mark icon={stage === 'new' ? Clock : Truck} tone={stage === 'new' ? 'yellow' : 'green'}>{t.dispatch.partner[stage]}{eta(d) > 0 && ` · ${t.dispatch.eta(eta(d))}`}</Mark>
  return <Mark icon={bad ? CircleAlert : Truck} tone={DISPATCH_TONE[d.status] ?? 'gray'} variant={bad ? 'solid' : 'subtle'}>{t.dispatch.short[d.status] ?? d.status}</Mark>
}

/** Белая карточка: основа всех списков. */
export const Card = chakra('div', { base: { bg: 'white', rounded: 'l3', shadow: 'card', p: '4', minW: '0', overflowWrap: 'anywhere' } })
/** Карточка, на которую можно нажать. */
export const Tap = chakra('button', {
  base: {
    display: 'block', w: '100%', textAlign: 'start', bg: 'white', rounded: 'l3', shadow: 'card', p: '4', minW: '0', overflowWrap: 'anywhere', cursor: 'pointer', transition: 'box-shadow .25s, translate .25s',
    _hover: { shadow: 'lift', translate: '0 -2px' }, _active: { translate: '0 0' }, focusVisibleRing: 'outside',
  },
})
