import React from "react";

interface TelegramButtonProps {
    setError: (msg: string) => void;
}

const TelegramButton: React.FC<TelegramButtonProps> = ({ setError }) => {
    const handleOpenWebApp = () => {
        if (typeof window !== "undefined" && window.Telegram?.WebApp) {
            try {
                (window.Telegram.WebApp as any).open();
            } catch {
                setError("Ошибка при открытии Telegram WebApp.");
            }
        } else {
            setError("Telegram WebApp недоступен.");
        }
    };

    return (
        <button onClick={handleOpenWebApp}>
            Открыть магазин
        </button>
    );
};

export default TelegramButton;
