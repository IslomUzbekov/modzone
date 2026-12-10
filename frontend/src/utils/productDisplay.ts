import { Language } from '../contexts/LanguageContext'

export const formatProductPrice = (price: string, language: Language): string => {
    const amount = Number(price).toLocaleString(language === 'ru' ? 'ru-RU' : 'uz-UZ', {
        maximumFractionDigits: 2,
    })
    return amount + (language === 'ru' ? ' сум' : ' so‘m')
}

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
