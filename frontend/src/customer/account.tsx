import { Dialog } from './ui'
import { useCommerceText } from './commerce-copy'
import { BloomIcon } from './bloom-icon'
import { useId, useRef, useState } from 'react'
import {
  currentStage, dateLabel, isActiveOrder, orderPath, paymentLabels, paymentOptions,
  receptionText, stageTitle, timeLabel,
} from './commerce'
import type { CheckoutDraft, CustomerOrder, OrderStage } from './commerce'
import { MoneySummary, OrderItems, OrderThumbnails } from './commerce-ui'
import { money } from './shop'
import { Empty, Placeholder } from './ui'
import { hasSellerContact, StoreInformation } from './store-info'
import { NotificationControls } from './preferences'
import type { NotificationPreferences } from './preferences'

export const profileSections = {
  data: 'Мои данные', notifications: 'Уведомления', help: 'Помощь и поддержка',
  contact: 'Связаться с продавцом', store: 'О магазине', terms: 'Условия и конфиденциальность',
}
export type ProfileSection = keyof typeof profileSections
type Customer = Pick<CheckoutDraft, 'name' | 'phone'>

export function ProfileSettings({ onOpen, bloom = false }: { onOpen: () => void; bloom?: boolean }) {
  const { t } = useCommerceText()
  return <button type="button" className="icon-button commerce-small-icon" aria-label={t('Настройки')} onClick={onOpen}>{bloom ? <BloomIcon name="settings" /> : '⚙'}</button>
}

export function Profile({ bloom = false, customer, orders, onHistory, onTracking, onSection, onLogout }: {
  bloom?: boolean; customer?: Customer; orders: CustomerOrder[]; onLogout: () => void
  onHistory: () => void; onTracking: (number: string) => void; onSection: (section: ProfileSection) => void
}) {
  const { t } = useCommerceText()
  const active = orders.find(isActiveOrder)
  const entry = (label: string, icon: 'orders' | 'bell' | 'contact' | 'info', onClick: () => void) =>
    <button type="button" className="account-entry" onClick={onClick}>
      <BloomIcon name={icon} /><span>{t(label)}</span><BloomIcon name="next" />
    </button>
  return <>
    {bloom ? <section className="account-customer-card">
      <span className="account-avatar-button" aria-hidden="true"><BloomIcon name="profile" /></span>
      <button type="button" className="account-customer-link" onClick={() => onSection('data')}>
        <span className="account-customer-copy">
          <strong>{customer?.name || t('Покупатель')}</strong>
          {customer?.phone && <span dir="ltr">{customer.phone}</span>}
          <small>{t(profileSections.data)}</small>
        </span>
        <BloomIcon name="next" />
      </button>
    </section> : <section className="commerce-customer">
      <Placeholder className="commerce-avatar">Аватар</Placeholder>
      <h2>{customer?.name || t('Покупатель')}</h2>
      {customer?.phone && <p className="muted">{customer.phone}</p>}
    </section>}
    {active && <section className="commerce-section account-active-order">
      <h2>{t('Заказ №')} {active.number}</h2>
      <p>{t(stageTitle(currentStage(active), active.draft.method))}</p>
      <progress className="commerce-progress" max={orderPath(active.draft.method).length} value={active.events.length} aria-label={t('Прогресс заказа')} />
      <button type="button" className="button secondary" onClick={() => onTracking(active.number)}>{t('Отследить заказ')}</button>
    </section>}
    {bloom && <div className="account-shortcuts" role="group" aria-label={t('Аккаунт')}>
      {entry('Мои заказы', 'orders', onHistory)}
      {entry(profileSections.notifications, 'bell', () => onSection('notifications'))}
    </div>}
    {bloom ? <section className="account-menu">
      <h2>{t('Поддержка')}</h2>
      {entry(profileSections.help, 'contact', () => onSection('help'))}
      {hasSellerContact && entry(profileSections.contact, 'contact', () => onSection('contact'))}
      {entry(profileSections.store, 'info', () => onSection('store'))}
      {entry(profileSections.terms, 'orders', () => onSection('terms'))}
    </section> : <div className="commerce-menu">
      <button type="button" className="scope-button" onClick={onHistory}>{t('Мои заказы')}<span aria-hidden="true">›</span></button>
      {(Object.keys(profileSections) as ProfileSection[]).filter(section => section !== 'contact' || hasSellerContact).map(section =>
        <button type="button" className="scope-button" key={section} onClick={() => onSection(section)}>
          {profileSections[section]}<span aria-hidden="true">›</span>
        </button>,
      )}
    </div>}
    <button type="button" className="button secondary" onClick={onLogout}>{t('Выйти')}</button>
  </>
}

export function ProfileInfo({ bloom = false, section, customer, preferences, onPreferences, onContact }: {
  bloom?: boolean; section: ProfileSection; customer?: Customer; preferences: NotificationPreferences
  onPreferences: (value: NotificationPreferences) => void; onContact: () => void
}) {
  const { t, language } = useCommerceText()
  switch (section) {
    case 'data':
      if (bloom) return <dl className="account-data">
        <div><dt>{t('Имя')}</dt><dd>{customer?.name || t('Будет добавлено при оформлении заказа')}</dd></div>
        <div><dt>{t('Телефон')}</dt><dd>{customer?.phone || t('Будет добавлен при оформлении заказа')}</dd></div>
      </dl>
      return <section className="commerce-section">
        <p>Имя: {customer?.name || 'Будет добавлено при оформлении заказа'}</p>
        <p>Телефон: {customer?.phone || 'Будет добавлен при оформлении заказа'}</p>
      </section>
    case 'notifications':
      return <NotificationControls bloom={bloom} preferences={preferences} onPreferences={onPreferences} />
    case 'help':
      return <section className="commerce-section"><StoreInformation bloom={bloom} section="delivery" language={language} />
        {hasSellerContact && <button type="button" className="button secondary" onClick={onContact}>{t('Связаться с продавцом')}</button>}
      </section>
    case 'contact':
      return hasSellerContact ? <section className="commerce-section"><StoreInformation bloom={bloom} section="contact" language={language} /></section> : null
    case 'store':
      return <section className="commerce-section"><h2>Modzone</h2><StoreInformation bloom={bloom} section="about" language={language} /></section>
    case 'terms':
      return <section className="commerce-section">
        <StoreInformation bloom={bloom} section="delivery" /><StoreInformation bloom={bloom} section="payment" language={language} /><StoreInformation bloom={bloom} section="terms" language={language} />
        <p className="muted">{t('Вводите только вымышленные данные.')}</p>
      </section>
  }
}

function OrderStatus({ order }: { order: CustomerOrder }) {
  const { t } = useCommerceText()
  return <dl className="commerce-status">
    <div data-order-stage={currentStage(order)}><dt>{t('Статус заказа')}</dt><dd>{t(stageTitle(currentStage(order), order.draft.method))}</dd></div>
    <div data-payment-status={order.paymentStatus}><dt>{t('Статус оплаты')}</dt><dd>{t(paymentLabels[order.paymentStatus])}</dd></div>
  </dl>
}

export function OrderHistory({ bloom = false, orders, onOpen, browse }: {
  bloom?: boolean; orders: CustomerOrder[]; onOpen: (number: string) => void; browse: () => void
}) {
  const { t, language } = useCommerceText()
  if (!orders.length) return <Empty title={t('Заказов пока нет')} icon={bloom ? <BloomIcon name="orders" /> : undefined}>
    <p>{t('Оформленные заказы появятся здесь.')}</p><button type="button" className="button primary" onClick={browse}>{t('В каталог')}</button>
  </Empty>
  return <div className="block">{orders.map(order => <section key={order.number} className="commerce-section account-order-row">
    <div className="commerce-section-heading"><h2>{t('Заказ №')} {order.number}</h2><small>{dateLabel(order.at)}</small></div>
    <OrderThumbnails lines={order.lines} bloom={bloom} />
    <p>{t('Товаров')}: {order.lines.reduce((sum, line) => sum + line.quantity, 0)} · <strong>{(order.total == null ? '—' : money(order.total, language))}</strong></p>
    <OrderStatus order={order} />
    <button type="button" className="button secondary" onClick={() => onOpen(order.number)}>{t('Детали заказа')}</button>
  </section>)}</div>
}

export function OrderConfirmation({ bloom = false, order, onTracking, browse }: {
  bloom?: boolean; order: CustomerOrder; onTracking: () => void; browse: () => void
}) {
  const { t, language } = useCommerceText()
  const pending = order.paymentStatus === 'pending'
  return <>
    <section className="commerce-customer">
      <span className="commerce-success" data-payment-status={pending ? 'pending' : undefined} aria-hidden="true">
        {bloom ? <BloomIcon name={pending ? 'orders' : 'success'} /> : pending ? '…' : '✓'}
      </span>
      <h2>{t('Заказ №')} {order.number}</h2>
      {pending && <p className="commerce-pending-note">{t('Оплата ожидает подтверждения')}</p>}
      <strong>{(order.total == null ? '—' : money(order.total, language))}</strong>
    </section>
    {bloom && <OrderThumbnails lines={order.lines} bloom />}
    <OrderStatus order={order} />
    <button type="button" className="button primary" onClick={onTracking}>{t('Отследить заказ')}</button>
    <button type="button" className="button secondary" onClick={browse}>{t('Продолжить покупки')}</button>
  </>
}

function ReviewAction({ onReview, orders }: { onReview: (rating: number, text: string, id: string) => Promise<boolean>; orders: CustomerOrder['lines'] }) {
  const { t } = useCommerceText()
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useId()
  const [rating, setRating] = useState('5')
  const [comment, setComment] = useState('')
  const [productId, setProductId] = useState(orders[0]?.item.id)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  return <>
    <button type="button" className="button secondary" onClick={() => dialog.current?.showModal()}>{t('Оставить отзыв')}</button>
    <Dialog ref={dialog} className="commerce-dialog" aria-labelledby={heading}>
      <h2 id={heading}>{t('Отзыв о заказе')}</h2>

      <form className="block" onSubmit={async event => {
        event.preventDefault()
        if (!productId || busy) return
        setBusy(true); setFailed(false)
        try {
          if (await onReview(Number(rating), comment.trim(), productId)) dialog.current?.close()
          else setFailed(true)
        } finally { setBusy(false) }
      }}>
        {orders.length > 1 && <label className="field">{t('Товар')}<select value={productId} onChange={event => setProductId(event.target.value)}>
          {orders.map(line => <option value={line.item.id} key={line.item.id}>{line.item.title}</option>)}
        </select></label>}
        {failed && <p role="alert">{t('Не удалось сохранить отзыв')}</p>}
        <label className="field">{t('Оценка')}<select value={rating} onChange={event => setRating(event.target.value)}>
          {[5, 4, 3, 2, 1].map(value => <option key={value}>{value}</option>)}
        </select></label>
        <label className="field">{t('Комментарий')}<textarea rows={2} maxLength={240} value={comment}
          onChange={event => setComment(event.target.value)} /></label>
        <div className="commerce-buttons">
          <button type="button" className="button secondary" onClick={() => dialog.current?.close()}>{t('Закрыть')}</button>
          <button type="submit" className="button primary" disabled={busy}>{t('Сохранить')}</button>
        </div>
      </form>
    </Dialog>
  </>
}

export function OrderDetails({ bloom = false, order, onTracking, onReview }: {
  bloom?: boolean; order: CustomerOrder; onTracking: () => void; onReview: (rating: number, text: string, id: string) => Promise<boolean>
}) {
  const { t } = useCommerceText()
  const received = currentStage(order) === 'received'
  return <>
    <section className="commerce-section">
      <h2>{t('Заказ №')} {order.number}</h2><small>{dateLabel(order.at)}</small>
      <OrderStatus order={order} />
    </section>
    <section className="block"><h2>{t('Состав заказа')}</h2><OrderItems lines={order.lines} bloom={bloom} /></section>
    <section className="commerce-section"><h2>{t(order.draft.method === 'pickup' ? 'Самовывоз' : 'Доставка')}</h2>
      <p>{order.draft.method === 'pickup' ? t(receptionText(order.draft)) : receptionText(order.draft)}</p><p>{order.draft.name} · {order.draft.phone}</p>
      {order.draft.comment.trim() && <p>{order.draft.comment}</p>}
    </section>
    <section className="commerce-section"><h2>{t('Оплата')}</h2><p>{t(paymentOptions[order.draft.payment].title)}</p>
      {order.instructions && order.paymentStatus === 'pending' && <p>{order.instructions}</p>}
    </section>
    <MoneySummary lines={order.lines} delivery={order.fee ?? null} />
    <button type="button" className="button primary" onClick={onTracking}>{t('Отследить заказ')}</button>
    {received && order.lines.some(line => line.item.id) && <ReviewAction onReview={onReview}
      orders={order.lines.filter(line => line.item.id)} />}
  </>
}

export function OrderTracking({ order, onDetails }: {
  order: CustomerOrder; onDetails: () => void
}) {
  const { t } = useCommerceText()
  const stage = currentStage(order)
  const path = orderPath(order.draft.method)
  const timeline: OrderStage[] = stage === 'cancelled' ? [...order.events.map(event => event.stage)] : path
  return <>
    <section className="commerce-section"><h2>{t('Заказ №')} {order.number}</h2><OrderStatus order={order} /></section>
    <ol className="commerce-timeline" aria-label={t('Этапы заказа')}>
      {timeline.map(value => {
        const event = order.events.find(entry => entry.stage === value)
        const state = value === 'cancelled' ? 'cancelled' : value === stage ? 'current' : event ? 'completed' : 'upcoming'
        const description = { cancelled: 'Отменён', current: 'Текущий этап', completed: 'Завершён', upcoming: 'Предстоит' }[state]
        return <li key={value} data-state={state} aria-current={state === 'current' ? 'step' : undefined}>
          <strong>{t(stageTitle(value, order.draft.method))}</strong>
          <small>{t(description)}{event && <> · <time dateTime={event.at}>{timeLabel(event.at)}</time></>}</small>
        </li>
      })}
    </ol>
    <button type="button" className="button primary" onClick={onDetails}>{t('Детали заказа')}</button>
  </>
}
