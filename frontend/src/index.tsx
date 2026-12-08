// src/index.tsx

import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter as Router } from 'react-router-dom'
import App from './App'
import ScrollToTop from './components/ScrollToTop'
import { CartProvider } from './contexts/CartContext'

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement)
root.render(
    <React.StrictMode>
        <Router>
            {' '}
            {/* ✅ Единственный `Router` в приложении */}
            <ScrollToTop /> {/* ✅ Прокручивает страницу вверх при смене маршрутов */}
            <CartProvider>
                <App />
            </CartProvider>
        </Router>
    </React.StrictMode>
)
