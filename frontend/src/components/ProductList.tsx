import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { Language } from '../contexts/LanguageContext'
import { Product } from '../types/product'
import { formatProductPrice, productImageUrl } from '../utils/productDisplay'
import './ProductList.css'

interface ProductListProps {
    products: Product[]
    language: Language
}

const ProductCard = ({ product, language }: { product: Product; language: Language }) => {
    const titleId = useId()
    const [failedUrl, setFailedUrl] = useState<string>()
    const photo = product.images.find((image) => image.color === '') ?? product.images[0]
    const url = productImageUrl(photo?.image ?? product.image)
    const noImage = language === 'ru' ? 'Изображение недоступно' : 'Rasm mavjud emas'
    const noPrice = language === 'ru' ? 'Цена не указана' : 'Narx ko‘rsatilmagan'

    return (
        <li className="product-card">
            <Link className="product-card__link" to={`/product/${product.id}`} aria-labelledby={titleId}>
                <div className="product-card__media">
                    {url && url !== failedUrl
                        ? <img src={url} alt="" loading="lazy" onError={() => setFailedUrl(url)} />
                        : <span>{noImage}</span>}
                </div>
                <div className="product-card__body">
                    <h2 id={titleId}>{product.name}</h2>
                    <p className={product.price === null ? 'product-card__price--missing' : 'product-card__price'}>
                        {product.price === null ? noPrice : formatProductPrice(product.price, language)}
                    </p>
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
