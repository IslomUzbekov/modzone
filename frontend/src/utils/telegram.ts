type Insets = { top: number; bottom: number; left: number; right: number }
type WebAppEvent = 'themeChanged' | 'viewportChanged' | 'safeAreaChanged' | 'contentSafeAreaChanged' |
    'fullscreenChanged' | 'fullscreenFailed' | 'activated'

export interface TelegramWebApp {
    initData?: string
    initDataUnsafe?: { start_param?: string }
    colorScheme?: 'light' | 'dark'
    viewportStableHeight?: number
    isFullscreen?: boolean
    safeAreaInset?: Insets
    contentSafeAreaInset?: Insets
    isVersionAtLeast?: (version: string) => boolean
    ready?: () => void
    expand?: () => void
    requestFullscreen?: () => void
    setHeaderColor?: (color: string) => void
    setBackgroundColor?: (color: string) => void
    enableClosingConfirmation?: () => void
    disableClosingConfirmation?: () => void
    onEvent?: (event: WebAppEvent, handler: () => void) => void
    offEvent?: (event: WebAppEvent, handler: () => void) => void
    BackButton?: { show: () => void; hide: () => void; onClick: (handler: () => void) => void; offClick: (handler: () => void) => void }
}

export const getTelegramApp = () => window.Telegram?.WebApp

declare global {
    interface Window {
        Telegram?: {
            WebApp?: TelegramWebApp;
        };
    }
}

export const getTelegramUser = (setError: (msg: string) => void) => {
    if (typeof window !== "undefined" && window.Telegram?.WebApp) {
        const initData = window.Telegram.WebApp.initData;

        if (!initData) {
            setError("Ошибка: Telegram WebApp не передал данные пользователя.");
            return null;
        }

        try {
            return JSON.parse(initData)?.user || null;
        } catch {
            setError("Ошибка обработки данных Telegram.");
            return null;
        }
    } else {
        setError("Telegram WebApp недоступен.");
        return null;
    }
};


export function productDeepLink(start: string | null | undefined): number | null {
    const matched = /^product_([1-9]\d{0,15})$/.exec(start ?? '')
    if (!matched) return null
    const id = Number(matched[1])
    return Number.isSafeInteger(id) ? id : null
}

export function productShareLink(id: number): string {
    const bot = document.querySelector<HTMLMetaElement>('meta[name="modzone-telegram-bot"]')?.content
    return bot && /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(bot)
        ? 'https://t.me/' + bot + '?startapp=product_' + id
        : new URL('/product/' + id, window.location.origin).href
}
