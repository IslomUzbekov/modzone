import { CSSProperties, ReactNode, useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useCart } from '../contexts/CartContext'
import { useFavorites } from '../contexts/FavoritesContext'
import { useLanguage } from '../contexts/LanguageContext'
import { useStorefront } from '../contexts/StorefrontContext'
import { StoreThemeProvider, useStoreTheme } from '../contexts/StoreTheme'
import { productImageUrl } from '../utils/productDisplay'
import { BloomIcon } from '../design/bloom-icon'
import { storeThemeIds } from '../contexts/storeThemes'
import TelegramRuntime from './TelegramRuntime'
import './AppShell.css'
import '../design/DesignLab.css'

function Shell({ children, restricted }: { children: ReactNode; restricted?: boolean }) {
    const { lines } = useCart()
    const favoritesState = useFavorites()
    const { language, setLanguage } = useLanguage()
    const { data } = useStorefront()
    const { theme, design, toggle } = useStoreTheme()
    const { pathname, search } = useLocation()
    const favorites = '/profile?tab=favorites'
    const favoritesOpen = pathname === '/profile' && new URLSearchParams(search).get('tab') === 'favorites'
    const ru = language === 'ru'
    const visualTheme = {
        ...Object.fromEntries(Object.entries(design[theme]).map(([key, value]) => ['--' + key, value])),
        '--body-font': design.body, '--heading-font': design.heading, '--editorial-font': design.editorial ?? design.heading,
    } as CSSProperties
    const brand = data?.brand
    const logo = productImageUrl(brand?.logo ?? null)
    const name = brand?.name || 'Modzone'
    const count = lines.reduce((sum, line) => sum + line.quantity, 0)
    const themeLabel = theme === 'dark' ? (ru ? 'Светлая тема' : 'Yorug‘ mavzu') : (ru ? 'Тёмная тема' : 'Qorong‘i mavzu')
    const nav: { to: string; title: string; icon: Parameters<typeof BloomIcon>[0]['name']; section?: RegExp }[] = [
        { to: '/', title: ru ? 'Главная' : 'Bosh sahifa', icon: 'home' },
        { to: '/catalog', title: ru ? 'Каталог' : 'Katalog', icon: 'catalog', section: /^\/(category|product)\// },
        { to: favorites, title: ru ? 'Избранное' : 'Sevimlilar', icon: 'favorites' },
        { to: '/cart', title: ru ? 'Корзина' : 'Savat', icon: 'cart', section: /^\/checkout$/ },
        { to: '/profile', title: ru ? 'Профиль' : 'Profil', icon: 'profile', section: /^\/(notifications|orders)(?:\/|$)/ },
    ]

    useEffect(() => {
        document.scrollingElement?.scrollTo?.({ top: 0 })
    }, [pathname])

    useEffect(() => {
        document.title = name
        const favicon = document.querySelector<HTMLLinkElement>('[data-store-fallback]')
        if (favicon) favicon.href = logo || favicon.dataset.storeFallback || favicon.href
    }, [logo, name])

    return (
        <div className="store-shell" data-product-page={/^\/product\//.test(pathname) || undefined} data-design={design.name} data-store-theme={storeThemeIds[design.name]} data-theme={theme} style={visualTheme}>
            <header className="store-header" data-header={pathname === '/' ? 'home' : 'inner'}>
                <div className="store-header__inner">
                    <Link to="/" className="store-wordmark">
                        {logo ? <img src={logo} alt="" /> : <span aria-hidden="true" className="store-mark">{name.slice(0, 1)}</span>}
                        <span>{name}</span>
                    </Link>
                    {!restricted && <nav className="store-nav" aria-label={ru ? 'Навигация магазина' : 'Do‘kon navigatsiyasi'}>
                        {nav.map(({ to, title, icon, section }) => {
                            const active = favoritesOpen ? to === favorites : pathname === to || section?.test(pathname)
                            return <Link key={to} to={to} aria-current={active ? 'page' : undefined}
                                aria-label={to === '/cart' ? title + ' (' + count + ')' : title}>
                                <span className="store-nav__icon"><BloomIcon name={icon} family={design.icons} /></span>
                                <span className="store-nav__label">{title}</span>
                                {to === '/cart' && count > 0 && <span className="store-nav__badge" aria-hidden="true">{count > 99 ? '99+' : count}</span>}
                            </Link>
                        })}
                    </nav>}
                    <div className="store-header__tools">
                        <button className="store-icon-button" type="button" aria-label={themeLabel} title={themeLabel} onClick={toggle}>
                            <BloomIcon name={theme === 'dark' ? 'sun' : 'moon'} />
                        </button>
                        <div className="store-language" role="group" aria-label={ru ? 'Язык' : 'Til'}>
                            <button type="button" aria-pressed={ru} onClick={() => setLanguage('ru')}>RU</button>
                            <button type="button" aria-pressed={!ru} onClick={() => setLanguage('uz')}>UZ</button>
                        </div>
                    </div>
                </div>
            </header>
            {children}
            {favoritesState?.failedProduct !== undefined && <p className="store-favorite-notice" role="alert">
                {ru ? 'Не удалось обновить избранное. Попробуйте ещё раз.' : 'Sevimlilar yangilanmadi. Qayta urinib ko‘ring.'}
            </p>}
        </div>
    )
}

export default function AppShell({ children, restricted }: { children: ReactNode; restricted?: boolean }) {
    return <StoreThemeProvider><TelegramRuntime /><Shell restricted={restricted}>{children}</Shell></StoreThemeProvider>
}
