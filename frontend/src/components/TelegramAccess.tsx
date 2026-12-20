import { ReactNode } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import { getTelegramApp } from '../utils/telegram'
import AppShell from './AppShell'

export default function TelegramAccess({ children }: { children: ReactNode }) {
    const bot = document.querySelector<HTMLMetaElement>('meta[name="modzone-telegram-bot"]')?.content
    const { session, loading, denied, retry } = useAuth()
    const { language } = useLanguage()
    const ru = language === 'ru'
    const inTelegram = Boolean(getTelegramApp()?.initData)
    if (!bot || (inTelegram && session?.user)) return <>{children}</>

    const label = inTelegram
        ? (denied ? (ru ? 'Аккаунт пока не допущен к демо' : 'Bu hisobga demo uchun ruxsat berilmagan')
            : loading ? (ru ? 'Проверяем вход…' : 'Kirish tekshirilmoqda…')
                : (ru ? 'Откройте Mini App заново' : 'Mini App’ni qayta oching'))
        : (ru ? 'Откройте Modzone в Telegram' : 'Modzone’ni Telegram’da oching')
    return <AppShell restricted>
        <main className="cart-page login-page">
            <section className="cart-page__panel login-panel">
                <h1 className="store-heading" role={loading && inTelegram ? 'status' : undefined}>{label}</h1>
                {(!inTelegram || !loading) && <>
                    {denied && <p>{ru ? 'Для доступа владелец демо должен добавить ваш Telegram ID.'
                        : 'Kirish uchun demo egasi Telegram ID raqamingizni qo‘shishi kerak.'}</p>}
                    <a className="store-action" href={'https://t.me/' + bot + '?startapp'}>
                        {ru ? 'Открыть в Telegram' : 'Telegram’da ochish'}
                    </a>
                    {inTelegram && !denied && <button type="button" className="store-secondary" onClick={() => void retry()}>
                        {ru ? 'Повторить вход' : 'Qayta kirish'}
                    </button>}
                </>}
            </section>
        </main>
    </AppShell>
}
