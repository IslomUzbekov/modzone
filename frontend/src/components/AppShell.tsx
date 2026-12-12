import { CSSProperties, ReactNode, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useCart } from '../contexts/CartContext'
import { useLanguage } from '../contexts/LanguageContext'
import { useStorefront } from '../contexts/StorefrontContext'
import { StoreThemeProvider, useStoreTheme } from '../contexts/StoreTheme'
import { productImageUrl } from '../utils/productDisplay'
import Icon, { IconName } from './Icon'
import StoreSearch from './StoreSearch'
import TelegramRuntime from './TelegramRuntime'
import './AppShell.css'

function Shell({ children, restricted }: { children: ReactNode; restricted?: boolean }) {
    const { lines } = useCart()
    const { language, setLanguage } = useLanguage()
    const { data } = useStorefront()
    const { theme, design, toggle, returnsToSystem } = useStoreTheme()
    const [searchOpen, setSearchOpen] = useState(false)
    const { pathname, search } = useLocation()
    const favorites = '/profile?tab=favorites'
    const favoritesOpen = pathname === '/profile' && new URLSearchParams(search).get('tab') === 'favorites'
    const ru = language === 'ru'
    const visualTheme = {
        ...Object.fromEntries(Object.entries(design[theme]).map(([key, value]) => ['--' + key, value])),
        '--body-font': design.body, '--heading-font': design.heading,
    } as CSSProperties
    const brand = data?.brand
    const logo = productImageUrl(brand?.logo ?? null)
    const name = brand?.name || 'Modzone'
    const count = lines.reduce((sum, line) => sum + line.quantity, 0)
    const themeLabel = returnsToSystem ? (ru ? 'Системная тема' : 'Tizim mavzusi') : theme === 'dark' ? (ru ? 'Светлая тема' : 'Yorug‘ mavzu') : (ru ? 'Тёмная тема' : 'Qorong‘i mavzu')
    const nav: { to: string; title: string; icon: IconName; section?: RegExp }[] = [
        { to: '/', title: ru ? 'Главная' : 'Bosh sahifa', icon: 'house' },
        { to: '/catalog', title: ru ? 'Каталог' : 'Katalog', icon: 'grid', section: /^\/(category|product)\// },
        { to: favorites, title: ru ? 'Избранное' : 'Sevimlilar', icon: 'heart' },
        { to: '/cart', title: ru ? 'Корзина' : 'Savat', icon: 'bag', section: /^\/checkout$/ },
        { to: '/profile', title: ru ? 'Профиль' : 'Profil', icon: 'user', section: /^\/(notifications|orders)$/ },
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
        <div className="store-shell" data-product-page={/^\/product\//.test(pathname) || undefined} data-design={design.name} style={visualTheme}>
            <header className="store-header">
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
                                <Icon name={icon} size={21} />
                                <span>{title}</span>
                                {to === '/cart' && count > 0 && <span className="store-nav__badge" aria-hidden="true">{count > 99 ? '99+' : count}</span>}
                            </Link>
                        })}
                    </nav>}
                    <div className="store-header__tools">
                        {!restricted && <button className="store-icon-button" type="button" onClick={(event) => { event.currentTarget.focus(); setSearchOpen(true) }}
                            aria-label={ru ? 'Открыть поиск' : 'Qidiruvni ochish'} aria-haspopup="dialog"><Icon name="search" /></button>}
                        <button className="store-icon-button" type="button" aria-label={themeLabel} title={themeLabel} onClick={toggle}>
                            <Icon name={returnsToSystem ? 'settings' : theme === 'dark' ? 'sun' : 'moon'} />
                        </button>
                        <div className="store-language" role="group" aria-label={ru ? 'Язык' : 'Til'}>
                            <button type="button" aria-pressed={ru} onClick={() => setLanguage('ru')}>RU</button>
                            <button type="button" aria-pressed={!ru} onClick={() => setLanguage('uz')}>UZ</button>
                        </div>
                    </div>
                </div>
            </header>
            {children}
            {searchOpen && <StoreSearch close={() => setSearchOpen(false)} />}
        </div>
    )
}

export default function AppShell({ children, restricted }: { children: ReactNode; restricted?: boolean }) {
    return <StoreThemeProvider><TelegramRuntime /><Shell restricted={restricted}>{children}</Shell></StoreThemeProvider>
}
