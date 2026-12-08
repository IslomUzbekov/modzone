// src/types/cart.ts
import { Product } from "./product";

export interface CartItem {
    id: number;
    product: Product;
    quantity: number;
}

export interface Cart {
    id: number;
    user: number; // Telegram user_id
    items: CartItem[];
    created_at: Date; // Теперь это Date
    is_active: boolean;
}
