import '@testing-library/jest-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { productApi } from '../api/productApi'
import { storefrontRequest } from '../api/storefront'
import { AuthProvider } from '../contexts/AuthContext'
import { CartProvider } from '../contexts/CartContext'
import { FavoritesProvider } from '../contexts/FavoritesContext'
import { LanguageProvider } from '../contexts/LanguageContext'
import type { Product } from '../types/product'
import Customer from './Customer'

jest.mock('../api/productApi', () => ({ productApi: { list: jest.fn(), getById: jest.fn() } }))
jest.mock('../api/storefront', () => ({ storefrontRequest: jest.fn(), StorefrontError: Error }))

const product: Product = {
  id: 41, name: 'Original transfer test', description: '', price: '15.00', image: null, stock: 2,
  category: 8, audience: 'women', created_at: '', currency: 'UZS', images: [],
  variants: [{ id: 710, sku: 'VISIBLE', color: 'Белый', color_key: 'белый', size: 'M', price: '15.00', stock_qty: 2 }],
}

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  window.localStorage.clear()
  Object.defineProperty(globalThis, 'crypto', { value: require('crypto').webcrypto, configurable: true })
  jest.mocked(productApi.list).mockResolvedValue({ count: 1, next: null, previous: null, results: [product] })
  jest.mocked(productApi.getById).mockResolvedValue(product)
  jest.mocked(storefrontRequest).mockImplementation(async (path: string) => {
    if (path === 'auth/session/') return { user: null, csrf: 'synthetic' }
    if (path.startsWith('catalog/options/')) return {
      categories: [
        { id: 7, slug: 'clothing', name: 'Одежда', parent: null, image: null },
        { id: 8, slug: 'tees', name: 'Футболки', parent: 7, image: null },
      ],
    }
    if (path.startsWith('storefront/')) return {
      brand: { name: 'Store from API', theme_id: 'bloom' }, audiences: ['women'], promotions: [], collections: [],
      sections: [{ kind: 'new', products: [product] }],
    }
    if (path.includes('/reviews/')) return { results: [] }
    throw new Error('Unknown path: ' + path)
  })
})

test('the Customer entry uses the transferred shell and opens API variants without a simulated cart', async () => {
  render(<CartProvider storeId="test-store"><LanguageProvider><AuthProvider><FavoritesProvider>
    <Customer />
  </FavoritesProvider></AuthProvider></LanguageProvider></CartProvider>)
  const title = await screen.findByRole('heading', { name: 'Store from API' })
  expect(title).toHaveClass('top-app-bar-title')
  expect(screen.getByRole('navigation', { name: /Основные разделы|Навигация/i })).toHaveClass('tabs')
  fireEvent.click(screen.getByRole('button', { name: /Original transfer test 15/i }))
  await screen.findByRole('heading', { name: 'Original transfer test' })
  fireEvent.click(screen.getByRole('button', { name: 'Добавить в корзину' }))
  await waitFor(() => expect(JSON.parse(window.localStorage.getItem('modzone_cart_v1:test-store') ?? '[]'))
    .toEqual([{ productId: 41, variantId: 710, quantity: 1 }]))
})
