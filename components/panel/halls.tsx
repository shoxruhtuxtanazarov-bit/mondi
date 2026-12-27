'use client'

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Box, Button, Center, Flex, Grid, Heading, HStack, IconButton, Input, Stack, Switch, Text } from '@chakra-ui/react'
import {
  Armchair, Blocks, BrickWall, CakeSlice, CloudOff, CloudUpload, ConciergeBell, CookingPot, Copy, Cylinder, DoorOpen, Eye, EyeOff, Fence, Grid2x2, Lamp, LayoutGrid, Library, Martini, Minus, Moon, Plus, RectangleHorizontal, RockingChair, RotateCcw, RotateCw,
  Rows3, Save, Settings2, Sofa, Sprout, SquareDashed, Sun, Theater, Trash2, Tv, Undo2, Utensils, ZoomIn, ZoomOut, type LucideIcon,
} from 'lucide-react'
import { ApiError, errorText } from '@/lib/api'
import { createDraft, readDrafts, removeDraft, saveDraft } from '@/lib/hallDrafts'
import {
  COLOR_LIST, COLORS, copyItem, FLOORS, HALL_MAX, HALL_MIN, isRound, isTable, KIND_GROUPS, KINDS, MAX_ITEMS, MAX_SEATS, newItem, seatsNear, splitSet, styleOf, TABLE_PRESETS, toBody, toHall, WALL_COLORS, WALLS,
  type Floor, type Hall, type ItemKind, type PlanItem, type Walls,
} from '@/lib/plan'
import { HallCanvas, type HallControls } from '../hall/HallCanvas'
import { usePanel } from './core'
import { TEMPLATE_LIST, TEMPLATES, type TemplateKey } from './hallTemplates'
import { Await, Card, Confirm, Empty, Labeled, Modal, Pick, Seg } from './ui'

const KIND_ICON: Record<ItemKind, LucideIcon> = {
  table: Utensils, chair: Armchair, armchair: RockingChair, sofa: Sofa, wall: BrickWall, fence: Fence, door: DoorOpen, window: Grid2x2, column: Cylinder, stairs: Rows3, reception: ConciergeBell, bar: Martini,
  showcase: CakeSlice, shelf: Library, appliance: CookingPot, tv: Tv, plant: Sprout, lamp: Lamp, carpet: RectangleHorizontal, stage: Theater, kids: Blocks, zone: SquareDashed,
}
type Meta = Pick<Hall, 'name' | 'width' | 'length' | 'floor' | 'walls' | 'wall_color' | 'is_public'>
const body = (h: Hall) => ({ name: h.name.trim(), width: h.width, length: h.length, floor: h.floor, walls: h.walls, wall_color: h.wall_color, is_public: h.is_public, items: h.items.map(toBody) })
const same = (a: Hall, b: Hall) => JSON.stringify(body(a)) === JSON.stringify(body(b))
const without = <T,>(list: Record<number, T>, id: number) => Object.fromEntries(Object.entries(list).filter(([key]) => Number(key) !== id)) as Record<number, T>
const without2 = (x: object, ...keys: string[]) => Object.fromEntries(Object.entries(x).filter(([key]) => !keys.includes(key)))
const typing = (target: EventTarget) => target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)

/** Конструктор зала: комнаты кафе, столы, ограждения и декор. Гости видят открытые залы при брони. */
export function Halls() {
  const { t, lang, call, say } = usePanel()
  const text = t.hall
  const [saved, setSaved] = useState<Hall[] | null>(null)
  // Сервер ещё не хранит залы: работаем с черновиками в этом браузере.
  const [local, setLocal] = useState(false)
  // Сервер уже хранит залы, а в браузере остались черновики: предлагаем перенести.
  const [left, setLeft] = useState(0)
  const [moving, setMoving] = useState(false)
  const [error, setError] = useState('')
  // Черновики: правки живут здесь, пока не нажали «Сохранить». У каждого зала свой.
  const [drafts, setDrafts] = useState<Record<number, Hall>>({})
  const [hallId, setHallId] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [view, setView] = useState<'top' | '3d'>('top')
  const [night, setNight] = useState(false)
  const [saving, setSaving] = useState(false)
  const [dialog, setDialog] = useState<'new' | 'settings' | 'remove' | null>(null)
  const [past, setPast] = useState<Record<number, Hall[]>>({})
  // Пока идёт одно движение, правки сливаются в одну запись истории.
  const merging = useRef<ReturnType<typeof setTimeout> | null>(null)
  const apart = () => {
    if (merging.current) clearTimeout(merging.current)
    merging.current = null
  }
  const controls = useRef<HallControls>(null)

  useEffect(() => {
    let off = false
    call<unknown>('/staff/halls')
      .then((data) => {
        if (off) return
        setSaved(Array.isArray(data) ? data.map(toHall) : [])
        setLeft(readDrafts().length)
      })
      .catch((err) => {
        if (off) return
        if (!(err instanceof ApiError && err.status === 404)) return setError(errorText(err, lang))
        setLocal(true)
        setSaved(readDrafts().map((h) => toHall(h as unknown as Parameters<typeof toHall>[0])))
      })
    return () => {
      off = true
    }
  }, [call, lang])

  const original = saved?.find((h) => h.id === hallId) ?? saved?.[0]
  const hall = original ? (drafts[original.id] ?? original) : undefined
  const dirty = Boolean(original && hall && !same(original, hall))
  const anyDirty = Boolean(saved?.some((h) => drafts[h.id] && !same(h, drafts[h.id])))
  useEffect(() => {
    if (!anyDirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [anyDirty])

  // Один вход для сервера и для черновиков: дальше код не знает, где лежит зал.
  const store = {
    create: (data: Record<string, unknown>) => (local ? Promise.resolve(createDraft(data)) : call('/staff/halls', { method: 'POST', body: data })),
    save: (id: number, data: Record<string, unknown>) => (local ? Promise.resolve(saveDraft(id, data)) : call(`/staff/halls/${id}`, { method: 'PUT', body: data })),
    remove: (id: number) => (local ? Promise.resolve(removeDraft(id)) : call(`/staff/halls/${id}`, { method: 'DELETE' })),
  }
  const read = (raw: unknown) => toHall(raw as Parameters<typeof toHall>[0])
  /** Черновики из браузера уходят на сервер; занятое название получает пометку. */
  const moveDrafts = async () => {
    setMoving(true)
    try {
      for (const draft of readDrafts()) {
        const taken = saved?.some((h) => h.name.toLowerCase() === draft.name.toLowerCase())
        // Номера черновика серверу не нужны: он выдаст свои.
        const made = read(await call('/staff/halls', { method: 'POST', body: { ...without2(draft, 'id', 'sort'), name: taken ? `${draft.name} (2)`.slice(0, 60) : draft.name, items: draft.items.map((x) => without2(x, 'id', 'hall_id')) } }))
        removeDraft(draft.id)
        setSaved((list) => [...(list ?? []), made])
        setHallId(made.id)
      }
      say(text.moved)
    } catch (err) {
      say(errorText(err, lang), true)
    } finally {
      setLeft(readDrafts().length)
      setMoving(false)
    }
  }

  const edit = (next: Hall) => {
    if (!hall) return
    // Одно движение пальцем — одна запись в истории, а не сотня.
    if (!merging.current) setPast((list) => ({ ...list, [hall.id]: [...(list[hall.id] ?? []).slice(-59), hall] }))
    else clearTimeout(merging.current)
    merging.current = setTimeout(() => (merging.current = null), 500)
    setDrafts((list) => ({ ...list, [next.id]: next }))
  }
  const undo = () => {
    const back = hall && past[hall.id]?.at(-1)
    if (!back) return
    setPast((list) => ({ ...list, [back.id]: list[back.id].slice(0, -1) }))
    apart()
    setDrafts((list) => ({ ...list, [back.id]: back }))
    if (!back.items.some((x) => x.key === selected)) setSelected(null)
  }
  const item = hall?.items.find((x) => x.key === selected)
  const change = (next: PlanItem) => hall && edit({ ...hall, items: hall.items.map((x) => (x.key === next.key ? next : x)) })
  const add = (kind: ItemKind, extra: Partial<PlanItem> = {}) => {
    if (!hall) return
    if (hall.items.length >= MAX_ITEMS) return say(text.tooMany, true)
    const made = { ...newItem(kind, hall), ...extra }
    // Новые предметы не складываем в одну точку: каждый чуть в стороне от предыдущего.
    const shift = (hall.items.length % 6) * 25
    made.x = Math.min(hall.width, made.x + shift)
    made.y = Math.min(hall.length, made.y + shift)
    apart()
    edit({ ...hall, items: [...hall.items, made] })
    setSelected(made.key)
  }
  /** Комплект → отдельные стол и стулья на тех же местах. */
  const split = () => {
    if (!hall || !item) return
    const parts = splitSet(item, hall)
    if (hall.items.length + parts.length - 1 > MAX_ITEMS) return say(text.tooMany, true)
    apart()
    edit({ ...hall, items: hall.items.flatMap((x) => (x.key === item.key ? parts : [x])) })
    say(text.splitDone(parts.length - 1))
  }
  const remove = () => {
    if (!hall || !item) return
    apart()
    edit({ ...hall, items: hall.items.filter((x) => x.key !== item.key) })
    setSelected(null)
  }
  const copy = () => {
    if (!hall || !item) return
    if (hall.items.length >= MAX_ITEMS) return say(text.tooMany, true)
    const made = copyItem(item, hall)
    apart()
    edit({ ...hall, items: [...hall.items, made] })
    setSelected(made.key)
  }

  const save = async () => {
    if (!hall || !original || saving) return
    const labels = new Set<string>()
    for (const x of hall.items.filter(isTable)) {
      const label = x.label?.trim().toLowerCase()
      if (!label || labels.has(label)) {
        setSelected(x.key)
        return say(label ? text.sameLabel(x.label!.trim()) : text.needLabel, true)
      }
      labels.add(label)
    }
    setSaving(true)
    try {
      const fresh = read(await store.save(hall.id, body(hall)))
      // Сервер отвечает предметами в том же порядке: по месту в списке возвращаем выделение.
      const at = hall.items.findIndex((x) => x.key === selected)
      setSaved((list) => list?.map((h) => (h.id === fresh.id ? fresh : h)) ?? null)
      setDrafts((list) => without(list, hall.id))
      setPast((list) => without(list, hall.id))
      setSelected(fresh.items[at]?.key ?? null)
      say(text.saved)
    } catch (err) {
      say(errorText(err, lang), true)
    } finally {
      setSaving(false)
    }
  }

  const keys = (e: KeyboardEvent) => {
    if (typing(e.target) || !hall) return
    const cmd = e.metaKey || e.ctrlKey
    if (cmd && e.key.toLowerCase() === 'z') return e.preventDefault(), undo()
    if (cmd && e.key.toLowerCase() === 's') return e.preventDefault(), void save()
    if (!item) return
    const step = e.shiftKey ? 25 : 5
    const move: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    if (move[e.key]) {
      e.preventDefault()
      change({ ...item, x: Math.min(hall.width, Math.max(0, item.x + move[e.key][0])), y: Math.min(hall.length, Math.max(0, item.y + move[e.key][1])) })
    } else if (e.key === 'Delete' || e.key === 'Backspace') remove()
    else if (e.key.toLowerCase() === 'r') change({ ...item, rotation: (item.rotation + (e.shiftKey ? 345 : 15)) % 360 })
    else if (cmd && e.key.toLowerCase() === 'd') {
      e.preventDefault()
      copy()
    } else if (e.key === 'Escape') setSelected(null)
  }

  const tables = hall?.items.filter(isTable) ?? []
  return (
    <Stack gap="4" onKeyDown={keys}>
      <Await error={error} ready={Boolean(saved)} rows={1} height="420px">
        {local && (
          <Card display="flex" gap="3" alignItems="center" flexWrap="wrap" bg="warm.50" borderWidth="1px" borderColor="warm.200">
            <Center boxSize="10" rounded="l2" bg="warm.100" color="warm.700" flex="none"><CloudOff size={20} /></Center>
            <Box flex="1" minW="220px">
              <Text fontWeight="700">{text.localTitle}</Text>
              <Text color="gray.700" textStyle="sm">{text.localHint}</Text>
            </Box>
            {saved?.some((h) => h.is_public && h.items.some((x) => isTable(x) && x.is_bookable)) && (
              <Button asChild variant="surface" colorPalette="gray"><a href={`/${lang}/booking?preview=halls#hall`} target="_blank" rel="noreferrer"><Eye /> {text.asGuest}</a></Button>
            )}
          </Card>
        )}
        {!local && left > 0 && (
          <Card display="flex" gap="3" alignItems="center" flexWrap="wrap" bg="brand.50" borderWidth="1px" borderColor="brand.200">
            <Center boxSize="10" rounded="l2" bg="brand.100" color="brand.700" flex="none"><CloudUpload size={20} /></Center>
            <Box flex="1" minW="220px">
              <Text fontWeight="700">{text.leftTitle(left)}</Text>
              <Text color="gray.700" textStyle="sm">{text.leftHint}</Text>
            </Box>
            <Button loading={moving} onClick={moveDrafts}><CloudUpload /> {text.move}</Button>
          </Card>
        )}
        <Flex gap="3" wrap="wrap" align="center">
          {saved && saved.length > 0 && hall && (
            <Seg
              label={t.sections.halls}
              value={String(hall.id)}
              onChange={(v) => (setHallId(Number(v)), setSelected(null))}
              items={saved.map((h) => ({ value: String(h.id), label: (drafts[h.id] ?? h).name, icon: (drafts[h.id] ?? h).is_public ? undefined : EyeOff }))}
            />
          )}
          <Button variant="surface" onClick={() => setDialog('new')}><Plus /> {text.add}</Button>
          {hall && (
            <HStack ml="auto" gap="2">
              <IconButton variant="surface" colorPalette="gray" aria-label={text.undo} title={text.undo} disabled={!past[hall.id]?.length} onClick={undo}><Undo2 /></IconButton>
              <IconButton variant="surface" colorPalette="gray" aria-label={text.settings} title={text.settings} onClick={() => setDialog('settings')}><Settings2 /></IconButton>
              <Button loading={saving} disabled={!dirty} onClick={save} title={dirty ? text.unsaved : undefined}><Save /> {text.save}</Button>
            </HStack>
          )}
        </Flex>

        {!hall ? (
          <Empty icon={LayoutGrid} title={text.empty}>{text.emptyHint}</Empty>
        ) : (
          // На телефоне свойства идут сразу под планом: выбрал предмет — они перед глазами.
          <Grid templateColumns={{ base: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) 330px' }} templateAreas={{ base: '"plan" "form" "tools"', lg: '"plan form" "tools form"' }} gap="4" alignItems="start">
              <Card gridArea="plan" p="0" overflow="hidden" position="relative" h={{ base: '58vh', lg: 'calc(100vh - 300px)' }} minH="340px" maxH="760px" tabIndex={0} css={{ background: night ? 'radial-gradient(120% 90% at 50% 0%, #2b3a5c 0%, #17223b 55%, #0d1526 100%)' : 'radial-gradient(120% 90% at 50% 0%, #ffffff 0%, #e4f2f6 55%, #cfe6ec 100%)', transition: 'background .6s' }} _focusVisible={{ outline: '2px solid', outlineColor: 'brand.500' }}>
                <HallCanvas key={hall.id} ref={controls} hall={hall} look={{ selected, edit: true }} mode="edit" view={view} night={night} onPick={(x) => setSelected(x?.key ?? null)} onChange={change} label={text.plan(hall.name)} />
                <HStack position="absolute" top="3" right="3" gap="2">
                  <Button size="sm" variant="solid" bg="white" color="brand.800" shadow="card" _hover={{ bg: 'gray.50' }} aria-pressed={view === '3d'} onClick={() => setView(view === 'top' ? '3d' : 'top')}>{view === 'top' ? text.threeD : text.top}</Button>
                  <IconButton size="sm" bg="white" color="brand.800" shadow="card" _hover={{ bg: 'gray.50' }} aria-pressed={night} aria-label={night ? text.day : text.evening} title={night ? text.day : text.evening} onClick={() => setNight(!night)}>{night ? <Sun /> : <Moon />}</IconButton>
                  <IconButton size="sm" bg="white" color="brand.800" shadow="card" _hover={{ bg: 'gray.50' }} aria-label={text.closer} title={text.closer} onClick={() => controls.current?.zoom(1.3)}><ZoomIn /></IconButton>
                  <IconButton size="sm" bg="white" color="brand.800" shadow="card" _hover={{ bg: 'gray.50' }} aria-label={text.farther} title={text.farther} onClick={() => controls.current?.zoom(1 / 1.3)}><ZoomOut /></IconButton>
                </HStack>
                <Text position="absolute" left="3" bottom="3" px="2.5" py="1" rounded="full" bg="blackAlpha.600" color="white" fontSize="xs" pointerEvents="none">
                  {(hall.width / 100).toLocaleString(lang)} × {(hall.length / 100).toLocaleString(lang)} м · {text.summary(tables.length, tables.reduce((n, x) => n + (x.seats ?? 0), 0))}
                </Text>
              </Card>
              <Card gridArea="tools">
                <Heading as="h2" size="sm" mb="3">{text.palette}</Heading>
                <Stack gap="3.5">
                  {KIND_GROUPS.map((group) => (
                    <Box key={group.key}>
                      <Text color="gray.600" textStyle="sm" fontWeight="600" mb="1.5">{text.groups[group.key]}</Text>
                      <Flex gap="2" wrap="wrap">
                        {/* Стол, стул, кресло и диван ставятся по отдельности: из них собирают любое место. */}
                        {group.key === 'seats' && (
                          <>
                            <Button size="sm" variant="surface" data-add="table" onClick={() => add('table')}><Utensils /> {text.kinds.table}</Button>
                            <Button size="sm" variant="surface" data-add="table-round" onClick={() => add('table', { shape: 'round', width: 100, depth: 100 })}><Utensils /> {text.roundTable}</Button>
                          </>
                        )}
                        {group.kinds.filter((kind) => kind !== 'table').map((kind) => {
                          const Icon = KIND_ICON[kind]
                          return <Button key={kind} size="sm" variant="surface" colorPalette="gray" data-add={kind} onClick={() => add(kind)}><Icon /> {text.kinds[kind]}</Button>
                        })}
                      </Flex>
                      {/* Готовые комплекты: стол сразу со стульями. Потом комплект можно разобрать. */}
                      {group.key === 'seats' && (
                        <>
                          <Text color="gray.600" textStyle="xs" mt="2.5" mb="1.5">{text.sets}</Text>
                          <Flex gap="2" wrap="wrap">
                            {TABLE_PRESETS.map((preset) => (
                              <Button key={preset.key} size="sm" variant="outline" colorPalette="gray" data-add-set={preset.key} onClick={() => add('table', { seats: preset.seats, shape: preset.shape, width: preset.width, depth: preset.depth, bare: false })}>
                                {text.presets[preset.key as keyof typeof text.presets]}
                              </Button>
                            ))}
                          </Flex>
                        </>
                      )}
                    </Box>
                  ))}
                </Stack>
              </Card>

            <Card gridArea="form" display="grid" gap="4" position={{ lg: 'sticky' }} top={{ lg: '4' }}>
              {item ? (
                <ItemForm key={item.key} item={item} hall={hall} onChange={change} onCopy={copy} onRemove={remove} onSplit={split} />
              ) : (
                <>
                  <Heading as="h2" size="md">{hall.name}</Heading>
                  <Text color="gray.600">{text.pickHint}</Text>
                  {!hall.is_public && <HStack color="warm.700" fontWeight="600"><EyeOff size={17} /> {text.hidden}</HStack>}
                </>
              )}
            </Card>
          </Grid>
        )}
      </Await>

      {dialog === 'new' && (
        <HallDialog
          title={text.add}
          onClose={() => setDialog(null)}
          onSave={async (meta, template) => {
            try {
              const made = read(await store.create({ ...meta, items: template ? TEMPLATES[template].items.map((x) => toBody({ ...x, key: '' })) : [] }))
              setSaved((list) => [...(list ?? []), made])
              setHallId(made.id)
              setSelected(null)
              return true
            } catch (err) {
              say(errorText(err, lang), true)
              return false
            }
          }}
        />
      )}
      {dialog === 'settings' && hall && (
        <HallDialog
          title={text.settings}
          hall={hall}
          onClose={() => setDialog((d) => (d === 'settings' ? null : d))}
          onRemove={() => setDialog('remove')}
          onSave={async (meta) => {
            // Зал стал меньше — предметы, оказавшиеся за стеной, возвращаем внутрь.
            apart()
            edit({ ...hall, ...meta, items: hall.items.map((x) => ({ ...x, x: Math.min(x.x, meta.width), y: Math.min(x.y, meta.length) })) })
            return true
          }}
        />
      )}
      {dialog === 'remove' && hall && (
        <Confirm
          icon={Trash2}
          title={`${text.remove}: ${hall.name}`}
          hint={text.removeHint}
          yes={text.remove}
          onClose={() => setDialog(null)}
          onYes={async () => {
            try {
              await store.remove(hall.id)
              setSaved((list) => list?.filter((h) => h.id !== hall.id) ?? null)
              setDrafts((list) => without(list, hall.id))
              setHallId(0)
              setSelected(null)
              return true
            } catch (err) {
              say(errorText(err, lang), true)
              return false
            }
          }}
        />
      )}
    </Stack>
  )
}

/** Число с клавиатуры: пока набирают, не мешаем; готовое значение приводим к границам. */
function NumField({ value, min, max, step = 5, onChange }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <Input
      size="lg"
      inputMode="numeric"
      value={draft ?? String(value)}
      onChange={(e) => {
        const raw = e.target.value.replace(/\D/g, '').slice(0, 4)
        setDraft(raw)
        const n = Number(raw)
        if (raw && n >= min && n <= max) onChange(n)
      }}
      onBlur={() => {
        if (draft !== null && draft !== '') onChange(Math.min(max, Math.max(min, Math.round(Number(draft) / step) * step)))
        setDraft(null)
      }}
    />
  )
}

function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <Switch.Root checked={checked} onCheckedChange={(e) => onChange(e.checked)} colorPalette="green" w="100%" justifyContent="space-between">
      <Switch.HiddenInput />
      <Switch.Label fontWeight="600">{children}</Switch.Label>
      <Switch.Control><Switch.Thumb /></Switch.Control>
    </Switch.Root>
  )
}

/** Кружки с цветами: выбранный обведён. */
function Swatches({ value, list, onChange }: { value: string; list: string[]; onChange: (color: string) => void }) {
  const { t } = usePanel()
  return (
    <Flex gap="2" wrap="wrap" role="radiogroup">
      {list.map((key) => (
        <Box
          key={key}
          as="button"
          role="radio"
          aria-checked={value === key}
          aria-label={t.hall.colors[key]}
          title={t.hall.colors[key]}
          boxSize="8"
          rounded="full"
          cursor="pointer"
          bg={COLORS[key]}
          borderWidth="2px"
          borderColor="white"
          transition="transform .15s, box-shadow .15s"
          boxShadow={value === key ? '0 0 0 2.5px var(--chakra-colors-brand-600)' : '0 0 0 1px rgba(6,48,61,.22)'}
          transform={value === key ? 'scale(1.08)' : undefined}
          _hover={{ transform: 'scale(1.12)' }}
          onClick={() => onChange(key)}
          {...{ type: 'button' }}
        />
      ))}
    </Flex>
  )
}

function ItemForm({ item, hall, onChange, onCopy, onRemove, onSplit }: { item: PlanItem; hall: Hall; onChange: (item: PlanItem) => void; onCopy: () => void; onRemove: () => void; onSplit: () => void }) {
  const { t } = usePanel()
  const text = t.hall
  const spec = KINDS[item.kind]
  const Icon = KIND_ICON[item.kind]
  const round = isRound(item)
  const seats = item.seats ?? 2
  // У стола без стульев места считаем по тому, что стоит рядом: стулья, кресла, диваны.
  const near = isTable(item) && item.bare ? seatsNear(item, hall) : 0
  const turn = (by: number) => onChange({ ...item, rotation: (item.rotation + by + 360) % 360 })
  return (
    <>
      <HStack gap="3">
        <Center boxSize="10" rounded="l2" bg="brand.50" color="brand.700" flex="none"><Icon size={20} /></Center>
        <Heading as="h2" size="md">{text.kinds[item.kind]}</Heading>
      </HStack>
      {(isTable(item) || item.kind === 'zone') && (
        <Labeled label={isTable(item) ? text.label : text.zoneName}>
          <Input size="lg" value={item.label ?? ''} maxLength={30} placeholder={isTable(item) ? text.labelPh : undefined} onChange={(e) => onChange({ ...item, label: e.target.value })} />
        </Labeled>
      )}
      {isTable(item) && (
        <>
          <Labeled label={text.chairs} hint={item.bare ? text.bareHint : text.setHint}>
            <Seg label={text.chairs} size="sm" value={item.bare ? 'bare' : 'set'} onChange={(v) => onChange({ ...item, bare: v === 'bare' })} items={[{ value: 'bare', label: text.bare }, { value: 'set', label: text.withChairs }]} />
          </Labeled>
          {!item.bare && <Button variant="surface" data-split onClick={onSplit}><Blocks /> {text.split}</Button>}
          <Labeled label={item.bare ? text.seatsBook : text.seats}>
            <HStack gap="3">
              <IconButton variant="surface" size="lg" aria-label={text.fewer} disabled={seats <= 1} onClick={() => onChange({ ...item, seats: seats - 1 })}><Minus /></IconButton>
              <Text minW="10" textAlign="center" fontSize="2xl" fontWeight="700" fontVariantNumeric="tabular-nums" aria-live="polite">{seats}</Text>
              <IconButton variant="surface" size="lg" aria-label={text.more} disabled={seats >= MAX_SEATS} onClick={() => onChange({ ...item, seats: seats + 1 })}><Plus /></IconButton>
            </HStack>
          </Labeled>
          {item.bare && (
            <HStack gap="2" wrap="wrap" color="gray.700" textStyle="sm" data-near={near}>
              <Text>{near ? text.near(near) : text.nearNone}</Text>
              {near > 0 && near !== seats && <Button size="xs" variant="surface" onClick={() => onChange({ ...item, seats: near })}>{text.nearUse(near)}</Button>}
            </HStack>
          )}
          <Labeled label={text.shape}>
            <Seg
              label={text.shape}
              size="sm"
              value={item.shape === 'round' ? 'round' : 'rect'}
              // Круглый стол — одинаковые стороны: берём большую.
              onChange={(shape) => onChange({ ...item, shape, ...(shape === 'round' ? { width: Math.max(item.width, item.depth), depth: Math.max(item.width, item.depth) } : {}) })}
              items={[{ value: 'rect', label: text.rect }, { value: 'round', label: text.round }]}
            />
          </Labeled>
        </>
      )}
      {spec.styles && (
        <Labeled label={text.style}>
          <Flex gap="2" wrap="wrap">
            {spec.styles.map((style) => {
              const on = styleOf(item) === style
              return (
                <Button
                  key={style}
                  size="sm"
                  variant={on ? 'solid' : 'surface'}
                  colorPalette={on ? 'brand' : 'gray'}
                  aria-pressed={on}
                  // Круглый ковёр — одинаковые стороны.
                  onClick={() => onChange({ ...item, style, ...(item.kind === 'carpet' && style === 'round' ? { width: Math.max(item.width, item.depth), depth: Math.max(item.width, item.depth) } : {}) })}
                >
                  {text.styles[item.kind]?.[style] ?? style}
                </Button>
              )
            })}
          </Flex>
        </Labeled>
      )}
      {spec.color && !(isTable(item) && item.bare) && (
        <Labeled label={isTable(item) ? text.chairColor : text.color}>
          <Swatches value={item.color ?? spec.color} list={COLOR_LIST} onChange={(color) => onChange({ ...item, color })} />
        </Labeled>
      )}
      <Grid templateColumns="1fr 1fr" gap="3">
        <Labeled label={round ? text.diameter : spec.stretch === 'length' ? text.lengthCm : text.widthCm}>
          <NumField value={item.width} min={spec.min} max={Math.min(spec.max, Math.max(hall.width, hall.length))} onChange={(width) => onChange({ ...item, width, ...(round ? { depth: width } : {}) })} />
        </Labeled>
        {!round && spec.stretch === 'both' && (
          <Labeled label={text.depthCm}>
            <NumField value={item.depth} min={spec.min} max={spec.max} onChange={(depth) => onChange({ ...item, depth })} />
          </Labeled>
        )}
      </Grid>
      {!round && (
        <Labeled label={text.turn}>
          <HStack gap="3">
            <IconButton variant="surface" size="lg" aria-label={text.turnLeft} title={text.turnLeft} onClick={() => turn(-15)}><RotateCcw /></IconButton>
            <Text minW="12" textAlign="center" fontWeight="700" fontVariantNumeric="tabular-nums">{item.rotation}°</Text>
            <IconButton variant="surface" size="lg" aria-label={text.turnRight} title={text.turnRight} onClick={() => turn(15)}><RotateCw /></IconButton>
            <Button variant="surface" size="lg" px="3" onClick={() => turn(90)}>90°</Button>
          </HStack>
        </Labeled>
      )}
      {isTable(item) && <Toggle checked={item.is_bookable} onChange={(is_bookable) => onChange({ ...item, is_bookable })}>{text.bookable}</Toggle>}
      <Flex gap="2" pt="1">
        <Button flex="1" variant="surface" colorPalette="gray" onClick={onCopy}><Copy /> {text.copy}</Button>
        <Button flex="1" variant="surface" colorPalette="red" onClick={onRemove}><Trash2 /> {text.delete}</Button>
      </Flex>
    </>
  )
}

function HallDialog({ title, hall, onClose, onSave, onRemove }: { title: string; hall?: Hall; onClose: () => void; onSave: (meta: Meta, template?: TemplateKey) => Promise<boolean>; onRemove?: () => void }) {
  const { t, say } = usePanel()
  const text = t.hall
  const [name, setName] = useState(hall?.name ?? '')
  const [width, setWidth] = useState(String((hall?.width ?? 1000) / 100))
  const [length, setLength] = useState(String((hall?.length ?? 700) / 100))
  const [floor, setFloor] = useState<Floor>(hall?.floor ?? 'wood')
  const [walls, setWalls] = useState<Walls>(hall?.walls ?? 'full')
  const [wallColor, setWallColor] = useState(hall?.wall_color ?? 'white')
  const [template, setTemplate] = useState<TemplateKey>('empty')
  // Шаблон приносит свои размеры и отделку; дальше их можно поправить.
  const choose = (key: TemplateKey) => {
    const made = TEMPLATES[key]
    setTemplate(key)
    setWidth(String(made.width / 100))
    setLength(String(made.length / 100))
    setFloor(made.floor)
    setWalls(made.walls)
    setWallColor(made.wall_color ?? 'white')
    setOpen(made.is_public)
    if (!name.trim() || TEMPLATE_LIST.some((k) => text.templates[k] === name)) setName(key === 'empty' ? '' : text.templates[key])
  }
  const [open, setOpen] = useState(hall?.is_public ?? true)
  const [busy, setBusy] = useState(false)
  const cm = (v: string) => Math.round(Number(v.replace(',', '.')) * 100)
  const meters = (v: string) => v.replace(/[^\d.,]/g, '').slice(0, 5)
  return (
    <Modal
      icon={LayoutGrid}
      title={title}
      size="sm"
      onClose={onClose}
      onSubmit={async (close) => {
        const meta = { name: name.trim(), width: cm(width), length: cm(length), floor, walls, wall_color: wallColor === 'white' ? null : wallColor, is_public: open }
        if (![meta.width, meta.length].every((v) => v >= HALL_MIN && v <= HALL_MAX)) return say(text.tooSmall, true)
        setBusy(true)
        // Шаблон рассчитан на свой размер: в зал меньше он не поместится, и тогда зал создаётся пустым.
        const fits = !hall && template !== 'empty' && meta.width >= TEMPLATES[template].width && meta.length >= TEMPLATES[template].length
        if (await onSave(meta, fits ? template : undefined)) close()
        setBusy(false)
      }}
      footer={(close) => (
        <>
          {onRemove && <Button type="button" variant="ghost" colorPalette="red" mr="auto" onClick={() => (onRemove(), close())}><Trash2 /> {text.remove}</Button>}
          {!onRemove && <Button type="button" variant="ghost" colorPalette="gray" mr="auto" onClick={close}>{t.cancel}</Button>}
          <Button type="submit" size="lg" loading={busy} disabled={!name.trim()}>{hall ? t.save : text.add}</Button>
        </>
      )}
    >
      <Stack gap="4">
        {!hall && (
          <Labeled label={text.template}>
            <Flex gap="2" wrap="wrap">
              {TEMPLATE_LIST.map((key) => (
                <Button key={key} type="button" size="sm" variant={template === key ? 'solid' : 'surface'} colorPalette={template === key ? 'brand' : 'gray'} aria-pressed={template === key} onClick={() => choose(key)}>{text.templates[key]}</Button>
              ))}
            </Flex>
          </Labeled>
        )}
        <Labeled label={text.name}><Input size="lg" data-autofocus value={name} maxLength={60} placeholder={text.namePh} onChange={(e) => setName(e.target.value)} /></Labeled>
        <Grid templateColumns="1fr 1fr" gap="3">
          <Labeled label={text.width}><Input size="lg" inputMode="decimal" value={width} onChange={(e) => setWidth(meters(e.target.value))} /></Labeled>
          <Labeled label={text.length}><Input size="lg" inputMode="decimal" value={length} onChange={(e) => setLength(meters(e.target.value))} /></Labeled>
        </Grid>
        <Grid templateColumns="1fr 1fr" gap="3">
          <Labeled label={text.floor}><Pick label={text.floor} value={floor} onChange={setFloor} options={FLOORS.map((f) => [f, text.floors[f]])} /></Labeled>
          <Labeled label={text.walls}><Pick label={text.walls} value={walls} onChange={setWalls} options={WALLS.map((w) => [w, text.wallKinds[w]])} /></Labeled>
        </Grid>
        {walls !== 'none' && <Labeled label={text.wallColor}><Swatches value={wallColor} list={WALL_COLORS} onChange={setWallColor} /></Labeled>}
        <Box>
          <Toggle checked={open} onChange={setOpen}>{text.public}</Toggle>
          <Text color="gray.600" textStyle="sm" mt="1">{text.publicHint}</Text>
        </Box>
      </Stack>
    </Modal>
  )
}
