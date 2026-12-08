declare global {
    interface Window {
        Telegram?: {
            WebApp?: {
                initData?: string;
            };
        };
    }
}

export const getTelegramUser = (setError: (msg: string) => void) => {
    if (typeof window !== "undefined" && window.Telegram?.WebApp) {
        const initData = window.Telegram.WebApp.initData;

        if (!initData) {
            setError("Ошибка: Telegram WebApp не передал данные пользователя.");
            return null;
        }

        try {
            return JSON.parse(initData)?.user || null;
        } catch {
            setError("Ошибка обработки данных Telegram.");
            return null;
        }
    } else {
        setError("Telegram WebApp недоступен.");
        return null;
    }
};
