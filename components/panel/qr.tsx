'use client'

import { useMemo, useState } from 'react'
import { Box, Button, Flex, HStack, Stack, Text } from '@chakra-ui/react'
import { Printer, QrCode, Store, UserRound } from 'lucide-react'
import qrcode from 'qrcode-generator'
import { site } from '@/lib/site'
import { useLoad, usePanel } from './core'
import { Await, Modal } from './ui'

/** Тот же QR картинкой PNG: её можно отправить в типографию или вставить в макет. Клетки целые, поэтому края чёткие. */
export function qrPng(text: string): Promise<Blob | null> {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const n = qr.getModuleCount()
  const cell = Math.ceil(1200 / (n + QUIET * 2))
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = cell * (n + QUIET * 2)
  const g = canvas.getContext('2d')
  if (!g) return Promise.resolve(null)
  g.fillStyle = '#fff'
  g.fillRect(0, 0, canvas.width, canvas.height)
  g.fillStyle = INK
  for (let r = 0; r < n; r += 1) for (let c = 0; c < n; c += 1) if (qr.isDark(r, c)) g.fillRect((c + QUIET) * cell, (r + QUIET) * cell, cell, cell)
  return new Promise((done) => canvas.toBlob(done, 'image/png'))
}

/**
 * QR-коды для отзывов. Гость наводит камеру, попадает на страницу /review и ставит оценку:
 * по общему коду — кафе или официанту на выбор, по коду официанта — сразу ему.
 */
type Waiter = { id: number; full_name?: string | null }
type Item = { key: string; waiter: string | null; url: string }

const INK = '#06303d'
const QUIET = 4 // белое поле вокруг кода, в клетках: без него камера код не читает

/** Код в виде SVG: печатается чётко в любом размере. */
export function qrSvg(text: string) {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const n = qr.getModuleCount()
  let d = ''
  for (let r = 0; r < n; r += 1) for (let c = 0; c < n; c += 1) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`
  const side = n + QUIET * 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-QUIET} ${-QUIET} ${side} ${side}" shape-rendering="crispEdges"><rect x="${-QUIET}" y="${-QUIET}" width="${side}" height="${side}" fill="#fff"/><path d="${d}" fill="${INK}"/></svg>`
}

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)
const isLocal = (host: string) => /^(localhost|127\.0\.0\.1|\[::1\]|.*\.localhost|.*\.test)$/i.test(host)
/** Куда ведут коды: сайт, на котором открыта панель. С компьютера разработчика — адрес сайта из настроек. */
const siteBase = () => (typeof window === 'undefined' || isLocal(window.location.hostname) ? site.url : window.location.origin)

/** Лист для принтера: карточки на двух языках, четыре на лист А4 (одна — крупно по центру), по пунктиру их режут. */
function sheet(items: Item[]) {
  const card = (x: Item) => `
    <section class="card">
      <img class="logo" src="${window.location.origin}/logo-teal.png" alt="Mondi">
      <div>
        <h2>${x.waiter ? 'Ofitsiantni baholang' : 'Bizni baholang'}</h2>
        <p class="sub">${x.waiter ? 'Оцените официанта' : 'Оцените нас'}</p>
        ${x.waiter ? `<p class="who">${esc(x.waiter)}</p>` : ''}
      </div>
      <div class="qr">${qrSvg(x.url)}</div>
      <div>
        <p class="how">Kamerani QR kodga qarating<br>Наведите камеру телефона на код</p>
        <p class="url">${esc(x.url.replace(/^https?:\/\//, ''))}</p>
      </div>
    </section>`
  return `<!doctype html><html lang="uz"><head><meta charset="utf-8"><title>Mondi QR</title><style>
    @page { size: A4; margin: 10mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { margin: 0; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; color: ${INK}; }
    .sheet { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; }
    .card { break-inside: avoid; height: 132mm; padding: 7mm 6mm; border: 0.3mm dashed #9db6bf; border-radius: 5mm; display: flex; flex-direction: column; align-items: center; justify-content: space-between; text-align: center; }
    .logo { height: 11mm; }
    h2 { margin: 0; font-size: 7mm; line-height: 1.15; }
    p { margin: 0; }
    .sub { margin-top: 1mm; font-size: 4.6mm; color: #456570; }
    .who { margin-top: 2.5mm; font-size: 6.4mm; font-weight: 700; }
    .qr svg { display: block; width: 58mm; height: 58mm; }
    .how { font-size: 3.5mm; line-height: 1.35; color: #456570; }
    .url { margin-top: 1.5mm; font-size: 3.1mm; color: #607f8a; }
    .sheet.one { grid-template-columns: 130mm; justify-content: center; padding-top: 35mm; }
    .one .card { height: 190mm; padding: 12mm 10mm; }
    .one .logo { height: 16mm; }
    .one h2 { font-size: 10mm; } .one .sub { font-size: 6mm; } .one .who { font-size: 9mm; }
    .one .qr svg { width: 88mm; height: 88mm; }
    .one .how { font-size: 4.6mm; } .one .url { font-size: 3.8mm; }
  </style></head><body><main class="sheet${items.length === 1 ? ' one' : ''}">${items.map(card).join('')}</main></body></html>`
}

/** Печатает из невидимой рамки: стили панели на лист не попадают. */
function printSheet(items: Item[]) {
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
  frame.onload = () => {
    const win = frame.contentWindow
    if (!win) return frame.remove()
    win.addEventListener('afterprint', () => setTimeout(() => frame.remove(), 500))
    win.focus()
    win.print()
  }
  frame.srcdoc = sheet(items)
  document.body.append(frame)
}

export function QrDialog({ onClose }: { onClose: () => void }) {
  const { t, call } = usePanel()
  const { data, error } = useLoad(() => call<Waiter[]>('/employee'), '/employee#qr')
  const [base] = useState(siteBase)
  const q = t.qr
  const items = useMemo<Item[]>(() => {
    const waiters = (Array.isArray(data) ? data : []).filter((w) => String(w.full_name ?? '').trim())
    return [{ key: 'cafe', waiter: null, url: `${base}/review` }, ...waiters.map((w) => ({ key: String(w.id), waiter: String(w.full_name).trim(), url: `${base}/review?w=${w.id}` }))]
  }, [data, base])
  return (
    <Modal
      icon={QrCode}
      size="lg"
      title={q.title}
      hint={q.hint}
      onClose={onClose}
      footer={(close) => (
        <>
          <Button type="button" variant="ghost" colorPalette="gray" mr="auto" onClick={close}>{t.close}</Button>
          <Button type="button" size="lg" data-print-all disabled={!data} onClick={() => printSheet(items)}><Printer /> {q.printAll(items.length)}</Button>
        </>
      )}
    >
      <Stack gap="3" data-qr>
        <Text color="gray.700" fontSize="sm">{q.leadsTo} <b>{base.replace(/^https?:\/\//, '')}/review</b></Text>
        <Await error={error} ready={Boolean(data)} rows={3} height="96px">
          {items.map((x) => (
            <Flex key={x.key} data-qr-item={x.key} align="center" gap="4" p="3" rounded="l2" borderWidth="1px" borderColor="gray.200" bg="white">
              <Box flex="none" boxSize="24" rounded="l1" overflow="hidden" borderWidth="1px" borderColor="gray.200" css={{ '& svg': { display: 'block', width: '100%', height: '100%' } }} role="img" aria-label={`QR: ${x.url}`} dangerouslySetInnerHTML={{ __html: qrSvg(x.url) }} />
              <Box flex="1" minW="0">
                <HStack gap="2" fontWeight="700" fontSize="lg">{x.waiter ? <UserRound size={18} /> : <Store size={18} />} <Text truncate>{x.waiter ?? q.cafe}</Text></HStack>
                <Text color="gray.600" fontSize="sm">{x.waiter ? q.waiterHint : q.cafeHint}</Text>
              </Box>
              <Button type="button" variant="outline" bg="white" data-print-one onClick={() => printSheet([x])}><Printer /> {q.print}</Button>
            </Flex>
          ))}
        </Await>
      </Stack>
    </Modal>
  )
}
