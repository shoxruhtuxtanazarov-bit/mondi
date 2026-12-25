'use client'

import { useEffect, useRef, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import type { ThemeId, Toy, ToyKind } from '@/lib/season'
import { useSeason } from './season'
import './seasonDecor.css'

/**
 * Живые украшения темы. Всё нарисовано в SVG и движется обычным CSS (поворот, сдвиг, прозрачность):
 * ни картинок, ни 3D, ни скриптов в кадре. Украшения не ловят нажатия и скрыты от экранных читалок.
 */

type Charm = 'bulb' | 'star' | 'moon' | 'heart' | 'flower' | 'leaf' | 'flag' | 'icicle' | 'sun'
const CHARMS: Record<Charm, ReactNode> = {
  bulb: (
    <>
      <rect x="9.5" y="1" width="5" height="5" rx="1.2" fill="#35474e" />
      <path d="M12 5c4 0 6.5 3.8 6.5 8.2S15.8 22 12 22s-6.5-4.4-6.5-8.8S8 5 12 5z" />
      <path d="M9.2 9.5c-1.2 1.4-1.6 3.2-1.3 5" fill="none" stroke="#fff" strokeOpacity="0.7" strokeWidth="1.4" strokeLinecap="round" />
    </>
  ),
  star: <path d="M12 1.5l2.9 6.6 7.1.7-5.4 4.8 1.6 7-6.2-3.7-6.2 3.7 1.6-7L2 8.8l7.1-.7z" />,
  moon: <path d="M15.5 2.5a9.5 9.5 0 1 0 6 16.8A8.3 8.3 0 0 1 15.5 2.5z" />,
  heart: <path d="M12 21.5C5.5 16.8 2 13.3 2 8.9 2 5.9 4.3 3.5 7.2 3.5c1.9 0 3.7 1 4.8 2.7 1.1-1.7 2.9-2.7 4.8-2.7C19.7 3.5 22 5.9 22 8.9c0 4.4-3.5 7.9-10 12.6z" />,
  flower: (
    <>
      {[0, 72, 144, 216, 288].map((a) => (
        <ellipse key={a} cx="12" cy="6" rx="3.6" ry="5" transform={`rotate(${a} 12 12)`} />
      ))}
      <circle cx="12" cy="12" r="2.6" fill="#ffd166" />
    </>
  ),
  leaf: <path d="M12 1.5c1.2 2.6 3 3.4 5.5 3-.4 2.6.6 4.2 3 5-2 1.6-2.6 3.4-1.8 5.6-2.5-.5-4.3.3-5.5 2.3V22h-2.4v-4.6c-1.2-2-3-2.8-5.5-2.3.8-2.2.2-4-1.8-5.6 2.4-.8 3.4-2.4 3-5 2.5.4 4.3-.4 5.5-3z" />,
  flag: <path d="M3 2h18l-9 19z" />,
  icicle: <path d="M7 0h10c-.6 7-2.6 15-5 23C9.6 15 7.6 7 7 0z" />,
  sun: <circle cx="12" cy="12" r="7" />,
}

type Trim = { charm: Charm[]; colors: string[]; kind: 'lights' | 'hang' | 'stiff'; lengths: number[] }
const TRIMS: Partial<Record<ThemeId, Trim>> = {
  new_year: { charm: ['bulb'], colors: ['#ffd166', '#ff6b6b', '#5ad1ff', '#7be495', '#ffb672'], kind: 'lights', lengths: [5, 9, 6, 11, 7] },
  winter: { charm: ['icicle'], colors: ['#eaf6ff', '#d6ecfb'], kind: 'stiff', lengths: [0] },
  spring: { charm: ['flower'], colors: ['#ffb0c4', '#ffffff', '#ffd0dc'], kind: 'hang', lengths: [8, 16, 11, 20, 6] },
  women_day: { charm: ['flower', 'heart'], colors: ['#ff8fbd', '#ffd08a', '#ffffff'], kind: 'hang', lengths: [9, 17, 12, 21, 7] },
  navruz: { charm: ['flower', 'leaf'], colors: ['#ffd15c', '#7fd36a', '#ffffff'], kind: 'hang', lengths: [8, 15, 10, 19, 6] },
  autumn: { charm: ['leaf'], colors: ['#f2a03d', '#d9652b', '#ffc46b'], kind: 'hang', lengths: [10, 20, 13, 24, 8] },
  valentine: { charm: ['heart'], colors: ['#ff5d8a', '#ffa3ba', '#ffffff'], kind: 'hang', lengths: [9, 18, 12, 22, 7] },
  independence: { charm: ['flag'], colors: ['#0a9bd6', '#ffffff', '#1eaf5c'], kind: 'hang', lengths: [3] },
  ramadan: { charm: ['star', 'moon', 'star'], colors: ['#ffd166', '#ffe9a8'], kind: 'hang', lengths: [10, 22, 14, 26, 8] },
  eid: { charm: ['star', 'moon', 'star'], colors: ['#ffd166', '#ffe9a8'], kind: 'hang', lengths: [10, 22, 14, 26, 8] },
}
const TRIM_COUNT = 17

/** Подвески под шапкой сайта: гирлянда на Новый год, сосульки зимой, цветы весной, флажки, звёзды. Видны на всех страницах. */
export function HeaderTrim({ theme }: { theme?: ThemeId }) {
  const { season } = useSeason()
  const trim = TRIMS[theme ?? season.theme]
  if (!trim) return null
  return (
    <span className="trim" data-kind={trim.kind} aria-hidden="true">
      {Array.from({ length: TRIM_COUNT }, (_, i) => {
        const style = {
          '--x': `${(3 + (i * 94) / (TRIM_COUNT - 1)).toFixed(2)}%`,
          '--len': `${trim.lengths[i % trim.lengths.length]}px`,
          '--d': `${(-(i * 0.37) % 3).toFixed(2)}s`,
          '--b': `${(-(i % 3) * 0.8).toFixed(1)}s`,
          '--t': `${(3.2 + ((i * 7) % 5) * 0.35).toFixed(2)}s`,
          '--c': trim.colors[i % trim.colors.length],
          '--s': `${(trim.kind === 'stiff' ? 0.75 + ((i * 5) % 4) * 0.14 : 1).toFixed(2)}`,
        } as CSSProperties
        return (
          <i key={i} style={style}>
            <svg viewBox="0 0 24 24" fill="currentColor">{CHARMS[trim.charm[i % trim.charm.length]]}</svg>
          </i>
        )
      })}
    </span>
  )
}

/* ---------- сцена на первом экране ---------- */

const css = (vars: Record<string, string | number>) => vars as CSSProperties

/** Шар на нитке. */
function Bauble({ x, len, size, color, delay }: { x: string; len: number; size: number; color: string; delay: number }) {
  return (
    <span className="decor-hang" style={css({ '--x': x, '--len': `${len}px`, '--d': `${delay}s`, '--t': `${4.2 + delay}s` })}>
      <svg width={size} height={size * 1.16} viewBox="0 0 50 58">
        <rect x="20" y="0" width="10" height="9" rx="2" fill="#e9c46a" />
        <circle cx="25" cy="33" r="24" fill={color} />
        <path d="M5 26c10 6 30 6 40 0M3 36c12 7 32 7 44 0" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="2" />
        <ellipse cx="16" cy="22" rx="6" ry="9" fill="#fff" opacity="0.38" transform="rotate(-28 16 22)" />
      </svg>
    </span>
  )
}

/** Фонарь на нитке: стекло светится и мягко мерцает. */
function Lantern({ x, len, size, delay }: { x: string; len: number; size: number; delay: number }) {
  return (
    <span className="decor-hang" style={css({ '--x': x, '--len': `${len}px`, '--d': `${delay}s`, '--t': `${4.8 + delay}s` })}>
      <svg width={size} height={size * 1.7} viewBox="0 0 40 68">
        <path d="M16 0h8v6h-8z" fill="#c99a2e" />
        <path d="M9 8h22l4 8H5z" fill="#e9c46a" />
        <path className="decor-glow" d="M7 16h26l3 30H4z" fill="#ffd98a" />
        <path d="M7 16h26l3 30H4zM20 16v30M12 16l-3 30M28 16l3 30" fill="none" stroke="#8a6412" strokeWidth="1.6" />
        <path d="M4 46h32l-5 9H9z" fill="#e9c46a" />
        <path d="M18 55h4v13h-4z" fill="#c99a2e" />
      </svg>
    </span>
  )
}

/** Ветка из правого верхнего угла: весной в цветах, осенью в листьях. Качается вся ветка, цветы «дышат» по очереди. */
function Branch({ kind, colors }: { kind: 'bloom' | 'leaf'; colors: string[] }) {
  const spots: Array<[number, number, number]> = [
    [352, 92, 1], [300, 76, 0.85], [262, 124, 1.1], [214, 104, 0.8], [176, 160, 1], [128, 150, 0.9], [96, 204, 1.05], [318, 150, 0.75], [232, 186, 0.8], [150, 226, 0.7],
  ]
  return (
    <svg className="decor-branch" width="440" height="300" viewBox="0 0 440 300">
      <path d="M440 44C372 60 320 78 262 118s-98 62-170 92" fill="none" stroke="#4a2f1d" strokeWidth="7" strokeLinecap="round" />
      <path d="M332 80c-6 26-8 46-12 72M262 118c-14 22-22 44-30 70M210 150c-22 6-44 6-68 0M176 160c-10 24-18 44-26 66M300 96c-2-12-2-22 2-34" fill="none" stroke="#4a2f1d" strokeWidth="4" strokeLinecap="round" />
      {spots.map(([x, y, s], i) => (
        <g key={i} transform={`translate(${x} ${y}) scale(${s})`}>
          <g className="decor-bloom" style={css({ '--d': `${-(i * 0.53).toFixed(2)}s` })} fill={colors[i % colors.length]}>
            {kind === 'bloom' ? (
              <>
                {[0, 72, 144, 216, 288].map((a) => (
                  <ellipse key={a} cx="0" cy="-11" rx="7.5" ry="10.5" transform={`rotate(${a})`} />
                ))}
                <circle r="5" fill="#ffd166" />
              </>
            ) : (
              <path transform={`rotate(${i * 47}) scale(1.5) translate(-12 -12)`} d="M12 1.5c1.2 2.6 3 3.4 5.5 3-.4 2.6.6 4.2 3 5-2 1.6-2.6 3.4-1.8 5.6-2.5-.5-4.3.3-5.5 2.3V22h-2.4v-4.6c-1.2-2-3-2.8-5.5-2.3.8-2.2.2-4-1.8-5.6 2.4-.8 3.4-2.4 3-5 2.5.4 4.3-.4 5.5-3z" />
            )}
          </g>
        </g>
      ))}
    </svg>
  )
}

/** Сугроб по нижнему краю первого экрана. */
const Drift = () => (
  <svg className="decor-drift" viewBox="0 0 1440 120" preserveAspectRatio="none">
    <path d="M0 120V76c110-34 250-44 390-20s250 30 410 4 300-44 440-18c90 16 150 26 200 20v58z" fill="#fff" opacity="0.55" />
    <path d="M0 120V96c200-30 420-12 640-6s480-28 800-6v36z" fill="#fff" />
  </svg>
)

/** Шарик-сердце на ниточке. */
function Balloon({ x, y, size, color, delay }: { x: string; y: string; size: number; color: string; delay: number }) {
  return (
    <span className="decor-float" style={css({ left: x, top: y, '--d': `${delay}s`, '--t': `${5 + delay}s` })}>
      <svg width={size} height={size * 2} viewBox="0 0 60 120">
        <path d="M30 56c2 14-8 22-2 36s2 20-2 28" fill="none" stroke="#fff" strokeOpacity="0.6" strokeWidth="1.5" />
        <path d="M30 56C10 42 2 31 2 19 2 9.6 9 3 17.5 3 22.6 3 27.2 5.6 30 10c2.8-4.4 7.4-7 12.5-7C51 3 58 9.6 58 19c0 12-8 23-28 37z" fill={color} />
        <ellipse cx="18" cy="17" rx="5" ry="8" fill="#fff" opacity="0.4" transform="rotate(-30 18 17)" />
      </svg>
    </span>
  )
}

/** Салют: лучи расходятся из точки и гаснут. */
function Firework({ x, y, color, delay }: { x: string; y: string; color: string; delay: number }) {
  return (
    <span className="decor-boom" style={css({ left: x, top: y, '--c': color, '--d': `${delay}s` })}>
      {Array.from({ length: 12 }, (_, i) => (
        <i key={i} style={css({ '--a': `${i * 30}deg` })} />
      ))}
    </span>
  )
}

/* ---------- игрушки, которые ставит админ ---------- */

type ToySpec = {
  /** Размер рисунка: ширина и высота его поля. */
  box: [number, number]
  /** Цвет, если админ не выбрал свой. */
  color: string
  /** Как игрушка движется: висит на нитке и качается, кружится, мерцает, покачивается или стоит. */
  motion: 'hang' | 'spin' | 'twinkle' | 'bob' | 'tilt' | 'still'
  draw: (color: string) => ReactNode
}
const GOLD = '#e9c46a'
const INK = '#35474e'
export const TOYS: Record<ToyKind, ToySpec> = {
  bauble: {
    box: [60, 60], color: '#e63946', motion: 'hang',
    draw: (c) => (
      <>
        <rect x="25" y="1" width="10" height="9" rx="2" fill={GOLD} />
        <circle cx="30" cy="34" r="24" fill={c} />
        <path d="M8 28c11 6 33 6 44 0M7 39c12 7 34 7 46 0" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="2" />
        <ellipse cx="21" cy="24" rx="6" ry="9" fill="#fff" opacity="0.38" transform="rotate(-28 21 24)" />
      </>
    ),
  },
  bell: {
    box: [60, 62], color: '#ffd166', motion: 'hang',
    draw: (c) => (
      <>
        <circle cx="30" cy="6" r="4" fill="none" stroke="#c99a2e" strokeWidth="2.6" />
        <circle cx="30" cy="54" r="5.5" fill="#c99a2e" />
        <path d="M30 9c-12 0-17 10-17 22 0 7-3 11-8 15h50c-5-4-8-8-8-15 0-12-5-22-17-22z" fill={c} />
        <path d="M5 46h50v3.500H5z" fill="#c99a2e" />
        <path d="M22 16c-3 4-4.500 9-4.500 15" fill="none" stroke="#fff" strokeOpacity="0.6" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M30 12c-5-7-13-8-13-3s7 5 13 3zm0 0c5-7 13-8 13-3s-7 5-13 3z" fill="#e63946" />
      </>
    ),
  },
  lantern: {
    box: [40, 68], color: '#ffd98a', motion: 'hang',
    draw: (c) => (
      <>
        <path d="M16 0h8v6h-8z" fill="#c99a2e" />
        <path d="M9 8h22l4 8H5z" fill={GOLD} />
        <path className="decor-glow" d="M7 16h26l3 30H4z" fill={c} />
        <path d="M7 16h26l3 30H4zM20 16v30M12 16l-3 30M28 16l3 30" fill="none" stroke="#8a6412" strokeWidth="1.6" />
        <path d="M4 46h32l-5 9H9z" fill={GOLD} />
        <path d="M18 55h4v13h-4z" fill="#c99a2e" />
      </>
    ),
  },
  star: {
    box: [60, 60], color: '#ffd166', motion: 'twinkle',
    draw: (c) => (
      <>
        <path d="M30 3l7.500 18 19.500 2-15 13 4.500 20L30 45.500 13.500 56 18 36 3 23l19.500-2z" fill={c} />
        <path d="M30 12l4.500 12 12 1.500-9 8" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  snowflake: {
    box: [60, 60], color: '#ffffff', motion: 'spin',
    draw: (c) => (
      <g transform="translate(30 30)" fill="none" stroke={c} strokeWidth="3" strokeLinecap="round">
        {[0, 60, 120, 180, 240, 300].map((a) => (
          <path key={a} transform={`rotate(${a})`} d="M0 0V-27M0-12l-7-7M0-12l7-7M0-21l-5-5M0-21l5-5" />
        ))}
      </g>
    ),
  },
  gift: {
    box: [60, 60], color: '#e63946', motion: 'still',
    draw: (c) => (
      <>
        <rect x="7" y="25" width="46" height="32" rx="3" fill={c} />
        <rect x="7" y="25" width="46" height="7" fill="#000" opacity="0.14" />
        <rect x="3" y="15" width="54" height="12" rx="3" fill={c} />
        <rect x="26" y="15" width="8" height="42" fill="#ffd166" />
        <path d="M30 15c-4-11-17-13-18-5s10 7 18 5zm0 0c4-11 17-13 18-5s-10 7-18 5z" fill="#ffd166" />
        <rect x="10" y="18" width="12" height="3" rx="1.5" fill="#fff" opacity="0.35" />
      </>
    ),
  },
  tree: {
    box: [60, 78], color: '#1f9d6b', motion: 'still',
    draw: (c) => (
      <>
        <rect x="25" y="64" width="10" height="13" rx="2" fill="#7a4a21" />
        <path d="M30 8l16 21h-8l12 17H40l14 20H6l14-20H10l12-17h-8z" fill={c} />
        <path d="M30 8l16 21h-8l12 17H40l14 20H30z" fill="#000" opacity="0.12" />
        <path d="M20 29h20l-4 3.500H24zM15 46h30l-5 3.500H20z" fill="#fff" opacity="0.75" />
        {[[24, 39, '#ffd166'], [38, 54, '#ff6b6b'], [21, 58, '#5ad1ff'], [35, 36, '#ff8fbd'], [30, 50, '#ffffff']].map(([x, y, fill]) => (
          <circle key={`${x}${y}`} cx={x} cy={y} r="2.800" fill={fill as string} />
        ))}
        <path d="M30 0l2.300 4.900 5.300.6-3.900 3.700 1 5.300L30 11.900l-4.700 2.600 1-5.300-3.900-3.700 5.300-.6z" fill="#ffd166" />
      </>
    ),
  },
  snowman: {
    box: [60, 78], color: '#e63946', motion: 'tilt',
    draw: (c) => (
      <>
        <circle cx="30" cy="56" r="20" fill="#fff" />
        <circle cx="30" cy="27" r="13.5" fill="#fff" />
        <path d="M30 76a20 20 0 0 0 18.500-27.500A23 23 0 0 1 17 71.200 20 20 0 0 0 30 76z" fill="#cfe3f0" opacity="0.7" />
        <rect x="20" y="4" width="20" height="12" rx="2" fill={INK} />
        <rect x="14" y="14" width="32" height="4.5" rx="2.200" fill={INK} />
        <circle cx="25.5" cy="25" r="1.900" fill={INK} />
        <circle cx="34.5" cy="25" r="1.900" fill={INK} />
        <path d="M30 28l11 3-11 2.400z" fill="#f28c28" />
        <path d="M18.500 36c7.500 4 15.500 4 23 0v5.500c-7.500 4-15.500 4-23 0z" fill={c} />
        <path d="M36 41l3.500 13-5.500 1-2.500-13z" fill={c} />
        <circle cx="29" cy="52" r="2" fill={INK} />
        <circle cx="29" cy="61" r="2" fill={INK} />
      </>
    ),
  },
  candy: {
    box: [46, 78], color: '#e63946', motion: 'tilt',
    draw: (c) => (
      <>
        <path d="M14 72V24a12 12 0 0 1 24 0v5" fill="none" stroke="#fff" strokeWidth="10" strokeLinecap="round" />
        <path d="M14 66V24a12 12 0 0 1 24 0v2" fill="none" stroke={c} strokeWidth="10" strokeDasharray="7 9" />
      </>
    ),
  },
  heart: {
    box: [60, 56], color: '#ff5d8a', motion: 'bob',
    draw: (c) => (
      <>
        <path d="M30 54C10 40 2 30 2 18 2 9 9 3 17.500 3 22.600 3 27.200 5.600 30 10c2.800-4.400 7.400-7 12.500-7C51 3 58 9 58 18c0 12-8 22-28 36z" fill={c} />
        <ellipse cx="17" cy="17" rx="5" ry="8" fill="#fff" opacity="0.4" transform="rotate(-30 17 17)" />
      </>
    ),
  },
  balloon: {
    box: [50, 100], color: '#5ad1ff', motion: 'bob',
    draw: (c) => (
      <>
        <path d="M25 59c3 12-6 18-1 30s1 8-1 10" fill="none" stroke="#fff" strokeOpacity="0.65" strokeWidth="1.5" />
        <ellipse cx="25" cy="28" rx="22" ry="27" fill={c} />
        <path d="M21 54l4 6 4-6z" fill={c} />
        <ellipse cx="16" cy="18" rx="5" ry="9" fill="#fff" opacity="0.4" transform="rotate(-24 16 18)" />
      </>
    ),
  },
  flower: {
    box: [60, 60], color: '#ffb0c4', motion: 'tilt',
    draw: (c) => (
      <g transform="translate(30 30)">
        {[0, 72, 144, 216, 288].map((a) => (
          <ellipse key={a} cx="0" cy="-15" rx="10" ry="14" transform={`rotate(${a})`} fill={c} />
        ))}
        <circle r="7.5" fill="#ffd166" />
      </g>
    ),
  },
  moon: {
    box: [60, 60], color: '#ffd98a', motion: 'bob',
    draw: (c) => <path d="M38.500 6.500A23.500 23.500 0 1 0 53.500 48 20.500 20.500 0 0 1 38.500 6.500z" fill={c} />,
  },
}

/** Захват игрушки в панели: админ двигает её по первому экрану. */
export type ToyEdit = { picked: number | null; onDown: (index: number, e: ReactPointerEvent<HTMLElement>) => void }

/** Одна игрушка. Положение — проценты первого экрана; у висящей это точка, до которой она свисает с верхнего края. */
export function ToyView({ toy, index = 0, edit }: { toy: Toy; index?: number; edit?: ToyEdit }) {
  const spec = TOYS[toy.kind]
  const [w, h] = spec.box
  const grab = edit ? { 'data-toy': index, onPointerDown: (e: ReactPointerEvent<HTMLElement>) => edit.onDown(index, e) } : {}
  const state = `${edit ? ' is-edit' : ''}${edit?.picked === index ? ' is-picked' : ''}`
  const style = css({ '--x': `${toy.x}%`, '--y': `${toy.y}%`, '--n': toy.size, '--d': `${-((index * 0.83) % 5).toFixed(2)}s`, '--t': `${(4.2 + ((index * 7) % 5) * 0.4).toFixed(2)}s` })
  const art = (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ aspectRatio: `${w} / ${h}` }}>
      {spec.draw(toy.color ?? spec.color)}
    </svg>
  )
  if (spec.motion === 'hang') {
    return (
      <span className={`toy toy--hang${state}`} style={style}>
        <span className="toy__grab" {...grab}>{art}</span>
      </span>
    )
  }
  return (
    <span className={`toy toy--free${state}`} style={style}>
      <span className="toy__grab" data-motion={spec.motion} {...grab}>{art}</span>
    </span>
  )
}

/**
 * Игрушки, которые поставил админ. Лежат поверх чашки и под текстом — и на сайте, и в окне панели.
 * В панели их задают явно и там же двигают (edit).
 */
export function HeroToys({ toys: given, edit }: { toys?: Toy[]; edit?: ToyEdit }) {
  const { season } = useSeason()
  const toys = given ?? season.toys
  if (!toys.length) return null
  return (
    <div className="decor decor--toys" aria-hidden="true">
      {toys.map((toy, i) => (
        <ToyView key={i} toy={toy} index={i} edit={edit} />
      ))}
    </div>
  )
}

/** Украшения первого экрана: своя сцена у каждой темы. В панели тему задают явно — это предпросмотр. */
export function HeroDecor({ theme: forced }: { theme?: ThemeId }) {
  const { season, canMove } = useSeason()
  const theme = forced ?? season.theme
  const ref = useRef<HTMLDivElement>(null)
  // Мышь двигается по экрану — украшения слегка сдвигаются за ней. На телефоне и при выключенных анимациях этого нет.
  useEffect(() => {
    const el = ref.current
    if (!el || forced || !canMove || !matchMedia('(hover: hover)').matches) return
    let frame = 0
    let x = 0
    let y = 0
    const move = (e: PointerEvent) => {
      x = (e.clientX / innerWidth) * 2 - 1
      y = (e.clientY / innerHeight) * 2 - 1
      if (frame || scrollY > innerHeight) return
      frame = requestAnimationFrame(() => {
        frame = 0
        el.style.setProperty('--mx', x.toFixed(3))
        el.style.setProperty('--my', y.toFixed(3))
      })
    }
    addEventListener('pointermove', move, { passive: true })
    return () => {
      removeEventListener('pointermove', move)
      cancelAnimationFrame(frame)
    }
  }, [forced, canMove, theme])
  if (theme === 'default') return null
  return (
    <div className="decor" data-scene={theme} aria-hidden="true" ref={ref}>
      {theme === 'new_year' && (
        <>
          <Bauble x="86%" len={128} size={46} color="#e63946" delay={0} />
          <Bauble x="91.5%" len={206} size={56} color="#ffd166" delay={0.7} />
          <Bauble x="96.5%" len={150} size={40} color="#5ad1ff" delay={1.3} />
          <Bauble x="2.8%" len={118} size={38} color="#ffd166" delay={0.4} />
          <Drift />
        </>
      )}
      {theme === 'winter' && (
        <>
          {[['88%', '16%', 150, 0], ['3%', '58%', 110, 4]].map(([x, y, size, d]) => (
            <svg key={x} className="decor-frost" style={css({ left: x, top: y, '--d': `${-d}s` })} width={size} height={size} viewBox="-50 -50 100 100" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round">
              {[0, 60, 120, 180, 240, 300].map((a) => (
                <path key={a} transform={`rotate(${a})`} d="M0 0V-44M0-18l-10-10M0-18l10-10M0-32l-8-8M0-32l8-8" />
              ))}
            </svg>
          ))}
          <Drift />
        </>
      )}
      {(theme === 'spring' || theme === 'women_day' || theme === 'navruz') && (
        <Branch kind="bloom" colors={theme === 'navruz' ? ['#ffffff', '#ffe9a8', '#ffd0dc'] : theme === 'women_day' ? ['#ff9cc5', '#ffd0e4', '#ffffff'] : ['#ffc2d1', '#ffffff', '#ffb0c4']} />
      )}
      {theme === 'autumn' && <Branch kind="leaf" colors={['#f2a03d', '#e2702c', '#ffc46b', '#c9541f']} />}
      {theme === 'summer' && (
        <svg className="decor-sun" width="460" height="460" viewBox="-230 -230 460 460">
          <g className="decor-rays" fill="#ffd98a">
            {Array.from({ length: 14 }, (_, i) => (
              <path key={i} transform={`rotate(${(i * 360) / 14})`} d="M-9-118L0-222 9-118z" opacity={i % 2 ? 0.55 : 0.85} />
            ))}
          </g>
          <circle r="104" fill="#ffe3a3" opacity="0.5" />
          <circle r="84" fill="#ffd166" />
        </svg>
      )}
      {theme === 'valentine' && (
        <>
          <Balloon x="88%" y="14%" size={58} color="#ff5d8a" delay={0} />
          <Balloon x="94%" y="30%" size={42} color="#ffa3ba" delay={1.2} />
          <Balloon x="2%" y="52%" size={40} color="#ff7aa0" delay={0.6} />
        </>
      )}
      {(theme === 'ramadan' || theme === 'eid') && (
        <>
          <svg className="decor-moon" width="150" height="150" viewBox="0 0 24 24">
            <path d="M15.5 2.5a9.5 9.5 0 1 0 6 16.8A8.3 8.3 0 0 1 15.5 2.5z" fill="#ffd98a" />
          </svg>
          <Lantern x="93%" len={150} size={40} delay={0} />
          <Lantern x="97.5%" len={96} size={30} delay={0.9} />
          <Lantern x="2.8%" len={122} size={34} delay={0.5} />
        </>
      )}
      {theme === 'independence' && (
        <>
          <Firework x="84%" y="20%" color="#5ad1ff" delay={0} />
          <Firework x="93%" y="40%" color="#7be495" delay={1.1} />
          <Firework x="7%" y="24%" color="#ffd166" delay={2.1} />
          <Firework x="76%" y="12%" color="#ffffff" delay={2.9} />
        </>
      )}
    </div>
  )
}
