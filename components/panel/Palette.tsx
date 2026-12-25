'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Box, Center, Dialog, HStack, Input, Portal, Spinner, Text } from '@chakra-ui/react'
import { CornerDownLeft, Hash, Search, User, UserPlus, Utensils, type LucideIcon } from 'lucide-react'
import { ORDER_STATUS, query, rows } from '@/lib/api'
import { formatPrice, normalize } from '@/lib/format'
import { goTo, guestName, guestPhone, matchOrder, prettyPhone, searchTerm, useLater, usePanel, type StaffOrder } from './core'
import { SECTION_ICON, sectionHref, type Section } from './Office'
import { ORDER_LOOK } from './ui'

type Hit = { key: string; group: string; icon: LucideIcon; tone?: string; title: string; note?: string; run: () => void }
type Dish = { id: number; name: string; price: string | number; category?: { name: string } | null }

/** Один поиск по всей панели: ⌘K или лупа в шапке. */
export function Palette({ sections, onClose }: { sections: Section[]; onClose: () => void }) {
  const { t, lang, call, orders, openOrder } = usePanel()
  const [open, setOpen] = useState(true)
  const [text, setText] = useState('')
  const [at, setAt] = useState(0)
  const later = useLater(text.trim(), 300)
  const [remote, setRemote] = useState<{ q: string; customers: Array<{ id: number; phone: string; full_name: string | null }>; orders: StaffOrder[] }>({ q: '', customers: [], orders: [] })
  const [dishes, setDishes] = useState<Dish[]>([])
  const list = useRef<HTMLDivElement>(null)
  const after = useRef<(() => void) | null>(null)
  const isAdmin = sections.includes('menu')

  useEffect(() => {
    if (isAdmin) call('/menu').then((r) => setDishes(rows<Dish>(r))).catch(() => {})
  }, [call, isAdmin])
  useEffect(() => {
    if (later.length < 2) return
    let live = true
    const term = searchTerm(later)
    const byPhone = /^\d{3,}$/.test(term)
    Promise.all([
      call(`/customer${query({ q: term, page: 1 })}`).then((r) => rows<{ id: number; phone: string; full_name: string | null }>(r)).catch(() => []),
      byPhone ? call(`/staff/orders${query({ phone: term, page: 1 })}`).then((r) => rows<StaffOrder>(r)).catch(() => []) : [],
    ]).then(([customers, found]) => live && setRemote({ q: later, customers, orders: found }))
    return () => {
      live = false
    }
  }, [later, call])

  const q = text.trim()
  const waiting = q.length >= 2 && remote.q !== q
  const hits = useMemo<Hit[]>(() => {
    const go = (href: string) => () => goTo(href)
    const order = (o: StaffOrder, group: string): Hit => ({ key: `o${o.id}`, group, ...ORDER_LOOK[o.status], title: `№ ${o.id} · ${guestName(o) || t.noName}`, note: [ORDER_STATUS[lang][o.status], prettyPhone(guestPhone(o)), formatPrice(o.total)].filter(Boolean).join(' · '), run: () => openOrder(o.id) })
    const word = normalize(q)
    const places = sections.filter((s) => !word || normalize(t.sections[s]).includes(word)).map((s): Hit => ({ key: s, group: t.groups.go, icon: SECTION_ICON[s], tone: 'brand', title: t.sections[s], run: go(sectionHref(s)) }))
    const make: Hit[] = isAdmin
      ? [
          { key: 'new-dish', group: t.groups.create, icon: Utensils, tone: 'warm', title: t.addDish, run: go('/panel/menu?new=dish') },
          { key: 'new-user', group: t.groups.create, icon: UserPlus, tone: 'warm', title: t.newUser, run: go('/panel/users?new=user') },
        ].filter((x) => !word || normalize(x.title).includes(word))
      : []
    if (!q) return [...places, ...make]
    const active = (orders ?? []).filter((o) => matchOrder(o, q)).slice(0, 6)
    const number = q.replace(/^[№#]\s*/, '')
    const fresh = remote.q.length >= 2 && q.startsWith(remote.q.slice(0, 2)) ? remote : { customers: [], orders: [] }
    return [
      ...active.map((o) => order(o, t.groups.active)),
      ...(/^\d{1,6}$/.test(number) && !active.some((o) => String(o.id) === number) ? [{ key: 'number', group: t.groups.orders, icon: Hash, title: t.openNumber(number), run: () => openOrder(Number(number)) }] : []),
      ...fresh.orders.filter((o) => !active.some((a) => a.id === o.id)).slice(0, 5).map((o) => order(o, t.groups.orders)),
      ...fresh.customers.slice(0, 5).map((c): Hit => ({ key: `c${c.id}`, group: t.groups.customers, icon: User, tone: 'green', title: c.full_name || t.noName, note: prettyPhone(c.phone), run: go(`/panel/customers?open=${searchTerm(c.phone)}`) })),
      ...dishes.filter((d) => word.length > 1 && normalize(d.name).includes(word)).slice(0, 5).map((d): Hit => ({ key: `d${d.id}`, group: t.groups.dishes, icon: Utensils, tone: 'warm', title: d.name, note: [d.category?.name, formatPrice(Number(d.price) || 0)].filter(Boolean).join(' · '), run: go(`/panel/menu?dish=${d.id}`) })),
      ...places,
      ...make,
    ]
  }, [q, orders, remote, dishes, sections, isAdmin, t, lang, openOrder])

  const current = Math.min(at, Math.max(0, hits.length - 1))
  useEffect(() => {
    list.current?.querySelector(`[data-i="${current}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [current])
  const choose = (hit?: Hit) => {
    if (!hit) return
    // Сначала закрываемся: иначе фокус из нового окна вернётся сюда.
    after.current = hit.run
    setOpen(false)
  }

  return (
    <Dialog.Root open={open} onOpenChange={(e) => setOpen(e.open)} onExitComplete={() => (onClose(), after.current?.())} placement="top" motionPreset="none" scrollBehavior="inside" size="lg" lazyMount unmountOnExit>
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner px="3">
          <Dialog.Content aria-label={t.find} mt={{ base: '3', md: '12vh' }} maxH={{ base: '80dvh', md: '70dvh' }} overflow="hidden" _open={{ animationName: 'pop-in', animationDuration: '.26s' }} _closed={{ animationName: 'pop-out', animationDuration: '.12s' }}>
            <HStack px="5" h="16" gap="3" borderBottomWidth="1px" flex="none">
              {waiting ? <Spinner size="sm" color="brand.500" /> : <Search size={20} />}
              <Input
                variant="flushed"
                border="0"
                _focus={{ boxShadow: 'none' }}
                focusRing="none"
                h="100%"
                fontSize="lg"
                autoFocus
                role="combobox"
                aria-expanded
                aria-controls="palette"
                aria-activedescendant={hits[current] && `hit-${hits[current].key}`}
                aria-label={t.findAll}
                placeholder={t.findHint}
                autoComplete="off"
                value={text}
                onChange={(e) => (setText(e.target.value), setAt(0))}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault()
                    setAt((current + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % Math.max(1, hits.length))
                  } else if (e.key === 'Enter') {
                    e.preventDefault()
                    choose(hits[current])
                  }
                }}
              />
            </HStack>
            <Box ref={list} id="palette" role="listbox" aria-label={t.find} p="2" overflowY="auto" minH="0">
              {!hits.length && !waiting && <Text p="8" textAlign="center" color="gray.600">{t.nothing}</Text>}
              {hits.map((hit, i) => (
                <Box key={hit.key}>
                  {hits[i - 1]?.group !== hit.group && <Text px="3" pt="3" pb="1" fontSize="xs" fontWeight="700" color="gray.500">{hit.group}</Text>}
                  <HStack id={`hit-${hit.key}`} data-i={i} role="option" aria-selected={i === current} px="3" py="2" gap="3" rounded="l2" cursor="pointer" bg={i === current ? 'brand.50' : undefined} onMouseMove={() => i !== current && setAt(i)} onClick={() => choose(hit)}>
                    <Center boxSize="10" rounded="l1" colorPalette={hit.tone ?? 'gray'} bg="colorPalette.subtle" color="colorPalette.fg" flex="none"><hit.icon size={19} /></Center>
                    <Box flex="1" minW="0">
                      <Text fontWeight="600" truncate>{hit.title}</Text>
                      {hit.note && <Text fontSize="sm" color="gray.600" truncate>{hit.note}</Text>}
                    </Box>
                    {i === current && <Box color="brand.600" hideBelow="md"><CornerDownLeft size={18} /></Box>}
                  </HStack>
                </Box>
              ))}
            </Box>
            <Text hideBelow="md" px="5" py="2.5" fontSize="xs" color="gray.600" borderTopWidth="1px" flex="none">{t.findKeys}</Text>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  )
}
