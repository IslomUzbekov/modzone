import { createContext, ReactNode, useContext, useEffect, useRef, useState } from 'react'
import { storefrontRequest } from '../api/storefront'

interface Session {
    user: { name: string } | null
    csrf: string
    oidc_available: boolean
}

type LoginState = { session: Session | null; error: boolean }

interface AuthState extends LoginState {
    loading: boolean
    retry: () => Promise<void>
    browserLogin: (returnTo: string) => Promise<void>
    logout: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

async function loadLogin(): Promise<LoginState> {
    const session = await storefrontRequest<Session>('auth/session/')
    const initData = window.Telegram?.WebApp?.initData
    if (!initData || session.user) return { session, error: false }
    try {
        const verified = await storefrontRequest<Session>('auth/telegram/', {
            csrf: session.csrf, body: { init_data: initData },
        })
        return { session: verified, error: false }
    } catch {
        return { session, error: true }
    }
}

export const AuthProvider = ({ children }: { children: ReactNode }) => {
    const [state, setState] = useState<LoginState>({ session: null, error: false })
    const [loading, setLoading] = useState(true)
    const initial = useRef<Promise<LoginState> | undefined>(undefined)
    useEffect(() => {
        let active = true
        initial.current ??= loadLogin()
        initial.current.then(
            (value) => { if (active) setState(value) },
            () => { if (active) setState({ session: null, error: true }) },
        ).finally(() => { if (active) setLoading(false) })
        return () => { active = false }
    }, [])

    const retry = async () => {
        setLoading(true)
        try {
            setState(await loadLogin())
        } catch {
            setState({ session: null, error: true })
        } finally {
            setLoading(false)
        }
    }
    const browserLogin = async (returnTo: string) => {
        if (!state.session) return
        setLoading(true)
        try {
            const response = await storefrontRequest<{ url: string }>('auth/oidc/start/', { csrf: state.session.csrf, body: { return_to: returnTo } })
            window.location.assign(response.url)
        } catch {
            setState({ ...state, error: true })
            setLoading(false)
        }
    }
    const logout = async () => {
        if (!state.session) return
        setLoading(true)
        try {
            const session = await storefrontRequest<Session>('auth/logout/', { csrf: state.session.csrf })
            setState({ session, error: false })
        } catch {
            setState({ ...state, error: true })
        } finally {
            setLoading(false)
        }
    }
    return <AuthContext.Provider value={{ ...state, loading, retry, browserLogin, logout }}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
    const value = useContext(AuthContext)
    if (!value) throw new Error('useAuth requires AuthProvider')
    return value
}
