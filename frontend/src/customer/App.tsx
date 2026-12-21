import { useEffect, useRef, useState } from 'react'
import { Catalog, CatalogCategoryDrawer, CatalogListingFilter, CatalogPanel } from './catalog'
import { catalogCategoriesDirection, catalogHeader, catalogScopeKey, catalogStartScope, homeCatalogScope, similarCatalog } from './catalog-model'
import type { CatalogScope } from './catalog-model'
import { Home, HomeHeader, homeCopy } from './home'
import { designAttribute } from './theme-preview'
import type { ThemePreview } from './theme-preview'
import { useNavigation } from './navigation'
import type { Tab, View } from './navigation'
import { ProductDetails } from './shopping'
import { CartScreen, ClearCart, Favorites } from './commerce-ui'
import { TopAppBar } from './top-app-bar'
import { Checkout } from './checkout'
import type { CheckoutStep } from './checkout'
import { invalidLine, orderAmounts } from './commerce'
import type { CheckoutDraft, CustomerOrder } from './commerce'
import { OrderConfirmation, OrderDetails, OrderHistory, OrderTracking, Profile, ProfileInfo, ProfileSettings, profileSections } from './account'
import { initialCatalog, money, products, validateCheckout } from './shop'
import type { Audience, Cart, CatalogState, Scope, Variant } from './shop'
import { Empty } from './ui'
import { hasSellerContact, StoreDrawer } from './store-info'
import { SettingsScreen } from './preferences'
import type { NotificationPreferences } from './preferences'
import { BloomIcon } from './bloom-icon'
import { BottomNav } from './bottom-nav'
import './design-system.css'
import './bloom.css'
import './catalog-bloom.css'
import './catalog-categories.css'
import { CommerceLanguage, commerceText } from './commerce-copy'
import { SystemSkeleton } from './system-state'
import './commerce-bloom.css'
import './account-bloom.css'
import './system-bloom.css'
import './demo-media.css'
import './promo.css'
import './bloom-refinement.css'
import './theme-fonts.css'
import './store-themes.css'
import './color-palettes.css'
import { paletteStyle, themePalettes } from './color-palettes'
import { useAuth } from '../contexts/AuthContext'
import { useCart } from '../contexts/CartContext'
import { useFavorites } from '../contexts/FavoritesContext'
import { storefrontRequest, StorefrontError } from '../api/storefront'
import { getTelegramApp, productDeepLink } from '../utils/telegram'
import type { ShopperOrder } from '../types/shopperOrder'
import {
  checkoutPayload, favoritesProducts, findProduct, inventoryAudiences, loadProduct, localProduct,
  publishProduct, publishReviews, resolveScope, reviewsFor, storefront, toOrder,
} from './live-data'
import type { CheckoutOptions, ServerPreferences } from './live-data'

const blankForm: CheckoutDraft = { name: '', phone: '', method: 'pickup', address: '', comment: '', payment: 'cash' }
const commerceTitles: Partial<Record<View['page'], string>> = {
  favorites: 'Избранное', cart: 'Корзина', checkout: 'Оформление заказа', confirmation: 'Заказ оформлен',
  profile: 'Профиль', history: 'Мои заказы', tracking: 'Отслеживание заказа', settings: 'Настройки',
}
const catalogStart: Extract<View, { page: 'catalog' }> = { page: 'catalog', scope: catalogStartScope() }

function initialView(): View | undefined {
  const path = window.location.pathname.replace(/\/$/, '')
  const order = /^\/orders\/([1-9]\d*)$/.exec(path)
  const category = /^\/category\/([1-9]\d*)$/.exec(path)
  if (order) return { page: 'order', number: order[1] }
  if (category) return { page: 'catalog', scope: { categoryId: category[1] }, direct: true }
  if (path === '/catalog') return { page: 'catalog', scope: catalogStartScope() }
  if (path === '/profile' && new URLSearchParams(window.location.search).get('tab') === 'favorites') return { page: 'favorites' }
  if (path === '/orders') return { page: 'history' }
  if (path === '/notifications') return { page: 'profile-info', section: 'notifications' }
  if (path === '/cart' || path === '/profile' || path === '/checkout') return { page: path.slice(1) as 'cart' | 'profile' | 'checkout' }
  return undefined
}

export function App({ preview }: { preview: ThemePreview }) {
  const query = new URLSearchParams(window.location.search)
  const telegram = getTelegramApp()
  const productPath = /^\/product\/([1-9]\d*)\/?$/.exec(window.location.pathname)?.[1]
  const wireframe = false
  const catalogTabs = 'underline'
  const requested = productPath ?? query.get('product') ?? (telegram?.initData && productDeepLink(telegram.initDataUnsafe?.start_param)?.toString())
  const start = requested ? localProduct(requested) : undefined
  const nav = useNavigation(start ? { page: 'product', id: start, from: 'home' } : initialView())
  const { view, panel, key } = nav.entry
  const goBack = nav.back
  const [catalogByScope, setCatalogByScope] = useState<Record<string, CatalogState>>({})
  const lastCatalog = useRef<Extract<View, { page: 'catalog' }>>({ ...catalogStart, scope: catalogStartScope() })
  const [homeAudience, setHomeAudience] = useState<Audience>()
  const { design, language: homeLanguage, mode: homeTheme, onLanguage: setHomeLanguage, onMode: setHomeTheme } = preview
  const auth = useAuth()
  const saved = useFavorites()
  const storeCart = useCart()
  const isHome = view.page === 'home'
  const isProduct = view.page === 'product'
  const bloomAccount = !wireframe && ['profile', 'profile-info', 'settings', 'history', 'order', 'tracking'].includes(view.page)
  const bloomCommerce = !wireframe && (bloomAccount || ['favorites', 'cart', 'checkout', 'confirmation'].includes(view.page))
  const palette = preview?.palette ?? themePalettes[design][0]
  const commerceLanguage = wireframe ? 'ru' : homeLanguage
  const t = (text: string) => commerceText(commerceLanguage, text)
  const bloom = !wireframe && (isHome || isProduct || view.page === 'catalog' || bloomCommerce)
  const paletteId = bloom && palette !== 'original' ? palette : undefined
  const homeLabels = homeCopy(homeLanguage)
  const favorites = favoritesProducts(saved?.products ?? [])
  const cart: Cart = Object.fromEntries(storeCart.lines.map(line => [String(line.variantId), line.quantity]))
  const [form, setForm] = useState(blankForm)
  const [orders, setOrders] = useState<CustomerOrder[]>([])
  const [checkoutStep, setCheckoutStep] = useState<CheckoutStep>(0)
  const [options, setOptions] = useState<CheckoutOptions>()
  const [preferences, setPreferences] = useState<ServerPreferences>()
  const [problem, setProblem] = useState('')
  const [productState, setProductState] = useState<{ id: string; complete?: boolean }>()
  const [refresh, setRefresh] = useState(0)
  const [welcome, setWelcome] = useState(false)
  const orderSubmitted = useRef(false)
  const lines = storeCart.lines.flatMap(line => {
    const item = findProduct(String(line.productId))
    const variant = item?.variants.find(value => value.id === String(line.variantId))
    if (item && variant) return [{ item, variant, quantity: line.quantity }]
    return [{
      item: { id: String(line.productId), title: t('Товар недоступен'), category: 'Одежда' as const,
        audience: 'Женщинам' as const, description: '', subcategory: '', variants: [] },
      variant: { id: String(line.variantId), color: '', size: '', price: 0, stock: 0 }, quantity: line.quantity,
    }]
  })
  const isFocused = isProduct || view.page === 'checkout' || view.page === 'tracking'
  const screenTitle = view.page === 'order' ? t('Заказ №') + ' ' + view.number :
    t(view.page === 'profile-info' ? profileSections[view.section] : commerceTitles[view.page] ?? 'Modzone')
  const primary = view.page === 'favorites' || view.page === 'cart' || view.page === 'profile'
  const cartCount = lines.reduce((count, line) => count + line.quantity, 0)
  const catalogView = view.page === 'catalog' ? view : lastCatalog.current
  const catalogScope = !wireframe && !catalogView.direct ?
    { direction: catalogCategoriesDirection(catalogView.scope.direction)?.id } : catalogView.scope
  const scopeKey = catalogScopeKey(catalogScope)
  const catalog = catalogByScope[scopeKey] ?? initialCatalog
  const catalogBar = view.page !== 'catalog' ? null :
    !wireframe && !view.direct ? { title: 'Каталог', brand: false, root: true } :
      { ...catalogHeader(view.scope, catalog.subcategory, view.direct), root: false }
  const active: Tab = view.page === 'product' ? view.from :
    view.page === 'checkout' || view.page === 'confirmation' ? 'cart' :
      view.page === 'order' || view.page === 'history' || view.page === 'tracking' || view.page === 'profile-info' || view.page === 'settings' ? 'profile' : view.page

  useEffect(() => {
    if (view.page === 'catalog') lastCatalog.current = view
  }, [view])

  const productId = view.page === 'product' ? view.id : undefined
  const focusedOrder = view.page === 'order' || view.page === 'tracking' || view.page === 'confirmation' ? view.number : undefined
  const orderId = orders.find(order => order.number === focusedOrder || String(order.id) === focusedOrder)?.id
  const cartIds = Array.from(new Set(storeCart.lines.map(line => line.productId))).sort().join(',')
  useEffect(() => {
    if (!productId || !/^\d+$/.test(productId)) return
    let active = true
    setProductState({ id: productId })
    loadProduct(productId, homeLanguage).then(async item => {
      if (!active) return
      publishProduct(item)
      setProductState({ id: productId, complete: true })
      const reviews = await reviewsFor(productId, homeLanguage)
      if (active) {
        publishReviews(productId, reviews)
        setProductState({ id: productId, complete: true })
      }
    }, () => { if (active) setProductState({ id: productId, complete: true }) }).catch(() => undefined)
    return () => { active = false }
  }, [productId, homeLanguage, refresh])

  useEffect(() => {
    if (!cartIds) return
    let active = true
    Promise.allSettled(cartIds.split(',').map(id => loadProduct(id, homeLanguage))).then(items => {
      if (!active) return
      items.forEach(item => { if (item.status === 'fulfilled') publishProduct(item.value) })
      setProductState(previous => previous ? { ...previous } : { id: '' })
    })
    return () => { active = false }
  }, [cartIds, homeLanguage, refresh])

  useEffect(() => {
    let active = true
    if (!auth.session?.user) {
      setOrders([]); setOptions(undefined); setPreferences(undefined)
      return
    }
    storefrontRequest<ShopperOrder[]>('orders/').then(data => {
      if (active) setOrders(data.map(order => toOrder(order)))
    }, () => { if (active) setProblem('Не удалось загрузить заказы') })
    storefrontRequest<CheckoutOptions>('checkout/options/').then(data => {
      if (!active) return
      setOptions(data)
      setForm(previous => ({ ...previous, method: data.pickup ? 'pickup' : 'delivery', name: previous.name || auth.session?.user?.name || '' }))
    }, () => undefined)
    storefrontRequest<ServerPreferences>('auth/preferences/').then(data => {
      if (active) setPreferences(data)
    }, () => undefined)
    return () => { active = false }
  }, [auth.session?.user])

  useEffect(() => {
    const id = orderId ?? (focusedOrder && /^\d+$/.test(focusedOrder) ? Number(focusedOrder) : undefined)
    if (!id || !auth.session?.user) return
    let active = true
    const endpoint = 'orders/' + id + '/'
    Promise.all([
      storefrontRequest<ShopperOrder>(endpoint),
      storefrontRequest<{ events: { status: string; created_at: string }[] }>(endpoint + 'timeline/'),
    ]).then(([order, events]) => {
      if (active) setOrders(previous => [toOrder(order, events.events), ...previous.filter(value => value.id !== id)])
    }, () => undefined)
    return () => { active = false }
  }, [orderId, focusedOrder, auth.session?.user])

  useEffect(() => {
    if (!telegram?.initData) return
    telegram.ready?.()
    telegram.expand?.()
    const viewport = () => {
      for (const side of ['top', 'right', 'bottom', 'left'] as const) {
        const inset = (telegram.safeAreaInset?.[side] ?? 0) + (telegram.contentSafeAreaInset?.[side] ?? 0)
        document.documentElement.style.setProperty('--tg-content-safe-area-inset-' + side, inset + 'px')
      }
      if (telegram.viewportStableHeight) document.documentElement.style.setProperty('--tg-viewport-stable-height', telegram.viewportStableHeight + 'px')
    }
    const events = ['viewportChanged', 'safeAreaChanged', 'contentSafeAreaChanged'] as const
    events.forEach(event => telegram.onEvent?.(event, viewport))
    viewport()
    return () => events.forEach(event => telegram.offEvent?.(event, viewport))
  }, [telegram])
  useEffect(() => {
    if (!telegram?.initData || !telegram.BackButton) return
    const back = () => {
      const dialog = Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).at(-1)
      if (dialog) {
        if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close()
      } else if (view.page === 'checkout' && checkoutStep > 0) setCheckoutStep(checkoutStep === 2 ? 1 : 0)
      else goBack()
    }
    const button = telegram.BackButton
    const sync = () => view.page !== 'home' || !!document.querySelector('dialog[open]') ? button.show() : button.hide()
    const observer = new MutationObserver(sync)
    observer.observe(document.body, { childList: true, attributes: true, subtree: true, attributeFilter: ['open'] })
    button.onClick(back)
    sync()
    return () => { observer.disconnect(); button.offClick(back); button.hide() }
  }, [telegram, view, checkoutStep, goBack])

  function selectHomeAudience(audience: Audience) {
    setHomeAudience(audience)
    lastCatalog.current = { page: 'catalog', scope: { direction: homeCatalogScope({ audience }).direction } }
  }

  function openCatalog(scope: CatalogScope, direct = false, replace = false) {
    nav.move({ page: 'catalog', scope, direct }, replace)
  }
  function openCatalogList(scope: CatalogScope, patch: Partial<CatalogState> = {}) {
    const nextKey = catalogScopeKey(scope)
    setCatalogByScope(current => ({
      ...current, [nextKey]: { ...(current[nextKey] ?? catalog), ...patch },
    }))
    if (view.page !== 'catalog' || !view.direct || nextKey !== scopeKey) openCatalog(scope, true)
  }
  function applyCatalogPanel(next: CatalogState) {
    if (view.page !== 'catalog') return
    setCatalogByScope(current => ({ ...current, [scopeKey]: next }))
    if (view.direct) nav.back()
    else openCatalog(catalogScope, true, true)
  }
  function chooseCatalogCategory(next: CatalogScope, subcategory = '') {
    const nextKey = catalogScopeKey(next)
    setCatalogByScope(current => ({
      ...current,
      [nextKey]: {
        ...(wireframe || (next.direction === catalogScope.direction && next.collection === catalogScope.collection)
          ? catalog : current[nextKey] ?? initialCatalog),
        subcategory,
      },
    }))
    if (nextKey === scopeKey) nav.back()
    else openCatalog(next, true, true)
  }
  function openHomeList(scope: Scope, subcategory = '', collection?: CatalogState['collection']) {
    const nextScope = { ...resolveScope(homeCatalogScope(scope), subcategory), collection }
    const key = catalogScopeKey(nextScope)
    setCatalogByScope(current => ({ ...current, [key]: { ...initialCatalog, subcategory, collection } }))
    openCatalog(nextScope, true)
  }
  function browse() {
    nav.move(lastCatalog.current)
  }
  function openProduct(id: string, from: Tab, variantId?: string) {
    nav.move({ page: 'product', id, from, variantId })
  }
  function adjust(variant: Variant, delta: number) {
    const line = storeCart.lines.find(row => String(row.variantId) === variant.id)
    const item = products.find(product => product.variants.some(row => row.id === variant.id))
    if (!line && !item) return
    const target = line ?? { productId: Number(item?.id), variantId: Number(variant.id) }
    const quantity = (line?.quantity ?? 0) + delta
    if (quantity <= 0) storeCart.remove(target)
    else if (delta > 0) storeCart.add(target, delta, variant.stock)
    else if (variant.stock > 0) storeCart.setQuantity(target, Math.min(quantity, variant.stock), variant.stock)
    else storeCart.remove(target)
  }
  function toggleFavorite(id: string) {
    if (!auth.session?.user) nav.move({ page: 'profile' })
    else void saved?.toggle(Number(id))
  }
  function startCheckout() {
    if (!lines.length || lines.some(invalidLine)) return
    setCheckoutStep(0)
    nav.move({ page: 'checkout' })
  }
  function goToCheckoutStep(next: CheckoutStep) {
    setCheckoutStep(next)
    if (nav.content.current) nav.content.current.scrollTop = 0
  }
  function backFromCommerce() {
    if (view.page === 'checkout' && checkoutStep > 0) goToCheckoutStep(checkoutStep === 2 ? 1 : 0)
    else nav.back()
  }
  const intent = lines.map(line => line.variant.id + ':' + line.quantity).sort().join(',')
  const attemptKey = 'modzone-lab-checkout:' + (storeCart.storeId ?? 'legacy')
  function readAttempt() {
    try {
      const entry = JSON.parse(sessionStorage.getItem(attemptKey) ?? 'null')
      return entry?.intent === intent && typeof entry.key === 'string' && /^[a-f0-9-]{36}$/.test(entry.key)
        ? { key: entry.key as string, language: entry.language === 'uz' ? 'uz' as const : 'ru' as const } : undefined
    } catch { return undefined }
  }
  const pending = useRef<{ intent: string; attempt: NonNullable<ReturnType<typeof readAttempt>> }>(undefined)
  const currentAttempt = () => pending.current?.intent === intent ? pending.current.attempt : readAttempt()
  function acceptOrder(value: ShopperOrder) {
    const order = toOrder(value)
    setOrders(current => [order, ...current.filter(row => row.id !== order.id)])
    storeCart.consume(storeCart.lines)
    try { sessionStorage.removeItem(attemptKey) } catch { /* Storage can be disabled. */ }
    pending.current = undefined
    nav.move({ page: 'confirmation', number: order.number }, true)
  }
  async function recoverOrder() {
    const attempt = currentAttempt()
    if (!attempt || orderSubmitted.current) return 'Заказ недоступен'
    orderSubmitted.current = true
    try {
      acceptOrder(await storefrontRequest<ShopperOrder>('orders/receipt/', {
        method: 'GET', idempotencyKey: attempt.key,
      }))
    } catch (error) {
      return error instanceof StorefrontError && error.status === 404 ? 'Заказ недоступен' : 'Не удалось загрузить заказы'
    } finally { orderSubmitted.current = false }
  }
  async function submitOrder() {
    if (orderSubmitted.current) return
    if (!auth.session?.csrf || !options) return 'Войдите через Telegram'
    if (!lines.length || lines.some(invalidLine) || Object.keys(validateCheckout(form)).length) return 'Проверьте корзину и данные получателя.'
    if (!options.payments.includes(form.payment)) return 'Выберите доступный способ оплаты.'
    const attempt = currentAttempt() ?? { key: crypto.randomUUID(), language: homeLanguage }
    pending.current = { intent, attempt }
    try { sessionStorage.setItem(attemptKey, JSON.stringify({ ...attempt, intent })) } catch { /* Storage can be disabled. */ }
    orderSubmitted.current = true
    try {
      const result = await storefrontRequest<ShopperOrder>('orders/', {
        csrf: auth.session.csrf, idempotencyKey: attempt.key, body: checkoutPayload(form, lines, attempt.language, options),
      })
      acceptOrder(result)
    } catch (error) {
      if (error instanceof StorefrontError && [400, 409].includes(error.status) && error.code !== 'idempotency_conflict') {
        setRefresh(value => value + 1)
      }
      return 'Не удалось подтвердить заказ. Проверьте историю и повторите ту же попытку.'
    } finally { orderSubmitted.current = false }
  }
  async function updatePreferences(value: NotificationPreferences) {
    if (!preferences || !auth.session?.csrf) return
    setProblem('')
    try {
      const orderChanged = value.orders !== (preferences.notify_confirmation && preferences.notify_status && preferences.notify_delivery)
      const next = await storefrontRequest<ServerPreferences>('auth/preferences/', {
        csrf: auth.session.csrf, body: { ...preferences, notify_marketing: value.promotions,
          ...(orderChanged ? { notify_confirmation: value.orders, notify_status: value.orders, notify_delivery: value.orders } : {}) },
      })
      setPreferences(next)
    } catch { setProblem('Не удалось сохранить настройки') }
  }
  const notifications = { orders: Boolean(preferences?.notify_confirmation && preferences.notify_status && preferences.notify_delivery),
    promotions: Boolean(preferences?.notify_marketing) }
  const account = auth.session?.user ? { name: auth.session.user.name, phone: '' } : undefined
  const authentication = <Empty icon={<BloomIcon name="profile" />} title={t(auth.loading ? 'Загрузка' : 'Войдите через Telegram')}>
    {!auth.loading && auth.session?.oidc_available && <button className="button primary" onClick={() => void auth.browserLogin(view.page === 'checkout' ? '/checkout' : view.page === 'history' ? '/orders' : '/profile')}>
      {t('Войти через Telegram')}</button>}
    {auth.error && <button className="button secondary" onClick={() => void auth.retry()}>{t('Повторить')}</button>}
  </Empty>
  function selectTab(tab: Tab) {
    if (tab === view.page) {
      if (view.page === 'catalog' && view.direct && !wireframe) openCatalog({ direction: view.scope.direction })
      else if (view.page === 'catalog' && wireframe && (view.direct || scopeKey !== catalogScopeKey(catalogStart.scope))) nav.move(catalogStart)
      return
    }
    if (tab === 'catalog' && view.page === 'product' && view.from === 'catalog') nav.back()
    else if (tab === 'catalog') {
      const homeDirection = homeAudience ? homeCatalogScope({ audience: homeAudience }).direction : undefined
      if (isHome && homeDirection && lastCatalog.current.scope.direction !== homeDirection) openCatalog({ direction: homeDirection })
      else browse()
    }
    else nav.move({ page: tab })
  }

  let screen
  switch (view.page) {
    case 'home':
      screen = <Home bloom={bloom} language={homeLanguage} audience={homeAudience} supportedAudiences={inventoryAudiences()}
        onAudience={selectHomeAudience}
        onSearch={query => openCatalogList({}, { ...initialCatalog, query })} openList={openHomeList} openProduct={id => openProduct(id, 'home')}
        favorites={favorites} onFavorite={toggleFavorite} />
      break
    case 'catalog':
      screen = <Catalog key={bloom && !view.direct ? 'catalog-categories' : JSON.stringify([key, catalog])} view={view} state={catalog} bloom={bloom}
        tabsStyle={catalogTabs} favorites={favorites} onFavorite={toggleFavorite}
        onDirection={direction => openCatalog({ direction }, false, bloom)} onList={openCatalogList}
        onOpen={(item, variantId) => openProduct(item.id, 'catalog', variantId)} onPanel={nav.openPanel} />
      break
    case 'product': {
      const item = findProduct(view.id)
      screen = item ? <ProductDetails key={key} item={item} variantId={view.variantId} cart={cart} cartCount={cartCount} bloomCards={!wireframe}
        relatedFavorites={favorites} onRelatedFavorite={toggleFavorite}
        onViewSimilar={variant => {
          const { scope, state } = similarCatalog(item, variant)
          openCatalogList(scope, state)
        }}
        contentRef={nav.content} onScroll={nav.rememberScroll} onRelated={id => openProduct(id, view.from)}
        favorite={favorites.includes(item.id)} onFavorite={() => toggleFavorite(item.id)}
        onAdd={(variant, quantity) => {
          adjust(variant, quantity)
          if (wireframe) nav.move({ page: 'cart' })
        }} onCart={() => nav.move({ page: 'cart' })} onBack={nav.back} />
        : <>
          {bloom && <TopAppBar title={t('Товар недоступен')} theme={homeTheme} onBack={nav.back} backLabel={t('Назад')} />}
          <main className="content" ref={nav.content} onScroll={nav.rememberScroll}>
            <Empty title={t(productState?.id === view.id && !productState.complete ? 'Загрузка' : 'Товар недоступен')} icon={bloom ? <BloomIcon name="warning" /> : undefined}>
              <button type="button" className="button primary" onClick={browse}>{t('В каталог')}</button>
            </Empty>
          </main>
        </>
      break
    }
    case 'favorites':
      screen = !account ? authentication : <Favorites bloom={!wireframe} ids={favorites} onFavorite={toggleFavorite} open={id => openProduct(id, 'favorites')} browse={browse} />
      break
    case 'cart':
      screen = <CartScreen bloom={bloomCommerce}
        lines={lines} browse={browse} change={adjust} favorites={favorites} onFavorite={toggleFavorite}
        open={line => openProduct(line.item.id, 'cart', line.variant.id)} />
      break
    case 'checkout':
      screen = !account ? authentication : !options ? <SystemSkeleton label={t('Загрузка')} />
        : <Checkout key={key} bloom={bloomCommerce} lines={lines} draft={form} step={checkoutStep} options={options}
          onChange={setForm} onStep={goToCheckoutStep} onPlace={submitOrder}
          onRecover={currentAttempt() ? recoverOrder : undefined} onCart={() => nav.move({ page: 'cart' }, true)} />
      break
    case 'confirmation':
    case 'order':
    case 'tracking': {
      if (!account) { screen = authentication; break }
      const order = orders.find(candidate => candidate.number === view.number || String(candidate.id) === view.number)
      if (!order) {
        screen = <Empty title={t('Заказ недоступен')} icon={bloomCommerce ? <BloomIcon name="info" /> : undefined}><button type="button" className="button primary"
          onClick={() => nav.move({ page: 'history' })}>{t('Мои заказы')}</button></Empty>
        break
      }
      const tracking = () => nav.move({ page: 'tracking', number: order.number })
      if (view.page === 'confirmation') screen = <OrderConfirmation bloom={bloomCommerce} order={order} onTracking={tracking}
        browse={() => openCatalog(catalogStart.scope, false, true)} />
      else if (view.page === 'tracking') screen = <OrderTracking order={order}
        onDetails={() => nav.move({ page: 'order', number: order.number }, true)} />
      else screen = <OrderDetails bloom={bloomCommerce} order={order} onTracking={tracking}
        onReview={async (rating, text, productId) => {
          if (!auth.session?.csrf) return false
          try {
            await storefrontRequest('products/' + productId + '/reviews/mine/', {
              method: 'PUT', csrf: auth.session.csrf, body: { rating, text },
            })
            return true
          } catch { return false }
        }} />
      break
    }
    case 'profile':
      screen = !account ? authentication : <Profile bloom={bloomAccount} customer={account} orders={orders} onLogout={() => void auth.logout()}
        onHistory={() => nav.move({ page: 'history' })}
        onTracking={number => nav.move({ page: 'tracking', number })}
        onSection={section => nav.move({ page: 'profile-info', section })} />
      break
    case 'history':
      screen = !account ? authentication : <OrderHistory bloom={bloomAccount} orders={orders} onOpen={number => nav.move({ page: 'order', number })} browse={browse} />
      break
    case 'profile-info':
      screen = !account ? authentication : <ProfileInfo bloom={bloomAccount} section={view.section} customer={account} preferences={notifications}
        onPreferences={updatePreferences} onContact={() => nav.move({ page: 'profile-info', section: 'contact' })} />
      break
    case 'settings':
      screen = <SettingsScreen bloom={bloomAccount} palette={paletteId} language={homeLanguage} theme={homeTheme} onLanguage={setHomeLanguage} onTheme={setHomeTheme}
        preferences={notifications} onPreferences={updatePreferences} />
      break

  }

  const header = isHome ? <HomeHeader brandName={storefront()?.brand.name} bloom={bloom} language={homeLanguage} theme={homeTheme} onLanguage={setHomeLanguage}
      onTheme={() => setHomeTheme(homeTheme === 'light' ? 'dark' : 'light')} onMenu={() => nav.openPanel('store')}
      onProfile={() => selectTab('profile')} /> :
      catalogBar ? <TopAppBar title={t(!wireframe && catalogBar.brand ? 'Каталог' : catalogBar.title)}
        brand={wireframe && catalogBar.brand} theme={homeTheme} legacy={wireframe} backLabel={t("Назад")}
        action={bloom && catalogView.direct ?
          <CatalogListingFilter scope={catalogScope} state={catalog} onPanel={nav.openPanel} /> : undefined}
        onBack={catalogBar.brand || catalogBar.root ? undefined : nav.back} /> : isProduct ? null :
      <TopAppBar title={screenTitle} theme={homeTheme} legacy={wireframe}
        onBack={primary ? undefined : backFromCommerce} backLabel={t("Назад")}
        action={view.page === 'cart' && lines.length > 0 ? <ClearCart bloom={bloomCommerce} onClear={storeCart.clear} /> :
          view.page === 'profile' ? <ProfileSettings bloom={!wireframe} onOpen={() => nav.move({ page: 'settings' })} /> :
          view.page === 'order' && hasSellerContact ? <button type="button" className="icon-button" aria-label={t('Связаться с продавцом')}
            onClick={() => nav.move({ page: 'profile-info', section: 'contact' })}>{wireframe ? '☎' : <BloomIcon name="contact" />}</button> : undefined} />

  return <CommerceLanguage.Provider value={commerceLanguage}><div className={isHome ? 'phone phone-home' : isProduct ? 'phone phone-product' : 'phone'} lang={bloom ? homeLanguage : undefined}
    data-palette={paletteId} style={paletteId ? paletteStyle(paletteId, homeTheme) : undefined}
    data-store-theme={bloom ? designAttribute(design) : undefined} data-theme={homeTheme} data-design={bloom ? 'bloom' : undefined} data-commerce-bloom={bloomCommerce ? view.page : undefined} data-account-bloom={bloomAccount || undefined}>
    {header}
    {isProduct ? screen : <main className={isHome ? 'content home-content' : view.page === 'catalog' ? 'content catalog-content' : 'content commerce-content'}
      ref={nav.content} onScroll={nav.rememberScroll}>
      {problem && <p className="error-box" role="alert">{t(problem)}</p>}
      {isHome && auth.session?.welcome_completed === false && !welcome ? <Empty title={storefront()?.brand.name || 'Modzone'}>
        <button className="button primary" type="button" onClick={async () => {
          if (!auth.session?.csrf) return
          try { await storefrontRequest('auth/welcome/', { csrf: auth.session.csrf }); setWelcome(true) }
          catch { setProblem('Не удалось сохранить настройки') }
        }}>{t('Начать')}</button>
      </Empty> : screen}
    </main>}
    {!isFocused && <div>
      {view.page === 'cart' && lines.length > 0 && <div className="commerce-cta">
        {bloomCommerce && <div className="commerce-payable"><span>{t('Подытог товаров')}</span>
          <strong>{money(orderAmounts(lines, null).total, commerceLanguage)}</strong></div>}
        <button type="button" className="button primary" disabled={lines.some(invalidLine)} onClick={startCheckout}>{t('К оформлению')}</button>
      </div>}
      <BottomNav active={active} onSelect={selectTab} bloom={bloom} cartCount={cartCount}
        label={bloom ? homeLabels.tabsLabel : 'Основные разделы'}
        localized={bloom ? homeLabels.tabs : undefined} countLabel={bloom ? homeLabels.cartCount : undefined} />
    </div>}
    {view.page === 'catalog' && panel === 'categories' && <CatalogCategoryDrawer bloom={bloom} scope={view.scope} state={catalog}
      onSelect={chooseCatalogCategory} onClose={nav.back} />}
    {view.page === 'home' && panel === 'store' && <StoreDrawer bloom={bloom} language={homeLanguage} onClose={nav.back} />}
    {view.page === 'catalog' && (panel === 'filters' || panel === 'sort') && <CatalogPanel key={panel} bloom={bloom} panel={panel} scope={catalogScope} state={catalog}
      onApply={applyCatalogPanel} onClose={nav.back} />}
  </div></CommerceLanguage.Provider>
}
