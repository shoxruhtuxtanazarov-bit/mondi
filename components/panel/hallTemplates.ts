import { KINDS, TABLE_PRESETS, type Floor, type ItemKind, type PlanItem, type Walls } from '@/lib/plan'

/** Готовая расстановка: зал не начинается с пустого пола. Размеры в сантиметрах. */
export type TemplateKey = 'empty' | 'cafe' | 'terrace' | 'banquet' | 'kitchen'
type Raw = Omit<PlanItem, 'id' | 'key'>
export type Template = { width: number; length: number; floor: Floor; walls: Walls; wall_color: string | null; is_public: boolean; items: Raw[] }

const it = (kind: ItemKind, x: number, y: number, extra: Partial<Raw> = {}): Raw => ({
  kind, x, y, width: KINDS[kind].width, depth: KINDS[kind].depth, rotation: 0, label: null, seats: null, shape: null, is_bookable: true, style: null, color: null, bare: false, ...extra,
})
const table = (preset: string, label: string, x: number, y: number, extra: Partial<Raw> = {}) => {
  const p = TABLE_PRESETS.find((t) => t.key === preset)!
  return it('table', x, y, { width: p.width, depth: p.depth, seats: p.seats, shape: p.shape, label, ...extra })
}

export const TEMPLATE_LIST: TemplateKey[] = ['empty', 'cafe', 'terrace', 'banquet', 'kitchen']
export const TEMPLATES: Record<TemplateKey, Template> = {
  empty: { width: 1000, length: 700, floor: 'wood', walls: 'full', wall_color: null, is_public: true, items: [] },
  cafe: {
    width: 1000, length: 700, floor: 'parquet', walls: 'full', wall_color: null, is_public: true,
    items: [
      it('door', 500, 700, { rotation: 180, style: 'double', width: 160 }),
      it('window', 230, 0), it('window', 520, 0), it('window', 810, 0),
      it('carpet', 700, 230, { style: 'round', width: 300, depth: 300 }),
      table('t4', '1', 200, 200), table('t4', '2', 440, 200), table('t4', '3', 200, 450), table('t4', '4', 440, 450),
      table('r4', '5', 700, 230, { style: 'marble' }), table('t2', '6', 900, 150), table('t2', '7', 900, 330),
      it('reception', 300, 640, { rotation: 180 }),
      it('bar', 790, 610, { rotation: 180, width: 320 }),
      it('shelf', 790, 675, { rotation: 180, width: 320 }),
      it('plant', 50, 50, { style: 'palm' }), it('plant', 950, 50), it('plant', 610, 650, { style: 'flowers' }),
      it('lamp', 50, 640), it('lamp', 700, 230, { style: 'pendant' }),
    ],
  },
  terrace: {
    width: 1200, length: 600, floor: 'wood', walls: 'low', wall_color: null, is_public: true,
    items: [
      table('r4', '1', 180, 170, { color: 'green' }), table('r4', '2', 480, 170, { color: 'green' }), table('r4', '3', 780, 170, { color: 'green' }), table('r4', '4', 1050, 170, { color: 'green' }),
      table('t2', '5', 180, 440, { color: 'green' }), table('t2', '6', 420, 440, { color: 'green' }), table('t6', '7', 760, 440, { color: 'green' }),
      it('sofa', 1090, 470, { rotation: 180, color: 'beige' }),
      it('fence', 330, 300, { style: 'planter', width: 260 }), it('fence', 630, 300, { style: 'planter', width: 260 }), it('fence', 930, 300, { style: 'planter', width: 260 }),
      it('plant', 50, 50, { style: 'tree', width: 80, depth: 80 }), it('plant', 1150, 50, { style: 'tree', width: 80, depth: 80 }), it('plant', 50, 550, { style: 'flowers' }),
      it('lamp', 330, 60), it('lamp', 630, 60), it('lamp', 930, 60),
    ],
  },
  banquet: {
    width: 1200, length: 800, floor: 'parquet', walls: 'full', wall_color: 'beige', is_public: true,
    items: [
      it('stage', 600, 110, { width: 400, depth: 200 }),
      it('door', 600, 800, { rotation: 180, style: 'double', width: 180 }),
      it('window', 0, 250, { rotation: 270 }), it('window', 0, 550, { rotation: 270 }), it('window', 1200, 250, { rotation: 90 }), it('window', 1200, 550, { rotation: 90 }),
      it('carpet', 600, 500, { width: 500, depth: 300, style: 'classic' }),
      table('t8', '1', 250, 360, { style: 'white' }), table('t8', '2', 600, 400, { style: 'white' }), table('t8', '3', 950, 360, { style: 'white' }),
      table('t8', '4', 250, 620, { style: 'white' }), table('t8', '5', 600, 660, { style: 'white' }), table('t8', '6', 950, 620, { style: 'white' }),
      it('tv', 1120, 60), it('plant', 60, 60, { style: 'palm' }), it('plant', 60, 740, { style: 'flowers' }), it('plant', 1140, 740, { style: 'flowers' }),
      it('lamp', 250, 490, { style: 'pendant' }), it('lamp', 950, 490, { style: 'pendant' }),
    ],
  },
  kitchen: {
    width: 600, length: 400, floor: 'tile', walls: 'full', wall_color: 'gray', is_public: false,
    items: [
      it('door', 600, 300, { rotation: 90 }),
      it('appliance', 60, 45, { style: 'fridge' }), it('appliance', 170, 45, { style: 'stove', width: 120 }), it('appliance', 300, 45, { style: 'stove', width: 120 }), it('appliance', 430, 45, { style: 'sink', width: 120 }),
      it('appliance', 300, 220, { style: 'worktop', width: 300 }),
      it('shelf', 45, 250, { rotation: 270, width: 200 }),
      it('appliance', 150, 355, { rotation: 180, style: 'coffee', width: 160 }),
      it('zone', 470, 320, { width: 220, depth: 130, label: 'Выдача', color: 'orange' }),
    ],
  },
}
