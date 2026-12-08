// src/api/productApi.ts
import { Product } from '../types/product' // ✅ Импортируем типы
import axiosClient from './axios' // ✅ Импортируем API-клиент

export const productApi = {
    async getAll(): Promise<Product[]> {
        try {
            const response = await axiosClient.get<Product[]>('products/')
            return response.data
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
