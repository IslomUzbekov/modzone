import { Language } from '../contexts/LanguageContext'
import { Product } from '../types/product'

const priceLocale = (language: Language) => language === 'ru' ? 'ru-RU' : 'uz-UZ'
const priceSuffix = (language: Language) => language === 'ru' ? ' сум' : ' so‘m'

export const formatMinorPrice = (minor: bigint, language: Language): string => {
    const unit = BigInt(100)
    const whole = (minor / unit).toLocaleString(priceLocale(language))
    const fraction = (minor % unit).toString().padStart(2, '0').replace(/0$/, '')
    const separator = new Intl.NumberFormat(priceLocale(language))
        .formatToParts(1.1).find((part) => part.type === 'decimal')?.value ?? '.'
    return whole + (minor % unit === BigInt(0) ? '' : separator + fraction) + priceSuffix(language)
}

export const formatProductPrice = (price: string, language: Language): string =>
    formatMinorPrice(priceToMinor(price), language)

export const productImageUrl = (url: string | null): string | undefined => {
    if (!url) return undefined
    try {
        const parsed = new URL(url, window.location.origin)
        if (parsed.pathname.startsWith('/media/')) return parsed.pathname + parsed.search
        return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? url : undefined
    } catch {
        return undefined
    }
}

export const normalizeColor = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ')

export const visiblePhotos = (product: Product, color: string) => {
    const general = product.images.filter((photo) => photo.color === '')
    const matching = color ? product.images.filter((photo) => normalizeColor(photo.color) === color) : []
    if (matching.length) return matching
    if (general.length) return general
    if (!color && product.images.length) return product.images
    // The legacy photo has no color metadata. Use it only if there is no gallery.
    return !product.images.length && product.image
        ? [{ id: 0, image: product.image, alt: '', color: '' }]
        : []
}

export const priceToMinor = (price: string): bigint => {
    const [whole, fraction = ''] = price.split('.')
    return BigInt(whole + fraction.padEnd(2, '0'))
}

const colorSwatches = new Map([
    ['white', '#ffffff'], ['black', '#1d232b'], ['gray', '#747d89'],
    ['red', '#c93643'], ['blue', '#326bd4'], ['green', '#2d805b'],
    ['beige', '#dfc9a8'], ['brown', '#805138'], ['pink', '#ec9ebd'],
    ['yellow', '#f3ca45'], ['orange', '#ed8738'], ['purple', '#8055aa'],
])

const commonColors = {
    white: ['Белый', 'Oq'], black: ['Чёрный', 'Qora'], gray: ['Серый', 'Kulrang'],
    beige: ['Бежевый', 'Bej'], brown: ['Коричневый', 'Jigarrang'], blue: ['Синий', 'Ko‘k'],
    red: ['Красный', 'Qizil'], green: ['Зелёный', 'Yashil'], pink: ['Розовый', 'Pushti'],
    yellow: ['Жёлтый', 'Sariq'], orange: ['Оранжевый', 'To‘q sariq'], purple: ['Фиолетовый', 'Binafsha'],
} as const

const aliasKey = (value: string) => normalizeColor(value).replace(/[‘’ʻʼ]/g, "'").replace(/ё/g, 'е')
type CommonColor = keyof typeof commonColors
const aliases = new Map<string, CommonColor>([['grey', 'gray'], ['silver gray', 'gray']])
for (const key of Object.keys(commonColors) as CommonColor[]) {
    aliases.set(key, key)
    commonColors[key].forEach((label) => aliases.set(aliasKey(label), key))
}

export const localizedColor = (label: string, language: Language, key = label): string => {
    const color = aliases.get(aliasKey(key)) ?? aliases.get(aliasKey(label))
    return color ? commonColors[color][language === 'ru' ? 0 : 1] : label.trim() || key.trim()
}

export const colorSwatch = (key: string) => colorSwatches.get(aliases.get(aliasKey(key)) ?? '')
