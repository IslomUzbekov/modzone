import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { productApi } from '../api/productApi'
import { useLanguage } from '../contexts/LanguageContext'
import { Product } from '../types/product'
import Icon from './Icon'
import StoreDialog from './StoreDialog'

export default function StoreSearch({ close }: { close: () => void }) {
    const { language } = useLanguage()
    const location = useLocation()
    const navigate = useNavigate()
    const [input, setInput] = useState(() => new URLSearchParams(location.search).get('search') ?? '')
    const [preview, setPreview] = useState<{ term: string; items?: Product[] }>()
    const term = input.trim()
    const ru = language === 'ru'
    const title = ru ? 'Поиск по каталогу' : 'Katalogdan qidirish'

    useEffect(() => {
        if (term.length < 2) return
        const controller = new AbortController()
        const timer = window.setTimeout(() => {
            const query = new URLSearchParams({ search: term })
            productApi.list(language, query.toString(), controller.signal).then(
                (data) => { if (!controller.signal.aborted) setPreview({ term, items: data.results.slice(0, 4) }) },
                () => { if (!controller.signal.aborted) setPreview({ term }) },
            )
        }, 300)
        return () => { clearTimeout(timer); controller.abort() }
    }, [term, language])

    return (
        <StoreDialog title={title} closeLabel={ru ? 'Закрыть поиск' : 'Qidiruvni yopish'} onClose={close}>
            <form className="store-search" role="search" onSubmit={(event) => {
                event.preventDefault()
                const params = new URLSearchParams(location.pathname === '/catalog' ? location.search : '')
                const category = /^\/category\/(\d+)$/.exec(location.pathname)?.[1]
                if (category) params.set('category', category)
                params.delete('page')
                if (term) params.set('search', term)
                else params.delete('search')
                close()
                navigate({ pathname: '/catalog', search: params.toString() })
            }}>
                <div className="store-search__input">
                    <Icon name="search" />
                    <input type="search" aria-label={title} autoComplete="off" data-initial-focus placeholder={ru ? 'Название товара' : 'Mahsulot nomi'}
                        value={input} maxLength={100} onChange={(event) => setInput(event.target.value)} />
                    {input && <button type="button" className="store-icon-button" aria-label={ru ? 'Очистить поиск' : 'Qidiruvni tozalash'}
                        onClick={(event) => { event.currentTarget.form?.querySelector('input')?.focus(); setInput('') }}><Icon name="close" size={18} /></button>}
                </div>
                <button className="store-action" type="submit">{ru ? 'Найти' : 'Izlash'}</button>
            </form>
            {term.length >= 2 && (preview?.term !== term
                ? <p role="status">{ru ? 'Ищем товары…' : 'Mahsulotlar qidirilmoqda…'}</p>
                : !preview.items
                    ? <p role="status">{ru ? 'Поиск недоступен. Попробуйте открыть каталог.' : 'Qidiruv ishlamadi. Katalogni ochib ko‘ring.'}</p>
                    : preview.items.length === 0
                        ? <p role="status">{ru ? 'Товары не найдены' : 'Mahsulotlar topilmadi'}</p>
                        : <ul className="store-search__results">{preview.items.map((item) => <li key={item.id}>
                            <Link onClick={close} to={'/product/' + item.id} state={{ from: location.pathname + location.search }}>{item.name}<Icon name="right" size={16} /></Link>
                        </li>)}</ul>)}
        </StoreDialog>
    )
}
