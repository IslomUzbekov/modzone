import { demoPopularity, demoRatings } from './product-preview'


export const audiences = ['Женщинам', 'Мужчинам', 'Детям'] as const
export const categories = ['Одежда', 'Обувь', 'Аксессуары'] as const
export type Audience = (typeof audiences)[number]
export type Category = (typeof categories)[number]
export type Scope = { audience?: Audience; category?: Category }
export type Variant = { id: string; color: string; size: string; price: number; stock: number; previousPrice?: number; colorKey?: string; exactPrice?: string }
export type Product = {
  id: string; title: string; brand?: string; audience: Audience; category: Category; subcategory: string
  description: string; variants: Variant[]
  titleUz?: string; descriptionUz?: string; photos?: Partial<Record<string, string[]>>; categoryId?: number; image?: string; hasOptions?: boolean; chart?: {columns: string[]; rows: string[][]}
}

export let products: Product[] = []
export function setInventory(items: Product[]) { products = items }
export function productTitle(item: Product | undefined, language: 'ru' | 'uz') {
  if (!item) return ''
  return language === 'uz' ? item.titleUz ?? item.title : item.title
}
export const unique = <T,>(values: T[]) => Array.from(new Set(values))
const priceNumber = new Intl.NumberFormat('ru-RU')
export const money = (amount: number, language: 'ru' | 'uz' = 'ru') =>
  priceNumber.format(amount) + (language === 'uz' ? '\u00a0so‘m' : '\u00a0сум')
export const variantName = (v: Variant) => [v.color, v.size].filter(Boolean).join(' · ') || 'Стандартный вариант'
export const scoped = (scope: Scope) => products.filter(p =>
  (!scope.audience || p.audience === scope.audience) && (!scope.category || p.category === scope.category),
)

export type Filters = {
  sizes: string[]; colors: string[]; minPrice: string; maxPrice: string
  inStock: boolean; minRating: number | null; discounted: boolean
}
export const emptyFilters: Filters = {
  sizes: [], colors: [], minPrice: '', maxPrice: '', inStock: false, minRating: null, discounted: false,
}
export const sorts = {
  newest: 'Сначала новые', cheap: 'Сначала дешевле', expensive: 'Сначала дороже',
  popular: 'По популярности', rating: 'По рейтингу', discount: 'По размеру скидки',
}
export type Sort = keyof typeof sorts
export type CatalogState = { query: string; subcategory: string; filters: Filters; sort: Sort; collection?: string }
export const initialCatalog: CatalogState = { query: '', subcategory: '', filters: emptyFilters, sort: 'newest' }

function discountOf(variant: Variant) {
  const previous = variant.previousPrice ?? 0
  return previous > variant.price ? (previous - variant.price) / previous : 0
}

const apparelSizeOrder = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', '5XL']
const sizeCollator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' })

function compareSizes(left: string, right: string) {
  const rank = (size: string) => {
    const index = apparelSizeOrder.indexOf(size.toUpperCase().replace(/^2XL$/, 'XXL'))
    return index === -1 ? apparelSizeOrder.length : index
  }
  return rank(left) - rank(right) || sizeCollator.compare(left, right)
}

export function catalogOptions(inventory: Product[], subcategory: string) {
  const items = subcategory ? inventory.filter(item => item.subcategory === subcategory) : inventory
  const variants = items.flatMap(item => item.variants)
  const rating = items.some(item => demoRatings[item.id] !== undefined)
  const discount = variants.some(variant => discountOf(variant) > 0)
  const availableSorts: Sort[] = ['newest', 'cheap', 'expensive']
  if (items.some(item => demoPopularity[item.id] !== undefined)) availableSorts.push('popular')
  if (rating) availableSorts.push('rating')
  if (discount) availableSorts.push('discount')
  return {
    items, sizes: unique(variants.map(variant => variant.size).filter(Boolean)).sort(compareSizes),
    colors: unique(variants.map(variant => variant.color).filter(Boolean)),
    hasVariants: variants.length > 0, rating, discount, availableSorts,
  }
}

export function supportedCatalogState(options: ReturnType<typeof catalogOptions>, state: CatalogState): CatalogState {
  const { filters } = state
  return {
    ...state,
    filters: {
      ...filters, sizes: (filters.sizes ?? []).filter(size => options.sizes.includes(size)),
      colors: (filters.colors ?? []).filter(color => options.colors.includes(color)),
      minPrice: options.hasVariants ? filters.minPrice ?? '' : '', maxPrice: options.hasVariants ? filters.maxPrice : '',
      inStock: options.hasVariants && filters.inStock,
      minRating: options.rating ? filters.minRating ?? null : null,
      discounted: options.discount && Boolean(filters.discounted),
    },
    sort: options.availableSorts.includes(state.sort) ? state.sort : 'newest',
  }
}

export function results(inventory: Product[], state: CatalogState) {
  const options = catalogOptions(inventory, state.subcategory)
  const { query, filters, sort } = supportedCatalogState(options, state)
  const normalize = (text: string) => text.toLowerCase().replace(/[‘’ʻʼ`]/g, "'").replace(/ё/g, 'е').normalize('NFC')
  const words = normalize(query).trim().split(/\s+/).filter(Boolean)
  return options.items.flatMap(item => {
    const text = normalize([item.title, item.description, productTitle(item, 'uz'), item.descriptionUz].filter(Boolean).join(' '))
    const rating = demoRatings[item.id]
    if (!words.every(word => text.includes(word)) ||
      (filters.minRating !== null && (rating === undefined || rating < filters.minRating))) return []
    const variants = item.variants.filter(variant =>
      (!filters.sizes.length || filters.sizes.includes(variant.size)) &&
      (!filters.colors.length || filters.colors.includes(variant.color)) &&
      (!filters.minPrice || variant.price >= Number(filters.minPrice)) &&
      (!filters.maxPrice || variant.price <= Number(filters.maxPrice)) &&
      (!filters.inStock || variant.stock > 0) &&
      (!filters.discounted || discountOf(variant) > 0),
    )
    if (!variants.length) return []
    return [{ item, variants, price: Math.min(...variants.map(variant => variant.price)),
      discount: Math.max(...variants.map(discountOf)) }]
  }).sort((a, b) => {
    switch (sort) {
      case 'cheap': return a.price - b.price
      case 'expensive': return b.price - a.price
      case 'popular': return (demoPopularity[b.item.id] ?? -1) - (demoPopularity[a.item.id] ?? -1)
      case 'rating': return (demoRatings[b.item.id] ?? -1) - (demoRatings[a.item.id] ?? -1)
      case 'discount': return b.discount - a.discount
      default: return 0
    }
  })
}

export type Cart = Record<string, number>
export type Line = { item: Product; variant: Variant; quantity: number }
export const cartLines = (cart: Cart) => products.flatMap(item => item.variants.flatMap(variant =>
  cart[variant.id] > 0 ? [{ item, variant, quantity: cart[variant.id] }] : [],
))
export const totalOf = (lines: Line[]) => lines.reduce((sum, line) => sum + line.variant.price * line.quantity, 0)
export function changeQuantity(cart: Cart, variant: Variant, delta: number): Cart {
  const quantity = Math.max(0, Math.min(variant.stock, (cart[variant.id] ?? 0) + delta))
  const next = { ...cart }
  if (quantity) next[variant.id] = quantity
  else delete next[variant.id]
  return next
}

export type CheckoutForm = { name: string; phone: string; method: 'pickup' | 'delivery'; address: string }
export type FormErrors = Partial<Record<'name' | 'phone' | 'address', string>>
export function validateCheckout(form: CheckoutForm): FormErrors {
  const errors: FormErrors = {}
  if (!form.name.trim()) errors.name = 'Укажите имя получателя.'
  if (!/^\+?[\d\s()-]+$/.test(form.phone.trim()) || !/^998\d{9}$/.test(form.phone.replace(/\D/g, ''))) {
    errors.phone = 'Введите номер в формате +998 90 123 45 67.'
  }
  if (form.method === 'delivery' && !form.address.trim()) errors.address = 'Укажите адрес доставки.'
  return errors
}
