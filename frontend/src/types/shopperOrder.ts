export interface ShopperOrder {
    id?: number
    number: string
    created_at?: string
    status: string
    payment_method: 'cash' | 'transfer'
    payment_status: 'unpaid' | 'verified' | 'refund_pending' | 'refunded'
    fulfillment: 'pickup' | 'delivery'
    fee_status: 'pending' | 'pickup' | 'free' | 'priced'
    subtotal: string
    delivery_fee: string | null
    total: string | null
    pickup_details: string
    delivery_terms: string
    address: string
    transfer_instructions: string
    items: { product_id?: number | null; name: string; color: string; size: string; quantity: number; price: string; subtotal: string }[]
}

export const orderLabels = {
    ru: {
        created: 'Создан', awaiting: 'Ожидает подтверждения', confirmed: 'Подтверждён',
        preparing: 'Готовится', dispatched: 'Передан в доставку', delivered: 'Выполнен',
        cancelled: 'Отменён', failed: 'Доставка не удалась', refused: 'Отказ при доставке',
    },
    uz: {
        created: 'Yaratildi', awaiting: 'Tasdiq kutilmoqda', confirmed: 'Tasdiqlandi',
        preparing: 'Tayyorlanmoqda', dispatched: 'Yetkazishga topshirildi', delivered: 'Bajarildi',
        cancelled: 'Bekor qilindi', failed: 'Yetkazilmadi', refused: 'Yetkazishda rad etildi',
    },
}
