// src/pages/OrderSuccessPage.tsx
// Страница после успешной оформления

import { Link } from 'react-router-dom'
import PageTitle from '../components/common/PageTitle'

const OrderSuccessPage = () => {
    return (
        <div style={{ textAlign: 'center', marginTop: '50px' }}>
            <PageTitle title="Заказ успешно оформлен!" />
            <p>Благодарим за покупку! Мы уже обрабатываем ваш заказ.</p>
            <Link to="/" style={{ fontSize: '18px', color: '#007bff' }}>
                Вернуться в магазин
            </Link>
        </div>
    )
}

export default OrderSuccessPage
