import { FormEvent, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Icon from '../components/Icon'
import StoreDialog from '../components/StoreDialog'
import ProductList from '../components/ProductList'
import { useLanguage } from '../contexts/LanguageContext'
import { productApi, PaginatedResponse } from '../api/productApi'
import { Product } from '../types/product'
import './Discovery.css'

interface Options {
    categories: { id: number; name: string; parent: number | null }[]
    collections: { id: number; title: string }[]
    colors: { value: string; label: string }[]
    sizes: string[]
}

const emptyOptions: Options = { categories: [], collections: [], colors: [], sizes: [] }
const filterNames = ['category', 'collection', 'color', 'size', 'min_price', 'max_price', 'availability', 'deals'] as const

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
    const query = path.toString()
    const key = [language, query, attempt].join('|')
    const data = state?.key === key ? state.data : undefined
    const error = state?.key === key && state.error
    const selectedCategory = options.categories.find((category) => String(category.id) === path.get('category'))
    const collection = options.collections.find((item) => String(item.id) === path.get('collection'))
    const heading = collection?.title ?? selectedCategory?.name ?? (path.get('deals') === 'true'
        ? (ru ? 'Скидки' : 'Chegirmalar') : (ru ? 'Каталог товаров' : 'Mahsulotlar katalogi'))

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
    const filtersTitle = ru ? 'Фильтры' : 'Filtrlar'
    const sortTitle = ru ? 'Сортировка' : 'Saralash'
    const closeLabel = ru ? 'Закрыть панель' : 'Panelni yopish'
    const sortOptions = [
        ['', ru ? 'По умолчанию' : 'Odatiy'],
        ['newest', ru ? 'Сначала новые' : 'Avval yangilari'],
        ['price', ru ? 'Дешевле' : 'Arzonroq'],
        ['-price', ru ? 'Дороже' : 'Qimmatroq'],
    ]
    const activeLabels = {
        category: selectedCategory?.name ?? defaultValue('category'),
        collection: collection?.title ?? defaultValue('collection'),
        color: options.colors.find(({ value }) => value === defaultValue('color'))?.label ?? defaultValue('color'),
        size: defaultValue('size'),
        min_price: (ru ? 'От ' : 'Dan ') + defaultValue('min_price') + ' UZS',
        max_price: (ru ? 'До ' : 'Gacha ') + defaultValue('max_price') + ' UZS',
        availability: path.get('availability') === 'in_stock' ? (ru ? 'В наличии' : 'Sotuvda bor')
            : (ru ? 'Нет в наличии' : 'Sotuvda yo‘q'),
        deals: ru ? 'Со скидкой' : 'Chegirmali',
    }
    const categoryValues = new Set(options.categories.map(({ id }) => String(id)))

    return (
        <main className="store-frame catalog-page">
            <header className="catalog-heading">
                <h1 className="store-heading">{heading}</h1>
                {data && <p>{ru ? 'Найдено' : 'Topildi'}: {data.count}</p>}
            </header>
            <div className="catalog-toolbar">
                <div className="catalog-shortcuts" aria-label={ru ? 'Категории' : 'Kategoriyalar'}>
                    {options.categories.filter((item) => item.parent === null && String(item.id) !== defaultValue('category')).slice(0, 8).map((item) =>
                        <button type="button" key={item.id} className="store-chip" onClick={() => {
                            path.set('category', String(item.id))
                            update(path)
                        }}>{item.name}</button>)}
                </div>
                <div className="catalog-tools">
                    <button type="button" className="store-chip" aria-haspopup="dialog" onClick={(event) => { event.currentTarget.focus(); setPanel('filters') }}>
                        <Icon name="filters" size={18} />{filtersTitle}{active.length > 0 && ' (' + active.length + ')'}
                    </button>
                    <button type="button" className="store-icon-button" aria-label={sortTitle} title={sortTitle} aria-haspopup="dialog"
                        onClick={(event) => { event.currentTarget.focus(); setPanel('sort') }}><Icon name="sort" size={19} /></button>
                </div>
            </div>
            {(active.length > 0 || path.has('search')) && <div className="catalog-active">
                {[...(path.has('search') ? ['search' as const] : []), ...active].map((name) => {
                    const label = name === 'search' ? defaultValue('search') : activeLabels[name]
                    return <button type="button" key={name} className="store-chip" aria-label={(ru ? 'Убрать: ' : 'Olib tashlash: ') + label}
                        onClick={() => { path.delete(name); update(path) }}>{label}<Icon name="close" size={15} /></button>
                })}
            </div>}
            {panel === 'sort' && <StoreDialog title={sortTitle} closeLabel={closeLabel} onClose={() => setPanel(undefined)}>
                <div className="catalog-sort">
                    {sortOptions.map(([value, label]) => <button type="button" key={value} className="store-chip"
                        aria-pressed={value === defaultValue('ordering')} onClick={() => {
                            if (value) path.set('ordering', value)
                            else path.delete('ordering')
                            update(path)
                        }}>{label}</button>)}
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
                        <label>{ru ? 'Категория' : 'Kategoriya'}
                            <select name="category" defaultValue={defaultValue('category')} key={options.categories.length}>
                                <option value="">{ru ? 'Все категории' : 'Barcha kategoriyalar'}</option>
                                {defaultValue('category') && !categoryValues.has(defaultValue('category')) && (
                                    <option value={defaultValue('category')}>{defaultValue('category')}</option>
                                )}
                                {options.categories.map((item) => <option key={item.id} value={item.id}>
                                    {item.parent ? '– ' : ''}{item.name}
                                </option>)}
                            </select>
                        </label>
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
                                    <option value={defaultValue('color')}>{defaultValue('color')}</option>
                                )}
                                {options.colors.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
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
                        <button className="store-chip" type="button" onClick={() => {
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
