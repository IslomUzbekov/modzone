const scales = {
  sky: ['#04202E', '#0A3C55', '#0F5E83', '#1786B4', '#4FB3DA', '#98D5EE', '#E1F2FA'],
  garnet: ['#2B0710', '#5C0F21', '#921733', '#C82A4C', '#E4677F', '#F2A9B7', '#FCE3E8'],
  amethyst: ['#250A33', '#451460', '#6C2296', '#9838CE', '#BB74E2', '#D9AEF1', '#F3E4FB'],
  acid: ['#10120C', '#191C15', '#282B23', '#40453A', '#6BB800', '#9FFF19', '#D4FF99'],
  jade: ['#05261F', '#08453A', '#0C6B5B', '#12987F', '#3FC0A6', '#8CDCC9', '#DDF4ED'],
  storm: ['#12141F', '#232739', '#383E5C', '#4F5580', '#7B81A8', '#AFB4CE', '#E4E6F0'],
  flame: ['#120E0C', '#1C1815', '#2B2623', '#453E3A', '#B84300', '#FF6E19', '#FFBE99'],
  laser: ['#0C1112', '#151B1C', '#232B2B', '#3A4445', '#00A8B8', '#19ECFF', '#99F7FF'],
} as const

type PaletteId = keyof typeof scales
type Scale = typeof scales[PaletteId]
type Mode = 'light' | 'dark'
type Colors = readonly [
  background: string, surface: string, primary: string, primarySoft: string,
  text: string, textSecondary: string, onPrimary: string, link: string,
]

const white = '#FFFFFF'
const palettes: Record<PaletteId, { label: string; scale: Scale; light: Colors; dark: Colors }> = {
  sky: {
    label: 'Sky', scale: scales.sky,
    light: ['#F5FAFC', white, scales.sky[2], scales.sky[6], scales.sky[0], '#476475', white, scales.sky[2]],
    dark: ['#22323D', '#2D414D', scales.sky[5], '#3B5260', '#F0F8FC', '#BCD0DB', scales.sky[0], scales.sky[5]],
  },
  garnet: {
    label: 'Garnet', scale: scales.garnet,
    light: ['#FFF8F9', white, scales.garnet[3], scales.garnet[6], scales.garnet[0], '#78515B', white, scales.garnet[2]],
    dark: ['#30252B', '#403039', scales.garnet[5], '#583A47', '#FFF1F4', '#D8BCC4', scales.garnet[0], scales.garnet[5]],
  },
  amethyst: {
    label: 'Amethyst', scale: scales.amethyst,
    light: ['#FCF8FE', white, scales.amethyst[3], scales.amethyst[6], scales.amethyst[0], '#6D5678', white, scales.amethyst[2]],
    dark: ['#302B37', '#403849', scales.amethyst[5], '#574565', '#FAF2FD', '#D2C3DD', scales.amethyst[0], scales.amethyst[5]],
  },
  acid: {
    label: 'Acid', scale: scales.acid,
    light: ['#F8FAF4', white, scales.acid[5], '#EAF8D5', scales.acid[0], '#546047', scales.acid[0], '#425719'],
    dark: [scales.acid[1], scales.acid[2], scales.acid[5], '#3A4926', '#F4F8EB', '#B9C3AD', scales.acid[0], scales.acid[6]],
  },
  jade: {
    label: 'Jade', scale: scales.jade,
    light: ['#F6FBF9', white, scales.jade[2], scales.jade[6], '#173B32', '#45695F', white, scales.jade[2]],
    dark: ['#20332F', '#2B443D', scales.jade[5], '#35574D', '#F0FBF7', '#B7D6CC', scales.jade[0], scales.jade[5]],
  },
  storm: {
    label: 'Storm', scale: scales.storm,
    light: ['#F7F8FC', white, scales.storm[3], scales.storm[6], scales.storm[0], '#535B73', white, scales.storm[3]],
    dark: ['#272C3C', '#33394B', scales.storm[5], '#464E68', '#F1F3FC', '#C6CBDF', scales.storm[0], '#C6CBE5'],
  },
  flame: {
    label: 'Flame', scale: scales.flame,
    light: ['#FCF8F5', white, scales.flame[4], '#FCE9DE', scales.flame[0], '#6B5549', white, '#963900'],
    dark: ['#29231F', '#342D28', scales.flame[5], '#533729', '#FFF4EC', '#DBC7B9', scales.flame[0], scales.flame[6]],
  },
  laser: {
    label: 'Laser', scale: scales.laser,
    light: ['#F4FAFA', white, '#006A75', '#DDF4F5', scales.laser[0], '#476466', white, '#00616D'],
    dark: ['#202829', '#2B3637', scales.laser[5], '#28484B', '#EDF9FA', '#B9D1D3', scales.laser[0], scales.laser[6]],
  },
}


const approved = { essential: 'sky', maison: 'garnet', bloom: 'amethyst', urban: 'acid', natural: 'jade' } as const

export function designPalette(theme: keyof typeof approved, mode: Mode) {
    const palette = palettes[approved[theme]]
    const [paper, surface, brand, selected, ink, muted, onBrand, focus] = palette[mode]
    return { paper, surface, brand, selected, ink, muted, 'on-brand': onBrand, focus, accent: palette.scale[4] }
}
