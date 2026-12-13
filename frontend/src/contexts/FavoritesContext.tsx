import { createContext, ReactNode, useContext, useEffect, useState } from 'react'
import { storefrontRequest } from '../api/storefront'
import { ProductPreview } from '../types/product'
import { useAuth } from './AuthContext'
import { useLanguage } from './LanguageContext'

type Favorites = {
    products: ProductPreview[]; loading: boolean; failed: boolean
    pending?: number; failedProduct?: number
    toggle: (id: number) => Promise<void>; retry: () => void
}

const FavoritesContext = createContext<Favorites | null>(null)
export const useFavorites = () => useContext(FavoritesContext)

export function FavoritesProvider({ children }: { children: ReactNode }) {
    const { session } = useAuth()
    const { language } = useLanguage()
    const user = session?.user
    const [state, setState] = useState<{ owner: typeof user; items: ProductPreview[] }>()
    const [failed, setFailed] = useState(false)
    const [pending, setPending] = useState<number>()
    const [failedProduct, setFailedProduct] = useState<number>()
    const [attempt, setAttempt] = useState(0)
    const current = user && state?.owner === user ? state : undefined
    const products = current?.items ?? []

    const retry = () => setAttempt((value) => value + 1)
    useEffect(() => {
        if (!user) return
        let active = true
        setFailed(false)
        storefrontRequest<ProductPreview[]>('favorites/?lang=' + language)
            .then((items) => { if (active) setState({ owner: user, items }) })
            .catch(() => { if (active) setFailed(true) })
        return () => { active = false }
    }, [user, language, attempt])

    async function toggle(id: number) {
        if (!user || !session?.csrf || pending !== undefined || !current) return
        const saved = products.some((product) => product.id === id)
        setPending(id)
        setFailedProduct(undefined)
        try {
            await storefrontRequest('favorites/' + id + '/', { method: saved ? 'DELETE' : 'PUT', csrf: session.csrf })
            if (saved) setState((state) => state?.owner === user ? {
                ...state, items: state.items.filter((product) => product.id !== id),
            } : state)
            // Keep the button locked through the refresh so the next click sees the saved state.
            const items = await storefrontRequest<ProductPreview[]>('favorites/?lang=' + language)
            setState((previous) => previous?.owner === user ? { owner: user, items } : previous)
        } catch {
            setFailedProduct(id)
            retry()
        } finally {
            setPending(undefined)
        }
    }

    return <FavoritesContext.Provider value={user ? {
        products, loading: !current && !failed, failed, pending, failedProduct, toggle, retry,
    } : null}>{children}</FavoritesContext.Provider>
}
