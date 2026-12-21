import { useEffect, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useLanguage } from '../contexts/LanguageContext'
import { getTelegramApp } from '../utils/telegram'
import { App } from './App'
import { loadStore } from './live-data'
import { designs } from './theme-preview'
import type { PalettePreview } from './color-palettes'
import type { StoreDesign } from './theme-preview'
import type { Theme } from './home'
import './tokens.css'
import './styles.css'

function preference(): Theme {
  try {
    const stored = localStorage.getItem('modzone_theme')
    if (stored === 'light' || stored === 'dark') return stored
  } catch { /* Use system preferences when storage is unavailable. */ }
  const telegram = getTelegramApp()
  return telegram?.initData && telegram.colorScheme
    ? telegram.colorScheme : window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export default function Customer() {
  const { language, setLanguage } = useLanguage()
  const { session, loading, retry } = useAuth()
  const [mode, setMode] = useState<Theme>(preference)
  const [ready, setReady] = useState<{ design: StoreDesign; palette?: PalettePreview }>()
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const ru = language === 'ru'
  const requiresTelegram = Boolean(document.querySelector('meta[name="modzone-telegram-bot"]'))
  const authenticated = Boolean(session?.user)
  useEffect(() => {
    if (requiresTelegram && !authenticated) return
    const controller = new AbortController()
    setError(false)
    loadStore(language, controller.signal).then(data => {
      if (!data || controller.signal.aborted) return
      const id = data.brand.theme_id
      const params = new URLSearchParams(window.location.search)
      const local = process.env.REACT_APP_LOCAL_LAB_ART === '1' && window.location.hostname === '127.0.0.1'
      const design = (Object.keys(designs) as StoreDesign[]).find(value => value === (local ? params.get('design') || id : id)) ?? 'essential'
      const palette = local && params.get('palette') === 'original' ? 'original' : undefined
      setReady({ design, palette })
    }, () => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [language, attempt, requiresTelegram, authenticated])
  function changeMode(next: Theme) {
    setMode(next)
    try { localStorage.setItem('modzone_theme', next) } catch { /* Keep the current selection. */ }
  }
  if (requiresTelegram && !session?.user) {
    return <main className="phone content" lang={language} data-design="bloom" data-theme={mode}>
      <p role="status">{loading ? (ru ? 'Проверяем вход…' : 'Kirish tekshirilmoqda…')
        : (ru ? 'Откройте магазин в Telegram' : 'Do‘konni Telegram orqali oching')}</p>
      {!loading && getTelegramApp()?.initData && <button className="button secondary" onClick={() => void retry()}>{ru ? 'Повторить' : 'Qayta urinish'}</button>}
    </main>
  }
  if (!ready) return <main className="phone content" data-design="bloom" data-theme={mode} lang={language}>
    {error ? <><p role="alert">{ru ? 'Не удалось загрузить витрину' : 'Vitrinani yuklab bo‘lmadi'}</p>
      <button type="button" className="button secondary" onClick={() => setAttempt(value => value + 1)}>{ru ? 'Повторить' : 'Qayta urinish'}</button></>
      : <p role="status">{ru ? 'Загрузка…' : 'Yuklanmoqda…'}</p>}
  </main>
  return <App preview={{ ...ready, mode, language, onLanguage: setLanguage, onMode: changeMode }} />
}
