import '@testing-library/jest-dom'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { Product } from '../types/product'
import ProductList from './ProductList'

// CRA Jest resolves React Router's core package, but not the v7 DOM re-export.
jest.mock('react-router-dom', () => {
    const { TextEncoder, TextDecoder } = require('util')
    Object.assign(globalThis, { TextEncoder, TextDecoder })
    return jest.requireActual('react-router')
}, { virtual: true })

const shirt: Product = {
    id: 7, name: 'Рубашка', description: '', price: '125000.50',
    image: null, category: 1, stock: 3, created_at: '2026-01-01T00:00:00Z',
    currency: 'UZS', variants: [],
    images: [{ id: 1, image: 'http://backend:8000/media/shirt.jpg', alt: '', color: '' }],
}
const bag = { ...shirt, id: 8, name: 'Сумка', price: null, images: [] }

test('navigates via a named product link and shows UZS prices and image fallbacks', () => {
    render(<MemoryRouter><Routes>
        <Route path="/" element={<ProductList products={[shirt, bag]} language="ru" />} />
        <Route path="/product/7" element={<h1>Карточка рубашки</h1>} />
    </Routes></MemoryRouter>)
    const link = screen.getByRole('link', { name: 'Рубашка' })
    expect(link).toHaveAttribute('href', '/product/7')
    expect(within(link).getByText(/125\s000,5 сум/)).toBeInTheDocument()
    expect(link.querySelector('img')).toHaveAttribute('src', '/media/shirt.jpg')
    expect(screen.getByText('Изображение недоступно')).toBeInTheDocument()
    expect(screen.getByText('Цена не указана')).toBeInTheDocument()
    fireEvent.click(link)
    expect(screen.getByRole('heading', { name: 'Карточка рубашки' })).toBeInTheDocument()
})

test('updates catalog labels in Uzbek and handles a failed image', () => {
    const { rerender } = render(<MemoryRouter><ProductList products={[shirt, bag]} language="ru" /></MemoryRouter>)
    const image = screen.getByRole('link', { name: 'Рубашка' }).querySelector('img')
    if (!image) throw new Error('Expected a product image')
    fireEvent.error(image)
    rerender(<MemoryRouter><ProductList
        products={[{ ...shirt, name: 'Ko‘ylak' }, { ...bag, name: 'Sumka' }]}
        language="uz"
    /></MemoryRouter>)
    expect(screen.getByRole('link', { name: 'Ko‘ylak' })).toBeInTheDocument()
    expect(screen.getAllByText('Rasm mavjud emas')).toHaveLength(2)
    expect(screen.getByText('Narx ko‘rsatilmagan')).toBeInTheDocument()
    expect(screen.getByText(/125\s000[.,]5 so‘m/)).toBeInTheDocument()
})
