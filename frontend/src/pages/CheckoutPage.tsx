// src/pages/CheckoutPage.tsx
// Страница оформление заказа

import { useEffect, useState } from 'react'
import { cartApi } from '../api/cartApi'
import { orderApi } from '../api/orderApi'
import { Cart } from '../types/cart'

const CheckoutPage = () => {
    const [cart, setCart] = useState<Cart | null>(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [address, setAddress] = useState('')
    const [paymentMethod, setPaymentMethod] = useState('card') // Можно добавить выбор оплаты

    useEffect(() => {
        cartApi
            .get()
            .then((data) => setCart(data))
            .catch((err) => {
                if (err instanceof Error) {
                    setError(err.message)
                } else {
                    setError('Ошибка загрузки корзины.')
                }
            })
            .finally(() => setLoading(false))
    }, [])

    const handleCheckout = async () => {
        if (!cart || !cart.items.length) return alert('Корзина пуста!')
        if (!address) return alert('Введите адрес доставки!')

        try {
            await orderApi.checkout()
            alert('Заказ оформлен!')
            setCart(null) // Очищаем корзину после оформления
        } catch (err) {
            if (err instanceof Error) {
                setError(err.message)
            } else {
                setError('Ошибка оформления заказа.')
            }
        }
    }

    if (loading) return <p>Загрузка...</p>
    if (error) return <p style={{ color: 'red' }}>{error}</p>
    if (!cart?.items?.length) return <p>Корзина пуста. Добавьте товары для оформления заказа.</p>

    return (
        <div>
            <h1>Оформление заказа</h1>
            {cart.items.map((item) => (
                <div key={item.product.id} className="cart-item">
                    <img src={item.product.image || 'default.jpg'} alt={item.product.name} />
                    <h2>{item.product.name}</h2>
                    <p>Количество: {item.quantity}</p>
                    <p>Цена: {item.product.price} ₽</p>
                </div>
            ))}
            <div>
                <h2>Данные доставки</h2>
                <input
                    type="text"
                    placeholder="Введите адрес"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                />
                <h2>Способ оплаты</h2>
                <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                    <option value="card">Карта</option>
                    <option value="cash">Наличные</option>
                </select>
                <button onClick={handleCheckout}>Подтвердить заказ</button>
            </div>
        </div>
    )
}

export default CheckoutPage
