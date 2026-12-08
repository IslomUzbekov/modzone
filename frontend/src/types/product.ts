// src/types/product.ts
import { Category } from './category'

export interface Product {
    id: number
    name: string
    description: string
    price: number // Теперь это number
    image: string | null
    category: Category
    stock: number
    created_at: Date // Теперь это Date
}
