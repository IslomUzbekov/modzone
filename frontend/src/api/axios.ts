// src/api/axios.ts
import axios from 'axios'
import { useState } from 'react'

const BASE_URL = process.env.REACT_APP_API_URL || '/api/'

export const api = axios.create({
    baseURL: BASE_URL,
    headers: {
        'Content-Type': 'application/json',
    },

    withCredentials: true, // Использование cookies для авторизации
})

// **Глобальная обработка ошибок с setError**
export const useApiError = () => {
    const [error, setError] = useState<string | null>(null)

    api.interceptors.response.use(
        (response) => response,
        (err) => {
            const message = err.response?.data?.detail || 'Ошибка сервера!'
            setError(message) // Сохраняем ошибку в состояние
            return Promise.reject(err)
        }
    )

    return error // Можно использовать в UI для отображения ошибки
}

// **Автоматическое добавление токена**
api.interceptors.request.use((config) => {
    const token = localStorage.getItem('token')
    if (token) {
        config.headers.Authorization = `Bearer ${token}`
    }
    return config
})

export default api
