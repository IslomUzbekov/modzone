import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter as Router } from 'react-router-dom'
import App from './App'
import './index.css'
import ScrollToTop from './components/ScrollToTop'
import { CartProvider } from './contexts/CartContext'
import { LanguageProvider } from './contexts/LanguageContext'

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement)

async function startStorefront() {
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 4000)
    let storeId: string | null = null
    let persistCart = false
    try {
        const response = await fetch('/api/store/', {
            credentials: 'same-origin',
            cache: 'no-store',
            signal: controller.signal,
            headers: { Accept: 'application/json' },
        })
        if (response.ok) {
            const identity: { id?: unknown } = await response.json()
            if (typeof identity.id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(identity.id)) {
                storeId = identity.id.toLowerCase()
                persistCart = true
            } else if (identity.id === null) {
                persistCart = true
            }
        }
    } catch {
        // A failed identity lookup keeps the cart in memory for this visit.
    } finally {
        window.clearTimeout(timeout)
    }
    root.render(
        <React.StrictMode>
            <Router>
                <ScrollToTop />
                <CartProvider storeId={storeId} persist={persistCart}>
                    <LanguageProvider>
                        <App />
                    </LanguageProvider>
                </CartProvider>
            </Router>
        </React.StrictMode>
    )
}

void startStorefront()
