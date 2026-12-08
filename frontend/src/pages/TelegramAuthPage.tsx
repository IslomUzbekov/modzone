import React, { useEffect, useState } from 'react'
import { telegramLogin } from '../api/telegramApi'
import { getTelegramUser } from '../utils/telegram'

interface UserData {
    user_id: number
    username: string
}

const TelegramAuthPage: React.FC = () => {
    const [user, setUser] = useState<UserData | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [loading, setLoading] = useState<boolean>(true)

    useEffect(() => {
        const telegramUser = getTelegramUser(setError)

        if (!telegramUser) {
            setLoading(false)
            return
        }

        telegramLogin(telegramUser)
            .then((data) => {
                setUser(data)
                setLoading(false)
            })
            .catch(() => {
                setError('Ошибка авторизации через Telegram.')
                setLoading(false)
            })
    }, [])

    if (loading) {
        return <div>⏳ Авторизация через Telegram...</div>
    }

    if (error) {
        return <div>❌ {error}</div>
    }

    return (
        <div>
            <h2>Привет, {user?.username || 'Гость'}!</h2>
            <p>Вы успешно авторизованы через Telegram.</p>
        </div>
    )
}

export default TelegramAuthPage
