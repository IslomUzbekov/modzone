import { useId, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Language } from '../contexts/LanguageContext'
import { ProductPreview } from '../types/product'
import { colorSwatches, normalizeColor, productImageUrl } from '../utils/productDisplay'
import PriceDisplay from './PriceDisplay'
import './ProductList.css'

interface ProductListProps {
    products: ProductPreview[]
    language: Language
}

const ProductCard = ({ product, language }: { product: ProductPreview; language: Language }) => {
    const titleId = useId()
    const { pathname, search } = useLocation()
    const colors = new Map<string, string>()
    for (const variant of product.variants ?? []) {
        const color = normalizeColor(variant.color_key)
        if (color && variant.stock_qty > 0) colors.set(color, variant.color.trim() || color)
    }
    const [failedUrl, setFailedUrl] = useState<string>()
    const photo = product.images?.find((image) => image.color === '') ?? product.images?.[0]
    const url = productImageUrl(photo?.image ?? product.image)
    const noImage = language === 'ru' ? 'Изображение недоступно' : 'Rasm mavjud emas'
    const ru = language === 'ru'

    return (
        <li className="product-card">
            <Link className="product-card__link" to={`/product/${product.id}`} aria-labelledby={titleId} state={{ from: pathname + search }}>
                <div className="product-card__media">
                    {url && url !== failedUrl
                        ? <img src={url} alt="" loading="lazy" onError={() => setFailedUrl(url)} />
                        : <span>{noImage}</span>}
                </div>
                <div className="product-card__body">
                    <h2 id={titleId}>{product.name}</h2>
                    <PriceDisplay price={product.price} previous={product.compare_at_price}
                        percent={product.discount_percent} language={language} />
                    {colors.size > 0 && <div className="product-card__colors">
                        {Array.from(colors).slice(0, 5).map(([key, label]) => <span key={key} role="img" aria-label={label} title={label}
                            style={{ backgroundColor: colorSwatches.get(key) }}>{colorSwatches.has(key) ? null : label.slice(0, 1)}</span>)}
                        {colors.size > 5 && <small>+{colors.size - 5}</small>}
                    </div>}
                    {product.stock <= 0 && <p className="product-card__unavailable">
                        {ru ? 'Нет в наличии' : 'Sotuvda yo‘q'}
                    </p>}
                </div>
            </Link>
        </li>
    )
}

const ProductList = ({ products, language }: ProductListProps) => (
    <ul className="product-list">
        {products.map((product) => <ProductCard key={product.id} product={product} language={language} />)}
    </ul>
)

export default ProductList
