import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { storefrontRequest } from '../api/storefront'
import { OrderSummary } from '../components/OrderSummary'
import { useLanguage } from '../contexts/LanguageContext'
import { ShopperOrder } from '../types/shopperOrder'

export default function OrdersPage() {
    const { language } = useLanguage()
    const [orders, setOrders] = useState<ShopperOrder[]>()
    const [failed, setFailed] = useState(false)
    const [attempt, setAttempt] = useState(0)
    const ru = language === 'ru'

    useEffect(() => {
        let active = true
        setFailed(false)
        storefrontRequest<ShopperOrder[]>('orders/').then(
            (data) => { if (active) setOrders(data) },
            () => { if (active) setFailed(true) },
        )
        return () => { active = false }
    }, [attempt])

    return (
        <main className="cart-page account-page">
            <h1 className="store-heading">{ru ? 'Мои заказы' : 'Buyurtmalarim'}</h1>
            <Link className="store-text-action" to="/profile">{ru ? 'К профилю' : 'Profilga qaytish'}</Link>
            {failed ? <div className="cart-page__panel">
                <p role="alert">{ru ? 'Не удалось загрузить заказы' : 'Buyurtmalarni yuklab bo‘lmadi'}</p>
                <button type="button" onClick={() => setAttempt((value) => value + 1)}>{ru ? 'Повторить' : 'Qayta urinish'}</button>
            </div> : !orders ? <p className="cart-page__panel" role="status">{ru ? 'Загрузка…' : 'Yuklanmoqda…'}</p> : !orders.length
                ? <p className="cart-page__panel">{ru ? 'Заказов пока нет' : 'Hozircha buyurtmalar yo‘q'}</p>
                : orders.map((order) => <OrderSummary key={order.number} order={order} language={language} />)}
        </main>
    )
}
