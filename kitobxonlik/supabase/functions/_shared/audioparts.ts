// =========================================================
//  🎧 Bitta kitob — bir nechta audio qism
//  «O‘tkan kunlar 1-bob.mp3», «2-qism», «03 …», «Глава 4» → bitta kitobning qismlari.
//  ka_books.audio_file_id / audio_path doim 1-qismni ko'rsatadi (eski tekshiruvlar ishlashi uchun).
// =========================================================
import { admin } from './common.ts';

export type Part = { id: number; idx: number; title: string | null; file_id: string | null; path: string | null; duration: number | null; size?: number | null; r2_key?: string | null; sync?: string | null };
/** Telegram Bot API faqat ≤20 MB faylni yuklab bera oladi — kattasi Mini App pleyerida ochilmaydi */
export const TG_MAX = 20 * 1024 * 1024;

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
  const { data, error } = await admin.from('ka_audio_parts').select('id,idx,title,file_id,path,duration,size,r2_key,sync').eq('book_id', bookId).order('idx');
  return error ? [] : (data || []) as Part[];
}

/** Qism qo'shish (idx berilmasa — oxiriga). Eski yagona audio bo'lsa — u 1-qismga aylanadi. */
export async function addPart(bookId: number, p: { idx?: number | null; title?: string | null; fileId?: string | null; path?: string | null; duration?: number | null; size?: number | null; seq?: number | null }) {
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
  // Raqamli — o'z o'rniga; raqamsiz — oxiriga, bir yo'la yuborilganlar yuborilgan tartibda (bazada qulf bilan)
  const { data: idx, error } = await admin.rpc('ka_audio_add_part', {
    p_book: bookId, p_idx: p.idx && p.idx > 0 ? p.idx : null, p_title: p.title?.slice(0, 150) || null, p_file: p.fileId || null, p_path: p.path || null,
    p_dur: p.duration ? Math.round(p.duration) : null, p_size: p.size || null, p_seq: p.seq ?? null
  });
  if (error) return { ok: false, error: error.message };
  await syncFirst(bookId);
  const all = await listParts(bookId);
  return { ok: true, idx: Number(idx), count: all.length, total: all.reduce((s, x) => s + (x.duration || 0), 0), unknown: all.some(x => !x.duration), replaced: !!p.idx && parts.some(x => x.idx === p.idx), parts: all };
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

// =========================================================
//  ⏱ Davomiylikni aniqlash (faylning boshidagi ~64 KB dan) — pleyer hamma qismlarni yuklab o'tirmasligi uchun
// =========================================================
const BR: Record<string, number[]> = {
  '1-1': [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
  '1-2': [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
  '1-3': [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  '2-1': [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
  '2-2': [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
};
const SR: Record<number, number[]> = { 1: [44100, 48000, 32000], 2: [22050, 24000, 16000], 25: [11025, 12000, 8000] };

/** MP3 davomiyligi: Xing/Info yoki VBRI sarlavhasi, bo'lmasa CBR bo'yicha (fayl hajmi / bitreyt) */
export function mp3Duration(b: Uint8Array, fileSize: number): number | null {
  let i = 0;
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) i = 10 + ((b[6] & 0x7f) << 21 | (b[7] & 0x7f) << 14 | (b[8] & 0x7f) << 7 | (b[9] & 0x7f));
  const id3 = i;
  for (; i < b.length - 4; i++) {
    if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) continue;
    const vBits = (b[i + 1] >> 3) & 3, lBits = (b[i + 1] >> 1) & 3, brI = b[i + 2] >> 4, srI = (b[i + 2] >> 2) & 3;
    if (vBits === 1 || lBits === 0 || brI === 0 || brI === 15 || srI === 3) continue;
    const ver = vBits === 3 ? 1 : vBits === 2 ? 2 : 25, layer = 4 - lBits;
    const kbps = (ver === 1 ? BR[`1-${layer}`] : BR[layer === 1 ? '2-1' : '2-2'])[brI];
    const sr = SR[ver][srI];
    const spf = layer === 1 ? 384 : layer === 3 && ver !== 1 ? 576 : 1152;
    const mono = (b[i + 3] >> 6) === 3;
    // Xing / Info
    const xo = i + 4 + (ver === 1 ? (mono ? 17 : 32) : (mono ? 9 : 17));
    const tag = String.fromCharCode(b[xo], b[xo + 1], b[xo + 2], b[xo + 3]);
    if ((tag === 'Xing' || tag === 'Info') && (b[xo + 7] & 1)) {
      const frames = (b[xo + 8] << 24 | b[xo + 9] << 16 | b[xo + 10] << 8 | b[xo + 11]) >>> 0;
      if (frames) return frames * spf / sr;
    }
    // VBRI
    const vo = i + 36;
    if (String.fromCharCode(b[vo], b[vo + 1], b[vo + 2], b[vo + 3]) === 'VBRI') {
      const frames = (b[vo + 14] << 24 | b[vo + 15] << 16 | b[vo + 16] << 8 | b[vo + 17]) >>> 0;
      if (frames) return frames * spf / sr;
    }
    return kbps ? (fileSize - id3) * 8 / (kbps * 1000) : null;
  }
  return null;
}

/** Davomiyligi noma'lum Telegram qismlari: getFile + boshidagi 64 KB → bazaga yozish */
export async function fillDurations(parts: Part[], token: string) {
  const todo = parts.filter(p => !p.duration && p.file_id);
  if (!todo.length || !token) return parts;
  await Promise.all(todo.map(async p => {
    try {
      const gf = await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(p.file_id!)}`).then(r => r.json());
      if (!gf?.ok) return;
      const size = Number(gf.result.file_size || 0);
      const res = await fetch(`https://api.telegram.org/file/bot${token}/${gf.result.file_path}`, { headers: { Range: 'bytes=0-65535' } });
      if (!res.ok || !res.body) return;
      // Server Range'ni e'tiborsiz qoldirsa ham — faqat 64 KB o'qiymiz
      const reader = res.body.getReader(); const chunks: Uint8Array[] = []; let got = 0;
      while (got < 65536) { const { value, done } = await reader.read(); if (done || !value) break; chunks.push(value); got += value.length; }
      reader.cancel().catch(() => {});
      const buf = new Uint8Array(got); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; }
      const d = mp3Duration(buf, size || got);
      if (d && d > 1 && d < 24 * 3600) { p.duration = Math.round(d); await admin.from('ka_audio_parts').update({ duration: p.duration, size: size || null }).eq('id', p.id); }
    } catch (e) { console.error('duration', p.id, e); }
  }));
  return parts;
}
