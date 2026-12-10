// src/pages/CategoryPage.tsx
// Страница категории товаров

import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'

import { categoryApi } from '../api/categoryApi'
import { productApi } from '../api/productApi'
import PageTitle from '../components/common/PageTitle'
import ProductList from '../components/ProductList'
import { useLanguage } from '../contexts/LanguageContext'
import { Category } from '../types/category'
import { Product } from '../types/product'

const CategoryPage = () => {
    const { id } = useParams<{ id: string }>()
    const { language } = useLanguage()

    const [category, setCategory] = useState<Category | null>(null)
    const [products, setProducts] = useState<Product[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    useEffect(() => {
        let active = true

        setLoading(true)
        setError(null)

        const categoryId = Number(id)

        if (!id || !Number.isSafeInteger(categoryId) || categoryId <= 0) {
            setError(language === 'ru'
                ? 'Неверный номер категории'
                : 'Kategoriya raqami noto‘g‘ri')
            setLoading(false)
            return
        }

        Promise.all([
            categoryApi.getById(categoryId, language),
            productApi.getByCategory(categoryId, language),
        ])
            .then(([cat, items]) => {
                if (!active) return
                setCategory(cat)
                setProducts(items)
            })
            .catch(() => {
                if (active) {
                    setError(language === 'ru'
                        ? 'Не удалось загрузить категорию'
                        : 'Kategoriyani yuklab bo‘lmadi')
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

    if (!category) {
        return <p>{language === 'ru'
            ? 'Категория не найдена'
            : 'Kategoriya topilmadi'}</p>
    }

    return (
        <div>
            <PageTitle title={category.name} />

            {products.length > 0 ? (
                <ProductList products={products} language={language} />
            ) : (
                <p>{language === 'ru'
                    ? 'В этой категории пока нет товаров'
                    : 'Bu kategoriyada hozircha mahsulot yo‘q'}</p>
            )}
        </div>
    )
}

export default CategoryPage
