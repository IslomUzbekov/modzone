// src/pages/ProductPage.tsx
// Cтраница продукта

import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { productApi } from "../api/productApi";
import { cartApi } from "../api/cartApi";
import PageTitle from "../components/common/PageTitle";
import { Product } from "../types/product";

const ProductPage = () => {
    const { id } = useParams<{ id: string }>();
    const [product, setProduct] = useState<Product | null>(null);
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string>("");

    useEffect(() => {
        if (!id) return;

        productApi.getById(Number(id))
            .then((data) => setProduct(data))
            .catch((err) => {
                if (err instanceof Error) {
                    setError(err.message);
                } else {
                    setError("Ошибка загрузки товара.");
                }
            })
            .finally(() => setLoading(false));
    }, [id]);

    const handleAddToCart = async () => {
        if (!product) return;
        try {
            await cartApi.add(product.id);
            alert("Товар добавлен в корзину!");
        } catch (err) {
            setError(err instanceof Error ? err.message : "Ошибка добавления товара.");
        }
    };

    if (loading) return <div>Загрузка...</div>;
    if (error) return <div style={{ color: "red" }}>{error}</div>;
    if (!product) return (
        <div style={{ textAlign: "center", marginTop: "50px" }}>
            <h2>Товар не найден</h2>
            <p>Пожалуйста, попробуйте позже или выберите другой товар.</p>
        </div>
    );

    return (
        <div>
            <PageTitle title={product.name} />
            <div>
                <img src={product.image ?? "/placeholder.jpg"} alt={product.name} />
                <h2>{product.name}</h2>
                <p>{product.description}</p>
                <p>Цена: {product.price} ₽</p>
                <button onClick={handleAddToCart}>Добавить в корзину</button>
            </div>
        </div>
    );
};

export default ProductPage;
