import { isAxiosError } from 'axios'
import { CSSProperties, ReactNode, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'

import { productApi } from '../api/productApi'
import Icon from '../components/Icon'
import PriceDisplay from '../components/PriceDisplay'
import { useCart } from '../contexts/CartContext'
import { Language, useLanguage } from '../contexts/LanguageContext'
import { Product, ProductVariant } from '../types/product'
import { getTelegramApp } from '../utils/telegram'
import { colorSwatch, formatMinorPrice, localizedColor, priceToMinor, normalizeColor, productImageUrl, visiblePhotos } from '../utils/productDisplay'
import './ProductPage.css'

const messages = {
    ru: {
        loading: 'Загрузка…', invalid: 'Неверный номер товара', missing: 'Товар не найден',
        error: 'Не удалось загрузить товар', retry: 'Повторить', noImage: 'Изображение недоступно',
        photo: 'Фото', color: 'Цвет', size: 'Размер', noColor: 'Без цвета', noSize: 'Без размера',
        available: 'В наличии', unavailable: 'Нет в наличии', stock: 'Остаток',
        cart: 'Добавить в корзину', quantity: 'Количество', added: 'Добавлено в корзину',
        increase: 'Увеличить количество', decrease: 'Уменьшить количество',
        limit: 'Достигнут доступный остаток',
    },
    uz: {
        loading: 'Yuklanmoqda…', invalid: 'Mahsulot raqami noto‘g‘ri', missing: 'Mahsulot topilmadi',
        error: 'Mahsulotni yuklab bo‘lmadi', retry: 'Qayta urinish', noImage: 'Rasm mavjud emas',
        photo: 'Surat', color: 'Rang', size: 'O‘lcham', noColor: 'Rangsiz', noSize: 'O‘lchamsiz',
        available: 'Sotuvda bor', unavailable: 'Sotuvda yo‘q', stock: 'Qoldiq',
        cart: 'Savatga qo‘shish', quantity: 'Miqdor', added: 'Savatga qo‘shildi',
        increase: 'Miqdorni oshirish', decrease: 'Miqdorni kamaytirish',
        limit: 'Mavjud qoldiq chegarasiga yetildi',
    },
}

const Gallery = ({ product, color, language }: { product: Product; color: string; language: Language }) => {
    const { state } = useLocation()
    const from: unknown = state?.from
    const back = typeof from === 'string' && /^\/(?:$|catalog(?:\?|$)|category\/\d+(?:\?|$))/.test(from) ? from : '/catalog'
    const [photoId, setPhotoId] = useState<number>()
    const [failed, setFailed] = useState<ReadonlySet<string>>(new Set())
    const [aspect, setAspect] = useState<number>()
    const text = messages[language]
    const photos = useMemo(() => visiblePhotos(product, color), [product, color])
    const photo = photos.find(({ id }) => id === photoId) ?? photos[0]
    // Reserve the thumbnail row across color changes if any color has a gallery.
    const grouped = new Set(product.images.map(({ color }) => normalizeColor(color)))
    const showThumbnails = photos.length > 1 || grouped.size < product.images.length
    const url = photo ? productImageUrl(photo.image) : undefined

    useEffect(() => {
        // Clear the old selection when it no longer belongs to the gallery.
        setPhotoId((id) => photos.some((item) => item.id === id) ? id : undefined)
    }, [photos])

    return (
        <div className="product-details__gallery">
            {!getTelegramApp()?.BackButton && <Link className="store-icon-button" to={back}
                aria-label={language === 'ru' ? 'Вернуться в каталог' : 'Katalogga qaytish'}><Icon name="back" /></Link>}
            <div className="product-details__photo" style={{ '--photo-aspect': aspect } as CSSProperties}>
                {url && !failed.has(url) ? (
                    <img key={url} src={url} alt={photo.alt || product.name} onLoad={({ currentTarget }) => {
                        const { naturalWidth, naturalHeight } = currentTarget
                        if (naturalWidth && naturalHeight) setAspect((previous) => previous ?? naturalWidth / naturalHeight)
                    }} onError={() => setFailed((previous) => new Set(previous).add(url))} />
                ) : <span className="product-details__photo-empty">{text.noImage}</span>}
            </div>
            {showThumbnails && (
                <div className="product-details__choices product-details__thumbnails">
                    {photos.map((item, index) => (
                        <button key={item.id} type="button" aria-label={text.photo + ' ' + (index + 1)}
                            aria-pressed={item.id === photo?.id} onClick={() => setPhotoId(item.id)}>
                            {failed.has(productImageUrl(item.image) ?? '') ? <Icon name="info" size={17} />
                                : <img src={productImageUrl(item.image)} alt="" loading="lazy" />}
                        </button>
                    ))}
                </div>
            )}
        </div>
    )
}

const PurchaseBar = ({ children, language }: { children: ReactNode; language: Language }) => (
    <div className="product-details__bar">
        {children}
        <Link className="store-icon-button product-details__bag" to="/cart"
            aria-label={language === 'ru' ? 'Открыть корзину' : 'Savatni ochish'}><Icon name="bag" /></Link>
    </div>
)

const CartPurchase = ({ productId, variant, language }: {
    productId: number; variant: ProductVariant; language: Language
}) => {
    const { lines, add } = useCart()
    const text = messages[language]
    const item = { productId, variantId: variant.id }
    const inCart = lines.find((line) => line.productId === productId && line.variantId === variant.id)?.quantity ?? 0
    const remaining = Math.max(0, variant.stock_qty - inCart)
    const [quantity, setQuantity] = useState(1)
    const [added, setAdded] = useState(false)
    const count = Math.min(quantity, remaining)

    const updateQuantity = (next: number) => {
        setQuantity(next)
        setAdded(false)
    }

    return (
        <div className="product-details__purchase">
            <div className="product-details__choices" role="group" aria-label={text.quantity}>
                <button type="button" aria-label={text.decrease} disabled={count <= 1}
                    onClick={() => updateQuantity(count - 1)} className="store-icon-button"><Icon name="minus" size={18} /></button>
                <span className="product-details__quantity">{count}</span>
                <button type="button" aria-label={text.increase} disabled={count >= remaining}
                    onClick={() => updateQuantity(count + 1)} className="store-icon-button"><Icon name="plus" size={18} /></button>
                <span className="product-details__feedback" role="status">
                    {!remaining ? text.limit : added ? text.added : ''}
                </span>
            </div>
            <PurchaseBar language={language}>
                {count > 0 && <div className="product-details__bar-total">
                    <span>{language === 'ru' ? 'Сумма' : 'Summa'}</span>
                    <strong className="product-details__bar-total-value">{formatMinorPrice(priceToMinor(variant.price) * BigInt(count), language)}</strong>
                </div>}
                <button className="product-details__cart store-action" type="button" disabled={!count} onClick={() => {
                    add(item, count, variant.stock_qty)
                    setQuantity(1)
                    setAdded(true)
                }}>
                    <Icon name={added ? 'check' : 'bag'} size={19} />
                    <span>{text.cart}</span>
                </button>
            </PurchaseBar>
        </div>
    )
}

const ProductDetails = ({ id, language }: { id: number; language: Language }) => {
    const text = messages[language]
    const [product, setProduct] = useState<Product>()
    const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading')
    const [attempt, setAttempt] = useState(0)
    const [variantId, setVariantId] = useState<number>()

    useEffect(() => {
        let active = true
        setStatus('loading')
        productApi.getById(id, language).then((data) => {
            if (!active) return
            setProduct(data)
            setVariantId((previous) => {
                const available = data.variants.filter((item) => item.stock_qty > 0)
                return (available.find((item) => item.id === previous) ?? available[0])?.id
            })
            setStatus('ready')
        }).catch((error: unknown) => {
            if (!active) return
            setStatus(isAxiosError(error) && error.response?.status === 404 ? 'missing' : 'error')
        })
        return () => { active = false }
    }, [id, language, attempt])

    if (status === 'loading') return (
        <div className="product-details__notice" role="status">
            <span className="product-details__loading-dot" aria-hidden="true" />
            {text.loading}
        </div>
    )
    if (status === 'missing') return <p className="product-details__notice" role="alert">{text.missing}</p>
    if (status === 'error') return (
        <div className="product-details__notice product-details__error">
            <p role="alert">{text.error}</p>
            <button type="button" onClick={() => setAttempt((value) => value + 1)}>{text.retry}</button>
        </div>
    )
    if (!product) return null

    const variant = product.variants.find((item) => item.id === variantId)
    const colors = new Map<string, string>()
    for (const item of product.variants) {
        const key = normalizeColor(item.color_key)
        if (!colors.has(key)) colors.set(key, item.color.trim())
    }
    const color = normalizeColor(variant?.color_key ?? product.variants[0]?.color_key ?? '')
    const sizes = new Map(product.variants.filter((item) => normalizeColor(item.color_key) === color)
        .map((item) => [item.size, item]))
    const price = variant?.price ?? product.price

    return (
        <article className="product-details">
            <Gallery product={product} color={variant ? color : ''} language={language} />
            <div className="product-details__info">
                <h1 className="store-heading">{product.name}</h1>
                <div className="product-details__summary" aria-live="polite">
                    {price !== null && (
                        <p className="product-details__price">
                            <PriceDisplay price={price} previous={variant ? variant.compare_at_price : product.compare_at_price}
                                percent={variant ? variant.discount_percent : product.discount_percent} language={language} />
                        </p>
                    )}
                    <p className="product-details__availability" data-available={Boolean(variant)}>
                        {variant ? text.available : text.unavailable}
                    </p>
                    {variant && <p className="product-details__stock">{text.stock}: {variant.stock_qty}</p>}
                </div>
                {Array.from(colors.keys()).some(Boolean) && (
                    <fieldset>
                        <legend>{text.color}</legend>
                        <div className="product-details__choices">
                            {Array.from(colors).map(([key, name]) => {
                                const options = product.variants.filter((item) => normalizeColor(item.color_key) === key && item.stock_qty > 0)
                                const hex = colorSwatch(key)
                                const selected = Boolean(variant) && color === key
                                return (
                                    <button className="store-chip product-details__color" key={key} type="button" disabled={!options.length}
                                        aria-pressed={selected}
                                        onClick={() => setVariantId(
                                            (options.find((item) => item.size === variant?.size) ?? options[0])?.id,
                                        )}>
                                        <span
                                            className="product-details__swatch"
                                            aria-hidden="true"
                                            style={hex ? { backgroundColor: hex } : undefined}
                                        >
                                            {hex ? '' : '?'}
                                        </span>
                                        <span>{localizedColor(name, language, key) || text.noColor}</span>
                                    </button>
                                )
                            })}
                        </div>
                    </fieldset>
                )}
                {Array.from(sizes.keys()).some(Boolean) && (
                    <fieldset>
                        <legend>{text.size}</legend>
                        <div className="product-details__choices">
                            {Array.from(sizes).map(([size, item]) => (
                                <button className="store-chip product-details__size" key={item.id} type="button" disabled={item.stock_qty <= 0}
                                    aria-pressed={item.id === variantId} onClick={() => setVariantId(item.id)}>
                                    {size || text.noSize}
                                </button>
                            ))}
                        </div>
                    </fieldset>
                )}
                {variant
                    ? <CartPurchase key={variant.id} productId={product.id} variant={variant} language={language} />
                    : <PurchaseBar language={language}><button className="product-details__cart store-action" type="button" disabled>
                        <Icon name="bag" size={19} />{text.cart}
                    </button></PurchaseBar>}
                {product.description && <details className="product-details__information">
                    <summary><Icon name="info" size={19} />{language === 'ru' ? 'Описание' : 'Tavsif'}<Icon name="right" size={16} /></summary>
                    <p className="product-details__description">{product.description}</p>
                </details>}
                <section className="product-details__information product-details__reviews">
                    <h2>{language === 'ru' ? 'Отзывы' : 'Sharhlar'}</h2>
                    <p>{language === 'ru' ? 'Отзывов пока нет.' : 'Hozircha sharhlar yo‘q.'}</p>
                </section>
            </div>
        </article>
    )
}

const ProductPage = () => {
    const { id } = useParams<{ id: string }>()
    const { language } = useLanguage()
    const productId = Number(id)
    if (!id || !/^\d+$/.test(id) || !Number.isSafeInteger(productId) || productId <= 0) {
        return <p className="product-details__notice" role="alert">{messages[language].invalid}</p>
    }
    return <ProductDetails key={productId} id={productId} language={language} />
}

export default ProductPage
