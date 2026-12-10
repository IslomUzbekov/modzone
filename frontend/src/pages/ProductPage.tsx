// src/pages/ProductPage.tsx
// Cтраница продукта

import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'

import { productApi } from '../api/productApi'
import PageTitle from '../components/common/PageTitle'
import ProductList from '../components/ProductList'
import { useLanguage } from '../contexts/LanguageContext'
import { Product } from '../types/product'

const ProductPage = () => {
    const { id } = useParams<{ id: string }>()
    const { language } = useLanguage()

    const [product, setProduct] = useState<Product | null>(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    useEffect(() => {
        let active = true

        setLoading(true)
        setError(null)

        const productId = Number(id)

        if (!id || !Number.isSafeInteger(productId) || productId <= 0) {
            setError(language === 'ru'
                ? 'Неверный номер товара'
                : 'Mahsulot raqami noto‘g‘ri')
            setLoading(false)
            return
        }

        productApi.getById(productId, language)
            .then((data) => {
                if (active) setProduct(data)
            })
            .catch(() => {
                if (active) {
                    setError(language === 'ru'
                        ? 'Не удалось загрузить товар'
                        : 'Mahsulotni yuklab bo‘lmadi')
                }
            })
            .finally(() => {
                if (active) setLoading(false)
            })

        return () => {
            active = false
        }
    }, [id, language])

    if (loading) {
        return <p>{language === 'ru' ? 'Загрузка...' : 'Yuklanmoqda...'}</p>
    }

    if (error) return <p role="alert">{error}</p>

    if (!product) {
        return <p>{language === 'ru'
            ? 'Товар не найден'
            : 'Mahsulot topilmadi'}</p>
    }

    return (
        <div>
            <PageTitle title={
                language === 'ru' ? 'Информация о товаре' : 'Mahsulot haqida'
            } />
            <ProductList products={[product]} language={language} />
        </div>
    )
}

export default ProductPage
