/**
 * Зал в 3D. Чистый three.js без React: эту часть сайт и панель подгружают только там, где показывают зал.
 * Метр сцены — метр зала. X — вправо, Z — «вниз» по плану, Y — вверх.
 * Кадр рисуется по требованию; пока зал на экране, тихо идут «живые» мелочи: листья качаются, свечи дрожат.
 */
import {
  AlwaysStencilFunc, BoxGeometry, Color, DirectionalLight, Float32BufferAttribute, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, NeutralToneMapping, Object3D, PCFSoftShadowMap, PerspectiveCamera, Plane,
  PlaneGeometry, PMREMGenerator, PointLight, Raycaster, ReplaceStencilOp, Scene, Sprite, SpriteMaterial, Vector2, Vector3, WebGLRenderer,
  type Material, type Texture,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { COLORS, isRound, isTable, KINDS, type Hall, type PlanItem } from '@/lib/plan'
import { createMaterials, createModels, FLOOR_ROUGH, FLOOR_SIZE, floorTexture, M, tint, WALL_H, WALL_T, type Handle, type TableLook } from './models'

const TILT = 0.92
const FOV = 32
const LOW_WALL = 0.45

export type { Handle, TableLook }
export type Look = { selected?: string | null; busy?: ReadonlySet<string>; pale?: ReadonlySet<string>; seated?: ReadonlySet<string>; soon?: ReadonlySet<string>; edit?: boolean }
export type Hit = { key: string; handle?: Handle }
export type HallScene = ReturnType<typeof createHallScene>
type Entry = { sig: string; look: TableLook; group: Group; item: PlanItem; born: number; bump: number; lift: number; liftTo: number; edge: number; sway: Object3D[]; sprites: Sprite[]; phase: number }

const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** Доля пути за кадр, не зависящая от частоты экрана. */
const ease = (rate: number, dt: number) => 1 - Math.pow(1 - rate, dt / 16.7)
/** Появление «с пружинкой»: чуть больше нужного и обратно. */
const spring = (p: number) => 1 + 2.70158 * Math.pow(p - 1, 3) + 1.70158 * Math.pow(p - 1, 2)

/**
 * still — без анимаций (так просит система гостя): всё встаёт на место сразу.
 * calm — для слабых устройств (планшет в кафе): нет постоянного движения, а чёткость сама снижается, если кадры не успевают.
 * idle — пока гость не тронул зал, он медленно покачивается, показывая, что его можно вращать.
 */
export function createHallScene(canvas: HTMLCanvasElement, { still = false, idle = false, calm = false }: { still?: boolean; idle?: boolean; calm?: boolean } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, stencil: true, powerPreference: 'low-power' })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  // Нейтральная обработка яркости: блики не выгорают в белое, а цвета мебели и пола остаются своими.
  renderer.toneMapping = NeutralToneMapping
  const scene = new Scene()
  // Мягкий свет «комнаты» со всех сторон: без него металл и глянец выглядят плоскими. Считается один раз.
  const bake = new PMREMGenerator(renderer)
  const studio = new RoomEnvironment()
  const envMap = bake.fromScene(studio, 0.04).texture
  scene.environment = envMap
  bake.dispose()
  studio.traverse((o) => {
    const mesh = o as Mesh
    mesh.geometry?.dispose()
    ;(mesh.material as Material | undefined)?.dispose()
  })
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 400)
  // Основной свет даёт форму и тени, небо подсвечивает тёмные стороны, контровой отделяет мебель от пола. Вечером к ним добавляется тёплый свет ламп.
  const sky = new HemisphereLight('#ffffff', '#c9b8a3', 1)
  const sun = new DirectionalLight('#fff1dc', 2.1)
  const rim = new DirectionalLight('#cfe9ff', 0.35)
  const warm = new PointLight('#ffb36b', 0, 0, 1.4)
  sun.castShadow = true
  // На телефоне тени вдвое легче: разницы на маленьком экране не видно.
  const shadowSize = Math.min(window.innerWidth, window.innerHeight) < 700 ? 1024 : 2048
  sun.shadow.mapSize.set(shadowSize, shadowSize)
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.03
  sun.shadow.radius = 6
  scene.add(sky, sun, sun.target, rim, rim.target, warm)
  const room = new Group()
  const things = new Group()
  const overlay = new Group()
  scene.add(room, things, overlay)

  const mats = createMaterials()
  const models = createModels(mats)

  /** Убирает предмет со сцены. Общие материалы и текстуры живут до её закрытия. */
  const drop = (root: Object3D) => {
    root.traverse((o) => {
      const mesh = o as Mesh
      if (mesh.geometry && !(o as Sprite).isSprite) mesh.geometry.dispose()
      for (const material of [mesh.material].flat() as Array<(Material & { map?: Texture | null }) | undefined>) {
        if (!material || mats.owns(material)) continue
        if (material.map && !mats.owns(material.map)) material.map.dispose()
        material.dispose()
      }
    })
    root.removeFromParent()
  }

  /* ---------- день и вечер ---------- */

  const DAY = { sky: new Color('#ffffff'), ground: new Color('#c9b8a3'), sun: new Color('#fff1dc') }
  const NIGHT = { sky: new Color('#8ea4d8'), ground: new Color('#3b3444'), sun: new Color('#a9bcff') }
  let night = 0
  let nightTo = 0
  let warmPower = 20
  function light(flicker: number) {
    sky.color.lerpColors(DAY.sky, NIGHT.sky, night)
    sky.groundColor.lerpColors(DAY.ground, NIGHT.ground, night)
    sky.intensity = mix(1, 0.34, night)
    sun.color.lerpColors(DAY.sun, NIGHT.sun, night)
    sun.intensity = mix(2.1, 0.5, night)
    rim.intensity = mix(0.35, 0.2, night)
    warm.intensity = warmPower * night * flicker
    scene.environmentIntensity = mix(0.4, 0.13, night)
    mats.setNight(night, flicker)
  }
  light(1)

  /* ---------- комната ---------- */

  let hall: Hall | null = null
  let roomSig = ''
  // h — высота сейчас, full — обычная высота этой стены.
  const walls: Array<{ mesh: Mesh; nx: number; nz: number; h: number; full: number }> = []
  function buildRoom(next: Hall) {
    ;[...room.children].forEach(drop)
    walls.length = 0
    const w = next.width * M
    const l = next.length * M
    const map = mats.tex(`floor|${next.floor}`, () => floorTexture(next.floor))
    map.repeat.set(w / FLOOR_SIZE[next.floor], l / FLOOR_SIZE[next.floor])
    const floor = new Mesh(new PlaneGeometry(w, l).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map, roughness: FLOOR_ROUGH[next.floor], stencilWrite: true, stencilFunc: AlwaysStencilFunc, stencilRef: 1, stencilZPass: ReplaceStencilOp }))
    floor.position.set(w / 2, 0, l / 2)
    floor.receiveShadow = true
    // Плита под полом и мягкая тень: зал выглядит макетом, стоящим на столе.
    const out = next.walls === 'none' ? 0.06 : WALL_T
    const base = new Mesh(new BoxGeometry(w + 2 * out, 0.16, l + 2 * out), mats.solid('#cdbfae', 0.9))
    base.position.set(w / 2, -0.081, l / 2)
    const shade = new Mesh(new PlaneGeometry(w * 1.5 + 3, l * 1.5 + 3).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: models.shade(), transparent: true, depthWrite: false }))
    shade.position.set(w / 2, -0.17, l / 2)
    shade.raycast = () => {}
    room.add(shade, base, floor)
    if (next.walls !== 'none') {
      const full = next.walls === 'low' ? LOW_WALL : WALL_H
      const paint = next.wall_color && COLORS[next.wall_color] ? tint(COLORS[next.wall_color], next.wall_color === 'white' || next.wall_color === 'beige' ? 0 : 0.28) : '#f4ede3'
      const plaster = mats.solid(paint, 0.95, { vertexColors: true })
      // Срез стены сверху темнее: видно, что стену «срезали», чтобы заглянуть в зал.
      const wall = (len: number, turn: boolean, x: number, z: number, nx: number, nz: number) => {
        const shape = new BoxGeometry(turn ? WALL_T : len, 1, turn ? len : WALL_T).translate(0, 0.5, 0)
        // Верхняя грань — вершины 8…11 коробки.
        shape.setAttribute('color', new Float32BufferAttribute(Array.from({ length: 24 }, (_, i) => (i >= 8 && i < 12 ? [0.62, 0.56, 0.48] : [1, 1, 1])).flat(), 3))
        const mesh = new Mesh(shape, plaster)
        mesh.position.set(x, 0, z)
        mesh.scale.y = full
        mesh.castShadow = mesh.receiveShadow = true
        walls.push({ mesh, nx, nz, h: full, full })
        room.add(mesh)
      }
      wall(w + 2 * WALL_T, false, w / 2, -WALL_T / 2, 0, -1)
      wall(w + 2 * WALL_T, false, w / 2, l + WALL_T / 2, 0, 1)
      wall(l, true, -WALL_T / 2, l / 2, -1, 0)
      wall(l, true, w + WALL_T / 2, l / 2, 1, 0)
    }
    const r = Math.hypot(w, l) / 2 + 1.5
    sun.position.set(w / 2 - r * 0.55, r * 1.5, l / 2 - r * 0.4)
    sun.target.position.set(w / 2, 0, l / 2)
    rim.position.set(w / 2 + r, r * 0.8, l / 2 + r * 0.7)
    rim.target.position.set(w / 2, 0, l / 2)
    warm.position.set(w / 2, 2.6, l / 2)
    warmPower = 6 + r * r * 0.3
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.1, far: r * 4 })
    sun.shadow.camera.updateProjectionMatrix()
  }

  /* ---------- предметы ---------- */

  const entries = new Map<string, Entry>()
  const leaving: Array<{ group: Group; at: number }> = []
  let look: Look = {}
  const lookOf = (item: PlanItem): TableLook => (!isTable(item) || look.edit ? 'free' : look.selected === item.key ? 'selected' : look.seated?.has(item.key) ? 'seated' : look.soon?.has(item.key) ? 'soon' : look.busy?.has(item.key) ? 'busy' : look.pale?.has(item.key) ? 'pale' : 'free')
  /** На какой стене комнаты стоит дверь или окно: 0 — дальняя, 1 — ближняя, 2 — левая, 3 — правая; −1 — ни на какой. */
  const edgeOf = (item: PlanItem, h: Hall) => (item.kind !== 'door' && item.kind !== 'window' ? -1 : [item.y, h.length - item.y, item.x, h.width - item.x].findIndex((gap) => gap <= 14))
  /** В какую сторону от окна лежит зал: туда падает свет. */
  const sideOf = (item: PlanItem, h: Hall) => {
    const turn = (-item.rotation * Math.PI) / 180
    return Math.sin(turn) * (h.width / 2 - item.x) + Math.cos(turn) * (h.length / 2 - item.y) >= 0 ? 1 : -1
  }

  function buildOverlay() {
    ;[...overlay.children].forEach(drop)
    const item = hall?.items.find((x) => x.key === look.selected)
    if (!item) return
    const w = item.width * M
    const d = item.depth * M
    const g = new Group()
    g.position.set(item.x * M, 0, item.y * M)
    g.rotation.y = -item.rotation * (Math.PI / 180)
    const glow = mats.flat('#ef7d1a', 0.9)
    const lay = (shape: Mesh['geometry'], material: Material, y: number) => {
      const mesh = new Mesh(shape, material)
      mesh.position.y = y
      mesh.renderOrder = 3
      return mesh
    }
    if (!look.edit || isRound(item)) {
      const r = isTable(item) ? Math.max(w, isRound(item) ? w : d) / 2 + 0.5 : w / 2 + 0.1
      const ring = lay(models.flat.ring(r, r + 0.07, 56), glow, 0.014)
      // Кольцо под выбранным столом «дышит».
      ring.userData.pulse = !look.edit
      g.add(ring)
      if (!look.edit) g.add(lay(models.flat.disc(r, 56), mats.flat('#ffb672', 0.28), 0.012))
    } else {
      const pad = 0.08
      for (const [fw, fd, x, z] of [[w + 2 * pad + 0.05, 0.05, 0, -d / 2 - pad], [w + 2 * pad + 0.05, 0.05, 0, d / 2 + pad], [0.05, d + 2 * pad, -w / 2 - pad, 0], [0.05, d + 2 * pad, w / 2 + pad, 0]]) {
        const edge = lay(models.flat.slab(fw, fd), glow, 0.014)
        edge.position.x = x
        edge.position.z = z
        g.add(edge)
      }
    }
    if (look.edit) {
      const spec = KINDS[item.kind]
      const h = spec.height * M + 0.06
      const grip = (kind: Handle, x: number, z: number) => {
        const s = new Sprite(new SpriteMaterial({ map: models.handle(kind), depthTest: false }))
        s.position.set(x, h, z)
        s.renderOrder = 20
        s.userData.handle = kind
        g.add(s)
      }
      grip('size', w / 2, spec.stretch === 'both' && !isRound(item) ? d / 2 : 0)
      if (!isRound(item)) grip('rotate', 0, -d / 2 - 0.45)
    }
    overlay.add(g)
  }

  function set(next: Hall, nextLook: Look = {}) {
    const t = performance.now()
    const first = !hall
    const sig = [next.width, next.length, next.floor, next.walls, next.wall_color].join('|')
    if (sig !== roomSig) {
      buildRoom(next)
      roomSig = sig
    }
    if (first && !still) {
      // Камера подлетает к залу: начинает выше, дальше и чуть сбоку.
      now.az = goal.az - 0.7
      now.pol = Math.max(0.0001, goal.pol * 0.45)
      now.zoom = 0.7
      intro = true
      swayFrom = t + 1400
    }
    hall = next
    look = nextLook
    const seen = new Set<string>()
    for (const item of next.items) {
      seen.add(item.key)
      const style = lookOf(item)
      const itemSig = [item.kind, item.width, item.depth, item.seats, item.shape, item.label, item.style, item.color, item.bare, style, item.kind === 'window' ? sideOf(item, next) : 0].join('|')
      let entry = entries.get(item.key)
      if (!entry || entry.sig !== itemSig) {
        const group = models.build(item, style, sideOf(item, next))
        group.userData.key = item.key
        const sway: Object3D[] = []
        const sprites: Sprite[] = []
        group.traverse((o) => (o.userData.sway ? sway.push(o) : o.userData.badge ? sprites.push(o as Sprite) : 0))
        // Новый предмет «вырастает» из пола; при первом показе зал заполняется волной от дальнего угла.
        const flatKind = KINDS[item.kind].height === 0 || item.kind === 'wall'
        const born = entry || still ? -1 : t + (first ? 250 + ((item.x / next.width + item.y / next.length) / 2) * (flatKind ? 250 : 650) : 0)
        if (born >= 0) group.scale.setScalar(0.001)
        // Стол выбрали — он слегка подпрыгивает.
        const bump = entry && !still && style === 'selected' && entry.look !== 'selected' ? t : -1
        if (entry) {
          group.position.y = entry.group.position.y
          drop(entry.group)
        }
        things.add(group)
        entry = { sig: itemSig, look: style, group, item, born, bump, lift: entry?.lift ?? 0, liftTo: entry?.liftTo ?? 0, edge: -1, sway, sprites, phase: (item.x * 0.013 + item.y * 0.007) % 6.28 }
        entries.set(item.key, entry)
      }
      entry.item = item
      entry.edge = edgeOf(item, next)
      entry.group.position.x = item.x * M
      entry.group.position.z = item.y * M
      entry.group.rotation.y = -item.rotation * (Math.PI / 180)
    }
    for (const [key, entry] of entries) {
      if (seen.has(key)) continue
      // Удалённый предмет быстро сжимается и исчезает.
      if (still) drop(entry.group)
      else leaving.push({ group: entry.group, at: t })
      entries.delete(key)
    }
    buildOverlay()
    renderer.shadowMap.needsUpdate = true
    invalidate()
  }

  /* ---------- камера ---------- */

  const now = { az: -0.5, pol: TILT, zoom: 1, x: 0, z: 0 }
  const goal = { ...now }
  let intro = false
  // Пока гость не тронул зал, он медленно покачивается вокруг этого угла.
  let touched = !idle || still
  let swayFrom = 0
  let swayBase = goal.az
  let dist = 10
  let pxPerM = 40
  const dir = new Vector3()
  const corner = new Vector3()

  function place(dt: number) {
    if (!hall) return false
    const w = hall.width * M
    const l = hall.length * M
    const width = canvas.clientWidth || 1
    const height = canvas.clientHeight || 1
    camera.aspect = width / height
    const tx = w / 2 + now.x
    const tz = l / 2 + now.z
    dir.set(Math.sin(now.pol) * Math.sin(now.az), Math.cos(now.pol), Math.sin(now.pol) * Math.cos(now.az))
    camera.up.set(-Math.cos(now.pol) * Math.sin(now.az), Math.sin(now.pol), -Math.cos(now.pol) * Math.cos(now.az))
    // Сначала ставим камеру в метре от цели, чтобы узнать её оси, потом отодвигаем, пока зал не поместится целиком.
    camera.position.set(w / 2 + dir.x, dir.y, l / 2 + dir.z)
    camera.lookAt(w / 2, 0, l / 2)
    camera.updateMatrixWorld()
    const tanV = Math.tan((FOV * Math.PI) / 360) * 0.95
    const tanH = tanV * camera.aspect
    let need = 1
    for (const x of [-WALL_T, w + WALL_T]) {
      for (const z of [-WALL_T, l + WALL_T]) {
        // Запас по высоте — на торшеры и сцену: они выше стен.
        for (const y of [0, WALL_H + 0.5]) {
          corner.set(x, y, z).applyMatrix4(camera.matrixWorldInverse)
          need = Math.max(need, corner.z + 1 + Math.abs(corner.x) / tanH, corner.z + 1 + Math.abs(corner.y) / tanV)
        }
      }
    }
    dist = need / now.zoom
    camera.position.set(tx + dir.x * dist, dir.y * dist, tz + dir.z * dist)
    camera.lookAt(tx, 0, tz)
    camera.near = Math.max(0.1, dist / 50)
    camera.far = dist * 4 + 100
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    pxPerM = height / 2 / (Math.tan((FOV * Math.PI) / 360) * dist)
    // Ближние к зрителю стены плавно опускаются, иначе они закрывают столы.
    let moving = false
    for (const wall of walls) {
      const to = wall.full > LOW_WALL && now.pol > 0.12 && wall.nx * dir.x + wall.nz * dir.z > 0.02 ? 0.1 : wall.full
      if (wall.h === to) continue
      wall.h = still || Math.abs(to - wall.h) < 0.01 ? to : mix(wall.h, to, ease(0.2, dt))
      wall.mesh.scale.y = wall.h
      moving = true
    }
    return moving
  }

  /* ---------- кадр ---------- */

  let frame = 0
  let closed = false
  let awake = true
  let last = 0
  let skip = false
  let wallsMoved = false
  function invalidate() {
    if (!frame && !closed) frame = requestAnimationFrame(render)
  }
  function render(t: number) {
    frame = 0
    if (!hall) return
    const dt = Math.min(64, last ? t - last : 16.7)
    last = t
    let moving = false
    // Камера теней не меняет: пересчитываем их, только когда сдвинулись сами предметы или стены.
    let shadows = false

    if (!touched && !intro && goal.pol > 0.3 && t > swayFrom) goal.az = swayBase + Math.sin((t - swayFrom) * 0.00035) * 0.16
    const rate = ease(intro ? 0.055 : 0.16, dt)
    let far = false
    for (const k of ['az', 'pol', 'zoom', 'x', 'z'] as const) {
      const gap = goal[k] - now[k]
      if (still || Math.abs(gap) < 0.0015) now[k] = goal[k]
      else {
        now[k] += gap * rate
        far = true
      }
    }
    if (!far) intro = false
    // Покачивание — не «движение»: ради него тени не пересчитываются и кадры идут реже.
    if (far && (touched || intro)) moving = true
    const walled = place(dt)
    if (walled) moving = true
    // На слабом устройстве тень стены пересчитываем один раз, когда стена уже встала на место.
    if (calm ? wallsMoved && !walled : walled) shadows = true
    wallsMoved = walled

    if (night !== nightTo) {
      night = still || Math.abs(nightTo - night) < 0.01 ? nightTo : mix(night, nightTo, ease(0.07, dt))
      moving = true
    }
    light(still ? 1 : 1 + Math.sin(t * 0.013) * 0.05 + Math.sin(t * 0.031) * 0.04)

    for (const entry of entries.values()) {
      let scale = 1
      if (entry.born >= 0) {
        const p = (t - entry.born) / 460
        if (p >= 1) entry.born = -1
        else {
          scale = p <= 0 ? 0.001 : Math.max(0.001, spring(p))
          moving = shadows = true
        }
      }
      if (entry.bump >= 0) {
        const p = (t - entry.bump) / 380
        if (p >= 1) entry.bump = -1
        else {
          scale *= 1 + Math.sin(p * Math.PI) * 0.07
          moving = shadows = true
        }
      }
      if (entry.lift !== entry.liftTo) {
        entry.lift = Math.abs(entry.liftTo - entry.lift) < 0.004 ? entry.liftTo : mix(entry.lift, entry.liftTo, ease(0.25, dt))
        moving = shadows = true
      }
      // Дверь и окно опускаются вместе со своей стеной.
      const wall = walls[entry.edge]
      entry.group.scale.set(scale, scale * (wall ? Math.max(0.08, wall.h / wall.full) : 1), scale)
      entry.group.position.y = entry.lift
      if (!still && !calm) {
        for (const leaf of entry.sway) {
          leaf.rotation.z = Math.sin(t * 0.0011 + entry.phase) * 0.035
          leaf.rotation.x = Math.cos(t * 0.0009 + entry.phase) * 0.025
        }
      }
      // Номера не должны становиться нечитаемо мелкими на телефоне.
      for (const s of entry.sprites) {
        const h = s.userData.small ? Math.min(0.42, Math.max(0.26, 17 / pxPerM)) : Math.min(1.1, Math.max(0.44, 24 / pxPerM))
        s.scale.set(h * s.userData.badge, h, 1)
      }
    }
    for (let i = leaving.length - 1; i >= 0; i--) {
      const p = (t - leaving[i].at) / 180
      if (p >= 1) {
        drop(leaving[i].group)
        leaving.splice(i, 1)
      } else leaving[i].group.scale.setScalar(Math.max(0.001, 1 - p * p))
      moving = shadows = true
    }
    overlay.traverse((o) => {
      if (o.userData.handle) o.scale.setScalar(Math.max(0.2, 30 / pxPerM))
      else if (o.userData.pulse && !still) o.scale.setScalar(1 + Math.sin(t * 0.0045) * 0.035)
    })

    if (shadows) renderer.shadowMap.needsUpdate = true
    if (calm) adapt(t, moving)
    renderer.render(scene, camera)
    if (moving) invalidate()
    else if (!still && !calm && awake && !closed) {
      // Спокойная жизнь зала идёт через кадр: глазу хватает, а батарея целее.
      skip = !skip
      frame = requestAnimationFrame(skip ? (again) => ((frame = 0), (last = again), invalidate()) : render)
    }
  }

  /* Кадры не успевают — рисуем мельче и растягиваем: плавный поворот важнее идеальной резкости. */
  let sharp = calm ? 1.25 : 2
  let ran = 0
  let slow = 0
  function adapt(t: number, moving: boolean) {
    const gap = t - ran
    ran = moving ? t : 0
    if (!moving || gap > 400) return
    slow = gap > 30 ? slow + 1 : Math.max(0, slow - 1)
    if (slow < 8 || sharp <= 0.8) return
    slow = 0
    sharp = Math.max(0.8, Math.min(sharp, window.devicePixelRatio || 1) * 0.8)
    resize()
  }

  function resize() {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2, sharp))
    renderer.setSize(w, h, false)
    invalidate()
  }

  /* ---------- что под пальцем ---------- */

  const ray = new Raycaster()
  const ndc = new Vector2()
  const plane = new Plane(new Vector3(0, 1, 0), 0)
  const spot = new Vector3()
  const aim = (cx: number, cy: number) => {
    const box = canvas.getBoundingClientRect()
    ndc.set(((cx - box.left) / box.width) * 2 - 1, -((cy - box.top) / box.height) * 2 + 1)
    ray.setFromCamera(ndc, camera)
    ray.camera = camera
  }
  const keyOf = (o: Object3D | null): string | null => (o ? ((o.userData.key as string) ?? keyOf(o.parent)) : null)
  /** Гость взялся за зал: дальше он управляет им сам. */
  const touch = () => {
    if (touched) return
    touched = true
    goal.az = now.az
  }

  /** Предмет или ручка под точкой экрана. ok отбирает, что можно выбрать. near — сколько пикселей прощаем промах по столу. */
  function pick(cx: number, cy: number, ok?: (item: PlanItem) => boolean, near = 0): Hit | null {
    aim(cx, cy)
    const grip = ray.intersectObjects(overlay.children, true).find((h) => h.object.userData.handle)
    if (grip && look.selected) return { key: look.selected, handle: grip.object.userData.handle as Handle }
    for (const hit of ray.intersectObjects(things.children, true)) {
      const key = keyOf(hit.object)
      const entry = key ? entries.get(key) : null
      if (entry && (!ok || ok(entry.item))) return { key: entry.item.key }
    }
    if (!near) return null
    const box = canvas.getBoundingClientRect()
    let best: Hit | null = null
    let bestGap = near
    for (const { item } of entries.values()) {
      if (!isTable(item) || (ok && !ok(item))) continue
      spot.set(item.x * M, 0.75, item.y * M).project(camera)
      const gap = Math.hypot(((spot.x + 1) / 2) * box.width + box.left - cx, ((1 - spot.y) / 2) * box.height + box.top - cy)
      if (gap < bestGap) {
        best = { key: item.key }
        bestGap = gap
      }
    }
    return best
  }

  /** Точка экрана → точка зала в сантиметрах на заданной высоте. */
  function point(cx: number, cy: number, heightCm = 0): [number, number] | null {
    aim(cx, cy)
    plane.constant = -heightCm * M
    return ray.ray.intersectPlane(plane, spot) ? [spot.x / M, spot.z / M] : null
  }

  return {
    set,
    resize,
    pick,
    point,
    /** Сверху или под углом. */
    view(mode: 'top' | '3d') {
      goal.pol = mode === 'top' ? 0.0001 : TILT
      goal.az = mode === 'top' ? Math.round(now.az / (Math.PI / 2)) * (Math.PI / 2) : Math.abs(Math.sin(goal.az)) < 0.2 && Math.cos(goal.az) > 0 ? goal.az - 0.5 : goal.az
      if (mode === 'top') goal.az = Math.round(goal.az / (2 * Math.PI)) * 2 * Math.PI
      swayBase = goal.az
      invalidate()
    },
    /** Поворот зала пальцем: dx, dy — сдвиг в пикселях. tilt разрешает менять и наклон. */
    orbit(dx: number, dy: number, tilt = false) {
      touch()
      intro = false
      goal.az = now.az = now.az - dx * 0.008
      if (tilt) goal.pol = now.pol = Math.min(1.25, Math.max(0.0001, now.pol - dy * 0.006))
      invalidate()
    },
    pan(dx: number, dy: number) {
      if (!hall) return
      touch()
      const c = Math.cos(now.az)
      const s = Math.sin(now.az)
      const k = 1 / pxPerM / Math.max(0.3, Math.cos(now.pol))
      goal.x = now.x = Math.max(-hall.width * M * 0.5, Math.min(hall.width * M * 0.5, now.x - (dx * c) / pxPerM - dy * s * k))
      goal.z = now.z = Math.max(-hall.length * M * 0.5, Math.min(hall.length * M * 0.5, now.z + (dx * s) / pxPerM - dy * c * k))
      invalidate()
    },
    zoom(factor: number) {
      touch()
      goal.zoom = Math.min(5, Math.max(1, goal.zoom * factor))
      if (goal.zoom === 1) goal.x = goal.z = 0
      invalidate()
    },
    get zoomed() {
      return goal.zoom > 1.01
    },
    /** Вечерний свет: лампы и свечи загораются, зал темнеет. */
    night(on: boolean) {
      nightTo = on ? 1 : 0
      invalidate()
    },
    /** Приподнять предмет: стол под мышью гостя или предмет, который тащат в конструкторе. */
    raise(key: string | null, by = 0.06) {
      for (const [k, entry] of entries) entry.liftTo = k === key ? by : 0
      invalidate()
    },
    /** Гость выбрал стол: зал перестаёт покачиваться сам. */
    touch,
    /** Зал ушёл с экрана — «живые» мелочи замирают и не тратят батарею. */
    awake(on: boolean) {
      awake = on
      if (on) invalidate()
    },
    /** Все анимации закончились: для проверок. */
    get settled() {
      return !intro && night === nightTo && leaving.length === 0 && [...entries.values()].every((e) => e.born < 0 && e.bump < 0 && e.lift === e.liftTo)
    },
    /** Нагрузка последнего кадра: для проверок. */
    stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }),
    dispose() {
      closed = true
      cancelAnimationFrame(frame)
      ;[room, things, overlay].forEach((g) => [...g.children].forEach(drop))
      leaving.forEach((x) => drop(x.group))
      mats.dispose()
      envMap.dispose()
      renderer.dispose()
    },
  }
}
