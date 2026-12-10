export interface ProductVariant {
    id: number
    sku: string
    size: string
    color: string
    color_key: string
    price: string
    stock_qty: number
}

export interface ProductImage {
    id: number
    image: string
    alt: string
    color: string
}

export interface Product {
    id: number
    name: string
    description: string
    price: string | null
    image: string | null
    category: number
    stock: number
    created_at: string
    currency: string
    variants: ProductVariant[]
    images: ProductImage[]
}
