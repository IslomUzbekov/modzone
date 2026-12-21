import { useId, useState } from 'react'
import type { ChangeEvent, FormEvent, ReactNode } from 'react'
import { HomeProductCard } from './home'
import { colorSwatches } from './product-preview'
import { useCommerceText } from './commerce-copy'
import { BloomIcon } from './bloom-icon'
import type { Panel, View } from './navigation'
import {
  allInDirection, catalogCategoriesDirection, catalogInventory, catalogLevel, catalogStartScope, enabledCategories, enabledDirections, getDirection,
} from './catalog-model'
import type { CatalogScope, DirectionId } from './catalog-model'
import { categories as productGroups, catalogOptions, emptyFilters, initialCatalog, results, sorts, supportedCatalogState, unique } from './shop'
import type { CatalogState, Filters, Product } from './shop'
import { ChoiceRadio, Drawer, Empty, ProductCard, SearchField } from './ui'
import { categoryDemoPhoto, directionBannerPhotos } from './demo-media'
import { CategoryCard } from './category-card'
import { demoStore } from './stage09-config'
import { PromoBanner } from './promo-banner'
import { homeCopy } from './home'
import './catalog.css'
import { useCatalogRequest } from './live-data'
import type { DemoImage } from './demo-media'

function DirectionBanner({ title, onOpen }: { title: string; onOpen: () => void }) {
  return <button type="button" className="catalog-direction-banner" onClick={onOpen}>
    <span className="catalog-direction-image" aria-hidden="true">Фото</span>
    <strong>{title}</strong>
  </button>
}

function CatalogToolbar({ value, filterCount, showProductTools, bloom, onChange, onSubmit, onAll, onPanel }: {
  value: string; filterCount: number; showProductTools: boolean; bloom: boolean; onChange: (value: string) => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onAll: () => void; onPanel: (panel: Panel) => void
}) {
  return <div className="catalog-toolbar">
    {showProductTools && <SearchField bloom={bloom} value={value} onChange={onChange} onSubmit={onSubmit} />}
    <div className={showProductTools ? "catalog-controls" : "catalog-controls catalog-controls-compact"}>
      <button type="button" className="chip" onClick={onAll}>{bloom ? <BloomIcon name="catalog" /> : <span aria-hidden="true">▦</span>} {showProductTools ? 'Все категории' : 'Все товары'}</button>
      <button type="button" className="chip" data-active={bloom && filterCount > 0 ? '' : undefined} onClick={() => onPanel('filters')}>
        {bloom ? <BloomIcon name="filters" /> : <span aria-hidden="true">☷</span>} Фильтры{filterCount > 0 ? ' · ' + filterCount : ''}
      </button>
      {showProductTools && <button type="button" className="chip" onClick={() => onPanel('sort')}>{bloom ? <BloomIcon name="sort" /> : <span aria-hidden="true">⇅</span>} Сортировка</button>}
    </div>
  </div>
}

export function CatalogListingFilter({ scope, state, onPanel }: {
  scope: CatalogScope; state: CatalogState; onPanel: (panel: Panel) => void
}) {
  const { t } = useCommerceText()
  const options = catalogOptions(catalogInventory(scope), state.subcategory)
  const effective = supportedCatalogState(options, state)
  const filterCount = filterGroups(options, effective.filters).filter(group => group.selected).length
  return <button type="button" className="icon-button" aria-haspopup="dialog" title={t('Фильтры')}
    aria-label={t('Фильтры') + (filterCount ? ' · ' + filterCount : '')}
    data-active={filterCount ? '' : undefined} onClick={() => onPanel('filters')}>
    <BloomIcon name="filters" />
  </button>
}

function CategoryGrid({ categories, onCategory }: {
  categories: ReturnType<typeof enabledCategories>; onCategory: (id: string) => void
}) {
  if (!categories.length) return <Empty title="Нет доступных категорий" />
  return <div className="catalog-category-grid">
    {categories.map(category => <CategoryCard key={category.id} title={category.name} onOpen={() => onCategory(category.id)} />)}
  </div>
}

type CatalogView = Extract<View, { page: 'catalog' }>
type DirectionTabsStyle = 'underline' | 'rounded'

function BloomCategories({ directionId, tabsStyle, onDirection, onList, value, onChange }: {
  directionId?: DirectionId; tabsStyle: DirectionTabsStyle; onDirection: (direction: DirectionId) => void
  onList: (scope: CatalogScope, state?: Partial<CatalogState>) => void
  value: string; onChange: (value: string) => void
}) {
  const { language, t } = useCommerceText()
  const words = homeCopy(language)
  const directions = enabledDirections()
  const direction = catalogCategoriesDirection(directionId)
  const scope = { direction: direction?.id }
  const promotionPhoto = direction && (directionBannerPhotos[direction.id] ?? (demoStore && direction.id === 'men'
    ? categoryDemoPhoto('men', 'outerwear') : demoStore && direction.id === 'accessories'
      ? categoryDemoPhoto(undefined, 'bags') : undefined))
  const cards: { name: string; scope: CatalogScope; image?: DemoImage }[] = direction
    ? visibleCategories(direction, true).map(category => ({
      name: category.name, scope: { ...scope, categoryId: category.id },
      image: category.image ? { src: category.image } : categoryDemoPhoto(direction.id, category.id),
    }))
    : productGroups.filter(category => catalogInventory({ category }).length > 0)
      .map(category => ({ name: category, scope: { category }, image: categoryDemoPhoto(undefined, category, category) }))
  const showAll = () => onList(scope, { query: '', subcategory: '', collection: undefined })

  return <>
    {directions.length > 1 && directions.some(item => item.audience) && (
      <div className="catalog-direction-tabs" data-tab-style={tabsStyle} role="group" aria-label={t("Направления каталога")}>
        {directions.map(item => <button type="button" key={item.id} aria-pressed={item.id === direction?.id}
          onClick={() => {
            if (item.id === direction?.id) return
            onChange('')
            onDirection(item.id)
          }}>{t(item.name)}</button>)}
      </div>
    )}
    <SearchField bloom label={words.search} submitLabel={words.searchSubmit} value={value} onChange={onChange} onSubmit={event => {
      event.preventDefault()
      onList(scope, { query: value.trim(), subcategory: '', collection: undefined })
    }} />
    {direction?.promotion && cards.length > 0 && (
      <PromoBanner variant="compact" title={t(direction.promotion)} image={promotionPhoto ?? (demoStore && direction?.id === 'footwear' ? categoryDemoPhoto(undefined, 'shoes') : undefined)}
        action={words.shop} onAction={() => onList(scope, { ...initialCatalog, sort: 'newest' })} />
    )}
    <div className="catalog-category-actions">
      <button type="button" className="text-button" onClick={showAll}>{t("Все товары")}</button>
    </div>
    {cards.length ? <div className="catalog-category-masonry" data-balanced={cards.length === 2 || undefined}>
      {[0, 1].map(column => <div className="catalog-category-column" key={column}>
        {cards.filter((_, index) => index % 2 === column).map(card => <CategoryCard editorial key={card.name}
          title={t(card.name)} image={card.image} photoLabel={words.photo}
          onOpen={() => onList(card.scope, { query: '', subcategory: '', collection: undefined })} />)}
      </div>)}
    </div> : <Empty title={t("Нет доступных категорий")} icon={<BloomIcon name="catalog" />} />}
  </>
}

export function Catalog({ view, state, onDirection, onList, onOpen, onPanel, bloom, favorites, onFavorite, tabsStyle = 'underline' }: {
  tabsStyle?: DirectionTabsStyle; bloom: boolean; favorites: string[]; onFavorite: (id: string) => void
  view: CatalogView; state: CatalogState; onDirection: (direction: DirectionId) => void
  onList: (scope: CatalogScope, state?: Partial<CatalogState>) => void
  onOpen: (product: Product, variantId: string) => void; onPanel: (panel: Panel) => void
}) {
  const { t, language } = useCommerceText()
  const [search, setSearch] = useState(state.query)
  const [page, setPage] = useState(1)
  const listing = useCatalogRequest(view.scope, state, language, Boolean(view.direct), page)
  if (bloom && !view.direct) return <BloomCategories directionId={view.scope.direction} tabsStyle={tabsStyle}
    onDirection={onDirection} onList={onList} value={search} onChange={setSearch} />

  const scope = !view.direct && !view.scope.direction ? { ...view.scope, ...catalogStartScope() } : view.scope
  const direction = getDirection(scope.direction)
  const categories = visibleCategories(direction, bloom)
  const level = catalogLevel(scope, view.direct)
  if (level === 'direction') {
    const directions = enabledDirections()
    return <section className="catalog-directions" aria-label="Направления каталога">
      {directions.length ? directions.map(item =>
        <DirectionBanner key={item.id} title={item.name} onOpen={() => onDirection(item.id)} />,
      ) : <Empty title="Нет доступных направлений" />}
    </section>
  }

  const inventory = catalogInventory(scope)
  const options = catalogOptions(inventory, state.subcategory)
  const effective = supportedCatalogState(options, state)
  const filterCount = filterGroups(options, effective.filters)
    .filter(group => group.selected).length
  const configuredCategory = categories.find(item => item.id === scope.categoryId)?.name
  const categoryName = configuredCategory ?? (state.subcategory || scope.category)
  function showAll() {
    setSearch('')
    onList(allInDirection(scope), { query: '', subcategory: '', collection: undefined })
  }
  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const query = search.trim()
    if (bloom) onList(scope, { query })
    else onList(allInDirection(scope), { query, subcategory: '', collection: undefined })
  }
  const toolbar = <CatalogToolbar bloom={bloom} value={search} filterCount={filterCount} showProductTools={level === "list"} onChange={setSearch}
    onSubmit={submitSearch} onAll={level === 'list' ? () => onPanel('categories') : showAll} onPanel={onPanel} />

  if (level === 'category') return <>
    {toolbar}
    <CategoryGrid categories={categories} onCategory={id => onList({ ...scope, categoryId: id }, { subcategory: '' })} />
  </>

  const result = (listing.items ?? []).flatMap(item => {
    const variant = item.variants.find(value => value.stock > 0) ?? item.variants[0]
    return variant ? [{ item, variants: item.variants, price: variant.price }] : []
  })
  const cards = result.map(({ item, variants, price }) => {
    const open = () => onOpen(item, variants.find(variant => variant.stock > 0)?.id ?? variants[0].id)
    if (!bloom) return <ProductCard key={item.id} item={item} price={price} onOpen={open} />
    const displayVariant = variants.find(variant => variant.price === price) ?? variants[0]
    const cardVariants = [displayVariant, ...variants.filter(variant => variant !== displayVariant)]
    return <HomeProductCard key={item.id} item={item} variants={cardVariants} language="ru" bloom
      favorite={favorites.includes(item.id)} onOpen={open} onFavorite={() => onFavorite(item.id)} />
  })
  return <>
    {bloom ? <div className="catalog-listing-toolbar">
      <div className="catalog-listing-search">
        <button type="button" className="icon-button" aria-label="Все категории" aria-haspopup="dialog"
          onClick={() => onPanel('categories')}><BloomIcon name="catalog" /></button>
        <SearchField bloom={bloom} label={homeCopy(language).search} submitLabel={homeCopy(language).searchSubmit} value={search} onChange={setSearch} onSubmit={submitSearch} />
      </div>
    </div> : toolbar}
    <div className="catalog-results-heading">
      {state.query && <h2>Результаты поиска</h2>}
      <div className="catalog-results-meta">
        <p className="muted" role="status">Товаров: {listing.count ?? 0}{state.query ? ' · «' + state.query + '»' : ''}</p>
        {bloom && <button type="button" aria-haspopup="dialog" onClick={() => onPanel('sort')}>
          {t('Сортировка')}
        </button>}
      </div>
    </div>
    {listing.error ? <Empty title={t('Не удалось загрузить товары')}><button className="button secondary" onClick={listing.retry}>{t('Повторить')}</button></Empty>
      : !listing.items ? <p role="status">{t('Загрузка')}</p> : cards.length ? <div className={bloom ? "product-grid catalog-product-grid" : "product-grid"}>
      {bloom ? [0, 1].map(column => <div key={column} className="catalog-product-column">
        {cards.filter((_, index) => index % 2 === column)}
      </div>) : cards}
    </div> : <Empty title={t("Товары не найдены")} lang={bloom ? language : undefined} icon={bloom ? <BloomIcon name="search" /> : undefined}>
      <p>{t(categoryName ? 'Попробуйте другие фильтры или посмотрите все категории.' : 'Измените запрос или сбросьте фильтры.')}</p>
      {(state.query || filterCount > 0) && <button type="button" className="button secondary" onClick={() => {
        setSearch('')
        onList(scope, { query: '', filters: emptyFilters })
      }}>{t("Сбросить поиск и фильтры")}</button>}
    </Empty>}
    {(listing.previous || listing.next) && <div className="commerce-buttons">
      {listing.previous && <button className="button secondary" onClick={() => setPage(page - 1)}>{t('Назад')}</button>}
      {listing.next && <button className="button secondary" onClick={() => setPage(page + 1)}>{t('Далее')}</button>}
    </div>}
  </>
}

const filterLabels = {
  sizes: 'Размер', colors: 'Цвет', price: 'Цена', inStock: 'Наличие', minRating: 'Рейтинг', discounted: 'Скидка',
}

const priceDigits = (value: string) => value.replace(/[^0-9]/g, '')
const groupPrice = (value: string) => value.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')

function CatalogPriceSlider({ prices, filters, onChange }: {
  prices: number[]; filters: Filters; onChange: (filters: Partial<Filters>) => void
}) {
  const lowestPrice = Math.min(...prices)
  const highestPrice = Math.max(...prices)
  if (lowestPrice >= highestPrice) return null

  const step = 1_000
  const roundDown = (price: number) => Math.floor(price / step) * step
  const roundUp = (price: number) => Math.ceil(price / step) * step
  const min = roundDown(lowestPrice)
  const max = roundUp(highestPrice)
  const clampPrice = (price: number) => Math.min(max, Math.max(min, price))
  const low = clampPrice(filters.minPrice ? Number(filters.minPrice) : min)
  const high = clampPrice(filters.maxPrice ? Number(filters.maxPrice) : max)
  const start = Math.min(low, high)
  const end = Math.max(low, high)
  const toTick = (price: number) => Math.round(price / step) * step
  const percent = (price: number) => (price - min) / (max - min) * 100 + '%'
  const track = 'linear-gradient(to right, var(--ds-outline) ' + percent(toTick(start)) +
    ', var(--ds-action) ' + percent(toTick(start)) + ' ' + percent(toTick(end)) + ', var(--ds-outline) ' + percent(toTick(end)) + ')'

  return <div className="catalog-price-slider">
    <div className="catalog-price-track" aria-hidden="true" style={{ background: track }} />
    <input type="range" aria-label="Минимальная цена, сум" min={min} max={max} step={step} value={toTick(start)} aria-valuetext={groupPrice(String(toTick(start))) + ' сум'}
      onChange={event => onChange({ minPrice: String(Math.min(Number(event.target.value), roundDown(end))) })} />
    <input type="range" aria-label="Максимальная цена, сум" min={min} max={max} step={step} value={toTick(end)} aria-valuetext={groupPrice(String(toTick(end))) + ' сум'}
      onChange={event => onChange({ maxPrice: String(Math.max(Number(event.target.value), roundUp(start))) })} />
  </div>
}

export function CatalogPanel({ panel, scope, state, onApply, onClose, bloom = false }: {
  bloom?: boolean
  panel: 'filters' | 'sort'; scope: CatalogScope; state: CatalogState; onApply: (state: CatalogState) => void; onClose: () => void
}) {
  const inventory = catalogInventory(scope)
  const options = catalogOptions(inventory, state.subcategory)
  const [draft, setDraft] = useState(() => supportedCatalogState(options, state))
  const [colorHint, setColorHint] = useState<string>()
  const [selectedGroup, setGroup] = useState<keyof typeof filterLabels>()
  const { filters } = draft
  const activeGroups = filterGroups(options, filters)
  const prices = options.items.flatMap(item => item.variants.map(variant => variant.price))
  const group = selectedGroup ?? activeGroups[0]?.key
  const title = panel === 'filters' ? 'Фильтры' : 'Сортировка'
  const invalidRange = Boolean(filters.minPrice && filters.maxPrice && Number(filters.minPrice) > Number(filters.maxPrice))
  const count = results(inventory, draft).length

  function updateFilters(update: Partial<Filters>) {
    setDraft(current => ({ ...current, filters: { ...current.filters, ...update } }))
  }
  function changePrice(event: ChangeEvent<HTMLInputElement>, key: 'minPrice' | 'maxPrice') {
    const input = event.currentTarget
    if (!bloom) {
      updateFilters({ [key]: input.value })
      return
    }
    const digits = priceDigits(input.value)
    const digitsBeforeCaret = priceDigits(input.value.slice(0, input.selectionStart ?? input.value.length)).length
    updateFilters({ [key]: digits })
    requestAnimationFrame(() => {
      const formatted = groupPrice(digits)
      if (document.activeElement !== input || input.value !== formatted) return
      let caret = 0
      let counted = 0
      while (caret < formatted.length && counted < digitsBeforeCaret) {
        if (formatted.charAt(caret) !== ' ') counted += 1
        caret += 1
      }
      input.setSelectionRange(caret, caret)
    })
  }
  function toggleValue(key: 'sizes' | 'colors', value: string) {
    const values = filters[key]
    updateFilters({ [key]: values.includes(value) ? values.filter(item => item !== value) : [...values, value] })
  }

  function renderOptions(group: keyof typeof filterLabels) {
    if (bloom && group === 'sizes') return <div className="catalog-filter-choices"
      data-carousel={options.sizes.length > 5 || undefined} tabIndex={options.sizes.length > 5 ? 0 : undefined}
      role="group" aria-label={filterLabels.sizes}>
      {options.sizes.map(value => <button type="button" key={value} className="catalog-filter-size"
        aria-pressed={filters.sizes.includes(value)} onClick={() => toggleValue('sizes', value)}>{value}</button>)}
    </div>
    if (bloom && group === 'colors') return <>
      <div className="catalog-filter-colors" data-carousel={options.colors.length > 5 || undefined}
        tabIndex={options.colors.length > 5 ? 0 : undefined} role="group" aria-label={filterLabels.colors}>
        {options.colors.map(value => {
          const swatch = colorSwatches[value]
          const selected = filters.colors.includes(value)
          return <button type="button" className="catalog-filter-color" key={value}
            aria-label={value} title={value} aria-pressed={selected}
            onBlur={() => setColorHint(undefined)} onClick={() => {
              toggleValue('colors', value)
              setColorHint(value)
            }}>
            <span className="catalog-color-swatch" aria-hidden="true"
              style={{ background: swatch?.color ?? swatch?.gray ?? '#888',
                color: ['Белый', 'Песочный', 'Серый'].includes(value) ? '#252129' : '#fff' }}>
              {selected && <BloomIcon name="check" />}
            </span>
          </button>
        })}
      </div>
      {colorHint && <p className="catalog-color-hint" aria-hidden="true">{colorHint}</p>}
    </>
    return <>
    {(group === 'sizes' || group === 'colors') && options[group].map(value =>
      <label className="radio-row" key={value}><input type="checkbox" checked={filters[group].includes(value)}
        onChange={() => toggleValue(group, value)} />{value}</label>,
    )}
    {group === 'price' && <div className={bloom ? "catalog-filter-price" : "block"}>
      <label className="field">От, сум
        <input type={bloom ? 'text' : 'number'} min={bloom ? undefined : '0'} step={bloom ? undefined : '1'} inputMode="numeric"
          value={bloom ? groupPrice(filters.minPrice) : filters.minPrice} placeholder={bloom ? groupPrice(String(Math.min(...prices))) : undefined}
          aria-invalid={invalidRange} aria-describedby={invalidRange ? 'catalog-price-error' : undefined}
          onChange={event => changePrice(event, 'minPrice')} />
      </label>
      <label className="field">До, сум
        <input type={bloom ? 'text' : 'number'} min={bloom ? undefined : '0'} step={bloom ? undefined : '1'} inputMode="numeric"
          value={bloom ? groupPrice(filters.maxPrice) : filters.maxPrice} placeholder={bloom ? groupPrice(String(Math.max(...prices))) : undefined}
          aria-invalid={invalidRange} aria-describedby={invalidRange ? 'catalog-price-error' : undefined}
          onChange={event => changePrice(event, 'maxPrice')} />
      </label>
      {bloom && <CatalogPriceSlider prices={prices} filters={filters} onChange={updateFilters} />}
    </div>}
    {group === 'inStock' && <label className="radio-row"><input type="checkbox" checked={filters.inStock}
      onChange={event => updateFilters({ inStock: event.target.checked })} />В наличии</label>}
    {group === 'minRating' && [null, 4, 4.5, 4.8].map(value =>
      <label className="radio-row" key={value ?? 'any'}><ChoiceRadio bloom={bloom} name="rating" checked={filters.minRating === value}
        onChange={() => updateFilters({ minRating: value })} />
        {value === null ? 'Любой' : 'От ' + value.toLocaleString('ru-RU')}</label>,
    )}
    {group === 'discounted' && <label className="radio-row"><input type="checkbox" checked={filters.discounted}
      onChange={event => updateFilters({ discounted: event.target.checked })} />Только со скидкой</label>}
    </>
  }

  return <Drawer bloom={bloom} title={title} onClose={onClose}>
    <form className={bloom && panel === 'filters' ? 'drawer-form catalog-filter-form' : 'drawer-form'} onSubmit={event => {
      event.preventDefault()
      if (panel !== 'filters' || !invalidRange) onApply(draft)
    }}>
      <div className="drawer-content">
        {panel === 'sort' && options.availableSorts.map(value =>
          <label className="radio-row" key={value}>
            <ChoiceRadio bloom={bloom} name="sort" checked={draft.sort === value} onChange={() => setDraft({ ...draft, sort: value })} />
            {sorts[value]}
          </label>,
        )}
        {panel === 'filters' && bloom && (activeGroups.length ? <div className="catalog-filter-sections">
          {[...activeGroups.filter(({ key }) => key === 'price'), ...activeGroups.filter(({ key }) => key !== 'price')]
            .map(({ key }) => <fieldset key={key}>
              <legend>{key === 'price' ? 'Диапазон цен' : filterLabels[key]}</legend>
              <div className="filter-options">{renderOptions(key)}</div>
            </fieldset>)}
        </div> : <p className="muted">В этой категории пока нет доступных фильтров.</p>)}
        {panel === 'filters' && !bloom && (group ? <div className="filter-layout">
          <div className="filter-groups" role="group" aria-label="Группы фильтров">
            {activeGroups.map(({ key, selected }) => <button type="button" key={key}
              aria-pressed={group === key} onClick={() => setGroup(key)}>{filterLabels[key]}{selected ? ' ·' : ''}</button>)}
          </div>
          <div className="filter-options">{renderOptions(group)}</div>
        </div> : <p className="muted">В этой категории пока нет доступных фильтров.</p>)}
        {panel === 'filters' && invalidRange && <p id="catalog-price-error" className="field-error" role="alert">
          Минимальная цена должна быть меньше максимальной или равна ей.
        </p>}
      </div>
      <footer className="drawer-actions">
        {panel === 'filters' && activeGroups.length > 0 && <button type="button" className="button secondary"
          onClick={() => setDraft({ ...draft, filters: emptyFilters })}>Сбросить</button>}
        <button type="submit" className="button primary" disabled={panel === 'filters' && invalidRange}>
          {panel === 'sort' ? 'Применить' : 'Показать · ' + count}
        </button>
      </footer>
    </form>
  </Drawer>
}

function filterGroups(options: ReturnType<typeof catalogOptions>, filters: Filters) {
  const groups: { key: keyof typeof filterLabels; available: boolean; selected: boolean }[] = [
    { key: 'sizes', available: options.sizes.length > 0, selected: filters.sizes.length > 0 },
    { key: 'colors', available: options.colors.length > 0, selected: filters.colors.length > 0 },
    { key: 'price', available: options.hasVariants, selected: Boolean(filters.minPrice || filters.maxPrice) },
    { key: 'inStock', available: options.hasVariants, selected: filters.inStock },
    { key: 'minRating', available: options.rating, selected: filters.minRating !== null },
    { key: 'discounted', available: options.discount, selected: filters.discounted },
  ]
  return groups.filter(group => group.available)
}

function visibleCategories(direction: ReturnType<typeof getDirection>, bloom: boolean) {
  const categories = enabledCategories(direction)
  if (!direction || !bloom) return categories
  return categories.filter(category => catalogInventory({ direction: direction.id, categoryId: category.id }).length > 0)
}

function CatalogCategoryBranch({ name, childrenNames, active, onSelect, collapsible }: {
  name: string; childrenNames: string[]; active?: string; onSelect: (subcategory?: string) => void; collapsible: boolean
}) {
  const listId = useId()
  const [expanded, setExpanded] = useState(() => active !== undefined && childrenNames.includes(active))
  const canExpand = collapsible && childrenNames.length > 0
  const button = <button type="button" className="scope-button" aria-current={active === '' ? 'true' : undefined}
    onClick={() => onSelect()}>{name}</button>
  const descendants = childrenNames.map(child => <button type="button" className="scope-button catalog-subcategory" key={child}
    aria-current={active === child ? 'true' : undefined} onClick={() => onSelect(child)}>{child}</button>)

  return <div data-catalog-selected={(collapsible && active !== undefined) || undefined}>
    {canExpand ? <>
      <div className="catalog-category-branch">
        {button}
        <button type="button" className="icon-button catalog-category-expand" aria-controls={listId}
          aria-expanded={expanded} aria-label={(expanded ? 'Свернуть подкатегории: ' : 'Раскрыть подкатегории: ') + name}
          onClick={() => setExpanded(open => !open)}>
          <BloomIcon name="back" />
        </button>
      </div>
      <div id={listId} className="catalog-category-children" hidden={!expanded}>{descendants}</div>
    </> : <>{button}{descendants}</>}
  </div>
}

function CatalogDirectionBranch({ name, current, selected, children, onSelect }: {
  name: string; current: boolean; selected: boolean; children: ReactNode; onSelect: () => void
}) {
  const listId = useId()
  const [expanded, setExpanded] = useState(selected)
  const { t } = useCommerceText()
  return <section className="block">
    <h3><button type="button" className="scope-button catalog-drawer-direction" data-selected={selected || undefined}
      aria-controls={listId} aria-expanded={expanded} onClick={() => setExpanded(open => !open)}>
      <span className="catalog-direction-label">{t(name)}</span>
      <BloomIcon name="back" />
    </button></h3>
    <div id={listId} className="catalog-category-children" hidden={!expanded}>
      <button type="button" className="scope-button" aria-current={current ? 'true' : undefined} onClick={onSelect}>
        {t('Все товары')}
      </button>
      {children}
    </div>
  </section>
}

export function CatalogCategoryDrawer({ scope, state, onSelect, onClose, bloom }: {
  bloom: boolean
  scope: CatalogScope; state: CatalogState; onSelect: (scope: CatalogScope, subcategory?: string) => void
  onClose: () => void
}) {
  const direction = getDirection(scope.direction)
  const sections = bloom || !direction ? enabledDirections() : [direction]
  const isDirectionRoot = !scope.categoryId && !scope.category && !scope.audience && !scope.collection && !state.subcategory
  const allSelected = bloom ? isDirectionRoot && !direction : !scope.categoryId && !scope.category && !state.subcategory
  return <Drawer bloom={bloom} title="Все категории" onClose={onClose} side={bloom ? "left" : "right"}>
    <div className="drawer-content catalog-drawer-list">
      <button type="button" className="scope-button" aria-current={allSelected ? 'true' : undefined}
        onClick={() => onSelect(bloom ? {} : allInDirection(scope))}>Все товары</button>
      {sections.map(section => {
        const categories = visibleCategories(section, bloom).map(category => {
          const target = { direction: section.id, categoryId: category.id }
          const directMatch = scope.direction === section.id && scope.categoryId === category.id
          const fromShortcut = bloom && !scope.categoryId && Boolean(state.subcategory) &&
            (!scope.direction || scope.direction === section.id) && category.group === scope.category &&
            (category.name === state.subcategory || catalogInventory(target).some(item => item.subcategory === state.subcategory))
          const selected = directMatch || fromShortcut
          const configured = bloom ? [] : category.matches ?? []
          const subcategories = unique([...configured, ...(category.children ?? []).map(child => child.name), ...catalogInventory(target).map(item => item.subcategory)])
            .filter(name => name && name !== category.name)
          return <CatalogCategoryBranch key={category.id} name={category.name} childrenNames={subcategories}
            active={selected ? state.subcategory === category.name ? '' : state.subcategory : undefined} collapsible={bloom}
            onSelect={name => onSelect(target, name)} />
        })
        if (bloom) return <CatalogDirectionBranch key={section.id} name={section.name}
          current={isDirectionRoot && direction?.id === section.id} selected={direction?.id === section.id}
          onSelect={() => onSelect({ direction: section.id })}>{categories}</CatalogDirectionBranch>
        return <section className="block" key={section.id}>
          {!direction && <h3>{section.name}</h3>}
          {categories}
        </section>
      })}
    </div>
  </Drawer>
}
