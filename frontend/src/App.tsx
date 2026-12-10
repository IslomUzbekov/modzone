// src/App.tsx

import { Route, Routes } from 'react-router-dom'
import { useLanguage } from './contexts/LanguageContext'
import CartPage from './pages/CartPage'
import CategoryPage from './pages/CategoryPage'
import CheckoutPage from './pages/CheckoutPage'
import HomePage from './pages/HomePage'
import NotFoundPage from './pages/NotFoundPage'
import OrderSuccessPage from './pages/OrderSuccessPage'
import ProductPage from './pages/ProductPage'

const App = () => {
    const { language, setLanguage } = useLanguage()
    return (
        <>
            <div
                style={{
                    display: 'flex',
                    justifyContent: 'flex-end',
                    gap: '8px',
                    padding: '12px 16px',
                }}
            >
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

            <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/category/:id" element={<CategoryPage />} />
                <Route path="/product/:id" element={<ProductPage />} />
                <Route path="/cart" element={<CartPage />} />
                <Route path="/checkout" element={<CheckoutPage />} />
                <Route path="/order-success" element={<OrderSuccessPage />} />
                <Route path="*" element={<NotFoundPage />} />
            </Routes>
        </>
    )
}

export default App
