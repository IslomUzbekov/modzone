import { Route, Routes } from 'react-router-dom'
import CartPage from '../pages/CartPage'
import CheckoutPage from '../pages/CheckoutPage'
import HomePage from '../pages/HomePage'
import NotFoundPage from '../pages/NotFoundPage' // ✅ Добавляем 404-страницу
import OrderSuccessPage from '../pages/OrderSuccessPage'
import ProductPage from '../pages/ProductPage'
import TelegramAuth from '../pages/TelegramAuthPage'

const AppRouter = () => {
    return (
        <Routes>
            <Route path="/telegram-auth" element={<TelegramAuth />} />
            <Route path="/" element={<HomePage />} />
            <Route path="/product/:id" element={<ProductPage />} />
            <Route path="/cart" element={<CartPage />} />
            <Route path="/checkout" element={<CheckoutPage />} />
            <Route path="/success" element={<OrderSuccessPage />} />
            <Route path="*" element={<NotFoundPage />} />{' '}
            {/* ✅ Обрабатываем неизвестные маршруты */}
        </Routes>
    )
}

export default AppRouter
