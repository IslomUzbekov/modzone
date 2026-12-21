import { BloomIcon } from './bloom-icon'
import type { Tab } from './navigation'

export const tabs: { id: Tab; label: string }[] = [
  { id: 'home', label: 'Главная' }, { id: 'catalog', label: 'Каталог' },
  { id: 'favorites', label: 'Избранное' }, { id: 'cart', label: 'Корзина' }, { id: 'profile', label: 'Профиль' },
]

export function BottomNav({ active, onSelect, bloom, label, localized, countLabel = 'товаров', cartCount = 0 }: {
  active: Tab; onSelect: (tab: Tab) => void; bloom: boolean; label: string
  localized?: Record<Tab, string>; countLabel?: string; cartCount?: number
}) {
  return <nav className="tabs" aria-label={label}>
    {tabs.map(({ id, label: fallback }) => {
      const name = localized?.[id] ?? fallback
      const hasCount = id === 'cart' && cartCount > 0
      const badge = hasCount && <span className="tab-count" aria-hidden="true">{cartCount}</span>
      return <button type="button" key={id} onClick={() => onSelect(id)}
        aria-current={active === id ? 'page' : undefined}
        aria-label={hasCount ? name + ', ' + countLabel + ': ' + cartCount : bloom ? name : undefined}>
        {bloom ? <>
          <span className="tab-icon" aria-hidden="true"><BloomIcon name={id} />{badge}</span>
          <span className="tab-label" aria-hidden="true">{name}</span>
        </> : <>{name}{badge}</>}
      </button>
    })}
  </nav>
}
