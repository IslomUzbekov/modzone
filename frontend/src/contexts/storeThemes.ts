import { designPalette } from '../design/palettes'

export type IconFamily = 'lineal' | 'glyph' | 'flat' | 'lineal-color'

type Palette = {
    paper: string; surface: string; elevated: string; ink: string; secondary: string; muted: string
    line: string; brand: string; 'on-brand': string; accent: string; selected: string; disabled: string
    success: string; warning: string; error: string; sale: string
}

type Design = {
    name: string; description: Record<'ru' | 'uz', string>; icons: IconFamily
    body: string; heading: string; editorial?: string; preview: readonly string[]; light: Palette; dark: Palette
}

const light: Palette = {
    paper: '#ffffff', surface: '#f0f0f0', elevated: '#ffffff', ink: '#191919', secondary: '#434343',
    muted: '#606060', line: '#d5d5d5', brand: '#191919', 'on-brand': '#ffffff', accent: '#666666',
    selected: '#dedede', disabled: '#ebebeb', success: '#176047', warning: '#725319', error: '#a92328', sale: '#a92328',
}
const dark: Palette = {
    paper: '#161615', surface: '#252524', elevated: '#2d2d2c', ink: '#fafafa', secondary: '#d9d9d7',
    muted: '#b5b5b2', line: '#50504f', brand: '#fafafa', 'on-brand': '#191919', accent: '#bdbdb9',
    selected: '#414140', disabled: '#30302f', success: '#8ad9b5', warning: '#f2c890', error: '#ff9296', sale: '#ff9296',
}

export const storeThemes = {
    essential: {
        name: 'Essential', description: { ru: 'Современный минимализм', uz: 'Zamonaviy minimalizm' },
        body: 'Manrope', heading: 'Manrope', editorial: 'Georgia', icons: 'lineal', preview: ['#ffffff', '#f0f0f0', '#191919'],
        light: { ...light, paper: '#faf7f5', surface: '#efebe9', elevated: '#fffefd', line: '#ded9d6', sale: '#995d57' },
        dark,
    },
    maison: {
        name: 'Maison', description: { ru: 'Утончённый модный бутик', uz: 'Nafis moda butigi' },
        body: 'Manrope', heading: 'Playfair Display', icons: 'lineal', preview: ['#f7f3ec', '#eae2d6', '#8b7257'],
        light: { ...light, paper: '#f7f3ec', surface: '#eae2d6', elevated: '#fffaf3', ink: '#382e26',
            secondary: '#514438', muted: '#65564a', line: '#cfc1ad', brand: '#382e26', accent: '#8b7257', selected: '#e2d2bf' },
        dark: { ...dark, paper: '#241e1a', surface: '#352b23', elevated: '#3c3028', ink: '#fff1df',
            secondary: '#e8d7c4', muted: '#c9b49c', line: '#635242', brand: '#eed9bb', 'on-brand': '#31251d', accent: '#d3ad85', selected: '#544131' },
    },
    bloom: {
        name: 'Bloom', description: { ru: 'Лавандовые оттенки', uz: 'Lavanda ranglari' },
        body: 'Nunito Sans', heading: 'Nunito Sans', editorial: 'Playfair Display', icons: 'lineal-color', preview: ['#FFFFFF', '#D8C6EB', '#342047'],
        light: { ...light, paper: '#FFFFFF', surface: '#F0EDF5', elevated: '#F8F6FA', ink: '#1C1920',
            secondary: '#483B55', muted: '#62566D', line: '#DDD3E6', brand: '#342047', accent: '#D8C6EB',
            selected: '#E9DDF4', sale: '#793A65' },
        dark: { ...dark, paper: '#18131E', surface: '#251C30', elevated: '#30243C', ink: '#FBF7FE',
            secondary: '#E7DDEF', muted: '#C6B8D2', line: '#534361', brand: '#E1C9F8', 'on-brand': '#281836',
            accent: '#B195CB', selected: '#493557', sale: '#F1ACD8' },
    },
    urban: {
        name: 'Urban', description: { ru: 'Стритвир с лаймовым акцентом', uz: 'Laym aksentli ko‘cha uslubi' },
        body: 'Space Grotesk', heading: 'Space Grotesk', icons: 'glyph', preview: ['#fafbf8', '#252825', '#c8ef60'],
        light: { ...light, paper: '#fafbf8', surface: '#ecede7', elevated: '#ffffff', ink: '#222622',
            secondary: '#414641', muted: '#565d54', line: '#cdd1c4', brand: '#242824', accent: '#c8ef60', selected: '#e0ebc4' },
        dark: { ...dark, paper: '#191c19', surface: '#272c26', elevated: '#323830', ink: '#f1f5ec',
            secondary: '#dbe3d5', muted: '#b6c1b0', line: '#53614e', brand: '#c8ef60', 'on-brand': '#202619', accent: '#c8ef60', selected: '#3e4c2b' },
    },
    natural: {
        name: 'Natural', description: { ru: 'Спокойная природная палитра', uz: 'Sokin tabiiy ranglar' },
        body: 'DM Sans', heading: 'DM Sans', icons: 'flat', preview: ['#f4f5ef', '#e3e7db', '#647c60'],
        light: { ...light, paper: '#f4f5ef', surface: '#e3e7db', elevated: '#fbfcf7', ink: '#303b30',
            secondary: '#435342', muted: '#52644f', line: '#c4ccba', brand: '#374d36', accent: '#647c60', selected: '#d7e0cc' },
        dark: { ...dark, paper: '#1c251e', surface: '#29362c', elevated: '#334237', ink: '#eff7e9',
            secondary: '#d9e7d3', muted: '#b8cbb2', line: '#4f6351', brand: '#c8dec0', 'on-brand': '#243526', accent: '#9cba92', selected: '#435945' },
    },
} as const

export function resolveStoreTheme(value: unknown): Design {
    const id = typeof value === 'string' && Object.prototype.hasOwnProperty.call(storeThemes, value)
        ? value as keyof typeof storeThemes : 'essential'
    const theme = storeThemes[id]
    return {
        ...theme,
        body: id === 'bloom' ? 'Onest' : theme.body,
        heading: id === 'bloom' ? 'Onest' : theme.heading,
        light: { ...theme.light, ...designPalette(id, 'light') },
        dark: { ...theme.dark, ...designPalette(id, 'dark') },
    }
}

export const storeThemeIds: Record<string, string | undefined> = {
    Essential: 'essential', Maison: 'maison', Urban: 'urban', Natural: 'natural',
}
