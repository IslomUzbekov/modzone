import { useState } from 'react'
import { Link } from 'react-router-dom'
import editorial from '../assets/storefront-editorial.jpg'
import Icon from '../components/Icon'
import ProductList from '../components/ProductList'
import { useLanguage } from '../contexts/LanguageContext'
import { CollectionSection, useStorefront } from '../contexts/StorefrontContext'
import { ProductPreview } from '../types/product'
import { productImageUrl } from '../utils/productDisplay'
import './Discovery.css'

export default function HomePage() {
    const { language } = useLanguage()
    const { data, error, loading, retry } = useStorefront()
    const [bannerId, setBannerId] = useState<number>()
    const ru = language === 'ru'
    const catalog = ru ? 'Смотреть каталог' : 'Katalogni ko‘rish'
    const viewAll = ru ? 'Смотреть все' : 'Barchasini ko‘rish'
    const promotions = data?.promotions ?? []
    const bannerIndex = Math.max(0, promotions.findIndex(({ id }) => id === bannerId))
    const hero = promotions[bannerIndex]
    const collections = (data?.collections ?? []).filter(({ products }) => products.length > 0)

    function moveBanner(direction: number) {
        const next = promotions[(bannerIndex + direction + promotions.length) % promotions.length]
        setBannerId(next.id)
    }

    function productSection(key: string, title: string, products: ProductPreview[] = [], to?: string, rail = false) {
        if (!products.length) return null
        return (
            <section key={key} className="home-section" aria-labelledby={'home-' + key}>
                <header className="home-section__heading">
                    <h2 id={'home-' + key}>{title}</h2>
                    {to && <Link className="store-text-action" to={to}>{viewAll}<Icon name="right" size={16} /></Link>}
                </header>
                <ProductList products={products} language={language} titleTag="h3" layout={rail ? 'rail' : undefined} />
            </section>
        )
    }

    function collectionSection(items: CollectionSection[], id: string, title: string) {
        if (!items.length) return null
        return (
            <section className="home-section" aria-labelledby={id}>
                <header className="home-section__heading"><h2 id={id}>{title}</h2></header>
                <ul className="home-collection-grid" data-single={items.length === 1 || undefined}>
                    {items.map(({ id, title, products }) => {
                        const cover = products.find((product) => product.images?.length || product.image)
                        const url = productImageUrl(cover?.images?.[0]?.image ?? cover?.image ?? null)
                        return <li key={id}>
                            <Link className="home-collection" to={'/catalog?collection=' + id}>
                                {url && <img src={url} alt="" loading="lazy" onError={(event) => { event.currentTarget.hidden = true }} />}
                                <span>{title}<Icon name="right" size={20} /></span>
                            </Link>
                        </li>
                    })}
                </ul>
            </section>
        )
    }

    return (
        <main className="home-page">
            <section className="store-hero" aria-labelledby="home-hero-heading">
                <img className="store-hero__image" key={hero?.id} src={productImageUrl(hero?.image ?? null) ?? editorial} alt="" fetchPriority="high"
                    onError={(event) => { if (!event.currentTarget.src.endsWith(editorial)) event.currentTarget.src = editorial }} />
                <div className="store-frame store-hero__inner">
                    <div className="store-hero__copy" aria-live="polite">
                        <h1 id="home-hero-heading" className="store-heading">{hero?.title || (ru ? 'Найдите свой стиль' : 'O‘z uslubingizni toping')}</h1>
                        {(hero?.subtitle || !hero && data?.brand.tagline) && <p>{hero?.subtitle || data?.brand.tagline}</p>}
                        <Link className="store-action store-hero__cta" to={hero?.link || '/catalog'}>
                            {hero?.link && hero.link !== '/catalog' ? (ru ? 'Смотреть подборку' : 'To‘plamni ko‘rish') : catalog}
                            <Icon name="right" size={18} />
                        </Link>
                    </div>
                    {promotions.length > 1 && <div className="store-hero__controls">
                        <button type="button" className="store-icon-button" onClick={() => moveBanner(-1)}
                            aria-label={ru ? 'Предыдущий баннер' : 'Oldingi banner'}><Icon name="left" size={18} /></button>
                        <span aria-live="polite">{bannerIndex + 1} / {promotions.length}</span>
                        <button type="button" className="store-icon-button" onClick={() => moveBanner(1)}
                            aria-label={ru ? 'Следующий баннер' : 'Keyingi banner'}><Icon name="right" size={18} /></button>
                    </div>}
                </div>
            </section>

            <div className="store-frame home-content">
                {loading && <p className="store-state home-status" role="status">{ru ? 'Загружаем витрину…' : 'Vitrina yuklanmoqda…'}</p>}
                {error && <div className="store-state home-status">
                    <p role="alert">{ru ? 'Не удалось обновить витрину' : 'Vitrinani yangilab bo‘lmadi'}</p>
                    <button className="store-action" type="button" onClick={retry}>{ru ? 'Повторить' : 'Qayta urinish'}</button>
                </div>}

                {productSection('new', ru ? 'Новинки' : 'Yangiliklar',
                    data?.sections.find(({ kind }) => kind === 'new')?.products, '/catalog?ordering=newest', true)}
                {productSection('deals', ru ? 'Скидки и акции' : 'Chegirma va aksiyalar',
                    data?.sections.find(({ kind }) => kind === 'deals')?.products, '/catalog?deals=true')}
                {collectionSection(collections.filter(({ kind }) => kind !== 'recommendations'),
                    'store-collections', ru ? 'Подборки' : 'To‘plamlar')}
                {collectionSection(collections.filter(({ kind }) => kind === 'recommendations'),
                    'style-inspiration', ru ? 'Вдохновение' : 'Ilhom')}
                {data?.brand.tagline && <footer className="home-store-info">
                    <strong>{data.brand.name}</strong><p>{data.brand.tagline}</p>
                </footer>}
            </div>
        </main>
    )
}
