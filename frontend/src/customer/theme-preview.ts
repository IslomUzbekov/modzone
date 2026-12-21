import type { Language, Theme } from './home'
import type { PalettePreview } from './color-palettes'

export const designs = {
  essential: { label: 'Essential', font: 'Manrope' },
  maison: { label: 'Maison', font: 'Playfair Display · Manrope' },
  bloom: { label: 'Bloom', font: 'Onest' },
  urban: { label: 'Urban', font: 'Space Grotesk · Manrope' },
  natural: { label: 'Natural', font: 'DM Sans · Onest' },
} as const

export type StoreDesign = keyof typeof designs
export type ThemePreview = {
  design: StoreDesign
  palette?: PalettePreview
  mode: Theme
  language: Language
  onMode: (mode: Theme) => void
  onLanguage: (language: Language) => void
}

export function previewDesign(query?: URLSearchParams, development = false): StoreDesign {
  if (!development || query?.get('wireframe') === '1') return 'bloom'
  const requested = query?.get('design')
  return (Object.keys(designs) as StoreDesign[]).find(design => design === requested) ?? 'bloom'
}

export function designAttribute(design: StoreDesign) {
  return design === 'bloom' ? undefined : design
}
