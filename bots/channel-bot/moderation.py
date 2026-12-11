"""Moderatsiya: qo'shilish so'rovlari, a'zolar hisobi, muhokama guruhida spam o'chirish."""
from datetime import datetime

from aiogram import Bot, F, Router
from aiogram.enums import ChatMemberStatus
from aiogram.types import ChatJoinRequest, ChatMemberUpdated, Message

import db
from config import ADMIN_IDS, TZ

router = Router()
JOINED = {ChatMemberStatus.MEMBER, ChatMemberStatus.ADMINISTRATOR, ChatMemberStatus.CREATOR}


def today():
    return datetime.now(TZ).strftime("%Y-%m-%d")


async def bump(chat_id, col):
    await db.x(f"INSERT INTO stats(chat_id,day,{col}) VALUES(?,?,1) "
               f"ON CONFLICT(chat_id,day) DO UPDATE SET {col}={col}+1", (chat_id, today()))


@router.chat_join_request()
async def join_request(req: ChatJoinRequest, bot: Bot):
    ch = await db.q("SELECT * FROM channels WHERE chat_id=?", (req.chat.id,), one=True)
    if not ch or not ch["auto_approve"]:
        return
    await req.approve()
    if ch["welcome"]:
        try:
            await bot.send_message(req.from_user.id, ch["welcome"])
        except Exception:  # noqa: BLE001  (foydalanuvchi botga yozmagan bo'lishi mumkin)
            pass


@router.chat_member()
async def member_update(ev: ChatMemberUpdated):
    if not await db.q("SELECT 1 FROM channels WHERE chat_id=?", (ev.chat.id,), one=True):
        return
    was, now = ev.old_chat_member.status in JOINED, ev.new_chat_member.status in JOINED
    if now and not was:
        await bump(ev.chat.id, "joins")
    elif was and not now:
        await bump(ev.chat.id, "leaves")


@router.message(F.chat.type.in_({"group", "supergroup"}), F.text.startswith("/linkgroup"))
async def link_group(m: Message, bot: Bot):
    """Guruhda: /linkgroup <kanal_id> — shu guruhni kanalning muhokama guruhi qilib bog'laydi."""
    if m.from_user.id not in ADMIN_IDS:
        return
    parts = (m.text or "").split()
    if len(parts) != 2 or not parts[1].lstrip("-").isdigit():
        return await m.reply("Ishlatilishi: /linkgroup <kanal_id>  (kanal ID ni botning Kanallar bo'limidan oling)")
    ch = await db.q("SELECT 1 FROM channels WHERE chat_id=?", (int(parts[1]),), one=True)
    if not ch:
        return await m.reply("Bunday kanal botda yo'q.")
    await db.x("UPDATE channels SET group_id=? WHERE chat_id=?", (m.chat.id, int(parts[1])))
    await m.reply("✅ Guruh bog'landi. Bot admin bo'lib, xabarlarni o'chirish huquqiga ega bo'lishi kerak.")


@router.message(F.chat.type.in_({"group", "supergroup"}))
async def group_guard(m: Message, bot: Bot):
    ch = await db.q("SELECT * FROM channels WHERE group_id=?", (m.chat.id,), one=True)
    if not ch or m.is_automatic_forward or not m.from_user:
        return
    text = (m.text or m.caption or "")
    ents = (m.entities or []) + (m.caption_entities or [])
    bad = False
    if ch["ban_links"] and any(e.type in ("url", "text_link", "mention") for e in ents):
        bad = True
    words = [w.strip().lower() for w in (ch["stopwords"] or "").split(",") if w.strip()]
    if any(w in text.lower() for w in words):
        bad = True
    if not bad:
        return
    member = await bot.get_chat_member(m.chat.id, m.from_user.id)
    if member.status in (ChatMemberStatus.ADMINISTRATOR, ChatMemberStatus.CREATOR) or m.from_user.id in ADMIN_IDS:
        return
    try:
        await m.delete()
    except Exception:  # noqa: BLE001
        pass
