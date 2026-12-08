// src/pages/CategoryPage.tsx
// Страница категории товаров

import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { categoryApi } from "../api/categoryApi";
import { productApi } from "../api/productApi";
import PageTitle from "../components/common/PageTitle";
import { Category } from "../types/category";
import { Product } from "../types/product";

const CategoryPage = () => {
    const { id } = useParams<{ id: string }>();
    const [category, setCategory] = useState<Category | null>(null);
    const [products, setProducts] = useState<Product[]>([]);
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string>("");

    useEffect(() => {
        if (!id) return;

        const fetchData = async () => {
            try {
                const cat = await categoryApi.getById(Number(id));
                const prods = await productApi.getByCategory(Number(id)); // Оптимизированный запрос
                setCategory(cat);
                setProducts(prods);
            } catch (err) {
                if (err instanceof Error) {
                    setError(err.message);
                } else {
                    setError("Ошибка загрузки данных.");
                }
            } finally {
                setLoading(false);
            }
        };

        fetchData();
    }, [id]);

    if (loading) return <div>Загрузка...</div>;
    if (error) return <div>{error}</div>;
    if (!category) return <div>Категория не найдена</div>;
    if (!products.length) return <p>Товары в этой категории отсутствуют.</p>;

    return (
        <div>
            <PageTitle title={category.name} />
            <div className="product-list">
                {products.map((product) => (
                    <div key={product.id} className="product-card">
                        <img src={product.image ?? "/placeholder.jpg"} alt={product.name} />
                        <h3>{product.name}</h3>
                        <p>{product.price} ₽</p>
                    </div>
                ))}
            </div>
        </div>
    );
};

export default CategoryPage;
