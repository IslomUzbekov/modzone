import { ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'

export default function RequireLogin({ children }: { children: ReactNode }) {
    const { session, loading, error, retry, browserLogin } = useAuth()
    const { language } = useLanguage()
    const [params] = useSearchParams()
    const ru = language === 'ru'
    if (loading) return <p role="status">{ru ? 'Проверяем вход…' : 'Kirish tekshirilmoqda…'}</p>
    if (session?.user) return <>{children}</>
    return (
        <main className="cart-page">
            <h1>{ru ? 'Войдите для оформления заказа' : 'Buyurtma berish uchun kiring'}</h1>
            {(error || params.get('login') === 'failed') && (
                <p role="alert">{ru ? 'Не удалось войти через Telegram' : 'Telegram orqali kirib bo‘lmadi'}</p>
            )}
            {session?.oidc_available
                ? <button type="button" onClick={browserLogin}>{ru ? 'Войти через Telegram' : 'Telegram orqali kirish'}</button>
                : <p>{ru ? 'Откройте магазин в Telegram' : 'Do‘konni Telegram orqali oching'}</p>}
            {error && <button type="button" onClick={retry}>{ru ? 'Повторить вход' : 'Qayta urinish'}</button>}
            <p><Link to="/cart">{ru ? 'Вернуться в корзину' : 'Savatga qaytish'}</Link></p>
        </main>
    )
}
