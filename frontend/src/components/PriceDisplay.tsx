import { Language } from '../contexts/LanguageContext'
import { formatProductPrice, priceToMinor } from '../utils/productDisplay'

export default function PriceDisplay({ price, previous, percent, language }: {
    price: string | null
    previous?: string | null
    percent?: number | null
    language: Language
}) {
    const ru = language === 'ru'
    if (price === null) return <span className="price-display">
        <span className="price-display__current price-display__muted">{ru ? 'Цена не указана' : 'Narx ko‘rsatilmagan'}</span>
    </span>
    const discounted = Boolean(previous && priceToMinor(previous) > priceToMinor(price))
    return (
        <span className="price-display">
            <span className="price-display__current">{formatProductPrice(price, language)}</span>
            {discounted && previous && <del className="price-display__muted"
                aria-label={(ru ? 'Прежняя цена: ' : 'Avvalgi narx: ') + formatProductPrice(previous, language)}>
                {formatProductPrice(previous, language)}
            </del>}
            {discounted && percent && percent > 0 ? <span className="price-display__badge">−{percent}%</span> : null}
        </span>
    )
}
