"""Postni kanalga yuborish (admin panel, rejalashtiruvchi va RSS shu funksiyani ishlatadi)."""
from aiogram import Bot
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup


def button_markup(text, url):
    if text and url:
        return InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=text, url=url)]])
    return None


async def send_post(bot: Bot, chat_id, kind, file_id, text, btn_text=None, btn_url=None):
    kb = button_markup(btn_text, btn_url)
    text = text or ""
    if kind == "text":
        return await bot.send_message(chat_id, text or ".", reply_markup=kb)
    sender = {"photo": bot.send_photo, "video": bot.send_video, "document": bot.send_document,
              "animation": bot.send_animation}[kind]
    return await sender(chat_id, file_id, caption=text[:1024] or None, reply_markup=kb)
