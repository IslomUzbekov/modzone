import { Link } from 'react-router-dom'
import ProductList from '../components/ProductList'
import { useFavorites } from '../contexts/FavoritesContext'
import { useLanguage } from '../contexts/LanguageContext'

export default function FavoritesPage() {
    const { language } = useLanguage()
    const favorites = useFavorites()
    const ru = language === 'ru'
    return <main className="store-frame catalog-page">
        <h1 className="store-heading">{ru ? 'Избранное' : 'Sevimlilar'}</h1>
        {favorites?.failed ? <div className="store-state" role="alert">
            <p>{ru ? 'Не удалось загрузить избранное' : 'Sevimlilar yuklanmadi'}</p>
            <button type="button" className="store-secondary" onClick={favorites.retry}>{ru ? 'Повторить' : 'Qayta urinish'}</button>
        </div> : favorites?.loading ? <p role="status">{ru ? 'Загрузка…' : 'Yuklanmoqda…'}</p>
            : favorites?.products.length ? <ProductList products={favorites.products} language={language} />
                : <div className="store-state">
                    <p>{ru ? 'Здесь появятся сохранённые товары' : 'Saqlangan mahsulotlar shu yerda ko‘rinadi'}</p>
                    <Link className="store-action" to="/catalog">{ru ? 'Открыть каталог' : 'Katalogni ochish'}</Link>
                </div>}
    </main>
}
