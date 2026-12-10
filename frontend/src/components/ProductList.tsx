// src/components/ProductList.ts
import { Product } from '../types/product'

interface ProductListProps {
    products: Product[]
    language: 'ru' | 'uz'
}

const getImageUrl = (url: string | null): string | undefined => {
    if (!url) return undefined

    const parsed = new URL(url, window.location.origin)

    if (parsed.pathname.startsWith('/media/')) {
        return `${parsed.pathname}${parsed.search}`
    }

    return url
}

const ProductList = ({ products, language }: ProductListProps) => (
    <div className="product-list">
        {products.map((product) => (
            <div key={product.id} className="product-item">
                {product.image ? (
                    <img
                        src={getImageUrl(product.image)}
                        alt={product.name || (language === 'ru' ? 'Товар' : 'Mahsulot')}
                    />
                ) : (
                    <div>
                        {language === 'ru'
                            ? 'Изображение недоступно'
                            : 'Rasm mavjud emas'}
                    </div>
                )}
                <h2>{product.name}</h2>
                <p>{product.description}</p>
                <p>
                    {product.price === null ? '—' : Number(product.price).toLocaleString('ru-RU') + ' '}
                    {product.price !== null && (language === 'ru' ? 'сум' : 'so‘m')}
                </p>
                <button type="button" disabled>
                    {language === 'ru' ? 'Добавить в корзину' : 'Savatga qo‘shish'}
                </button>
            </div>
        ))}
    </div>
)

export default ProductList
