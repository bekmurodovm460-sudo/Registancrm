// 📚 Uy vazifasi: Markaz boti (ustoz) va REGISTAN LC boti (o'quvchi/ota-ona) uchun umumiy yordamchilar
export type HwFile = { t: 'photo' | 'doc' | 'voice' | 'audio' | 'video'; id: string; name?: string; mime?: string; size?: number };
export const HW_MAX_FILES = 10;
export const HW_MAX_BYTES = 20 * 1024 * 1024;

export function hwFileOf(m: any): HwFile | null {
  if (m?.photo?.length) { const p = m.photo[m.photo.length - 1]; return { t: 'photo', id: p.file_id, size: p.file_size }; }
  if (m?.document) return { t: 'doc', id: m.document.file_id, name: String(m.document.file_name || '').slice(0, 120) || undefined, mime: m.document.mime_type, size: m.document.file_size };
  if (m?.voice) return { t: 'voice', id: m.voice.file_id, mime: m.voice.mime_type, size: m.voice.file_size };
  if (m?.audio) return { t: 'audio', id: m.audio.file_id, name: String(m.audio.file_name || '').slice(0, 120) || undefined, mime: m.audio.mime_type, size: m.audio.file_size };
  if (m?.video) return { t: 'video', id: m.video.file_id, mime: m.video.mime_type, size: m.video.file_size };
  return null;
}
// AI ko'ra oladigan fayl: rasm (jpeg/png/webp/gif) yoki PDF
export function hwAiKind(f: HwFile): { kind: 'image' | 'pdf'; mime: string } | null {
  if (f.t === 'photo') return { kind: 'image', mime: 'image/jpeg' };
  if (f.t !== 'doc') return null;
  const m = String(f.mime || '').toLowerCase(), n = String(f.name || '').toLowerCase();
  if (m === 'application/pdf' || n.endsWith('.pdf')) return { kind: 'pdf', mime: 'application/pdf' };
  if (['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(m)) return { kind: 'image', mime: m };
  if (/\.(jpe?g)$/.test(n)) return { kind: 'image', mime: 'image/jpeg' };
  if (n.endsWith('.png')) return { kind: 'image', mime: 'image/png' };
  return null;
}
export const hwFileIcon = (f: HwFile) => ({ photo: '🖼', doc: '📄', voice: '🎤', audio: '🎧', video: '🎬' }[f.t] || '📎');
export const hwMethod = (f: HwFile) => ({ photo: ['sendPhoto', 'photo'], doc: ['sendDocument', 'document'], voice: ['sendVoice', 'voice'], audio: ['sendAudio', 'audio'], video: ['sendVideo', 'video'] }[f.t] as [string, string]);
// Telegram javobidan yangi file_id
export function hwResultFile(f: HwFile, res: any): HwFile | null {
  if (!res) return null;
  if (f.t === 'photo' && res.photo?.length) return { ...f, id: res.photo[res.photo.length - 1].file_id };
  if (f.t === 'doc' && res.document) return { ...f, id: res.document.file_id };
  if (f.t === 'voice' && res.voice) return { ...f, id: res.voice.file_id };
  if (f.t === 'audio' && res.audio) return { ...f, id: res.audio.file_id };
  if (f.t === 'video' && res.video) return { ...f, id: res.video.file_id };
  if (res.document) return { ...f, t: 'doc', id: res.document.file_id };
  return null;
}
const TZ = 5 * 3600e3;
export const hwDue = (iso: string) => { const d = new Date(Date.parse(iso) + TZ).toISOString(); return `${d.slice(8, 10)}.${d.slice(5, 7)} ${d.slice(11, 16)}`; };
// Muddat: bugundan N kun keyin, mahalliy 21:00
export function hwDueAt(days: number, now = Date.now()) {
  const local = new Date(now + TZ);
  const d = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + days, 21, 0, 0) - TZ;
  return new Date(d).toISOString();
}
// AI javobidan ball va izoh (JSON yoki matn ichidagi JSON)
export function hwParseAi(text: string): { score: number; note: string } | null {
  const t = String(text || '');
  const i = t.indexOf('{'), j = t.lastIndexOf('}');
  if (i < 0 || j <= i) return null;
  try {
    const o = JSON.parse(t.slice(i, j + 1));
    const raw = Number(o.ball ?? o.score);
    if (!Number.isFinite(raw)) return null;
    const score = Math.max(0, Math.min(10, Math.round(raw)));
    const mistakes = (Array.isArray(o.xatolar) ? o.xatolar : []).map((x: unknown) => String(x).trim()).filter(Boolean).slice(0, 4);
    const note = [String(o.izoh || '').trim(), ...mistakes.map((x: string) => `• ${x}`)].filter(Boolean).join('\n').slice(0, 700);
    return { score, note };
  } catch { return null; }
}
