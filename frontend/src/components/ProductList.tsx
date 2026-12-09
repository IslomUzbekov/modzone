// src/components/ProductList.ts
import { Product } from '../types/product'

interface ProductListProps {
    products: Product[]
}

const getImageUrl = (url: string | null): string | undefined => {
    if (!url) return undefined

    const parsed = new URL(url, window.location.origin)

    if (parsed.pathname.startsWith('/media/')) {
        return `${parsed.pathname}${parsed.search}`
    }

    return url
}

const ProductList = ({ products }: ProductListProps) => (
    <div className="product-list">
        {products.map((product) => (
            <div key={product.id} className="product-item">
                {product.image ? (
                    <img
                        src={getImageUrl(product.image)}
                        alt={product.name || 'Товар'}
                    />
                ) : (
                    <div>Изображение не доступно</div>
                )}
                <h2>{product.name}</h2>
                <p>{product.description}</p>
                <p>{Number(product.price).toLocaleString('ru-RU')} so‘m</p>
                <button>Добавить в корзину</button>
            </div>
        ))}
    </div>
)

export default ProductList
