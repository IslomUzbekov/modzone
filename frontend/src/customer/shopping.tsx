import { productShareLink } from '../utils/telegram'
import { useEffect, useId, useRef, useState } from 'react'
import type { CSSProperties, ReactNode, RefObject } from 'react'
import { productTitle, money, products, unique } from './shop'
import type { Cart, Product, Variant } from './shop'
import { Dialog, IconButton, ProductCard, ProductSizeButton, Quantity } from './ui'
import { HomeProductCard, ProductStatusBadge } from './home'
import { BloomIcon } from './bloom-icon'
import { colorSwatches, demoRatings, demoReviews } from './product-preview'
import { StoreInformation } from './store-info'
import { useCommerceText } from './commerce-copy'
import { DemoPhoto, productDemoGallery } from './demo-media'
import { productSizeChart } from './product-size-reference'
import './product.css'

function ProductFavoriteButton({ favorite, onFavorite, bloom }: {
  favorite: boolean; onFavorite: () => void; bloom: boolean
}) {
  return <button type="button" className={bloom ? "product-gallery-action product-panel-favorite" : "product-gallery-action"}
    aria-label="Избранное" aria-pressed={favorite} onClick={onFavorite}>
    {bloom ? <BloomIcon name={favorite ? "favoriteSolid" : "favorites"} /> : <span aria-hidden="true">{favorite ? '♥' : '♡'}</span>}
  </button>
}

function ProductGalleryActions({ item, onBack, bloom, favoriteAction }: {
  item: Product; onBack: () => void; bloom: boolean; favoriteAction?: ReactNode
}) {
  const { t } = useCommerceText()
  const shareDialog = useRef<HTMLDialogElement>(null)
  const [shareUrl, setShareUrl] = useState('')
  const shareHeading = useId()

  async function share() {
    const url = productShareLink(Number(item.id))
    if (navigator.share) {
      try {
        await navigator.share({ title: item.title, url })
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    setShareUrl(url)
    shareDialog.current?.showModal()
  }

  const shareAction = <button type="button" className="product-gallery-action" aria-label={t('Переслать')} onClick={share}>
    {bloom ? <BloomIcon name="share" /> : <span aria-hidden="true">↗</span>}
  </button>

  return <>
    <div className="product-gallery-actions" role="group" aria-label={t('Действия с товаром')}>
      <button type="button" className="product-gallery-action" aria-label={t('Назад')} onClick={onBack}>
        {bloom ? <BloomIcon name="back" /> : <span aria-hidden="true">‹</span>}
      </button>
      <div>{favoriteAction}{shareAction}</div>
    </div>
    <Dialog ref={shareDialog} className="home-settings product-share-dialog" aria-labelledby={shareHeading}>
      <div>
        <div className="home-section-title"><h2 id={shareHeading}>Переслать товар</h2>
          <IconButton aria-label="Закрыть" onClick={() => shareDialog.current?.close()} icon={bloom ? <BloomIcon name="close" /> : "×"} />
        </div>
        <label className="field">Ссылка на товар
          <input value={shareUrl} readOnly autoFocus onFocus={event => event.currentTarget.select()} />
        </label>
      </div>
    </Dialog>
  </>
}

function ProductGallery({ item, color, actions, bloom, discount }: {
  bloom: boolean; discount: number; item: Product; color: string; actions?: ReactNode
}) {
  const track = useRef<HTMLDivElement>(null)
  const [{ angle, previousAngle }, setFrame] = useState({ angle: 0, previousAngle: 0 })
  const previousOffset = previousAngle - angle
  const { language, t } = useCommerceText()
  const frames = bloom ? ['Фото спереди', 'Фото детали', 'Дополнительное фото'] : ['Фото спереди', 'Фото детали']
  const photos = bloom ? productDemoGallery(item.id, color) : []
  const colorLabel = language === 'uz' ? colorSwatches[color]?.uz ?? color : color

  function goTo(index: number) {
    const viewport = track.current
    if (!viewport) return
    const bounded = Math.max(0, Math.min(index, frames.length - 1))
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    viewport.scrollTo({ left: bounded * viewport.clientWidth, behavior: reduced ? ('instant' as ScrollBehavior) : 'smooth' })
  }

  return <section className="product-gallery" aria-label="Галерея товара">
    <div className="product-photo-track" ref={track} tabIndex={0} aria-label="Фотографии товара"
      onScroll={event => {
        const viewport = event.currentTarget
        if (!viewport.clientWidth) return
        const next = Math.min(frames.length - 1, Math.max(0, Math.round(viewport.scrollLeft / viewport.clientWidth)))
        setFrame(current => next === current.angle ? current : { angle: next, previousAngle: current.angle })
      }}
      onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        goTo(angle + (event.key === 'ArrowRight' ? 1 : -1))
      }}>
      {frames.map((label, index) => <div className="product-photo" key={label}>
        {t(label)}{colorLabel && ' · ' + colorLabel}
        {photos[index] && <DemoPhoto image={photos[index]} eager alt={productTitle(item, language) + (colorLabel ? ' · ' + colorLabel : '')} />}
      </div>)}
    </div>
    {bloom && <ProductStatusBadge id={item.id} discount={discount} language={language} />}
    {actions}
    <div className="product-photo-pages home-carousel-pages" role="group" aria-label="Кадры галереи"
      style={bloom ? {
        '--product-photo-index': angle,
        '--product-photo-start': previousOffset,
        '--product-photo-distance': Math.abs(previousOffset),
      } as CSSProperties : undefined}>
      {frames.map((label, index) => <button type="button" key={label} aria-label={t(label)}
        aria-current={index === angle ? 'true' : undefined} onClick={() => goTo(index)} />)}
      {bloom && <span className="product-photo-cursor" aria-hidden="true">
        <span key={angle} data-glide={previousAngle !== angle || undefined} />
      </span>}
    </div>
  </section>
}

function VariantOptions({ label, count, selected, bloom, children }: {
  label: string; count: number; selected: string; bloom: boolean; children: ReactNode
}) {
  const { t } = useCommerceText()
  const track = useRef<HTMLDivElement>(null)
  const visibleOptions = 5
  const carousel = bloom && count > visibleOptions

  useEffect(() => {
    const viewport = track.current
    const option = viewport?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
    if (!viewport || !option || viewport.scrollWidth <= viewport.clientWidth) return
    const start = option.offsetLeft
    const end = start + option.offsetWidth
    if (start < viewport.scrollLeft) viewport.scrollLeft = start
    else if (end > viewport.scrollLeft + viewport.clientWidth) viewport.scrollLeft = end - viewport.clientWidth
  }, [selected, count])

  function move(direction: number) {
    const viewport = track.current
    if (!viewport) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    viewport.scrollBy({ left: direction * viewport.clientWidth, behavior: reduced ? ('instant' as ScrollBehavior) : 'smooth' })
  }

  if (!bloom) return <div className="wrap" role="group" aria-label={label}>{children}</div>

  return <div className="product-variant-options" data-carousel={carousel || undefined}
    style={{ '--product-visible-options': visibleOptions } as CSSProperties}>
    <div className="wrap" ref={track} role="group" aria-label={label}>{children}</div>
    {carousel && <div className="product-variant-arrows">
      <IconButton aria-label={t('Предыдущие варианты') + ' · ' + label} icon={<BloomIcon name="back" />} onClick={() => move(-1)} />
      <IconButton aria-label={t('Следующие варианты') + ' · ' + label} icon={<BloomIcon name="next" />} onClick={() => move(1)} />
    </div>}
  </div>
}

function ProductDescription({ text }: { text: string }) {
  const { t } = useCommerceText()
  const id = useId()
  const paragraph = useRef<HTMLParagraphElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [overflows, setOverflows] = useState(false)
  const visibleLines = 2

  useEffect(() => {
    const element = paragraph.current
    if (!element) return
    let disposed = false
    const measure = () => {
      if (disposed) return
      const visibleHeight = parseFloat(getComputedStyle(element).lineHeight) * visibleLines
      setOverflows(element.scrollHeight > Math.ceil(visibleHeight))
    }
    measure()
    const resize = new ResizeObserver(measure)
    resize.observe(element)
    void document.fonts.ready.then(measure)
    return () => {
      disposed = true
      resize.disconnect()
    }
  }, [text])

  return <div className="product-description-preview" style={{ '--product-description-lines': visibleLines } as CSSProperties}>
    <p id={id} ref={paragraph} className="product-description" data-collapsed={!expanded || undefined}>{text}</p>
    {overflows && <button type="button" aria-controls={id} aria-expanded={expanded}
      onClick={() => setExpanded(value => !value)}>{t(expanded ? 'Свернуть описание' : 'Читать дальше')}</button>}
  </div>
}

export function ProductDetails({ item, variantId, cart, cartCount, unavailable, favorite, onFavorite, onAdd, onCart, onBack, contentRef, onScroll, onRelated, onViewSimilar, bloomCards, relatedFavorites, onRelatedFavorite }: {
  onViewSimilar: (variant?: Variant) => void
  bloomCards: boolean; relatedFavorites: string[]; onRelatedFavorite: (id: string) => void
  item: Product; variantId?: string; cart: Cart; cartCount: number; unavailable?: string; favorite: boolean
  contentRef: RefObject<HTMLElement | null>; onScroll: () => void; onRelated: (id: string) => void
  onFavorite: () => void; onAdd: (variant: Variant, quantity: number) => void; onCart: () => void; onBack: () => void
}) {
  const { language, t } = useCommerceText()
  const initial = item.variants.find(v => v.id === variantId) ?? item.variants.find(v => v.stock > 0) ?? item.variants[0]
  const [color, setColor] = useState(initial?.color ?? '')
  const [size, setSize] = useState(initial?.size ?? '')
  const [quantity, setQuantity] = useState(1)
  const reviews = useRef<HTMLDetailsElement>(null)
  const reviewsId = useId()
  const sizeDialog = useRef<HTMLDialogElement>(null)
  const sizeDialogTitle = useId()
  const colors = unique(item.variants.map(v => v.color)).filter(Boolean)
  const sizes = unique(item.variants.filter(v => v.color === color).map(v => v.size)).filter(Boolean)
  const selected = item.variants.find(v => v.color === color && v.size === size)
  const inCart = selected ? cart[selected.id] ?? 0 : 0
  const remaining = (variant: Variant) => variant.id === unavailable ? 0 : Math.max(0, variant.stock - (cart[variant.id] ?? 0))
  const available = selected ? remaining(selected) : 0
  const displayedQuantity = Math.min(quantity, available)
  const previousPrice = selected && (selected.previousPrice ?? 0) > selected.price ? selected.previousPrice : undefined
  const discount = selected && previousPrice !== undefined ? Math.round((1 - selected.price / previousPrice) * 100) : 0
  const rating = demoRatings[item.id]?.toFixed(1).replace('.', ',')
  function chooseColor(next: string) {
    const options = item.variants.filter(v => v.color === next)
    const variant = options.find(v => v.size === size && v.stock > 0) ?? options.find(v => v.stock > 0) ?? options[0]
    setColor(next)
    setSize(variant.size)
    setQuantity(1)
  }

  function openReviews() {
    const section = reviews.current
    if (!section) return
    section.open = true
    section.querySelector('summary')?.focus({ preventScroll: true })
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    section.scrollIntoView({ block: 'start', behavior: reduceMotion ? ('instant' as ScrollBehavior) : 'smooth' })
  }

  const name = productTitle(item, language)
  const title = <div className="product-title">
    {!bloomCards && item.brand && <p className="muted">{item.brand}</p>}
    <div className="product-title-row">
      <h1 tabIndex={-1} title={bloomCards ? name : undefined}>{name}</h1>
      {rating && <span className="product-rating" aria-label={t('Тестовый рейтинг') + ' ' + rating}>★ {rating}</span>}
    </div>
  </div>
  const price = selected && <p className="product-price-row">
    <strong className={bloomCards && previousPrice !== undefined ? "price product-sale-price" : "price"}>{money(selected.price, language)}</strong>
    {previousPrice !== undefined && <>
      <del aria-label={t('Цена до скидки') + ' ' + money(previousPrice, language)}>{money(previousPrice, language)}</del>
      {!bloomCards && <span className="product-discount">−{discount}%</span>}
    </>}
  </p>
  const colorLabel = (value: string) => language === 'uz' ? colorSwatches[value]?.uz ?? value : value
  const colorOptions = colors.length > 0 && <section className="product-option-row">
    <h2>{t("Цвет")}</h2>
    <VariantOptions label={t("Цвет")} count={colors.length} selected={color} bloom={bloomCards}>
      {colors.map(value => <button type="button" className="product-option product-color-option" key={value}
        aria-pressed={color === value} aria-label={colorLabel(value)} title={colorLabel(value)} onClick={() => chooseColor(value)}>
        <span className="product-color-dot" aria-hidden="true"
          style={{
            '--product-swatch-color': (bloomCards ? value === 'Белый' ? '#eeeaf1' : colorSwatches[value]?.color : undefined) ?? colorSwatches[value]?.gray ?? '#888',
            color: ['Белый', 'Песочный', 'Серый'].includes(value) ? '#252129' : '#fff',
          } as CSSProperties}>
          {bloomCards && color === value && <BloomIcon name="check" />}
        </span>
      </button>)}
    </VariantOptions>
  </section>
  const sizeChart = bloomCards && sizes.length > 0 ? productSizeChart(item) : undefined
  const chartOrder = sizeChart?.rows.map(([value]) => value).filter(value => sizes.includes(value)) ?? []
  const sizeRows = unique([...chartOrder, ...sizes]).map(value => ({
    value,
    available: item.variants.some(variant => variant.color === color && variant.size === value &&
      (bloomCards ? remaining(variant) : variant.stock) > 0),
  }))
  const sizeOptions = sizeRows.length > 0 && <section className="product-option-row product-size-options">
    <h2>{t("Размер")}</h2>
    <div className="product-size-picker">
      <VariantOptions label={t("Размер")} count={sizeRows.length} selected={size} bloom={bloomCards}>
        {sizeRows.map(({ value, available }) => <ProductSizeButton key={value} value={value} selected={size === value}
          available={available} bloom={bloomCards} onClick={() => { setSize(value); setQuantity(1) }} />)}
      </VariantOptions>
      {sizeChart && <button type="button" className="product-size-guide-link" aria-haspopup="dialog"
        onClick={() => sizeDialog.current?.showModal()}>{t("Таблица размеров")}</button>}
    </div>
  </section>
  const stock = <p role="status">{available > 0 ? t('Доступно к добавлению:') + ' ' + available : inCart ? t('Весь доступный остаток уже в корзине.') : t('Этого варианта нет в наличии.')}</p>
  const description = language === 'uz' ? item.descriptionUz ?? item.description : item.description
  const favoriteAction = <ProductFavoriteButton favorite={favorite} onFavorite={onFavorite} bloom={bloomCards} />
  const gallery = <ProductGallery key={color} item={item} color={color} bloom={bloomCards} discount={discount}
    actions={<ProductGalleryActions item={item} favoriteAction={bloomCards ? undefined : favoriteAction}
      onBack={onBack} bloom={bloomCards} />} />

  const details = <div className="product-details-content">
    {!bloomCards && <>{title}{price}{colorOptions}{sizeOptions}{stock}
      <section className="block"><h2>{t('Описание')}</h2><p className="product-description">{description}</p></section>
    </>}
    <ProductInformation item={item} onRelated={onRelated} bloomCards={bloomCards} onViewSimilar={() => onViewSimilar(selected)}
      favorites={relatedFavorites} onFavorite={onRelatedFavorite} reviewsRef={reviews} reviewsId={reviewsId} />
    {!bloomCards && inCart > 0 && <button type="button" className="button secondary" onClick={onCart}>Открыть корзину</button>}
  </div>

  return <>
    <main className="content product-content" ref={contentRef} onScroll={onScroll}>
      {gallery}
      {bloomCards ? <div className="product-info-panel">
        <div className="product-panel-actions">
          <button type="button" className="product-gallery-action product-panel-reviews" aria-label={t("Отзывы покупателей")}
            aria-controls={reviewsId} onClick={openReviews}><BloomIcon name="contact" /></button>
          {favoriteAction}
        </div>
        <div className="product-summary-info">
          <div className="product-summary-lead">{title}{price}</div>
          {description && <ProductDescription text={description} />}
          {(sizeOptions || colorOptions) && <div className="product-variant-grid">{sizeOptions}{colorOptions}</div>}
          {stock}
        </div>
        {details}
      </div> : details}
    </main>
    <footer className="purchase-actions product-purchase-bar" aria-label={t("Покупка товара")}>
      <Quantity bloom={bloomCards} label={t("Количество товара")} value={displayedQuantity} maximum={available}
        onChange={delta => setQuantity(Math.max(1, Math.min(available, displayedQuantity + delta)))} />
      <button type="button" className="button primary" disabled={!selected || !available} onClick={() => {
        if (selected && displayedQuantity > 0) onAdd(selected, displayedQuantity)
      }}>{t("Добавить в корзину")}</button>
      {bloomCards && cartCount > 0 && <IconButton className="product-open-cart" onClick={onCart}
        aria-label={'Перейти в корзину, товаров: ' + cartCount}
        icon={<span className="tab-icon" aria-hidden="true">
          <BloomIcon name="cart" /><span className="tab-count">{cartCount}</span>
        </span>} />}
    </footer>
    {sizeChart && <Dialog ref={sizeDialog} className="commerce-dialog product-size-dialog" aria-labelledby={sizeDialogTitle}>
      <div className="product-size-dialog-header">
        <h2 id={sizeDialogTitle}>{t("Международные размеры")}</h2>
        <IconButton aria-label={t("Закрыть таблицу размеров")} onClick={() => sizeDialog.current?.close()} autoFocus icon={<BloomIcon name="close" />} />
      </div>
      <table aria-labelledby={sizeDialogTitle}>
        <thead><tr>{sizeChart.columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
        <tbody>{sizeChart.rows.map(([size, ...equivalents]) => <tr key={size}>
          <th scope="row">{size}</th>
          {equivalents.map((value, index) => <td key={sizeChart.columns[index + 1]}>{value}</td>)}
        </tr>)}</tbody>
      </table>
    </Dialog>}
  </>
}

function ProductInformation({ item, onRelated, onViewSimilar, bloomCards, favorites, onFavorite, reviewsRef, reviewsId }: {
  item: Product; onRelated: (id: string) => void; onViewSimilar: () => void; bloomCards: boolean; favorites: string[]; onFavorite: (id: string) => void
  reviewsRef: RefObject<HTMLDetailsElement | null>; reviewsId: string
}) {
  const { language, t } = useCommerceText()
  const reviews = demoReviews.filter(review => review.id === item.id)
  const related = products.filter(product => product.id !== item.id && product.category === item.category)
    .sort((a, b) => Number(b.audience === item.audience) - Number(a.audience === item.audience))
  const renderRelated = (items: Product[]) => items.map(product => bloomCards ?
    <HomeProductCard key={product.id} item={product} language={language} bloom favorite={favorites.includes(product.id)}
      variants={[...product.variants].sort((a, b) => a.price - b.price)}
      onOpen={() => onRelated(product.id)} onFavorite={() => onFavorite(product.id)} /> :
    <ProductCard key={product.id} item={product} price={Math.min(...product.variants.map(variant => variant.price))}
      onOpen={() => onRelated(product.id)} />)
  return <>
    <details className="product-information">
      <summary>{t('Доставка и возврат')}</summary>
      <StoreInformation section="delivery" language={language} />
      <StoreInformation section="payment" language={language} />
      <StoreInformation section="returns" language={language} />
    </details>
    <details className="product-information product-reviews" id={reviewsId} ref={reviewsRef}>
      <summary>{t('Отзывы покупателей')}</summary>
      {reviews.length > 0 ? <>
        <p className="muted">{t('Примеры отзывов для макета.')}</p>
        <ul>{reviews.map(review => <li key={review.id}>{review[language]}</li>)}</ul>
      </> : <p className="muted">{t('Отзывов об этом товаре пока нет.')}</p>}
    </details>
    <section className="block product-related">
      <div className="home-section-title">
        <h2>{t('Похожие товары')}</h2>
        {bloomCards && related.length > 0 && <button type="button" onClick={onViewSimilar}>{t('Смотреть все')}</button>}
      </div>
      {related.length > 0 ? <div className="product-grid">{renderRelated(related.slice(0, bloomCards ? 2 : 4))}</div> :
        <p className="muted">Похожих товаров пока нет.</p>}
    </section>
  </>
}
