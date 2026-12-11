import os
from zoneinfo import ZoneInfo

BOT_TOKEN = os.environ.get("BOT_TOKEN", "")
ADMIN_IDS = {int(x) for x in os.environ.get("ADMIN_IDS", "").replace(" ", "").split(",") if x.isdigit()}
TZ = ZoneInfo(os.environ.get("TZ", "Asia/Tashkent"))
FEED_INTERVAL = int(os.environ.get("FEED_INTERVAL", "600"))
DB_PATH = os.environ.get("DB_PATH", "bot.db")
