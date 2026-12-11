// src/index.tsx

import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter as Router } from 'react-router-dom'
import App from './App'
import './index.css'
import ScrollToTop from './components/ScrollToTop'
import { CartProvider } from './contexts/CartContext'
import { LanguageProvider } from './contexts/LanguageContext'

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement)
root.render(
    <React.StrictMode>
        <Router>
            {' '}
            {}
            <ScrollToTop />
            <CartProvider>
                <LanguageProvider>
                    <App />
                </LanguageProvider>
            </CartProvider>
        </Router>
    </React.StrictMode>
)
