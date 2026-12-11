import { Link } from 'react-router-dom'
import editorial from '../assets/storefront-editorial.jpg'
import Icon from '../components/Icon'
import ProductList from '../components/ProductList'
import { useLanguage } from '../contexts/LanguageContext'
import { useStorefront } from '../contexts/StorefrontContext'
import { ProductPreview } from '../types/product'
import { productImageUrl } from '../utils/productDisplay'
import './Discovery.css'

export default function HomePage() {
    const { language } = useLanguage()
    const { data, error, loading, retry } = useStorefront()
    const ru = language === 'ru'
    const catalog = ru ? 'Смотреть каталог' : 'Katalogni ko‘rish'
    const sectionNames = {
        new: ru ? 'Новинки' : 'Yangiliklar',
        best: ru ? 'Бестселлеры' : 'Eng ko‘p sotilganlar',
        deals: ru ? 'Скидки' : 'Chegirmalar',
    }
    const sectionLinks = { new: '/catalog?ordering=newest', best: undefined, deals: '/catalog?deals=true' }
    const promotions = data?.promotions ?? []
    const hero = promotions[0]

    function productSection(key: string, title: string, products: ProductPreview[], to?: string) {
        if (!products.length) return null
        return (
            <section key={key} className="home-section">
                <header className="home-section__heading">
                    <h2>{title}</h2>
                    {to && <Link to={to}>{ru ? 'Смотреть все' : 'Barchasini ko‘rish'} <Icon name="right" size={17} /></Link>}
                </header>
                <ProductList products={products} language={language} />
            </section>
        )
    }

    const featured = (data?.collections ?? []).filter(({ kind }) => kind === 'featured')
    const collections = (data?.collections ?? []).filter(({ kind }) => kind !== 'featured')

    return (
        <main className="store-frame home-page">
            {Boolean(data?.categories.length) && (
                <section className="home-categories">

                    <ul className="category-grid">
                        {data?.categories.map((category) => (
                            <li key={category.id}>
                                <Link to={'/category/' + category.id}>
                                    <span className="category-grid__photo">
                                        {category.image ? <img src={productImageUrl(category.image)} alt="" loading="lazy"
                                            onError={(event) => { event.currentTarget.hidden = true }} /> : <Icon name="grid" size={23} />}
                                    </span>
                                    <span>{category.name}</span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
            <section className="store-hero">
                <div className="store-hero__copy">
                    <h1 className="store-heading">{hero?.title || (ru ? 'Найдите своё' : 'O‘zingiznikini toping')}</h1>
                    {(hero?.subtitle || data?.brand.tagline) && <p>{hero?.subtitle || data?.brand.tagline}</p>}
                    <Link className="store-action" to={hero?.link || '/catalog'}>
                        {hero?.link && hero.link !== '/catalog' ? (ru ? 'Смотреть' : 'Ko‘rish') : catalog}
                        <Icon name="right" size={17} />
                    </Link>
                </div>
                <img className="store-hero__image" src={productImageUrl(hero?.image ?? null) ?? editorial} alt=""
                    onError={(event) => { if (!event.currentTarget.src.endsWith(editorial)) event.currentTarget.src = editorial }} />
            </section>

            {loading && <p className="store-state home-status" role="status">{ru ? 'Загружаем витрину…' : 'Vitrina yuklanmoqda…'}</p>}
            {error && (
                <div className="store-state home-status">
                    <p role="alert">{ru ? 'Не удалось обновить витрину' : 'Vitrinani yangilab bo‘lmadi'}</p>
                    <button className="store-action" type="button" onClick={retry}>{ru ? 'Повторить' : 'Qayta urinish'}</button>
                </div>
            )}

            {(['new', 'best', 'deals'] as const).map((kind) => productSection(kind, sectionNames[kind],
                data?.sections.find((section) => section.kind === kind)?.products ?? [], sectionLinks[kind]))}
            {featured.map(({ id, title, products }) => productSection('collection' + id, title, products, '/catalog?collection=' + id))}

            {promotions.length > 1 && (
                <section className="home-section">
                    <div className="home-section__heading"><h2>{ru ? 'Предложения' : 'Takliflar'}</h2></div>
                    <div className="promotion-grid">
                        {promotions.slice(1).map((promotion) => (
                            <article key={promotion.id}>
                                <img src={productImageUrl(promotion.image)} alt="" loading="lazy" />
                                <div>
                                    <h3>{promotion.title}</h3>
                                    {promotion.subtitle && <p>{promotion.subtitle}</p>}
                                    {promotion.link && <Link to={promotion.link}>{ru ? 'Смотреть' : 'Ko‘rish'}</Link>}
                                </div>
                            </article>
                        ))}
                    </div>
                </section>
            )}

            {collections.map(({ id, title, products }) => productSection('collection' + id, title, products, '/catalog?collection=' + id))}
        </main>
    )
}
