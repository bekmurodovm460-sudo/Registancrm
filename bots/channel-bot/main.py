import asyncio
import logging

from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode

import admin
import db
import moderation
import workers
from config import ADMIN_IDS, BOT_TOKEN


async def main():
    logging.basicConfig(level=logging.INFO)
    if not BOT_TOKEN or not ADMIN_IDS:
        raise SystemExit("BOT_TOKEN va ADMIN_IDS muhit o'zgaruvchilarini kiriting (.env.example ga qarang)")
    await db.init()
    bot = Bot(BOT_TOKEN, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    dp = Dispatcher()
    dp.include_router(admin.router)
    dp.include_router(moderation.router)
    tasks = [asyncio.create_task(f(bot)) for f in (workers.scheduler_loop, workers.feeds_loop, workers.stats_loop)]
    try:
        await bot.delete_webhook()
        await dp.start_polling(bot, allowed_updates=["message", "callback_query", "chat_member", "chat_join_request", "my_chat_member"])
    finally:
        for t in tasks:
            t.cancel()


if __name__ == "__main__":
    asyncio.run(main())
