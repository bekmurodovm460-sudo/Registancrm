// 📦 eng-unpack — English Department: ZIP/RAR arxivni ochib, fayllarni Telegram'ga qayta yuklaydi (file_id olish uchun).
// Faqat ichki chaqiruv (x-cron-secret) — markaz boti (edu-bot). Fayllar diskka va repoga yozilmaydi.
// Amallar: list {file_id} · send {file_id, chat_id, items:[{path, method, name}]} · listBytes {b64} (sinov)
import { getSecret, json, tg } from '../_shared/common.ts';
import { extractArc, listArc } from './arc.ts';

const TG_MAX = 20 * 1024 * 1024; // Bot API getFile chegarasi
const UP_MAX = 49 * 1024 * 1024; // multipart yuklash chegarasi

async function tgBytes(token: string, fileId: string): Promise<Uint8Array> {
  const f = await tg(token, 'getFile', { file_id: fileId });
  if (!f?.ok) throw new Error(/too big/i.test(String(f?.description)) ? 'Arxiv 20 MB dan katta — Telegram bot uni yuklab ololmaydi.' : `Faylni olib bo‘lmadi: ${f?.description || 'noma’lum xato'}`);
  if (Number(f.result?.file_size) > TG_MAX) throw new Error('Arxiv 20 MB dan katta — Telegram bot uni yuklab ololmaydi.');
  const r = await fetch(`https://api.telegram.org/file/bot${token}/${f.result.file_path}`, { signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`Faylni yuklab bo‘lmadi (HTTP ${r.status})`);
  return new Uint8Array(await r.arrayBuffer());
}
const MIME: Record<string, string> = { pdf: 'application/pdf', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', mp4: 'video/mp4', mov: 'video/quicktime', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };
const mimeOf = (n: string) => MIME[String(n.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';

/** Bitta faylni jim yuklash → file_id; xabar darhol o'chiriladi */
async function upload(token: string, chatId: string, name: string, method: string, bytes: Uint8Array) {
  if (bytes.length > UP_MAX) return { ok: false, error: '50 MB dan katta' };
  const M: Record<string, [string, string]> = { audio: ['sendAudio', 'audio'], video: ['sendVideo', 'video'], document: ['sendDocument', 'document'] };
  const [m, field] = M[method] || M.document;
  const send = async (mm: string, ff: string) => {
    const fd = new FormData();
    fd.append('chat_id', chatId);
    fd.append('disable_notification', 'true');
    if (mm === 'sendVideo') fd.append('supports_streaming', 'true');
    if (mm === 'sendDocument') fd.append('disable_content_type_detection', 'true');
    fd.append(ff, new Blob([bytes as BlobPart], { type: mimeOf(name) }), name.slice(-120) || 'file');
    return await tg(token, mm, fd);
  };
  let r = await send(m, field);
  if (!r?.ok && m !== 'sendDocument') r = await send('sendDocument', 'document'); // audio/video qabul qilinmasa — hujjat sifatida
  if (!r?.ok) return { ok: false, error: String(r?.description || 'yuklanmadi').slice(0, 200) };
  const msg = r.result;
  const [t, x] = msg.video ? ['video', msg.video] : msg.audio ? ['audio', msg.audio] : msg.voice ? ['voice', msg.voice] : ['document', msg.document || msg.animation];
  await tg(token, 'deleteMessage', { chat_id: chatId, message_id: msg.message_id }).catch(() => null);
  if (!x?.file_id) return { ok: false, error: 'file_id kelmadi' };
  return { ok: true, tg_type: t, file_id: x.file_id, file_unique_id: x.file_unique_id || null, mime: x.mime_type || mimeOf(name), size: x.file_size || bytes.length, title: x.title || null };
}

Deno.serve(async req => {
  const cron = await getSecret('cron_secret');
  if (!cron || req.headers.get('x-cron-secret') !== cron) return json({ ok: false, error: 'forbidden' }, 403);
  const b = await req.json().catch(() => ({}));
  try {
    switch (b.action) {
      case 'listBytes': {
        const bytes = Uint8Array.from(atob(String(b.b64 || '')), c => c.charCodeAt(0));
        const l = await listArc(bytes);
        const ex = b.extract ? await extractArc(bytes, l.entries.slice(0, 3).map(e => e.path)) : null;
        return json({ ok: true, ...l, extracted: ex ? [...ex].map(([k, v]) => ({ path: k, size: v.length })) : undefined });
      }
      case 'list': {
        const bytes = await tgBytes(await getSecret('edu_bot_token'), String(b.file_id || ''));
        return json({ ok: true, bytes: bytes.length, ...(await listArc(bytes)) });
      }
      case 'send': {
        const token = await getSecret('edu_bot_token');
        const items = (Array.isArray(b.items) ? b.items : []).slice(0, 20) as { path: string; method?: string; name?: string }[];
        if (!items.length || !b.chat_id) return json({ ok: false, error: 'items/chat_id yo‘q' }, 400);
        const bytes = await tgBytes(token, String(b.file_id || ''));
        const files = await extractArc(bytes, items.map(i => String(i.path)));
        const out: any[] = [];
        for (const it of items) {
          const f = files.get(String(it.path));
          if (!f) { out.push({ path: it.path, ok: false, error: 'arxivda topilmadi' }); continue; }
          if (!f.length) { out.push({ path: it.path, ok: false, error: 'bo‘sh fayl' }); continue; }
          const name = String(it.name || String(it.path).split('/').pop() || 'file');
          const r = await upload(token, String(b.chat_id), name, String(it.method || 'document'), f).catch(e => ({ ok: false, error: String((e as Error)?.message || e).slice(0, 200) }));
          out.push({ path: it.path, ...r });
          files.delete(String(it.path)); // xotirani bo'shatish
        }
        return json({ ok: true, items: out });
      }
      default: return json({ ok: false, error: 'unknown action' }, 400);
    }
  } catch (e) {
    return json({ ok: false, error: String((e as Error)?.message || e).slice(0, 300) });
  }
});
