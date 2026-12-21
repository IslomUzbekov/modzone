import { FormEvent, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Icon from '../components/Icon'
import StoreDialog from '../components/StoreDialog'
import { colorSwatch, localizedColor, productImageUrl } from '../utils/productDisplay'
import ProductList from '../components/ProductList'
import { useStorefront } from '../contexts/StorefrontContext'
import { useLanguage } from '../contexts/LanguageContext'
import { productApi, PaginatedResponse } from '../api/productApi'
import { Product } from '../types/product'
import './Discovery.css'

interface Options {
    categories: { id: number; name: string; parent: number | null; slug?: string; image?: string | null }[]
    audiences?: Partial<Record<"women" | "men" | "children", string | null>>
    direct_categories?: number[]
    price_max?: number | string | null
    collections: { id: number; title: string }[]
    colors: { value: string; label: string }[]
    sizes: string[]
    popularity?: boolean
}

const emptyOptions: Options = { categories: [], collections: [], colors: [], sizes: [] }
const filterNames = ['collection', 'color', 'size', 'min_price', 'max_price', 'availability', 'min_rating', 'deals'] as const

export default function CatalogPage() {
    const { language } = useLanguage()
    const { data: storefront } = useStorefront()
    const [focused, setFocused] = useState(false)
    const [recent, setRecent] = useState<string[]>(() => {
        try {
            const saved: unknown = JSON.parse(localStorage.getItem('modzone_recent_searches') ?? '[]')
            return Array.isArray(saved) ? saved.filter((term): term is string => typeof term === 'string').slice(0, 6) : []
        } catch { return [] }
    })
    const { id } = useParams()
    const [search] = useSearchParams()
    const navigate = useNavigate()
    const [panel, setPanel] = useState<'filters' | 'sort' | 'categories'>()
    const [rangeMax, setRangeMax] = useState<string>()
    const [attempt, setAttempt] = useState(0)
    const [options, setOptions] = useState<Options>(emptyOptions)
    const [optionsError, setOptionsError] = useState(false)
    const [optionsAttempt, setOptionsAttempt] = useState(0)
    const [state, setState] = useState<{ key: string; data?: PaginatedResponse<Product>; error?: boolean }>()
    const ru = language === 'ru'
    const path = new URLSearchParams(search)
    if (id) path.set('category', id)
    const audiences = (storefront?.audiences ?? []).filter(value => !options.audiences || value in options.audiences)
    const requestedAudience = path.get('audience')
    const audience = audiences.find((value) => value === requestedAudience) ?? (audiences.length === 1 ? audiences[0] : '')
    if (!audience) path.delete('audience')
    if (audience) path.set('audience', audience)
    const mains = options.categories.filter(category => category.parent === null).flatMap(category => {
        if (category.slug !== 'modzone-demo-extras' || options.direct_categories?.includes(category.id)) return [category]
        const children = options.categories.filter(child => child.parent === category.id)
        return children.length ? children : [category]
    })
    const showAudiences = !audience && audiences.length > 1 && !id && !search.toString() && !focused
    const showCategories = !showAudiences && !path.has('category') && mains.length > 1 &&
        (path.get('browse') === 'categories' || (!search.has('search') && !search.has('collection')
            && !search.has('ordering') && !filterNames.some(name => search.has(name)) && !search.has('page') && !path.has('browse') && !focused))
    const navigationOnly = showAudiences || showCategories
    if (!navigationOnly && mains.length === 1 && !path.has('category') && !search.has('collection') && path.get('browse') !== 'all') {
        path.delete('browse')
        path.set('category', String(mains[0].id))
    }
    const searchTerm = path.get('search') ?? ''
    const [draft, setDraft] = useState(searchTerm)
    const mainById = new Map(mains.map(category => [category.id, category]))
    const parents = new Map(options.categories.map(category => [category.id, category.parent]))
    const mainOf = (categoryId: number | undefined) => {
        const visited = new Set<number>()
        while (categoryId !== undefined && !visited.has(categoryId)) {
            const item = mainById.get(categoryId)
            if (item) return item
            visited.add(categoryId)
            categoryId = parents.get(categoryId) ?? undefined
        }
        return undefined
    }
    if (!path.has('ordering')) path.set('ordering', 'newest')
    const apiParams = new URLSearchParams(path)
    apiParams.delete('browse')
    const query = apiParams.toString()
    const key = [language, query, attempt].join('|')
    const data = state?.key === key ? state.data : undefined
    const error = state?.key === key && state.error
    const selectedCategory = options.categories.find((category) => String(category.id) === path.get('category'))
    const currentMain = mainOf(selectedCategory?.id)
    const subcategories = currentMain ? options.categories.filter(category => category.id !== currentMain.id && mainOf(category.id)?.id === currentMain.id) : []
    const collection = options.collections.find((item) => String(item.id) === path.get('collection'))
    const heading = selectedCategory?.name ?? (ru ? 'Каталог товаров' : 'Mahsulotlar katalogi')
    const contextName = collection?.title ?? (path.get('deals') === 'true' ? (ru ? 'Скидки' : 'Chegirmalar') : undefined)

    useEffect(() => {
        const controller = new AbortController()
        async function loadOptions() {
            setOptionsError(false)
            try {
                const response = await fetch('/api/catalog/options/?' + new URLSearchParams({ lang: language, audience }), { signal: controller.signal })
                if (!response.ok) throw new Error('Filters unavailable')
                const result: Options = await response.json()
                if (!controller.signal.aborted) setOptions(result)
            } catch {
                if (!controller.signal.aborted) setOptionsError(true)
            }
        }
        void loadOptions()
        return () => controller.abort()
    }, [language, optionsAttempt, audience])

    useEffect(() => {
        if (navigationOnly) return
        const controller = new AbortController()
        productApi.list(language, query, controller.signal).then(
            (result) => { if (!controller.signal.aborted) setState({ key, data: result }) },
            () => { if (!controller.signal.aborted) setState({ key, error: true }) },
        )
        return () => controller.abort()
    }, [language, query, key, navigationOnly])

    function apply(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        const fields = new FormData(event.currentTarget)
        const params = new URLSearchParams(query)
        filterNames.forEach((name) => {
            const value = String(fields.get(name) ?? '').trim()
            if (value) params.set(name, value)
            else params.delete(name)
        })
        const subcategory = fields.get('subcategory')
        if (subcategory) params.set('category', String(subcategory))
        update(params)
    }

    function update(params: URLSearchParams) {
        params.delete('page')
        setPanel(undefined)
        setRangeMax(undefined)
        navigate({ pathname: '/catalog', search: params.toString() })
    }

    function pageLink(number: number) {
        const params = new URLSearchParams(query)
        params.set('page', String(number))
        return '/catalog?' + params.toString()
    }

    const page = Number(path.get('page') || 1)
    const defaultValue = (name: string) => path.get(name) ?? ''
    const active = filterNames.filter((name) => path.has(name))
    const categoryTitle = ru ? 'Категории' : 'Kategoriyalar'
    const subcategoryTitle = ru ? 'Подкатегории' : 'Ichki kategoriyalar'
    const allProducts = ru ? 'Все товары' : 'Barcha mahsulotlar'
    const openedCategory = defaultValue('category')
    const filtersTitle = ru ? 'Фильтры' : 'Filtrlar'
    const sortTitle = ru ? 'Сортировка' : 'Saralash'
    const closeLabel = ru ? 'Закрыть панель' : 'Panelni yopish'
    const sortOptions = [
        ['newest', ru ? 'Сначала новые' : 'Avval yangilari'],
        ['price', ru ? 'Дешевле' : 'Arzonroq'],
        ['-price', ru ? 'Дороже' : 'Qimmatroq'],
        ['-rating', ru ? 'По рейтингу' : 'Reyting bo‘yicha'],
        ['-reviews', ru ? 'По количеству отзывов' : 'Sharhlar soni bo‘yicha'],
        ['-discount', ru ? 'Сначала с большей скидкой' : 'Kattaroq chegirmalar avval'],
        ...(options.popularity ? [['-popularity', ru ? 'По популярности' : 'Ommabopligi bo‘yicha']] : []),
    ]
    const activeLabels = {
        collection: collection?.title ?? defaultValue('collection'),
        color: localizedColor(options.colors.find(({ value }) => value === defaultValue('color'))?.label
            ?? defaultValue('color'), language, defaultValue('color')),
        size: defaultValue('size'),
        min_price: (ru ? 'От ' : 'Dan ') + defaultValue('min_price') + ' UZS',
        max_price: (ru ? 'До ' : 'Gacha ') + defaultValue('max_price') + ' UZS',
        availability: path.get('availability') === 'in_stock' ? (ru ? 'В наличии' : 'Sotuvda bor')
            : (ru ? 'Нет в наличии' : 'Sotuvda yo‘q'),
        min_rating: '★ ' + defaultValue('min_rating') + '+',
        deals: ru ? 'Со скидкой' : 'Chegirmali',
    }
    function selectCategory(id: number) {
        path.delete('browse')
        path.set('category', String(id))
        update(path)
    }

    const audienceLabels = {
        women: ru ? 'Женщины' : 'Ayollar', men: ru ? 'Мужчины' : 'Erkaklar', children: ru ? 'Дети' : 'Bolalar',
    }

    useEffect(() => { setDraft(searchTerm) }, [searchTerm])
    useEffect(() => {
        const closeSearch = () => setFocused(false)
        document.addEventListener('modzone:search-back', closeSearch)
        return () => document.removeEventListener('modzone:search-back', closeSearch)
    }, [])
    useEffect(() => {
        if (!focused || draft.trim() === searchTerm) return
        const timer = window.setTimeout(() => {
            const params = new URLSearchParams(query)
            params.delete('page')
            if (draft.trim()) params.set('search', draft.trim())
            else params.delete('search')
            navigate({ pathname: '/catalog', search: params.toString() }, { replace: true })
        }, 330)
        return () => window.clearTimeout(timer)
    }, [draft, searchTerm, focused, navigate, query])

    function saveRecent(terms: string[]) {
        setRecent(terms)
        try { localStorage.setItem('modzone_recent_searches', JSON.stringify(terms)) } catch { /* storage unavailable */ }
    }

    function setSearchTerm(term: string) {
        setDraft(term)
        setFocused(false)
        if (term.trim()) {
            path.set('search', term.trim())
            saveRecent([term.trim(), ...recent.filter(value => value !== term.trim())].slice(0, 6))
        } else path.delete('search')
        update(path)
    }

    function photoTile(label: string, image: string | null | undefined, action: () => void) {
        return <button key={label} className="catalog-tile" type="button" onClick={action}>
            {image && <img src={productImageUrl(image)} alt="" loading="lazy" />}
            <span>{label}<Icon name="right" size={17} /></span>
        </button>
    }

    return (
        <main className="store-frame catalog-page">
            <header className="catalog-heading">
                <h1 className="store-heading">{heading}</h1>
                {contextName && <p>{contextName}</p>}
            </header>
            {audience && audiences.length > 1 && <Link className="store-text-action catalog-scope" to="/catalog">
                {audienceLabels[audience as keyof typeof audienceLabels]} <Icon name="down" size={15} />
            </Link>}
            <form className="catalog-search" role="search" onSubmit={(event) => {
                event.preventDefault()
                setSearchTerm(draft)
            }}>
                <button type="submit" className="store-icon-button catalog-search__submit"
                    aria-label={ru ? 'Найти' : 'Qidirish'}><Icon name="search" size={19} /></button>
                <input name="search" type="search" maxLength={120}
                    aria-label={ru ? 'Поиск по каталогу' : 'Katalog bo‘yicha qidiruv'}
                    placeholder={ru ? 'Поиск товаров…' : 'Mahsulotlarni qidirish…'} value={draft} onFocus={() => setFocused(true)} onChange={event => setDraft(event.target.value)} onKeyDown={event => {
                        if (event.key === 'Escape') { setFocused(false); event.currentTarget.blur() }
                    }} />
                {(draft || focused) && <button type="button" className="store-icon-button" onClick={() => setSearchTerm('')}
                    aria-label={ru ? 'Очистить поиск' : 'Qidiruvni tozalash'}><Icon name="close" size={17} /></button>}
            </form>
            {focused && !draft && <section className="catalog-search-suggestions">
                {!!recent.length && <><div className="home-section__heading">
                    <h2>{ru ? 'Недавние запросы' : 'So‘nggi qidiruvlar'}</h2>
                    <button type="button" onClick={() => saveRecent([])}>{ru ? 'Очистить' : 'Tozalash'}</button>
                </div><div className="catalog-active">{recent.map(term => <button key={term} type="button" className="store-chip"
                    onClick={() => setSearchTerm(term)}>{term}</button>)}</div></>}
                {storefront?.sections.filter(section => section.kind === 'best').map(section => <div key={section.kind}>
                    <h2>{ru ? 'Популярное' : 'Ommabop'}</h2>
                    <ProductList products={section.products} language={language} layout="rail" />
                </div>)}
            </section>}
            {showAudiences && <nav className="catalog-tiles" aria-label={ru ? 'Аудитория' : 'Auditoriya'}>
                {audiences.map(value => photoTile(audienceLabels[value], options.audiences?.[value], () => {
                    path.set('audience', value)
                    path.set('browse', 'categories')
                    update(path)
                }))}
            </nav>}
            {showCategories && <nav className="catalog-tiles catalog-tiles--categories" aria-label={categoryTitle}>
                {mains.map(category => photoTile(category.name, category.image, () => selectCategory(category.id)))}
            </nav>}
            {optionsError && <p role="alert">{ru ? 'Категории недоступны' : 'Kategoriyalar yuklanmadi'}{' '}
                <button type="button" className="store-secondary" onClick={() => setOptionsAttempt((value) => value + 1)}>
                    {ru ? 'Повторить' : 'Qayta urinish'}
                </button></p>}
            {!navigationOnly && <>
            {currentMain && mains.length > 1 && <button type="button" className="store-text-action catalog-scope" onClick={() => {
                path.delete('category')
                path.set('browse', 'categories')
                update(path)
            }}>{categoryTitle}<Icon name="right" size={15} /></button>}
            <div className="catalog-controls">
                <div className="catalog-toolbar">
                    {!!subcategories.length && <button type="button" className="store-secondary catalog-tool" aria-haspopup="dialog"
                        onClick={() => setPanel('categories')}>{subcategoryTitle}</button>}
                    <button type="button" className="store-secondary catalog-tool" aria-haspopup="dialog"
                        aria-label={active.length ? filtersTitle + ' (' + active.length + ')' : filtersTitle}
                        onClick={(event) => { event.currentTarget.focus(); setRangeMax(defaultValue('max_price')); setPanel('filters') }}>
                        <Icon name="filters" size={18} />{filtersTitle}
                        {active.length > 0 && <span className="catalog-tool__count" aria-hidden="true">{active.length}</span>}
                    </button>
                    <button type="button" className="store-secondary catalog-tool" aria-haspopup="dialog"
                        onClick={(event) => { event.currentTarget.focus(); setPanel('sort') }}>
                        <Icon name="sort" size={18} />{sortTitle}
                        {defaultValue('ordering') !== 'newest' && <span className="catalog-tool__sort-active" aria-hidden="true" />}
                    </button>
                </div>
            </div>
            <div className="catalog-quick">
                <button type="button" className="store-chip" aria-pressed={path.get('deals') === 'true'} onClick={() => {
                    if (path.get('deals') === 'true') path.delete('deals')
                    else path.set('deals', 'true')
                    update(path)
                }}><Icon name="discount" size={15} />{ru ? 'Акции и скидки' : 'Aksiya va chegirmalar'}</button>
            </div>
            {(active.length > 0 || path.has('search')) && <div className="catalog-active">
                {[...(path.has('search') ? ['search' as const] : []), ...active].map((name) => {
                    const label = name === 'search' ? defaultValue('search') : activeLabels[name]
                    return <button type="button" key={name} className="store-chip" aria-label={(ru ? 'Убрать: ' : 'Olib tashlash: ') + label}
                        onClick={() => { path.delete(name); update(path) }}>{label}<Icon name="close" size={15} /></button>
                })}
            </div>}
            {data && <p className="catalog-count" role="status">{ru ? 'Найдено' : 'Topildi'}: {data.count}</p>}
            {panel === 'categories' && currentMain && <StoreDialog presentation="drawer" title={subcategoryTitle} closeLabel={closeLabel} onClose={() => setPanel(undefined)}>
                <div className="catalog-sort">
                    {[{ id: currentMain.id, name: allProducts }, ...subcategories].map(category =>
                        <button type="button" className="store-list-action" key={category.id} aria-pressed={openedCategory === String(category.id)}
                            onClick={() => selectCategory(category.id)}>
                            <span>{category.name}</span>{openedCategory === String(category.id) && <Icon name="check" size={17} />}
                        </button>)}
                </div>
            </StoreDialog>}
            {panel === 'sort' && <StoreDialog presentation="drawer" title={sortTitle} closeLabel={closeLabel} onClose={() => setPanel(undefined)}>
                <div className="catalog-sort">
                    {sortOptions.map(([value, label]) => <button type="button" key={value} className="store-list-action"
                        aria-pressed={value === defaultValue('ordering')} onClick={() => {
                            if (value) path.set('ordering', value)
                            else path.delete('ordering')
                            update(path)
                        }}><span>{label}</span>{value === defaultValue('ordering') && <Icon name="check" size={17} />}</button>)}
                </div>
            </StoreDialog>}
            {panel === 'filters' && <StoreDialog presentation="drawer" title={filtersTitle} closeLabel={closeLabel} onClose={() => setPanel(undefined)}>
                <form key={query} className="catalog-filters" onSubmit={apply}>
                    {optionsError && <p role="alert">
                        {ru ? 'Не удалось загрузить варианты фильтров' : 'Filtr variantlari yuklanmadi'}{' '}
                        <button type="button" onClick={() => setOptionsAttempt((value) => value + 1)}>
                            {ru ? 'Повторить' : 'Qayta urinish'}
                        </button>
                    </p>}
                    <div className="catalog-filters__grid">
                        {Boolean(options.collections.length) && <label>{ru ? 'Подборка' : 'To‘plam'}
                            <select name="collection" defaultValue={defaultValue('collection')}>
                                <option value="">{ru ? 'Все подборки' : 'Barcha to‘plamlar'}</option>
                                {options.collections.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
                            </select>
                        </label>}
                        <fieldset className="catalog-color-options"><legend>{ru ? 'Цвет' : 'Rang'}</legend>
                            {[{ value: '', label: ru ? 'Любой' : 'Barchasi' }, ...options.colors].map(({ value, label }) =>
                                <label key={value} className="store-chip">
                                    <input type="radio" name="color" value={value} defaultChecked={defaultValue('color') === value} />
                                    {colorSwatch(value) && <span className="catalog-color-dot" style={{ backgroundColor: colorSwatch(value) }} />}
                                    {localizedColor(label, language, value)}
                                </label>)}
                        </fieldset>
                        <label>{ru ? 'Размер' : 'O‘lcham'}
                            <select name="size" defaultValue={defaultValue('size')} key={options.sizes.length}>
                                <option value="">{ru ? 'Все размеры' : 'Barcha o‘lchamlar'}</option>
                                {defaultValue('size') && !options.sizes.includes(defaultValue('size')) && (
                                    <option value={defaultValue('size')}>{defaultValue('size')}</option>
                                )}
                                {options.sizes.map((size) => <option key={size} value={size}>{size}</option>)}
                            </select>
                        </label>
                        {!!subcategories.length && currentMain && <label>{subcategoryTitle}
                            <select name="subcategory" defaultValue={openedCategory}>
                                {[{ id: currentMain.id, name: allProducts }, ...subcategories].map(category =>
                                    <option key={category.id} value={category.id}>{category.name}</option>)}
                            </select>
                        </label>}
                        <label>{ru ? 'Наличие' : 'Mavjudligi'}
                            <select name="availability" defaultValue={defaultValue('availability')}>
                                <option value="">{ru ? 'Любое' : 'Barchasi'}</option>
                                <option value="in_stock">{ru ? 'В наличии' : 'Sotuvda bor'}</option>
                                <option value="out_of_stock">{ru ? 'Нет в наличии' : 'Sotuvda yo‘q'}</option>
                            </select>
                        </label>
                        <label>{ru ? 'Рейтинг' : 'Reyting'}
                            <select name="min_rating" defaultValue={defaultValue('min_rating')}>
                                <option value="">{ru ? 'Любой рейтинг' : 'Barcha baholar'}</option>
                                {[3, 4, 5].map(value => <option key={value} value={value}>★ {value}+</option>)}
                            </select>
                        </label>
                        <label>{ru ? 'Цена от, UZS' : 'Narx dan, UZS'}
                            <input type="number" name="min_price" min="0" max="99999999.99" step=".01" defaultValue={defaultValue('min_price')} />
                        </label>
                        <label>{ru ? 'Цена до, UZS' : 'Narx gacha, UZS'}
                            <input type="number" name="max_price" min="0" max="99999999.99" step=".01" value={rangeMax ?? defaultValue('max_price')}
                                onChange={event => setRangeMax(event.target.value)} />
                        </label>
                        {Number(options.price_max) > 0 && <label className="catalog-price-range">
                            {ru ? 'Верхняя граница цены' : 'Narxning yuqori chegarasi'}
                            <input type="range" min="0" max={Math.ceil(Number(options.price_max))} step="1"
                                value={rangeMax || Math.ceil(Number(options.price_max))}
                                onChange={event => setRangeMax(event.target.value)} />
                        </label>}
                        <label className="catalog-filters__check">
                            <input type="checkbox" name="deals" value="true" defaultChecked={defaultValue('deals') === 'true'} />
                            {ru ? 'Со скидкой' : 'Chegirmali'}
                        </label>
                    </div>
                    <div className="catalog-filter-actions">
                        <button className="store-secondary" type="button" onClick={() => {
                            filterNames.forEach((name) => path.delete(name))
                            update(path)
                        }}>{ru ? 'Сбросить' : 'Tozalash'}</button>
                        <button className="store-action" type="submit">{ru ? 'Применить' : 'Qo‘llash'}</button>
                    </div>
                </form>
            </StoreDialog>}

            {error ? <div className="store-state" role="alert">
                <p>{ru ? 'Не удалось загрузить товары. Проверьте фильтры или повторите поиск.' : 'Mahsulotlar yuklanmadi. Filtrlarni tekshiring yoki qayta izlang.'}</p>
                <button className="store-action" type="button" onClick={() => setAttempt((value) => value + 1)}>{ru ? 'Повторить' : 'Qayta urinish'}</button>
            </div> : !data ? <p className="store-state" role="status">{ru ? 'Загружаем товары…' : 'Mahsulotlar yuklanmoqda…'}</p> : !data.results.length ? (
                <div className="store-state"><h2>{ru ? 'Товары не найдены' : 'Mahsulotlar topilmadi'}</h2>
                    <Link to="/catalog">{ru ? 'Очистить фильтры' : 'Filtrlarni tozalash'}</Link></div>
            ) : (
                <>
                    <ProductList products={data.results} language={language} />
                    {(data.previous || data.next) && <nav className="catalog-pagination" aria-label={ru ? 'Страницы каталога' : 'Katalog sahifalari'}>
                        {data.previous && <Link to={pageLink(page - 1)}>{ru ? 'Назад' : 'Orqaga'}</Link>}
                        <span>{ru ? 'Страница' : 'Sahifa'} {page}</span>
                        {data.next && <Link to={pageLink(page + 1)}>{ru ? 'Далее' : 'Keyingi'}</Link>}
                    </nav>}
                </>
            )}
            </>}
        </main>
    )
}
