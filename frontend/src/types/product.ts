export interface ProductVariant {
    id: number
    sku: string
    size: string
    color: string
    color_key: string
    compare_at_price?: string | null
    discount_percent?: number | null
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
    review_average?: number | null
    review_count?: number
    compare_at_price?: string | null
    discount_percent?: number | null
    price: string | null
    image: string | null
    category: number
    audience?: 'women' | 'men' | 'children' | ''
    stock: number
    created_at: string
    currency: string
    variants: ProductVariant[]
    images: ProductImage[]
    size_chart?: { unit: 'cm'; columns: string[]; rows: string[][] } | null
}


export type ProductPreview = Pick<Product, 'id' | 'name' | 'price' | 'image' | 'stock' | 'compare_at_price' | 'discount_percent' | 'review_average' | 'review_count'>
    & Partial<Pick<Product, 'images' | 'variants'>>
