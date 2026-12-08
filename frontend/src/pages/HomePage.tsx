// src/pages/HomePage.tsx
// Главная страница

import { useEffect, useState } from 'react'
import { productApi } from '../api/productApi'
import PageTitle from '../components/common/PageTitle'
import ProductList from '../components/ProductList'
import { Product } from '../types/product'

const HomePage = () => {
    const [products, setProducts] = useState<Product[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const fetchProducts = async () => {
        try {
            setLoading(true)
            const data = await productApi.getAll()
            setProducts(data)
        } catch (err) {
            if (err instanceof Error) {
                setError(err.message)
            } else {
                setError('Ошибка загрузки данных.')
            }
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        fetchProducts()
    }, [])

    if (loading) return <p>Загрузка...</p>
    if (error) return <p style={{ color: 'red' }}>{error}</p>

    return (
        <div>
            <PageTitle title="Каталог товаров" />
            {products.length ? <ProductList products={products} /> : <p>Нет доступных товаров</p>}
        </div>
    )
}

export default HomePage
