// src/api/orderApi.ts
import { Order } from '../types/order'
import axiosClient from './axios'

export const orderApi = {
    async getAll(): Promise<Order[]> {
        try {
            const response = await axiosClient.get<Order[]>('orders/')
            return response.data
        } catch (error) {
            if (error instanceof Error) {
                throw new Error(error.message)
            }
            throw new Error('Ошибка загрузки списка заказов.')
        }
    },

    async getById(id: number): Promise<Order> {
        try {
            const response = await axiosClient.get<Order>(`orders/${id}/`)
            return response.data
        } catch (error) {
            if (error instanceof Error) {
                throw new Error(error.message)
            }
            throw new Error('Ошибка загрузки заказа.')
        }
    },

    async checkout(): Promise<Order[]> {
        try {
            await axiosClient.post('orders/checkout/')
            return this.getAll() // Обновляем список заказов после оформления
        } catch (error) {
            if (error instanceof Error) {
                throw new Error(error.message)
            }
            throw new Error('Ошибка оформления заказа.')
        }
    },
}
