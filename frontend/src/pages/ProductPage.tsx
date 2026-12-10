import { isAxiosError } from 'axios'
import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'

import { productApi } from '../api/productApi'
import { Language, useLanguage } from '../contexts/LanguageContext'
import { Product } from '../types/product'
import './ProductPage.css'

const messages = {
    ru: {
        loading: 'Загрузка…', invalid: 'Неверный номер товара', missing: 'Товар не найден',
        error: 'Не удалось загрузить товар', retry: 'Повторить', noImage: 'Изображение недоступно',
        photo: 'Фото', color: 'Цвет', size: 'Размер', noColor: 'Без цвета', noSize: 'Без размера',
        available: 'В наличии', unavailable: 'Нет в наличии', stock: 'Остаток', currency: 'сум',
        cart: 'Добавить в корзину',
    },
    uz: {
        loading: 'Yuklanmoqda…', invalid: 'Mahsulot raqami noto‘g‘ri', missing: 'Mahsulot topilmadi',
        error: 'Mahsulotni yuklab bo‘lmadi', retry: 'Qayta urinish', noImage: 'Rasm mavjud emas',
        photo: 'Surat', color: 'Rang', size: 'O‘lcham', noColor: 'Rangsiz', noSize: 'O‘lchamsiz',
        available: 'Sotuvda bor', unavailable: 'Sotuvda yo‘q', stock: 'Qoldiq', currency: 'so‘m',
        cart: 'Savatga qo‘shish',
    },
}

const mediaUrl = (url: string) => {
    const parsed = new URL(url, window.location.origin)
    return parsed.pathname.startsWith('/media/') ? parsed.pathname + parsed.search : url
}

const visiblePhotos = (product: Product, color: string) => {
    const general = product.images.filter((photo) => photo.color === '')
    const matching = color ? product.images.filter((photo) => photo.color === color) : []
    if (matching.length) return matching
    if (general.length) return general
    if (!color && product.images.length) return product.images
    // The legacy photo has no color metadata. Use it only if there is no gallery.
    return !product.images.length && product.image
        ? [{ id: 0, image: product.image, alt: '', color: '' }]
        : []
}

const Gallery = ({ product, color, language }: { product: Product; color: string; language: Language }) => {
    const [photoId, setPhotoId] = useState<number>()
    const [failedUrl, setFailedUrl] = useState<string>()
    const text = messages[language]
    const photos = useMemo(() => visiblePhotos(product, color), [product, color])
    const photo = photos.find(({ id }) => id === photoId) ?? photos[0]
    const url = photo ? mediaUrl(photo.image) : undefined

    useEffect(() => {
        // Clear the old selection when it no longer belongs to the gallery.
        setPhotoId((id) => photos.some((item) => item.id === id) ? id : undefined)
    }, [photos])

    return (
        <div className="product-details__gallery">
            <div className="product-details__photo">
                {url && url !== failedUrl ? (
                    <img src={url} alt={photo.alt || product.name} onError={() => setFailedUrl(url)} />
                ) : <span>{text.noImage}</span>}
            </div>
            {photos.length > 1 && (
                <div className="product-details__choices">
                    {photos.map((item, index) => (
                        <button key={item.id} type="button" aria-label={text.photo + ' ' + (index + 1)}
                            aria-pressed={item.id === photo.id} onClick={() => setPhotoId(item.id)}>
                            <img src={mediaUrl(item.image)} alt="" />
                        </button>
                    ))}
                </div>
            )}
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

    if (status === 'loading') return <p role="status">{text.loading}</p>
    if (status === 'missing') return <p role="alert">{text.missing}</p>
    if (status === 'error') return (
        <div className="product-details__error">
            <p role="alert">{text.error}</p>
            <button type="button" onClick={() => setAttempt((value) => value + 1)}>{text.retry}</button>
        </div>
    )
    if (!product) return null

    const variant = product.variants.find((item) => item.id === variantId)
    const colors = new Map<string, string>()
    for (const item of product.variants) {
        if (!colors.has(item.color_key)) colors.set(item.color_key, item.color.trim())
    }
    const color = variant?.color_key ?? product.variants[0]?.color_key ?? ''
    const sizes = new Map(product.variants.filter((item) => item.color_key === color)
        .map((item) => [item.size, item]))
    const price = variant?.price ?? product.price

    return (
        <article className="product-details">
            <Gallery product={product} color={variant?.color_key ?? ''} language={language} />
            <div className="product-details__info">
                <h1>{product.name}</h1>
                <div aria-live="polite">
                    {price !== null && (
                        <p className="product-details__price">
                            {Number(price).toLocaleString(language === 'ru' ? 'ru-RU' : 'uz-UZ')}{' '}
                            {text.currency}
                        </p>
                    )}
                    <p className="product-details__availability">
                        {variant ? text.available : text.unavailable}
                    </p>
                    {variant && <p>{text.stock}: {variant.stock_qty}</p>}
                </div>
                {Array.from(colors.keys()).some(Boolean) && (
                    <fieldset>
                        <legend>{text.color}</legend>
                        <div className="product-details__choices">
                            {Array.from(colors).map(([key, name]) => {
                                const options = product.variants.filter((item) => item.color_key === key && item.stock_qty > 0)
                                return (
                                    <button key={key} type="button" disabled={!options.length}
                                        aria-pressed={variant?.color_key === key}
                                        onClick={() => setVariantId(
                                            (options.find((item) => item.size === variant?.size) ?? options[0])?.id,
                                        )}>
                                        {name || text.noColor}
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
                                <button key={item.id} type="button" disabled={item.stock_qty <= 0}
                                    aria-pressed={item.id === variantId} onClick={() => setVariantId(item.id)}>
                                    {size || text.noSize}
                                </button>
                            ))}
                        </div>
                    </fieldset>
                )}
                {product.description && <p className="product-details__description">{product.description}</p>}
                <button className="product-details__cart" type="button" disabled>{text.cart}</button>
            </div>
        </article>
    )
}

const ProductPage = () => {
    const { id } = useParams<{ id: string }>()
    const { language } = useLanguage()
    const productId = Number(id)
    if (!id || !/^\d+$/.test(id) || !Number.isSafeInteger(productId) || productId <= 0) {
        return <p role="alert">{messages[language].invalid}</p>
    }
    return <ProductDetails key={productId} id={productId} language={language} />
}

export default ProductPage
