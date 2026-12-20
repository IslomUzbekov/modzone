import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { StorefrontError, storefrontRequest } from '../api/storefront'

interface Session {
    user: { name: string } | null
    welcome_completed?: boolean | null
    csrf: string
    oidc_available: boolean
}

type LoginState = { session: Session | null; error: boolean; denied?: boolean }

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
    } catch (error) {
        return { session, error: true, denied: error instanceof StorefrontError && error.code === 'telegram_demo_access_required' }
    }
}

export const AuthProvider = ({ children }: { children: ReactNode }) => {
    const [state, setState] = useState<LoginState>({ session: null, error: false })
    const [loading, setLoading] = useState(true)
    const request = useRef<Promise<LoginState> | undefined>(undefined)
    const readSession = useCallback(() => {
        request.current ??= loadLogin().finally(() => { request.current = undefined })
        return request.current
    }, [])
    useEffect(() => {
        let active = true
        readSession().then(
            (value) => { if (active) setState(value) },
            () => { if (active) setState({ session: null, error: true }) },
        ).finally(() => { if (active) setLoading(false) })
        const resume = () => {
            if (document.visibilityState !== 'visible' || !window.Telegram?.WebApp?.initData) return
            readSession().then((value) => { if (active) setState(value) }, () => undefined)
        }
        document.addEventListener('visibilitychange', resume)
        return () => { active = false; document.removeEventListener('visibilitychange', resume) }
    }, [readSession])

    const retry = async () => {
        setLoading(true)
        try {
            setState(await readSession())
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

export function useOptionalAuth(): AuthState | null {
    return useContext(AuthContext)
}

export function useAuth(): AuthState {
    const value = useOptionalAuth()
    if (!value) throw new Error('useAuth requires AuthProvider')
    return value
}
