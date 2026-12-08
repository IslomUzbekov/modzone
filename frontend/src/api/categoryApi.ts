// src/api/categoryApi.ts
import { Category } from '../types/category'
import axiosClient from './axios'

export const categoryApi = {
    async getAll(): Promise<Category[]> {
        try {
            const response = await axiosClient.get<Category[]>('categories/')
            return response.data
        } catch (error) {
            if (error instanceof Error) {
                throw new Error(error.message)
            }
            throw new Error('Ошибка загрузки категорий.')
        }
    },

    async getById(id: number): Promise<Category> {
        const cachedCategory = localStorage.getItem(`category_${id}`)
        if (cachedCategory) return JSON.parse(cachedCategory)

        try {
            const response = await axiosClient.get<Category>(`categories/${id}/`)
            localStorage.setItem(`category_${id}`, JSON.stringify(response.data))
            return response.data
        } catch (error) {
            if (error instanceof Error) {
                throw new Error(error.message)
            }
            throw new Error('Ошибка загрузки категории.')
        }
    },
}
