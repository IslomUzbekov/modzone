// src/pages/HomePage.tsx
// Главная страница


import { useEffect, useState } from 'react'
import { productApi } from '../api/productApi'
import PageTitle from '../components/common/PageTitle'
import ProductList from '../components/ProductList'
import { Product } from '../types/product'
import { useLanguage } from '../contexts/LanguageContext'



const HomePage = () => {
    const [products, setProducts] = useState<Product[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const { language } = useLanguage()

    useEffect(() => {
        let active = true

        setLoading(true)
        setError(null)

        productApi.getAll(language)
            .then((data) => {
                if (active) {
                    setProducts(data)
                }
            })
            .catch((err) => {
                if (active) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : 'Ошибка загрузки данных.'
                    )
                }
            })
            .finally(() => {
                if (active) {
                    setLoading(false)
                }
            })

        return () => {
            active = false
        }
    }, [language])

    const texts = language === 'ru'
        ? {
            title: 'Каталог товаров',
            loading: 'Загрузка...',
            empty: 'Нет доступных товаров',
        }
        : {
            title: 'Mahsulotlar katalogi',
            loading: 'Yuklanmoqda...',
            empty: 'Hozircha mahsulotlar yo‘q',
        }

    return (
        <div>
            <PageTitle title={texts.title} />

            {loading ? (
                <p>{texts.loading}</p>
            ) : error ? (
                <p style={{ color: 'red' }}>{error}</p>
            ) : products.length ? (
                <ProductList products={products} language={language} />
            ) : (
                <p>{texts.empty}</p>
            )}
        </div>
    )
}

export default HomePage
