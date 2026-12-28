'use client'

import { useState } from 'react'
import { Box, Button, Flex, Grid, HStack, Input, Stack, Text } from '@chakra-ui/react'
import { ChartColumn, Clock, Copy, Download, Eye, Filter, Link2, Megaphone, MonitorSmartphone, Signpost, TriangleAlert } from 'lucide-react'
import { query } from '@/lib/api'
import { formatPrice } from '@/lib/format'
import { site } from '@/lib/site'
import { Bars, decimal, Delta, HourStrip, Lines, numberOf as n, shortDay, StatTile, Table } from './charts'
import { cafeDay, copyText, useLoad, usePanel } from './core'
import { qrPng, qrSvg } from './qr'
import { Await, Card, Empty, Labeled, lastDays, Mark, Modal, Period, Seg } from './ui'

/** Посещения сайта (ТЗ, B11): сколько людей заходит, докуда доходят и какие блюда смотрят, но не берут. */
type Sum = { visitors?: number; sessions?: number; page_views?: number; order_sessions?: number; conversion_percent?: number; returning_visitors?: number }
type Step = 'visit' | 'dish' | 'cart' | 'checkout' | 'order'
type Dish = { menu_id: number | null; name: string; views?: number; carts?: number; cart_percent?: number; attention?: boolean }
type Source = { source: string; campaign?: string; visitors?: number; sessions?: number; cart_sessions?: number; order_sessions?: number; conversion_percent?: number }
type Data = {
  online_now?: number
  summary?: Sum
  previous?: Sum
  funnel?: Array<{ step: Step; sessions?: number; percent?: number }>
  daily?: Array<{ date: string; visitors?: number; sessions?: number; order_sessions?: number }>
  hours?: Array<{ hour: number; sessions?: number }>
  dishes?: Dish[]
  devices?: Array<{ device: 'mobile' | 'tablet' | 'desktop'; sessions?: number }>
  langs?: Array<{ lang: 'uz' | 'ru'; sessions?: number }>
  sources?: Source[]
  campaigns?: Source[]
}

const DISHES_SHOWN = 10

export function Visits() {
  const { t, lang, call } = usePanel()
  const [range, setRange] = useState(() => ({ from: cafeDay(-29), to: cafeDay() }))
  const [allDishes, setAllDishes] = useState(false)
  const [linking, setLinking] = useState(false)
  const path = '/staff/visits/stats' + query(range)
  // «Сейчас на сайте» обновляется раз в минуту, пока раздел открыт.
  const { data, error, busy } = useLoad(() => call<Data>(path), path, 60_000)
  const v = t.visits
  const now = data?.summary ?? {}
  const was = data?.previous
  const total = n(now.sessions)
  const dishes = data?.dishes ?? []
  const weak = dishes.filter((d) => d.attention)
  const days = data?.daily ?? []
  const pct = (x: number | undefined) => `${decimal(n(x), lang)}%`
  const parts = (rows: Array<{ key: string; label: string; value: number }>) => rows.map((r) => ({ ...r, text: `${formatPrice(r.value)} · ${total ? Math.round((r.value / total) * 100) : 0}%` }))
  const dishRow = (d: Dish, i: number) => (
    <tr key={`${d.menu_id}-${i}`}>
      <td><Text as="span" fontWeight="600">{d.name}</Text></td>
      <td>{formatPrice(n(d.views))}</td>
      <td>{formatPrice(n(d.carts))}</td>
      <td><b>{pct(d.cart_percent)}</b></td>
    </tr>
  )
  const sourceRow = (s: Source) => (
    <tr key={`${s.source}/${s.campaign ?? ''}`} data-source={s.source} data-campaign={s.campaign}>
      <td><Text as="span" fontWeight="600">{v.sourceNames[s.source] ?? s.source}</Text>{s.campaign && <Text as="span" color="gray.600"> · {s.campaign}</Text>}</td>
      <td><b>{formatPrice(n(s.sessions))}</b></td>
      <td>{formatPrice(n(s.visitors))}</td>
      <td>{formatPrice(n(s.cart_sessions))}</td>
      <td>{formatPrice(n(s.order_sessions))}</td>
      <td>{pct(s.conversion_percent)}</td>
    </tr>
  )
  const sourceHead = [v.source, v.sessions, v.people, v.carts, v.orders, v.orderShare]
  return (
    <Stack gap="5">
      <Flex gap="3" align="center" justify="space-between" wrap="wrap">
        <Period value={range} onChange={setRange} presets={lastDays(t)} />
        <Button size="sm" rounded="full" ml={{ md: 'auto' }} data-link-open onClick={() => setLinking(true)}><Link2 /> {v.link}</Button>
        {data && (
          <HStack gap="2" px="3" py="1.5" rounded="full" bg="green.100" color="green.900" fontWeight="700" title={v.onlineHint} data-online={n(data.online_now)}>
            <Box boxSize="2.5" rounded="full" bg="green.600" /> {v.online(n(data.online_now))}
          </HStack>
        )}
      </Flex>
      <Await error={error} ready={Boolean(data)} rows={3} height="120px">
        {total === 0 ? (
          <Empty icon={Eye} title={v.empty}>{v.emptyHint}</Empty>
        ) : (
          <Stack gap="5" opacity={busy ? 0.6 : 1} transition="opacity .2s">
            <Grid templateColumns={{ base: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' }} gap="3" data-summary>
              <StatTile data-tile="visitors" label={v.people} value={formatPrice(n(now.visitors))} delta={<Delta now={n(now.visitors)} before={was?.visitors} />} hint={v.peopleHint} />
              <StatTile data-tile="sessions" label={v.sessions} value={formatPrice(total)} delta={<Delta now={total} before={was?.sessions} />} hint={v.sessionsHint} />
              <StatTile data-tile="conversion" label={v.ordered} value={pct(now.conversion_percent)} delta={<Delta now={n(now.conversion_percent)} before={was?.conversion_percent} />} hint={v.orderedHint(n(now.order_sessions))} />
              <StatTile data-tile="returning" label={v.returning} value={formatPrice(n(now.returning_visitors))} hint={v.returningHint} />
            </Grid>

            {Boolean(data?.sources?.length) && (
              <Card p={{ base: '4', md: '6' }} data-sources>
                <HStack gap="2" fontWeight="700" fontSize="lg" mb="1"><Signpost size={20} /> {v.sources}</HStack>
                <Text color="gray.600" fontSize="sm" mb="3">{v.sourcesHint}</Text>
                <Table head={sourceHead} minW="560px">{data!.sources!.map(sourceRow)}</Table>
                {Boolean(data?.campaigns?.length) && (
                  <Box mt="6" data-campaigns>
                    <HStack gap="2" fontWeight="700" mb="3"><Megaphone size={18} /> {v.campaigns}</HStack>
                    <Table head={sourceHead} minW="560px">{data!.campaigns!.map(sourceRow)}</Table>
                  </Box>
                )}
              </Card>
            )}

            {weak.length > 0 && (
              <Card p={{ base: '4', md: '6' }} bg="yellow.50" borderWidth="1px" borderColor="yellow.300" data-attention>
                <HStack gap="2" fontWeight="700" fontSize="lg" mb="1" color="yellow.900"><TriangleAlert size={20} /> {v.attention}</HStack>
                <Text color="gray.700" mb="3">{v.attentionHint}</Text>
                <Table head={[v.dish, v.views, v.carts, v.share]} minW="420px">{weak.map(dishRow)}</Table>
              </Card>
            )}

            <Card p={{ base: '4', md: '6' }} data-funnel>
              <HStack gap="2" fontWeight="700" fontSize="lg" mb="1"><Filter size={20} /> {v.funnel}</HStack>
              <Text color="gray.600" fontSize="sm" mb="4">{v.funnelHint}</Text>
              <Lines rows={(data?.funnel ?? []).map((s) => ({ key: s.step, label: v.steps[s.step] ?? s.step, value: n(s.sessions), text: `${formatPrice(n(s.sessions))} · ${pct(s.percent)}` }))} />
            </Card>

            {days.length > 1 && (
              <Card p={{ base: '4', md: '6' }} data-daily>
                <HStack gap="2" fontWeight="700" fontSize="lg" mb="3"><ChartColumn size={20} /> {v.daily}</HStack>
                <Bars label={v.daily} rows={days.map((d) => ({ key: d.date, axis: shortDay(d.date), value: n(d.sessions), title: `${shortDay(d.date)} · ${v.visitsN(n(d.sessions))}`, note: v.dayNote(n(d.visitors), n(d.order_sessions)) }))} />
              </Card>
            )}

            <Card p={{ base: '4', md: '6' }}>
              <HStack gap="2" fontWeight="700" fontSize="lg" mb="3"><Clock size={20} /> {v.hours}</HStack>
              <HourStrip label={v.hours} rows={(data?.hours ?? []).map((h) => ({ hour: h.hour, value: n(h.sessions) }))} unit={v.visitsN} />
            </Card>

            {dishes.length > 0 && (
              <Card p={{ base: '4', md: '6' }} data-dishes>
                <HStack gap="2" fontWeight="700" fontSize="lg" mb="1"><Eye size={20} /> {v.dishes}</HStack>
                <Text color="gray.600" fontSize="sm" mb="3">{v.shareHint}</Text>
                <Table head={[v.dish, v.views, v.carts, v.share]} minW="420px">
                  {(allDishes ? dishes : dishes.slice(0, DISHES_SHOWN)).map((d, i) => (
                    <tr key={`${d.menu_id}-${i}`}>
                      <td><Text as="span" fontWeight="600" mr="2">{d.name}</Text>{d.attention && <Mark tone="yellow" icon={TriangleAlert}>{v.attentionShort}</Mark>}</td>
                      <td>{formatPrice(n(d.views))}</td>
                      <td>{formatPrice(n(d.carts))}</td>
                      <td><b>{pct(d.cart_percent)}</b></td>
                    </tr>
                  ))}
                </Table>
                {dishes.length > DISHES_SHOWN && <Button mt="3" size="sm" variant="surface" data-all-dishes aria-expanded={allDishes} onClick={() => setAllDishes(!allDishes)}>{allDishes ? v.less : v.allDishes(dishes.length)}</Button>}
              </Card>
            )}

            <Grid templateColumns={{ base: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' }} gap="5">
              <Card p={{ base: '4', md: '6' }} data-devices>
                <HStack gap="2" fontWeight="700" fontSize="lg" mb="4"><MonitorSmartphone size={20} /> {v.devices}</HStack>
                <Lines rows={parts((data?.devices ?? []).map((d) => ({ key: d.device, label: v.deviceNames[d.device] ?? d.device, value: n(d.sessions) })))} />
              </Card>
              <Card p={{ base: '4', md: '6' }} data-langs>
                <Text fontWeight="700" fontSize="lg" mb="4">{v.langs}</Text>
                <Lines rows={parts((data?.langs ?? []).map((d) => ({ key: d.lang, label: v.langNames[d.lang] ?? d.lang, value: n(d.sessions) })))} />
              </Card>
            </Grid>
            <Text color="gray.600" fontSize="sm">{v.pages(formatPrice(n(now.page_views)))} {v.privacy}</Text>
          </Stack>
        )}
      </Await>
      {linking && <LinkDialog onClose={() => setLinking(false)} />}
    </Stack>
  )
}

const PLACES = ['instagram', 'telegram', 'telegram_bot', 'tiktok', 'facebook', 'youtube', 'google_maps', 'yandex_maps', 'qr', 'sms'] as const
const TARGETS = { home: '', menu: 'menu', booking: 'booking' } as const

/** Ссылка с меткой: по ней отчёт узнаёт, откуда пришёл гость. Ничего не хранит — всё, что нужно, есть в самой ссылке. */
function LinkDialog({ onClose }: { onClose: () => void }) {
  const { t, lang, say } = usePanel()
  const v = t.visits
  const [place, setPlace] = useState<string>('instagram')
  const [target, setTarget] = useState<keyof typeof TARGETS>('home')
  const [speak, setSpeak] = useState<'uz' | 'ru'>(lang)
  const [name, setName] = useState('')
  const campaign = name.trim().toLowerCase().replace(/[^\p{L}\p{N}_.-]+/gu, '-').replace(/^-+|-+$/g, '')
  // Главная без языка: сайт сам выберет его по телефону гостя.
  const path = target === 'home' ? '/' : `/${speak}/${TARGETS[target]}`
  const link = `${site.url}${path}?${new URLSearchParams({ utm_source: place, ...(campaign ? { utm_campaign: campaign } : {}) })}`
  const copy = async () => {
    const ok = await copyText(link)
    say(ok ? t.copied : v.copyFail, !ok)
  }
  const saveQr = async () => {
    const file = await qrPng(link)
    if (!file) return say(v.qrFail, true)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = `mondi-qr-${place}${campaign ? `-${campaign}` : ''}.png`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  }
  return (
    <Modal title={v.link} hint={v.linkHint} icon={Link2} size="lg" onClose={onClose}>
      <Stack gap="4" pb="4" data-link-maker>
        <Box>
          <Text fontWeight="600" mb="2">{v.linkPlace}</Text>
          <Flex wrap="wrap" gap="2">
            {PLACES.map((key) => (
              <Button key={key} type="button" size="sm" rounded="full" variant={place === key ? 'solid' : 'surface'} aria-pressed={place === key} data-place={key} onClick={() => setPlace(key)}>{v.sourceNames[key]}</Button>
            ))}
          </Flex>
        </Box>
        <Flex gap="4" wrap="wrap" align="end">
          <Box>
            <Text fontWeight="600" mb="2">{v.linkTarget}</Text>
            <Seg size="sm" label={v.linkTarget} value={target} onChange={setTarget} items={(['home', 'menu', 'booking'] as const).map((key) => ({ value: key, label: v.targets[key] }))} />
          </Box>
          {target !== 'home' && (
            <Box>
              <Text fontWeight="600" mb="2">{v.langs}</Text>
              <Seg size="sm" label={v.langs} value={speak} onChange={setSpeak} items={(['uz', 'ru'] as const).map((key) => ({ value: key, label: v.langNames[key] }))} />
            </Box>
          )}
        </Flex>
        <Labeled label={v.linkName} hint={v.linkNameHint} maxW="460px">
          <Input value={name} maxLength={50} placeholder={v.linkNameExample} onChange={(e) => setName(e.target.value)} data-link-name />
        </Labeled>
        <Flex gap="4" align="center" direction={{ base: 'column', sm: 'row' }} p="4" rounded="l2" bg="gray.100">
          <Box flex="none" boxSize="36" rounded="l1" overflow="hidden" bg="white" css={{ '& svg': { display: 'block', width: '100%', height: '100%' } }} role="img" aria-label={`QR: ${link}`} data-link-qr dangerouslySetInnerHTML={{ __html: qrSvg(link) }} />
          <Stack gap="3" flex="1" minW="0" w="100%">
            <Text fontWeight="600" wordBreak="break-all" userSelect="all" data-link>{link}</Text>
            <Flex gap="2" wrap="wrap">
              <Button flex="1 1 auto" onClick={() => void copy()} data-copy-link><Copy /> {t.copy}</Button>
              <Button flex="1 1 auto" variant="surface" onClick={() => void saveQr()} data-save-qr><Download /> {v.saveQr}</Button>
            </Flex>
          </Stack>
        </Flex>
      </Stack>
    </Modal>
  )
}
