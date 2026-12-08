// src/components/ProductList.ts
import { Product } from '../types/product'

interface ProductListProps {
    products: Product[]
}

const ProductList = ({ products }: ProductListProps) => (
    <div className="product-list">
        {products.map((product) => (
            <div key={product.id} className="product-item">
                {product.image ? (
                    <img src={product.image} alt={product.name || 'Товар'} />
                ) : (
                    <div>Изображение не доступно</div>
                )}
                <h2>{product.name}</h2>
                <p>{product.description}</p>
                <p>{product.price} ₽</p>
                <button>Добавить в корзину</button>
            </div>
        ))}
    </div>
)

export default ProductList
