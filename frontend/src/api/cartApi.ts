// src/api/cartApi.ts
import { Cart } from '../types/cart'
import axiosClient from './axios'

export const cartApi = {
    async get(): Promise<Cart> {
        try {
            const response = await axiosClient.get<Cart>('cart/')
            return response.data
        } catch (error) {
            if (error instanceof Error) {
                throw new Error(error.message)
            }
            throw new Error('Ошибка загрузки корзины.')
        }
    },

    async add(productId: number, quantity = 1): Promise<Cart> {
        try {
            const response = await axiosClient.post<Cart>('cart/add/', {
                product_id: productId,
                quantity,
            })
            return response.data
        } catch (error) {
            if (error instanceof Error) {
                throw new Error(error.message)
            }
            throw new Error('Ошибка добавления товара.')
        }
    },

    async remove(productId: number): Promise<Cart> {
        try {
            await axiosClient.delete(`cart/remove/${productId}/`)
            return this.get() // Обновляем корзину после удаления товара
        } catch (error) {
            if (error instanceof Error) {
                throw new Error(error.message)
            }
            throw new Error('Ошибка удаления товара.')
        }
    },
}
