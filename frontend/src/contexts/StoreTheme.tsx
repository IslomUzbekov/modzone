import { createContext, ReactNode, useContext, useEffect, useState } from 'react'

type Theme = 'light' | 'dark'
const key = 'modzone_theme'
const query = '(prefers-color-scheme: dark)'
const ThemeContext = createContext<{ theme: Theme; toggle: () => void }>({ theme: 'light', toggle: () => undefined })

type TelegramTheme = {
    initData?: string
    colorScheme?: Theme
    onEvent?: (event: 'themeChanged', callback: () => void) => void
    offEvent?: (event: 'themeChanged', callback: () => void) => void
}
function telegram() {
    return (window as Window & { Telegram?: { WebApp?: TelegramTheme } }).Telegram?.WebApp
}

function preference(): Theme | undefined {
    try {
        const value = localStorage.getItem(key)
        if (value === 'light' || value === 'dark') return value
    } catch { /* Storage may be disabled in the WebView. */ }
}

function automaticTheme(): Theme {
    const app = telegram()
    if (app?.initData && app.colorScheme) return app.colorScheme
    return window.matchMedia?.(query).matches ? 'dark' : 'light'
}

export function StoreThemeProvider({ children }: { children: ReactNode }) {
    const [selected, setSelected] = useState(preference)
    const [automatic, setAutomatic] = useState(automaticTheme)
    const theme = selected ?? automatic
    useEffect(() => {
        if (selected) return
        const refresh = () => setAutomatic(automaticTheme())
        const media = window.matchMedia?.(query)
        const app = telegram()
        media?.addEventListener?.('change', refresh)
        app?.onEvent?.('themeChanged', refresh)
        return () => {
            media?.removeEventListener?.('change', refresh)
            app?.offEvent?.('themeChanged', refresh)
        }
    }, [selected])
    useEffect(() => {
        document.documentElement.dataset.theme = theme
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#121212' : '#ffffff')
    }, [theme])

    const toggle = () => {
        const next = theme === 'dark' ? 'light' : 'dark'
        setSelected(next)
        try { localStorage.setItem(key, next) } catch { /* The current session still uses the chosen theme. */ }
    }
    return <ThemeContext.Provider value={{ theme, toggle }}>{children}</ThemeContext.Provider>
}

export const useStoreTheme = () => useContext(ThemeContext)
