import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { storefrontRequest } from '../api/storefront'
import { OrderSummary } from '../components/OrderSummary'
import { useLanguage } from '../contexts/LanguageContext'
import { orderLabels, ShopperOrder } from '../types/shopperOrder'

type Event = { kind: string; status: string; payment_status: ShopperOrder['payment_status'] | null; created_at: string }
type Value<T> = { data?: T; failed?: boolean }

const eventLabels: Record<'ru' | 'uz', Record<string, string>> = {
    ru: {
        confirm_fee: 'Стоимость доставки подтверждена', verify_payment: 'Оплата подтверждена',
        mark_attempted: 'Попытка доставки', refund_requested: 'Возврат ожидается',
        refund_confirmed: 'Возврат подтверждён', refund_withdrawn: 'Запрос возврата отозван',
    },
    uz: {
        confirm_fee: 'Yetkazish narxi tasdiqlandi', verify_payment: 'To‘lov tasdiqlandi',
        mark_attempted: 'Yetkazish urinishi', refund_requested: 'To‘lov qaytarilishi kutilmoqda',
        refund_confirmed: 'To‘lov qaytarilgani tasdiqlandi', refund_withdrawn: 'Qaytarish so‘rovi bekor qilindi',
    },
}

function Detail({ id }: { id: number }) {
    const { language } = useLanguage()
    const ru = language === 'ru'
    const [order, setOrder] = useState<Value<ShopperOrder>>({})
    const [timeline, setTimeline] = useState<Value<Event[]>>({})
    const [attempt, setAttempt] = useState(0)
    useEffect(() => {
        let active = true
        setOrder({})
        setTimeline({})
        const url = 'orders/' + id + '/'
        storefrontRequest<ShopperOrder>(url).then(
            (data) => { if (active) setOrder({ data }) },
            () => { if (active) setOrder({ failed: true }) },
        )
        storefrontRequest<{ events: Event[] }>(url + 'timeline/').then(
            ({ events }) => { if (active) setTimeline({ data: events }) },
            () => { if (active) setTimeline({ failed: true }) },
        )
        return () => { active = false }
    }, [id, attempt])
    const statuses: Record<string, string> = orderLabels[language]
    const retry = <button type="button" className="store-secondary" onClick={() => setAttempt((value) => value + 1)}>
        {ru ? 'Повторить' : 'Qayta urinish'}
    </button>
    const pending = <p role="status">{ru ? 'Загрузка…' : 'Yuklanmoqda…'}</p>
    return <main className="cart-page account-page">
        <h1 className="store-heading">{ru ? 'Детали заказа' : 'Buyurtma tafsilotlari'}</h1>
        <Link className="store-text-action" to="/orders">{ru ? 'Мои заказы' : 'Buyurtmalarim'}</Link>
        {order.failed ? <section className="cart-page__panel">
            <p role="alert">{ru ? 'Заказ недоступен' : 'Buyurtma mavjud emas'}</p>{retry}
        </section> : order.data ? <>
            <OrderSummary order={order.data} language={language} showDetails={false} />
            <section className="cart-page__panel customer-timeline">
                <h2>{ru ? 'История заказа' : 'Buyurtma tarixi'}</h2>
                {timeline.failed ? <><p role="alert">{ru ? 'История недоступна' : 'Tarix mavjud emas'}</p>{retry}</>
                    : !timeline.data ? pending : !timeline.data.length ? <p>{ru ? 'Пока нет событий' : 'Hozircha voqealar yo‘q'}</p>
                        : <ol>{timeline.data.map((event, index) => <li key={event.created_at + index}>
                            <strong>{eventLabels[language][event.kind] ?? statuses[event.status] ?? '—'}</strong>
                            <time dateTime={event.created_at}>{new Date(event.created_at)
                                .toLocaleString(ru ? 'ru-RU' : 'uz-UZ', { dateStyle: 'medium', timeStyle: 'short' })}</time>
                        </li>)}</ol>}
            </section>
        </> : pending}
    </main>
}

export default function OrderDetailPage() {
    const { id } = useParams()
    const { language } = useLanguage()
    const number = Number(id)
    return /^\d+$/.test(id ?? '') && Number.isSafeInteger(number) && number > 0
        ? <Detail key={number} id={number} />
        : <p className="cart-page" role="alert">{language === 'ru' ? 'Заказ недоступен' : 'Buyurtma mavjud emas'}</p>
}
