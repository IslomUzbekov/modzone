import { FormEvent, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Icon from '../components/Icon'
import CategoryIcon from '../components/CategoryIcon'
import StoreDialog from '../components/StoreDialog'
import { localizedColor } from '../utils/productDisplay'
import ProductList from '../components/ProductList'
import { useLanguage } from '../contexts/LanguageContext'
import { productApi, PaginatedResponse } from '../api/productApi'
import { Product } from '../types/product'
import './Discovery.css'

interface Options {
    categories: { id: number; name: string; parent: number | null; slug?: string }[]
    collections: { id: number; title: string }[]
    colors: { value: string; label: string }[]
    sizes: string[]
}

const emptyOptions: Options = { categories: [], collections: [], colors: [], sizes: [] }
const filterNames = ['collection', 'color', 'size', 'min_price', 'max_price', 'availability', 'deals'] as const

export default function CatalogPage() {
    const { language } = useLanguage()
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
    if (!path.has('ordering')) path.set('ordering', 'newest')
    const query = path.toString()
    const key = [language, query, attempt].join('|')
    const data = state?.key === key ? state.data : undefined
    const error = state?.key === key && state.error
    const selectedCategory = options.categories.find((category) => String(category.id) === path.get('category'))
    const collection = options.collections.find((item) => String(item.id) === path.get('collection'))
    const heading = ru ? 'Каталог товаров' : 'Mahsulotlar katalogi'
    const contextName = collection?.title ?? (path.get('deals') === 'true' ? (ru ? 'Скидки' : 'Chegirmalar') : undefined)

    useEffect(() => {
        const controller = new AbortController()
        async function loadOptions() {
            setOptionsError(false)
            try {
                const response = await fetch('/api/catalog/options/?lang=' + language, { signal: controller.signal })
                if (!response.ok) throw new Error('Filters unavailable')
                const result: Options = await response.json()
                if (!controller.signal.aborted) setOptions(result)
            } catch {
                if (!controller.signal.aborted) setOptionsError(true)
            }
        }
        void loadOptions()
        return () => controller.abort()
    }, [language, optionsAttempt])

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

    const primary = categoriesByParent.get(null) ?? []
    const byId = new Map(options.categories.map((category) => [category.id, category]))
    let selectedRoot = selectedCategory
    const seen = new Set<number>()
    while (selectedRoot?.parent != null && !seen.has(selectedRoot.id)) {
        seen.add(selectedRoot.id)
        selectedRoot = byId.get(selectedRoot.parent)
    }
    const subcategories = selectedRoot ? categoriesByParent.get(selectedRoot.id) ?? [] : []
    const branch: Options['categories'] = []
    let activeChild = selectedCategory
    while (activeChild && activeChild.id !== selectedRoot?.id && !branch.includes(activeChild)) {
        branch.unshift(activeChild)
        activeChild = activeChild.parent === null ? undefined : byId.get(activeChild.parent)
    }
    const levels = [subcategories, ...branch.map(({ id }) => categoriesByParent.get(id) ?? [])]

    return (
        <main className="store-frame catalog-page">
            <header className="catalog-heading">
                <h1 className="store-heading">{heading}</h1>
                {contextName && <p>{contextName}</p>}
            </header>
            <nav className="catalog-primary" aria-label={categoryTitle}>
                <button className="store-chip" type="button" aria-pressed={!openedCategory}
                    onClick={() => selectCategory('')}>{allProducts}</button>
                {primary.map(({ id, name }) => <button className="store-chip" type="button" key={id}
                    aria-pressed={selectedRoot?.id === id} onClick={() => selectCategory(String(id))}>{name}</button>)}
            </nav>
            {optionsError && <p role="alert">{ru ? 'Категории недоступны' : 'Kategoriyalar yuklanmadi'}{' '}
                <button className="store-secondary" type="button" onClick={() => setOptionsAttempt((value) => value + 1)}>
                    {ru ? 'Повторить' : 'Qayta urinish'}
                </button></p>}
            {levels.filter((level) => level.length > 0).map((level) => <ul className="catalog-subcategories" key={level[0].parent}>
                {level.map(({ id, name, slug }) => <li key={id}>
                    <button type="button" aria-pressed={openedCategory === String(id)} onClick={() => selectCategory(String(id))}>
                        <CategoryIcon slug={slug} />
                        <span>{name}</span>
                    </button>
                </li>)}
            </ul>)}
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
