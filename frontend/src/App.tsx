// src/App.tsx

import { Link, Route, Routes } from 'react-router-dom'
import RequireLogin from './components/RequireLogin'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { useCart } from './contexts/CartContext'
import { useLanguage } from './contexts/LanguageContext'
import CartPage from './pages/CartPage'
import CheckoutPage from './pages/CheckoutPage'
import NotificationSettingsPage from './pages/NotificationSettingsPage'
import OrdersPage from './pages/OrdersPage'
import CategoryPage from './pages/CategoryPage'
import HomePage from './pages/HomePage'
import NotFoundPage from './pages/NotFoundPage'
import OrderSuccessPage from './pages/OrderSuccessPage'
import ProductPage from './pages/ProductPage'

const Storefront = () => {
    const { language, setLanguage } = useLanguage()
    const { lines } = useCart()
    const { session, loading, logout } = useAuth()
    return (
        <>
            <div
                style={{
                    display: 'flex',
                    justifyContent: 'flex-end',
                    gap: '8px',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    padding: '12px 16px',
                }}
            >
                {session?.user && (
                    <>
                        <span>{session.user.name || 'Telegram'}</span>
                        <Link to="/orders">{language === 'ru' ? 'Мои заказы' : 'Buyurtmalarim'}</Link>
                        <Link to="/notifications">{language === 'ru' ? 'Уведомления' : 'Bildirishnomalar'}</Link>
                        <button type="button" disabled={loading} onClick={logout}>
                            {language === 'ru' ? 'Выйти' : 'Chiqish'}
                        </button>
                    </>
                )}
                <Link to="/cart">
                    {language === 'ru' ? 'Корзина' : 'Savat'} ({lines.length})
                </Link>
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
                <Route path="/checkout" element={<RequireLogin><CheckoutPage /></RequireLogin>} />
                <Route path="/notifications" element={<RequireLogin><NotificationSettingsPage /></RequireLogin>} />
                <Route path="/orders" element={<RequireLogin><OrdersPage /></RequireLogin>} />
                <Route path="/order-success" element={<OrderSuccessPage />} />
                <Route path="*" element={<NotFoundPage />} />
            </Routes>
        </>
    )
}

const App = () => <AuthProvider><Storefront /></AuthProvider>

export default App
