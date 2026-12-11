// src/api/productApi.ts
import { Product } from '../types/product'; // ✅ Импортируем типы
import axiosClient from './axios'; // ✅ Импортируем API-клиент

export interface PaginatedResponse<T> {
    count: number
    next: string | null
    previous: string | null
    results: T[]
}

export const productApi = {
    async list(language: 'ru' | 'uz', query: string, signal: AbortSignal): Promise<PaginatedResponse<Product>> {
        const filters = new URLSearchParams(query)
        filters.set('lang', language)
        const response = await axiosClient.get<PaginatedResponse<Product>>('products/', { params: filters, signal })
        return response.data
    },

    async getAll(language: 'ru' | 'uz' = 'ru'): Promise<Product[]> {
        try {
            const response = await axiosClient.get<PaginatedResponse<Product>>(
                'products/',
                { params: { lang: language } }
            )

            return response.data.results
        } catch (error) {
            if (error instanceof Error) {
                throw new Error(error.message)
            }

            throw new Error('Ошибка загрузки товаров.')
        }
    },

    async getById(
        id: number,
        language: 'ru' | 'uz' = 'ru'
    ): Promise<Product> {
        const response = await axiosClient.get<Product>(
            `products/${id}/`,
            { params: { lang: language } }
        )
        return response.data
    },

    async getByCategory(
        categoryId: number,
        language: 'ru' | 'uz' = 'ru'
    ): Promise<Product[]> {
        const response = await axiosClient.get<PaginatedResponse<Product>>(
            'products/',
            { params: { category: categoryId, lang: language } }
        )
        return response.data.results
    },
}
