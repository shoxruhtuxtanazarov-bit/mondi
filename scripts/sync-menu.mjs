// Синхронизация меню с backend кафе (тот же, что у mondicafe.uz).
//
// Что делает:
//   1. Скачивает все категории и блюда и сохраняет снимок в data/menu-snapshot.json.
//      Сайт берёт меню с backend сам, а снимок — запасной вариант, если backend недоступен.
//   2. Делает лёгкие копии фотографий блюд: оригиналы весят 2–4 МБ, копии — 40–90 КБ.
//      Копии лежат в public/photos/, превью для карточек — в public/photos/s/,
//      список — в data/images.json.
//
// Запуск:  npm run menu
// Запускайте снова, когда в меню появляются новые блюда: готовые фото пропускаются.

import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = path.join(ROOT, 'public', 'photos')
const MANIFEST = path.join(ROOT, 'data', 'images.json')
const SNAPSHOT = path.join(ROOT, 'data', 'menu-snapshot.json')
const BASE = (process.env.MENU_API || 'https://dev.mondicafe.uz').replace(/\/+$/, '')

const THUMB_DIR = path.join(OUT_DIR, 's')

const WIDTH = 800
// Ширина превью указана и в components/Photo.tsx (srcSet).
const THUMB_WIDTH = 520
const QUALITY = 74
const CONCURRENCY = 5

const mb = (bytes) => (bytes / 1024 / 1024).toFixed(1) + ' МБ'

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) })
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return res.json()
}

async function loadMenu() {
  const categories = await getJson(`${BASE}/api/category`)
  const out = []
  for (const category of categories) {
    const records = []
    let page = 1
    let totalPages = 1
    do {
      const { data } = await getJson(`${BASE}/api/category/${category.id}/page?page=${page}`)
      records.push(...(data?.records ?? []))
      totalPages = data?.pagination?.total_pages ?? 1
      page += 1
    } while (page <= totalPages && page <= 20)
    out.push({
      id: category.id,
      name: category.name,
      sort: category.sort,
      records: records.map((r) => ({
        id: r.id,
        name: r.name,
        price: r.price,
        discount: r.discount,
        new: r.new,
        description: r.description,
        image: r.image,
        sort: r.sort,
        is_available: r.is_available,
      })),
    })
  }
  return out
}

// Имя файла на диске строим только из безопасных символов — никаких путей из ответа backend.
const outName = (file) => file.replace(/[^a-zA-Z0-9_-]+/g, '_') + '.webp'

async function exists(file) {
  try {
    return (await stat(file)).size > 0
  } catch {
    return false
  }
}

async function download(file, attempt = 1) {
  try {
    const res = await fetch(`${BASE}/${encodeURIComponent(file)}`, { signal: AbortSignal.timeout(120_000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return Buffer.from(await res.arrayBuffer())
  } catch (err) {
    if (attempt >= 3) throw err
    return download(file, attempt + 1)
  }
}

// Часть фото — настоящий HEIC с айфона, sharp его не читает. На macOS выручает
// системная утилита sips: переводим такой файл в JPEG и продолжаем как обычно.
async function heicToJpeg(buffer) {
  if (process.platform !== 'darwin') throw new Error('HEIC: нужен macOS (sips) или загрузите фото в JPEG')
  const dir = await mkdtemp(path.join(os.tmpdir(), 'mondi-heic-'))
  try {
    const src = path.join(dir, 'in.heic')
    const out = path.join(dir, 'out.jpg')
    await writeFile(src, buffer)
    await promisify(execFile)('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '90', src, '--out', out])
    return await readFile(out)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

const makeThumb = (source, name) => sharp(source).resize({ width: THUMB_WIDTH, withoutEnlargement: true }).webp({ quality: 70 }).toFile(path.join(THUMB_DIR, name))

const toWebp = (buffer) =>
  // rotate() без аргументов применяет поворот из EXIF (фото с телефона)
  sharp(buffer)
    .rotate()
    .resize({ width: WIDTH, withoutEnlargement: true })
    .webp({ quality: QUALITY })
    .toBuffer({ resolveWithObject: true })

const hex = (n) => Math.round(n).toString(16).padStart(2, '0')

async function main() {
  await mkdir(THUMB_DIR, { recursive: true })
  await mkdir(path.dirname(MANIFEST), { recursive: true })

  const menu = await loadMenu()
  await writeFile(SNAPSHOT, JSON.stringify(menu) + '\n')
  const files = [...new Set(menu.flatMap((c) => c.records.map((r) => r.image)).filter(Boolean))]
  console.log(`Категорий: ${menu.length}, блюд: ${menu.reduce((n, c) => n + c.records.length, 0)}, фото: ${files.length}`)

  let previous = {}
  try {
    previous = JSON.parse(await readFile(MANIFEST, 'utf8'))
  } catch {
    /* первого запуска ещё не было */
  }

  const manifest = {}
  const stats = { made: 0, skipped: 0, failed: 0, before: 0, after: 0 }
  const queue = [...files]

  const worker = async () => {
    for (let file = queue.shift(); file; file = queue.shift()) {
      const name = outName(file)
      const target = path.join(OUT_DIR, name)
      try {
        if (previous[file] && (await exists(target))) {
          if (!(await exists(path.join(THUMB_DIR, name)))) await makeThumb(target, name)
          manifest[file] = previous[file]
          stats.skipped += 1
          continue
        }
        const original = await download(file)
        const { data, info } = await toWebp(original).catch(async () => toWebp(await heicToJpeg(original)))
        await writeFile(target, data)
        await makeThumb(data, name)
        // Средний цвет фото — им закрашиваем место под картинку, пока она грузится.
        const { dominant } = await sharp(data).stats()
        manifest[file] = {
          src: `/photos/${name}`,
          w: info.width,
          h: info.height,
          c: `#${hex(dominant.r)}${hex(dominant.g)}${hex(dominant.b)}`,
        }
        stats.made += 1
        stats.before += original.length
        stats.after += data.length
        console.log(`  ✓ ${file}  ${mb(original.length)} → ${(data.length / 1024).toFixed(0)} КБ`)
      } catch (err) {
        stats.failed += 1
        console.warn(`  ✗ ${file}: ${err.message} — на сайте останется оригинал`)
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))

  // Убираем копии блюд, которых в меню больше нет.
  const keep = new Set(Object.values(manifest).map((p) => path.basename(p.src)))
  for (const dir of [OUT_DIR, THUMB_DIR]) {
    for (const entry of await readdir(dir)) {
      if (entry.endsWith('.webp') && !keep.has(entry)) await rm(path.join(dir, entry))
    }
  }

  const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)))
  await writeFile(MANIFEST, JSON.stringify(sorted, null, 1) + '\n')

  console.log(
    `\nГотово: новых ${stats.made}, уже были ${stats.skipped}, не удалось ${stats.failed}.` +
      (stats.made ? ` Скачано ${mb(stats.before)}, после сжатия ${mb(stats.after)}.` : ''),
  )
  if (stats.failed) process.exitCode = 1
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
