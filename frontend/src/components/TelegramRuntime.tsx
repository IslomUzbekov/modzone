import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useLanguage } from '../contexts/LanguageContext'
import { useStoreTheme } from '../contexts/StoreTheme'
import { getTelegramApp } from '../utils/telegram'

const initialized = new WeakSet<object>()

export default function TelegramRuntime() {
    const app = getTelegramApp()
    const { theme, design } = useStoreTheme()
    const { pathname } = useLocation()
    const navigate = useNavigate()
    const { language } = useLanguage()
    const checkoutChanged = useRef(false)

    useEffect(() => {
        if (!app?.initData) return
        const root = document.documentElement
        const viewport = () => {
            const height = app.viewportStableHeight
            if (typeof height === 'number' && height > 0) root.style.setProperty('--modzone-tg-height', height + 'px')
            root.toggleAttribute('data-telegram-fullscreen', Boolean(app.isFullscreen))
            for (const edge of ['top', 'bottom', 'left', 'right'] as const) {
                const device = app.safeAreaInset?.[edge] ?? 0
                const telegram = app.contentSafeAreaInset?.[edge] ?? 0
                // Older fullscreen clients may omit the content inset for Telegram's controls.
                const minimum = app.isFullscreen && edge === 'top' && telegram === 0 ? 72 : 0
                root.style.setProperty('--modzone-tg-' + edge, Math.max(minimum, device + telegram) + 'px')
            }
        }
        const expand = () => app.expand?.()
        const events = ['viewportChanged', 'safeAreaChanged', 'contentSafeAreaChanged', 'fullscreenChanged', 'activated'] as const
        events.forEach((event) => app.onEvent?.(event, viewport))
        app.onEvent?.('fullscreenFailed', expand)
        viewport()
        if (!initialized.has(app)) {
            initialized.add(app)
            app.ready?.()
            expand()
            if (app.isVersionAtLeast?.('8.0')) {
                try { app.requestFullscreen?.() } catch { expand() }
            }
        }
        return () => {
            events.forEach((event) => app.offEvent?.(event, viewport))
            app.offEvent?.('fullscreenFailed', expand)
            root.removeAttribute('data-telegram-fullscreen')
            for (const suffix of ['height', 'top', 'bottom', 'left', 'right']) root.style.removeProperty('--modzone-tg-' + suffix)
        }
    }, [app])

    useEffect(() => {
        if (!app?.initData) return
        const shade = design[theme].paper
        if (app.isVersionAtLeast && !app.isVersionAtLeast('6.1')) return
        app.setBackgroundColor?.(shade)
        app.setHeaderColor?.(app.isVersionAtLeast?.('6.9') ? shade : 'bg_color')
    }, [app, design, theme])

    useEffect(() => {
        if (!app?.initData) return
        const dialog = () => Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).at(-1)
        const checkout = () => pathname === '/checkout' && document.querySelector('.checkout-page form')
        let backVisible: boolean | undefined
        const sync = () => {
            const visible = pathname !== '/' || Boolean(dialog())
            if (visible !== backVisible) {
                if (visible) app.BackButton?.show()
                else app.BackButton?.hide()
                backVisible = visible
            }
            if (!checkout() && checkoutChanged.current) {
                checkoutChanged.current = false
                app.disableClosingConfirmation?.()
            }
        }
        const trackCheckout = (event: Event) => {
            if (checkoutChanged.current || !checkout() || !(event.target instanceof Element)
                || !event.target.closest('.checkout-page form')) return
            checkoutChanged.current = true
            app.enableClosingConfirmation?.()
        }
        const back = () => {
            const panel = dialog()
            if (panel) {
                panel.dispatchEvent(new Event('cancel', { cancelable: true }))
                return
            }
            const focused = document.activeElement
            if (focused instanceof HTMLInputElement && focused.closest('.catalog-search')) {
                focused.dispatchEvent(new Event('modzone:search-back', { bubbles: true }))
                focused.blur()
                return
            }
            const form = checkout()
            if (form && !form.dispatchEvent(new Event('modzone:checkout-back', { cancelable: true }))) return
            if (checkoutChanged.current && form && !window.confirm(language === 'ru'
                ? 'Вернуться? Введённые данные заказа будут потеряны.'
                : 'Orqaga qaytasizmi? Kiritilgan buyurtma ma’lumotlari yo‘qoladi.')) return
            if ((window.history.state?.idx ?? 0) > 0) navigate(-1)
            else navigate(pathname === '/checkout' ? '/cart' : (/^\/(notifications|orders)(\/|$)/).test(pathname) ? '/profile' : '/catalog', { replace: true })
        }
        const observer = new MutationObserver(sync)
        observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] })
        document.addEventListener('input', trackCheckout)
        document.addEventListener('change', trackCheckout)
        app.BackButton?.onClick(back)
        sync()
        return () => {
            observer.disconnect()
            document.removeEventListener('input', trackCheckout)
            document.removeEventListener('change', trackCheckout)
            app.BackButton?.offClick(back)
            app.BackButton?.hide()
        }
    }, [app, language, navigate, pathname])

    return null
}
