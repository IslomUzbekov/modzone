import asyncio
import os

from aiogram import Bot, Dispatcher, types
from aiogram.filters import Command
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup
from dotenv import load_dotenv

load_dotenv()

# Получаем токен бота из переменной окружения
TOKEN = os.environ["TELEGRAM_BOT_TOKEN"]

if not TOKEN:
    raise ValueError("Ошибка: TELEGRAM_BOT_TOKEN не найден!")

bot = Bot(token=TOKEN)
dp = Dispatcher()


@dp.message(Command("start"))
async def start(message: types.Message):
    keyboard = InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(
            text="Открыть магазин",
            web_app=types.WebAppInfo(
                url="https://e78a-213-230-92-80.ngrok-free.app"
                )
            )]
    ])
    await message.answer(
        "Привет! Нажмите кнопку ниже, чтобы открыть WebApp.",
        reply_markup=keyboard
        )


async def main():
    try:
        await dp.start_polling(bot)
    except asyncio.CancelledError:
        print("Бот остановлен.")
    finally:
        await bot.session.close()  # Закрываем сессию

if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("Бот завершен пользователем.")
