import { Link } from 'react-router-dom'
import Icon from '../components/Icon'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import { useStoreTheme } from '../contexts/StoreTheme'

export default function ProfilePage() {
    const { session, loading, logout, error } = useAuth()
    const { language, setLanguage } = useLanguage()
    const { theme, toggle } = useStoreTheme()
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
                <div className="profile-preference">
                    <label>{ru ? 'Язык магазина' : 'Do‘kon tili'}
                        <select value={language} onChange={(event) => setLanguage(event.target.value === 'ru' ? 'ru' : 'uz')}>
                            <option value="ru">Русский</option><option value="uz">O‘zbekcha</option>
                        </select>
                    </label>
                    <button type="button" onClick={toggle}><Icon name={theme === 'dark' ? 'sun' : 'moon'} size={19} />
                        {theme === 'dark' ? (ru ? 'Светлая тема' : 'Yorug‘ mavzu') : (ru ? 'Тёмная тема' : 'Qorong‘i mavzu')}
                    </button>
                </div>
                <button type="button" onClick={logout} disabled={loading}><Icon name="logout" size={19} /> {ru ? 'Выйти' : 'Chiqish'}</button>
                {error && <p role="alert">{ru ? 'Не удалось выйти' : 'Chiqib bo‘lmadi'}</p>}
            </section>
        </main>
    )
}
