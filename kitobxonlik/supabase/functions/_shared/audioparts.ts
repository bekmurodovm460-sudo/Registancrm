// =========================================================
//  🎧 Bitta kitob — bir nechta audio qism
//  «O‘tkan kunlar 1-bob.mp3», «2-qism», «03 …», «Глава 4» → bitta kitobning qismlari.
//  ka_books.audio_file_id / audio_path doim 1-qismni ko'rsatadi (eski tekshiruvlar ishlashi uchun).
// =========================================================
import { admin } from './common.ts';

export type Part = { id: number; idx: number; title: string | null; file_id: string | null; path: string | null; duration: number | null };

const WORD = "bob|qism|qisim|fasl|bo['‘’`ʻ]?lim|qism|part|chapter|ch|pt|track|глава|часть|гл|ч";
const RX = [
  new RegExp(`(\\d{1,3})\\s*[-–.]?\\s*(?:${WORD})(?![\\p{L}])\\.?`, 'iu'),            // «3-bob», «12 qism»
  new RegExp(`(?<![\\p{L}])(?:${WORD})\\.?\\s*[-–.#№]?\\s*(\\d{1,3})(?!\\d)`, 'iu'),         // «bob 3», «Глава 4», «part 2»
  /^\s*(\d{1,3})\s*[-–._)\]]\s*/u,                                           // «01 - …», «02. …», «3) …»
  /^\s*(\d{1,3})\s*$/u,                                                      // «07»
  /[\s_(\[-]+(\d{1,3})[)\]]?\s*$/u                                           // «… 03», «… (4)»
];

/** Nomdan qism raqami va kitobning asosiy nomini ajratish */
export function parsePart(name: string): { n: number; base: string } | null {
  const s = String(name || '').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  for (const rx of RX) {
    const m = rx.exec(s);
    if (!m) continue;
    const n = Number(m[1]);
    if (!n || n > 500) continue;
    // Yil (1990, 2024) yoki katta raqam emasligini tekshirish
    const base = (s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)).replace(/\s*[-–—|:,.]\s*$/u, '').replace(/^\s*[-–—|:,.]\s*/u, '').replace(/\s+/g, ' ').trim();
    return { n, base };
  }
  return null;
}

export async function listParts(bookId: number): Promise<Part[]> {
  const { data, error } = await admin.from('ka_audio_parts').select('id,idx,title,file_id,path,duration').eq('book_id', bookId).order('idx');
  return error ? [] : (data || []) as Part[];
}

/** Qism qo'shish (idx berilmasa — oxiriga). Eski yagona audio bo'lsa — u 1-qismga aylanadi. */
export async function addPart(bookId: number, p: { idx?: number | null; title?: string | null; fileId?: string | null; path?: string | null; duration?: number | null; size?: number | null }) {
  let parts = await listParts(bookId);
  if (!parts.length) {
    const { data: b } = await admin.from('ka_books').select('audio_file_id,audio_path').eq('id', bookId).maybeSingle();
    const same = (p.fileId && b?.audio_file_id === p.fileId) || (p.path && b?.audio_path === p.path);
    // Eski yagona faylni 1-qism sifatida saqlab qolamiz (yangi fayl o'zi 1-qism bo'lmasa)
    if ((b?.audio_file_id || b?.audio_path) && !same && p.idx !== 1) {
      await admin.from('ka_audio_parts').insert({ book_id: bookId, idx: 1, title: null, file_id: b.audio_file_id, path: b.audio_path });
      parts = await listParts(bookId);
    }
  }
  const idx = p.idx && p.idx > 0 ? p.idx : (parts.at(-1)?.idx || 0) + 1;
  const row = { book_id: bookId, idx, title: p.title?.slice(0, 150) || null, file_id: p.fileId || null, path: p.path || null, duration: p.duration ? Math.round(p.duration) : null, size: p.size || null };
  const { error } = await admin.from('ka_audio_parts').upsert(row, { onConflict: 'book_id,idx' });
  if (error) return { ok: false, error: error.message };
  await syncFirst(bookId);
  const all = await listParts(bookId);
  return { ok: true, idx, count: all.length, total: all.reduce((s, x) => s + (x.duration || 0), 0), unknown: all.some(x => !x.duration), replaced: parts.some(x => x.idx === idx) };
}

/** ka_books.audio_* ← 1-qism (bo'lmasa tozalanadi) */
export async function syncFirst(bookId: number) {
  const parts = await listParts(bookId);
  const f = parts[0];
  await admin.from('ka_books').update({ audio_file_id: f?.file_id || null, audio_path: f?.path || null, active: true }).eq('id', bookId);
}

/** Hammasini o'chirib, faqat bitta faylni qoldirish */
export async function keepSingle(bookId: number, fileId: string | null, path: string | null) {
  await admin.from('ka_audio_parts').delete().eq('book_id', bookId);
  await admin.from('ka_books').update({ audio_file_id: fileId, audio_path: path }).eq('id', bookId);
}

export const durFmt = (s: number) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
