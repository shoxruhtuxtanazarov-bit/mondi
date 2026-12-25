// Сцена, из которой make-cup.mjs делает кадры для первого экрана. Выполняется в браузере.
// Та же чашка, что раньше считалась на телефоне гостя, но здесь можно не экономить на качестве.
import * as THREE from 'three'

const { lerp, clamp, smoothstep } = THREE.MathUtils
const COFFEE_Y = 1.06
const COFFEE_R = 1.0

/* ---------- геометрия ---------- */

const v2 = (list) => list.map(([x, y]) => new THREE.Vector2(x, y))
const spline = (list, n) => new THREE.SplineCurve(v2(list)).getPoints(n)

const OUTER = [[0.5, 0.07], [0.62, 0.12], [0.8, 0.29], [0.93, 0.54], [1.01, 0.84], [1.05, 1.1], [1.065, 1.22]]

/** Радиус наружной стенки на заданной высоте — чтобы логотип и ручка лежали точно на чашке. */
const outerPoints = spline(OUTER, 160)
const radiusAt = (y) => outerPoints.reduce((best, p) => (Math.abs(p.y - y) < Math.abs(best.y - y) ? p : best)).x

function buildCup() {
  const profile = [
    ...v2([[0, 0.03], [0.44, 0.03], [0.46, 0], [0.5, 0], [0.515, 0.02], [0.5, 0.07]]),
    ...spline(OUTER, 60).slice(1),
    // скруглённый край и внутренняя стенка
    ...v2([[1.06, 1.238], [1.045, 1.248], [1.028, 1.244], [1.017, 1.228]]),
    ...spline([[1.012, 1.2], [0.99, 1.0], [0.95, 0.8], [0.84, 0.48], [0.6, 0.22], [0, 0.14]], 40),
  ]
  return new THREE.LatheGeometry(profile, 128)
}

function buildSaucer() {
  const profile = [
    ...v2([[0, -0.02], [0.62, -0.02], [0.64, -0.07], [0.72, -0.07], [0.75, -0.01]]),
    ...spline([[0.8, 0.0], [1.15, 0.05], [1.5, 0.15], [1.74, 0.245]], 24),
    ...v2([[1.765, 0.262], [1.765, 0.28], [1.745, 0.288]]),
    ...spline([[1.72, 0.282], [1.48, 0.2], [1.12, 0.1], [0.82, 0.052], [0.64, 0.045]], 24),
    ...v2([[0.6, 0.03], [0.56, 0.012], [0, 0.012]]),
  ]
  return new THREE.LatheGeometry(profile, 128)
}

/** Ручка-«ушко»: труба овального сечения, утолщённая у стенки. */
function buildHandle() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(radiusAt(1.0) - 0.012, 1.0, 0),
    new THREE.Vector3(1.24, 1.07, 0),
    new THREE.Vector3(1.48, 0.98, 0),
    new THREE.Vector3(1.53, 0.76, 0),
    new THREE.Vector3(1.38, 0.54, 0),
    new THREE.Vector3(1.14, 0.43, 0),
    new THREE.Vector3(radiusAt(0.38) - 0.03, 0.38, 0),
  ])
  const geometry = new THREE.TubeGeometry(curve, 90, 0.075, 24, false)
  const pos = geometry.attributes.position
  const uv = geometry.attributes.uv
  const center = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    const t = uv.getX(i)
    curve.getPointAt(t, center)
    const flare = 1 + 0.75 * Math.pow(Math.abs(t - 0.5) * 2, 8)
    pos.setXYZ(i, center.x + (pos.getX(i) - center.x) * flare * 0.82, center.y + (pos.getY(i) - center.y) * flare * 0.82, (pos.getZ(i) - center.z) * flare * 1.35)
  }
  geometry.computeVertexNormals()
  return geometry
}

/** Кусочек стенки чашки, на который «напечатан» логотип. */
function buildDecal() {
  const y0 = 0.46
  const y1 = 0.92
  const points = outerPoints.filter((p) => p.y >= y0 && p.y <= y1).map((p) => new THREE.Vector2(p.x + 0.0035, p.y))
  let height = 0
  for (let i = 1; i < points.length; i++) height += points[i].distanceTo(points[i - 1])
  const arc = (height * (923 / 324)) / radiusAt((y0 + y1) / 2)
  return new THREE.LatheGeometry(points, 64, -arc / 2, arc)
}

/** Кофейное зерно: выпуклая спинка, плоская сторона и S-образная бороздка. */
function buildBean() {
  const geometry = new THREE.SphereGeometry(1, 72, 64)
  geometry.rotateZ(Math.PI / 2)
  const pos = geometry.attributes.position
  const colors = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    let y = pos.getY(i)
    const z = pos.getZ(i)
    const flat = y > 0
    y *= flat ? 0.34 : 0.6
    let shade = 1
    if (flat) {
      const d = Math.abs(z - 0.07 * Math.sin(x * 2.8))
      const groove = Math.exp(-Math.pow(d / 0.075, 2)) * clamp(1.15 - x * x, 0, 1)
      y -= groove * 0.2
      shade = 1 + groove * 0.5 - Math.exp(-Math.pow((d - 0.13) / 0.06, 2)) * 0.28
    }
    const wrinkle = Math.sin(x * 9 + z * 5) * Math.sin(z * 11 - x * 3) * 0.008
    pos.setXYZ(i, x * (1 + wrinkle), y + wrinkle, z * 0.72 * (1 + wrinkle))
    colors.set([shade, shade * 0.98, shade * 0.95], i * 3)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

/** Чайная ложка: тонкая лента переменной ширины с вогнутым черпаком. */
function buildSpoon() {
  const geometry = new THREE.PlaneGeometry(1, 1, 24, 260)
  const pos = geometry.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) * 2 // −1…1 поперёк
    const t = pos.getY(i) + 0.5 // 0 — носик, 1 — конец ручки
    const bowl = t < 0.3 ? Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.15) / 0.15, 2))) : 0
    const handle = smoothstep(t, 0.255, 0.31) * (0.05 + 0.065 * smoothstep(t, 0.55, 0.97)) * Math.sqrt(clamp((1 - t) / 0.05, 0, 1))
    const width = Math.max(bowl * 0.235, handle)
    const depth = bowl * (1 - u * u) * 0.1
    const arch = t > 0.27 ? Math.sin(((t - 0.27) / 0.73) * Math.PI) * 0.07 + (t - 0.27) * 0.1 : 0
    const crown = t > 0.3 ? (1 - u * u) * 0.018 : 0
    pos.setXYZ(i, u * width, arch - depth + crown, t * 2.35)
  }
  geometry.computeVertexNormals()
  return geometry
}


/* ---------- свет и материалы ---------- */

const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
renderer.setClearColor(0, 0)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.02
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
document.body.append(renderer.domElement)

function makeEnvironment() {
  const room = new THREE.Scene()
  room.background = new THREE.Color('#3f97ab')
  const lamp = (color, intensity, position, rotation, scale) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide, toneMapped: false }))
    mesh.position.set(...position)
    mesh.rotation.set(...rotation)
    mesh.scale.set(...scale)
    room.add(mesh)
  }
  lamp('#fff8ec', 3.2, [0, 6, 0], [Math.PI / 2, 0, 0], [9, 6, 1])
  lamp('#ffffff', 4.2, [-6, 2, 3], [0, Math.PI / 2, 0], [2.2, 6, 1])
  lamp('#d6f5ff', 1.8, [6, 1.5, 1], [0, -Math.PI / 2, 0], [1.6, 7, 1])
  lamp('#ffe2bd', 0.9, [0, -5, 2], [-Math.PI / 2, 0, 0], [10, 6, 1])
  return new THREE.PMREMGenerator(renderer).fromScene(room, 0, 0.1, 100).texture
}
const environment = makeEnvironment()

function makeScene() {
  const scene = new THREE.Scene()
  scene.environment = environment
  scene.add(new THREE.AmbientLight('#ffffff', 0.25))
  const sun = new THREE.DirectionalLight('#fff3e2', 2.1)
  sun.position.set(-4, 7, 4.5)
  sun.castShadow = true
  sun.shadow.mapSize.set(4096, 4096)
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.03
  sun.shadow.radius = 9
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 })
  scene.add(sun)
  return scene
}

const load = async (url) => {
  const tex = await new THREE.TextureLoader().loadAsync(url)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 16
  return tex
}

/** Рисует с двойным запасом и отдаёт PNG: уменьшит его уже sharp. */
function shoot(scene, camera, w, h) {
  renderer.setPixelRatio(1)
  renderer.setSize(w * 2, h * 2, false)
  renderer.render(scene, camera)
  return renderer.domElement.toDataURL('image/png')
}

/* ---------- чашка ---------- */

// Кадр — квадрат VIEW × VIEW единиц, центр кофе стоит в точке (0.5, 0.46) кадра.
// Эти же числа записаны в components/home/Cup.tsx и в .cup (app/globals.css).
export const VIEW = 3.8
const CENTER_Y = -0.15
const DISTANCE = 9

const cupScene = makeScene()
const [logo, latte] = await Promise.all([load('/public/logo-teal.png'), load('/public/latte.webp')])
const porcelain = new THREE.MeshPhysicalMaterial({ color: '#f6f4ef', roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.85 })
const rig = new THREE.Group()
const body = new THREE.Group()
rig.add(body)
cupScene.add(rig)
const add = (geometry, material, shadow = true) => {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = mesh.receiveShadow = shadow
  body.add(mesh)
  return mesh
}
add(buildSaucer(), porcelain).position.y = -0.06
add(buildCup(), porcelain)
add(buildHandle(), porcelain)
add(buildDecal(), new THREE.MeshPhysicalMaterial({ map: logo, transparent: true, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.06, polygonOffset: true, polygonOffsetFactor: -2 }), false)
const coffee = add(new THREE.CircleGeometry(COFFEE_R, 128), new THREE.MeshPhysicalMaterial({ map: latte, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.3, envMapIntensity: 0.5 }))
coffee.castShadow = false
coffee.position.y = COFFEE_Y
coffee.rotation.x = -Math.PI / 2
const spoon = add(buildSpoon(), new THREE.MeshStandardMaterial({ color: '#dfe3e4', metalness: 1, roughness: 0.16, side: THREE.DoubleSide, envMapIntensity: 1.25 }))
spoon.position.set(-1.12, 0.27, 1.3)
spoon.rotation.set(-0.03, 1.5, 0)
spoon.scale.setScalar(0.94)

function frustum(size, centerY) {
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60)
  camera.position.z = DISTANCE
  const k = camera.near / DISTANCE
  camera.updateProjectionMatrix = () => {}
  camera.projectionMatrix.makePerspective((-size / 2) * k, (size / 2) * k, (centerY + size / 2) * k, (centerY - size / 2) * k, camera.near, camera.far)
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  return camera
}

/** tilt 0 — чашка стоит боком к зрителю, 1 — видна ровно сверху. */
function pose(tilt) {
  const rx = lerp(0.5, Math.PI / 2, tilt)
  rig.rotation.x = rx
  rig.position.set(0, -Math.cos(rx) * COFFEE_Y, -Math.sin(rx) * COFFEE_Y)
  body.rotation.y = lerp(0.1, 0, tilt)
}

window.cup = (tilt, px) => {
  pose(tilt)
  return shoot(cupScene, frustum(VIEW, CENTER_Y), px, px)
}
/** Поверхность кофе крупно: ею закрывается экран, когда чашка «наезжает» на зрителя. */
window.coffee = (px) => {
  pose(1)
  return shoot(cupScene, frustum(COFFEE_R * 2, 0), px, px)
}

/* ---------- зёрна ---------- */

const beanScene = makeScene()
const bean = new THREE.Mesh(buildBean(), new THREE.MeshPhysicalMaterial({ vertexColors: true, color: '#6b3a1c', roughness: 0.46, clearcoat: 0.35, clearcoatRoughness: 0.35, envMapIntensity: 0.9 }))
beanScene.add(bean)
window.bean = (rotation, px) => {
  bean.rotation.set(...rotation)
  return shoot(beanScene, frustum(2.3, 0), px, px)
}

/* ---------- пар ---------- */

window.steam = (time, w, h) => {
  const scene = new THREE.Scene()
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { uTime: { value: time }, uAlpha: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
    uniform float uTime; uniform float uAlpha; varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
    }
    float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
    void main() {
      vec2 p = vUv;
      p.x += (fbm(vec2(p.y * 2.0 - uTime * 0.16, uTime * 0.05)) - 0.5) * 0.55 * p.y;
      float n = fbm(vec2(p.x * 4.2, p.y * 2.1 - uTime * 0.3));
      float wisps = smoothstep(0.42, 0.82, n);
      float side = smoothstep(0.5, 0.08, abs(p.x - 0.5));
      float vert = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.3, vUv.y);
      gl_FragColor = vec4(1.0, 1.0, 1.0, wisps * side * vert * uAlpha);
    }`,
  })))
  return shoot(scene, new THREE.Camera(), w, h)
}
window.ready = true
