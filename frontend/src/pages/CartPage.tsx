// src/pages/CartPage.tsx
// Страница корзины

import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { cartApi } from "../api/cartApi"
import { Cart } from "../types/cart"

const CartPage = () => {
    const [cart, setCart] = useState<Cart | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        cartApi.get()
            .then((data) => setCart(data))
            .catch((err) => {
                if (err instanceof Error) {
                    setError(err.message)
                } else {
                    setError("Ошибка загрузки корзины.")
                }
            })
            .finally(() => setLoading(false))
    }, [])

    const handleRemove = async (productId: number) => {
        try {
            await cartApi.remove(productId)
            setCart(await cartApi.get())
        } catch (err) {
            setError(err instanceof Error ? err.message : "Ошибка удаления товара.")
        }
    };

    if (loading) return <div>Загружается...</div>
    if (error) return <div style={{ color: "red" }}>{error}</div>
    if (!cart?.items?.length) return (
        <div style={{ textAlign: "center", marginTop: "50px" }}>
            <h2>Ваша корзина пуста</h2>
            <p>Добавьте товары, чтобы оформить заказ.</p>
        </div>
    )

    const totalPrice = cart.items.reduce(
        (total, item) => total + Number(item.product.price) * item.quantity,
        0
    )

    return (
        <div>
            <h1>Корзина</h1>
            {cart.items.map((item) => (
                <div key={item.product.id} className="cart-item">
                    <img src={item.product.image || "default-image.jpg"} alt={item.product.name} />
                    <h2>{item.product.name}</h2>
                    <p>Количество: {item.quantity}</p>
                    <p>Цена: {item.product.price} ₽</p>
                    <button onClick={() => handleRemove(item.product.id)}>Удалить</button>
                </div>
            ))}
            <div>
                <p>Общая сумма: {totalPrice.toFixed(2)} ₽</p>
                <Link to="/checkout">Перейти к оформлению заказа</Link>
            </div>
        </div>
    )
}

export default CartPage
