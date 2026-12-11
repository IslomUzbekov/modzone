import { Link } from 'react-router-dom'
import Icon from '../components/Icon'
import { useLanguage } from '../contexts/LanguageContext'

export default function NotFoundPage() {
    const { language } = useLanguage()
    const ru = language === 'ru'
    return (
        <main className="cart-page login-page">
            <section className="cart-page__panel login-panel">
                <Icon name="info" size={32} />
                <h1 className="store-heading">{ru ? 'Страница не найдена' : 'Sahifa topilmadi'}</h1>
                <Link className="store-action" to="/">{ru ? 'На главную' : 'Bosh sahifaga'}</Link>
            </section>
        </main>
    )
}
