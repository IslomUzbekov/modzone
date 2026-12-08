import axios from 'axios'

const API_URL = 'https://your-django-api.com/api'

export const telegramLogin = async (telegramPayload: any) => {
    const response = await axios.post(`${API_URL}/telegram-login/`, {
        telegram_payload: telegramPayload,
    })
    return response.data
}
