import { createContext, ReactNode, useContext, useEffect, useState } from 'react'
import { ProductPreview } from '../types/product'
import { useLanguage } from './LanguageContext'

export interface CollectionSection {
    id: number
    title: string
    kind: 'featured' | 'recommendations' | 'collection'
    products: ProductPreview[]
}

export interface StorefrontData {
    brand: { name: string; tagline: string; logo: string | null; theme_id?: string }
    audiences?: ('women' | 'men' | 'children')[]
    benefits?: { pickup: boolean; delivery: boolean }
    contacts?: { phone?: string; address?: string; telegram?: string; hours?: string; terms?: string }
    categories: { id: number; name: string; slug?: string; image: string | null }[]
    promotions: { id: number; title: string; subtitle: string; image: string; link: string }[]
    collections: CollectionSection[]
    sections: { kind: 'new' | 'best' | 'deals'; products: ProductPreview[] }[]
}

interface State {
    data?: StorefrontData
    error: boolean
    loading: boolean
    retry: () => void
}

const StorefrontContext = createContext<State>({ error: false, loading: false, retry: () => undefined })

export function StorefrontProvider({ children }: { children: ReactNode }) {
    const { language } = useLanguage()
    const [state, setState] = useState<Omit<State, 'retry'>>({ loading: true, error: false })
    const [attempt, setAttempt] = useState(0)

    useEffect(() => {
        const controller = new AbortController()
        setState((previous) => ({ ...previous, loading: true, error: false }))
        async function load() {
            try {
                const response = await fetch('/api/storefront/?lang=' + language, { signal: controller.signal })
                if (!response.ok) throw new Error('Storefront unavailable')
                const data: StorefrontData = await response.json()
                if (!controller.signal.aborted) setState({ data, loading: false, error: false })
            } catch {
                if (!controller.signal.aborted) setState((previous) => ({ ...previous, loading: false, error: true }))
            }
        }
        void load()
        return () => controller.abort()
    }, [language, attempt])

    return <StorefrontContext.Provider value={{ ...state, retry: () => setAttempt((value) => value + 1) }}>
        {children}
    </StorefrontContext.Provider>
}

export const useStorefront = () => useContext(StorefrontContext)
