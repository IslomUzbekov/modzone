// src/pages/HomePage.tsx
// Главная страница


import { useEffect, useState } from 'react'
import { productApi } from '../api/productApi'
import PageTitle from '../components/common/PageTitle'
import ProductList from '../components/ProductList'
import { Product } from '../types/product'

type Language = 'ru' | 'uz'

const getSavedLanguage = (): Language => {
    try {
        return localStorage.getItem('modzone_language') === 'uz'
            ? 'uz'
            : 'ru'
    } catch {
        return 'ru'
    }
}

const HomePage = () => {
    const [language, setLanguage] = useState<Language>(getSavedLanguage)
    const [products, setProducts] = useState<Product[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    useEffect(() => {
        try {
            localStorage.setItem('modzone_language', language)
        } catch {
            // Storage may be unavailable in some browsers.
        }

        document.documentElement.lang = language
    }, [language])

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
            <div style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '8px',
                marginBottom: '16px',
            }}>
                <button
                    type="button"
                    onClick={() => setLanguage('ru')}
                    aria-pressed={language === 'ru'}
                    disabled={language === 'ru'}
                >
                    RU
                </button>

                <button
                    type="button"
                    onClick={() => setLanguage('uz')}
                    aria-pressed={language === 'uz'}
                    disabled={language === 'uz'}
                >
                    UZ
                </button>
            </div>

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
