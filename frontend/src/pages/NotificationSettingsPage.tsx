import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { storefrontRequest } from '../api/storefront'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'

const keys = ['notify_confirmation', 'notify_status', 'notify_delivery', 'notify_marketing'] as const
type Preferences = Record<typeof keys[number], boolean> & { notification_language: 'ru' | 'uz'; can_message: boolean }
const labels = {
    ru: ['Подтверждение заказа', 'Изменения статуса', 'Обновления доставки', 'Рекламные сообщения'],
    uz: ['Buyurtma tasdig‘i', 'Holat o‘zgarishlari', 'Yetkazish yangiliklari', 'Reklama xabarlari'],
}

export default function NotificationSettingsPage() {
    const { session } = useAuth()
    const { language } = useLanguage()
    const ru = language === 'ru'
    const [prefs, setPrefs] = useState<Preferences>()
    const [error, setError] = useState(false)
    const [saved, setSaved] = useState(false)
    const [saving, setSaving] = useState(false)
    const [attempt, setAttempt] = useState(0)

    useEffect(() => {
        let active = true
        setError(false)
        storefrontRequest<Preferences>('auth/preferences/').then(
            (data) => { if (active) setPrefs(data) },
            () => { if (active) setError(true) },
        )
        return () => { active = false }
    }, [attempt])

    return (
        <main className="cart-page account-page notification-page">
            <h1 className="store-heading">{ru ? 'Уведомления' : 'Bildirishnomalar'}</h1>
            <Link to="/orders">{ru ? 'Мои заказы' : 'Buyurtmalarim'}</Link>
            {error && <p role="alert">{ru ? 'Не удалось обновить настройки' : 'Sozlamalarni yangilab bo‘lmadi'}</p>}
            {!prefs ? error
                ? <button type="button" onClick={() => setAttempt((n) => n + 1)}>{ru ? 'Повторить' : 'Qayta urinish'}</button>
                : <p role="status">{ru ? 'Загрузка…' : 'Yuklanmoqda…'}</p>
                : <form className="cart-page__panel checkout-form" onSubmit={async (event) => {
                    event.preventDefault()
                    if (!session || saving) return
                    setSaving(true)
                    setError(false)
                    setSaved(false)
                    try {
                        setPrefs(await storefrontRequest<Preferences>('auth/preferences/', {
                            csrf: session.csrf, body: prefs,
                        }))
                        setSaved(true)
                    } catch {
                        setError(true)
                    } finally {
                        setSaving(false)
                    }
                }}>
                    {!prefs.can_message && <p>{ru
                        ? 'У магазина пока нет разрешения писать вам в Telegram. Статусы заказов доступны в приложении.'
                        : 'Do‘konda sizga Telegram orqali yozish ruxsati yo‘q. Buyurtma holatlari ilovada mavjud.'}</p>}
                    <fieldset disabled={saving}>
                        {keys.map((key, index) => <label className="notification-toggle" data-marketing={key === 'notify_marketing'} key={key}>
                            <input type="checkbox" checked={prefs[key]} onChange={(event) => {
                                setPrefs({ ...prefs, [key]: event.target.checked })
                                setSaved(false)
                            }} />
                            {labels[language][index]}
                        </label>)}
                        <label>{ru ? 'Язык уведомлений' : 'Bildirishnoma tili'}
                            <select value={prefs.notification_language} onChange={(event) => {
                                setPrefs({ ...prefs, notification_language: event.target.value === 'ru' ? 'ru' : 'uz' })
                                setSaved(false)
                            }}>
                                <option value="ru">Русский</option><option value="uz">O‘zbekcha</option>
                            </select>
                        </label>
                    </fieldset>
                    <button className="store-action" type="submit" disabled={saving}>{ru ? 'Сохранить' : 'Saqlash'}</button>
                    {saved && <p role="status">{ru ? 'Сохранено' : 'Saqlandi'}</p>}
                </form>}
        </main>
    )
}
