import aiosqlite

from config import DB_PATH

SCHEMA = """
CREATE TABLE IF NOT EXISTS channels(
  chat_id INTEGER PRIMARY KEY, title TEXT, username TEXT, owner_id INTEGER,
  auto_approve INTEGER DEFAULT 0, welcome TEXT DEFAULT '',
  group_id INTEGER, ban_links INTEGER DEFAULT 0, stopwords TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS posts(
  id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER, kind TEXT, file_id TEXT, text TEXT,
  btn_text TEXT, btn_url TEXT, run_at INTEGER, status TEXT DEFAULT 'pending', error TEXT
);
CREATE TABLE IF NOT EXISTS feeds(
  id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER, url TEXT, keywords TEXT DEFAULT '',
  active INTEGER DEFAULT 1, primed INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS seen(feed_id INTEGER, guid TEXT, PRIMARY KEY(feed_id, guid));
CREATE TABLE IF NOT EXISTS stats(
  chat_id INTEGER, day TEXT, members INTEGER DEFAULT 0, joins INTEGER DEFAULT 0, leaves INTEGER DEFAULT 0,
  PRIMARY KEY(chat_id, day)
);
"""


async def init():
    async with aiosqlite.connect(DB_PATH) as db:
        await db.executescript(SCHEMA)
        await db.commit()


async def q(sql, args=(), one=False):
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        cur = await db.execute(sql, args)
        rows = await cur.fetchall()
        return (rows[0] if rows else None) if one else rows


async def x(sql, args=()):
    async with aiosqlite.connect(DB_PATH) as db:
        cur = await db.execute(sql, args)
        await db.commit()
        return cur.lastrowid
