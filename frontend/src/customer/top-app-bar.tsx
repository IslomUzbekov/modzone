import type { ReactNode } from 'react'
import { BloomIcon } from './bloom-icon'
import { IconButton, ScreenHeader } from './ui'
import './top-app-bar.css'

type TopAppBarProps = {
  title: string
  theme: 'light' | 'dark'
  leading?: ReactNode
  action?: ReactNode
  actionSlots?: 1 | 2 | 3
  onBack?: () => void
  backLabel?: string
  brand?: boolean
  legacy?: boolean
  legacyWide?: boolean
}

export function TopAppBar({ title, theme, leading, action, actionSlots = 1, onBack, backLabel = "Назад", brand, legacy, legacyWide }: TopAppBarProps) {
  if (legacy) return <ScreenHeader title={title} leading={leading} action={action} onBack={onBack} brand={brand} wide={legacyWide} />

  const slots = action ? actionSlots : leading || onBack ? 1 : 0
  return <header className="top-app-bar" data-theme={theme}
    data-action-slots={slots} data-brand={brand || undefined}>
    <div className="top-app-bar-leading">
      {leading ?? (onBack && <IconButton aria-label={backLabel} onClick={onBack} icon={<BloomIcon name="back" />} />)}
    </div>
    <h1 className="top-app-bar-title" tabIndex={-1} title={title}>
      {brand && <span className="top-app-bar-brand" aria-hidden="true">M</span>}
      <span className="top-app-bar-title-text">{title}</span>
    </h1>
    <div className="top-app-bar-actions">{action}</div>
  </header>
}
