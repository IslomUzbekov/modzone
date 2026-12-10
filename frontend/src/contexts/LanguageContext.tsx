
import {
    createContext,
    ReactNode,
    useContext,
    useEffect,
    useState,
} from 'react'

export type Language = 'ru' | 'uz'

interface LanguageContextValue {
    language: Language
    setLanguage: (language: Language) => void
}

const LanguageContext = createContext<LanguageContextValue | null>(null)

const getInitialLanguage = (): Language => {
    try {
        return localStorage.getItem('modzone_language') === 'uz'
            ? 'uz'
            : 'ru'
    } catch {
        return 'ru'
    }
}

export const LanguageProvider = ({
    children,
}: {
    children: ReactNode
}) => {
    const [language, setLanguage] = useState<Language>(getInitialLanguage)

    useEffect(() => {
        document.documentElement.lang = language

        try {
            localStorage.setItem('modzone_language', language)
        } catch {
            // Storage may be unavailable.
        }
    }, [language])

    return (
        <LanguageContext.Provider value={{ language, setLanguage }}>
            {children}
        </LanguageContext.Provider>
    )
}

export const useLanguage = (): LanguageContextValue => {
    const context = useContext(LanguageContext)

    if (!context) {
        throw new Error('useLanguage requires LanguageProvider')
    }

    return context
}
