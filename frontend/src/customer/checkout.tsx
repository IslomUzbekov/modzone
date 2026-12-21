import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  invalidLine, orderAmounts, paymentOptions, receptionText,
} from './commerce'
import type { CheckoutDraft } from './commerce'
import { MoneySummary, OrderItems } from './commerce-ui'
import type { FormErrors, Line } from './shop'
import { money, validateCheckout } from './shop'
import { useCommerceText } from './commerce-copy'
import { BloomIcon } from './bloom-icon'
import { ChoiceRadio, Empty } from './ui'
import type { CheckoutOptions } from './live-data'

export type CheckoutStep = 0 | 1 | 2
const steps = ['Получение', 'Оплата', 'Подтверждение']

export function Checkout({ bloom = false, lines, draft, step, options, onChange, onStep, onCart, onPlace, onRecover }: {
  bloom?: boolean; lines: Line[]; draft: CheckoutDraft; step: CheckoutStep; options: CheckoutOptions
  onChange: (draft: CheckoutDraft) => void; onStep: (step: CheckoutStep) => void; onCart: () => void
  onPlace: () => Promise<string | undefined>; onRecover?: () => Promise<string | undefined>
}) {
  const { t, language } = useCommerceText()
  const [attempted, setAttempted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const paymentError = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (bloom && error) paymentError.current?.focus()
  }, [bloom, error])
  const errors = attempted ? validateCheckout(draft) : {}
  const deliveryFee = draft.method === 'pickup' ? 0 : options.delivery?.fee == null ? null : Number(options.delivery.fee)
  async function perform(action: () => Promise<string | undefined>) {
    if (busy) return
    setBusy(true)
    try { setError(await action() ?? '') } finally { setBusy(false) }
  }
  if ((!lines.length || lines.some(invalidLine)) && !onRecover) return <Empty title={t('Проверьте корзину')} icon={bloom ? <BloomIcon name="cart" /> : undefined}>
    <p>{t('Для оформления нужны доступные товары.')}</p>
    <button type="button" className="button primary" onClick={onCart}>{t('В корзину')}</button>
  </Empty>

  function edit(next: CheckoutStep) {
    setError('')
    onStep(next)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (step === 0) {
      if (draft.method === 'pickup' ? !options.pickup : !options.delivery) return
      setAttempted(true)
      const first = Object.keys(validateCheckout(draft))[0]
      if (first) {
        const field = event.currentTarget.elements.namedItem(first)
        if (field instanceof HTMLElement) field.focus()
        return
      }
      edit(1)
    } else if (step === 1) edit(2)
    else {
      void perform(onPlace)
    }
  }

  function field(name: keyof FormErrors, label: string, type: 'text' | 'tel' = 'text') {
    const id = 'checkout-' + name
    return <label className="field" htmlFor={id}>{t(label)}
      <input id={id} name={name} type={type} autoComplete="off" required
        placeholder={type === 'tel' ? '+998 90 123 45 67' : undefined}
        aria-invalid={Boolean(errors[name])} aria-describedby={errors[name] ? id + '-error' : undefined}
        value={draft[name]} onChange={event => onChange({ ...draft, [name]: event.target.value })} />
      {errors[name] && <span id={id + '-error'} className="field-error" role="alert">{t(errors[name] ?? '')}</span>}
    </label>
  }

  return <>
    <ol className="checkout-steps" aria-label={t('Шаги оформления')}>
      {steps.map((label, index) => <li key={label} aria-current={step === index ? 'step' : undefined}
        data-complete={index < step || undefined}><span aria-hidden="true">
          {index < step ? (bloom ? <BloomIcon name="check" /> : '✓') : index + 1}
        </span>{t(label)}</li>)}
    </ol>
    <form className="checkout-form" noValidate onSubmit={submit}>
      {step === 0 && <>
        <section className="block"><h2>{t('Получатель')}</h2>
          {field('name', 'Имя')}{field('phone', 'Телефон', 'tel')}
        </section>
        <fieldset className="commerce-section"><legend>{t('Способ получения')}</legend>
          {(['delivery', 'pickup'] as const).filter(method => method === 'delivery' ? options.delivery : options.pickup).map(method => <label key={method} className="radio-row">
            <ChoiceRadio bloom={bloom} name="method" checked={draft.method === method}
              onChange={() => onChange({ ...draft, method })} />{t(method === 'delivery' ? 'Доставка' : 'Самовывоз')}
          </label>)}
          {draft.method === 'delivery' ? <>
            {field('address', 'Адрес доставки')}
            <p className="muted">{options.delivery?.zone}</p>
          </> : <p className="muted">{options.pickup}</p>}
        </fieldset>
        <label className="field">{t('Комментарий к заказу (необязательно)')}
          <textarea rows={2} maxLength={240} value={draft.comment} onChange={event => onChange({ ...draft, comment: event.target.value })} />
        </label>
      </>}
      {step === 1 && <>
        <fieldset className="commerce-section"><legend>{t('Способ оплаты')}</legend>
          {options.payments.map(method => <label className="radio-row" key={method}>
            <ChoiceRadio bloom={bloom} name="payment" checked={draft.payment === method}
              onChange={() => onChange({ ...draft, payment: method })} />{t(paymentOptions[method].title)}
          </label>)}
        </fieldset>
      </>}
      {step === 2 && <>
        <section className="commerce-section">
          <div className="commerce-section-heading"><h2>{t('Получение и контакты')}</h2>
            <button className="text-button" type="button" onClick={() => edit(0)}>{t('Изменить')}</button>
          </div>
          <p>{draft.name} · {draft.phone}</p>
          <p>{t(draft.method === 'pickup' ? 'Самовывоз' : 'Доставка')} · {draft.method === 'pickup' ? options.pickup : receptionText(draft)}</p>
          {draft.comment.trim() && <p className="muted">{draft.comment}</p>}
        </section>
        <section className="commerce-section">
          <div className="commerce-section-heading"><h2>{t('Оплата')}</h2>
            <button className="text-button" type="button" onClick={() => edit(1)}>{t('Изменить')}</button>
          </div>
          <p>{t(paymentOptions[draft.payment].title)}</p>
        </section>
        <section className="block"><h2>{t('Состав заказа')}</h2><OrderItems lines={lines} bloom={bloom} /></section>
        <MoneySummary lines={lines} delivery={deliveryFee} showTotal={!bloom} />
        {error && <p className="error-box" role="alert" ref={paymentError} tabIndex={bloom ? -1 : undefined}>{t(error)}</p>}
      </>}
      {bloom ? <div className="checkout-actions">
        {step === 2 && <div className="commerce-payable"><span>{t('Итого')}</span>
          <strong>{deliveryFee === null ? t('Стоимость доставки уточнит продавец') : money(orderAmounts(lines, deliveryFee).total, language)}</strong></div>}
        <button type="submit" className="button primary" disabled={busy || (step === 2 && (!options.payments.includes(draft.payment) || lines.some(invalidLine)))}>
          {t(busy ? 'Загрузка' : step === 2 ? 'Оформить заказ' : 'Продолжить')}</button>
        {onRecover && <button type="button" className="button secondary" disabled={busy} onClick={() => void perform(onRecover)}>
          {t('Проверить предыдущую попытку')}</button>}
        {step < 2 && error && <p role="alert">{t(error)}</p>}
      </div> : <button type="submit" className="button primary">{step === 2 ? 'Оформить заказ' : 'Продолжить'}</button>}
    </form>
  </>
}
