import { emptyFilters, initialCatalog, results, scoped } from './shop'
import { demoStore, footwearBranches, stage09CategoryBranches } from './stage09-config'
import type { Audience, CatalogState, Category, Product, Scope, Variant } from './shop'

export type DirectionId = 'men' | 'women' | 'kids' | 'accessories' | 'footwear'
export type CatalogScope = Scope & { direction?: DirectionId; categoryId?: string; collection?: CatalogState['collection'] }
type CategoryConfig = { id: string; apiId?: number; children?: { id: number; name: string }[]; name: string; group?: Category; matches?: string[]; enabled?: boolean; image?: string }
export type DirectionConfig = { id: DirectionId; name: string; enabled: boolean; audience?: Audience; categories: CategoryConfig[]; promotion?: string }

const category = (id: string, name: string, group: Category = 'Одежда', matches = [name]): CategoryConfig =>
  ({ id, name, group, matches: demoStore ? Array.from(new Set([...matches, ...(stage09CategoryBranches[id] ?? [])])) : matches })
const shoes: CategoryConfig = { id: 'shoes', name: 'Обувь', group: 'Обувь' }
const trousers = category('trousers', 'Брюки')
const jeans = category('jeans', 'Джинсы')
const suits = category('suits', 'Костюмы')
const outerwear = category('outerwear', 'Верхняя одежда')
const dresses = category('dresses', 'Платья')
const shirts = category('shirts', 'Рубашки')

const baselineCatalog: DirectionConfig[] = [
  { id: 'men', name: 'Мужчинам', audience: 'Мужчинам', enabled: true, categories: [
    category('tees', 'Футболки и поло', 'Одежда', ['Футболки', 'Поло']), shirts, trousers, jeans,
    category('hoodies', 'Свитшоты и худи', 'Одежда', ['Толстовки', 'Свитшоты', 'Худи']), outerwear, suits, shoes,
    category('knitwear', 'Джемперы и кардиганы'), category('sportswear', 'Спортивная одежда'),
    category('shorts', 'Шорты'), category('loungewear', 'Домашняя одежда'),
  ] },
  { id: 'women', name: 'Женщинам', audience: 'Женщинам', enabled: true, promotion: 'Новинки', categories: [
    category('shirts', 'Блузки и рубашки', 'Одежда', ['Блузки', 'Рубашки']), dresses, category('skirts', 'Юбки'),
    trousers, jeans, suits, outerwear, shoes, category('tees', 'Футболки'),
    ...(demoStore ? [category('hoodies', 'Свитшоты и худи')] : []),
    category('knitwear', 'Джемперы и кардиганы'), category('tops', 'Топы'), category('sportswear', 'Спортивная одежда'),
  ] },
  { id: 'kids', name: 'Детям', audience: 'Детям', enabled: true, categories: [
    category('tees', 'Футболки'), shirts, dresses, trousers, category('sets', 'Комплекты'),
    category('sportswear', 'Спортивная одежда'), outerwear, shoes, jeans,
    category('hoodies', 'Свитшоты и худи', 'Одежда', ['Толстовки', 'Свитшоты', 'Худи']),
  ] },
  { id: 'accessories', name: 'Аксессуары', enabled: true, categories: [
    category('bags', 'Сумки', 'Аксессуары'), category('backpacks', 'Рюкзаки', 'Аксессуары'),
    category('belts', 'Ремни', 'Аксессуары'), category('glasses', 'Очки', 'Аксессуары'),
    category('hats', 'Головные уборы', 'Аксессуары'), category('jewelry', 'Украшения', 'Аксессуары'),
    category('wallets', 'Кошельки', 'Аксессуары'), category('scarves', 'Шарфы', 'Аксессуары'),
  ] },
]

const storeDirection = demoStore === 'footwear' ? {
  id: 'footwear' as const, name: 'Обувь', enabled: true, categories: footwearBranches, promotion: 'Новинки',
} : undefined
export let storeCatalog: DirectionConfig[] = storeDirection ? [storeDirection] : baselineCatalog.map(direction => ({
  ...direction,
  enabled: !demoStore || demoStore === 'multi' || direction.id === demoStore,
  promotion: demoStore ? 'Новинки' : direction.promotion,
}))

export function configureCatalog(config: {
  enabled: ('women' | 'men' | 'children')[];
  categories: (CategoryConfig & { parent: number | null })[];
}) {
  const { categories, enabled } = config
  const options = [
    ...baselineCatalog.filter(direction => direction.audience),
    { id: 'footwear' as const, name: 'Обувь', enabled: true, categories: [] },
    { id: 'accessories' as const, name: 'Аксессуары', enabled: true, categories: [] },
  ]
  storeCatalog = options.flatMap(direction => {
    const browsing = direction.id === 'footwear' ? 'Обувь' : direction.id === 'accessories' ? 'Аксессуары' : 'Одежда'
    const code = direction.id === 'kids' ? 'children' : direction.id
    if (direction.audience && enabled.length && !enabled.some(value => value === code)) return []
    const primary = categories.filter(row => row.group === browsing)
    const roots = primary.filter(row => row.parent === null)
    const cards = primary.filter(row => row.parent !== null && roots.some(root => root.apiId === row.parent))
    const visible = (cards.length ? cards : roots).map(row => ({
      ...row, children: primary.flatMap(child => child.parent === row.apiId && child.apiId
        ? [{ id: child.apiId, name: child.name }] : []),
    }))
    return visible.length ? [{ ...direction, categories: visible, enabled: true }] : []
  })
}
export function configureLocalCatalog(directions: DirectionConfig[]) {
  storeCatalog = directions
}
export const enabledDirections = (config = storeCatalog) => config.filter(direction => direction.enabled)
export const enabledCategories = (direction?: DirectionConfig) => direction?.categories.filter(item => item.enabled !== false) ?? []
export const getDirection = (id?: DirectionId, config = storeCatalog) => enabledDirections(config).find(direction => direction.id === id)
export const catalogStartScope = (config = storeCatalog): CatalogScope => {
  const directions = enabledDirections(config)
  return directions.length === 1 ? { direction: directions[0].id } : {}
}
export function catalogCategoriesDirection(id?: DirectionId, config = storeCatalog) {
  const directions = enabledDirections(config)
  if (directions.length > 1 && !directions.some(direction => direction.audience)) return undefined
  return directions.find(direction => direction.id === id) ?? directions[0]
}
export function catalogScopeKey(scope: CatalogScope) {
  return JSON.stringify([scope.direction, scope.categoryId, scope.audience, scope.category, scope.collection])
}
export function catalogLevel(scope: CatalogScope, direct = false, config = storeCatalog) {
  if (direct) return 'list'
  return getDirection(scope.direction, config) || catalogStartScope(config).direction ? 'category' : 'direction'
}
export function homeCatalogScope(scope: Scope): CatalogScope {
  const direction = demoStore === 'footwear' ? getDirection('footwear') : scope.category === 'Аксессуары' ? getDirection('accessories') :
    enabledDirections().find(item => item.audience && item.audience === scope.audience)
  return { ...scope, direction: direction?.id }
}
export function allInDirection(scope: CatalogScope): CatalogScope {
  return scope.direction ? { direction: scope.direction } : {}
}
export function catalogInventory(scope: CatalogScope) {
  const direction = getDirection(scope.direction)
  const configCategory = enabledCategories(direction).find(item => item.id === scope.categoryId)
  if ((scope.direction && !direction) || (scope.categoryId && !configCategory)) return []
  return scoped(scope).filter(item => {
    if (direction?.id === 'footwear' && item.category !== 'Обувь') return false
    if (direction?.id === 'accessories' && item.category !== 'Аксессуары') return false
    if (direction?.audience && !scope.audience && (item.audience !== direction.audience || item.category === 'Аксессуары')) return false
    if (configCategory?.group && item.category !== configCategory.group) return false
    if (configCategory?.matches && !configCategory.children?.length) return configCategory.matches.includes(item.subcategory)
    if (configCategory && !configCategory.matches && configCategory.apiId == null) return true
    return !configCategory || item.categoryId === configCategory.apiId ||
      configCategory.children?.some(child => child.id === item.categoryId)
  })
}


export function similarCatalog(item: Product, variant?: Variant): { scope: CatalogScope; state: CatalogState } {
  const audienceScope = homeCatalogScope({ audience: item.audience, category: item.category })
  const scope = catalogInventory(audienceScope).some(product => product.id !== item.id) ?
    audienceScope : homeCatalogScope({ category: item.category })
  const inventory = catalogInventory(scope)
  const state = { ...initialCatalog }
  const tighterState = {
    ...state,
    filters: {
      ...emptyFilters,
      sizes: variant?.size ? [variant.size] : [],
      colors: variant?.color ? [variant.color] : [],
    },
  }
  const hasOtherProduct = results(inventory, tighterState).some(result => result.item.id !== item.id)
  return { scope, state: hasOtherProduct ? tighterState : state }
}

export function catalogHeader(scope: CatalogScope, subcategory: string, direct = false) {
  if (catalogLevel(scope, direct) === 'direction') return { title: 'Modzone', brand: true }
  const direction = getDirection(scope.direction ?? catalogStartScope().direction)
  const category = enabledCategories(direction).find(item => item.id === scope.categoryId)
  const title = direct ? (subcategory || category?.name || scope.category || direction?.name || scope.audience || 'Товары')
    : direction?.name || scope.audience || 'Каталог'
  return { title, brand: false }
}
