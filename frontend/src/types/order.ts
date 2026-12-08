import { Product } from './product'

/** --- Элемент заказа --- */
export interface OrderItem {
    id: number
    product: Product | null
    quantity: number
    price: number
}

/** --- Заказ пользователя --- */
export interface Order {
    id: number
    user: number
    items: OrderItem[]
    created_at: Date
    status: 'pending' | 'paid' | 'shipped' | 'cancelled'
    total_price: number
}
