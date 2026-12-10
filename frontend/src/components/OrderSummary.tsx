import { Language } from '../contexts/LanguageContext'
import { orderLabels, ShopperOrder } from '../types/shopperOrder'
import { formatProductPrice } from '../utils/productDisplay'

export function OrderSummary({ order, language }: { order: ShopperOrder; language: Language }) {
    const ru = language === 'ru'
    const money = (value: string) => formatProductPrice(value, language)
    const statuses: Record<string, string> = orderLabels[language]
    return (
        <article className="cart-page__panel">
            <h2>{ru ? 'Заказ' : 'Buyurtma'} {order.number}</h2>
            <p>{statuses[order.status] ?? '—'}</p>
            <ul>
                {order.items.map((item, index) => <li key={index}>
                    {[item.name, item.color, item.size].filter(Boolean).join(' · ')} × {item.quantity}: {money(item.subtotal)}
                </li>)}
            </ul>
            <p>{ru ? 'Товары' : 'Mahsulotlar'}: {money(order.subtotal)}</p>
            {order.fulfillment === 'delivery' && (
                <p>{ru ? 'Доставка' : 'Yetkazish'}: {order.fee_status === 'pending'
                    ? (ru ? 'Стоимость уточнит продавец' : 'Narxni sotuvchi tasdiqlaydi')
                    : order.fee_status === 'free'
                        ? (ru ? 'Бесплатно' : 'Bepul')
                        : order.delivery_fee && money(order.delivery_fee)}</p>
            )}
            {order.pickup_details && <p>{ru ? 'Самовывоз' : 'Olib ketish'}: {order.pickup_details}</p>}
            {order.address && <p>{ru ? 'Адрес' : 'Manzil'}: {order.address}</p>}
            {order.delivery_terms && <p>{order.delivery_terms}</p>}
            {order.total !== null && <p>{ru ? 'Итого' : 'Jami'}: {money(order.total)}</p>}
            <p>{order.payment_status === 'verified'
                ? (ru ? 'Оплата подтверждена продавцом' : 'To‘lovni sotuvchi tasdiqladi')
                : order.payment_method === 'cash'
                    ? (ru ? 'Оплата при получении' : 'Olganda to‘lash')
                    : (ru ? 'Перевод ожидает подтверждения продавца' : 'O‘tkazmani sotuvchi tasdiqlaydi')}</p>
            {order.transfer_instructions && order.total !== null && order.payment_status === 'unpaid'
                && !['created', 'awaiting', 'cancelled', 'failed', 'refused'].includes(order.status)
                && <p>{order.transfer_instructions}</p>}
        </article>
    )
}
