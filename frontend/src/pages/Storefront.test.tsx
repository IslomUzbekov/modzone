import '@testing-library/jest-dom'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { resolveStoreTheme, storeThemes } from '../contexts/storeThemes'
import { categoryIconName } from '../components/CategoryIcon'
import { storefrontRequest } from '../api/storefront'
import { productApi } from '../api/productApi'
import { CartProvider } from '../contexts/CartContext'
import { LanguageProvider } from '../contexts/LanguageContext'
import { Product } from '../types/product'

jest.mock('react-router-dom', () => {
    const { TextEncoder, TextDecoder } = require('util')
    Object.assign(globalThis, { TextEncoder, TextDecoder })
    return jest.requireActual('react-router')
}, { virtual: true })
jest.mock('axios', () => ({ isAxiosError: jest.fn() }))
jest.mock('../api/storefront', () => ({
    storefrontRequest: jest.fn(),
}))
jest.mock('../api/productApi', () => ({ productApi: { list: jest.fn() } }))

const product: Product = {
    id: 12, name: 'Рубашка', description: '', price: '80.00', compare_at_price: '100.00', discount_percent: 20,
    image: null, category: 1, stock: 3, created_at: '', currency: 'UZS', variants: [], images: [],
}
const request = storefrontRequest as jest.Mock
let configuredAudiences: string[]
const list = productApi.list as jest.MockedFunction<typeof productApi.list>
const renderApp = (route = '/') => render(<MemoryRouter initialEntries={[route]}>
    <LanguageProvider><CartProvider><App /></CartProvider></LanguageProvider>
</MemoryRouter>)

beforeEach(() => {
    configuredAudiences = ['women']
    request.mockReset().mockResolvedValue({ user: null, csrf: 'fixture', oidc_available: true })
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
    list.mockReset().mockResolvedValue({ results: [product], count: 22, previous: null, next: '?page=2' })
    Object.defineProperty(globalThis, 'fetch', { configurable: true, value: jest.fn(async (url: string) => {
        const uz = url.includes('lang=uz')
        return {
            ok: true,
            json: async () => url.includes('catalog/options')
                ? { categories: [{ id: 1, name: 'Одежда', parent: null, slug: 'modzone-demo-clothing' }, { id: 2, name: 'Верхняя одежда', parent: 1 },
                    { id: 3, name: 'Пальто', parent: 2, slug: 'modzone-demo-coat' }, { id: 4, name: 'Обувь', parent: null },
                    { id: 5, name: 'Аксессуары', parent: null }], collections: [],
                    colors: [{ label: 'White', value: 'white' }], sizes: ['M'] }
                : {
                    brand: { name: 'Fixture store', logo: null, primary: '#eeeeee', accent: '#e1ddce', tagline: '', theme_id: 'bloom' },
                    audiences: configuredAudiences,
                    categories: [{ id: 1, name: 'Одежда' }],
                    collections: [{ id: 4, title: 'Подборка', kind: 'collection', products: [product] }],
                    promotions: [{ id: 1, title: uz ? 'Maxsus taklif' : 'Специальное предложение',
                        subtitle: '', image: '/media/banner.jpg', link: '/catalog?deals=true' },
                    { id: 2, title: uz ? 'Yangi mavsum' : 'Новый сезон', subtitle: '', image: '/media/season.jpg', link: '/catalog' }],
                    sections: [{ kind: 'new', products: [{ ...product, id: 99, name: 'Новинка' }] },
                        { kind: 'deals', products: [{ ...product, name: uz ? 'Ko‘ylak' : product.name }] }],
                },
        }
    }) })
})

test('shows published content, seller branding and real discount, and localizes on language switch', async () => {
    renderApp()
    expect(await screen.findByRole('heading', { name: 'Специальное предложение' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Fixture store' })).toBeVisible()
    fireEvent.click(screen.getByRole('link', { name: 'Каталог' }))
    const card = await screen.findByRole('link', { name: 'Рубашка' })
    expect(within(card).getByText('−20%')).toBeVisible()
    expect(within(card).getByText('80 сум')).toBeVisible()
    expect(within(card).getByText('100 сум').tagName).toBe('DEL')
    expect(screen.queryByText('Бестселлеры')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'UZ' }))
    expect(await screen.findByRole('heading', { name: 'Mahsulotlar katalogi' })).toBeInTheDocument()
    expect(screen.getByRole('searchbox')).toHaveAccessibleName('Katalog bo‘yicha qidiruv')
})

test('submits shareable filters to the API and preserves them when paginating', async () => {
    renderApp('/catalog?search=' + encodeURIComponent('рубашка'))
    await screen.findByText('Найдено: 22')
    fireEvent.click(screen.getByText('Фильтры'))
    const color = await screen.findByLabelText('Цвет')
    await waitFor(() => expect(within(color).getByRole('option', { name: 'Белый' })).toBeInTheDocument())
    fireEvent.change(color, { target: { value: 'white' } })
    fireEvent.change(screen.getByLabelText('Размер'), { target: { value: 'M' } })
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }))
    await waitFor(() => {
        const query = new URLSearchParams(list.mock.calls.at(-1)?.[1])
        expect([query.get('search'), query.get('color'), query.get('size')]).toEqual(['рубашка', 'white', 'M'])
    })
    fireEvent.click(await screen.findByRole('link', { name: 'Далее' }))
    await waitFor(() => {
        const query = new URLSearchParams(list.mock.calls.at(-1)?.[1])
        expect([query.get('page'), query.get('color'), query.get('size')]).toEqual(['2', 'white', 'M'])
    })
})

test('shows the total item count and keeps guest profile data behind login', async () => {
    localStorage.setItem('modzone_cart_v1', JSON.stringify([{ productId: 12, variantId: 20, quantity: 3 }]))
    renderApp('/profile')
    expect(await screen.findByRole('heading', { name: 'Войдите в аккаунт' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Корзина (3)' })).toHaveAttribute('href', '/cart')
    expect(screen.getByRole('link', { name: 'Профиль' })).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByRole('button', { name: 'Выйти' })).not.toBeInTheDocument()
})

test('remembers an explicitly selected theme on remount', async () => {
    const first = renderApp()
    await screen.findByRole('heading', { name: 'Специальное предложение' })
    fireEvent.click(screen.getByRole('button', { name: 'Тёмная тема' }))
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    expect(localStorage.getItem('modzone_theme')).toBe('dark')
    first.unmount()
    document.documentElement.removeAttribute('data-theme')
    renderApp()
    expect(await screen.findByRole('button', { name: 'Светлая тема' })).toBeInTheDocument()
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
})

test('keeps search in the catalog and preserves filters on submit', async () => {
    renderApp('/catalog?color=white&page=2')
    await screen.findByText('Найдено: 22')
    expect(screen.queryByRole('button', { name: 'Открыть поиск' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'рубашка' } })
    fireEvent.click(screen.getByRole('button', { name: 'Найти' }))
    await waitFor(() => {
        const query = new URLSearchParams(list.mock.calls.at(-1)?.[1])
        expect([query.get('search'), query.get('color'), query.get('page')]).toEqual(['рубашка', 'white', null])
    })
    expect(screen.getByRole('link', { name: 'Каталог' })).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('uses Telegram, then the system, until the shopper chooses a theme', async () => {
    const originalMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia')
    const telegram = window.Telegram
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: true }) })
    try {
        window.Telegram = undefined
        const system = renderApp()
        expect(await screen.findByRole('button', { name: 'Светлая тема' })).toBeInTheDocument()
        system.unmount()
        const webApp = { initData: 'fixture', colorScheme: 'light' as const }
        window.Telegram = { WebApp: webApp }
        const mini = renderApp()
        expect(await screen.findByRole('button', { name: 'Тёмная тема' })).toBeInTheDocument()
        mini.unmount()
        localStorage.setItem('modzone_theme', 'dark')
        renderApp()
        expect(await screen.findByRole('button', { name: 'Светлая тема' })).toBeInTheDocument()
    } finally {
        window.Telegram = telegram
        if (originalMedia) Object.defineProperty(window, 'matchMedia', originalMedia)
        else Reflect.deleteProperty(window, 'matchMedia')
    }
})

test('selects nested and later categories, preserving active search filters and discarding the old page', async () => {
    renderApp('/catalog?search=test&color=white&page=2')
    await screen.findByText('Найдено: 22')
    expect(screen.getByRole('button', { name: 'Аксессуары' })).toBeVisible()
    const disclosure = screen.getByRole('button', { name: 'Категория' })
    expect(disclosure).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(disclosure)
    expect(screen.queryByRole('button', { name: 'Пальто' })).not.toBeInTheDocument()
    fireEvent.click(disclosure)
    const coat = screen.getByRole('button', { name: 'Пальто' })
    expect(coat.querySelector('svg')).toHaveAttribute('data-category-icon', 'coat')
    fireEvent.click(coat)
    await waitFor(() => {
        const params = new URLSearchParams(list.mock.calls.at(-1)?.[1])
        expect([params.get('category'), params.get('search'), params.get('color'), params.get('page')])
            .toEqual(['3', 'test', 'white', null])
    })
    expect(screen.getByRole('button', { name: 'Пальто' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Все товары' }))
    await waitFor(() => expect(new URLSearchParams(list.mock.calls.at(-1)?.[1]).get('category')).toBeNull())
})

test('switches configured hero banners only on request and updates the CTA', async () => {
    renderApp()
    await screen.findByRole('heading', { name: 'Специальное предложение' })
    const main = screen.getByRole('main')
    expect(within(main).getAllByRole('heading', { level: 1 }).map(({ textContent }) => textContent))
        .toEqual(['Специальное предложение'])
    fireEvent.click(screen.getByRole('button', { name: 'Баннер 2' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Новый сезон' })).toBeVisible()
    expect(within(main).getByRole('link', { name: 'Смотреть' })).toHaveAttribute('href', '/catalog')
    fireEvent.click(screen.getByRole('button', { name: 'Баннер 1' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Специальное предложение' })).toBeVisible()
})

test('shows only a Telegram launch action on the tunneled storefront outside Telegram', async () => {
    const meta = document.createElement('meta')
    meta.name = 'modzone-telegram-bot'
    meta.content = 'modzone_fixture_bot'
    document.head.append(meta)
    try {
        await act(async () => { renderApp('/catalog') })
        expect(screen.getByRole('link', { name: 'Открыть в Telegram' }))
            .toHaveAttribute('href', 'https://t.me/modzone_fixture_bot?startapp')
        expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
        expect(list).not.toHaveBeenCalled()
    } finally { meta.remove() }
})

test('updates Telegram safe areas and lets the native back button dismiss catalog filters', async () => {
    const saved = window.Telegram
    const listeners = new Map<string, () => void>()
    let back: (() => void) | undefined
    const app = {
        initData: 'fixture',
        ready: jest.fn(),
        expand: jest.fn(),
        requestFullscreen: jest.fn(),
        isVersionAtLeast: () => true,
        viewportStableHeight: 640,
        contentSafeAreaInset: { top: 40, bottom: 16, left: 0, right: 0 },
        onEvent: (name: string, callback: () => void) => { listeners.set(name, callback) },
        offEvent: (name: string) => { listeners.delete(name) },
        BackButton: {
            onClick: (fn: () => void) => { back = fn },
            offClick: () => { back = undefined },
            show: jest.fn(), hide: jest.fn(),
        },
    }
    window.Telegram = { WebApp: app }
    try {
        const page = renderApp()
        await screen.findByRole('heading', { name: 'Специальное предложение' })
        expect(app.ready).toHaveBeenCalledTimes(1)
        expect(app.requestFullscreen).toHaveBeenCalledTimes(1)
        expect(app.BackButton.hide).toHaveBeenCalled()
        expect(document.documentElement.style.getPropertyValue('--modzone-tg-top')).toBe('40px')
        app.viewportStableHeight = 700
        listeners.get('viewportChanged')?.()
        expect(document.documentElement.style.getPropertyValue('--modzone-tg-height')).toBe('700px')
        listeners.get('fullscreenFailed')?.()
        expect(app.expand).toHaveBeenCalledTimes(2)
        fireEvent.click(screen.getByRole('link', { name: 'Каталог' }))
        fireEvent.click(await screen.findByRole('button', { name: 'Фильтры' }))
        expect(screen.getByRole('dialog')).toBeInTheDocument()
        await waitFor(() => expect(app.BackButton.show).toHaveBeenCalled())
        act(() => back?.())
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        page.unmount()
        expect(listeners.has('viewportChanged')).toBe(false)
        expect(document.documentElement.style.getPropertyValue('--modzone-tg-top')).toBe('')
    } finally { window.Telegram = saved }
})

test('uses safe theme defaults and stable category slugs', () => {
    expect(Object.keys(storeThemes)).toHaveLength(5)
    expect(resolveStoreTheme(undefined)).toEqual(storeThemes.essential)
    expect(resolveStoreTheme('__proto__')).toEqual(storeThemes.essential)
    expect(categoryIconName('modzone-demo-dress')).toBe('dress')
    expect(categoryIconName('custom-category')).toBe('generic')
})

test('applies the seller icon family and keeps the customer mode and approved home order', async () => {
    localStorage.setItem('modzone_theme', 'dark')
    renderApp()
    const headings = await screen.findAllByRole('heading', { level: 2 })
    expect(headings.map(({ textContent }) => textContent)).toEqual(['Новинки', 'Скидки и акции', 'Подборки'])
    expect(document.querySelector('.store-shell')).toHaveAttribute('data-design', 'Bloom')
    expect(screen.getByRole('link', { name: 'Каталог' }).querySelector('svg')).toHaveAttribute('data-family', 'lineal-color')
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    expect(localStorage.getItem('modzone_theme')).toBe('dark')
})

test('requests new arrivals by default and keeps explicit price sorting', async () => {
    renderApp('/catalog')
    await screen.findByText('Найдено: 22')
    expect(new URLSearchParams(list.mock.calls.at(-1)?.[1]).get('ordering')).toBe('newest')
    fireEvent.click(screen.getByRole('button', { name: 'Сортировка' }))
    fireEvent.click(screen.getByRole('button', { name: 'Дешевле' }))
    await waitFor(() => expect(new URLSearchParams(list.mock.calls.at(-1)?.[1]).get('ordering')).toBe('price'))
})

test('hides the audience selector for one audience and preserves an explicit multi-audience selection', async () => {
    const single = renderApp('/catalog')
    await screen.findByText('Найдено: 22')
    expect(screen.queryByRole('navigation', { name: 'Аудитория' })).not.toBeInTheDocument()
    single.unmount()
    configuredAudiences = ['women', 'men']
    renderApp('/catalog?color=white&page=2')
    fireEvent.click(await screen.findByRole('button', { name: 'Женщины' }))
    await waitFor(() => {
        const query = new URLSearchParams(list.mock.calls.at(-1)?.[1])
        expect([query.get('audience'), query.get('color'), query.get('page')]).toEqual(['women', 'white', null])
    })
})

test('favorites stay synchronized with the server across catalog and profile', async () => {
    let saved = false
    request.mockImplementation(async (path: string, options?: { method: string }) => {
        if (path.startsWith('auth/')) return { user: { name: 'QA' }, csrf: 'fixture', oidc_available: true }
        if (path.startsWith('favorites/?')) return saved ? [product] : []
        saved = options?.method === 'PUT'
        return { saved }
    })
    renderApp('/catalog')
    const button = await screen.findByRole('button', { name: 'В избранное' })
    await waitFor(() => expect(button).toBeEnabled())
    fireEvent.click(button)
    await screen.findByRole('button', { name: 'Убрать из избранного' })
    fireEvent.click(screen.getByRole('link', { name: 'Избранное' }))
    await screen.findByRole('heading', { name: 'Избранное' })
    expect(screen.getByRole('link', { name: 'Рубашка' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Убрать из избранного' }))
    await screen.findByText('Здесь появятся сохранённые товары')
})
