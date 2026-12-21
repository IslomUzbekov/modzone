import '@testing-library/jest-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { productApi } from '../api/productApi'
import { storefrontRequest } from '../api/storefront'
import { CartProvider } from '../contexts/CartContext'
import { LanguageProvider } from '../contexts/LanguageContext'
import { Product } from '../types/product'
import { ShopperOrder } from '../types/shopperOrder'

jest.mock('react-router-dom', () => {
    const { TextEncoder, TextDecoder } = require('util')
    Object.assign(globalThis, { TextEncoder, TextDecoder })
    return jest.requireActual('react-router')
}, { virtual: true })
jest.mock('axios', () => ({ isAxiosError: jest.fn() }))
jest.mock('../api/categoryApi', () => ({ categoryApi: {} }))
jest.mock('../api/productApi', () => ({ productApi: { getById: jest.fn(), getAll: jest.fn() } }))
jest.mock('../api/storefront', () => ({ storefrontRequest: jest.fn(), StorefrontError: Error }))

const request = storefrontRequest as jest.MockedFunction<typeof storefrontRequest>
const product: Product = {
    id: 1, name: 'Рубашка', description: '', price: '12.35', image: null,
    category: 1, stock: 3, currency: 'UZS', created_at: '', images: [],
    variants: [{ id: 10, sku: 'A', size: 'S', color: 'White', color_key: 'white', price: '12.35', stock_qty: 3 }],
}
const order: ShopperOrder = {
    number: 'MZ-123', status: 'created', payment_method: 'cash', payment_status: 'unpaid',
    fee_status: 'pending', fulfillment: 'delivery', address: 'Fixture', delivery_terms: '',
    pickup_details: '', transfer_instructions: '', subtotal: '24.70', delivery_fee: null, total: null,
    items: [{ name: 'Рубашка', color: 'White', size: 'S', quantity: 2, price: '12.35', subtotal: '24.70' }],
}
const session = { user: { name: 'Buyer' }, csrf: 'fixture-csrf', oidc_available: true }
const cartKey = 'modzone_cart_v1'
const continueCheckout = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Продолжить' }))
    fireEvent.click(screen.getByRole('button', { name: 'Продолжить' }))
}
const open = (path: string) => render(<MemoryRouter initialEntries={[path]}>
    <CartProvider><LanguageProvider><App /></LanguageProvider></CartProvider>
</MemoryRouter>)

beforeEach(() => {
    Object.defineProperty(globalThis, 'crypto', { value: require('crypto').webcrypto, configurable: true })
    localStorage.clear()
    sessionStorage.clear()
    localStorage.setItem(cartKey, JSON.stringify([{ productId: 1, variantId: 10, quantity: 2 }]))
    request.mockReset()
    jest.mocked(productApi.getById).mockResolvedValue(product)
    window.Telegram = undefined
})

test('logs in and retries checkout after reload with the same key and no client prices', async () => {
    window.Telegram = { WebApp: { initData: 'fixture-raw-signed-data' } }
    let posts = 0
    request.mockImplementation(async (path) => {
        if (path === 'auth/session/') return { ...session, user: null }
        if (path === 'auth/telegram/') return session
        if (path === 'checkout/options/') return { pickup: null, delivery: { fee: null, zone: '' }, payments: ['cash'] }
        if (path === 'orders/' && ++posts === 1) throw new Error('network')
        return order
    })
    const first = open('/checkout')
    expect(await screen.findByLabelText('Телефон')).toBeInTheDocument()
    expect(screen.getByText(/Белый · S/)).toBeInTheDocument()
    expect(request).toHaveBeenCalledWith('auth/telegram/', {
        csrf: 'fixture-csrf', body: { init_data: 'fixture-raw-signed-data' },
    })
    fireEvent.change(screen.getByLabelText('Телефон'), { target: { value: '+998901234567' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Доставка' }))
    fireEvent.change(screen.getByLabelText('Адрес'), { target: { value: 'Fixture' } })
    expect(screen.getByText(/Стоимость доставки уточнит продавец/)).toBeInTheDocument()
    continueCheckout()
    const submit = screen.getByRole('button', { name: 'Подтвердить заказ' })
    fireEvent.click(submit)
    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось подтвердить заказ')
    expect(JSON.parse(localStorage.getItem(cartKey) ?? '[]')).toHaveLength(1)
    first.unmount()
    expect(sessionStorage.getItem('modzone_checkout_attempt')).not.toContain('+998901234567')
    jest.mocked(productApi.getById).mockResolvedValue({
        ...product, variants: [{ ...product.variants[0], stock_qty: 0 }],
    })
    open('/checkout')
    fireEvent.change(await screen.findByLabelText('Телефон'), { target: { value: '+998901234567' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Доставка' }))
    fireEvent.change(screen.getByLabelText('Адрес'), { target: { value: 'Fixture' } })
    continueCheckout()
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить заказ' }))
    expect(await screen.findByRole('heading', { name: 'Заказ принят' })).toBeInTheDocument()
    expect(screen.getByText('Оплата при получении')).toBeInTheDocument()
    expect(screen.queryByText(/^Итого:/)).not.toBeInTheDocument()
    const calls = request.mock.calls.filter(([path]) => path === 'orders/')
    expect(calls).toHaveLength(2)
    expect(calls[0][1]?.idempotencyKey).toMatch(/^[a-f0-9]{32}$/)
    expect(calls[0][1]).toEqual(calls[1][1])
    expect(calls[0][1]?.body).not.toHaveProperty('price')
    expect(calls[0][1]?.body).toHaveProperty('expected_subtotal', '24.70')
    expect(calls[0][1]?.body).toHaveProperty('expected_delivery_fee', null)
    expect(calls[0][1]?.body).toHaveProperty('items', [{ variant_id: 10, quantity: 2 }])
    await waitFor(() => expect(localStorage.getItem(cartKey)).toBe('[]'))
})

test('saves opt-in preferences separately and keeps unavailable delivery permission visible', async () => {
    const prefs = {
        notify_confirmation: false, notify_status: false, notify_delivery: false, notify_marketing: false,
        notification_language: 'uz', can_message: false,
    }
    request.mockImplementation(async (path, options) => path === 'auth/session/' ? session : options?.body ?? prefs)
    localStorage.setItem('modzone_language', 'uz')
    open('/notifications')
    const confirm = await screen.findByRole('checkbox', { name: 'Buyurtma tasdig‘i' })
    fireEvent.click(confirm)
    expect(screen.getByRole('checkbox', { name: 'Reklama xabarlari' })).not.toBeChecked()
    expect(screen.getByText(/Telegram orqali yozish ruxsati yo‘q/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Saqlash' }))
    expect(await screen.findByText('Saqlandi')).toBeInTheDocument()
    expect(request).toHaveBeenLastCalledWith('auth/preferences/', {
        csrf: 'fixture-csrf', body: { ...prefs, notify_confirmation: true },
    })
})

test('buys only the selected variant and preserves the existing cart', async () => {
    request.mockImplementation(async path => {
        if (path === 'auth/session/') return session
        if (path === 'checkout/options/') return { pickup: 'Shop', delivery: null, payments: ['cash'] }
        if (path === 'favorites/?lang=ru') return []
        return order
    })
    const saved = localStorage.getItem(cartKey)
    open('/checkout?buy=1.10.1.' + 'a'.repeat(32))
    fireEvent.change(await screen.findByLabelText('Телефон'), { target: { value: '+998901234567' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Самовывоз' }))
    continueCheckout()
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить заказ' }))
    expect(await screen.findByRole('heading', { name: 'Заказ принят' })).toBeInTheDocument()
    expect(request.mock.calls.find(([path]) => path === 'orders/')?.[1]?.body)
        .toMatchObject({ items: [{ variant_id: 10, quantity: 1 }] })
    expect(localStorage.getItem(cartKey)).toBe(saved)
})

test.each([
    ['refund_pending', 'Возврат оплаты ожидается'],
    ['refunded', 'Возврат оплаты подтверждён'],
])('shows the customer payment state %s in order history', async (status, label) => {
    const historyOrder = {
        ...order, status: 'confirmed', payment_method: 'transfer',
        payment_status: status, total: '24.70', transfer_instructions: 'Fixture pay instructions',
    }
    request.mockImplementation(async (path) => path === 'auth/session/' ? session : [historyOrder])
    open('/orders')
    expect(await screen.findByText(label)).toBeInTheDocument()
    expect(screen.queryByText('Перевод ожидает подтверждения продавца')).not.toBeInTheDocument()
    expect(screen.queryByText('Fixture pay instructions')).not.toBeInTheDocument()
})


test('recovers an already placed order using its key even when the catalog is offline', async () => {
    const key = '0123456789abcdef0123456789abcdef'
    sessionStorage.setItem('modzone_checkout_attempt', JSON.stringify({ cart: '1:10:2', key, language: 'ru' }))
    jest.mocked(productApi.getById).mockRejectedValue(new Error('offline'))
    request.mockImplementation(async (path) => {
        if (path === 'auth/session/') return session
        if (path === 'orders/receipt/') return { ...order, id: 4 }
        throw new Error('offline')
    })
    open('/checkout')
    fireEvent.click(await screen.findByRole('button', { name: 'Проверить предыдущую попытку' }))
    expect(await screen.findByRole('heading', { name: 'Заказ принят' })).toBeInTheDocument()
    expect(request).toHaveBeenCalledWith('orders/receipt/', { method: 'GET', idempotencyKey: key })
    expect(request.mock.calls.some(([path]) => path === 'orders/')).toBe(false)
    expect(screen.getByRole('link', { name: 'Детали заказа' })).toHaveAttribute('href', '/orders/4')
    expect(localStorage.getItem(cartKey)).toBe('[]')
})

test('shows the public timeline without replacing the order and payment statuses', async () => {
    request.mockImplementation(async (path) => {
        if (path === 'auth/session/') return session
        if (path === 'orders/4/') return { ...order, id: 4, status: 'confirmed', payment_status: 'refund_pending' }
        if (path === 'orders/4/timeline/') return {
            events: [{ kind: 'refund_requested', status: 'confirmed', payment_status: 'refund_pending', created_at: '2026-12-01T08:00:00Z' }],
        }
        throw new Error('unexpected request')
    })
    open('/orders/4')
    expect(await screen.findByText('Подтверждён')).toBeInTheDocument()
    expect(screen.getByText('Возврат оплаты ожидается')).toBeInTheDocument()
    expect(await screen.findByText('Возврат ожидается')).toBeInTheDocument()
})

test('opens a supported product from the Telegram start parameter', async () => {
    window.Telegram = { WebApp: { initData: 'fixture-raw-signed-data', initDataUnsafe: { start_param: 'product_1' } } }
    request.mockImplementation(async (path) => path === 'auth/session/' ? session : {})
    open('/')
    await waitFor(() => expect(productApi.getById).toHaveBeenCalledWith(1, 'ru'))
})
