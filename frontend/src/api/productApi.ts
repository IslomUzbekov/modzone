// src/api/productApi.ts
import { Product } from '../types/product'; // ✅ Импортируем типы
import axiosClient from './axios'; // ✅ Импортируем API-клиент

interface PaginatedResponse<T> {
    count: number
    next: string | null
    previous: string | null
    results: T[]
}

export const productApi = {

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


    async getById(id: number): Promise<Product> {
        try {
            const response = await axiosClient.get<Product>(`products/${id}/`)
            return response.data
        } catch (error) {
            if (error instanceof Error) {
                throw new Error(error.message)
            }
            throw new Error('Ошибка загрузки товара.')
        }
    },

    async getByCategory(categoryId: number): Promise<Product[]> {
        try {
            const response = await axiosClient.get<Product[]>(`products/category/${categoryId}/`)
            return response.data
        } catch (error) {
            if (error instanceof Error) {
                throw new Error(error.message)
            }
            throw new Error('Ошибка загрузки товаров по категории.')
        }
    },
}
