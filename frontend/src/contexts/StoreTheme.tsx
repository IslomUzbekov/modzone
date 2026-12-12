import { createContext, ReactNode, useContext, useEffect, useState } from 'react'
import { useStorefront } from './StorefrontContext'
import { resolveStoreTheme } from './storeThemes'
import { getTelegramApp } from '../utils/telegram'

type Theme = 'light' | 'dark'
const key = 'modzone_theme'
const query = '(prefers-color-scheme: dark)'
const ThemeContext = createContext<{ theme: Theme; design: ReturnType<typeof resolveStoreTheme>; toggle: () => void; returnsToSystem?: boolean }>({ theme: 'light', design: resolveStoreTheme(null), toggle: () => undefined })

function preference(): Theme | undefined {
    try {
        const value = localStorage.getItem(key)
        if (value === 'light' || value === 'dark') return value
    } catch { /* Storage may be disabled in the WebView. */ }
}

function automaticTheme(): Theme {
    const app = getTelegramApp()
    if (app?.initData && app.colorScheme) return app.colorScheme
    return window.matchMedia?.(query).matches ? 'dark' : 'light'
}

export function StoreThemeProvider({ children }: { children: ReactNode }) {
    const { data } = useStorefront()
    const design = resolveStoreTheme(data?.brand.theme_id)
    const [selected, setSelected] = useState(preference)
    const [automatic, setAutomatic] = useState(automaticTheme)
    const theme = selected ?? automatic
    const returnsToSystem = selected === automatic
    useEffect(() => {
        const refresh = () => setAutomatic(automaticTheme())
        const media = window.matchMedia?.(query)
        const app = getTelegramApp()
        media?.addEventListener?.('change', refresh)
        app?.onEvent?.('themeChanged', refresh)
        return () => {
            media?.removeEventListener?.('change', refresh)
            app?.offEvent?.('themeChanged', refresh)
        }
    }, [])
    useEffect(() => {
        document.documentElement.dataset.theme = theme
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content', design[theme].paper)
    }, [design, theme])

    const toggle = () => {
        const next = returnsToSystem ? undefined : theme === 'dark' ? 'light' : 'dark'
        setSelected(next)
        try {
            if (next) localStorage.setItem(key, next)
            else localStorage.removeItem(key)
        } catch { /* The current session still uses the chosen theme. */ }
    }
    return <ThemeContext.Provider value={{ theme, design, toggle, returnsToSystem }}>{children}</ThemeContext.Provider>
}

export const useStoreTheme = () => useContext(ThemeContext)
