// src/pages/NotFoundPage.tsx

import { Link } from 'react-router-dom'
import PageTitle from '../components/common/PageTitle'

const NotFoundPage = () => {
    return (
        <div style={{ textAlign: 'center', marginTop: '50px' }}>
            <PageTitle title="Страница не найдена" />
            <p>Упс! Такой страницы не существует.</p>
            <Link to="/" style={{ fontSize: '18px', color: '#007bff' }}>
                Вернуться на главную
            </Link>
        </div>
    )
}

export default NotFoundPage
