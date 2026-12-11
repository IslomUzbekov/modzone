import { Link } from 'react-router-dom'
import Icon from '../components/Icon'
import { useLanguage } from '../contexts/LanguageContext'

export default function OrderSuccessPage() {
    const { language } = useLanguage()
    const ru = language === 'ru'
    return (
        <main className="cart-page login-page">
            <section className="cart-page__panel login-panel">
                <Icon name="receipt" size={32} />
                <h1 className="store-heading">{ru ? 'Статус заказа' : 'Buyurtma holati'}</h1>
                <Link className="store-action" to="/orders">{ru ? 'Открыть заказы' : 'Buyurtmalarni ochish'}</Link>
                <Link className="store-chip" to="/">{ru ? 'Вернуться в магазин' : 'Do‘konga qaytish'}</Link>
            </section>
        </main>
    )
}
