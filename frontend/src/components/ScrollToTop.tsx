import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

const ScrollToTop = () => {
    const { pathname } = useLocation()

    useEffect(() => {
        window.scrollTo(0, 0) // ✅ Всегда прокручиваем страницу вверх при смене маршрута
    }, [pathname])

    return null // 🔹 Этот компонент не рендерит ничего, он просто выполняет действие
}

export default ScrollToTop
