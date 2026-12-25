'use client'

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Box, Button, Center, Flex, Grid, Heading, HStack, IconButton, Input, Stack, Switch, Text } from '@chakra-ui/react'
import { CalendarDays, CalendarPlus, Check, CloudOff, CloudUpload, Eye, Hand, PaintBucket, PartyPopper, Plus, Save, Sparkles, Trash2, Undo2 } from 'lucide-react'
import { ApiError, errorText } from '@/lib/api'
import {
  addDays, backdropColors, cafeToday, DEFAULT_BACKDROP, isHex, isTheme, MAX_TOYS, mix, readExtra, resolveSeason, THEME_LIST, THEME_NAMES, THEMES, TOY_KINDS, TOY_SIZE, toSettings, upcoming, writeExtra,
  type Backdrop, type ThemeEvent, type ThemeId, type ThemeSettings, type Toy, type ToyKind,
} from '@/lib/season'
import { getDict } from '@/lib/i18n'
import { HeaderTrim, HeroDecor, HeroToys, TOYS } from '../seasonDecor'
import { usePanel } from './core'
import { Await, Card, Labeled, Mark, Modal, Pick, Seg } from './ui'

const DRAFT_KEY = 'mondi-theme-draft'
const MAX_EVENTS = 30
const readDraft = (): ThemeSettings | null => {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    return raw ? toSettings(JSON.parse(raw)) : null
  } catch {
    return null
  }
}
/** Сервер получает настройки целиком, без номеров событий: он выдаёт свои. core — поля, которые сервер знает давно. */
const core = (s: ThemeSettings) => ({
  mode: s.mode,
  theme: s.mode === 'manual' ? s.theme : null,
  effects: s.effects,
  greeting_ru: s.greeting_ru?.trim() || null,
  greeting_uz: s.greeting_uz?.trim() || null,
  events: s.events.map((e) => ({ theme: e.theme, date_from: e.date_from, date_to: e.date_to, greeting_ru: e.greeting_ru?.trim() || null, greeting_uz: e.greeting_uz?.trim() || null })),
})
/** Свой фон и игрушки — новые поля: сервер может их ещё не знать. */
const body = (s: ThemeSettings) => ({ ...core(s), background: s.background, toys: s.toys })
const same = (a: ThemeSettings, b: ThemeSettings) => JSON.stringify(body(a)) === JSON.stringify(body(b))
const gradient = (glow: string, mid: string, end: string) => `radial-gradient(120% 120% at 78% 30%, ${glow} 0%, transparent 62%), linear-gradient(160deg, ${mid} 0%, ${end} 100%)`
const paint = (id: ThemeId) => gradient(...THEMES[id].swatch)
const paintOwn = (b: Backdrop) => {
  const c = backdropColors(b)
  return gradient(c.glow, c.mid, c.end)
}
/** Готовые пары цветов для своего фона: верх и низ. */
const BACKDROPS: Array<[string, string]> = [
  // Первым — обычный цвет Mondi: праздничная тема с привычным бирюзовым экраном.
  [DEFAULT_BACKDROP.from, DEFAULT_BACKDROP.to],
  ['#0f5a55', '#0a3140'], ['#b3202e', '#5c0f1c'], ['#1c4f86', '#0b2447'], ['#5b2a86', '#24104a'],
  ['#c06a2b', '#7c3f1f'], ['#d2456b', '#8d2447'], ['#1f7d3c', '#0c4a2a'], ['#2b2a66', '#14143a'],
]
const TOY_COLORS = ['#e63946', '#ffd166', '#5ad1ff', '#7be495', '#ff8fbd', '#b28dff', '#ffffff']
/** Высокие игрушки ставим крупнее: иначе ёлка выйдет ниже шара. */
const startSize = (kind: ToyKind) => (kind === 'tree' || kind === 'snowman' ? 120 : kind === 'balloon' || kind === 'candy' ? 60 : 68)
const clampPct = (v: number) => Math.round(Math.min(100, Math.max(0, v)) * 10) / 10

/** Оформление сайта: времена года и праздники. По календарю, вручную или выключено. */
export function Decor() {
  const { t, lang, call, say } = usePanel()
  const text = t.decor
  const [saved, setSaved] = useState<ThemeSettings | null>(null)
  const [draft, setDraft] = useState<ThemeSettings | null>(null)
  // Сервер ещё не хранит оформление: настройки лежат в этом браузере, а гости видят календарь.
  const [local, setLocal] = useState(false)
  // Сервер хранит оформление, но ещё не знает свой фон и игрушки: они лежат в этом браузере.
  const [extraOff, setExtraOff] = useState(false)
  const [picked, setPicked] = useState<number | null>(null)
  const [device, setDevice] = useState<Device>('desktop')
  const [left, setLeft] = useState<ThemeSettings | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState<number | 'new' | null>(null)
  // Тема, которую админ рассматривает в окне предпросмотра. Гости её не видят, пока её не поставят и не сохранят.
  const [peek, setPeek] = useState<ThemeId | null>(null)
  const stage = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let off = false
    call<unknown>('/staff/theme')
      .then((data) => {
        if (off) return
        const knows = Boolean(data && typeof data === 'object' && ('toys' in data || 'background' in data))
        const now = knows ? toSettings(data) : { ...toSettings(data), ...(readExtra() ?? {}) }
        setExtraOff(!knows)
        setSaved(now)
        setDraft(now)
        const kept = readDraft()
        if (kept && !same(kept, now)) setLeft(kept)
      })
      .catch((err) => {
        if (off) return
        if (!(err instanceof ApiError && err.status === 404)) return setError(errorText(err, lang))
        const now = readDraft() ?? toSettings(null)
        setLocal(true)
        setSaved(now)
        setDraft(now)
      })
    return () => {
      off = true
    }
  }, [call, lang])

  const today = cafeToday()
  const now = useMemo(() => (draft ? resolveSeason(draft, today) : null), [draft, today])
  const plan = useMemo(() => (draft?.mode === 'auto' ? upcoming(draft, today).slice(0, 7) : []), [draft, today])
  const day = useMemo(() => {
    const format = new Intl.DateTimeFormat(lang === 'uz' ? 'uz' : 'ru', { day: 'numeric', month: 'short', timeZone: 'UTC' })
    return (iso: string) => format.format(new Date(`${iso}T00:00:00Z`))
  }, [lang])
  const span = (from: string, to: string) => (from === to ? day(from) : `${day(from)} – ${day(to)}`)

  const store = async (next: ThemeSettings) => {
    setSaving(true)
    try {
      let fresh = next
      let apart = extraOff
      const extra = { background: next.background, toys: next.toys }
      // Старый сервер: тему и даты хранит он, свой фон и игрушки — этот браузер.
      const putCore = async () => ({ ...toSettings(await call('/staff/theme', { method: 'PUT', body: core(next) })), ...extra })
      if (local) localStorage.setItem(DRAFT_KEY, JSON.stringify(body(next)))
      else {
        if (apart) fresh = await putCore()
        else {
          try {
            fresh = toSettings(await call('/staff/theme', { method: 'PUT', body: body(next) }))
          } catch (err) {
            // «property toys should not exist»: сервер ещё не знает новых полей.
            if (!(err instanceof ApiError && err.status === 400 && /background|toys/i.test(err.message))) throw err
            apart = true
            setExtraOff(true)
            fresh = await putCore()
          }
        }
        writeExtra(apart ? extra : null)
        localStorage.removeItem(DRAFT_KEY)
        setLeft(null)
      }
      setSaved(fresh)
      setDraft(fresh)
      say(local ? text.savedLocal : apart && (extra.background || extra.toys.length) ? text.savedApart : text.saved)
    } catch (err) {
      say(errorText(err, lang), true)
    } finally {
      setSaving(false)
    }
  }

  const edit = (patch: Partial<ThemeSettings>) => setDraft((d) => (d ? { ...d, ...patch } : d))
  const editToy = (index: number, patch: Partial<Toy>) => setDraft((d) => (d ? { ...d, toys: d.toys.map((toy, i) => (i === index ? { ...toy, ...patch } : toy)) } : d))
  const addToy = (kind: ToyKind) => {
    if (!draft || draft.toys.length >= MAX_TOYS) return
    const n = draft.toys.length
    // Новые игрушки встают справа, где нет заголовка, и не ложатся одна на другую.
    const toy: Toy = { kind, x: 66 + ((n * 9) % 30), y: TOYS[kind].motion === 'hang' ? 30 + ((n * 13) % 30) : 38 + ((n * 17) % 44), size: startSize(kind), color: null }
    edit({ toys: [...draft.toys, toy] })
    setPicked(n)
    stage.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }
  const dropToy = (index: number) => {
    if (!draft) return
    edit({ toys: draft.toys.filter((_, i) => i !== index) })
    setPicked(null)
  }
  const toy = draft && picked !== null ? draft.toys[picked] : undefined
  const own = draft?.mode !== 'off'
  const dirty = Boolean(draft && saved && !same(draft, saved))
  const peeking = peek && now && peek !== now.theme ? peek : null
  const shown = peeking ?? now?.theme ?? 'default'
  const view = (id: ThemeId) => {
    setPeek(id)
    stage.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }

  return (
    <Stack gap="4">
      <Await error={error} ready={Boolean(draft && now)} rows={3} height="120px">
        {draft && now && (
          <>
            {local && (
              <Card display="flex" gap="3" alignItems="center" flexWrap="wrap" bg="warm.50" borderWidth="1px" borderColor="warm.200">
                <Center boxSize="10" rounded="l2" bg="warm.100" color="warm.700" flex="none"><CloudOff size={20} /></Center>
                <Box flex="1" minW="220px">
                  <Text fontWeight="700">{text.localTitle}</Text>
                  <Text color="gray.700" textStyle="sm">{text.localHint}</Text>
                </Box>
              </Card>
            )}
            {!local && left && (
              <Card display="flex" gap="3" alignItems="center" flexWrap="wrap" bg="brand.50" borderWidth="1px" borderColor="brand.200">
                <Center boxSize="10" rounded="l2" bg="brand.100" color="brand.700" flex="none"><CloudUpload size={20} /></Center>
                <Box flex="1" minW="220px">
                  <Text fontWeight="700">{text.leftTitle}</Text>
                  <Text color="gray.700" textStyle="sm">{text.leftHint}</Text>
                </Box>
                <Button variant="ghost" colorPalette="gray" onClick={() => (localStorage.removeItem(DRAFT_KEY), setLeft(null))}>{text.drop}</Button>
                <Button loading={saving} onClick={() => store(left)}><CloudUpload /> {text.move}</Button>
              </Card>
            )}

            {!local && extraOff && own && (draft.background || draft.toys.length > 0) && (
              <Card display="flex" gap="3" alignItems="center" flexWrap="wrap" bg="warm.50" borderWidth="1px" borderColor="warm.200" data-apart>
                <Center boxSize="10" rounded="l2" bg="warm.100" color="warm.700" flex="none"><CloudOff size={20} /></Center>
                <Box flex="1" minW="220px">
                  <Text fontWeight="700">{text.apartTitle}</Text>
                  <Text color="gray.700" textStyle="sm">{text.apartHint}</Text>
                </Box>
              </Card>
            )}

            <Flex gap="3" wrap="wrap" align="center">
              <Seg label={text.mode} value={draft.mode} onChange={(mode) => edit({ mode, theme: mode === 'manual' ? (isTheme(draft.theme) ? draft.theme : now.theme) : draft.theme })} items={[{ value: 'auto', label: text.modes.auto, icon: CalendarDays }, { value: 'manual', label: text.modes.manual, icon: Sparkles }, { value: 'off', label: text.modes.off }]} />
              <Button ml="auto" loading={saving} disabled={!dirty} onClick={() => store(draft)} title={dirty ? text.unsaved : undefined}><Save /> {t.save}</Button>
            </Flex>
            <Text color="gray.700" mt="-2">{text.modeHints[draft.mode]}</Text>

            {/* Живое окно: первый экран сайта в теме. Нажатие на тему ниже показывает её здесь, не открывая сайт. */}
            <Box ref={stage} scrollMarginTop="24">
              <Card p="0" overflow="hidden" display="grid" gridTemplateColumns={{ base: '1fr', lg: 'minmax(0, 1.6fr) minmax(260px, 1fr)' }} data-theme-now={now.theme}>
                <Stage
                  theme={shown}
                  greeting={(peeking ? THEMES[peeking].greeting : now.greeting)?.[lang] ?? null}
                  effects={draft.effects}
                  background={own ? draft.background : null}
                  toys={own ? draft.toys : []}
                  picked={picked}
                  device={device}
                  onPick={setPicked}
                  onMove={(index, x, y) => editToy(index, { x, y })}
                />
                <Stack gap="2" p="5" justify="center">
                  <Text color="gray.600" textStyle="sm" fontWeight="600">{peeking ? text.peek : dirty ? text.afterSave : text.today}</Text>
                  <Heading size="xl" data-shown={shown}>{THEME_NAMES[shown][lang]}</Heading>
                  <Text color="gray.700">
                    {peeking ? text.kinds[THEMES[peeking].kind] : text.why[now.why]}
                    {draft.effects && THEMES[shown].effect ? ` · ${text.effects[THEMES[shown].effect]}` : ''}
                  </Text>
                  <Flex gap="2" wrap="wrap" mt="1">
                    {peeking && <Button onClick={() => (edit({ mode: 'manual', theme: peeking }), setPeek(null))}><Sparkles /> {text.apply}</Button>}
                    <Button asChild variant="surface" colorPalette="gray"><a href={`/${lang}?theme=${shown}`} target="_blank" rel="noreferrer"><Eye /> {text.look}</a></Button>
                    {peeking && <Button variant="ghost" colorPalette="gray" onClick={() => setPeek(null)}>{text.backToday}</Button>}
                  </Flex>
                  <Seg label={text.device} size="sm" value={device} onChange={setDevice} items={[{ value: 'desktop', label: text.devices.desktop }, { value: 'phone', label: text.devices.phone }]} />
                  <Text color="gray.600" textStyle="sm">{device === 'phone' ? text.phoneHint : text.stageHint}</Text>
                </Stack>
              </Card>
            </Box>

            {own && (
              <Grid templateColumns={{ base: '1fr', lg: 'minmax(0, 1.6fr) minmax(260px, 1fr)' }} gap="4" alignItems="start">
                {/* Игрушки: нажали — появилась в окне выше, дальше её двигают мышью или пальцем. */}
                <Card data-toys>
                  <Flex align="center" gap="3" mb="1" wrap="wrap">
                    <Heading size="md" flex="1" display="flex" alignItems="center" gap="2"><PartyPopper size={20} /> {text.toys}</Heading>
                    <Text color="gray.600" textStyle="sm">{draft.toys.length} / {MAX_TOYS}</Text>
                    {draft.toys.length > 0 && <Button size="sm" variant="ghost" colorPalette="red" onClick={() => (edit({ toys: [] }), setPicked(null))}><Trash2 /> {text.clearToys}</Button>}
                  </Flex>
                  <Text color="gray.600" textStyle="sm" mb="3">{text.toysHint}</Text>
                  <Grid templateColumns="repeat(auto-fill, minmax(92px, 1fr))" gap="2">
                    {TOY_KINDS.map((kind) => (
                      <Box
                        key={kind}
                        as="button"
                        data-add-toy={kind}
                        display="grid"
                        justifyItems="center"
                        gap="1"
                        p="2"
                        rounded="l2"
                        cursor="pointer"
                        bg="brand.800"
                        color="white"
                        transition="transform .2s, box-shadow .2s"
                        _hover={{ transform: 'translateY(-2px)', boxShadow: '0 10px 20px -12px rgba(6,48,61,.8)' }}
                        _disabled={{ opacity: 0.45, cursor: 'not-allowed', transform: 'none' }}
                        aria-disabled={draft.toys.length >= MAX_TOYS}
                        title={`${text.addToy}: ${text.toyNames[kind]}`}
                        onClick={() => addToy(kind)}
                      >
                        <Center h="46px">
                          <svg viewBox={`0 0 ${TOYS[kind].box[0]} ${TOYS[kind].box[1]}`} height="44" style={{ overflow: 'visible' }} aria-hidden="true">{TOYS[kind].draw(TOYS[kind].color)}</svg>
                        </Center>
                        <Text textStyle="xs" fontWeight="600" lineHeight="1.2">{text.toyNames[kind]}</Text>
                      </Box>
                    ))}
                  </Grid>

                  {draft.toys.length > 0 && (
                    <Flex gap="1.5" wrap="wrap" mt="4" role="listbox" aria-label={text.placed}>
                      {draft.toys.map((placed, i) => (
                        <Button key={i} size="xs" role="option" aria-selected={picked === i} variant={picked === i ? 'solid' : 'surface'} colorPalette={picked === i ? 'brand' : 'gray'} onClick={() => setPicked(picked === i ? null : i)}>
                          {i + 1}. {text.toyNames[placed.kind]}
                        </Button>
                      ))}
                    </Flex>
                  )}

                  {toy && picked !== null ? (
                    <Stack gap="3" mt="4" p="4" rounded="l3" bg="gray.50" data-toy-edit={toy.kind} className="stage-in">
                      <Flex align="center" gap="3">
                        <Text fontWeight="700" flex="1">{picked + 1}. {text.toyNames[toy.kind]}</Text>
                        <Button size="sm" variant="surface" colorPalette="red" onClick={() => dropToy(picked)}><Trash2 /> {t.remove}</Button>
                      </Flex>
                      <Labeled label={`${text.toySize}: ${toy.size}`}>
                        <input type="range" className="range" aria-label={text.toySize} min={TOY_SIZE.min} max={TOY_SIZE.max} step={2} value={toy.size} onChange={(e) => editToy(picked, { size: Number(e.target.value) })} />
                      </Labeled>
                      <Labeled label={text.toyColor}>
                        <Flex gap="2" wrap="wrap" align="center">
                          <Swatch label={text.toyOwnColor} color={TOYS[toy.kind].color} active={!toy.color} onClick={() => editToy(picked, { color: null })}><Undo2 size={14} /></Swatch>
                          {TOY_COLORS.map((color) => (
                            <Swatch key={color} label={color} color={color} active={toy.color === color} onClick={() => editToy(picked, { color })} />
                          ))}
                          <ColorInput label={text.anyColor} value={toy.color ?? TOYS[toy.kind].color} onChange={(color) => editToy(picked, { color })} />
                        </Flex>
                      </Labeled>
                    </Stack>
                  ) : (
                    draft.toys.length > 0 && <HStack mt="4" color="gray.600" textStyle="sm"><Hand size={16} /> <Text>{text.pickToy}</Text></HStack>
                  )}
                </Card>

                <Stack gap="4">
                  <Card data-backdrop>
                    <Heading size="md" mb="1" display="flex" alignItems="center" gap="2"><PaintBucket size={20} /> {text.backdrop}</Heading>
                    <Text color="gray.600" textStyle="sm" mb="3">{text.backdropHint}</Text>
                    <Flex gap="2" wrap="wrap">
                      <Box as="button" aria-pressed={!draft.background} title={text.themeColors} onClick={() => edit({ background: null })} h="44px" px="3" rounded="l2" cursor="pointer" fontWeight="600" textStyle="sm" color="white" borderWidth="2px" borderColor={draft.background ? 'transparent' : 'brand.600'} boxShadow={draft.background ? '0 0 0 1px rgba(6,48,61,.12)' : '0 0 0 2px var(--chakra-colors-brand-200)'} style={{ background: paint(shown) }}>
                        {text.themeColors}
                      </Box>
                      {BACKDROPS.map(([from, to]) => {
                        const on = draft.background?.from === from && draft.background?.to === to
                        return <Box key={from} as="button" data-backdrop-preset={from} aria-pressed={on} aria-label={from === DEFAULT_BACKDROP.from ? text.defaultColor : `${text.backdrop}: ${from}`} title={from === DEFAULT_BACKDROP.from ? text.defaultColor : undefined} onClick={() => edit({ background: { from, to } })} boxSize="44px" rounded="l2" cursor="pointer" borderWidth="2px" borderColor={on ? 'brand.600' : 'transparent'} boxShadow={on ? '0 0 0 2px var(--chakra-colors-brand-200)' : '0 0 0 1px rgba(6,48,61,.12)'} transition="transform .2s" _hover={{ transform: 'translateY(-2px)' }} style={{ background: paintOwn({ from, to }) }} />
                      })}
                    </Flex>
                    <Flex gap="4" wrap="wrap" mt="3" align="center">
                      <HStack gap="2"><ColorInput label={text.colorTop} value={draft.background?.from ?? THEMES[shown].swatch[1]} onChange={(from) => edit({ background: { from, to: draft.background?.to ?? THEMES[shown].swatch[2] } })} /><Text textStyle="sm" fontWeight="600">{text.colorTop}</Text></HStack>
                      <HStack gap="2"><ColorInput label={text.colorBottom} value={draft.background?.to ?? THEMES[shown].swatch[2]} onChange={(to) => edit({ background: { from: draft.background?.from ?? THEMES[shown].swatch[1], to } })} /><Text textStyle="sm" fontWeight="600">{text.colorBottom}</Text></HStack>
                    </Flex>
                    {draft.background && backdropColors(draft.background).changed && <Text color="warm.800" textStyle="sm" mt="2" data-darkened>{text.darkened}</Text>}
                  </Card>
                  <Card>
                    <Toggle checked={draft.effects} onChange={(effects) => edit({ effects })}>{text.fx}</Toggle>
                    <Text color="gray.600" textStyle="sm" mt="1">{text.fxHint}</Text>
                  </Card>
                </Stack>
              </Grid>
            )}

            {draft.mode === 'manual' && (
              <Card>
                <Heading size="md" mb="3">{text.greeting}</Heading>
                <Grid templateColumns={{ base: '1fr', md: '1fr 1fr' }} gap="3">
                  <Labeled label="Русский"><Input size="lg" maxLength={80} value={draft.greeting_ru ?? ''} placeholder={THEMES[now.theme].greeting?.ru ?? text.noGreeting} onChange={(e) => edit({ greeting_ru: e.target.value })} /></Labeled>
                  <Labeled label="O‘zbekcha"><Input size="lg" maxLength={80} value={draft.greeting_uz ?? ''} placeholder={THEMES[now.theme].greeting?.uz ?? text.noGreeting} onChange={(e) => edit({ greeting_uz: e.target.value })} /></Labeled>
                </Grid>
                <Text color="gray.600" textStyle="sm" mt="2">{text.greetingHint}</Text>
              </Card>
            )}

            <Card>
              <Heading size="md" mb="1">{text.themes}</Heading>
              <Text color="gray.600" textStyle="sm" mb="3">{draft.mode === 'manual' ? text.pickHint : text.galleryHint}</Text>
              <Grid templateColumns="repeat(auto-fill, minmax(168px, 1fr))" gap="3" role={draft.mode === 'manual' ? 'radiogroup' : undefined}>
                {THEME_LIST.map((id) => {
                  const spec = THEMES[id]
                  const chosen = draft.mode === 'manual' && draft.theme === id
                  const fixed = spec.span ? span(`2001-${String(spec.span[0][0]).padStart(2, '0')}-${String(spec.span[0][1]).padStart(2, '0')}`, `2001-${String(spec.span[1][0]).padStart(2, '0')}-${String(spec.span[1][1]).padStart(2, '0')}`) : null
                  return (
                    <Box key={id} position="relative" rounded="l3" overflow="hidden" borderWidth="2px" borderColor={chosen ? 'brand.600' : shown === id ? 'brand.300' : 'transparent'} boxShadow={chosen ? '0 0 0 2px var(--chakra-colors-brand-200)' : '0 0 0 1px rgba(6,48,61,.12)'} transition="box-shadow .2s, transform .2s" _hover={{ transform: 'translateY(-2px)' }}>
                      <Box
                        as="button"
                        display="block"
                        w="100%"
                        textAlign="left"
                        cursor="pointer"
                        data-card={id}
                        role={draft.mode === 'manual' ? 'radio' : undefined}
                        aria-checked={draft.mode === 'manual' ? chosen : undefined}
                        aria-label={THEME_NAMES[id][lang]}
                        onClick={() => (view(id), draft.mode === 'manual' && edit({ theme: id }))}
                      >
                        <Box h="74px" style={{ background: paint(id) }} />
                        <Box p="3" bg="white" minH="64px">
                          <Text fontWeight="700" lineHeight="1.25" overflowWrap="break-word" wordBreak="normal">{THEME_NAMES[id][lang]}</Text>
                          <Text color="gray.600" textStyle="xs">{id === now.theme && <Text as="span" color="green.700" fontWeight="700">● {text.nowBadge} · </Text>}{spec.kind === 'holiday' ? (fixed ?? text.ownDates) : text.kinds[spec.kind]}</Text>
                        </Box>
                      </Box>
                      {chosen && <Center position="absolute" top="2" left="2" boxSize="7" rounded="full" bg="white" color="brand.700"><Check size={16} /></Center>}
                      <IconButton asChild aria-label={`${text.look}: ${THEME_NAMES[id][lang]}`} title={text.look} size="sm" variant="solid" colorPalette="gray" bg="whiteAlpha.900" color="gray.800" _hover={{ bg: 'white' }} rounded="full" position="absolute" right="2" top="2">
                        <a href={`/${lang}?theme=${id}`} target="_blank" rel="noreferrer"><Eye /></a>
                      </IconButton>
                    </Box>
                  )
                })}
              </Grid>
            </Card>

            {draft.mode === 'auto' && (
              <Grid templateColumns={{ base: '1fr', lg: '1fr 1fr' }} gap="4" alignItems="start">
                <Card>
                  <Flex align="center" gap="3" mb="1">
                    <Heading size="md" flex="1">{text.events}</Heading>
                    <Button size="sm" variant="surface" disabled={draft.events.length >= MAX_EVENTS} onClick={() => setEditing('new')}><Plus /> {text.addEvent}</Button>
                  </Flex>
                  <Text color="gray.600" textStyle="sm" mb="3">{text.eventsHint}</Text>
                  <Stack gap="2">
                    {draft.events.length === 0 && <Text color="gray.600">{text.noEvents}</Text>}
                    {draft.events.map((e, i) => (
                      <Flex key={i} align="center" gap="3" p="2" rounded="l2" bg="gray.50" data-event={e.theme}>
                        <Box boxSize="10" rounded="l2" flex="none" style={{ background: isTheme(e.theme) ? paint(e.theme) : '#ccd' }} />
                        <Box as="button" flex="1" minW="0" textAlign="left" cursor="pointer" onClick={() => setEditing(i)}>
                          <Text fontWeight="700">{isTheme(e.theme) ? THEME_NAMES[e.theme][lang] : e.theme}</Text>
                          <Text color="gray.700" textStyle="sm">{span(e.date_from, e.date_to)}{e.date_to < today ? ` · ${text.past}` : ''}{(lang === 'uz' ? e.greeting_uz || e.greeting_ru : e.greeting_ru || e.greeting_uz) ? ` · «${lang === 'uz' ? e.greeting_uz || e.greeting_ru : e.greeting_ru || e.greeting_uz}»` : ''}</Text>
                        </Box>
                        <IconButton aria-label={text.removeEvent} title={text.removeEvent} size="sm" variant="ghost" colorPalette="red" onClick={() => edit({ events: draft.events.filter((_, n) => n !== i) })}><Trash2 /></IconButton>
                      </Flex>
                    ))}
                  </Stack>
                </Card>
                <Card>
                  <Heading size="md" mb="1">{text.plan}</Heading>
                  <Text color="gray.600" textStyle="sm" mb="3">{text.planHint}</Text>
                  <Stack gap="2">
                    {plan.map((p, i) => (
                      <Flex key={p.from} as="button" align="center" gap="3" textAlign="left" cursor="pointer" rounded="l2" p="1" m="-1" _hover={{ bg: 'gray.50' }} title={text.peek} onClick={() => view(p.theme)}>
                        <Box boxSize="8" rounded="full" flex="none" style={{ background: paint(p.theme) }} />
                        <Box flex="1" minW="0">
                          <Text fontWeight="600">{THEME_NAMES[p.theme][lang]}</Text>
                          <Text color="gray.700" textStyle="sm">{i === 0 ? `${text.till} ${day(p.to)}` : span(p.from, p.to)}</Text>
                        </Box>
                        <Mark tone={p.why === 'event' ? 'purple' : p.why === 'holiday' ? 'warm' : 'gray'}>{text.whyShort[p.why]}</Mark>
                      </Flex>
                    ))}
                  </Stack>
                </Card>
              </Grid>
            )}
          </>
        )}
      </Await>

      {/* Несохранённые правки видны всегда, даже если кнопка «Сохранить» уехала вверх. */}
      {dirty && draft && saved && (
        <Flex className="savebar" data-savebar position="sticky" bottom={{ base: '20', md: '4' }} zIndex="5" alignSelf="center" align="center" justify="center" gap="2" wrap="wrap" maxW="100%" pl="5" pr="2" py="2" rounded="3xl" bg="gray.900" color="white" boxShadow="0 18px 40px -18px rgba(6,48,61,.7)">
          <Text fontWeight="600" mr="1">{text.unsaved}</Text>
          <Button size="sm" variant="ghost" color="white" _hover={{ bg: 'whiteAlpha.300' }} onClick={() => (setDraft(saved), setPeek(null), setPicked(null))}>{text.reset}</Button>
          <Button size="sm" loading={saving} onClick={() => store(draft)}><Save /> {t.save}</Button>
        </Flex>
      )}

      {editing !== null && draft && (
        <EventDialog
          event={editing === 'new' ? null : draft.events[editing]}
          onClose={() => setEditing(null)}
          onSave={(event) => edit({ events: (editing === 'new' ? [...draft.events, event] : draft.events.map((e, n) => (n === editing ? event : e))).sort((a, b) => a.date_from.localeCompare(b.date_from)) })}
        />
      )}
    </Stack>
  )
}

/**
 * Окно предпросмотра — копия первого экрана сайта, а не макет «по мотивам»: размеры и места заголовка, кнопок и чашки
 * сняты с настоящей страницы. Поэтому игрушка в окне стоит там же, где её увидит гость.
 * Компьютер — экран 1440×810, телефон — 390×844. Числа: [слева, сверху, ширина, высота].
 */
type Device = 'desktop' | 'phone'
const FRAMES = {
  desktop: { w: 1440, h: 810, pill: [96, 14, 1248, 64], greet: [96, 141, 41, 17.3], eyebrow: [96, 196, 18.7], line: [96, 231, 129.6, 132], lead: [96, 525, 500, 18, 1.55], btns: [[96, 637, 199, 60], [307, 637, 235, 60]], status: [96, 727], cup: [742, 37, 677], dock: 0, lift: 27, glow: '864px 864px at 74% 44%', tilt: 160 },
  phone: { w: 390, h: 844, pill: [12, 10, 366, 56], greet: [18, 314, 38, 15.2], eyebrow: [18, 326, 16], line: [18, 356, 60.5, 61], lead: [18, 493, 354, 15.7, 1.45], btns: [[18, 602, 354, 54], [18, 666, 354, 54]], status: [18, 740], cup: [43, 42, 304], dock: 66, lift: 0, glow: '760px 506px at 50% 28%', tilt: 170 },
} as const
const STAGE_RATIO = 16 / 9
/** Рамка выбранной игрушки, в пикселях сцены. Висящая игрушка стоит нижним краем в своей точке, остальные — центром. */
function toyBox(toy: Toy, x: number, y: number, w: number, h: number) {
  const spec = TOYS[toy.kind]
  const width = Math.max(toy.size, toy.size * 0.6)
  const height = (width * spec.box[1]) / spec.box[0]
  const left = (x / 100) * w - width / 2
  return spec.motion === 'hang' ? { left, top: Math.max((y / 100) * h, height) - height, width, height } : { left, top: (y / 100) * h - height / 2, width, height }
}

function Stage({ theme, greeting, effects, background, toys, picked, device, onPick, onMove }: {
  theme: ThemeId
  greeting: string | null
  effects: boolean
  background: Backdrop | null
  toys: Toy[]
  picked: number | null
  device: Device
  onPick: (index: number | null) => void
  onMove: (index: number, x: number, y: number) => void
}) {
  const { lang } = usePanel()
  const hero = getDict(lang).hero
  const f = FRAMES[device]
  const phone = device === 'phone'
  const wrap = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const mark = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [boxW, setBoxW] = useState(560)
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const fit = () => setBoxW(el.clientWidth)
    fit()
    const watch = new ResizeObserver(fit)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  // Компьютер занимает всё окно, телефон вписан по высоте и стоит по центру.
  const scale = phone ? boxW / STAGE_RATIO / f.h : boxW / f.w

  // Игрушку ведут за ту точку, за которую взяли. Пока её ведут, место меняется прямо на экране, без перерисовки
  // всего раздела — так она идёт за пальцем без рывков. В настройки место записывается, когда её отпустили.
  const drag = useRef<{ index: number; dx: number; dy: number; el: HTMLElement; x: number; y: number; moved: boolean } | null>(null)
  const point = (e: ReactPointerEvent) => {
    const box = frame.current!.getBoundingClientRect()
    return { x: ((e.clientX - box.left) / box.width) * 100, y: ((e.clientY - box.top) / box.height) * 100 }
  }
  const down = (index: number, e: ReactPointerEvent<HTMLElement>) => {
    e.preventDefault()
    e.stopPropagation()
    const el = e.currentTarget.closest<HTMLElement>('.toy')
    if (!el) return
    onPick(index)
    const at = point(e)
    drag.current = { index, dx: toys[index].x - at.x, dy: toys[index].y - at.y, el, x: toys[index].x, y: toys[index].y, moved: false }
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Касание уже отпущено — игрушка просто останется выбранной.
    }
  }
  const move = (e: ReactPointerEvent) => {
    const d = drag.current
    if (!d) return
    const at = point(e)
    d.x = clampPct(at.x + d.dx)
    d.y = clampPct(at.y + d.dy)
    d.moved = true
    d.el.classList.add('is-drag')
    d.el.style.setProperty('--x', `${d.x}%`)
    d.el.style.setProperty('--y', `${d.y}%`)
    const box = toyBox(toys[d.index], d.x, d.y, f.w, f.h)
    if (mark.current) Object.assign(mark.current.style, { left: `${box.left}px`, top: `${box.top}px` })
  }
  const up = () => {
    const d = drag.current
    drag.current = null
    if (!d) return
    d.el.classList.remove('is-drag')
    if (d.moved) onMove(d.index, d.x, d.y)
  }

  const effect = effects ? THEMES[theme].effect : null
  useEffect(() => {
    if (!effect || !canvas.current || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let stop = () => {}
    let off = false
    void import('../seasonFx').then(({ runFx }) => {
      if (!off && canvas.current) stop = runFx(canvas.current, effect, { zoom: 0.5 })
    })
    return () => {
      off = true
      stop()
    }
  }, [effect, device])

  const accent = THEMES[theme].bar
  const [glow, top, end] = THEMES[theme].swatch
  const c = background ? backdropColors(background) : { top, glow, mid: mix(top, end, 0.6), end }
  const sky = `radial-gradient(${f.glow}, ${c.glow} 0%, transparent 70%), linear-gradient(${f.tilt}deg, ${c.top} 0%, ${c.mid} 55%, ${c.end} 100%)`
  const at = (x: number, y: number) => ({ position: 'absolute', left: `${x}px`, top: `${y}px` }) as const
  const chosen = !phone && picked !== null && toys[picked] ? toyBox(toys[picked], toys[picked].x, toys[picked].y, f.w, f.h) : null
  const lineBox = f.line[2] * 1.18
  return (
    <Box ref={wrap} position="relative" overflow="hidden" minH="160px" bg={phone ? 'gray.800' : undefined} style={{ aspectRatio: `${STAGE_RATIO}` }} data-stage={theme} data-device={device} data-own-bg={background ? '' : undefined}>
      <div
        ref={frame}
        data-frame
        style={{ position: 'absolute', top: 0, left: (boxW - f.w * scale) / 2, width: f.w * scale, height: f.h * scale, overflow: 'hidden', borderRadius: phone ? 14 : 0 }}
        onPointerDown={() => onPick(null)}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <div key={`${theme}${device}`} className="stage-in" style={{ position: 'absolute', left: 0, top: 0, width: f.w, height: f.h, transform: `scale(${scale})`, transformOrigin: '0 0', background: sky, color: '#fff' }}>
          <HeroDecor theme={theme} />
          <img src="/cup/l/0.webp" alt="" draggable={false} style={{ ...at(f.cup[0], f.cup[1]), width: f.cup[2], height: f.cup[2], pointerEvents: 'none' }} />
          {/* Как на сайте: игрушки поверх чашки и под текстом. Макет текста нажатий не ловит, поэтому игрушку под заголовком тоже можно взять. */}
          <HeroToys toys={toys} edit={phone ? undefined : { picked, onDown: down }} />
          <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', transform: greeting ? undefined : `translateY(${-f.lift}px)` }}>
            {greeting && (
              <div style={{ ...at(f.greet[0], f.greet[1]), height: f.greet[2], display: 'flex', alignItems: 'center', gap: 8, padding: '0 16px 0 12px', borderRadius: 999, background: 'rgba(0, 40, 52, 0.55)', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.3)', fontSize: f.greet[3], fontWeight: 600, whiteSpace: 'nowrap' }}>
                <span style={{ color: '#ffb672' }}>✦</span> {greeting}
              </div>
            )}
            {(!phone || !greeting) && <div style={{ ...at(f.eyebrow[0], f.eyebrow[1]), fontSize: f.eyebrow[2], fontWeight: 500, whiteSpace: 'nowrap' }}>{hero.eyebrow}</div>}
            {hero.title.map((line, i) => (
              <div key={line} style={{ ...at(f.line[0], f.line[1] + i * f.line[3]), fontFamily: 'var(--font-display), Georgia, serif', fontSize: f.line[2], lineHeight: `${lineBox}px`, letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>{line}</div>
            ))}
            <div style={{ ...at(f.lead[0], f.lead[1]), width: f.lead[2], fontSize: f.lead[3], lineHeight: f.lead[4], textWrap: 'pretty' }}>{hero.lead}</div>
            {f.btns.map(([x, y, w, h], i) => (
              <div key={x + y} style={{ ...at(x, y), width: w, height: h, display: 'grid', placeItems: 'center', borderRadius: 999, fontWeight: 600, fontSize: 17, whiteSpace: 'nowrap', ...(i ? { boxShadow: 'inset 0 0 0 1.5px rgba(255,255,255,.75)' } : { background: '#fff', color: '#06303d' }) }}>
                {i ? hero.book : hero.order}
              </div>
            ))}
            <div style={{ ...at(f.status[0], f.status[1]), display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ width: 9, height: 9, borderRadius: 9, background: '#b6f0a8' }} />
              <span style={{ width: 170, height: 9, borderRadius: 9, background: 'rgba(255,255,255,.55)' }} />
            </div>
          </div>
          {/* Шапка сайта лежит поверх всего: игрушка под ней спрячется и у гостя. */}
          <div aria-hidden="true" style={{ ...at(f.pill[0], f.pill[1]), width: f.pill[2], height: f.pill[3], display: 'flex', alignItems: 'center', gap: 26, padding: phone ? '0 12px 0 18px' : '0 12px 0 28px', borderRadius: 999, background: '#fff', boxShadow: '0 10px 34px -16px rgba(6,48,61,.4)', pointerEvents: 'none' }}>
            <HeaderTrim theme={theme} />
            <span style={{ fontFamily: 'var(--font-display), Georgia, serif', fontSize: phone ? 27 : 31, lineHeight: 1, color: accent }}>Mondi</span>
            {!phone && [64, 58, 84].map((w) => <span key={w} style={{ width: w, height: 9, borderRadius: 9, background: '#d9e3e6' }} />)}
            <span style={{ marginLeft: 'auto', width: phone ? 40 : 150, height: phone ? 40 : 44, borderRadius: 999, background: phone ? '#dff0f4' : accent }} />
            <span style={{ width: phone ? 40 : 46, height: phone ? 40 : 46, borderRadius: 999, background: '#dff0f4', boxShadow: `inset 0 0 0 2px ${accent}`, marginLeft: -14 }} />
          </div>
          {f.dock > 0 && (
            <div aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: f.dock, display: 'flex', alignItems: 'center', justifyContent: 'space-around', background: '#fff', pointerEvents: 'none' }}>
              {[0, 1, 2, 3, 4].map((i) => <span key={i} style={{ width: 26, height: 26, borderRadius: 8, background: i ? '#d9e3e6' : accent }} />)}
            </div>
          )}
          {chosen && <div ref={mark} data-mark style={{ position: 'absolute', left: chosen.left, top: chosen.top, width: chosen.width, height: chosen.height, outline: '3px dashed #fff', outlineOffset: 8, borderRadius: 12, boxShadow: '0 0 0 12px rgba(0, 0, 0, 0.12)', pointerEvents: 'none' }} />}
        </div>
        <canvas ref={canvas} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />
      </div>
    </Box>
  )
}

/** Кружок цвета. */
function Swatch({ color, active, label, onClick, children }: { color: string; active: boolean; label: string; onClick: () => void; children?: React.ReactNode }) {
  return (
    <Center as="button" aria-label={label} aria-pressed={active} title={label} onClick={onClick} boxSize="32px" rounded="full" cursor="pointer" color="blackAlpha.700" borderWidth="2px" borderColor="white" boxShadow={active ? '0 0 0 2.5px var(--chakra-colors-brand-600)' : '0 0 0 1px rgba(6,48,61,.25)'} transition="transform .15s" _hover={{ transform: 'scale(1.12)' }} style={{ background: color }}>
      {children}
    </Center>
  )
}

/** Любой цвет: системная палитра браузера. */
function ColorInput({ value, onChange, label }: { value: string; onChange: (color: string) => void; label: string }) {
  return <input type="color" className="color-input" aria-label={label} title={label} value={isHex(value) ? value : '#0093b5'} onChange={(e) => isHex(e.target.value) && onChange(e.target.value.toLowerCase())} />
}

function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <Switch.Root checked={checked} onCheckedChange={(e) => onChange(e.checked)} colorPalette="green" w="100%" justifyContent="space-between">
      <Switch.HiddenInput />
      <Switch.Label fontWeight="600">{children}</Switch.Label>
      <Switch.Control><Switch.Thumb /></Switch.Control>
    </Switch.Root>
  )
}

/** Своя дата: праздник, который каждый год в другие дни (Рамазан, Хайит), или событие кафе. */
function EventDialog({ event, onSave, onClose }: { event: ThemeEvent | null; onSave: (event: ThemeEvent) => void; onClose: () => void }) {
  const { t, lang } = usePanel()
  const text = t.decor
  const [theme, setTheme] = useState<ThemeId>(event && isTheme(event.theme) ? event.theme : 'ramadan')
  const [from, setFrom] = useState(event?.date_from ?? cafeToday())
  const [to, setTo] = useState(event?.date_to ?? addDays(cafeToday(), 2))
  const [ru, setRu] = useState(event?.greeting_ru ?? '')
  const [uz, setUz] = useState(event?.greeting_uz ?? '')
  const wrong = !from || !to || from > to
  return (
    <Modal
      icon={CalendarPlus}
      title={event ? text.editEvent : text.addEvent}
      size="sm"
      onClose={onClose}
      onSubmit={(close) => {
        if (wrong) return
        onSave({ theme, date_from: from, date_to: to, greeting_ru: ru.trim() || null, greeting_uz: uz.trim() || null })
        close()
      }}
      footer={(close) => (
        <>
          <Button type="button" variant="ghost" colorPalette="gray" mr="auto" onClick={close}>{t.cancel}</Button>
          <Button type="submit" size="lg" disabled={wrong}>{event ? text.done : text.addEvent}</Button>
        </>
      )}
    >
      <Stack gap="4">
        <Labeled label={text.theme}>
          <Pick label={text.theme} value={theme} onChange={setTheme} options={THEME_LIST.filter((id) => id !== 'default').map((id) => [id, THEME_NAMES[id][lang]])} />
        </Labeled>
        <Box h="56px" rounded="l2" style={{ background: paint(theme) }} />
        <Grid templateColumns="1fr 1fr" gap="3">
          <Labeled label={text.from}><Input size="lg" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></Labeled>
          <Labeled label={text.to} error={Boolean(from && to && from > to) && text.wrongDates}><Input size="lg" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></Labeled>
        </Grid>
        <Labeled label={`${text.greeting} · Русский`}><Input size="lg" maxLength={80} value={ru} placeholder={THEMES[theme].greeting?.ru ?? text.noGreeting} onChange={(e) => setRu(e.target.value)} /></Labeled>
        <Labeled label={`${text.greeting} · O‘zbekcha`}><Input size="lg" maxLength={80} value={uz} placeholder={THEMES[theme].greeting?.uz ?? text.noGreeting} onChange={(e) => setUz(e.target.value)} /></Labeled>
      </Stack>
    </Modal>
  )
}
