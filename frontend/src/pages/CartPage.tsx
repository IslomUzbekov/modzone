import { isAxiosError } from 'axios'
import Icon from '../components/Icon'
import PriceDisplay from '../components/PriceDisplay'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { productApi } from '../api/productApi'
import { CartLine, useCart } from '../contexts/CartContext'
import { Language, useLanguage } from '../contexts/LanguageContext'
import { Product } from '../types/product'
import { formatMinorPrice, localizedColor, normalizeColor, priceToMinor, productImageUrl, visiblePhotos } from '../utils/productDisplay'
import './CartPage.css'

const messages = {
    ru: {
        title: 'Корзина', catalog: 'К каталогу', empty: 'Корзина пуста', clear: 'Очистить корзину',
        loading: 'Обновляем наличие и цены…', error: 'Не удалось обновить некоторые товары', retry: 'Повторить',
        item: 'Товар', itemError: 'Не удалось проверить наличие', missing: 'Товар или вариант недоступен', noStock: 'Нет в наличии',
        lowStock: 'Недостаточно товара', fix: (count: number) => 'Уменьшить количество до ' + count,
        unit: 'За единицу', subtotal: 'Сумма', total: 'Итого', remove: 'Удалить',
        more: 'Увеличить количество', less: 'Уменьшить количество', quantity: 'Количество',
        checkout: 'Оформить заказ', unavailable: 'Проверьте наличие и количество', noImage: 'Нет фото',
    },
    uz: {
        title: 'Savat', catalog: 'Katalogga', empty: 'Savat bo‘sh', clear: 'Savatni tozalash',
        loading: 'Narxlar va qoldiq yangilanmoqda…', error: 'Ayrim mahsulotlarni yangilab bo‘lmadi', retry: 'Qayta urinish',
        item: 'Mahsulot', itemError: 'Qoldiqni tekshirib bo‘lmadi', missing: 'Mahsulot yoki variant mavjud emas', noStock: 'Sotuvda yo‘q',
        lowStock: 'Qoldiq yetarli emas', fix: (count: number) => 'Miqdorni ' + count + ' gacha kamaytirish',
        unit: 'Bir dona narxi', subtotal: 'Summa', total: 'Jami', remove: 'Olib tashlash',
        more: 'Miqdorni oshirish', less: 'Miqdorni kamaytirish', quantity: 'Miqdor',
        checkout: 'Buyurtma berish', unavailable: 'Qoldiq va miqdorni tekshiring', noImage: 'Rasm yo‘q',
    },
}

type ProductResult = { status: 'ready'; product: Product } | { status: 'missing' | 'error' }

const fetchCartProduct = async (id: number, language: Language): Promise<ProductResult> => {
    try {
        return { status: 'ready', product: await productApi.getById(id, language) }
    } catch (error) {
        return { status: isAxiosError(error) && error.response?.status === 404 ? 'missing' : 'error' }
    }
}

const resolveLine = (line: CartLine, result: ProductResult | undefined) => {
    const product = result?.status === 'ready' ? result.product : undefined
    const variant = product?.variants.find((item) => item.id === line.variantId)
    const subtotal = variant && line.quantity <= variant.stock_qty
        ? priceToMinor(variant.price) * BigInt(line.quantity) : undefined
    return { line, product, variant, subtotal, result }
}

const CartRow = ({ entry, language }: { entry: ReturnType<typeof resolveLine>; language: Language }) => {
    const { line, product, variant, subtotal, result } = entry
    const { setQuantity, remove } = useCart()
    const [brokenImage, setBrokenImage] = useState<string>()
    const text = messages[language]
    const stock = variant?.stock_qty ?? 0
    const attributes = variant ? [localizedColor(variant.color, language, variant.color_key), variant.size].filter(Boolean).join(' · ') : ''
    const photo = product ? visiblePhotos(product, normalizeColor(variant?.color_key ?? ''))[0] : undefined
    const url = productImageUrl(photo?.image ?? null)

    return (
        <li className="cart-page__item">
            <div className="cart-page__photo">
                {url && url !== brokenImage
                    ? <img src={url} alt="" loading="lazy" onError={() => setBrokenImage(url)} />
                    : <span>{text.noImage}</span>}
            </div>
            <div className="cart-page__details">
                <h2>{product
                    ? <Link to={'/product/' + product.id}>{product.name}</Link>
                    : text.item + ' #' + line.productId}</h2>
                {variant && (
                    <>
                        {attributes && <p>{attributes}</p>}
                        <p className="cart-page__unit"><span className="cart-page__unit-label">{text.unit}: </span><PriceDisplay price={variant.price}
                            previous={variant.compare_at_price} percent={variant.discount_percent} language={language} /></p>
                    </>
                )}
                {(!variant || stock === 0 || line.quantity > stock) && (
                    <p className="cart-page__warning">{result?.status === 'error' ? text.itemError
                        : !variant ? text.missing : stock === 0 ? text.noStock : text.lowStock + ': ' + stock}</p>
                )}
                <div className="cart-page__controls" role="group" aria-label={text.quantity}>
                    <button type="button" aria-label={text.less} disabled={!stock || line.quantity <= 1}
                        onClick={() => setQuantity(line, Math.min(line.quantity - 1, stock), stock)}><Icon name="minus" size={17} /></button>
                    <span aria-live="polite">{line.quantity}</span>
                    <button type="button" aria-label={text.more} disabled={line.quantity >= stock}
                        onClick={() => setQuantity(line, line.quantity + 1, stock)}><Icon name="plus" size={17} /></button>
                </div>
                {stock > 0 && line.quantity > stock && (
                    <button type="button" onClick={() => setQuantity(line, stock, stock)}>{text.fix(stock)}</button>
                )}
                <p className="cart-page__subtotal">
                    {text.subtotal}: {subtotal === undefined ? '—' : formatMinorPrice(subtotal, language)}
                </p>
            </div>
            <button className="cart-page__remove" type="button" onClick={() => remove(line)} aria-label={text.remove} title={text.remove}><Icon name="trash" size={19} /></button>
        </li>
    )
}

const CartPage = () => {
    const { language } = useLanguage()
    const { lines, clear } = useCart()
    const text = messages[language]
    // New items are added on the product page. Quantity edits and removals need no refetch.
    const [productIds] = useState(() => Array.from(new Set(lines.map(({ productId }) => productId))))
    const [attempt, setAttempt] = useState(0)
    const [fresh, setFresh] = useState<{
        language: Language; attempt: number; products: Map<number, ProductResult>
    }>()
    const products = fresh?.language === language && fresh.attempt === attempt ? fresh.products : undefined

    useEffect(() => {
        if (!productIds.length) return
        let active = true
        // Let a disposed effect exit before it starts requests (including StrictMode replay).
        void Promise.resolve().then(async () => {
            if (!active) return
            const results = await Promise.all(productIds.map(async (id) =>
                [id, await fetchCartProduct(id, language)] as const,
            ))
            if (active) setFresh({ language, attempt, products: new Map(results) })
        })
        return () => { active = false }
    }, [productIds, language, attempt])

    const entries = products ? lines.map((line) => resolveLine(line, products.get(line.productId))) : []
    const hasError = entries.some(({ result }) => result?.status === 'error')
    const total = entries.length > 0 && entries.every(({ subtotal }) => subtotal !== undefined)
        ? entries.reduce((sum, { subtotal }) => sum + (subtotal ?? BigInt(0)), BigInt(0))
        : undefined

    return (
        <main className="cart-page shopping-bag">
            <header className="cart-page__header">
                <h1 className="store-heading">{text.title}</h1>
                {lines.length > 0 && <button className="cart-page__clear" type="button" onClick={clear}>{text.clear}</button>}
            </header>
            {!lines.length ? <section className="cart-page__panel cart-page__empty"><div className="account-icon"><Icon name="bag" size={30} /></div><h2>{text.empty}</h2><Link className="store-action" to="/catalog">{text.catalog}</Link></section> : !products ? (
                <p className="cart-page__panel" role="status">{text.loading}</p>
            ) : (
                <>
                    {hasError && (
                        <div className="cart-page__panel">
                            <p role="alert">{text.error}</p>
                            <button type="button" onClick={() => setAttempt((value) => value + 1)}>{text.retry}</button>
                        </div>
                    )}
                    <div className="shopping-bag__layout">
                        <ul className="cart-page__items">
                            {entries.map((entry) => (
                                <CartRow key={entry.line.variantId} entry={entry} language={language} />
                            ))}
                        </ul>
                        <footer className="cart-page__panel shopping-bag__summary">
                            <p aria-live="polite">
                                {text.total}: <strong>{total === undefined ? '—' : formatMinorPrice(total, language)}</strong>
                            </p>
                            {total !== undefined
                                ? <Link className="store-action" to="/checkout">{text.checkout}</Link>
                                : <button className="store-action" type="button" disabled>{text.checkout}</button>}
                            {total === undefined && <small className="cart-page__warning" role="status">{text.unavailable}</small>}
                        </footer>
                    </div>
                </>
            )}
        </main>
    )
}

export default CartPage
