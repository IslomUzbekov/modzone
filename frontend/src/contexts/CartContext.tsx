// src/contexts/CartContext.tsx
// Контекст CartContext — для хранения и управления данными корзины

import React, { createContext, useContext, useEffect, useState } from 'react'
import { cartApi } from '../api/cartApi'
import { Cart } from '../types/cart'

/**
--- Контекст корзины ---
*/
interface CartContextType {
    cart: Cart | null
    isLoading: boolean
    error: string | null
    refreshCart: () => void
}

const CartContext = createContext<CartContextType | undefined>(undefined)

/**
--- Провайдер корзины, загружает корзину при монтировании ---
*/
export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [cart, setCart] = useState<Cart | null>(null)
    const [isLoading, setIsLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const refreshCart = () => {
        setIsLoading(true)
        cartApi
            .get()
            .then((data) => {
                setCart(data)
                setError(null)
            })
            .catch(() => {
                setError('Не удалось загрузить корзину.')
                setCart(null)
            })
            .finally(() => setIsLoading(false))
    }

    useEffect(() => {
        refreshCart()
    }, [])

    return (
        <CartContext.Provider value={{ cart, isLoading, error, refreshCart }}>
            {children}
        </CartContext.Provider>
    )
}

/**
--- Хук для доступа к корзине ---
*/
export const useCart = (): CartContextType => {
    const context = useContext(CartContext)
    if (!context) {
        throw new Error('useCart должен использоваться внутри CartProvider')
    }
    return context
}
