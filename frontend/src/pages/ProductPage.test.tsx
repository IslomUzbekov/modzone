import '@testing-library/jest-dom'
import { fireEvent, render, screen } from '@testing-library/react'
import { productApi } from '../api/productApi'
import { CartProvider } from '../contexts/CartContext'
import { LanguageProvider, useLanguage } from '../contexts/LanguageContext'
import { Product } from '../types/product'
import ProductPage from './ProductPage'

let mockId = '1'

jest.mock('react-router-dom', () => ({
    useNavigate: () => jest.fn(),
    useParams: () => ({ id: mockId }),
    useLocation: () => ({ state: null }),
    Link: ({ to, children, ...props }: React.ComponentProps<'a'> & { to: string }) => <a href={to} {...props}>{children}</a>,
}), { virtual: true })
jest.mock('axios', () => ({ isAxiosError: (error: { isAxiosError?: boolean }) => error.isAxiosError === true }))
jest.mock('../api/productApi', () => ({ productApi: { getById: jest.fn() } }))

const product: Product = {
    id: 1, name: 'Футболка', description: 'Хлопок', price: '10000.00',
    image: null, category: 1, stock: 12, created_at: '2026-01-01T00:00:00Z',
    currency: 'UZS',
    variants: [
        { id: 1, sku: 'A', color: 'White', color_key: 'white', size: 'S', price: '10000.00', stock_qty: 4 },
        { id: 2, sku: 'B', color: ' white ', color_key: 'white', size: 'M', price: '20000.00', stock_qty: 2 },
        { id: 3, sku: 'C', color: 'Black', color_key: 'black', size: 'S', price: '30000.00', stock_qty: 6 },
        { id: 4, sku: 'D', color: 'Black', color_key: 'black', size: 'M', price: '40000.00', stock_qty: 0 },
    ],
    images: [
        { id: 1, image: 'http://backend:8000/media/white.jpg', alt: 'White front', color: 'white' },
        { id: 2, image: '/media/white-back.jpg', alt: 'White back', color: 'white' },
        { id: 3, image: '/media/general.jpg', alt: 'General', color: '' },
    ],
}

const getById = productApi.getById as jest.MockedFunction<typeof productApi.getById>
const button = (name: string) => screen.getByRole('button', { name: name === 'Добавить в корзину' ? /^Добавить в корзину/ : name })

const Screen = () => {
    const { setLanguage } = useLanguage()
    return <><button onClick={() => setLanguage('uz')}>UZ</button><ProductPage /></>
}

const renderPage = () => render(<CartProvider><LanguageProvider><Screen /></LanguageProvider></CartProvider>)

beforeEach(() => {
    mockId = '1'
    localStorage.clear()
    getById.mockReset()
    getById.mockResolvedValue(product)
})

test('selects in-stock variants and updates price, availability and photos without fetching', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Футболка' })
    expect(screen.getByAltText('White front')).toHaveAttribute('src', '/media/white.jpg')
    fireEvent.click(button('Фото 2'))
    expect(screen.getByAltText('White back')).toHaveAttribute('src', '/media/white-back.jpg')
    fireEvent.click(button('M'))
    expect(screen.getByText(/^20\s000 сум$/, { selector: '.price-display__current' })).toBeInTheDocument()
    expect(screen.getByText('В наличии')).toBeInTheDocument()
    fireEvent.click(button('Чёрный'))
    expect(button('S')).toHaveAttribute('aria-pressed', 'true')
    expect(button('M')).toBeDisabled()
    fireEvent.click(button('M'))
    expect(screen.getByText(/^30\s000 сум$/, { selector: '.price-display__current' })).toBeInTheDocument()
    expect(screen.queryByText(/Остаток:/)).not.toBeInTheDocument()
    expect(screen.getByAltText('General')).toBeInTheDocument()
    expect(getById).toHaveBeenCalledTimes(1)
    expect(button('Добавить в корзину')).toBeEnabled()
})

test('preserves the selected variant when language changes', async () => {
    getById.mockResolvedValueOnce(product)
    getById.mockResolvedValueOnce({ ...product, name: 'Futbolka', variants: [...product.variants].reverse() })
    renderPage()
    await screen.findByRole('heading', { name: 'Футболка' })
    fireEvent.click(button('M'))
    fireEvent.click(button('UZ'))
    await screen.findByRole('heading', { name: 'Futbolka' })
    expect(button('M')).toHaveAttribute('aria-pressed', 'true')
    expect(button('Oq')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Sotuvda bor')).toBeInTheDocument()
    expect(getById).toHaveBeenLastCalledWith(1, 'uz')
})

test('shows placeholders for missing photos and an unavailable product', async () => {
    getById.mockResolvedValueOnce({ ...product, variants: [], images: [], price: null })
    renderPage()
    expect(await screen.findByText('Нет в наличии')).toBeInTheDocument()
    expect(screen.getByText('Изображение недоступно')).toBeInTheDocument()
})

test.each([
    [new Error('Network error'), 'Не удалось загрузить товар'],
    [{ isAxiosError: true, response: { status: 404 } }, 'Товар не найден'],
])('shows a localized API error (%p)', async (error, message) => {
    getById.mockRejectedValueOnce(error)
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
})

test('rejects invalid IDs before sending a request', () => {
    mockId = '1e2'
    renderPage()
    expect(screen.getByRole('alert')).toHaveTextContent('Неверный номер товара')
    expect(getById).not.toHaveBeenCalled()
})

test('uses a size-free and color-free variant and resets selection on another product', async () => {
    const { rerender } = renderPage()
    await screen.findByRole('heading', { name: 'Футболка' })
    fireEvent.click(button('M'))
    mockId = '2'
    getById.mockResolvedValueOnce({
        ...product, id: 2, name: 'Сумка', images: [], image: '/media/bag.jpg',
        variants: [{ ...product.variants[0], id: 5, color: '', color_key: '', size: '', stock_qty: 9 }],
    })
    rerender(<CartProvider><LanguageProvider><Screen /></LanguageProvider></CartProvider>)
    await screen.findByRole('heading', { name: 'Сумка' })
    expect(screen.getByText('В наличии')).toBeInTheDocument()
    expect(screen.getByAltText('Сумка')).toHaveAttribute('src', '/media/bag.jpg')
    expect(screen.queryByRole('group', { name: 'Размер' })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Цвет' })).not.toBeInTheDocument()
})

test('does not show another color’s photos when the selected color has no gallery', async () => {
    getById.mockResolvedValueOnce({ ...product, images: product.images.slice(0, 2), image: '/media/white.jpg' })
    renderPage()
    await screen.findByRole('heading', { name: 'Футболка' })
    fireEvent.click(button('Фото 2'))
    fireEvent.click(button('Чёрный'))
    expect(screen.getByText('Изображение недоступно')).toBeInTheDocument()
    fireEvent.click(button('Белый'))
    expect(button('S')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByAltText('White front')).toBeInTheDocument()
})

test('disables variant selection when all stock is zero', async () => {
    getById.mockResolvedValueOnce({
        ...product, variants: product.variants.map((variant) => ({ ...variant, stock_qty: 0 })),
    })
    renderPage()
    expect(await screen.findByText('Нет в наличии')).toBeInTheDocument()
    expect(button('Белый')).toBeDisabled()
    expect(button('Чёрный')).toBeDisabled()
    expect(button('S')).toBeDisabled()
    expect(screen.queryByText(/Остаток:/)).not.toBeInTheDocument()
})

test('shows standard and custom swatches with selected and disabled states', async () => {
    getById.mockResolvedValueOnce({
        ...product,
        variants: [
            ...product.variants.slice(0, 2).map((item) => ({ ...item, color_key: ' WHITE ' })),
            { ...product.variants[2], color: 'Sea Glass', color_key: 'sea glass' },
            { ...product.variants[3], stock_qty: 0 },
        ],
    })
    renderPage()
    await screen.findByRole('heading', { name: 'Футболка' })
    expect(button('Белый').querySelector('.product-details__swatch')).toHaveStyle({ backgroundColor: '#ffffff' })
    expect(button('Белый')).toHaveAttribute('aria-pressed', 'true')
    expect(button('Чёрный')).toBeDisabled()
    expect(button('Sea Glass').querySelector('.product-details__swatch')).toHaveTextContent('?')
    fireEvent.click(button('Sea Glass'))
    expect(button('Sea Glass')).toHaveAttribute('aria-pressed', 'true')
    expect(button('Белый')).toHaveAttribute('aria-pressed', 'false')
})


test('adds selected variants, merges repeated adds and respects remaining stock', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Футболка' })
    fireEvent.click(button('M'))
    fireEvent.click(button('Добавить в корзину'))
    expect(screen.getByRole('status')).toHaveTextContent('Добавлено в корзину')
    fireEvent.click(button('Добавить в корзину'))
    expect(button('Добавить в корзину')).toBeDisabled()
    expect(screen.getByText('Достигнут доступный остаток')).toBeInTheDocument()
    fireEvent.click(button('Чёрный'))
    fireEvent.click(button('Увеличить количество'))
    expect(button('Добавить в корзину')).toHaveAccessibleName('Добавить в корзину')
    expect(screen.getByText(/^30\s000 сум$/, { selector: '.price-display__current' })).toBeVisible()
    const buy = screen.getByRole('button', { name: 'Купить сейчас' })
    const bar = buy.closest('.product-details__bar')
    expect(bar).toContainElement(button('Добавить в корзину'))
    expect(bar).not.toHaveTextContent('сум')
    expect(screen.getByRole('heading', { name: 'Отзывы' })).toBeVisible()
    fireEvent.click(button('Добавить в корзину'))
    expect(JSON.parse(localStorage.getItem('modzone_cart_v1') ?? 'null')).toEqual([
        { productId: 1, variantId: 2, quantity: 2 },
        { productId: 1, variantId: 3, quantity: 2 },
    ])
})

test('swipes within a stable gallery frame and handles a failed photo', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Футболка' })
    const front = screen.getByAltText('White front')
    const frame = front.parentElement!
    fireEvent.touchStart(frame, { touches: [{ clientX: 165, clientY: 50 }] })
    fireEvent.touchEnd(frame, { changedTouches: [{ clientX: 65, clientY: 54 }] })
    const back = screen.getByAltText('White back')
    expect(back.parentElement).toBe(frame)
    fireEvent.error(back)
    expect(screen.getByText('Изображение недоступно')).toBeInTheDocument()
    fireEvent.click(button('Фото 1'))
    expect(screen.getByAltText('White front')).toBeInTheDocument()
})


test('shows the actual size chart and shares the current product', async () => {
    getById.mockResolvedValue({ ...product, size_chart: { unit: 'cm', columns: ['Размер', 'Грудь'], rows: [['M', '92']] } })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Таблица размеров' }))
    expect(screen.getByRole('dialog', { name: 'Таблица размеров' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: '92' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Поделиться товаром' }))
    expect(screen.getByRole('textbox', { name: 'Ссылка на товар' })).toHaveValue(window.location.origin + '/product/1')
})
