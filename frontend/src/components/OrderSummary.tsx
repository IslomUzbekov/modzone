import { Link } from 'react-router-dom'
import { Language } from '../contexts/LanguageContext'
import { orderLabels, ShopperOrder } from '../types/shopperOrder'
import { formatProductPrice, localizedColor } from '../utils/productDisplay'

export function OrderSummary({ order, language, showDetails = true }: { order: ShopperOrder; language: Language; showDetails?: boolean }) {
    const ru = language === 'ru'
    const money = (value: string) => formatProductPrice(value, language)
    const date = order.created_at ? new Date(order.created_at) : undefined
    const statuses: Record<string, string> = orderLabels[language]
    const paymentLabels = {
        verified: ru ? 'Оплата подтверждена продавцом' : 'To‘lovni sotuvchi tasdiqladi',
        refund_pending: ru ? 'Возврат оплаты ожидается' : 'To‘lov qaytarilishi kutilmoqda',
        refunded: ru ? 'Возврат оплаты подтверждён' : 'To‘lov qaytarilgani tasdiqlandi',
        unpaid: order.payment_method === 'cash'
            ? (ru ? 'Оплата при получении' : 'Olganda to‘lash')
            : (ru ? 'Перевод ожидает подтверждения продавца' : 'O‘tkazmani sotuvchi tasdiqlaydi'),
    }
    return (
        <article className="cart-page__panel order-summary">
            <header className="order-summary__heading">
                <div>
                    <h2>{ru ? 'Заказ' : 'Buyurtma'} {order.number}</h2>
                    {date && !Number.isNaN(date.getTime()) && <time dateTime={order.created_at}>{date.toLocaleDateString(ru ? 'ru-RU' : 'uz-UZ', { dateStyle: 'medium' })}</time>}
                </div>
                <p className="order-summary__status" data-status={order.status}>{statuses[order.status] ?? '—'}</p>
            </header>
            {showDetails && order.id && <Link className="store-text-action" to={'/orders/' + order.id}>
                {ru ? 'Детали заказа' : 'Buyurtma tafsilotlari'}
            </Link>}
            <ul className="order-summary__items">
                {order.items.map((item, index) => <li key={index}>
                    <div><strong>{item.name}</strong><small>{[localizedColor(item.color, language), item.size, '× ' + item.quantity].filter(Boolean).join(' · ')}</small>
                        {order.status === 'delivered' && item.product_id && <Link to={'/product/' + item.product_id + '#reviews'}>
                            {ru ? 'Оставить отзыв' : 'Sharh yozish'}
                        </Link>}</div>
                    <span>{money(item.subtotal)}</span>
                </li>)}
            </ul>
            <p className="order-summary__amount"><span>{ru ? 'Товары' : 'Mahsulotlar'}</span><span>{money(order.subtotal)}</span></p>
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
            {order.total !== null && <p className="checkout-total order-summary__amount"><span>{ru ? 'Итого' : 'Jami'}</span><strong>{money(order.total)}</strong></p>}
            <p className="order-summary__payment">
                {paymentLabels[order.payment_status] ?? (ru ? 'Статус оплаты уточняется' : 'To‘lov holati aniqlanmoqda')}
            </p>
            {order.transfer_instructions && order.total !== null && order.payment_status === 'unpaid'
                && !['created', 'awaiting', 'cancelled', 'failed', 'refused'].includes(order.status)
                && <p>{order.transfer_instructions}</p>}
        </article>
    )
}
