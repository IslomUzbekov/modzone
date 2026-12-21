import { ReactNode, useState } from 'react'
import { storefrontRequest } from '../api/storefront'
import editorial from '../design/pexels-36593273.webp'
import detailImage from '../design/pexels-3735633.webp'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import { useStorefront } from '../contexts/StorefrontContext'
import { productImageUrl } from '../utils/productDisplay'
import Icon from './Icon'
import './WelcomeGate.css'

export default function WelcomeGate({ children }: { children: ReactNode }) {
    const { session } = useAuth()
    const { language } = useLanguage()
    const { data } = useStorefront()
    const [completedFor, setCompletedFor] = useState<string>()
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState(false)
    const ru = language === 'ru'

    if (!session?.user || session.welcome_completed !== false || completedFor === session.csrf) return <>{children}</>

    const hero = productImageUrl(data?.promotions[0]?.image ?? null) ?? editorial
    const detail = data?.categories.find(category => category.image && productImageUrl(category.image) !== hero)?.image
    const csrf = session.csrf
    async function complete() {
        setSaving(true)
        setError(false)
        try {
            await storefrontRequest('auth/welcome/', { csrf })
            setCompletedFor(csrf)
        } catch {
            setError(true)
        } finally {
            setSaving(false)
        }
    }

    return <main className="store-frame welcome" aria-labelledby="welcome-heading">
        <div className="welcome__layout">
            <div className="welcome__copy">
                <span className="welcome__spark" aria-hidden="true">✦</span>
                <h1 id="welcome-heading">{ru ? <>Стиль с <em>характером</em></> : <>O‘ziga xos <em>uslub</em></>}</h1>
                <p>{ru ? 'Одежда и детали для вашего образа.' : 'Obrazingiz uchun kiyim va aksessuarlar.'}</p>
            </div>
            <div className="welcome__images" aria-hidden="true">
                <img src={hero} alt="" fetchPriority="high" />
                <img src={productImageUrl(detail ?? null) || detailImage} alt="" />
            </div>
        </div>
        <div className="welcome__action">
            <button className="store-action" type="button" disabled={saving} onClick={() => void complete()}>
                {ru ? 'Начать' : 'Boshlash'} <Icon name="right" size={16} />
            </button>
            {error && <p role="alert">{ru ? 'Не удалось продолжить. Нажмите «Начать» ещё раз.' : 'Davom etib bo‘lmadi. «Boshlash»ni yana bosing.'}</p>}
        </div>
    </main>
}
