import { CSSProperties, ReactNode, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useCart } from '../contexts/CartContext'
import { useLanguage } from '../contexts/LanguageContext'
import { useStorefront } from '../contexts/StorefrontContext'
import { StoreThemeProvider, useStoreTheme } from '../contexts/StoreTheme'
import { productImageUrl } from '../utils/productDisplay'
import Icon, { IconName } from './Icon'
import StoreSearch from './StoreSearch'
import './AppShell.css'

function brandTheme(primary?: string, accent?: string): CSSProperties {
    const variables: Record<string, string> = {}
    if (primary && /^#[0-9a-f]{6}$/i.test(primary)) {
        const channels = [1, 3, 5].map((offset) => parseInt(primary.slice(offset, offset + 2), 16) / 255)
            .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
        const light = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
        variables['--seller-color'] = primary
        variables['--on-seller'] = light > 0.179 ? '#000000' : '#ffffff'
    }
    if (accent && /^#[0-9a-f]{6}$/i.test(accent)) variables['--seller-accent'] = accent
    return variables
}

function Shell({ children }: { children: ReactNode }) {
    const { lines } = useCart()
    const { language, setLanguage } = useLanguage()
    const { data } = useStorefront()
    const { theme, toggle } = useStoreTheme()
    const [searchOpen, setSearchOpen] = useState(false)
    const { pathname } = useLocation()
    const ru = language === 'ru'
    const brand = data?.brand
    const logo = productImageUrl(brand?.logo ?? null)
    const name = brand?.name || 'Modzone'
    const count = lines.reduce((sum, line) => sum + line.quantity, 0)
    const themeLabel = theme === 'dark' ? (ru ? 'Светлая тема' : 'Yorug‘ mavzu') : (ru ? 'Тёмная тема' : 'Qorong‘i mavzu')
    const nav: { to: string; title: string; icon: IconName; section?: RegExp }[] = [
        { to: '/', title: ru ? 'Главная' : 'Bosh sahifa', icon: 'house' },
        { to: '/catalog', title: ru ? 'Каталог' : 'Katalog', icon: 'grid', section: /^\/(category|product)\// },
        { to: '/cart', title: ru ? 'Корзина' : 'Savat', icon: 'bag', section: /^\/checkout$/ },
        { to: '/orders', title: ru ? 'Заказы' : 'Buyurtmalar', icon: 'receipt' },
        { to: '/profile', title: ru ? 'Профиль' : 'Profil', icon: 'user', section: /^\/notifications$/ },
    ]

    useEffect(() => {
        document.title = name
        const favicon = document.querySelector<HTMLLinkElement>('[data-store-fallback]')
        if (favicon) favicon.href = logo || favicon.dataset.storeFallback || favicon.href
    }, [logo, name])

    return (
        <div className="store-shell" style={brandTheme(brand?.primary, brand?.accent)}>
            <header className="store-header">
                <div className="store-header__inner">
                    <Link to="/" className="store-wordmark">
                        {logo ? <img src={logo} alt="" /> : <span aria-hidden="true" className="store-mark">{name.slice(0, 1)}</span>}
                        <span>{name}</span>
                    </Link>
                    <nav className="store-nav" aria-label={ru ? 'Навигация магазина' : 'Do‘kon navigatsiyasi'}>
                        {nav.map(({ to, title, icon, section }) => {
                            const active = pathname === to || section?.test(pathname)
                            return <Link key={to} to={to} aria-current={active ? 'page' : undefined}
                                aria-label={to === '/cart' ? title + ' (' + count + ')' : title}>
                                <Icon name={icon} size={21} />
                                <span>{title}</span>
                                {to === '/cart' && count > 0 && <span className="store-nav__badge" aria-hidden="true">{count > 99 ? '99+' : count}</span>}
                            </Link>
                        })}
                    </nav>
                    <div className="store-header__tools">
                        <button className="store-icon-button" type="button" onClick={(event) => { event.currentTarget.focus(); setSearchOpen(true) }}
                            aria-label={ru ? 'Открыть поиск' : 'Qidiruvni ochish'} aria-haspopup="dialog"><Icon name="search" /></button>
                        <button className="store-icon-button" type="button" aria-label={themeLabel} title={themeLabel} onClick={toggle}>
                            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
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

export default function AppShell({ children }: { children: ReactNode }) {
    return <StoreThemeProvider><Shell>{children}</Shell></StoreThemeProvider>
}
