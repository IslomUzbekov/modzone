import { Link } from 'react-router-dom'
import Icon from '../components/Icon'
import { useLanguage } from '../contexts/LanguageContext'

export default function FavoritesPage() {
    const { language } = useLanguage()
    const ru = language === 'ru'
    return (
        <main className="cart-page account-page">
            <h1 className="store-heading">{ru ? 'Избранное' : 'Sevimlilar'}</h1>
            <div className="cart-page__panel login-panel">
                <Icon name="heart" size={28} />
                <p>{ru ? 'Сохранение товаров появится позже.' : 'Mahsulotlarni saqlash keyinroq qo‘shiladi.'}</p>
                <Link className="store-action" to="/catalog">{ru ? 'Открыть каталог' : 'Katalogni ochish'}</Link>
            </div>
        </main>
    )
}
