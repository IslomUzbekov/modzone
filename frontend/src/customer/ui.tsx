import { useEffect, useId, useRef } from 'react'
import type { ComponentProps, FormEvent, PointerEvent, ReactNode } from 'react'
import { BloomIcon } from './bloom-icon'
import type { Product } from './shop'
import { money } from './shop'
import { DemoPhoto } from './demo-media'
import type { DemoImage } from './demo-media'

type ButtonProps = ComponentProps<'button'>

export function Button({ variant = 'primary', className = '', type = 'button', ...props }: ButtonProps & {
  variant?: 'primary' | 'secondary'
}) {
  return <button {...props} type={type} className={['button', variant, className].filter(Boolean).join(' ')} />
}

export function IconButton({ icon, className = '', type = 'button', ...props }: ButtonProps & {
  icon: ReactNode; 'aria-label': string
}) {
  return <button {...props} type={type} className={['icon-button', className].filter(Boolean).join(' ')}>{icon}</button>
}

export function ProductSizeButton({ value, selected, available = true, onClick, bloom = true }: {
  value: string; selected: boolean; available?: boolean; onClick: () => void; bloom?: boolean
}) {
  return <button type="button" className="product-option product-size-option" aria-pressed={selected}
    aria-label={available ? value : value + (bloom ? ', недоступен к добавлению' : ', нет в наличии')}
    data-unavailable={!available || undefined} onClick={onClick}>
    <span className={available ? undefined : 'product-size-unavailable'}>{value}</span>
  </button>
}

export function ChoiceMark() {
  return <span className="choice-mark" aria-hidden="true"><BloomIcon name="check" /></span>
}

export function ChoiceRadio({ bloom, ...props }: Omit<ComponentProps<'input'>, 'type'> & { bloom: boolean }) {
  return <>
    <input {...props} type="radio" className={bloom ? 'choice-radio' : undefined} />
    {bloom && <ChoiceMark />}
  </>
}

export function SectionHeader({ title, action }: { title: string; action?: ReactNode }) {
  return <div className="home-section-title"><h2>{title}</h2>{action}</div>
}

export function Dialog({ className = '', ...props }: ComponentProps<'dialog'>) {
  return <dialog {...props} className={['ui-dialog', className].filter(Boolean).join(' ')} />
}

export function SearchField({ value, onChange, onSubmit, bloom = false, label = 'Поиск товаров', submitLabel = 'Искать' }: {
  value: string; onChange: (value: string) => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void
  label?: string; submitLabel?: string; bloom?: boolean
}) {
  return <form className="catalog-search" role="search" onSubmit={onSubmit}>
    <input type="search" aria-label={label} placeholder={label} value={value}
      onChange={event => onChange(event.target.value)} />
    <IconButton type="submit" aria-label={submitLabel} icon={bloom ? <BloomIcon name="search" /> : <span className="catalog-search-icon" aria-hidden="true" />} />
  </form>
}

export function Placeholder({ children = 'Фото', className = '' }: { children?: ReactNode; className?: string }) {
  return <div className={'placeholder ' + className}>{children}</div>
}
export function Empty({ title, icon, lang, children }: { title: string; icon?: ReactNode; lang?: string; children?: ReactNode }) {
  return <section className="empty" lang={lang} data-system-state={icon ? "empty" : undefined}><h2>{title}</h2>{icon && <span className="system-state-icon" aria-hidden="true">{icon}</span>}{children}</section>
}
export function ProductCard({ item, price, title = item.title, priceLabel = money(price), photoLabel, photo, photoBadge, titleAside, priceAside, details, insetDetails = false, onOpen }: {
  item: Product; price: number; title?: string; priceLabel?: string; photoLabel?: string; photo?: DemoImage; photoBadge?: ReactNode; titleAside?: ReactNode; priceAside?: ReactNode; details?: ReactNode; insetDetails?: boolean; onOpen: () => void
}) {
  const info = <>
    {titleAside ? <span className="product-card-title-row"><span>{title}</span>{titleAside}</span> : <span>{title}</span>}
    {priceAside ? <span className="product-card-price-row"><strong>{priceLabel}</strong>{priceAside}</span> : <strong>{priceLabel}</strong>}
    {details}
  </>
  return <button type="button" className="product-card" onClick={onOpen}>
    <Placeholder>{photoLabel ?? "Фото"}{photo && <DemoPhoto image={photo} />}{photoBadge}</Placeholder>
    {insetDetails ? <span className="product-card-info">{info}</span> : info}
  </button>
}
export function Quantity({ value, maximum, minimum = 1, bloom = false, label, decrementLabel = "Уменьшить количество", incrementLabel = "Увеличить количество", onChange }: {
  value: number; maximum: number; minimum?: number; bloom?: boolean; label: string; decrementLabel?: string; incrementLabel?: string; onChange: (delta: number) => void
}) {
  return <div className="quantity" role="group" aria-label={label}>
    <button type="button" aria-label={decrementLabel} disabled={value <= minimum} onClick={() => onChange(-1)}>{bloom ? <BloomIcon name="minus" /> : "−"}</button>
    <output aria-live="polite">{value}</output>
    <button type="button" aria-label={incrementLabel} disabled={value >= maximum} onClick={() => onChange(1)}>{bloom ? <BloomIcon name="plus" /> : "+"}</button>
  </div>
}
export function ScreenHeader({ title, onBack, action, leading, brand = false, wide = false }: {
  title: string; onBack?: () => void; action?: ReactNode; leading?: ReactNode; brand?: boolean; wide?: boolean
}) {
  return <header className={wide ? 'commerce-header commerce-header-wide' : 'commerce-header'}>
    <div>{leading ?? (onBack && <button type="button" className="icon-button" aria-label="Назад" onClick={onBack}>‹</button>)}</div>
    <h1 tabIndex={-1} title={title}>
      {brand && <span aria-hidden="true" className="home-logo">M</span>}<span className="commerce-header-title">{title}</span>
    </h1>
    <div className="commerce-header-action">{action}</div>
  </header>
}

export function Drawer({ title, onClose, children, side = 'right', bloom = false, closeLabel = 'Закрыть панель', lang }: {
  title: string; onClose: () => void; children: ReactNode; side?: 'left' | 'right'; bloom?: boolean; closeLabel?: string; lang?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  const heading = useId()
  useEffect(() => {
    const element = dialog.current
    const trigger = document.activeElement
    element?.showModal()
    return () => {
      element?.close()
      if (trigger instanceof HTMLElement && trigger.isConnected &&
        (document.activeElement === document.body || element?.contains(document.activeElement))) {
        trigger.focus({ preventScroll: true })
      }
    }
  }, [])
  function beginSwipe(event: PointerEvent<HTMLElement>) {
    start.current = event.pointerType === 'touch' && event.target instanceof Element &&
      !event.target.closest('button, input, select, label') ? { x: event.clientX, y: event.clientY } : null
  }
  function finishSwipe(event: PointerEvent<HTMLElement>) {
    const origin = start.current
    start.current = null
    if (!origin) return
    const delta = event.clientX - origin.x
    if ((side === 'left' ? -delta : delta) > 72 && Math.abs(event.clientY - origin.y) < 38) onClose()
  }
  return <dialog ref={dialog} className={side === "left" ? "drawer-dialog drawer-dialog-left" : "drawer-dialog"} aria-labelledby={heading} lang={lang}
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <section className="drawer" onPointerDown={beginSwipe} onPointerUp={finishSwipe}
      onPointerCancel={() => { start.current = null }}>
      <header className="drawer-header">
        <h2 id={heading}>{title}</h2>
        <IconButton onClick={onClose} aria-label={closeLabel} icon={bloom ? <BloomIcon name="close" /> : "×"} autoFocus />
      </header>
      {children}
    </section>
  </dialog>
}
