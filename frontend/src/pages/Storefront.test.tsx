import '@testing-library/jest-dom'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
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
    storefrontRequest: async () => ({ user: null, csrf: 'fixture', oidc_available: true }),
}))
jest.mock('../api/productApi', () => ({ productApi: { list: jest.fn() } }))

const product: Product = {
    id: 12, name: 'Рубашка', description: '', price: '80.00', compare_at_price: '100.00', discount_percent: 20,
    image: null, category: 1, stock: 3, created_at: '', currency: 'UZS', variants: [], images: [],
}
const list = productApi.list as jest.MockedFunction<typeof productApi.list>
const renderApp = (route = '/') => render(<MemoryRouter initialEntries={[route]}>
    <LanguageProvider><CartProvider><App /></CartProvider></LanguageProvider>
</MemoryRouter>)

beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
    list.mockReset().mockResolvedValue({ results: [product], count: 22, previous: null, next: '?page=2' })
    Object.defineProperty(globalThis, 'fetch', { configurable: true, value: jest.fn(async (url: string) => {
        const uz = url.includes('lang=uz')
        return {
            ok: true,
            json: async () => url.includes('catalog/options')
                ? { categories: [{ id: 1, name: 'Одежда', parent: null }], collections: [],
                    colors: [{ label: 'White', value: 'white' }], sizes: ['M'] }
                : {
                    brand: { name: 'Fixture store', logo: null, primary: '#eeeeee', accent: '#e1ddce', tagline: '' },
                    categories: [], collections: [],
                    promotions: [{ id: 1, title: uz ? 'Maxsus taklif' : 'Специальное предложение',
                        subtitle: '', image: '/media/banner.jpg', link: '/catalog?deals=true' }],
                    sections: [{ kind: 'deals', products: [{ ...product, name: uz ? 'Ko‘ylak' : product.name }] }],
                },
        }
    }) })
})

test('shows published content, seller branding and real discount, and localizes on language switch', async () => {
    renderApp()
    expect(await screen.findByRole('heading', { name: 'Специальное предложение' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Fixture store' })).toBeVisible()
    const card = screen.getByRole('link', { name: 'Рубашка' })
    expect(within(card).getByText('−20%')).toBeVisible()
    expect(within(card).getByText('80 сум')).toBeVisible()
    expect(within(card).getByText('100 сум').tagName).toBe('DEL')
    expect(screen.queryByText('Бестселлеры')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'UZ' }))
    expect(await screen.findByRole('heading', { name: 'Maxsus taklif' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ko‘ylak' })).toBeInTheDocument()
})

test('submits shareable filters to the API and preserves them when paginating', async () => {
    renderApp('/catalog?search=' + encodeURIComponent('рубашка'))
    await screen.findByText('Найдено: 22')
    fireEvent.click(screen.getByText('Фильтры'))
    const color = await screen.findByLabelText('Цвет')
    await waitFor(() => expect(within(color).getByRole('option', { name: 'White' })).toBeInTheDocument())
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

test('opens search from an icon, focuses the field, restores focus on Escape and preserves catalog filters on submit', async () => {
    renderApp('/catalog?color=white&page=2')
    await screen.findByText('Найдено: 22')
    const trigger = screen.getByRole('button', { name: 'Открыть поиск' })
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
    trigger.focus()
    fireEvent.click(trigger)
    const field = screen.getByRole('searchbox', { name: 'Поиск по каталогу' })
    expect(field).toHaveFocus()
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    fireEvent.click(trigger)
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
        const webApp = { initData: 'fixture', colorScheme: 'light' }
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
