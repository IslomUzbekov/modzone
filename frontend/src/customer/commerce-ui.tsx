import { useId, useRef } from 'react'
import { HomeProductCard } from './home'
import { useCommerceText } from './commerce-copy'
import { BloomIcon } from './bloom-icon'
import { invalidLine, orderAmounts } from './commerce'
import { money, productTitle, products, variantName } from './shop'
import type { Line, Variant } from './shop'
import { Button, Dialog, Empty, Placeholder, Quantity } from './ui'
import { DemoPhoto, productDemoPhoto } from './demo-media'
import './commerce.css'

export function ClearCart({ bloom = false, onClear }: { bloom?: boolean; onClear: () => void }) {
  const { t } = useCommerceText()
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useId()
  return <>
    <button type="button" className="icon-button commerce-small-icon" aria-label={t('Очистить корзину')}
      aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>{bloom ? <BloomIcon name="trash" /> : '⌫'}</button>
    <Dialog ref={dialog} className="commerce-dialog" aria-labelledby={heading}>
      <h2 id={heading}>{t('Очистить корзину?')}</h2>
      <p>{t('Все товары будут удалены из корзины.')}</p>
      <div className="commerce-buttons">
        <Button variant="secondary" autoFocus onClick={() => dialog.current?.close()}>{t('Отмена')}</Button>
        <Button onClick={() => { dialog.current?.close(); onClear() }}>{t('Очистить')}</Button>
      </div>
    </Dialog>
  </>
}

export function Favorites({ ids, onFavorite, open, browse, bloom }: {
  bloom: boolean
  ids: string[]; onFavorite: (id: string) => void; open: (id: string) => void; browse: () => void
}) {
  const { t, language } = useCommerceText()
  const saved = products.filter(item => ids.includes(item.id))
  return saved.length ? <div className="product-grid commerce-favorites">
    {saved.map(item => <HomeProductCard key={item.id} item={item} language={language} favorite showDiscount bloom={bloom}
      onOpen={() => open(item.id)} onFavorite={() => onFavorite(item.id)} />)}
  </div> : <Empty title={t('В избранном пока пусто')} icon={bloom ? <BloomIcon name="favorites" /> : undefined}>
    {!bloom && <Placeholder className="commerce-empty-media">{t('Избранное')}</Placeholder>}
    <p>{t('Нажмите на сердце рядом с товаром, чтобы сохранить его здесь.')}</p>
    <button type="button" className="button primary" onClick={browse}>{t('В каталог')}</button>
  </Empty>
}

export function MoneySummary({ lines, delivery, showTotal = true }: { lines: Line[]; delivery: number | null; showTotal?: boolean }) {
  const { t, language } = useCommerceText()
  const amounts = orderAmounts(lines, delivery)
  return <dl className="commerce-totals">
    <div><dt>{t('Товары')}</dt><dd>{money(amounts.subtotal, language)}</dd></div>
    {amounts.discount > 0 && <div><dt>{t('Скидка')}</dt><dd>−{money(amounts.discount, language)}</dd></div>}
    <div><dt>{t('Доставка')}</dt><dd>{delivery === null ? t('Уточняется при оформлении') : money(delivery, language)}</dd></div>
    {showTotal && <div className="commerce-total"><dt>{t(delivery === null ? 'Подытог товаров' : 'Итого')}</dt><dd>{money(amounts.total, language)}</dd></div>}
  </dl>
}

function VariantThumbnail({ line, bloom }: { line: Line; bloom: boolean }) {
  const { t } = useCommerceText()
  const photo = bloom ? productDemoPhoto(line.item.id, line.variant.color) : undefined
  return <Placeholder className={bloom ? 'commerce-variant-thumbnail' : undefined}>
    {bloom ? t('Фото') : 'Фото'}{photo && <DemoPhoto image={photo} />}
  </Placeholder>
}

export function OrderThumbnails({ lines, bloom }: { lines: Line[]; bloom: boolean }) {
  return <div className="commerce-thumbnails">
    {lines.slice(0, 3).map(line => <VariantThumbnail key={line.variant.id} line={line} bloom={bloom} />)}
  </div>
}

export function OrderItems({ lines, bloom = false }: { lines: Line[]; bloom?: boolean }) {
  const { t, language } = useCommerceText()
  return <ul className="commerce-item-list">
    {lines.map(line => <li key={line.variant.id}>
      <VariantThumbnail line={line} bloom={bloom} />
      <div><strong>{productTitle(line.item, language)}</strong><small>{variantName(line.variant)} · {line.quantity} {t('шт.')}</small></div>
      <strong>{money(line.variant.price * line.quantity, language)}</strong>
    </li>)}
  </ul>
}

export function CartScreen({ bloom = false, lines, browse, open, change, favorites, onFavorite }: {
  bloom?: boolean
  lines: Line[]; browse: () => void; open: (line: Line) => void; change: (v: Variant, delta: number) => void
  favorites: string[]; onFavorite: (id: string) => void
}) {
  const { t, language } = useCommerceText()
  if (!lines.length) return <Empty title={t('Корзина пуста')} icon={bloom ? <BloomIcon name="cart" /> : undefined}>
    {!bloom && <Placeholder className="commerce-empty-media">{t('Корзина')}</Placeholder>}
    <p>{t('Добавьте товар из каталога, чтобы оформить заказ.')}</p>
    <button type="button" className="button primary" onClick={browse}>{t('В каталог')}</button>
  </Empty>

  return <>
    <ul className="commerce-cart-list">
      {lines.map(line => {
        const invalid = invalidLine(line)
        return <li className="commerce-cart-line" key={line.variant.id}>
          <button type="button" className="commerce-cart-photo" aria-label={t('Открыть товар') + ': ' + productTitle(line.item, language)} onClick={() => open(line)}>
            <VariantThumbnail line={line} bloom={bloom} />
          </button>
          <div className="commerce-cart-info">
            <button type="button" className="commerce-title-link" onClick={() => open(line)}>{productTitle(line.item, language)}</button>
            <small>{variantName(line.variant)}</small>
            <div className="commerce-unit-price">
              <strong>{money(line.variant.price, language)} / {t('шт.')}</strong>
            </div>
            {invalid && <p className="field-error" role="status">
              {line.variant.stock ? t('Доступно') + ': ' + line.variant.stock + ' ' + t('шт.') + ' ' + t('Уменьшите количество.') : t('Вариант недоступен. Удалите позицию.')}
            </p>}
            <div className="commerce-line-actions">
              {line.variant.stock > 0 && <Quantity bloom={bloom} value={line.quantity} maximum={line.variant.stock} label={t('Количество') + ': ' + productTitle(line.item, language)}
                decrementLabel={t('Уменьшить количество')} incrementLabel={t('Увеличить количество')}
                onChange={delta => change(line.variant, delta)} />}
              <button type="button" className={bloom ? "commerce-inline-action commerce-cart-favorite" : "commerce-inline-action"} aria-label={t('Избранное') + ': ' + productTitle(line.item, language)}
                aria-pressed={favorites.includes(line.item.id)} onClick={() => onFavorite(line.item.id)}>
                {bloom ? <BloomIcon name={favorites.includes(line.item.id) ? "favoriteSolid" : "favorites"} /> : favorites.includes(line.item.id) ? '♥' : '♡'}
              </button>
              <button type="button" className={bloom ? "commerce-inline-action commerce-cart-remove" : "commerce-inline-action"} aria-label={t('Удалить') + ': ' + productTitle(line.item, language)}
                onClick={() => change(line.variant, -line.quantity)}>{bloom ? <BloomIcon name="close" /> : '×'}</button>
            </div>
          </div>
        </li>
      })}
    </ul>
    <MoneySummary lines={lines} delivery={null} showTotal={!bloom} />
    {lines.some(invalidLine) && <p className="error-box">{t('Исправьте недоступные позиции, чтобы продолжить.')}</p>}

  </>
}
