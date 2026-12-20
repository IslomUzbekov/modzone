import '@testing-library/jest-dom'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { storefrontRequest } from '../api/storefront'
import { productApi } from '../api/productApi'
import { CartProvider, useCart } from '../contexts/CartContext'
import { LanguageProvider, useLanguage } from '../contexts/LanguageContext'
import { Product } from '../types/product'
import CartPage from './CartPage'

jest.mock('react-router-dom', () => {
    const { TextEncoder, TextDecoder } = require('util')
    Object.assign(globalThis, { TextEncoder, TextDecoder })
    return jest.requireActual('react-router')
}, { virtual: true })
jest.mock('axios', () => ({ isAxiosError: (error: { isAxiosError?: boolean }) => error.isAxiosError === true }))
jest.mock('../api/storefront', () => ({
    storefrontRequest: jest.fn(),
}))
jest.mock('../api/categoryApi', () => ({ categoryApi: {} }))
jest.mock('../api/productApi', () => ({ productApi: { getById: jest.fn() } }))

const storageKey = 'modzone_cart_v1'
const getById = productApi.getById as jest.MockedFunction<typeof productApi.getById>
const shirt: Product = {
    id: 1, name: 'Рубашка', description: '', price: '999.99', currency: 'UZS',
    image: null, images: [], category: 1, stock: 4, created_at: '',
    variants: [
        { id: 10, sku: 'A', size: 'S', color: 'White', color_key: 'white', price: '12.01', stock_qty: 3 },
        { id: 11, sku: 'B', size: '', color: '', color_key: '', price: '0.29', stock_qty: 1 },
    ],
}
const line = (variantId: number, quantity: number, productId = 1) => ({ productId, variantId, quantity })
const store = (...lines: ReturnType<typeof line>[]) => localStorage.setItem(storageKey, JSON.stringify(lines))
const saved = () => JSON.parse(localStorage.getItem(storageKey) ?? '[]')
const Page = () => {
    const { setLanguage } = useLanguage()
    return <><button onClick={() => setLanguage('uz')}>UZ</button><CartPage /></>
}
const open = () => render(<MemoryRouter><CartProvider><LanguageProvider><Page /></LanguageProvider></CartProvider></MemoryRouter>)
const button = (name: string) => screen.getByRole('button', { name })
const row = (variantId: number) => within(screen.getAllByRole('listitem')[variantId - 10])
const total = () => screen.getByText(/^Итого:/)

beforeEach(() => {
    localStorage.clear()
    getById.mockReset()
    getById.mockResolvedValue(shirt)
})

test('refreshes once per product and updates exact totals, quantity and persisted lines', async () => {
    store(line(10, 2), line(11, 1))
    const page = open()
    await screen.findAllByRole('link', { name: 'Рубашка' })
    expect(getById).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Белый · S')).toBeInTheDocument()
    expect(total()).toHaveTextContent('24,31 сум')
    expect(row(11).getByRole('button', { name: 'Увеличить количество' })).toBeDisabled()
    fireEvent.click(row(10).getByRole('button', { name: 'Увеличить количество' }))
    expect(total()).toHaveTextContent('36,32 сум')
    expect(row(10).getByRole('button', { name: 'Увеличить количество' })).toBeDisabled()
    fireEvent.click(row(10).getByRole('button', { name: 'Уменьшить количество' }))
    fireEvent.click(row(11).getByRole('button', { name: 'Удалить' }))
    expect(saved()).toEqual([line(10, 2)])
    page.unmount()
    open()
    await waitFor(() => expect(total()).toHaveTextContent('24,02 сум'))
    expect(screen.getByRole('link', { name: 'Оформить заказ' })).toHaveAttribute('href', '/checkout')
    fireEvent.click(button('Очистить корзину'))
    expect(screen.getByText('Корзина пуста')).toBeInTheDocument()
    expect(saved()).toEqual([])
})

test('retains failed and deleted items, refreshes in Uzbek and allows stock correction', async () => {
    store(line(10, 4), line(12, 1), line(20, 1, 2))
    getById.mockRejectedValueOnce(new Error('offline'))
        .mockRejectedValueOnce({ isAxiosError: true, response: { status: 404 } })
        .mockResolvedValueOnce({ ...shirt, name: 'Ko‘ylak' })
        .mockRejectedValueOnce({ isAxiosError: true, response: { status: 404 } })
    open()
    expect(await screen.findByText('Не удалось обновить некоторые товары')).toBeInTheDocument()
    expect(saved()).toEqual([line(10, 4), line(12, 1), line(20, 1, 2)])
    fireEvent.click(button('UZ'))
    expect(await screen.findByText('Qoldiq yetarli emas: 3')).toBeInTheDocument()
    expect(screen.getAllByText('Mahsulot yoki variant mavjud emas')).toHaveLength(2)
    expect(row(10).getByRole('link', { name: 'Ko‘ylak' })).toHaveAttribute('href', '/product/1')
    fireEvent.click(button('Miqdorni 3 gacha kamaytirish'))
    expect(saved()[0]).toEqual(line(10, 3))
    expect(getById).toHaveBeenLastCalledWith(2, 'uz')
})

test('retries API failures, marks zero stock and recovers from corrupted storage', async () => {
    localStorage.setItem(storageKey, '{broken')
    const page = open()
    expect(screen.getByText('Корзина пуста')).toBeInTheDocument()
    expect(getById).not.toHaveBeenCalled()
    page.unmount()
    store(line(10, 2), line(10, 5), line(11, -1))
    getById.mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValueOnce({ ...shirt, variants: [{ ...shirt.variants[0], stock_qty: 0 }] })
    open()
    await screen.findByText('Не удалось обновить некоторые товары')
    expect(saved()).toEqual([line(10, 2)])
    fireEvent.click(button('Повторить'))
    expect(await screen.findByText('Нет в наличии')).toBeInTheDocument()
    expect(total()).toHaveTextContent('—')
    expect(button('Оформить заказ')).toBeDisabled()
    expect(saved()).toEqual([line(10, 2)])
})

test('requires login at checkout and keeps the public cart link', async () => {
    jest.mocked(storefrontRequest).mockResolvedValue({ user: null, csrf: 'test', oidc_available: true })
    store(line(10, 1))
    render(<MemoryRouter initialEntries={['/checkout']}>
        <CartProvider><LanguageProvider><App /></LanguageProvider></CartProvider>
    </MemoryRouter>)
    expect(await screen.findByRole('button', { name: 'Войти через Telegram' })).toBeEnabled()
    expect(screen.getByRole('link', { name: 'Корзина (1)' })).toHaveAttribute('href', '/cart')
})


test('keeps carts for separate stores isolated from each other and from legacy storage', () => {
    const read = (key: string) => JSON.parse(localStorage.getItem(key) ?? '[]')
    const a = '114e5d0b-d1b3-46ee-9b62-7838beecaa15'
    const b = '214e5d0b-d1b3-46ee-9b62-7838beecaa15'
    localStorage.setItem(storageKey + ':' + a, JSON.stringify([line(10, 2)]))
    store(line(11, 1))
    const Count = () => <span>{useCart().lines.reduce((total, item) => total + item.quantity, 0)} in cart</span>
    const first = render(<CartProvider storeId={b}><Count /></CartProvider>)
    expect(screen.getByText('0 in cart')).toBeInTheDocument()
    expect(read(storageKey + ':' + b)).toEqual([])
    first.unmount()
    render(<CartProvider storeId={a}><Count /></CartProvider>)
    expect(screen.getByText('2 in cart')).toBeInTheDocument()
    expect(read(storageKey + ':' + a)).toEqual([line(10, 2)])
    expect(saved()).toEqual([line(11, 1)])
})
