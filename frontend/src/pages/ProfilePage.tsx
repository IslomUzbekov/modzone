import { Link, useSearchParams } from 'react-router-dom'
import Icon from '../components/Icon'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import FavoritesPage from './FavoritesPage'

function ProfileAccount() {
    const { session, loading, logout, error } = useAuth()
    const { language } = useLanguage()
    const ru = language === 'ru'
    return (
        <main className="cart-page account-page">
            <h1 className="store-heading">{ru ? 'Профиль' : 'Profil'}</h1>
            <section className="cart-page__panel profile-panel">
                <header className="profile-identity">
                    <div className="account-icon"><Icon name="user" size={27} /></div>
                    <div><h2>{session?.user?.name || 'Telegram'}</h2><p>{ru ? 'Вход через Telegram' : 'Telegram orqali kirilgan'}</p></div>
                </header>
                <Link to="/orders"><Icon name="receipt" />{ru ? 'Мои заказы' : 'Buyurtmalarim'}<Icon name="right" size={17} /></Link>
                <Link to="/notifications"><Icon name="bell" />{ru ? 'Уведомления' : 'Bildirishnomalar'}<Icon name="right" size={17} /></Link>
                <button type="button" onClick={logout} disabled={loading}><Icon name="logout" size={19} /> {ru ? 'Выйти' : 'Chiqish'}</button>
                {error && <p role="alert">{ru ? 'Не удалось выйти' : 'Chiqib bo‘lmadi'}</p>}
            </section>
        </main>
    )
}

export default function ProfilePage() {
    const [query] = useSearchParams()
    return query.get('tab') === 'favorites' ? <FavoritesPage /> : <ProfileAccount />
}
