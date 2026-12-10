// src/api/categoryApi.ts

import { Category } from '../types/category'
import axiosClient from './axios'

type Language = 'ru' | 'uz'

interface PaginatedResponse<T> {
    count: number
    next: string | null
    previous: string | null
    results: T[]
}

export const categoryApi = {
    async getAll(language: Language = 'ru'): Promise<Category[]> {
        const response = await axiosClient.get<PaginatedResponse<Category>>(
            'categories/',
            { params: { lang: language } }
        )
        return response.data.results
    },

    async getById(
        id: number,
        language: Language = 'ru'
    ): Promise<Category> {
        const response = await axiosClient.get<Category>(
            `categories/${id}/`,
            { params: { lang: language } }
        )
        return response.data
    },
}
