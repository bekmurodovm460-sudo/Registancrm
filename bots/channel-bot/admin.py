"""Bot ichidagi admin panel (faqat ADMIN_IDS)."""
import time
from datetime import datetime

from aiogram import Bot, F, Router
from aiogram.filters import Command, CommandStart
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import CallbackQuery, InlineKeyboardButton as B, InlineKeyboardMarkup as KB, Message

import db
from config import ADMIN_IDS, TZ
from posting import send_post

router = Router()
router.message.filter(F.chat.type == "private", F.from_user.id.in_(ADMIN_IDS))
router.callback_query.filter(F.from_user.id.in_(ADMIN_IDS))


class S(StatesGroup):
    add_channel = State()
    post_content = State()
    post_button = State()
    post_when = State()
    set_value = State()
    feed_url = State()
    feed_kw = State()


def menu():
    return KB(inline_keyboard=[
        [B(text="📝 Yangi post", callback_data="np")],
        [B(text="📺 Kanallar", callback_data="chs"), B(text="🗓 Rejalar", callback_data="plans")],
        [B(text="📡 RSS manbalar", callback_data="feeds"), B(text="📊 Statistika", callback_data="stats")],
    ])


def cancel_kb():
    return KB(inline_keyboard=[[B(text="✖️ Bekor qilish", callback_data="home")]])


@router.message(CommandStart())
@router.message(Command("menu"))
async def start(m: Message, state: FSMContext):
    await state.clear()
    await m.answer("Kanal boshqaruv boti. Nima qilamiz?", reply_markup=menu())


@router.callback_query(F.data == "home")
async def home(c: CallbackQuery, state: FSMContext):
    await state.clear()
    await c.message.answer("Asosiy menyu:", reply_markup=menu())
    await c.answer()


# ---------- kanallar ----------
async def channels_kb(prefix):
    rows = await db.q("SELECT chat_id,title FROM channels ORDER BY title")
    return KB(inline_keyboard=[[B(text=r["title"] or str(r["chat_id"]), callback_data=f"{prefix}:{r['chat_id']}")] for r in rows]
              + [[B(text="⬅️ Menyu", callback_data="home")]]), bool(rows)


@router.callback_query(F.data == "chs")
async def chs(c: CallbackQuery):
    kb, _ = await channels_kb("ch")
    kb.inline_keyboard.insert(0, [B(text="➕ Kanal qo'shish", callback_data="addch")])
    await c.message.answer("Kanallaringiz:", reply_markup=kb)
    await c.answer()


@router.callback_query(F.data == "addch")
async def addch(c: CallbackQuery, state: FSMContext):
    await state.set_state(S.add_channel)
    await c.message.answer("Avval botni kanalga ADMIN qiling (post joylash, a'zolarni qabul qilish huquqi bilan).\n"
                           "Keyin kanaldan istalgan postni shu yerga forward qiling yoki @username / ID yuboring.",
                           reply_markup=cancel_kb())
    await c.answer()


@router.message(S.add_channel)
async def addch_msg(m: Message, bot: Bot, state: FSMContext):
    ref = None
    if m.forward_origin and getattr(m.forward_origin, "chat", None):
        ref = m.forward_origin.chat.id
    elif m.text:
        ref = m.text.strip()
        if ref.lstrip("-").isdigit():
            ref = int(ref)
    if ref is None:
        return await m.answer("Kanaldan post forward qiling yoki @username yuboring.")
    try:
        chat = await bot.get_chat(ref)
        me = await bot.get_chat_member(chat.id, bot.id)
        if me.status != "administrator":
            return await m.answer("❌ Bot bu kanalda admin emas. Admin qilib, qayta yuboring.")
    except Exception as e:  # noqa: BLE001
        return await m.answer(f"❌ Kanal topilmadi yoki bot unga kira olmaydi: {e}")
    await db.x("INSERT INTO channels(chat_id,title,username,owner_id) VALUES(?,?,?,?) "
               "ON CONFLICT(chat_id) DO UPDATE SET title=excluded.title, username=excluded.username",
               (chat.id, chat.title, chat.username, m.from_user.id))
    await state.clear()
    await m.answer(f"✅ «{chat.title}» qo'shildi.", reply_markup=menu())


def panel_text(ch):
    return (f"📺 <b>{ch['title']}</b>\nID: <code>{ch['chat_id']}</code>\n"
            f"Muhokama guruhi: {ch['group_id'] or 'ulanmagan'}\n"
            f"Stop-so'zlar: {ch['stopwords'] or '—'}\nSalomlashuv: {ch['welcome'] or '—'}")


def panel_kb(ch):
    i = ch["chat_id"]
    on = lambda v: "✅" if v else "⬜️"  # noqa: E731
    return KB(inline_keyboard=[
        [B(text=f"{on(ch['auto_approve'])} Qo'shilish so'rovlarini avto-qabul", callback_data=f"tg:{i}:approve")],
        [B(text=f"{on(ch['ban_links'])} Guruhda havolalarni o'chirish", callback_data=f"tg:{i}:links")],
        [B(text="👋 Salomlashuv matni", callback_data=f"set:{i}:welcome"),
         B(text="🚫 Stop-so'zlar", callback_data=f"set:{i}:stopwords")],
        [B(text="🗑 Kanalni o'chirish", callback_data=f"rm:{i}"), B(text="⬅️ Menyu", callback_data="home")],
    ])


async def show_panel(msg, chat_id, edit=False):
    ch = await db.q("SELECT * FROM channels WHERE chat_id=?", (chat_id,), one=True)
    if not ch:
        return await msg.answer("Kanal topilmadi.")
    await (msg.edit_text if edit else msg.answer)(panel_text(ch), reply_markup=panel_kb(ch))


@router.callback_query(F.data.startswith("ch:"))
async def ch_open(c: CallbackQuery):
    await show_panel(c.message, int(c.data.split(":")[1]))
    await c.answer()


@router.callback_query(F.data.startswith("tg:"))
async def toggle(c: CallbackQuery):
    _, i, what = c.data.split(":")
    col = {"approve": "auto_approve", "links": "ban_links"}[what]
    await db.x(f"UPDATE channels SET {col}=1-{col} WHERE chat_id=?", (int(i),))
    await show_panel(c.message, int(i), edit=True)
    await c.answer("Saqlandi")


@router.callback_query(F.data.startswith("set:"))
async def set_ask(c: CallbackQuery, state: FSMContext):
    _, i, what = c.data.split(":")
    await state.set_state(S.set_value)
    await state.update_data(chat_id=int(i), what=what)
    hint = {"welcome": "Yangi a'zoga yuboriladigan salomlashuv matni (o'chirish uchun «-»):",
            "stopwords": "Stop-so'zlarni vergul bilan yozing (o'chirish uchun «-»):"}[what]
    await c.message.answer(hint, reply_markup=cancel_kb())
    await c.answer()


@router.message(S.set_value)
async def set_val(m: Message, state: FSMContext):
    d = await state.get_data()
    val = "" if (m.text or "").strip() == "-" else (m.text or "")
    await db.x(f"UPDATE channels SET {d['what']}=? WHERE chat_id=?", (val, d["chat_id"]))
    await state.clear()
    await show_panel(m, d["chat_id"])


@router.callback_query(F.data.startswith("rm:"))
async def rm(c: CallbackQuery):
    i = int(c.data.split(":")[1])
    for t in ("channels", "posts", "feeds", "stats"):
        await db.x(f"DELETE FROM {t} WHERE chat_id=?", (i,))
    await c.message.answer("Kanal o'chirildi.", reply_markup=menu())
    await c.answer()


# ---------- yangi post ----------
@router.callback_query(F.data == "np")
async def np(c: CallbackQuery):
    kb, has = await channels_kb("npc")
    await c.message.answer("Qaysi kanalga?" if has else "Avval kanal qo'shing.", reply_markup=kb)
    await c.answer()


@router.callback_query(F.data.startswith("npc:"))
async def np_channel(c: CallbackQuery, state: FSMContext):
    await state.set_state(S.post_content)
    await state.update_data(chat_id=int(c.data.split(":")[1]))
    await c.message.answer("Post tarkibini yuboring: matn, rasm, video yoki fayl (sarlavha bilan). "
                           "Formatlash (qalin, havola) saqlanadi.", reply_markup=cancel_kb())
    await c.answer()


@router.message(S.post_content)
async def np_content(m: Message, state: FSMContext):
    if m.photo:
        kind, fid = "photo", m.photo[-1].file_id
    elif m.video:
        kind, fid = "video", m.video.file_id
    elif m.animation:
        kind, fid = "animation", m.animation.file_id
    elif m.document:
        kind, fid = "document", m.document.file_id
    elif m.text:
        kind, fid = "text", None
    else:
        return await m.answer("Bu turdagi xabar qo'llab-quvvatlanmaydi.")
    await state.update_data(kind=kind, file_id=fid, text=m.html_text or "")
    await state.set_state(S.post_button)
    await m.answer("Tugma kerakmi? Shu ko'rinishda yozing:\n<code>Matn | https://havola</code>\nKerak bo'lmasa «-» yuboring.")


@router.message(S.post_button)
async def np_button(m: Message, state: FSMContext):
    t = (m.text or "").strip()
    bt = bu = None
    if t != "-":
        if "|" not in t or not t.split("|", 1)[1].strip().startswith(("http://", "https://", "tg://")):
            return await m.answer("Format: <code>Matn | https://havola</code> yoki «-»")
        bt, bu = (s.strip() for s in t.split("|", 1))
    await state.update_data(btn_text=bt, btn_url=bu)
    await state.set_state(S.post_when)
    await m.answer("Qachon joylaymiz? «hozir» yoki sana va vaqt: <code>25.12.2026 18:30</code> "
                   f"(vaqt mintaqasi: {TZ.key})")


@router.message(S.post_when)
async def np_when(m: Message, bot: Bot, state: FSMContext):
    t = (m.text or "").strip().lower()
    if t == "hozir":
        run_at = int(time.time())
    else:
        try:
            run_at = int(datetime.strptime(t, "%d.%m.%Y %H:%M").replace(tzinfo=TZ).timestamp())
        except ValueError:
            return await m.answer("Format noto'g'ri. Misol: <code>25.12.2026 18:30</code> yoki «hozir»")
        if run_at < time.time():
            return await m.answer("Bu vaqt o'tib ketgan. Kelajakdagi vaqtni yozing.")
    d = await state.get_data()
    await db.x("INSERT INTO posts(chat_id,kind,file_id,text,btn_text,btn_url,run_at) VALUES(?,?,?,?,?,?,?)",
               (d["chat_id"], d["kind"], d["file_id"], d["text"], d["btn_text"], d["btn_url"], run_at))
    await state.clear()
    await m.answer("✅ Navbatga qo'yildi." + (" Bir necha soniyada chiqadi." if t == "hozir" else ""), reply_markup=menu())


@router.callback_query(F.data == "plans")
async def plans(c: CallbackQuery):
    rows = await db.q("SELECT p.*, c.title FROM posts p LEFT JOIN channels c USING(chat_id) "
                      "WHERE status='pending' ORDER BY run_at LIMIT 20")
    if not rows:
        await c.message.answer("Rejalashtirilgan post yo'q.", reply_markup=menu())
    for p in rows:
        when = datetime.fromtimestamp(p["run_at"], TZ).strftime("%d.%m.%Y %H:%M")
        preview = (p["text"] or "")[:150]
        await c.message.answer(f"🗓 {when} → {p['title']}\n[{p['kind']}] {preview}",
                               reply_markup=KB(inline_keyboard=[[B(text="🗑 Bekor qilish", callback_data=f"pd:{p['id']}")]]))
    await c.answer()


@router.callback_query(F.data.startswith("pd:"))
async def post_del(c: CallbackQuery):
    await db.x("DELETE FROM posts WHERE id=? AND status='pending'", (int(c.data.split(":")[1]),))
    await c.message.edit_text("🗑 Bekor qilindi.")
    await c.answer()


# ---------- RSS ----------
@router.callback_query(F.data == "feeds")
async def feeds(c: CallbackQuery):
    rows = await db.q("SELECT f.*, c.title FROM feeds f LEFT JOIN channels c USING(chat_id)")
    await c.message.answer(f"📡 RSS manbalar: {len(rows)} ta. Yangi yozuvlar avtomatik kanalga joylanadi.",
                           reply_markup=KB(inline_keyboard=[[B(text="➕ Manba qo'shish", callback_data="addfeed")]]))
    for f in rows:
        await c.message.answer(f"→ {f['title']}\n{f['url']}\nSo'zlar filtri: {f['keywords'] or '—'}",
                               reply_markup=KB(inline_keyboard=[[B(text="🗑 O'chirish", callback_data=f"fd:{f['id']}")]]))
    await c.answer()


@router.callback_query(F.data == "addfeed")
async def addfeed(c: CallbackQuery):
    kb, has = await channels_kb("fc")
    await c.message.answer("Qaysi kanalga joylansin?" if has else "Avval kanal qo'shing.", reply_markup=kb)
    await c.answer()


@router.callback_query(F.data.startswith("fc:"))
async def feed_channel(c: CallbackQuery, state: FSMContext):
    await state.set_state(S.feed_url)
    await state.update_data(chat_id=int(c.data.split(":")[1]))
    await c.message.answer("RSS/Atom havolasini yuboring:", reply_markup=cancel_kb())
    await c.answer()


@router.message(S.feed_url)
async def feed_url(m: Message, state: FSMContext):
    if not (m.text or "").startswith(("http://", "https://")):
        return await m.answer("Havola http(s):// bilan boshlanishi kerak.")
    await state.update_data(url=m.text.strip())
    await state.set_state(S.feed_kw)
    await m.answer("Faqat shu so'zlar bor yangiliklarni joylash (vergul bilan) yoki barchasi uchun «-»:")


@router.message(S.feed_kw)
async def feed_kw(m: Message, state: FSMContext):
    d = await state.get_data()
    kw = "" if (m.text or "").strip() == "-" else (m.text or "")
    await db.x("INSERT INTO feeds(chat_id,url,keywords) VALUES(?,?,?)", (d["chat_id"], d["url"], kw))
    await state.clear()
    await m.answer("✅ Manba qo'shildi. Mavjud eski yangiliklar joylanmaydi, faqat yangilari.", reply_markup=menu())


@router.callback_query(F.data.startswith("fd:"))
async def feed_del(c: CallbackQuery):
    i = int(c.data.split(":")[1])
    await db.x("DELETE FROM feeds WHERE id=?", (i,))
    await db.x("DELETE FROM seen WHERE feed_id=?", (i,))
    await c.message.edit_text("🗑 Manba o'chirildi.")
    await c.answer()


# ---------- statistika ----------
@router.callback_query(F.data == "stats")
async def stats(c: CallbackQuery):
    out = []
    for ch in await db.q("SELECT chat_id,title FROM channels"):
        rows = await db.q("SELECT * FROM stats WHERE chat_id=? ORDER BY day DESC LIMIT 7", (ch["chat_id"],))
        if not rows:
            out.append(f"<b>{ch['title']}</b>\nMa'lumot hali yo'q (soatiga bir marta yig'iladi).")
            continue
        lines = [f"{r['day']}: {r['members']} a'zo (+{r['joins']} / −{r['leaves']})" for r in rows]
        out.append(f"<b>{ch['title']}</b>\n" + "\n".join(lines))
    await c.message.answer("\n\n".join(out) or "Kanal yo'q.", reply_markup=menu())
    await c.answer()
