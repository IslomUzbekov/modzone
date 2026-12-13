import { Link } from 'react-router-dom'
import { useFavorites } from '../contexts/FavoritesContext'
import { Language } from '../contexts/LanguageContext'
import Icon from './Icon'

export default function FavoriteButton({ id, language }: { id: number; language: Language }) {
    const favorites = useFavorites()
    const ru = language === 'ru'
    const saved = favorites?.products.some((item) => item.id === id) ?? false
    const label = saved ? (ru ? 'Убрать из избранного' : 'Sevimlilardan olib tashlash')
        : (ru ? 'В избранное' : 'Sevimlilarga qo‘shish')

    if (!favorites) return <Link to="/profile?tab=favorites" className="store-favorite" aria-label={label}><Icon name="heart" size={17} /></Link>
    const { pending, failedProduct, loading, failed, retry, toggle } = favorites
    const message = ru ? 'Не удалось обновить избранное' : 'Sevimlilar yangilanmadi'
    return <button type="button" className="store-favorite" aria-label={label} aria-pressed={saved}
        title={failedProduct === id || failed ? message : label} disabled={pending !== undefined || loading}
        onClick={() => failed ? retry() : void toggle(id)}>
        <Icon name={failedProduct === id || failed ? 'warning' : 'heart'} size={17} />
    </button>
}
