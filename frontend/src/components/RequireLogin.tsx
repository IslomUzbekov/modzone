import { ReactNode } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import Icon from './Icon'

export default function RequireLogin({ children }: { children: ReactNode }) {
    const { session, loading, error, retry, browserLogin } = useAuth()
    const { language } = useLanguage()
    const [params] = useSearchParams()
    const { pathname } = useLocation()
    const checkout = pathname === '/checkout'
    const ru = language === 'ru'
    if (loading) return <main className="cart-page"><p className="store-state" role="status">{ru ? 'Проверяем вход…' : 'Kirish tekshirilmoqda…'}</p></main>
    if (session?.user) return <>{children}</>
    return (
        <main className="cart-page login-page">
            <section className="cart-page__panel login-panel">
                <div className="account-icon"><Icon name={checkout ? 'bag' : 'user'} size={32} /></div>
                <h1 className="store-heading">{checkout ? (ru ? 'Войдите для оформления заказа' : 'Buyurtma berish uchun kiring')
                    : (ru ? 'Войдите в аккаунт' : 'Hisobingizga kiring')}</h1>
                <p>{ru ? 'Используйте аккаунт Telegram, чтобы оформить заказ и следить за его статусом.'
                    : 'Buyurtma berish va uning holatini kuzatish uchun Telegram hisobingizdan foydalaning.'}</p>
                {(error || params.get('login') === 'failed') && (
                    <p role="alert">{ru ? 'Не удалось войти через Telegram' : 'Telegram orqali kirib bo‘lmadi'}</p>
                )}
                {session?.oidc_available && !window.Telegram?.WebApp?.initData
                    ? <button className="store-action" type="button" onClick={() => browserLogin(checkout && params.has("buy") ? pathname + "?buy=" + encodeURIComponent(params.get("buy") ?? "") : pathname)}>{ru ? 'Войти через Telegram' : 'Telegram orqali kirish'}</button>
                    : <p>{ru ? 'Откройте магазин в Telegram' : 'Do‘konni Telegram orqali oching'}</p>}
                {error && <button type="button" onClick={retry}>{ru ? 'Повторить вход' : 'Qayta urinish'}</button>}
                <Link className="store-chip" to={checkout ? '/cart' : '/catalog'}><Icon name="back" size={17} />
                    {checkout ? (ru ? 'Вернуться в корзину' : 'Savatga qaytish') : (ru ? 'Вернуться в каталог' : 'Katalogga qaytish')}
                </Link>
            </section>
        </main>
    )
}
