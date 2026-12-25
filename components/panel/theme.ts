import { createSystem, defaultConfig, defineConfig } from '@chakra-ui/react'

const c = (value: string) => ({ value })
const palette = (name: string, solid: string, contrast = 'white') => ({
  solid: { value: solid },
  contrast: { value: contrast },
  fg: { value: `{colors.${name}.700}` },
  muted: { value: `{colors.${name}.100}` },
  subtle: { value: `{colors.${name}.50}` },
  emphasized: { value: `{colors.${name}.200}` },
  focusRing: { value: `{colors.${name}.500}` },
})

const spring = 'cubic-bezier(0.22, 1.2, 0.36, 1)'

/** Chakra UI в цветах Mondi. Живёт только в панели: страницы для гостей этот код не загружают. */
export const system = createSystem(
  defaultConfig,
  defineConfig({
    theme: {
      tokens: {
        fonts: {
          body: c('var(--font-body), system-ui, sans-serif'),
          heading: c('var(--font-body), system-ui, sans-serif'),
          display: c('var(--font-display), Georgia, serif'),
        },
        cursor: { button: c('pointer'), option: c('pointer'), menuitem: c('pointer'), checkbox: c('pointer'), radio: c('pointer'), switch: c('pointer') },
        colors: {
          brand: {
            50: c('#ecf8fb'), 100: c('#d3eff5'), 200: c('#a9dfea'), 300: c('#6cc8db'), 400: c('#2aabc6'), 500: c('#0093b5'),
            600: c('#007a97'), 700: c('#00637b'), 800: c('#004e62'), 900: c('#083c4c'), 950: c('#06303d'),
          },
          warm: {
            50: c('#fff6ec'), 100: c('#ffe9d3'), 200: c('#ffd3a6'), 300: c('#ffb672'), 400: c('#ff9a41'), 500: c('#ef7d1a'),
            600: c('#c96210'), 700: c('#9a4a0d'), 800: c('#7a3d06'), 900: c('#562b04'), 950: c('#331901'),
          },
          gray: {
            50: c('#f4f9fb'), 100: c('#eaf2f5'), 200: c('#d6e5ea'), 300: c('#b8cdd5'), 400: c('#88a3ad'), 500: c('#607f8a'),
            600: c('#456570'), 700: c('#2b4c57'), 800: c('#163d4a'), 900: c('#0a3542'), 950: c('#06303d'),
          },
        },
      },
      semanticTokens: {
        radii: { l1: c('0.6rem'), l2: c('0.85rem'), l3: c('1.35rem') },
        colors: {
          brand: palette('brand', '{colors.brand.600}'),
          warm: palette('warm', '{colors.warm.300}', '{colors.gray.950}'),
          fg: { DEFAULT: c('{colors.gray.950}') },
        },
        shadows: {
          card: c('0 1px 2px rgba(6,48,61,.05), 0 10px 26px -16px rgba(6,48,61,.28)'),
          lift: c('0 2px 4px rgba(6,48,61,.06), 0 22px 44px -20px rgba(6,48,61,.42)'),
        },
      },
      keyframes: {
        'pop-in': { from: { opacity: '0', scale: '0.92', translate: '0 14px' }, to: { opacity: '1', scale: '1', translate: '0 0' } },
        'pop-out': { from: { opacity: '1', scale: '1' }, to: { opacity: '0', scale: '0.96' } },
        'sheet-in': { from: { translate: '0 100%' }, to: { translate: '0 0' } },
        'sheet-out': { from: { translate: '0 0' }, to: { translate: '0 100%' } },
        glide: { from: { translate: '0 8px' }, to: { translate: '0 0' } },
        rise: { from: { opacity: '0', translate: '0 10px' }, to: { opacity: '1', translate: '0 0' } },
        halo: { '0%': { boxShadow: '0 0 0 0 rgba(239,125,26,.45)' }, '70%, 100%': { boxShadow: '0 0 0 12px rgba(239,125,26,0)' } },
        float: { '0%, 100%': { translate: '0 0', rotate: '-1.5deg' }, '50%': { translate: '0 -16px', rotate: '1.5deg' } },
        swing: { '0%, 60%, 100%': { rotate: '0deg' }, '10%, 30%, 50%': { rotate: '-14deg' }, '20%, 40%': { rotate: '14deg' } },
      },
      recipes: {
        button: {
          base: { fontWeight: '600', transitionProperty: 'background-color, color, box-shadow, transform, scale, border-color', _active: { scale: '0.97' } },
        },
        input: { base: { transition: 'box-shadow .2s, border-color .2s' }, variants: { variant: { outline: { bg: 'white' } } } },
        textarea: { variants: { variant: { outline: { bg: 'white' } } } },
        badge: { base: { borderRadius: 'full', fontWeight: '600' } },
      },
      slotRecipes: {
        dialog: {
          slots: [],
          base: {
            backdrop: { bg: 'rgba(6,48,61,.46)', backdropFilter: 'blur(6px)', _open: { animationDuration: '.28s' } },
            content: {
              boxShadow: '0 40px 90px -30px rgba(6,48,61,.6)',
              _open: { animationTimingFunction: spring },
            },
            title: { fontSize: 'xl', lineHeight: '1.25', fontWeight: '700' },
          },
        },
        drawer: { slots: [], base: { backdrop: { bg: 'rgba(6,48,61,.46)', backdropFilter: 'blur(6px)' } } },
        toast: { slots: [], base: { root: { borderRadius: 'l2', fontWeight: '600' } } },
        field: { slots: [], base: { label: { fontWeight: '600', color: 'gray.700' } } },
      },
    },
    globalCss: {
      html: { colorPalette: 'brand', bg: 'gray.100' },
      body: { bg: 'gray.100', color: 'gray.950', fontSize: '15px', overflowX: 'clip' },
      'a, button, [role=button], label': { WebkitTapHighlightColor: 'transparent' },
      '::selection': { bg: 'brand.500', color: 'white' },
    },
  }),
)
