import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { productTitle, money, products, scoped, unique } from './shop'
import type { Audience, Category, Product, Scope } from './shop'
import { Dialog, IconButton, ProductCard, SearchField, SectionHeader } from './ui'
import { PromoBanner } from './promo-banner'
import { TopAppBar } from './top-app-bar'
import { StoreContactLinks, storeMenuLabel } from './store-info'
import type { DemoCollectionId } from './stage09-config'
import { colorSwatches, demoProductStatuses, demoRatings, demoReviews } from './product-preview'
import { BloomIcon } from './bloom-icon'
import { homeBannerPhotos, productDemoPhoto } from './demo-media'
import './home.css'
import { previewBanner, storefront } from './live-data'

export type Language = 'ru' | 'uz'
export type Theme = 'light' | 'dark'

const copy = {
  ru: {
    close: 'Закрыть', search: 'Поиск товаров', searchSubmit: 'Искать',
    dark: 'Тёмная тема', switchLanguage: 'Переключить на узбекский', audience: 'Для кого', banner: 'На каждый день', bannerText: 'Подборка из каталога',
    shop: 'Смотреть подборку', quick: 'Быстрые категории', quickAll: 'Все', newest: 'Новинки', more: 'Ещё в подборке', all: 'Смотреть все',
    photo: 'Фото', info: 'Условия покупки', carousel: 'Подборки', slide: 'Баннер', previousSlide: 'Предыдущий баннер', nextSlide: 'Следующий баннер',
    tShirts: 'Футболки', sneakers: 'Кеды', colors: 'Доступные цвета', favorite: 'Избранное',
    demo: 'демо', demoRating: 'Тестовый рейтинг', productStatus: { new: 'Новинка', top: 'Топ' },
    reviews: 'Отзывы покупателей', allReviews: 'Все отзывы', review: 'Отзыв', reviewNotice: 'Примеры отзывов для макета.', reviewer: 'Покупатель', stars: 'из 5 звёзд',
    discountTitle: 'Скидки', discount: 'Скидка на подборку', discountButton: 'О скидке',
    discountDetails: 'Это тестовая акция. Цены в корзине остаются прежними.',
    delivery: 'Доставка или самовывоз. Оплата при получении.',
    tabsLabel: 'Основные разделы', cartCount: 'товаров',
    tabs: { home: 'Главная', catalog: 'Каталог', favorites: 'Избранное', cart: 'Корзина', profile: 'Профиль' },
    audiences: { Женщинам: 'Женщинам', Мужчинам: 'Мужчинам', Детям: 'Детям' },
    categories: { Одежда: 'Одежда', Обувь: 'Обувь', Аксессуары: 'Аксессуары' },
  },
  uz: {
    close: 'Yopish', search: 'Mahsulotlarni qidirish', searchSubmit: 'Qidirish',
    dark: 'Qorong‘i rejim', switchLanguage: 'Rus tiliga o‘tish', audience: 'Kim uchun', banner: 'Har kun uchun', bannerText: 'Katalogdan tanlov',
    shop: 'Tanlovni ko‘rish', quick: 'Tezkor toifalar', quickAll: 'Barchasi', newest: 'Yangiliklar', more: 'Tanlovdan yana', all: 'Barchasi',
    photo: 'Surat', info: 'Xarid shartlari', carousel: 'Tanlovlar', slide: 'Banner', previousSlide: 'Oldingi banner', nextSlide: 'Keyingi banner',
    tShirts: 'Futbolkalar', sneakers: 'Kedalar', colors: 'Mavjud ranglar', favorite: 'Sevimlilar',
    demo: 'sinov', demoRating: 'Sinov reytingi', productStatus: { new: 'Yangi', top: 'Top' },
    reviews: 'Xaridorlar sharhlari', allReviews: 'Barcha sharhlar', review: 'Sharh', reviewNotice: 'Maket uchun sharh namunalari.', reviewer: 'Xaridor', stars: 'yulduz, jami 5',
    discountTitle: 'Chegirmalar', discount: 'Tanlovga chegirma', discountButton: 'Chegirma haqida',
    discountDetails: 'Bu sinov aksiyasi. Savatdagi narxlar o‘zgarmaydi.',
    delivery: 'Yetkazib berish yoki olib ketish. To‘lov buyurtmani olganda.',
    tabsLabel: 'Asosiy bo‘limlar', cartCount: 'mahsulot',
    tabs: { home: 'Bosh sahifa', catalog: 'Katalog', favorites: 'Sevimlilar', cart: 'Savat', profile: 'Profil' },
    audiences: { Женщинам: 'Ayollar', Мужчинам: 'Erkaklar', Детям: 'Bolalar' },
    categories: { Одежда: 'Kiyim', Обувь: 'Poyabzal', Аксессуары: 'Aksessuarlar' },
  },
}

export function homeCopy(language: Language) {
  return copy[language]
}

export function HomeHeader({ language, theme, bloom, onLanguage, onTheme, onMenu, onProfile, brandName }: {
  bloom: boolean; brandName?: string;
  language: Language; theme: Theme; onLanguage: (language: Language) => void; onTheme: () => void; onMenu: () => void; onProfile: () => void
}) {
  const words = homeCopy(language)
  return <TopAppBar title={brandName || "Modzone"} brand theme={theme} legacy={!bloom} legacyWide actionSlots={bloom ? 3 : 2}
    leading={<button type="button" className="icon-button home-icon" aria-label={storeMenuLabel(language)}
      aria-haspopup="dialog" onClick={onMenu}>{bloom ? <BloomIcon name="menu" /> : <span aria-hidden="true">☰</span>}</button>}
    action={<div className="home-controls">
      <button type="button" className="icon-button home-icon" aria-label={words.dark} aria-pressed={theme === 'dark'} onClick={onTheme}>
        {bloom ? <BloomIcon name={theme === 'dark' ? 'moon' : 'sun'} /> : <span aria-hidden="true">{theme === 'dark' ? '☾' : '☼'}</span>}
      </button>
      <button type="button" className="icon-button home-icon home-language-toggle"
        aria-label={words.switchLanguage} lang={language} onClick={() => onLanguage(language === 'ru' ? 'uz' : 'ru')}>
        {language.toUpperCase()}
      </button>
      {bloom && <button type="button" className="icon-button home-icon home-profile-button"
        aria-label={words.tabs.profile} onClick={onProfile}>
        <span className="home-profile-avatar" aria-hidden="true"><BloomIcon name="profile" /></span>
      </button>}
    </div>} />
}

const quickCategories: { category: Category; subcategory?: string; path: string }[] = [
  { category: 'Одежда', path: 'M9 8a3 3 0 1 1 3 3v2l8 4v2H4v-2l8-4' },
  { category: 'Обувь', path: 'M3 12v5h18v-3l-6-2-3-4-3 2-6 2Zm0 2h4m7-3-2 2m4-1-2 2' },
  { category: 'Аксессуары', path: 'M6 9h12l2 11H4L6 9Zm3 0V7a3 3 0 0 1 6 0v2' },
  { category: 'Одежда', subcategory: 'Футболки', path: 'M8 5 3 8l2 5 3-1v8h8v-8l3 1 2-5-5-3c0 3-8 3-8 0Z' },
  { category: 'Обувь', subcategory: 'Кеды', path: 'M3 17v-6l4 2 4-5 3 4 7 3v4H3v-2h18m-8-5-2 2m4-1-2 2' },
]

type OpenHomeList = (scope: Scope, subcategory?: string, collection?: DemoCollectionId) => void

type CarouselSlide = { id: string; title: string; content: ReactNode }

export function HomeCarousel({ label, slideLabel, slides, hero = false, initialSlide = 0, loop = false, arrows }: {
  label: string; slideLabel: string; slides: CarouselSlide[]; hero?: boolean; initialSlide?: number
  loop?: boolean; arrows?: { prev: string; next: string }
}) {
  const track = useRef<HTMLDivElement>(null)
  const initialIndex = Math.max(0, Math.min(initialSlide, slides.length - 1))
  const [active, setActive] = useState(initialIndex)
  const edge = loop && slides.length > 1 ? 2 : 0
  const before = edge ? slides.slice(-edge) : []
  const after = edge ? slides.slice(0, edge) : []
  const trackSlides = [...before, ...slides, ...after]

  function slideStep(element: HTMLDivElement) {
    const first = element.children[0]
    const second = element.children[1]
    return hero && first instanceof HTMLElement && second instanceof HTMLElement
      ? second.offsetLeft - first.offsetLeft : element.clientWidth
  }

  useLayoutEffect(() => {
    const element = track.current
    if (!element || initialIndex + edge === 0) return

    function positionInitialSlide(track: HTMLDivElement) {
      const first = track.firstElementChild
      const slide = track.children[initialIndex + edge]
      if (!track.clientWidth || !(first instanceof HTMLElement) || !(slide instanceof HTMLElement)) return false
      track.scrollTo({ left: slide.offsetLeft - first.offsetLeft, behavior: ('instant' as ScrollBehavior) })
      return true
    }

    if (positionInitialSlide(element)) return
    const resize = new ResizeObserver(() => {
      if (positionInitialSlide(element)) resize.disconnect()
    })
    resize.observe(element)
    return () => resize.disconnect()
  }, [initialIndex, edge])

  useEffect(() => {
    const element = track.current
    if (!edge || !element) return
    const reset = () => {
      const first = element.children[0]
      const second = element.children[1]
      const step = hero && first instanceof HTMLElement && second instanceof HTMLElement
        ? second.offsetLeft - first.offsetLeft : element.clientWidth
      if (step <= 0) return
      const index = Math.round(element.scrollLeft / step)
      const original = index < edge ? index + slides.length : index >= edge + slides.length ? index - slides.length : index
      if (original !== index) element.scrollLeft = original * step
    }
    element.addEventListener('scrollend', reset)
    return () => element.removeEventListener('scrollend', reset)
  }, [edge, hero, slides.length])

  function goTo(index: number) {
    const element = track.current
    if (!element) return
    const bounded = Math.max(0, Math.min(index, trackSlides.length - 1))
    const slide = element.children[bounded]
    if (!(slide instanceof HTMLElement)) return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    element.scrollTo({ left: hero ? slide.offsetLeft - (element.firstElementChild as HTMLElement).offsetLeft : bounded * element.clientWidth, behavior: reduceMotion ? ('instant' as ScrollBehavior) : 'smooth' })
  }

  function move(direction: number) {
    const element = track.current
    if (!element) return
    const step = slideStep(element)
    if (step > 0) goTo(Math.round(element.scrollLeft / step) + direction)
  }

  return <div className="home-carousel" data-carousel={hero ? "hero" : undefined} role="region" aria-label={label}>
    <div className="home-carousel-track" ref={track} tabIndex={0}
      onScroll={event => {
        const element = event.currentTarget
        const step = slideStep(element)
        if (!edge && step > 0) setActive(Math.max(0, Math.min(slides.length - 1, Math.round(element.scrollLeft / step))))
      }}
      onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        move(event.key === 'ArrowRight' ? 1 : -1)
      }}>
      {trackSlides.map((slide, index) => {
        const clone = index < edge || index >= edge + slides.length
        const group = index < edge ? 'before' : clone ? 'after' : 'main'
        return <div className="home-carousel-slide" key={group + slide.id} aria-hidden={clone || undefined}
          inert={clone || undefined}>{slide.content}</div>
      })}
    </div>
    {arrows && slides.length > 1 && <>
      <IconButton className="promo-carousel-arrow" data-direction="prev" aria-label={arrows.prev}
        disabled={!edge && active === 0} onClick={() => move(-1)} icon={<BloomIcon name="back" />} />
      <IconButton className="promo-carousel-arrow" data-direction="next" aria-label={arrows.next}
        disabled={!edge && active === slides.length - 1} onClick={() => move(1)} icon={<BloomIcon name="next" />} />
    </>}
    {!hero && slides.length > 1 && <div className="home-carousel-pages" role="group" aria-label={label}>
      {slides.map((slide, index) => <button type="button" key={slide.id} aria-current={index === active ? 'true' : undefined}
        aria-label={slideLabel + ' ' + (index + 1) + ' · ' + slide.title} onClick={() => goTo(index)} />)}
    </div>}
  </div>
}

function BannerCarousel({ words, scope, openList, openProduct, bloom }: {
  bloom: boolean; words: ReturnType<typeof homeCopy>; scope: Scope; openList: OpenHomeList; openProduct: (id: string) => void
}) {
  const banners = storefront()?.promotions ?? []
  if (!banners.length) return null
  return <HomeCarousel hero={bloom} loop={bloom} initialSlide={bloom ? 1 : 0} label={words.carousel} slideLabel={words.slide}
    arrows={bloom ? { prev: words.previousSlide, next: words.nextSlide } : undefined} slides={banners.map((banner, index) => ({
    id: String(banner.id), title: banner.title,
    content: (() => {
      const followBanner = () => {
        const product = /^[/]product[/]([0-9]+)$/.exec(banner.link)
        const collection = /^[/]catalog[?]collection=([0-9]+)$/.exec(banner.link)
        if (product) openProduct(product[1])
        else openList(scope, undefined, collection?.[1])
      }
      const description = banner.subtitle || words.bannerText
      const localImage = previewBanner(Number(banner.link.split('=').at(-1)))
      const image = localImage === undefined && banner.image ? { src: banner.image } : localImage || undefined
      return bloom ? <PromoBanner variant="large" title={banner.title} description={description}
        image={image} eager={index <= 1} action={words.shop} onAction={followBanner} /> :
        <section className="home-banner" aria-label={banner.title}>
          <div className="home-banner-copy"><p>{description}</p><h2>{banner.title}</h2></div>
          <button type="button" className="button primary home-banner-action" onClick={followBanner}>{words.shop}</button>
        </section>
    })(),
  }))} />
}

function HomeReviews({ language, bloom }: { language: Language; bloom: boolean }) {
  const words = homeCopy(language)
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useId()
  const formatDate = new Intl.DateTimeFormat(language === 'uz' ? 'uz-UZ' : 'ru-RU', {
    day: 'numeric', month: 'long', timeZone: 'UTC',
  })
  const reviews = demoReviews.filter(review => products.some(item => item.id === review.id)).map(({ id, ru, uz, date, stars }) => ({
    date, stars,
    id,
    title: productTitle(products.find(item => item.id === id), language) || id,
    rating: (demoRatings[id] ?? 0).toFixed(1).replace('.', ','),
    comment: language === 'uz' ? uz : ru,
  }))
  const reviewContent = (review: (typeof reviews)[number]) => bloom ? <>
    <div className="home-review-meta">
      <span className="home-review-avatar"><BloomIcon name="profile" /></span>
      <div className="home-review-author">
        <strong>{words.reviewer}</strong>
        <time dateTime={review.date}>{formatDate.format(new Date(review.date))}</time>
      </div>
      <span className="home-review-stars" role="img" aria-label={review.stars + ' ' + words.stars}>
        {'★'.repeat(review.stars)}{'☆'.repeat(5 - review.stars)}
      </span>
    </div>
    <strong>{review.title}</strong>
    <p>{review.comment}</p>
  </> : <>
    <strong>{review.title} · ★ {review.rating}</strong>
    <p>{review.comment}</p>
  </>

  if (!reviews.length) return null
  return <section className="home-info home-reviews">
    <div className="home-section-title">
      <h2>{words.reviews}</h2>
      <button type="button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>{words.allReviews}</button>
    </div>
    {!bloom && <p>{words.reviewNotice}</p>}
    <HomeCarousel label={words.reviews} slideLabel={words.review} slides={reviews.slice(0, 3).map(review => ({
      id: review.id, title: review.title,
      content: <article className="home-review home-review-banner">{reviewContent(review)}</article>,
    }))} />
    <Dialog ref={dialog} className="home-settings home-all-reviews" aria-labelledby={heading}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close() }}>
      <div>
        <div className="home-section-title"><h2 id={heading}>{words.allReviews}</h2>
          <IconButton className="home-icon" aria-label={words.close} onClick={() => dialog.current?.close()} icon={bloom ? <BloomIcon name="close" /> : "×"} autoFocus />
        </div>
        <p>{words.reviewNotice}</p>
        <ul className="home-review-list">
          {reviews.map(review => <li className="home-review" key={review.id}>{reviewContent(review)}</li>)}
        </ul>
      </div>
    </Dialog>
  </section>
}

export function ProductStatusBadge({ id, discount, language }: { id: string; discount: number; language: Language }) {
  const status = demoProductStatuses[id]
  const label = discount > 0 ? '−' + discount + '%' : status && homeCopy(language).productStatus[status]
  return label ? <span className={discount > 0 ? 'home-photo-status home-photo-discount' : 'home-photo-status'}>
    {label}
  </span> : null
}

export function HomeProductCard({ item, language, favorite, onOpen, onFavorite, showDiscount = false, bloom = false, variants = item.variants }: {
  bloom?: boolean; variants?: Product['variants'];
  item: Product; language: Language; favorite: boolean; onOpen: () => void; onFavorite: () => void; showDiscount?: boolean
}) {
  const words = homeCopy(language)
  const title = productTitle(item, language)
  const colors = unique(variants.filter(variant => variant.stock > 0).map(variant => variant.color)).filter(Boolean)
  const colorLabel = (color: string) => language === 'uz' ? colorSwatches[color]?.uz ?? color : color
  const rating = demoRatings[item.id]?.toFixed(1).replace('.', ',')

  const displayVariant = variants[0] ?? item.variants[0]
  const previousPrice = displayVariant.previousPrice ?? 0
  const hasDiscount = previousPrice > displayVariant.price
  const discount = hasDiscount
    ? Math.round((1 - displayVariant.price / previousPrice) * 100) : 0

  const formatPrice = (price: number) => money(price, language)
  const ratingLabel = rating && <span className="home-product-rating" aria-label={words.demoRating + ' ' + rating}>
    ★ {rating} · {words.demo}
  </span>

  return <article className={bloom && hasDiscount ? "home-product home-product-discounted" : "home-product"}
    data-bloom-card={bloom ? "" : undefined}>
    <ProductCard item={item} price={displayVariant.price} title={title} photoLabel={words.photo} insetDetails={bloom}
      photo={bloom ? productDemoPhoto(item.id, displayVariant.color) : undefined}
      photoBadge={bloom ? <ProductStatusBadge id={item.id} discount={discount} language={language} /> : undefined}
      priceLabel={formatPrice(displayVariant.price)}
      titleAside={bloom ? ratingLabel : undefined}
      priceAside={bloom ? undefined : ratingLabel}
      details={<>
        {!bloom && showDiscount && discount > 0 && <span>−{discount}%</span>}
        {!bloom && colors.length > 0 && <span className="home-swatches" role="img"
          aria-label={words.colors + ': ' + colors.map(colorLabel).join(', ')}>
        {colors.map(color => <span key={color} aria-hidden="true" title={colorLabel(color)}
          style={{ backgroundColor: colorSwatches[color]?.gray ?? '#888' }} />)}
        </span>}
      </>} onOpen={onOpen} />
    <button type="button" className="home-favorite" aria-pressed={favorite}
      aria-label={words.favorite + ': ' + title} onClick={onFavorite}>
      {bloom ? <svg className="bloom-icon" aria-hidden="true" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" strokeWidth="var(--ds-icon-stroke, 1.7)" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20.7 4.9a5 5 0 0 0-7.1 0L12 6.5l-1.6-1.6a5 5 0 0 0-7.1 7.1L12 21l8.7-9a5 5 0 0 0 0-7.1z" />
      </svg> : <span aria-hidden="true">{favorite ? '♥' : '♡'}</span>}
    </button>
  </article>
}

function DiscountBanner({ language, bloom }: { language: Language; bloom: boolean }) {
  const words = homeCopy(language)
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useId()

  return <div className={bloom ? undefined : "home-promotion home-discount"}>
    {bloom ? <PromoBanner variant="mini" tone="sale" title={words.discountTitle}
      onAction={() => dialog.current?.showModal()} opensDialog /> : <>
      <h2>{words.discount}</h2>
      <button type="button" className="button primary" aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}>{words.discountButton}</button>
    </>}
    <Dialog ref={dialog} className="home-settings" aria-labelledby={heading}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close() }}>
      <div>
        <div className="home-section-title"><h2 id={heading}>{words.discount}</h2>
          <IconButton className="home-icon" aria-label={words.close} onClick={() => dialog.current?.close()} icon={bloom ? <BloomIcon name="close" /> : "×"} autoFocus />
        </div>
        <p>{words.discountDetails}</p>
      </div>
    </Dialog>
  </div>
}

export function Home({ language, audience, supportedAudiences, onAudience, onSearch, openList, openProduct, favorites, onFavorite, bloom }: {
  bloom: boolean;
  language: Language; audience?: Audience; supportedAudiences: Audience[]; onAudience: (audience: Audience) => void
  onSearch: (query: string) => void
  openList: OpenHomeList; openProduct: (id: string) => void; favorites: string[]; onFavorite: (id: string) => void
}) {
  const words = homeCopy(language)
  const [search, setSearch] = useState('')
  const selected = audience ?? (supportedAudiences.length === 1 ? supportedAudiences[0] : undefined)
  const scope = { audience: selected }
  const inventory = scoped(scope)
  const sections = storefront()?.sections ?? []
  const local = process.env.REACT_APP_LOCAL_LAB_ART === '1' && window.location.hostname === '127.0.0.1'
  const collections = (local ? [
    { title: words.newest, items: inventory.slice(0, 2) },
    { title: words.more, items: inventory.slice(2, 4) },
  ] : sections.map(section => ({
    title: section.kind === 'new' ? words.newest : section.kind === 'deals' ? words.discount : words.more,
    items: section.products.flatMap(data => {
      const item = products.find(value => value.id === String(data.id))
      return item ? [item] : []
    }).slice(0, 2),
  }))).filter(collection => collection.items.length)
  return <>
    {bloom ? <SearchField bloom value={search} onChange={setSearch} label={words.search} submitLabel={words.searchSubmit}
      onSubmit={event => {
        event.preventDefault()
        const query = search.trim()
        if (query) onSearch(query)
      }} /> : supportedAudiences.length > 1 && <div className="home-audiences" role="group" aria-label={words.audience}>
      {supportedAudiences.map(value => <button key={value} type="button" aria-pressed={selected === value}
        onClick={() => onAudience(value)}>{words.audiences[value]}</button>)}
    </div>}
    <BannerCarousel key={selected ?? 'all'} bloom={bloom} words={words} scope={scope} openList={openList} openProduct={openProduct} />
    <nav className="home-quick" aria-label={words.quick}>
      {bloom && <button type="button" onClick={() => openList({})}>
        <span>{words.quickAll}</span>
      </button>}
      {quickCategories.map(({ category, subcategory, path }) => {
        const available = inventory.some(item => item.category === category && (!subcategory || item.subcategory === subcategory))
        if (!available) return null
        const label = subcategory === 'Футболки' ? words.tShirts : subcategory === 'Кеды' ? words.sneakers : words.categories[category]
        return <button key={subcategory ?? category} type="button" disabled={!available}
          onClick={() => openList({ ...scope, category }, subcategory)}>
          {!bloom && <span aria-hidden="true" className="home-category-mark">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d={path} />
            </svg>
          </span>}
          <span>{label}</span>
        </button>
      })}
    </nav>
    {collections.map((collection, index) => <Fragment key={collection.title}>
      {index === 1 && (bloom ? <div className="promo-mini-row">
        <PromoBanner variant="mini" title={words.newest} image={homeBannerPhotos.newest} onAction={() => openList(scope)} />
        {inventory.some(item => item.variants.some(variant => (variant.previousPrice ?? 0) > variant.price)) &&
          <DiscountBanner language={language} bloom />}
      </div> : <DiscountBanner language={language} bloom={false} />)}
      <section className="home-collection">
        <SectionHeader title={collection.title} action={<button type="button" onClick={() => openList(scope)}>{words.all}</button>} />
        <div className="product-grid">
          {collection.items.map(item => <HomeProductCard key={item.id} bloom={bloom} item={item} language={language}
            favorite={favorites.includes(item.id)} onOpen={() => openProduct(item.id)}
            onFavorite={() => onFavorite(item.id)} />)}
        </div>
      </section>
    </Fragment>)}
    <section className="home-info home-purchase-terms"><h2>{words.info}</h2><p>{words.delivery}</p></section>
    <HomeReviews language={language} bloom={bloom} />
    <footer className="home-store-footer">
      <StoreContactLinks bloom={bloom} language={language} />
      <small lang="en">Powered by Modzone</small>
    </footer>
  </>
}
