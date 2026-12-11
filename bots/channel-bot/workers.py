"""Fon ishlari: rejalashtirilgan postlar, RSS avto-postlash, kunlik statistika."""
import asyncio
import html
import logging
import re
import time
from datetime import datetime

import feedparser
from aiogram import Bot

import db
from config import FEED_INTERVAL, TZ
from posting import send_post

log = logging.getLogger("workers")


async def scheduler_loop(bot: Bot):
    while True:
        try:
            now = int(time.time())
            for p in await db.q("SELECT * FROM posts WHERE status='pending' AND run_at<=?", (now,)):
                try:
                    await send_post(bot, p["chat_id"], p["kind"], p["file_id"], p["text"], p["btn_text"], p["btn_url"])
                    await db.x("UPDATE posts SET status='sent' WHERE id=?", (p["id"],))
                except Exception as e:  # noqa: BLE001
                    log.warning("post %s failed: %s", p["id"], e)
                    await db.x("UPDATE posts SET status='failed', error=? WHERE id=?", (str(e)[:300], p["id"]))
        except Exception:  # noqa: BLE001
            log.exception("scheduler")
        await asyncio.sleep(20)


def _clean(s: str, n: int) -> str:
    s = re.sub(r"<[^>]+>", " ", s or "")
    s = re.sub(r"\s+", " ", html.unescape(s)).strip()
    return s if len(s) <= n else s[: n - 1].rsplit(" ", 1)[0] + "…"


def _image(e):
    for m in (e.get("media_content") or []) + (e.get("media_thumbnail") or []):
        if m.get("url") and (m.get("type", "image").startswith("image") or "medium" not in m or m.get("medium") == "image"):
            return m["url"]
    for l in e.get("links", []):
        if l.get("rel") == "enclosure" and str(l.get("type", "")).startswith("image"):
            return l["href"]
    return None


async def feeds_loop(bot: Bot):
    while True:
        try:
            for f in await db.q("SELECT * FROM feeds WHERE active=1"):
                try:
                    await _run_feed(bot, f)
                except Exception as e:  # noqa: BLE001
                    log.warning("feed %s: %s", f["url"], e)
        except Exception:  # noqa: BLE001
            log.exception("feeds")
        await asyncio.sleep(FEED_INTERVAL)


async def _run_feed(bot: Bot, f):
    d = await asyncio.to_thread(feedparser.parse, f["url"])
    entries = list(reversed(d.entries[:20]))  # eskisidan yangisiga
    kws = [k.strip().lower() for k in (f["keywords"] or "").split(",") if k.strip()]
    for e in entries:
        guid = e.get("id") or e.get("link") or e.get("title")
        if not guid or await db.q("SELECT 1 FROM seen WHERE feed_id=? AND guid=?", (f["id"], guid), one=True):
            continue
        await db.x("INSERT OR IGNORE INTO seen VALUES(?,?)", (f["id"], guid))
        if not f["primed"]:
            continue  # birinchi tekshiruvda eski yangiliklarni joylamaymiz
        title, summary = e.get("title", ""), _clean(e.get("summary", ""), 500)
        if kws and not any(k in (title + " " + summary).lower() for k in kws):
            continue
        text = f"<b>{html.escape(title)}</b>"
        if summary:
            text += f"\n\n{html.escape(summary)}"
        if e.get("link"):
            text += f"\n\n{html.escape(e['link'])}"
        img = _image(e)
        try:
            if img:
                await send_post(bot, f["chat_id"], "photo", img, text)
            else:
                await send_post(bot, f["chat_id"], "text", None, text)
        except Exception:  # rasm yuklanmasa, matn bilan yuboramiz
            await send_post(bot, f["chat_id"], "text", None, text)
        await asyncio.sleep(3)
    if not f["primed"]:
        await db.x("UPDATE feeds SET primed=1 WHERE id=?", (f["id"],))


async def stats_loop(bot: Bot):
    while True:
        try:
            day = datetime.now(TZ).strftime("%Y-%m-%d")
            for c in await db.q("SELECT chat_id FROM channels"):
                try:
                    n = await bot.get_chat_member_count(c["chat_id"])
                    await db.x("INSERT INTO stats(chat_id,day,members) VALUES(?,?,?) "
                               "ON CONFLICT(chat_id,day) DO UPDATE SET members=excluded.members", (c["chat_id"], day, n))
                except Exception as e:  # noqa: BLE001
                    log.warning("stats %s: %s", c["chat_id"], e)
        except Exception:  # noqa: BLE001
            log.exception("stats")
        await asyncio.sleep(3600)
