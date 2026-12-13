import '@testing-library/jest-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { storefrontRequest } from '../api/storefront'
import ProductReviews from './ProductReviews'

jest.mock('react-router-dom', () => ({ useLocation: () => ({ hash: '' }) }), { virtual: true })
jest.mock('../api/storefront')
jest.mock('../contexts/AuthContext', () => ({
    useOptionalAuth: () => ({ session: { user: { name: 'Anna' }, csrf: 'token' }, loading: false }),
}))
const request = jest.mocked(storefrontRequest)
const review = {
    id: 1, author: 'Anna', text: 'Удобный крой', rating: 5, verified: true, size: 'M',
    color: '', created_at: '2026-12-12', photos: [], seller_response: 'Спасибо',
}

test('shows published reviews and submits an eligible customer review with CSRF', async () => {
    request.mockImplementation(async (path, options) => {
        if (options) return { ...review, status: 'pending' }
        if (path.endsWith('/mine/')) return { eligible: true, review: null }
        return { results: [review], next: null, stats: {
            count: 1, average: 5, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 1 },
        } }
    })
    render(<ProductReviews productId={7} language="ru" />)
    expect(await screen.findByText('Удобный крой')).toBeInTheDocument()
    expect(screen.getByText('Спасибо')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Оставить отзыв' }))
    fireEvent.change(screen.getByLabelText('Оценка'), { target: { value: '4' } })
    fireEvent.change(screen.getByLabelText('Текст отзыва (необязательно)'), { target: { value: 'Хорошо' } })
    fireEvent.click(screen.getByRole('button', { name: 'Отправить на модерацию' }))
    await waitFor(() => expect(request).toHaveBeenCalledWith('products/7/reviews/mine/', {
        csrf: 'token', method: 'PUT', body: { rating: 4, text: 'Хорошо' },
    }))
})

test('explains missing eligibility in Uzbek', async () => {
    request.mockImplementation(async (path) => path.endsWith('/mine/')
        ? { eligible: false, review: null }
        : { results: [], next: null, stats: { count: 0, average: null, distribution: {} } })
    render(<ProductReviews productId={7} language="uz" />)
    expect(await screen.findByText('Bu mahsulotni olganingizdan keyin sharh yozishingiz mumkin.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sharh yozish' })).toBeNull()
})
