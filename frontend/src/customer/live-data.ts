import { useEffect, useState } from 'react'
import { productApi } from '../api/productApi'
import { storefrontRequest } from '../api/storefront'
import type { StorefrontData } from '../contexts/StorefrontContext'
import type { Product as APIProduct, ProductPreview } from '../types/product'
import type { ShopperOrder } from '../types/shopperOrder'
import { priceToMinor, productImageUrl } from '../utils/productDisplay'
import { configureCatalog, configureLocalCatalog, getDirection } from './catalog-model'
import type { CatalogScope, DirectionConfig, DirectionId } from './catalog-model'
import type { CheckoutDraft, CustomerOrder, OrderStage } from './commerce'
import { categoryPhotos, directionBannerPhotos, homeBannerPhotos } from './demo-media'
import type { DemoImage } from './demo-media'
import type { Language } from './home'
import { demoRatings, demoReviews } from './product-preview'
import type { Audience, CatalogState, Category, Line, Product } from './shop'
import { setInventory } from './shop'
import { demoCollections, setStoreVariant } from './stage09-config'
import { setStoreInfo } from './store-info'

type CategoryData = { id: number; name: string; slug: string; parent: number | null; image: string | null }
type Options = { categories: CategoryData[]; popularity: boolean }
export type CheckoutOptions = {
  pickup: string | null; delivery: { fee: string | null; zone: string } | null; payments: ('cash' | 'transfer')[]
}
export type ServerPreferences = {
  notify_confirmation: boolean; notify_status: boolean; notify_delivery: boolean; notify_marketing: boolean
  notification_language: Language; can_message: boolean
}
export type Review = { author: string; rating: number; text: string; created_at: string }
type ProductIndex = { categoryName: Map<number, CategoryData>; data: StorefrontData; rows: Product[]; language: Language }
interface LocalFixture {
  profile: string
  products: Record<string, number>
  orders: Record<string, number>
  directions: (DirectionConfig & { image?: string })[]
  banners: typeof homeBannerPhotos
  collectionBanners: Record<number, DemoImage>
}

function previewImage(path: string) {
  return '/media/lab/' + path.split('/').pop()
}

export function previewBanner(collectionId: number) {
  if (process.env.REACT_APP_LOCAL_LAB_ART !== '1' || !fixture) return undefined
  const image = fixture.collectionBanners[collectionId]
  return image ? { ...image, src: previewImage(image.src) } : null
}
let fixture: LocalFixture | undefined
export const localProduct = (id: string) => fixture?.products[id] ? String(fixture.products[id]) : id
let current: ProductIndex | undefined
const known = new Map<string, Product>()
const audienceLabels = { women: 'Женщинам', men: 'Мужчинам', children: 'Детям' } as const
const audienceValues = { 'Женщинам': 'women', 'Мужчинам': 'men', 'Детям': 'children' } as const

const groupName = (row?: CategoryData): Category => {
  const descriptor = (row?.slug ?? '') + ' ' + (row?.name ?? '')
  return /footwear|shoe|обувь|poyabzal/i.test(descriptor) ? 'Обувь'
    : /accessor|extras|bags|сумк|аксессуар|sumka/i.test(descriptor) ? 'Аксессуары' : 'Одежда'
}

function parentOf(id: number, categories: Map<number, CategoryData>) {
  let node = categories.get(id)
  const visited = new Set<number>()
  while (node?.parent != null && categories.has(node.parent) && !visited.has(node.parent)) {
    visited.add(node.id)
    node = categories.get(node.parent)
  }
  return node
}

function mapProduct(row: APIProduct, categories: Map<number, CategoryData>, language: Language): Product {
  const id = String(row.id)
  const photos: NonNullable<Product['photos']> = {}
  for (const photo of row.images) {
    const src = productImageUrl(photo.image)
    const color = row.variants.find(variant => variant.color_key === photo.color)?.color ?? photo.color
    if (src) (photos[color] ??= []).push(src)
  }
  if (row.review_average != null) demoRatings[id] = row.review_average
  else delete demoRatings[id]
  return {
    id, title: row.name, titleUz: language === 'uz' ? row.name : undefined,
    category: groupName(parentOf(row.category, categories)), categoryId: row.category,
    audience: row.audience ? audienceLabels[row.audience] : 'Женщинам',
    subcategory: categories.get(row.category)?.name ?? '',
    description: row.description, photos, image: productImageUrl(row.image), chart: row.size_chart ?? undefined,
    variants: row.variants.map((variant) => ({
      id: String(variant.id), size: variant.size, color: variant.color, price: Number(variant.price),
      stock: variant.stock_qty, exactPrice: variant.price, colorKey: variant.color_key,
      previousPrice: variant.compare_at_price ? Number(variant.compare_at_price) : undefined,
    })),
  }
}

function scopeGroup(direction?: DirectionId) {
  return direction === 'footwear' ? 'Обувь' : direction === 'accessories' ? 'Аксессуары' : undefined
}

export function catalogQuery(scope: CatalogScope, state: CatalogState, page = 1) {
  const query = new URLSearchParams()
  const direction = getDirection(scope.direction)
  const category = direction?.categories.find(row => row.id === scope.categoryId)
  const audience = scope.audience ?? direction?.audience
  if (audience) query.set('audience', audienceValues[audience])
  const explicit = category?.children?.find(row => row.name === state.subcategory)?.id ?? category?.apiId
    ?? (scope.categoryId && /^\d+$/.test(scope.categoryId) ? Number(scope.categoryId) : undefined)
  const group = scope.category ?? category?.group ?? scopeGroup(scope.direction)
  const root = current && Array.from(current.categoryName.values()).find(row => row.parent === null && groupName(row) === group)
  if (!explicit && category?.children?.length) {
    category.children.forEach(child => query.append('categories', String(child.id)))
  } else if (explicit || root) query.set('category', String(explicit ?? root?.id))
  if (state.query) query.set('search', state.query)
  if (scope.collection ?? state.collection) query.set('collection', String(scope.collection ?? state.collection))
  for (const size of state.filters.sizes) query.append('sizes', size)
  for (const color of state.filters.colors) query.append('colors', color)
  if (state.filters.minPrice) query.set('min_price', state.filters.minPrice)
  if (state.filters.maxPrice) query.set('max_price', state.filters.maxPrice)
  if (state.filters.minRating) query.set('min_rating', String(state.filters.minRating))
  if (state.filters.inStock) query.set('availability', 'in_stock')
  if (state.filters.discounted) query.set('deals', 'true')
  query.set('ordering', { newest: 'newest', cheap: 'price', expensive: '-price', popular: '-popularity', rating: '-rating', discount: '-discount' }[state.sort])
  query.set('page', String(page))
  return query.toString()
}

export function useCatalogRequest(scope: CatalogScope, state: CatalogState, language: Language, active: boolean, page: number) {
  const params = catalogQuery(scope, state, page)
  const [retry, setRetry] = useState(0)
  const [result, setResult] = useState<{ key: string; items?: Product[]; count?: number; next?: boolean; previous?: boolean; error?: true }>()
  const key = language + '|' + params + '|' + retry
  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    productApi.list(language, params, controller.signal).then(data => {
      if (controller.signal.aborted) return
      const items = data.results.map(row => mapProduct(row, current?.categoryName ?? new Map(), language))
      setResult({ key, items, count: data.count, next: Boolean(data.next), previous: Boolean(data.previous) })
    }, () => { if (!controller.signal.aborted) setResult({ key, error: true }) })
    return () => controller.abort()
  }, [active, key, language, params])
  return { ...(result?.key === key ? result : {}), retry: () => setRetry(n => n + 1) }
}

export async function loadStore(language: Language, signal: AbortSignal) {
  const [data, options, first, metadata] = await Promise.all([
    storefrontRequest<StorefrontData>('storefront/?lang=' + language),
    storefrontRequest<Options>('catalog/options/?lang=' + language),
    productApi.list(language, 'page=1', signal),
    process.env.REACT_APP_LOCAL_LAB_ART === '1' && window.location.hostname === '127.0.0.1'
      ? fetch('/__lab-fixture.json', { signal }).then(response => response.ok ? response.json() as Promise<LocalFixture> : undefined)
      : Promise.resolve(undefined),
  ])
  if (process.env.REACT_APP_LOCAL_LAB_ART === '1') fixture = metadata
  const raw = [...first.results]
  for (let page = 2; page <= Math.min(Math.ceil(first.count / 20), 10); page += 1) {
    const more = await productApi.list(language, 'page=' + page, signal)
    raw.push(...more.results)
  }
  if (signal.aborted) return
  const categoryName = new Map(options.categories.map(row => [row.id, row]))
  const rows = raw.map(item => mapProduct(item, categoryName, language))
  known.clear()
  rows.forEach(item => known.set(item.id, item))
  current = { categoryName, data, rows, language }
  setInventory(rows)
  demoCollections.splice(0, demoCollections.length, ...data.collections.map(item => ({
    id: String(item.id), ru: item.title, uz: item.title, products: item.products.map(product => String(product.id)),
  })))
  configureCatalog({
    enabled: data.audiences ?? [],
    categories: options.categories.map(row => ({
      id: String(row.id), apiId: row.id, name: row.name, parent: row.parent, image: productImageUrl(row.image),
      group: groupName(parentOf(row.id, categoryName)),
    })),
  })
  if (process.env.REACT_APP_LOCAL_LAB_ART === '1' && metadata?.directions) {
    setStoreVariant(metadata.profile)
    configureLocalCatalog(metadata.directions.map(direction => {
      if (direction.image) directionBannerPhotos[direction.id] = { src: previewImage(direction.image) }
      return { ...direction, categories: direction.categories.map(category => ({
        ...category, image: category.image ? previewImage(category.image) : undefined,
      })) }
    }))
    for (const key of ['everyday', 'newest', 'category'] as const) {
      const image = metadata.banners[key]
      if (image) homeBannerPhotos[key] = { ...image, src: previewImage(image.src) }
    }
  }
  for (const row of options.categories) if (row.image) {
    const src = productImageUrl(row.image)
    if (src) categoryPhotos[row.name] = { src }
  }
  setStoreInfo(data.contacts, data.brand.tagline)
  const reviewProducts = rows.filter(row => demoRatings[row.id])
  if (reviewProducts.length) {
    const reviewed = await Promise.allSettled(
      (metadata ? reviewProducts : reviewProducts.slice(0, 3)).map(row => reviewsFor(row.id, language))
    )
    if (signal.aborted) return
    demoReviews.splice(0, demoReviews.length, ...reviewed.flatMap(result =>
      result.status === 'fulfilled' ? result.value : []
    ))
  } else demoReviews.splice(0)
  return data
}

export function storefront() { return current?.data }
export function inventoryAudiences(): Audience[] {
  return (current?.data.audiences ?? []).map(code => audienceLabels[code])
}

export function resolveScope(scope: CatalogScope, name: string): CatalogScope {
  if (!name || scope.categoryId) return scope
  const candidate = current && Array.from(current.categoryName.values()).find(row => row.name === name)
  return candidate ? { ...scope, categoryId: String(candidate.id) } : scope
}

export function favoritesProducts(items: ProductPreview[]): string[] {
  for (const row of items) {
    if (known.has(String(row.id))) continue
    const item = mapProduct({
      ...row, category: 0, description: '', currency: 'UZS', created_at: '',
      variants: row.variants ?? [], images: row.images ?? [],
    }, current?.categoryName ?? new Map(), current?.language ?? 'ru')
    if (!item.variants.length && row.price !== null) item.variants = [{ id: '', color: '', size: '', price: Number(row.price), stock: row.stock }]
    known.set(item.id, item)
  }
  setInventory(Array.from(known.values()))
  return items.map(item => String(item.id))
}

export function findProduct(id: string) { return known.get(id) }

export async function loadProduct(id: string, language: Language) {
  const row = await productApi.getById(Number(id), language)
  return mapProduct(row, current?.categoryName ?? new Map(), language)
}

export function publishProduct(item: Product) {
  known.set(item.id, item)
  setInventory(Array.from(known.values()))
}

export async function reviewsFor(id: string, language: Language) {
  const data = await storefrontRequest<{ results: Review[] }>('products/' + id + '/reviews/?lang=' + language)
  return data.results.map(review => ({ id, ru: review.text, uz: review.text, date: review.created_at, stars: review.rating, author: review.author }))
}

export function publishReviews(id: string, reviews: typeof demoReviews) {
  const next = demoReviews.filter(review => review.id !== id)
  demoReviews.splice(0, demoReviews.length, ...next, ...reviews)
}

const stages: Record<string, OrderStage> = {
  created: 'placed', awaiting: 'placed', confirmed: 'confirmed', preparing: 'packing',
  dispatched: 'in_delivery', delivered: 'received', cancelled: 'cancelled', refused: 'refused', failed: 'failed',
}
export function toOrder(order: ShopperOrder, events: { status: string; created_at: string }[] = []): CustomerOrder {
  const at = order.created_at ?? ''
  const stage = stages[order.status] ?? 'placed'
  const timeline = events.flatMap(event => stages[event.status] ? [{ stage: stages[event.status], at: event.created_at }] : [])
    .filter((event, index, list) => index === 0 || event.stage !== list[index - 1].stage)
  if (timeline.at(-1)?.stage !== stage) timeline.push({ stage, at })
  return {
    id: order.id, number: Object.keys(fixture?.orders ?? {}).find(key => fixture?.orders[key] === order.id) ?? order.number, at, events: timeline, fee: order.delivery_fee === null ? null : Number(order.delivery_fee),
    total: order.total === null ? null : Number(order.total), instructions: order.transfer_instructions,
    paymentStatus: { verified: 'paid', unpaid: order.payment_method === 'cash' ? 'due' : 'pending',
      refund_pending: 'refund_pending', refunded: 'refunded' }[order.payment_status] as CustomerOrder['paymentStatus'],
    draft: { name: '', phone: '', address: order.fulfillment === 'pickup' ? order.pickup_details : order.address,
      comment: '', method: order.fulfillment, payment: order.payment_method },
    lines: order.items.map((row, index) => {
      const item = known.get(String(row.product_id))
      const variant = { id: String(index), color: row.color, size: row.size, price: Number(row.price), stock: row.quantity }
      return {
        item: item ?? { id: row.product_id ? String(row.product_id) : '', title: row.name, category: 'Одежда',
          audience: 'Женщинам', description: '', subcategory: '', variants: [variant] },
        variant, quantity: row.quantity,
      }
    }),
  }
}

export function checkoutPayload(form: CheckoutDraft, lines: Line[], language: Language, options: CheckoutOptions) {
  const subtotal = lines.reduce((sum, line) => sum + priceToMinor(line.variant.exactPrice ?? String(line.variant.price)) * BigInt(line.quantity), BigInt(0))
  const amount = subtotal.toString().padStart(3, '0')
  return {
    customer_name: form.name.trim(), phone: form.phone.trim(), address: form.address.trim(), comment: form.comment.trim(),
    fulfillment: form.method, payment_method: form.payment, language,
    delivery_zone: form.method === 'delivery' && options.delivery?.fee != null ? options.delivery.zone : '',
    expected_subtotal: amount.slice(0, -2) + '.' + amount.slice(-2),
    expected_delivery_fee: form.method === 'pickup' ? '0.00' : options.delivery?.fee ?? null,
    items: lines.map(line => ({ variant_id: Number(line.variant.id), quantity: line.quantity })),
  }
}
