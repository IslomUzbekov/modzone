import type { Language, Theme } from './home'
import { useCommerceText } from './commerce-copy'
import { paletteStyle } from './color-palettes'
import type { PaletteId } from './color-palettes'

export type NotificationPreferences = { orders: boolean; promotions: boolean }
type NotificationProps = {
  preferences: NotificationPreferences; onPreferences: (preferences: NotificationPreferences) => void
}

export function NotificationControls({ bloom = false, preferences, onPreferences }: NotificationProps & { bloom?: boolean }) {
  const { t } = useCommerceText()
  return <fieldset className="commerce-section">
    <legend>{t('Уведомления')}</legend>
    <label className="radio-row">
      <input type="checkbox" role={bloom ? "switch" : undefined} checked={preferences.orders}
        onChange={event => onPreferences({ ...preferences, orders: event.target.checked })} />
      {t('Уведомления о заказах')}
    </label>
    <label className="radio-row">
      <input type="checkbox" role={bloom ? "switch" : undefined} checked={preferences.promotions}
        onChange={event => onPreferences({ ...preferences, promotions: event.target.checked })} />
      {t('Уведомления об акциях')}
    </label>
    {!bloom && <p className="muted">{t('Настройки действуют в макете.')}</p>}
  </fieldset>
}

export function SettingsScreen({ bloom = false, language, theme, palette, onLanguage, onTheme, preferences, onPreferences }: NotificationProps & {
  bloom?: boolean
  palette?: PaletteId
  language: Language; theme: Theme; onLanguage: (language: Language) => void; onTheme: (theme: Theme) => void
}) {
  const { t } = useCommerceText()
  return <>
    {bloom ? <fieldset className="commerce-section">
      <legend>{t('Тема')}</legend>
      <div className="settings-theme-options">
        {(['light', 'dark'] as const).map(value => <label className="settings-option" key={value}>
          <input type="radio" name="theme" checked={theme === value} onChange={() => onTheme(value)} />
          <span className="settings-theme-card">
            <span className="settings-theme-preview" data-design="bloom" data-theme={value} aria-hidden="true"
              style={palette ? paletteStyle(palette, value) : undefined}>
              <span /><span />
            </span>
            {t(value === 'light' ? 'Светлая' : 'Тёмная')}
          </span>
        </label>)}
      </div>
    </fieldset> : <fieldset className="commerce-section"><legend>{t('Тема')}</legend>
      <label className="radio-row"><input type="radio" name="theme" checked={theme === 'light'} onChange={() => onTheme('light')} />{t('Светлая')}</label>
      <label className="radio-row"><input type="radio" name="theme" checked={theme === 'dark'} onChange={() => onTheme('dark')} />{t('Тёмная')}</label>
    </fieldset>}
    {bloom ? <fieldset className="commerce-section">
      <legend>{t('Язык')}</legend>
      <div className="settings-language-options">
        {([{ id: 'ru', label: 'Русский' }, { id: 'uz', label: 'O‘zbekcha' }] as const).map(({ id, label }) =>
          <label className="settings-option" key={id}>
            <input type="radio" name="language" checked={language === id} onChange={() => onLanguage(id)} />
            <span lang={id}>{label}</span>
          </label>)}
      </div>
    </fieldset> : <fieldset className="commerce-section"><legend>{t('Язык')}</legend>
      <label className="radio-row"><input type="radio" name="language" checked={language === 'ru'} onChange={() => onLanguage('ru')} /><span lang="ru">Русский (RU)</span></label>
      <label className="radio-row"><input type="radio" name="language" checked={language === 'uz'} onChange={() => onLanguage('uz')} /><span lang="uz">O‘zbekcha (UZ)</span></label>
    </fieldset>}
    <NotificationControls bloom={bloom} preferences={preferences} onPreferences={onPreferences} />
  </>
}
