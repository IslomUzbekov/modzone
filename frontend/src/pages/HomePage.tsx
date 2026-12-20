import { useState } from 'react'
import { Link } from 'react-router-dom'
import editorial from '../assets/storefront-editorial.jpg'
import Icon from '../components/Icon'
import CategoryIcon from '../components/CategoryIcon'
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
    const [showCollections, setShowCollections] = useState(false)
    const ru = language === 'ru'
    const coverAction = ru ? 'Смотреть' : 'Ko‘rish'
    const viewAll = ru ? 'Смотреть все' : 'Barchasini ko‘rish'
    const promotions = data?.promotions ?? []
    const bannerIndex = Math.max(0, promotions.findIndex(({ id }) => id === bannerId))
    const hero = promotions[bannerIndex]
    const photographed = (data?.categories ?? []).filter(category => category.image)
    const collections = (data?.collections ?? []).filter(({ products }) => products.length > 0)

    function productSection(key: string, title: string, products: ProductPreview[] = [], to?: string, rail = false) {
        if (!products.length) return null
        return (
            <section key={key} className="home-section" aria-labelledby={'home-' + key}>
                <header className="home-section__heading">
                    <h2 id={'home-' + key}>{title}</h2>
                    {to && <Link className="store-text-action" to={to}>{viewAll}<Icon name="right" size={16} /></Link>}
                </header>
                <ProductList products={products} language={language} titleTag="h3" imageOnly={rail} layout="rail" />
            </section>
        )
    }

    function collectionSection(items: CollectionSection[], id: string, title: string) {
        if (!items.length) return null
        return (
            <section className="home-section" aria-labelledby={id}>
                <header className="home-section__heading">
                    <h2 id={id}>{title}</h2>
                    {items.length > 3 && <button type="button" className="store-text-action" aria-expanded={showCollections}
                        aria-controls="home-collections-list" onClick={() => setShowCollections((expanded) => !expanded)}>
                        {showCollections ? (ru ? 'Свернуть' : 'Yig‘ish') : viewAll}<Icon name={showCollections ? 'down' : 'right'} size={16} />
                    </button>}
                </header>
                <ul className="home-collection-grid" id="home-collections-list" data-expanded={showCollections || undefined}>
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
                        {(hero?.subtitle || (!hero && data?.brand.tagline)) && <p>{hero?.subtitle || data?.brand.tagline}</p>}
                        <Link className="store-action store-hero__cta" to={hero?.link || '/catalog'}>
                            {coverAction}
                            <Icon name="right" size={18} />
                        </Link>
                    </div>
                    {promotions.length > 1 && <div className="store-hero__controls">
                        {promotions.map(({ id }, index) => <button type="button" key={id} aria-pressed={index === bannerIndex}
                            aria-label={(ru ? 'Баннер ' : 'Banner ') + (index + 1)} onClick={() => setBannerId(id)} />)}
                    </div>}
                </div>
            </section>

            <div className="store-frame home-content">
                {loading && <p className="store-state home-status" role="status">{ru ? 'Загружаем витрину…' : 'Vitrina yuklanmoqda…'}</p>}
                {error && <div className="store-state home-status">
                    <p role="alert">{ru ? 'Не удалось обновить витрину' : 'Vitrinani yangilab bo‘lmadi'}</p>
                    <button className="store-action" type="button" onClick={retry}>{ru ? 'Повторить' : 'Qayta urinish'}</button>
                </div>}

                {(data?.benefits?.pickup || data?.benefits?.delivery) && <ul className="home-fulfillment">
                    {data.benefits.delivery && <li><Icon name="truck" size={16} />{ru ? 'Доставка' : 'Yetkazib berish'}</li>}
                    {data.benefits.pickup && <li><Icon name="pin" size={16} />{ru ? 'Самовывоз' : 'Olib ketish'}</li>}
                    <li><Icon name="receipt" size={16} />{ru ? 'При получении' : 'Olganda to‘lash'}</li>
                </ul>}
                {data?.contacts?.terms && <div className="home-benefit"><Icon name="truck" size={19} />
                    <span>{data.contacts.terms}</span>
                </div>}
                {!!data?.categories.length && <nav className="home-quick" aria-label={ru ? 'Категории' : 'Kategoriyalar'}>
                    {data.categories.map(category => <Link key={category.id} to={'/category/' + category.id}>
                        <CategoryIcon slug={category.slug} /><span>{category.name}</span>
                    </Link>)}
                </nav>}
                {!!photographed.length && <section className="home-section" aria-labelledby="home-categories">
                    <header className="home-section__heading">
                        <h2 id="home-categories">{ru ? 'По категориям' : 'Kategoriyalar bo‘yicha'}</h2>
                        <Link className="store-text-action" to="/catalog">{viewAll}<Icon name="right" size={16} /></Link>
                    </header>
                    <ul className="home-collection-grid">{photographed.map(category => <li key={category.id}>
                        <Link className="home-collection" to={'/category/' + category.id}>
                            <img src={productImageUrl(category.image)} alt="" loading="lazy" /><span>{category.name}</span>
                        </Link>
                    </li>)}</ul>
                </section>}
                {collectionSection(collections.filter(({ kind }) => kind !== 'recommendations'),
                    'store-collections', ru ? 'Подборки' : 'To‘plamlar')}
                {promotions.some(({ link }) => link === '/catalog?deals=true') ? <section className="home-section" aria-labelledby="home-deals">
                    <header className="home-section__heading"><h2 id="home-deals">{ru ? 'Скидки и акции' : 'Chegirma va aksiyalar'}</h2>
                        <Link className="store-text-action" to="/catalog?deals=true">{viewAll}<Icon name="right" size={16} /></Link></header>
                    <ul className="home-collection-grid home-promo-grid">
                        {promotions.filter(({ link }) => link === '/catalog?deals=true').map(({ id, title, subtitle, image, link }) => <li key={id}>
                            <Link className="home-collection home-promo" to={link}>
                                <img src={productImageUrl(image)} alt="" loading="lazy" />
                                <span>{title}{subtitle && <small>{subtitle}</small>}</span>
                            </Link>
                        </li>)}
                    </ul>
                </section> : productSection('deals', ru ? 'Скидки и акции' : 'Chegirma va aksiyalar',
                    data?.sections.find(({ kind }) => kind === 'deals')?.products, '/catalog?deals=true')}
                {productSection('new', ru ? 'Новинки' : 'Yangiliklar',
                    data?.sections.find(({ kind }) => kind === 'new')?.products, '/catalog?ordering=newest')}
                {productSection('best', ru ? 'Бестселлеры' : 'Eng ko‘p sotilganlar',
                    data?.sections.find(({ kind }) => kind === 'best')?.products, '/catalog?ordering=-popularity')}
                {data?.contacts?.telegram && /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(data.contacts.telegram) &&
                    <section className="home-support">
                        <Icon name="reviews" size={20} />
                        <a href={'https://t.me/' + data.contacts.telegram} target="_blank" rel="noreferrer">
                            {ru ? 'Поддержка в Telegram' : 'Telegram orqali yordam'}
                        </a>
                    </section>}
                <div className="home-support">
                    <Icon name="bell" size={20} />
                    <Link to="/notifications">{ru ? 'Уведомления в Telegram' : 'Telegram bildirishnomalari'}</Link>
                </div>
                {data?.contacts && Object.values(data.contacts).some(Boolean) && <footer className="home-store-info">
                    {data.contacts.phone && <a href={'tel:' + data.contacts.phone.replace(/[^+0-9]/g, '')}><Icon name="phone" size={17} />{data.contacts.phone}</a>}
                    {data.contacts.address && <span><Icon name="pin" size={17} />{data.contacts.address}</span>}
                    {data.contacts.telegram && /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(data.contacts.telegram) &&
                        <a href={'https://t.me/' + data.contacts.telegram} target="_blank" rel="noreferrer"><Icon name="reviews" size={17} />Telegram</a>}
                    {data.contacts.hours && <span><Icon name="info" size={17} />{data.contacts.hours}</span>}
                    {data.contacts.terms && <span><Icon name="truck" size={17} />{data.contacts.terms}</span>}
                </footer>}
            </div>
        </main>
    )
}
