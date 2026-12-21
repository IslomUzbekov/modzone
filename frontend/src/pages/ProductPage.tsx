import ProductList from '../components/ProductList'
import { useStorefront } from '../contexts/StorefrontContext'
import ProductReviews from '../components/ProductReviews'
import { isAxiosError } from 'axios'
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'

import { productApi } from '../api/productApi'
import Icon from '../components/Icon'
import FavoriteButton from '../components/FavoriteButton'
import PriceDisplay from '../components/PriceDisplay'
import SizeChart from '../components/SizeChart'
import StoreDialog from '../components/StoreDialog'
import { BloomIcon } from '../design/bloom-icon'
import { useCart } from '../contexts/CartContext'
import { Language, useLanguage } from '../contexts/LanguageContext'
import { Product, ProductVariant } from '../types/product'
import { getTelegramApp, productShareLink } from '../utils/telegram'
import { colorSwatch, localizedColor, normalizeColor, productImageUrl, visiblePhotos } from '../utils/productDisplay'
import './ProductPage.css'
import './Discovery.css'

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

function ShareProduct({ product, language }: { product: Product; language: Language }) {
    const [link, setLink] = useState<string>()
    const title = language === 'ru' ? 'Поделиться товаром' : 'Mahsulotni ulashish'
    async function share() {
        const url = productShareLink(product.id)
        if (navigator.share) {
            try {
                await navigator.share({ title: product.name, url })
                return
            } catch (error) {
                if (error instanceof DOMException && error.name === 'AbortError') return
            }
        }
        setLink(url)
    }
    return <>
        <button type="button" className="store-icon-button customer-share" aria-label={title} onClick={() => void share()}>
            <BloomIcon name="share" />
        </button>
        {link && <StoreDialog title={title} closeLabel={language === 'ru' ? 'Закрыть' : 'Yopish'} onClose={() => setLink(undefined)}>
            <input aria-label={language === 'ru' ? 'Ссылка на товар' : 'Mahsulot havolasi'} value={link} readOnly onFocus={(event) => event.currentTarget.select()} />
        </StoreDialog>}
    </>
}

const Gallery = ({ product, color, language }: { product: Product; color: string; language: Language }) => {
    const { state } = useLocation()
    const from: unknown = state?.from
    const back = typeof from === 'string' && /^\/(?:$|catalog(?:\?|$)|category\/\d+(?:\?|$))/.test(from) ? from : '/catalog'
    const [photoId, setPhotoId] = useState<number>()
    const [failed, setFailed] = useState<ReadonlySet<string>>(new Set())
    const touch = useRef<{ x: number; y: number } | undefined>(undefined)
    const text = messages[language]
    const photos = useMemo(() => visiblePhotos(product, color), [product, color])
    const photo = photos.find(({ id }) => id === photoId) ?? photos[0]
    const showThumbnails = photos.length > 1
    const url = productImageUrl(photo?.image ?? (!product.images.length ? product.image : null))

    useEffect(() => {
        // Clear the old selection when it no longer belongs to the gallery.
        setPhotoId((id) => photos.some((item) => item.id === id) ? id : undefined)
    }, [photos])

    return (
        <div className="product-details__gallery" data-thumbnails={showThumbnails || undefined}>
            {!getTelegramApp()?.BackButton && <Link className="store-icon-button" to={back}
                aria-label={language === 'ru' ? 'Вернуться в каталог' : 'Katalogga qaytish'}><Icon name="back" /></Link>}
            <FavoriteButton id={product.id} language={language} />
            <div className="product-details__photo" onTouchStart={event => {
                const finger = event.touches[0]
                touch.current = { x: finger.clientX, y: finger.clientY }
            }} onTouchEnd={event => {
                const start = touch.current
                touch.current = undefined
                if (!start || photos.length < 2) return
                const finger = event.changedTouches[0]
                const dx = finger.clientX - start.x
                if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(finger.clientY - start.y)) return
                const index = photos.findIndex(item => item.id === photo?.id)
                setPhotoId(photos[(index + (dx < 0 ? 1 : photos.length - 1)) % photos.length].id)
            }}>
                {url && !failed.has(url) ? (
                    <img key={url} src={url} alt={photo?.alt || product.name}
                        onError={() => setFailed((previous) => new Set(previous).add(url))} />
                ) : <span className="product-details__photo-empty">{text.noImage}</span>}
            </div>
            {showThumbnails && (
                <div className="product-details__choices product-details__thumbnails">
                    {photos.map((item, index) => (
                        <button key={item.id} type="button" aria-label={text.photo + ' ' + (index + 1)}
                            aria-pressed={item.id === photo?.id} onClick={() => setPhotoId(item.id)}>
                        </button>
                    ))}
                </div>
            )}
        </div>
    )
}

const PurchaseBar = ({ children }: { children: ReactNode }) => (
    <div className="product-details__bar">{children}</div>
)

const CartPurchase = ({ productId, variant, language }: {
    productId: number; variant: ProductVariant; language: Language
}) => {
    const { lines, add } = useCart()
    const navigate = useNavigate()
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
            <PurchaseBar>
                <button className="product-details__cart store-secondary" type="button" disabled={!count} onClick={() => {
                    add(item, count, variant.stock_qty)
                    setQuantity(1)
                    setAdded(true)
                }}>
                    <Icon name={added ? 'check' : 'bag'} size={19} />
                    <span>{text.cart}</span>
                </button>
                <button className="product-details__buy store-action" type="button" disabled={variant.stock_qty < 1} onClick={() => {
                    const intent = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
                    navigate('/checkout?buy=' + [productId, variant.id, Math.min(quantity, variant.stock_qty), intent].join('.'))
                }}>{language === 'ru' ? 'Купить сейчас' : 'Hozir sotib olish'}</button>
            </PurchaseBar>
        </div>
    )
}

const ProductDetails = ({ id, language }: { id: number; language: Language }) => {
    const text = messages[language]
    const { data: storefront, loading: storeLoading } = useStorefront()
    const [similar, setSimilar] = useState<Product[]>([])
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

    const category = product?.category
    const storefrontReady = !!storefront && !storeLoading
    useEffect(() => {
        if (!category || !storefrontReady) return
        const controller = new AbortController()
        productApi.list(language, new URLSearchParams({ category: String(category) }).toString(), controller.signal)
            .then(({ results }) => { if (!controller.signal.aborted) setSimilar(results.filter(item => item.id !== id).slice(0, 4)) })
            .catch(() => { if (!controller.signal.aborted) setSimilar([]) })
        return () => controller.abort()
    }, [category, id, language, storefrontReady])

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
                <div className="product-details__title"><h1 className="store-heading">{product.name}</h1><ShareProduct product={product} language={language} /></div>
                {product.review_average != null && !!product.review_count && <a className="product-details__rating" href="#reviews">
                    <Icon name="star" size={15} /> {product.review_average.toLocaleString(language === 'ru' ? 'ru-RU' : 'uz-UZ')} ({product.review_count})
                </a>}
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
                </div>
                {Array.from(colors.keys()).some(Boolean) && (
                    <fieldset>
                        <legend>{text.color}<span>{localizedColor(colors.get(color) ?? '', language, color)}</span></legend>
                        <div className="product-details__choices">
                            {Array.from(colors).map(([key, name]) => {
                                const options = product.variants.filter((item) => normalizeColor(item.color_key) === key && item.stock_qty > 0)
                                const hex = colorSwatch(key)
                                const selected = Boolean(variant) && color === key
                                return (
                                    <button className="store-chip product-details__color" key={key} type="button" disabled={!options.length}
                                        aria-pressed={selected} aria-label={localizedColor(name, language, key) || text.noColor}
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
                {product.size_chart && <SizeChart chart={product.size_chart} language={language} />}
                {variant
                    ? <CartPurchase key={variant.id} productId={product.id} variant={variant} language={language} />
                    : <PurchaseBar><button className="product-details__cart store-action" type="button" disabled>
                        <Icon name="bag" size={19} />{text.cart}
                    </button></PurchaseBar>}
                {product.description && <details className="product-details__information" open>
                    <summary><Icon name="info" size={19} />{language === 'ru' ? 'Описание' : 'Tavsif'}<Icon name="right" size={16} /></summary>
                    <p className="product-details__description">{product.description}</p>
                </details>}
                {storefront?.contacts?.terms && <details className="product-details__information">
                    <summary><Icon name="truck" size={19} />{language === 'ru' ? 'Доставка и возврат' : 'Yetkazish va qaytarish'}<Icon name="right" size={16} /></summary>
                    <p>{storefront.contacts.terms}</p>
                </details>}
                <ProductReviews productId={product.id} language={language} />
                {!!similar.length && <section className="home-section" aria-labelledby="similar-heading">
                    <header className="home-section__heading"><h2 id="similar-heading">
                        {language === 'ru' ? 'Похожие товары' : 'O‘xshash mahsulotlar'}</h2></header>
                    <ProductList products={similar} language={language} layout="rail" />
                </section>}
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
