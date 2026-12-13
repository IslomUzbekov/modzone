import { Route, Routes } from 'react-router-dom'
import AppShell from './components/AppShell'
import TelegramAccess from './components/TelegramAccess'
import RequireLogin from './components/RequireLogin'
import { FavoritesProvider } from './contexts/FavoritesContext'
import { AuthProvider } from './contexts/AuthContext'
import { StorefrontProvider } from './contexts/StorefrontContext'
import CartPage from './pages/CartPage'
import CatalogPage from './pages/CatalogPage'
import CheckoutPage from './pages/CheckoutPage'
import NotificationSettingsPage from './pages/NotificationSettingsPage'
import OrdersPage from './pages/OrdersPage'
import HomePage from './pages/HomePage'
import NotFoundPage from './pages/NotFoundPage'
import OrderSuccessPage from './pages/OrderSuccessPage'
import ProductPage from './pages/ProductPage'
import ProfilePage from './pages/ProfilePage'

const App = () => (
    <AuthProvider>
        <TelegramAccess>
        <FavoritesProvider><StorefrontProvider>
            <AppShell>
            <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/catalog" element={<CatalogPage />} />
                <Route path="/category/:id" element={<CatalogPage />} />
                <Route path="/product/:id" element={<ProductPage />} />
                <Route path="/cart" element={<CartPage />} />
                <Route path="/checkout" element={<RequireLogin><CheckoutPage /></RequireLogin>} />
                <Route path="/notifications" element={<RequireLogin><NotificationSettingsPage /></RequireLogin>} />
                <Route path="/profile" element={<RequireLogin><ProfilePage /></RequireLogin>} />
                <Route path="/orders" element={<RequireLogin><OrdersPage /></RequireLogin>} />
                <Route path="/order-success" element={<OrderSuccessPage />} />
                <Route path="*" element={<NotFoundPage />} />
            </Routes>
            </AppShell>
        </StorefrontProvider></FavoritesProvider>
        </TelegramAccess>
    </AuthProvider>
)

export default App
