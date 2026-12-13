import { useId, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Language } from '../contexts/LanguageContext'
import { ProductPreview } from '../types/product'
import { colorSwatch, localizedColor, normalizeColor, productImageUrl } from '../utils/productDisplay'
import FavoriteButton from './FavoriteButton'
import Icon from './Icon'
import PriceDisplay from './PriceDisplay'
import './ProductList.css'

interface ProductListProps {
    products: ProductPreview[]
    language: Language
    layout?: 'rail' | 'preview'
    titleTag?: 'h2' | 'h3'
    onSelect?: () => void
    imageOnly?: boolean
}

const ProductCard = ({ product, language, titleTag: Title, onSelect, imageOnly }: { product: ProductPreview; language: Language; titleTag: 'h2' | 'h3'; onSelect?: () => void; imageOnly?: boolean }) => {
    const titleId = useId()
    const { pathname, search } = useLocation()
    const colors = new Map<string, string>()
    for (const variant of product.variants ?? []) {
        const color = normalizeColor(variant.color_key)
        if (color && variant.stock_qty > 0) colors.set(color, localizedColor(variant.color, language, color))
    }
    const [failedUrl, setFailedUrl] = useState<string>()
    const photo = product.images?.find((image) => image.color === '') ?? product.images?.[0]
    const url = productImageUrl(photo?.image ?? product.image)
    const noImage = language === 'ru' ? 'Изображение недоступно' : 'Rasm mavjud emas'
    const ru = language === 'ru'

    return (
        <li className="product-card" data-image-only={imageOnly || undefined}>
            <Link className="product-card__link" to={`/product/${product.id}`} aria-labelledby={imageOnly ? undefined : titleId} aria-label={imageOnly ? product.name : undefined} onClick={onSelect} state={{ from: pathname + search }}>
                <div className="product-card__media">
                    {url && url !== failedUrl
                        ? <img src={url} alt="" loading="lazy" onError={() => setFailedUrl(url)} />
                        : <span>{noImage}</span>}
                    {!imageOnly && product.discount_percent != null && product.discount_percent > 0 &&
                        <span className="product-card__discount">−{product.discount_percent}%</span>}
                </div>
                {!imageOnly && <div className="product-card__body">
                    <Title id={titleId} className="product-card__title">{product.name}</Title>
                    <PriceDisplay price={product.price} previous={product.compare_at_price}
                        language={language} />
                    <div className="product-card__meta">
                    {product.review_average != null && !!product.review_count && <span className="product-card__rating">
                        <Icon name="star" size={15} />{product.review_average.toLocaleString(ru ? 'ru-RU' : 'uz-UZ', {
                            minimumFractionDigits: 1, maximumFractionDigits: 1,
                        })} ({product.review_count})
                    </span>}
                    {colors.size > 0 && <div className="product-card__colors">
                        {Array.from(colors).slice(0, 5).map(([key, label]) => <span key={key} role="img" aria-label={label} title={label}
                            style={{ backgroundColor: colorSwatch(key) }}>{colorSwatch(key) ? null : label.slice(0, 1)}</span>)}
                        {colors.size > 5 && <small>+{colors.size - 5}</small>}
                    </div>}
                    {product.stock <= 0 && <p className="product-card__unavailable">
                        {ru ? 'Нет в наличии' : 'Sotuvda yo‘q'}
                    </p>}
                    </div>
                </div>}
            </Link>
            <FavoriteButton id={product.id} language={language} />
        </li>
    )
}

const ProductList = ({ products, language, layout, titleTag = 'h2', onSelect, imageOnly }: ProductListProps) => (
    <ul className={layout ? 'product-list product-list--' + layout : 'product-list'}>
        {products.map((product) => <ProductCard key={product.id} product={product} language={language} titleTag={titleTag} onSelect={onSelect} imageOnly={imageOnly} />)}
    </ul>
)

export default ProductList
