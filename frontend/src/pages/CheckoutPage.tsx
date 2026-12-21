import { FormEvent, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { productApi } from '../api/productApi'
import { storefrontRequest, StorefrontError } from '../api/storefront'
import Icon from '../components/Icon'
import PriceDisplay from '../components/PriceDisplay'
import { OrderSummary } from '../components/OrderSummary'
import { useAuth } from '../contexts/AuthContext'
import { useCart } from '../contexts/CartContext'
import { useLanguage } from '../contexts/LanguageContext'
import { Product } from '../types/product'
import { ShopperOrder } from '../types/shopperOrder'
import { formatMinorPrice, formatProductPrice, localizedColor, priceToMinor } from '../utils/productDisplay'

interface Options {
    pickup: string | null
    delivery: { fee: string | null; zone: string } | null
    payments: ('cash' | 'transfer')[]
}

interface CheckoutAttempt {
    cart: string
    key: string
    language: 'ru' | 'uz'
}

function focusOrderConfirmation(heading: HTMLHeadingElement | null) {
    heading?.scrollIntoView?.({ block: 'start' })
    heading?.focus({ preventScroll: true })
}

const attemptStorageKey = 'modzone_checkout_attempt'

function readAttempt(storageKey: string): CheckoutAttempt | null {
    try {
        const value = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null')
        return value && typeof value.cart === 'string' && typeof value.key === 'string'
            && /^[a-f0-9]{32}$/.test(value.key) && (value.language === 'ru' || value.language === 'uz')
            ? { cart: value.cart, key: value.key, language: value.language } : null
    } catch {
        return null
    }
}

function rememberAttempt(storageKey: string, attempt: CheckoutAttempt | null) {
    try {
        if (attempt) sessionStorage.setItem(storageKey, JSON.stringify(attempt))
        else sessionStorage.removeItem(storageKey)
    } catch {
        // In-memory retries still work when session storage is unavailable.
    }
}

const words = {
    ru: {
        title: 'Оформление заказа', accepted: 'Заказ принят', history: 'Мои заказы', back: 'К корзине',
        loading: 'Проверяем корзину…', loadError: 'Не удалось проверить товары или условия доставки',
        retry: 'Повторить', unavailable: 'Проверьте наличие и количество товаров в корзине',
        noFulfillment: 'Продавец пока не настроил доставку или самовывоз',
        customer: 'Контактные данные', summary: 'Состав заказа', name: 'Имя', phone: 'Телефон', address: 'Адрес', comment: 'Комментарий', optional: 'необязательно',
        fulfillment: 'Получение', pickup: 'Самовывоз', delivery: 'Доставка', zone: 'Адрес в указанной зоне:',
        quote: 'Стоимость доставки уточнит продавец', free: 'Бесплатно', subtotal: 'Товары',
        fee: 'Стоимость доставки', total: 'Итого', payment: 'Оплата', cash: 'При получении',
        transfer: 'Ручной банковский перевод', submit: 'Подтвердить заказ', submitting: 'Отправляем…',
        invalid: 'Проверьте имя, номер телефона и адрес', failed: 'Не удалось подтвердить заказ. Проверьте историю и повторите ту же попытку.',
        conflict: 'Заказ по этой попытке уже оформлен. Проверьте историю заказов.',
        changed: 'Наличие или условия оформления изменились. Обновите данные и проверьте корзину.',
    },
    uz: {
        title: 'Buyurtma berish', accepted: 'Buyurtma qabul qilindi', history: 'Buyurtmalarim', back: 'Savatga qaytish',
        loading: 'Savat tekshirilmoqda…', loadError: 'Mahsulotlar yoki yetkazish shartlarini tekshirib bo‘lmadi',
        retry: 'Qayta urinish', unavailable: 'Savatdagi mahsulotlar qoldig‘i va miqdorini tekshiring',
        noFulfillment: 'Sotuvchi yetkazish yoki olib ketishni hali sozlamagan',
        customer: 'Bog‘lanish ma’lumotlari', summary: 'Buyurtma tarkibi', name: 'Ism', phone: 'Telefon', address: 'Manzil', comment: 'Izoh', optional: 'ixtiyoriy',
        fulfillment: 'Olish usuli', pickup: 'Olib ketish', delivery: 'Yetkazish', zone: 'Manzil ko‘rsatilgan hududda:',
        quote: 'Yetkazish narxini sotuvchi tasdiqlaydi', free: 'Bepul', subtotal: 'Mahsulotlar',
        fee: 'Yetkazish narxi', total: 'Jami', payment: 'To‘lov', cash: 'Olganda to‘lash',
        transfer: 'Bank orqali qo‘lda o‘tkazma', submit: 'Buyurtmani tasdiqlash', submitting: 'Yuborilmoqda…',
        invalid: 'Ism, telefon raqami va manzilni tekshiring', failed: 'Buyurtmani tasdiqlab bo‘lmadi. Tarixni tekshirib, qayta urinib ko‘ring.',
        conflict: 'Bu urinish bo‘yicha buyurtma berilgan. Buyurtmalar tarixini tekshiring.',
        changed: 'Qoldiq yoki buyurtma shartlari o‘zgardi. Ma’lumotlarni yangilang va savatni tekshiring.',
    },
}

export default function CheckoutPage() {
    const { session } = useAuth()
    const { language } = useLanguage()
    const { storeId, lines: cartLines, consume } = useCart()
    const [params] = useSearchParams()
    const buy = params.get('buy')
    const direct = buy?.match(/^([1-9]\d{0,14})\.([1-9]\d{0,14})\.([1-9]\d{0,2})\.([a-f0-9]{32})$/)
    const lines = direct ? [{ productId: Number(direct[1]), variantId: Number(direct[2]), quantity: Number(direct[3]) }]
        : buy !== null ? [] : cartLines
    const storageKey = [attemptStorageKey + (direct ? '_direct' : ''), storeId].filter(Boolean).join(':')
    const text = words[language]
    const [state, setState] = useState<{ key: string; options: Options; products: Product[] }>()
    const [loadError, setLoadError] = useState(false)
    const [reload, setReload] = useState(0)
    const [step, setStep] = useState(0)
    const [recipient, setRecipient] = useState<{ name: string; phone: string; place: string }>()
    const [fulfillment, setFulfillment] = useState('')
    const [payment, setPayment] = useState('cash')
    const [placing, setPlacing] = useState(false)
    const [issue, setIssue] = useState<'invalid' | 'failed' | 'changed' | 'conflict'>()
    const [order, setOrder] = useState<ShopperOrder>()
    const [notFound, setNotFound] = useState(false)
    const [attempt, setAttempt] = useState(() => readAttempt(storageKey))
    const busy = useRef(false)
    const form = useRef<HTMLFormElement>(null)
    const steps = language === 'ru' ? ['Получение', 'Оплата', 'Подтверждение'] : ['Olish', 'To‘lov', 'Tasdiqlash']
    useEffect(() => {
        const node = form.current
        const back = (event: Event) => {
            if (step === 0 || busy.current) return
            event.preventDefault()
            setStep(step - 1)
        }
        node?.addEventListener('modzone:checkout-back', back)
        return () => node?.removeEventListener('modzone:checkout-back', back)
    }, [step])
    const ids = Array.from(new Set(lines.map((line) => line.productId))).sort().join(',')
    const ordered = Boolean(order)
    const cart = direct ? direct[0] : lines.map(({ productId, variantId, quantity }) => [productId, variantId, quantity].join(':')).sort().join(',')
    const existingAttempt = attempt?.cart === cart ? attempt : null

    useEffect(() => {
        if (!direct && order && attempt && attempt.cart !== cart) rememberAttempt(storageKey, null)
    }, [order, attempt, cart, direct, storageKey])
    const refreshKey = [ids, language, reload].join('|')
    const refreshing = state?.key !== refreshKey

    useEffect(() => {
        if (!ids || ordered) return
        let active = true
        setLoadError(false)
        void Promise.resolve().then(async () => {
            if (!active) return
            try {
                const [options, products] = await Promise.all([
                    storefrontRequest<Options>('checkout/options/'),
                    Promise.all(ids.split(',').map((id) => productApi.getById(Number(id), language))),
                ])
                if (active) setState({ key: refreshKey, options, products })
            } catch {
                if (active) setLoadError(true)
            }
        })
        return () => { active = false }
    }, [ids, language, refreshKey, ordered])

    const entries = lines.map((line) => {
        const product = state?.products.find((item) => item.id === line.productId)
        const variant = product?.variants.find((item) => item.id === line.variantId)
        return { line, product, variant }
    })
    const ready = entries.every(({ line, variant }) => variant && variant.stock_qty >= line.quantity)
    const subtotal = entries.reduce((sum, { line, variant }) =>
        variant ? sum + priceToMinor(variant.price) * BigInt(line.quantity) : sum, BigInt(0))
    const offer = fulfillment === 'delivery' ? state?.options.delivery : undefined
    const confirmedFee = fulfillment === 'pickup' ? '0.00' : offer?.fee
    const canSubmit = !refreshing && !loadError && issue !== 'changed' && issue !== 'conflict'
        && (ready || existingAttempt) && Boolean(fulfillment === 'pickup' ? state?.options.pickup : offer)
        && Boolean(state?.options.payments.find((value) => value === payment))

    const recover = async () => {
        if (!existingAttempt || busy.current) return
        busy.current = true
        setPlacing(true)
        setNotFound(false)
        setIssue(undefined)
        try {
            const receipt = await storefrontRequest<ShopperOrder>('orders/receipt/', {
                method: 'GET', idempotencyKey: existingAttempt.key,
            })
            setOrder(receipt)
            if (!direct) consume(lines)
        } catch (error) {
            if (error instanceof StorefrontError && error.status === 404) setNotFound(true)
            else setIssue('failed')
        } finally {
            busy.current = false
            setPlacing(false)
        }
    }

    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (!session || busy.current) return
        const data = new FormData(event.currentTarget)
        if (step < 2) {
            const group = event.currentTarget.querySelector('[data-checkout-stage="' + step + '"]')
            const invalid = Array.from(group?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea') ?? [])
                .find((field) => !field.checkValidity())
            if (invalid) {
                invalid.reportValidity()
                return
            }
            if (step === 0) {
                if (!fulfillment) return
                setRecipient({
                    name: String(data.get('name') ?? '').trim(), phone: String(data.get('phone') ?? '').trim(),
                    place: fulfillment === 'pickup' ? state?.options.pickup ?? '' : String(data.get('address') ?? '').trim(),
                })
            } else if (!state?.options.payments.includes(payment as Options['payments'][number])) return
            setStep(step + 1)
            return
        }
        if (!canSubmit) return
        const payload = {
            customer_name: String(data.get('name') ?? '').trim(),
            phone: String(data.get('phone') ?? '').trim(),
            address: String(data.get('address') ?? '').trim(),
            comment: String(data.get('comment') ?? '').trim(),
            delivery_zone: data.has('zone') ? offer?.zone ?? '' : '',
            payment_method: payment, fulfillment,
            items: lines.map((line) => ({ variant_id: line.variantId, quantity: line.quantity })),
        }
        busy.current = true
        setPlacing(true)
        setIssue(undefined)
        try {
            const request = existingAttempt ?? {
                cart,
                key: Array.from(crypto.getRandomValues(new Uint8Array(16)),
                    (byte) => byte.toString(16).padStart(2, '0')).join(''),
                language,
            }
            setAttempt(request)
            rememberAttempt(storageKey, request)
            const unit = BigInt(100)
            const result = await storefrontRequest<ShopperOrder>('orders/', {
                csrf: session.csrf, idempotencyKey: request.key,
                body: {
                    ...payload, language: request.language,
                    expected_subtotal: (subtotal / unit).toString() + '.' + (subtotal % unit).toString().padStart(2, '0'),
                    expected_delivery_fee: confirmedFee ?? null,
                },
            })
            setOrder(result)
            if (!direct) consume(lines)
        } catch (error) {
            setIssue(error instanceof StorefrontError && error.status === 400 ? 'invalid'
                : error instanceof StorefrontError && error.code === 'idempotency_conflict' ? 'conflict'
                    : error instanceof StorefrontError && error.status === 409 ? 'changed' : 'failed')
        } finally {
            busy.current = false
            setPlacing(false)
        }
    }

    return (
        <main className={order ? 'cart-page account-page checkout-page' : 'cart-page checkout-page'}>
            {order ? <header className="order-confirmation">
                <div className="account-icon"><Icon name="check" size={26} /></div>
                <h1 className="store-heading" tabIndex={-1} ref={focusOrderConfirmation}>{text.accepted}</h1>
                <p>{language === 'ru' ? 'Статус заказа можно посмотреть в профиле.' : 'Buyurtma holatini profilda kuzatishingiz mumkin.'}</p>
            </header> : <>
                <h1 className="store-heading">{text.title}</h1>
                <Link className="store-text-action" to="/cart"><Icon name="left" size={16} />{text.back}</Link>
                {existingAttempt && <section className="cart-page__panel">
                    <button className="store-secondary" type="button" disabled={placing}
                        onClick={() => void recover()}>{language === 'ru' ? 'Проверить предыдущую попытку' : 'Oldingi urinishni tekshirish'}</button>
                    {notFound && <p role="status">{language === 'ru' ? 'Заказ по этой попытке пока не найден.' : 'Bu urinishga tegishli buyurtma hozircha topilmadi.'}</p>}
                </section>}
                {issue === 'failed' && !state && <p role="alert">{text.failed}</p>}
            </>}
            {order ? <>
                <OrderSummary order={order} language={language} />
                <div className="order-actions">
                    <Link className="store-action" to="/orders">{text.history}</Link>
                    <Link className="store-secondary" to="/catalog">{language === 'ru' ? 'Продолжить покупки' : 'Xaridni davom ettirish'}</Link>
                </div>
            </> : !lines.length ? (
                <p>{text.unavailable}</p>
            ) : loadError && !state ? (
                <div className="cart-page__panel">
                    <p role="alert">{text.loadError}</p>
                    <button type="button" onClick={() => setReload((value) => value + 1)}>{text.retry}</button>
                </div>
            ) : !state ? <p role="status">{text.loading}</p> : (
                <form ref={form} className="checkout-form checkout-layout" noValidate onSubmit={submit}>
                    <ol className="customer-checkout-steps" aria-label={language === 'ru' ? 'Шаги оформления' : 'Buyurtma qadamlari'}>
                        {steps.map((title, index) => <li key={title} aria-current={step === index ? 'step' : undefined}>
                            <span aria-hidden="true">{index + 1}</span>{title}
                        </li>)}
                    </ol>
                    <aside className="cart-page__panel checkout-overview">
                    <h2>{text.summary}</h2>
                    {loadError ? <div>
                        <p role="alert">{text.loadError}</p>
                        <button type="button" onClick={() => setReload((value) => value + 1)}>{text.retry}</button>
                    </div> : refreshing && <p role="status">{text.loading}</p>}
                    <ul>
                        {entries.map(({ line, product, variant }) => <li key={line.variantId}>
                            {product?.name ?? '#' + line.productId}
                            {variant ? [localizedColor(variant.color, language, variant.color_key), variant.size].filter(Boolean).map((value) => ' · ' + value).join('') : ''}
                            {' × '}{line.quantity}
                            {variant && <div><PriceDisplay price={variant.price} previous={variant.compare_at_price}
                                percent={variant.discount_percent} language={language} /></div>}
                        </li>)}
                    </ul>
                    <p className="checkout-total">{text.subtotal}: {ready ? formatMinorPrice(subtotal, language) : '—'}</p>
                    {!ready && <p role="alert">{text.unavailable}</p>}
                    {!state.options.pickup && !state.options.delivery && <p>{text.noFulfillment}</p>}
                    </aside>
                    <div className="cart-page__panel checkout-fields">
                    <fieldset disabled={placing}>
                        <div data-checkout-stage="0" hidden={step !== 0}>
                        <fieldset className="checkout-options">
                            <legend>{text.customer}</legend>
                            <label>{text.name}<input required name="name" autoComplete="name" maxLength={150} defaultValue={session?.user?.name} /></label>
                            <label>{text.phone}<input required name="phone" type="tel" autoComplete="tel" maxLength={32}
                                pattern={String.raw`\+?[0-9][0-9 \(\).\-]{5,30}[0-9]`} /></label>
                        </fieldset>
                        <fieldset className="checkout-options">
                            <legend>{text.fulfillment}</legend>
                            {state.options.pickup && <label className="checkout-option"><Icon name="pin" />
                                <input type="radio" name="fulfillment" required checked={fulfillment === 'pickup'} onChange={() => setFulfillment('pickup')} />{text.pickup}
                            </label>}
                            {state.options.delivery && <label className="checkout-option"><Icon name="truck" />
                                <input type="radio" name="fulfillment" required checked={fulfillment === 'delivery'} onChange={() => setFulfillment('delivery')} />{text.delivery}
                            </label>}
                        </fieldset>
                        {fulfillment === 'pickup' && <p>{state.options.pickup}</p>}
                        {offer && (
                            <>
                                <label>{text.address}<input required name="address" autoComplete="street-address" maxLength={500} /></label>
                                {offer.fee !== null && <label className="checkout-form__check">
                                    <input key={offer.zone} required name="zone" type="checkbox" /> {text.zone} {offer.zone}
                                </label>}
                                {offer.fee === null && offer.zone && <p>{offer.zone}</p>}
                            </>
                        )}
                        <label>{text.comment} ({text.optional})<textarea name="comment" maxLength={500} /></label>
                        </div>
                        <div data-checkout-stage="1" hidden={step !== 1}>
                        <fieldset className="checkout-options">
                            <legend>{text.payment}</legend>
                            {state.options.payments.map((method) => <label key={method} className="checkout-option"><Icon name="receipt" />
                                <input type="radio" name="payment" required checked={payment === method} onChange={() => setPayment(method)} />{text[method]}
                            </label>)}
                        </fieldset>
                        </div>
                    </fieldset>
                    {step === 2 && recipient && <section className="customer-checkout-review">
                        <div><h2>{text.customer}</h2><button type="button" className="store-text-action" onClick={() => setStep(0)}>
                            {language === 'ru' ? 'Изменить' : 'O‘zgartirish'}
                        </button></div>
                        <p>{recipient.name} · {recipient.phone}</p>
                        <p>{fulfillment === 'pickup' ? text.pickup : text.delivery} · {recipient.place}</p>
                        <div><h2>{text.payment}</h2><button type="button" className="store-text-action" onClick={() => setStep(1)}>
                            {language === 'ru' ? 'Изменить' : 'O‘zgartirish'}
                        </button></div>
                        <p>{payment === 'transfer' ? text.transfer : text.cash}</p>
                    </section>}
                    {(offer || (ready && confirmedFee != null)) && <div className="checkout-breakdown">
                        {offer && <p>{text.fee}: {offer.fee === null ? text.quote
                            : priceToMinor(offer.fee) === BigInt(0) ? text.free : formatProductPrice(offer.fee, language)}</p>}
                        {ready && confirmedFee != null && <p className="checkout-total">
                            {text.total}: {formatMinorPrice(subtotal + priceToMinor(confirmedFee), language)}
                        </p>}
                    </div>}
                    {issue && <p role="alert">{text[issue]}</p>}
                    {issue === 'changed' && <button type="button" onClick={() => { setIssue(undefined); setReload((value) => value + 1) }}>{text.retry}</button>}
                    <div className="customer-checkout-actions">
                        {step > 0 && <button className="store-secondary" type="button" onClick={() => setStep(step - 1)} disabled={placing}>
                            {language === 'ru' ? 'Назад' : 'Orqaga'}
                        </button>}
                        <button className="store-action" type="submit" disabled={placing || (step === 2 && !canSubmit)}>
                            {placing ? text.submitting : step === 2 ? text.submit : (language === 'ru' ? 'Продолжить' : 'Davom etish')}
                        </button>
                    </div>
                    </div>
                </form>
            )}
        </main>
    )
}
