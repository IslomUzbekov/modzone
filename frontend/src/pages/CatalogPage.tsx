import { CSSProperties, FormEvent, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Icon from '../components/Icon'
import CategoryIcon from '../components/CategoryIcon'
import StoreDialog from '../components/StoreDialog'
import { localizedColor } from '../utils/productDisplay'
import ProductList from '../components/ProductList'
import { useStorefront } from '../contexts/StorefrontContext'
import { useLanguage } from '../contexts/LanguageContext'
import { productApi, PaginatedResponse } from '../api/productApi'
import { Product } from '../types/product'
import './Discovery.css'

interface Options {
    categories: { id: number; name: string; parent: number | null; slug?: string }[]
    collections: { id: number; title: string }[]
    colors: { value: string; label: string }[]
    sizes: string[]
    popularity?: boolean
}

const emptyOptions: Options = { categories: [], collections: [], colors: [], sizes: [] }
const filterNames = ['collection', 'color', 'size', 'min_price', 'max_price', 'availability', 'deals'] as const

export default function CatalogPage() {
    const { language } = useLanguage()
    const { data: storefront } = useStorefront()
    const [categoriesOpen, setCategoriesOpen] = useState(true)
    const { id } = useParams()
    const [search] = useSearchParams()
    const navigate = useNavigate()
    const [panel, setPanel] = useState<'filters' | 'sort'>()
    const [attempt, setAttempt] = useState(0)
    const [options, setOptions] = useState<Options>(emptyOptions)
    const [optionsError, setOptionsError] = useState(false)
    const [optionsAttempt, setOptionsAttempt] = useState(0)
    const [state, setState] = useState<{ key: string; data?: PaginatedResponse<Product>; error?: boolean }>()
    const ru = language === 'ru'
    const path = new URLSearchParams(search)
    if (id) path.set('category', id)
    const audience = path.get('audience') ?? ''
    if (!path.has('ordering')) path.set('ordering', 'newest')
    const query = path.toString()
    const key = [language, query, attempt].join('|')
    const data = state?.key === key ? state.data : undefined
    const error = state?.key === key && state.error
    const selectedCategory = options.categories.find((category) => String(category.id) === path.get('category'))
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
        const controller = new AbortController()
        productApi.list(language, query, controller.signal).then(
            (result) => { if (!controller.signal.aborted) setState({ key, data: result }) },
            () => { if (!controller.signal.aborted) setState({ key, error: true }) },
        )
        return () => controller.abort()
    }, [language, query, key])

    function apply(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        const fields = new FormData(event.currentTarget)
        const params = new URLSearchParams(query)
        filterNames.forEach((name) => {
            const value = String(fields.get(name) ?? '').trim()
            if (value) params.set(name, value)
            else params.delete(name)
        })
        update(params)
    }

    function update(params: URLSearchParams) {
        params.delete('page')
        setPanel(undefined)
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
        deals: ru ? 'Со скидкой' : 'Chegirmali',
    }
    const categoriesByParent = new Map<number | null, Options['categories']>()
    for (const category of options.categories) {
        const siblings = categoriesByParent.get(category.parent) ?? []
        siblings.push(category)
        categoriesByParent.set(category.parent, siblings)
    }

    function selectCategory(value: string) {
        if (value) path.set('category', value)
        else path.delete('category')
        update(path)
    }

    const ordered: Options['categories'] = []
    const visited = new Set<number>()
    function collect(parent: number | null) {
        for (const category of categoriesByParent.get(parent) ?? []) {
            if (visited.has(category.id)) continue
            visited.add(category.id)
            collect(category.id)
            ordered.push(category)
        }
    }
    collect(null)
    const audiences = storefront?.audiences ?? []
    const audienceLabels = {
        women: ru ? 'Женщины' : 'Ayollar', men: ru ? 'Мужчины' : 'Erkaklar', children: ru ? 'Дети' : 'Bolalar',
    }

    function setSearchTerm(term: string) {
        if (term.trim()) path.set('search', term.trim())
        else path.delete('search')
        update(path)
    }

    return (
        <main className="store-frame catalog-page">
            <header className="catalog-heading">
                <h1 className="store-heading">{heading}</h1>
                {contextName && <p>{contextName}</p>}
            </header>
            {audiences.length > 1 && <nav className="catalog-audience" aria-label={ru ? 'Аудитория' : 'Auditoriya'}>
                {audiences.map((value) => <button type="button" className="store-chip" key={value}
                    aria-pressed={audience === value} onClick={() => {
                        if (audience === value) path.delete('audience')
                        else path.set('audience', value)
                        path.delete('category')
                        update(path)
                    }}>{audienceLabels[value]}</button>)}
            </nav>}
            <form className="catalog-search" role="search" onSubmit={(event) => {
                event.preventDefault()
                setSearchTerm(String(new FormData(event.currentTarget).get('search') ?? ''))
            }}>
                <button type="submit" className="store-icon-button catalog-search__submit"
                    aria-label={ru ? 'Найти' : 'Qidirish'}><Icon name="search" size={19} /></button>
                <input key={defaultValue('search')} name="search" type="search" maxLength={120}
                    aria-label={ru ? 'Поиск по каталогу' : 'Katalog bo‘yicha qidiruv'}
                    placeholder={ru ? 'Поиск товаров…' : 'Mahsulotlarni qidirish…'} defaultValue={defaultValue('search')} />
                {path.has('search') && <button type="button" className="store-icon-button" onClick={() => setSearchTerm('')}
                    aria-label={ru ? 'Очистить поиск' : 'Qidiruvni tozalash'}><Icon name="close" size={17} /></button>}
            </form>
            <div className="catalog-category-bar">
                <button className="store-secondary" type="button" aria-expanded={categoriesOpen} aria-controls="catalog-category-tiles"
                    aria-label={selectedCategory ? categoryTitle + ': ' + selectedCategory.name : undefined}
                    onClick={() => setCategoriesOpen((value) => !value)}>
                    <Icon name="package" size={21} /><span>{selectedCategory?.name ?? (ru ? 'Категория' : 'Kategoriya')}</span>
                    <Icon name="down" size={16} />
                </button>
                {selectedCategory && <button type="button" className="store-text-action"
                    onClick={() => selectCategory('')}>{allProducts}</button>}
            </div>
            {optionsError && <p role="alert">{ru ? 'Категории недоступны' : 'Kategoriyalar yuklanmadi'}{' '}
                <button type="button" className="store-secondary" onClick={() => setOptionsAttempt((value) => value + 1)}>
                    {ru ? 'Повторить' : 'Qayta urinish'}
                </button></p>}
            <ul id="catalog-category-tiles" hidden={!categoriesOpen} className="catalog-subcategories"
                aria-label={categoryTitle} style={{ '--category-columns': Math.max(1, Math.floor(ordered.length / 8) * 4 + Math.min(4, ordered.length % 8)) } as CSSProperties}>
                {ordered.map(({ id, name, slug }, index) => <li key={id}
                    style={{ gridColumn: Math.floor(index / 8) * 4 + index % 4 + 1, gridRow: Math.floor(index % 8 / 4) + 1 }}>
                    <button type="button" aria-pressed={openedCategory === String(id)} onClick={() => selectCategory(String(id))}>
                        <CategoryIcon slug={slug} /><span>{name}</span>
                    </button>
                </li>)}
            </ul>
            <div className="catalog-controls">
                <div className="catalog-toolbar">
                    <button type="button" className="store-secondary catalog-tool" aria-haspopup="dialog"
                        aria-label={active.length ? filtersTitle + ' (' + active.length + ')' : filtersTitle}
                        onClick={(event) => { event.currentTarget.focus(); setPanel('filters') }}>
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
            {panel === 'sort' && <StoreDialog title={sortTitle} closeLabel={closeLabel} onClose={() => setPanel(undefined)}>
                <div className="catalog-sort">
                    {sortOptions.map(([value, label]) => <button type="button" key={value} className="store-list-action"
                        aria-pressed={value === defaultValue('ordering')} onClick={() => {
                            if (value) path.set('ordering', value)
                            else path.delete('ordering')
                            update(path)
                        }}><span>{label}</span>{value === defaultValue('ordering') && <Icon name="check" size={17} />}</button>)}
                </div>
            </StoreDialog>}
            {panel === 'filters' && <StoreDialog title={filtersTitle} closeLabel={closeLabel} onClose={() => setPanel(undefined)}>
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
                        <label>{ru ? 'Цвет' : 'Rang'}
                            <select name="color" defaultValue={defaultValue('color')} key={options.colors.length}>
                                <option value="">{ru ? 'Все цвета' : 'Barcha ranglar'}</option>
                                {defaultValue('color') && !options.colors.some(({ value }) => value === defaultValue('color')) && (
                                    <option value={defaultValue('color')}>{localizedColor(defaultValue('color'), language)}</option>
                                )}
                                {options.colors.map(({ value, label }) => <option key={value} value={value}>{localizedColor(label, language, value)}</option>)}
                            </select>
                        </label>
                        <label>{ru ? 'Размер' : 'O‘lcham'}
                            <select name="size" defaultValue={defaultValue('size')} key={options.sizes.length}>
                                <option value="">{ru ? 'Все размеры' : 'Barcha o‘lchamlar'}</option>
                                {defaultValue('size') && !options.sizes.includes(defaultValue('size')) && (
                                    <option value={defaultValue('size')}>{defaultValue('size')}</option>
                                )}
                                {options.sizes.map((size) => <option key={size} value={size}>{size}</option>)}
                            </select>
                        </label>
                        <label>{ru ? 'Наличие' : 'Mavjudligi'}
                            <select name="availability" defaultValue={defaultValue('availability')}>
                                <option value="">{ru ? 'Любое' : 'Barchasi'}</option>
                                <option value="in_stock">{ru ? 'В наличии' : 'Sotuvda bor'}</option>
                                <option value="out_of_stock">{ru ? 'Нет в наличии' : 'Sotuvda yo‘q'}</option>
                            </select>
                        </label>
                        <label>{ru ? 'Цена от, UZS' : 'Narx dan, UZS'}
                            <input type="number" name="min_price" min="0" max="99999999.99" step=".01" defaultValue={defaultValue('min_price')} />
                        </label>
                        <label>{ru ? 'Цена до, UZS' : 'Narx gacha, UZS'}
                            <input type="number" name="max_price" min="0" max="99999999.99" step=".01" defaultValue={defaultValue('max_price')} />
                        </label>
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
        </main>
    )
}
