import { createContext, ReactNode, useContext, useEffect, useState } from 'react'

export interface CartLine {
    productId: number
    variantId: number
    quantity: number
}

type CartKey = Omit<CartLine, 'quantity'>

interface CartState {
    storeId: string | null
    lines: CartLine[]
    add: (item: CartKey, quantity: number, stock: number) => void
    setQuantity: (item: CartKey, quantity: number, stock: number) => void
    remove: (item: CartKey) => void
    clear: () => void
    consume: (purchased: CartLine[]) => void
}

const legacyStorageKey = 'modzone_cart_v1'
const CartContext = createContext<CartState | null>(null)
const positiveInteger = (value: unknown): value is number =>
    typeof value === 'number' && Number.isSafeInteger(value) && value > 0

const readCart = (storageKey: string | null): CartLine[] => {
    if (storageKey === null) return []
    try {
        const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
        if (!Array.isArray(stored)) return []
        const lines: CartLine[] = []
        const seen = new Set<number>()
        for (const value of stored as unknown[]) {
            if (!value || typeof value !== 'object') continue
            const { productId, variantId, quantity } = value as Partial<Record<keyof CartLine, unknown>>
            if (!positiveInteger(productId) || !positiveInteger(variantId)
                || !positiveInteger(quantity) || seen.has(variantId)) continue
            seen.add(variantId)
            lines.push({ productId, variantId, quantity })
        }
        return lines
    } catch {
        return []
    }
}

const matches = (line: CartKey, item: CartKey) =>
    line.productId === item.productId && line.variantId === item.variantId

export const CartProvider = ({ children, storeId = null, persist = true }: {
    children: ReactNode; storeId?: string | null; persist?: boolean
}) => {
    const storageKey = persist ? (storeId ? `${legacyStorageKey}:${storeId}` : legacyStorageKey) : null
    const [lines, setLines] = useState(() => readCart(storageKey))

    useEffect(() => {
        if (storageKey === null) return
        try {
            localStorage.setItem(storageKey, JSON.stringify(lines))
        } catch {
            // The cart stays usable for this visit when storage is unavailable.
        }
    }, [lines, storageKey])

    const add: CartState['add'] = (item, quantity, stock) => {
        if (!positiveInteger(quantity) || !positiveInteger(stock)) return
        setLines((current) => {
            const existing = current.find((line) => matches(line, item))
            const next = (existing?.quantity ?? 0) + quantity
            if (!Number.isSafeInteger(next) || next > stock) return current
            return existing
                ? current.map((line) => matches(line, item) ? { ...line, quantity: next } : line)
                : [...current, { productId: item.productId, variantId: item.variantId, quantity }]
        })
    }
    const setQuantity: CartState['setQuantity'] = (item, quantity, stock) => {
        if (!positiveInteger(quantity) || !positiveInteger(stock) || quantity > stock) return
        setLines((current) => current.map((line) => matches(line, item) ? { ...line, quantity } : line))
    }
    const remove: CartState['remove'] = (item) =>
        setLines((current) => current.filter((line) => !matches(line, item)))
    const consume: CartState['consume'] = (purchased) => setLines((current) => current
        .map((line) => ({
            ...line,
            quantity: line.quantity - (purchased.find((item) => matches(line, item))?.quantity ?? 0),
        }))
        .filter((line) => line.quantity > 0))
    const clear = () => setLines([])

    return <CartContext.Provider value={{ storeId, lines, add, setQuantity, remove, clear, consume }}>{children}</CartContext.Provider>
}

export const useCart = (): CartState => {
    const context = useContext(CartContext)
    if (!context) throw new Error('useCart requires CartProvider')
    return context
}
