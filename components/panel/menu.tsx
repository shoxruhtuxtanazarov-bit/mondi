'use client'

import { useMemo, useRef, useState } from 'react'
import { AspectRatio, Box, Button, Center, chakra, Flex, Grid, HStack, IconButton, Image, Input, Spinner, Stack, Switch, Text, Textarea } from '@chakra-ui/react'
import { Archive as ArchiveIcon, CircleCheckBig, CircleOff, FolderPlus, ImagePlus, Info, Layers, LayoutGrid, Pencil, Plus, SearchX, Sparkles, Trash2, Undo2, Utensils, UtensilsCrossed } from 'lucide-react'
import { ApiError, errorText, rows } from '@/lib/api'
import { formatPrice, normalize } from '@/lib/format'
import { bySort, photoUrl, useLoad, useOrderFromUrl, usePanel } from './core'
import { Await, Card, Confirm, Empty, Failure, Labeled, Modal, MoneyField, Pick, SearchField, Seg } from './ui'

type Category = { id: number; name: string; image?: string | null; sort?: number | null; is_archived?: boolean | null }
type Dish = { id: number; name: string; price: string | number; discount?: string | number | null; final_price?: number | null; description?: string | null; image?: string | null; sort?: number | null; type?: boolean | null; new?: boolean | null; is_available?: boolean; is_archived?: boolean | null; category_id?: number | null; category?: Category | null }
type Editing = { kind: 'dish'; item: Dish | null } | { kind: 'category'; item: Category | null } | null
type Removing = { kind: 'dish'; item: Dish } | { kind: 'category'; item: Category } | null
type Archive = { categories: Category[]; menu: Dish[] }

const isOn = (d: Dish) => d.is_available !== false
const catOf = (d: Dish) => d.category_id ?? d.category?.id ?? 0

export function Menu() {
  const { t, lang, call, say } = usePanel()
  const menu = useLoad(async () => rows<Dish>(await call('/menu')), 'menu')
  const cats = useLoad(async () => rows<Category>(await call('/category')).sort(bySort), 'category')
  // Архив: блюда и категории, убранные с сайта без удаления. Не загрузился — мешает только своей вкладке.
  const archive = useLoad(async (): Promise<Archive> => {
    const a = await call<{ categories?: unknown; menu?: unknown } | null>('/menu/archive')
    return { categories: rows<Category>(a?.categories).sort(bySort), menu: rows<Dish>(a?.menu).sort(bySort) }
  }, 'menu-archive')
  const [tab, setTab] = useState<'dishes' | 'categories' | 'archive'>('dishes')
  const [archiving, setArchiving] = useState<Removing>(null)
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('')
  const [state, setState] = useState<'all' | 'on' | 'off'>('all')
  const [busy, setBusy] = useState<number | null>(null)
  const [editing, setEditing] = useState<Editing>(null)
  const [removing, setRemoving] = useState<Removing>(null)
  const [wanted, setWanted] = useState<number | null>(null)
  useOrderFromUrl('new', (what) => setEditing({ kind: what === 'category' ? 'category' : 'dish', item: null }))
  useOrderFromUrl('dish', (id) => setWanted(Number(id)))
  const asked = wanted !== null ? menu.data?.find((d) => d.id === wanted) : undefined

  const dishes = useMemo(() => menu.data ?? [], [menu.data])
  const found = useMemo(() => {
    const words = normalize(q).split(/\s+/)
    return dishes.filter((d) => (!category || catOf(d) === Number(category)) && words.every((w) => normalize(`${d.name} ${d.description ?? ''}`).includes(w)))
  }, [dishes, q, category])
  const off = found.filter((d) => !isOn(d)).length
  const shown = state === 'all' ? found : found.filter((d) => isOn(d) === (state === 'on'))
  const groups = (cats.data ?? []).map((c) => ({ ...c, dishes: shown.filter((d) => catOf(d) === c.id).sort(bySort) })).filter((c) => c.dishes.length)

  const toggle = async (dish: Dish, is_available = !isOn(dish)) => {
    setBusy(dish.id)
    try {
      await call(`/menu/${dish.id}`, { method: 'PUT', body: { is_available } })
      menu.setData((list) => list && list.map((d) => (d.id === dish.id ? { ...d, is_available } : d)))
      say(`${dish.name}: ${is_available ? t.available : t.soldOut}`)
      return true
    } catch (err) {
      say(errorText(err, lang), true)
      return false
    } finally {
      setBusy(null)
    }
  }
  const reload = () => {
    void menu.reload()
    void cats.reload()
    void archive.reload()
  }
  const setArchived = async ({ kind, item }: NonNullable<Removing>, is_archived: boolean) => {
    setBusy(item.id)
    try {
      await call(`/${kind === 'dish' ? 'menu' : 'category'}/${item.id}`, { method: 'PUT', body: { is_archived } })
      say(is_archived ? t.arch.done(item.name) : t.arch.restored(item.name))
      return true
    } catch (err) {
      say(errorText(err, lang), true)
      return false
    } finally {
      setBusy(null)
      reload()
    }
  }
  const remove = async ({ kind, item }: NonNullable<Removing>) => {
    try {
      await call(`/${kind === 'dish' ? 'menu' : 'category'}/${item.id}`, { method: 'DELETE' })
      say(t.saved)
      return true
    } catch (err) {
      say(errorText(err, lang), true)
      return false
    } finally {
      reload()
    }
  }
  const dialog = editing ?? (asked ? ({ kind: 'dish', item: asked } as const) : null)
  const closeDialog = () => (setEditing(null), setWanted(null))

  return (
    <Stack gap="4">
      <Flex gap="3" wrap="wrap" align="center">
        <Seg label={t.sections.menu} value={tab} onChange={setTab} items={[{ value: 'dishes', label: t.menuTabs.dishes, icon: Utensils, count: menu.data?.length }, { value: 'categories', label: t.menuTabs.categories, icon: LayoutGrid, count: cats.data?.length }, { value: 'archive', label: t.menuTabs.archive, icon: ArchiveIcon, count: archive.data ? archive.data.categories.length + archive.data.menu.length : undefined }]} />
        <HStack ml={{ md: 'auto' }}>
          {tab === 'dishes' ? (
            <Button size="lg" onClick={() => setEditing({ kind: 'dish', item: null })}><Plus /> {t.addDish}</Button>
          ) : tab === 'categories' ? (
            <Button size="lg" onClick={() => setEditing({ kind: 'category', item: null })}><FolderPlus /> {t.addCategory}</Button>
          ) : null}
        </HStack>
      </Flex>
      {tab === 'dishes' && (
        <Flex gap="3" wrap="wrap" align="center">
          <SearchField value={q} onChange={setQ} placeholder={t.searchDish} />
          <Pick w={{ base: '100%', md: '230px' }} label={t.category} value={category} onChange={setCategory} options={[['', t.allCategories], ...(cats.data ?? []).map((c): [string, string] => [String(c.id), c.name])]} />
          <Seg label={t.status} value={state} onChange={setState} items={[{ value: 'all', label: t.availability.all, icon: Layers, count: found.length }, { value: 'on', label: t.availability.on, icon: CircleCheckBig, count: found.length - off }, { value: 'off', label: t.availability.off, icon: CircleOff, count: off, tone: 'warm' }]} />
        </Flex>
      )}
      <HStack color="gray.600" gap="2" align="start" fontSize="sm"><Box mt="0.5" flex="none"><Info size={16} /></Box> {tab === 'dishes' ? `${t.menuHint} ${t.siteDelay}` : tab === 'categories' ? `${t.newCategoryHint} ${t.siteDelay}` : t.arch.hint}</HStack>

      {tab === 'archive' ? (
        <Await error={archive.error} ready={Boolean(archive.data)} rows={3} height="96px" empty={archive.data && !archive.data.categories.length && !archive.data.menu.length && <Empty icon={ArchiveIcon} title={t.arch.empty} />}>
          {archive.data && <ArchiveList data={archive.data} busy={busy} onRestore={(what) => void setArchived(what, false)} />}
        </Await>
      ) : (
      <Await error={menu.error || cats.error} ready={Boolean(menu.data && cats.data)} rows={4} height="120px">
        {tab === 'dishes' ? (
          groups.length ? (
            groups.map((g) => (
              <Stack key={g.id} as="section" gap="3" css={{ contentVisibility: 'auto', containIntrinsicSize: '0 420px' }} p="1" m="-1">
                <HStack><Text as="h2" fontWeight="700" fontSize="lg">{g.name}</Text><Text color="gray.600">{g.dishes.length}</Text></HStack>
                <Grid templateColumns="repeat(auto-fill, minmax(min(100%, 300px), 1fr))" gap="3">
                  {g.dishes.map((d) => <DishRow key={d.id} dish={d} busy={busy === d.id} onToggle={() => toggle(d)} onEdit={() => setEditing({ kind: 'dish', item: d })} />)}
                </Grid>
              </Stack>
            ))
          ) : (
            <Empty icon={SearchX} title={t.nothing} />
          )
        ) : (
          <Grid templateColumns="repeat(auto-fill, minmax(min(100%, 250px), 1fr))" gap="4">
            {cats.data?.map((c) => {
              const own = dishes.filter((d) => catOf(d) === c.id)
              const count = own.length
              return (
                <Card key={c.id} p="0" overflow="hidden" transition="box-shadow .25s, translate .25s" _hover={{ shadow: 'lift', translate: '0 -2px' }}>
                  <AspectRatio ratio={16 / 9} bg="gray.200"><Photo file={c.image} spare={own.sort(bySort)[0]?.image} /></AspectRatio>
                  <Stack p="4" gap="3">
                    <Box><Text fontWeight="700" fontSize="lg" lineHeight="1.25">{c.name}</Text><Text color="gray.600">{t.dishCount(count)}</Text></Box>
                    <HStack>
                      <Button size="sm" variant="surface" flex="1" onClick={() => (setCategory(String(c.id)), setQ(''), setState('all'), setTab('dishes'))}><Utensils /> {t.menuTabs.dishes}</Button>
                      <IconButton size="sm" variant="surface" aria-label={`${t.editUser}: ${c.name}`} onClick={() => setEditing({ kind: 'category', item: c })}><Pencil /></IconButton>
                      <IconButton size="sm" variant="surface" data-archive-category={c.id} aria-label={`${t.arch.toArchive}: ${c.name}`} title={t.arch.toArchive} onClick={() => setArchiving({ kind: 'category', item: c })}><ArchiveIcon /></IconButton>
                      <IconButton size="sm" variant="surface" colorPalette="red" aria-label={`${t.remove}: ${c.name}`} onClick={() => (count ? say(t.categoryBusy, true) : setRemoving({ kind: 'category', item: c }))}><Trash2 /></IconButton>
                    </HStack>
                  </Stack>
                </Card>
              )
            })}
          </Grid>
        )}
      </Await>
      )}

      {dialog?.kind === 'dish' && cats.data && (
        <DishDialog key={dialog.item?.id ?? 'new'} dish={dialog.item} categories={cats.data} dishes={dishes} category={category} onClose={closeDialog} onDone={reload} onRemove={(item) => setRemoving({ kind: 'dish', item })} onArchive={(item) => setArchiving({ kind: 'dish', item })} />
      )}
      {archiving && (
        <Confirm
          icon={ArchiveIcon}
          title={archiving.kind === 'dish' ? t.arch.dish(archiving.item.name) : t.arch.category(archiving.item.name)}
          hint={archiving.kind === 'dish' ? t.arch.dishHint : t.arch.categoryHint(dishes.filter((d) => catOf(d) === archiving.item.id).length)}
          yes={t.arch.toArchive}
          onYes={() => setArchived(archiving, true)}
          onClose={() => setArchiving(null)}
        />
      )}
      {dialog?.kind === 'category' && <CategoryDialog key={dialog.item?.id ?? 'new'} category={dialog.item} last={cats.data?.at(-1)?.sort ?? 0} onClose={closeDialog} onDone={reload} />}
      {removing && (
        <Confirm
          icon={Trash2}
          title={removing.kind === 'dish' ? t.removeDish(removing.item.name) : t.removeCategory(removing.item.name)}
          hint={removing.kind === 'dish' ? t.removeDishHint : undefined}
          yes={t.remove}
          onYes={() => remove(removing)}
          onClose={() => setRemoving(null)}
          extra={removing.kind === 'dish' && isOn(removing.item) ? (close) => <Button variant="surface" onClick={async () => (await toggle(removing.item, false)) && close()}><CircleOff /> {t.hideDish}</Button> : undefined}
        />
      )}
    </Stack>
  )
}

/** Архив: сначала категории, потом блюда. Блюдо из архивной категории вернётся на сайт только вместе с ней. */
function ArchiveList({ data, busy, onRestore }: { data: Archive; busy: number | null; onRestore: (what: NonNullable<Removing>) => void }) {
  const { t } = usePanel()
  const hidden = new Set(data.categories.map((c) => c.id))
  return (
    <Stack gap="5" data-archive>
      {data.categories.length > 0 && (
        <Stack as="section" gap="3">
          <HStack><Text as="h2" fontWeight="700" fontSize="lg">{t.menuTabs.categories}</Text><Text color="gray.600">{data.categories.length}</Text></HStack>
          <Grid templateColumns="repeat(auto-fill, minmax(min(100%, 300px), 1fr))" gap="3">
            {data.categories.map((c) => (
              <Card key={c.id} p="3" display="flex" flexWrap="wrap" gap="3" alignItems="center">
                <Box boxSize="16" rounded="l2" overflow="hidden" bg="gray.200" flex="none" filter="grayscale(1) opacity(.7)" css={{ '& > *': { width: '100%', height: '100%' } }}><Photo file={c.image} /></Box>
                <Box flex="1" minW="150px">
                  <Text fontWeight="700" lineHeight="1.25">{c.name}</Text>
                  <Text color="gray.600" fontSize="sm">{t.dishCount(data.menu.filter((d) => catOf(d) === c.id).length)}</Text>
                </Box>
                <Button size="sm" variant="surface" ml="auto" data-restore-category={c.id} loading={busy === c.id} onClick={() => onRestore({ kind: 'category', item: c })}><Undo2 /> {t.arch.restore}</Button>
              </Card>
            ))}
          </Grid>
        </Stack>
      )}
      {data.menu.length > 0 && (
        <Stack as="section" gap="3">
          <HStack><Text as="h2" fontWeight="700" fontSize="lg">{t.menuTabs.dishes}</Text><Text color="gray.600">{data.menu.length}</Text></HStack>
          <Grid templateColumns="repeat(auto-fill, minmax(min(100%, 300px), 1fr))" gap="3">
            {data.menu.map((d) => {
              const withCategory = hidden.has(catOf(d))
              return (
                <Card key={d.id} p="3" display="flex" flexWrap="wrap" gap="3" alignItems="center">
                  <Box boxSize="16" rounded="l2" overflow="hidden" bg="gray.200" flex="none" filter="grayscale(1) opacity(.7)" css={{ '& > *': { width: '100%', height: '100%' } }}><Photo file={d.image} /></Box>
                  <Box flex="1" minW="150px">
                    <Text fontWeight="700" lineHeight="1.25">{d.name}</Text>
                    <Text color="gray.600" fontSize="sm" fontVariantNumeric="tabular-nums">{formatPrice(Number(d.price) || 0)} {t.currency}{d.category?.name ? ` · ${d.category.name}` : ''}</Text>
                    {withCategory && <Text color="warm.700" fontSize="sm">{t.arch.withCategory}</Text>}
                  </Box>
                  {(d.is_archived === true || !withCategory) && <Button size="sm" variant="surface" ml="auto" data-restore-dish={d.id} loading={busy === d.id} onClick={() => onRestore({ kind: 'dish', item: d })}><Undo2 /> {t.arch.restore}</Button>}
                </Card>
              )
            })}
          </Grid>
        </Stack>
      )}
    </Stack>
  )
}

/** Фото с заменой на значок: HEIC с телефона браузер не открывает. */
function Photo({ file, src, spare }: { file?: string | null; src?: string; spare?: string | null }) {
  const [bad, setBad] = useState('')
  const first = src ?? photoUrl(file)
  const url = first && bad !== first ? first : photoUrl(spare)
  if (!url || bad === url) return <Center color="gray.500"><UtensilsCrossed size={26} strokeWidth={1.5} /></Center>
  return <Image src={url} alt="" loading="lazy" decoding="async" objectFit="cover" w="100%" h="100%" onError={() => setBad(url)} />
}

function DishRow({ dish: d, busy, onToggle, onEdit }: { dish: Dish; busy: boolean; onToggle: () => void; onEdit: () => void }) {
  const { t } = usePanel()
  const on = isOn(d)
  return (
    <Card position="relative" p="3" display="flex" gap="3" transition="box-shadow .25s" _hover={{ shadow: 'lift' }}>
      <Box boxSize="20" rounded="l2" overflow="hidden" bg="gray.200" flex="none" transition="filter .3s" filter={on ? undefined : 'grayscale(1) opacity(.55)'} css={{ '& > *': { width: '100%', height: '100%' } }}><Photo file={d.image} /></Box>
      <Flex direction="column" flex="1" minW="0">
        <HStack align="start" gap="1">
          <chakra.button type="button" textAlign="start" fontWeight="700" lineHeight="1.25" cursor="pointer" flex="1" onClick={onEdit} _after={{ content: '""', position: 'absolute', inset: '0' }} aria-label={`${t.editUser}: ${d.name}`}>{d.name}</chakra.button>
          {d.new && <Box color="warm.600" title={t.isNew}><Sparkles size={16} /></Box>}
        </HStack>
        <Text fontWeight="600" color="gray.600" fontVariantNumeric="tabular-nums" data-dish-price>
          {formatPrice(paid(d))} {t.currency}{' '}
          {paid(d) < (Number(d.price) || 0) && <chakra.del color="gray.500" fontWeight="400" fontSize="sm">{formatPrice(Number(d.price) || 0)}</chakra.del>}{' '}
          {Number(d.discount) > 0 && <chakra.b color="red.600">−{Number(d.discount)}%</chakra.b>}
        </Text>
        <HStack mt="auto" pt="1.5" position="relative" zIndex="1" w="fit-content">
          <Switch.Root checked={on} disabled={busy} onCheckedChange={onToggle} colorPalette="green" aria-label={`${d.name}: ${on ? t.available : t.soldOut}`}>
            <Switch.HiddenInput />
            <Switch.Control><Switch.Thumb /></Switch.Control>
            <Switch.Label fontWeight="600" color={on ? 'green.700' : 'red.600'}>{on ? t.available : t.soldOut}</Switch.Label>
          </Switch.Root>
          {busy && <Spinner size="xs" />}
        </HStack>
      </Flex>
    </Card>
  )
}

/* ---------- фото ---------- */

/** Снимок с телефона весит 3–5 МБ. Уменьшаем до 1400 px, чтобы меню у гостей открывалось сразу. */
async function shrink(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85))
  if (!blob) throw new Error('toBlob')
  return new File([blob], `${file.name.replace(/\.\w+$/, '') || 'photo'}.jpg`, { type: 'image/jpeg' })
}

type Shot = { file: File; url: string }
function PhotoField({ current, shot, onShot, error }: { current?: string | null; shot: Shot | null; onShot: (s: Shot) => void; error?: string | false }) {
  const { t } = usePanel()
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const [bad, setBad] = useState(false)
  const take = async (file?: File | null) => {
    if (!file) return
    setBusy(true)
    setBad(false)
    try {
      const small = await shrink(file)
      onShot({ file: small, url: URL.createObjectURL(small) })
    } catch {
      setBad(true)
    }
    setBusy(false)
  }
  const filled = Boolean(shot || current)
  return (
    <Labeled label={t.photo} hint={t.photoHint} error={bad ? t.photoBad : error}>
      <chakra.button
        type="button"
        position="relative"
        w="100%"
        h="210px"
        rounded="l3"
        overflow="hidden"
        cursor="pointer"
        bg={over ? 'brand.100' : 'gray.50'}
        borderWidth={filled ? '0' : '2px'}
        borderStyle="dashed"
        borderColor={over ? 'brand.500' : bad || error ? 'red.400' : 'gray.300'}
        transition="background-color .2s, border-color .2s"
        _hover={{ bg: 'brand.50' }}
        focusVisibleRing="outside"
        onClick={() => input.current?.click()}
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => (e.preventDefault(), setOver(false), void take(e.dataTransfer.files[0]))}
      >
        {filled ? (
          <>
            <Photo file={current} src={shot?.url} />
            <HStack position="absolute" bottom="3" left="50%" transform="translateX(-50%)" px="4" py="2" rounded="full" bg="rgba(6,48,61,.82)" color="white" fontWeight="600" whiteSpace="nowrap"><ImagePlus size={18} /> {t.photoChange}</HStack>
          </>
        ) : (
          <Stack align="center" color="brand.700" fontWeight="600" px="5"><ImagePlus size={34} strokeWidth={1.6} /> {t.photoDrop}</Stack>
        )}
        {busy && <Center position="absolute" inset="0" bg="whiteAlpha.800"><Spinner color="brand.600" /></Center>}
      </chakra.button>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => (void take(e.target.files?.[0]), (e.target.value = ''))} />
    </Labeled>
  )
}

/** Создать или изменить: поля уходят одной формой вместе с фото, как их ждёт backend. */
function useSave(path: string, item: { id: number; image?: string | null } | null) {
  const { call, say, t, lang } = usePanel()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const save = async (fields: Record<string, string>, shot: Shot | null) => {
    const form = (oldImage: boolean) => {
      const f = new FormData()
      for (const [key, value] of Object.entries(fields)) f.append(key, value)
      if (shot) f.append('image', shot.file, shot.file.name)
      else if (oldImage && item?.image) f.append('image', item.image)
      return f
    }
    const send = (oldImage: boolean) => call(item ? `${path}/${item.id}` : path, { method: item ? 'PUT' : 'POST', body: form(oldImage) })
    setBusy(true)
    setFailure('')
    try {
      try {
        await send(false)
      } catch (err) {
        // Прежняя админка присылала имя старого фото. Если backend просит фото и без замены, повторяем так же.
        if (item && !shot && err instanceof ApiError && err.status === 400 && /image|rasm/i.test(err.message)) await send(true)
        else throw err
      }
      say(t.saved)
      return true
    } catch (err) {
      setFailure(errorText(err, lang))
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, failure, save }
}

/** Цена со скидкой так, как её считает backend: вниз до 100 сум (ТЗ, B7). */
const withDiscount = (price: number, discount: number) => Math.floor((price * (100 - discount)) / 100 / 100) * 100
/** Сколько платит гость. После сохранения берём число backend, для старого сервера считаем сами. */
const paid = (d: Dish) => d.final_price ?? (Number(d.discount) > 0 ? withDiscount(Number(d.price) || 0, Number(d.discount)) : Number(d.price) || 0)

function DishDialog({ dish, categories, dishes, category, onClose, onDone, onRemove, onArchive }: { dish: Dish | null; categories: Category[]; dishes: Dish[]; category: string; onClose: () => void; onDone: () => void; onRemove: (d: Dish) => void; onArchive: (d: Dish) => void }) {
  // Вопрос об удалении или архиве задаём, когда это окно совсем закрылось: открытый поверх закрылся бы вместе с ним.
  const removing = useRef(false)
  const archiving = useRef(false)
  const { t } = usePanel()
  const [name, setName] = useState(dish?.name ?? '')
  const [price, setPrice] = useState(dish ? String(Number(dish.price) || '') : '')
  const [cat, setCat] = useState(dish ? String(catOf(dish) || '') : category)
  const [discount, setDiscount] = useState(Number(dish?.discount) ? String(Number(dish?.discount)) : '')
  const [description, setDescription] = useState(dish?.description ?? '')
  const [fresh, setFresh] = useState(dish ? Boolean(dish.new) : true)
  const [sort, setSort] = useState(dish ? String(dish.sort ?? '') : '')
  const [shot, setShot] = useState<Shot | null>(null)
  const [tried, setTried] = useState(false)
  const { busy, failure, save } = useSave('/menu', dish)
  const bad = { name: name.trim().length < 2, price: !Number(price), category: !cat, photo: !dish && !shot }
  // Новое блюдо встаёт в конец своей категории.
  const place = sort || String(Math.max(0, ...dishes.filter((d) => catOf(d) === Number(cat)).map((d) => d.sort ?? 0)) + 1)
  return (
    <Modal
      size="lg"
      icon={Utensils}
      tone="warm"
      title={dish ? t.editDish : t.addDish}
      hint={t.siteDelay}
      onClose={() => (onClose(), dish && (removing.current ? onRemove(dish) : archiving.current && onArchive(dish)))}
      onSubmit={async (close) => {
        setTried(true)
        if (Object.values(bad).some(Boolean)) return
        const fields = { name: name.trim(), sort: place, price, discount, description: description.trim(), category_id: cat, type: String(Boolean(dish?.type)), new: String(fresh) }
        if (await save(fields, shot)) {
          onDone()
          close()
        }
      }}
      footer={(close) => (
        <>
          {dish ? (
            <HStack mr="auto" gap="1" wrap="wrap">
              <Button type="button" variant="ghost" colorPalette="red" onClick={() => ((removing.current = true), close())}><Trash2 /> {t.remove}</Button>
              <Button type="button" variant="ghost" colorPalette="gray" data-archive-dish onClick={() => ((archiving.current = true), close())}><ArchiveIcon /> {t.arch.toArchive}</Button>
            </HStack>
          ) : (
            <Button type="button" variant="ghost" colorPalette="gray" mr="auto" onClick={close}>{t.cancel}</Button>
          )}
          <Button type="submit" size="lg" loading={busy}>{dish ? t.save : t.create}</Button>
        </>
      )}
    >
      <Stack gap="4">
        {failure && <Failure>{failure}</Failure>}
        <Grid templateColumns={{ base: 'minmax(0, 1fr)', md: '250px minmax(0, 1fr)' }} gap="5">
          <PhotoField current={dish?.image} shot={shot} onShot={setShot} error={tried && bad.photo && t.photoNeed} />
          <Stack gap="4">
            <Labeled label={t.dishName} error={tried && bad.name && t.dishErrors.name}><Input size="lg" value={name} maxLength={150} data-autofocus={dish ? undefined : true} onChange={(e) => setName(e.target.value)} /></Labeled>
            <Labeled label={t.category} error={tried && bad.category && t.dishErrors.category}><Pick label={t.category} invalid={tried && bad.category} value={cat} onChange={setCat} options={[['', '—'], ...categories.map((c): [string, string] => [String(c.id), c.name])]} /></Labeled>
            <HStack align="start" gap="3">
              <Labeled label={t.price} error={tried && bad.price && t.dishErrors.price} flex="2">
                <MoneyField bold value={price} onChange={setPrice} end={<Text>{t.currency}</Text>} />
              </Labeled>
              <Labeled label={t.discount} flex="1"><Input size="lg" inputMode="numeric" placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 2))} /></Labeled>
            </HStack>
            {Number(discount) > 0 && Number(price) > 0 && <Text mt="-2" fontWeight="600" color="green.700" fontVariantNumeric="tabular-nums" data-guest-pays>{t.guestPays(formatPrice(withDiscount(Number(price), Number(discount))))}</Text>}
          </Stack>
        </Grid>
        <Labeled label={t.description}><Textarea rows={2} autoresize value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} /></Labeled>
        <Flex wrap="wrap" gap="5" align="center">
          <Switch.Root checked={fresh} onCheckedChange={(e) => setFresh(e.checked)} colorPalette="warm" size="lg">
            <Switch.HiddenInput /><Switch.Control><Switch.Thumb /></Switch.Control><Switch.Label fontWeight="600" display="flex" gap="2" alignItems="center"><Sparkles size={18} /> {t.isNew}</Switch.Label>
          </Switch.Root>
          <Labeled label={t.order2} hint={t.orderHint} w="220px" ml={{ md: 'auto' }}><Input inputMode="numeric" value={sort} placeholder={cat ? place : ''} onChange={(e) => setSort(e.target.value.replace(/\D/g, '').slice(0, 5))} /></Labeled>
        </Flex>
      </Stack>
    </Modal>
  )
}

function CategoryDialog({ category, last, onClose, onDone }: { category: Category | null; last: number; onClose: () => void; onDone: () => void }) {
  const { t } = usePanel()
  const [name, setName] = useState(category?.name ?? '')
  const [sort, setSort] = useState(String(category?.sort ?? last + 1))
  const [shot, setShot] = useState<Shot | null>(null)
  const [tried, setTried] = useState(false)
  const { busy, failure, save } = useSave('/category', category)
  const bad = { name: name.trim().length < 2, photo: !category && !shot }
  return (
    <Modal
      icon={LayoutGrid}
      title={category ? t.editCategory : t.addCategory}
      hint={category ? t.siteDelay : t.newCategoryHint}
      onClose={onClose}
      onSubmit={async (close) => {
        setTried(true)
        if (bad.name || bad.photo) return
        if (await save({ name: name.trim(), sort: sort || '0' }, shot)) {
          onDone()
          close()
        }
      }}
      footer={(close) => (
        <>
          <Button type="button" variant="ghost" colorPalette="gray" mr="auto" onClick={close}>{t.cancel}</Button>
          <Button type="submit" size="lg" loading={busy}>{category ? t.save : t.create}</Button>
        </>
      )}
    >
      <Stack gap="4">
        {failure && <Failure>{failure}</Failure>}
        <PhotoField current={category?.image} shot={shot} onShot={setShot} error={tried && bad.photo && t.photoNeed} />
        <Labeled label={t.dishName} error={tried && bad.name && t.dishErrors.name}><Input size="lg" value={name} maxLength={150} data-autofocus={category ? undefined : true} onChange={(e) => setName(e.target.value)} /></Labeled>
        <Labeled label={t.order2} hint={t.orderHint}><Input size="lg" inputMode="numeric" value={sort} onChange={(e) => setSort(e.target.value.replace(/\D/g, '').slice(0, 5))} /></Labeled>
      </Stack>
    </Modal>
  )
}
