// =========================================================
// 🗓 Dars jadvali PDF — Edutizim guruhlaridan (crm_edu_groups, har soatda yangilanadi)
// A4 landshaft: Toq kunlar (Du·Ch·Ju) va Juft kunlar (Se·Pa·Sh) — xona × soat jadvali
// =========================================================
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'npm:pdf-lib@1.17.1';
import fontkit from 'npm:@pdf-lib/fontkit@1.1.1';

const FONT_BASE = 'https://raw.githubusercontent.com/bekmurodovm460-sudo/Registancrm/refs/heads/claude/html-site-web-platform-pltyl0/brand/fonts/';
let fontCache: { r: Uint8Array; b: Uint8Array } | null = null;
export async function fonts() {
  if (!fontCache) {
    const [r, b] = await Promise.all(['DejaVuSansCondensed.ttf', 'DejaVuSansCondensed-Bold.ttf'].map(async f => {
      const res = await fetch(FONT_BASE + f);
      if (!res.ok) throw new Error(`Shrift yuklanmadi: ${f} (${res.status})`);
      return new Uint8Array(await res.arrayBuffer());
    }));
    fontCache = { r, b };
  }
  return fontCache;
}

export type Lesson = { id: string; name: string; room: string; start: string; end: string; days: number[]; course: string; sub: string; teacher: string; teacherId: string; students: number; branchId: string; branchName: string; manual?: boolean };

// Edutizim kunlari: 1 = Yakshanba … 7 = Shanba → [2,4,6] = Du·Ch·Ju (toq), [3,5,7] = Se·Pa·Sh (juft)
const DAY_UZ: Record<number, string> = { 1: 'Ya', 2: 'Du', 3: 'Se', 4: 'Ch', 5: 'Pa', 6: 'Ju', 7: 'Sh' };
export function toLessons(rows: any[]): Lesson[] {
  return rows.filter(r => (r.data?.state || 'active') === 'active').map(r => {
    const d = r.data || {};
    const t = d.teacher || {};
    return {
      id: String(r.id), name: String(d.name || r.name || '').replace(/\s+/g, ' ').trim(),
      room: String(d.room?.name || 'Xonasiz').replace(/\s+/g, ' ').trim(),
      start: String(d.courseShift?.startHour || '').trim(), end: String(d.courseShift?.endHour || '').trim(),
      days: (d.courseDay?.days || []).map(Number), course: String(d.course?.name || '').replace(/\s*\(.*?\)\s*/g, ' ').trim(),
      sub: String(d.subCourse?.name || '').trim(), teacher: [t.firstName, t.lastName].filter(Boolean).join(' ').trim(), teacherId: String(d.teacherId || t._id || ''),
      students: Number(d.students) || 0, branchId: String(d._branch?.id || d.branchId || ''), branchName: String(d._branch?.name || '').trim()
    };
  });
}
export const daysLabel = (days: number[]) => days.slice().sort().map(d => DAY_UZ[d] || '?').join('·');
const roomNo = (r: string) => { const m = r.match(/\d+/); return m ? Number(m[0]) : 999; };
const tmin = (s: string) => { const [h, m] = s.split(':').map(Number); return (h || 0) * 60 + (m || 0); };

function wrap(text: string, font: PDFFont, size: number, width: number, maxLines: number) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (font.widthOfTextAtSize(t, size) <= width) cur = t;
    else { if (cur) lines.push(cur); cur = w; }
    if (lines.length >= maxLines) break;
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines.map(l => { while (font.widthOfTextAtSize(l, size) > width && l.length > 1) l = l.slice(0, -2) + '…'; return l; });
}

const C = {
  navy: rgb(0.06, 0.12, 0.27), orange: rgb(0.95, 0.39, 0.16), cream: rgb(0.984, 0.969, 0.949), line: rgb(0.82, 0.84, 0.88),
  text: rgb(0.1, 0.12, 0.16), muted: rgb(0.42, 0.45, 0.5), white: rgb(1, 1, 1), red: rgb(0.86, 0.15, 0.15), redBg: rgb(1, 0.93, 0.93),
  course: { 'Ingliz': rgb(0.9, 0.95, 1), 'Matem': rgb(0.93, 0.98, 0.92), 'Rus': rgb(1, 0.95, 0.9), 'Nemis': rgb(0.96, 0.93, 1), 'Turk': rgb(1, 0.93, 0.95), 'Kimyo': rgb(0.93, 0.99, 0.98), 'Biolog': rgb(0.94, 0.99, 0.93), 'Tarix': rgb(0.99, 0.97, 0.9), 'Ona': rgb(0.97, 0.95, 0.92) } as Record<string, any>
};
const bgOf = (course: string) => { for (const k of Object.keys(C.course)) if (course.includes(k)) return C.course[k]; return rgb(0.96, 0.96, 0.97); };

function header(page: PDFPage, F: { r: PDFFont; b: PDFFont }, title: string, sub: string, stamp: string) {
  const { width, height } = page.getSize();
  page.drawRectangle({ x: 0, y: height - 46, width, height: 46, color: C.navy });
  page.drawRectangle({ x: 0, y: height - 49, width, height: 3, color: C.orange });
  page.drawText('REGISTAN LC · Dars jadvali', { x: 24, y: height - 30, size: 15, font: F.b, color: C.white });
  page.drawText(title, { x: 250, y: height - 30, size: 13, font: F.b, color: C.orange });
  const sw = F.r.widthOfTextAtSize(stamp, 8.5);
  page.drawText(stamp, { x: width - 24 - sw, y: height - 22, size: 8.5, font: F.r, color: C.white });
  const s2w = F.r.widthOfTextAtSize(sub, 8.5);
  page.drawText(sub, { x: width - 24 - s2w, y: height - 35, size: 8.5, font: F.r, color: rgb(0.8, 0.84, 0.92) });
}

/** PDF: har kun turi (toq/juft) uchun xona × soat jadvali; teacherId berilsa — faqat shu ustoz darslari (ro'yxat ko'rinishida) */
export async function schedulePdf(lessons: Lesson[], opts: { stamp: string; title?: string; teacherId?: string } ) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const f = await fonts();
  const F = { r: await doc.embedFont(f.r, { subset: true }), b: await doc.embedFont(f.b, { subset: true }) };
  doc.setTitle('Registan LC — Dars jadvali'); doc.setAuthor('Registan · Markaz bot');
  const list = opts.teacherId ? lessons.filter(l => l.teacherId === opts.teacherId) : lessons;
  const patterns = new Map<string, Lesson[]>();
  list.forEach(l => { const k = daysLabel(l.days) || '—'; (patterns.get(k) || patterns.set(k, []).get(k)!).push(l); });
  const order = [...patterns.keys()].sort((a, b) => (a.startsWith('Du') ? 0 : a.startsWith('Se') ? 1 : 2) - (b.startsWith('Du') ? 0 : b.startsWith('Se') ? 1 : 2) || a.localeCompare(b));
  const PW = 841.89, PH = 595.28, M = 18;
  let conflicts = 0;
  for (const key of order) {
    const ls = patterns.get(key)!;
    const name = key === 'Du·Ch·Ju' ? 'Toq kunlar' : key === 'Se·Pa·Sh' ? 'Juft kunlar' : 'Kunlar';
    const full = key.split('·').map(d => ({ Du: 'Dushanba', Se: 'Seshanba', Ch: 'Chorshanba', Pa: 'Payshanba', Ju: 'Juma', Sh: 'Shanba', Ya: 'Yakshanba' } as Record<string, string>)[d] || d).join(' · ');
    const page = doc.addPage([PW, PH]);
    page.drawRectangle({ x: 0, y: 0, width: PW, height: PH, color: C.cream });
    header(page, F, `${name} — ${full}`, `${ls.length} guruh · ${ls.reduce((a, l) => a + l.students, 0)} o‘quvchi${opts.title ? ' · ' + opts.title : ''}`, opts.stamp);
    const rooms = [...new Set(ls.map(l => l.room))].sort((a, b) => roomNo(a) - roomNo(b) || a.localeCompare(b));
    const slots = [...new Set(ls.map(l => `${l.start}–${l.end}`))].sort((a, b) => tmin(a) - tmin(b) || a.localeCompare(b));
    const top = PH - 62, bottom = 30, timeW = 58;
    const colW = Math.min(190, (PW - 2 * M - timeW) / Math.max(1, rooms.length));
    const tableW = timeW + colW * rooms.length;
    const headH = 20, rowH = Math.min(rooms.length <= 3 ? 70 : 120, (top - bottom - headH) / Math.max(1, slots.length));
    // Sarlavha qatori (xonalar)
    page.drawRectangle({ x: M, y: top - headH, width: tableW, height: headH, color: C.navy });
    page.drawText('Vaqt', { x: M + 8, y: top - 14, size: 9, font: F.b, color: C.white });
    rooms.forEach((r, i) => {
      const w = F.b.widthOfTextAtSize(r, 9);
      page.drawText(r, { x: M + timeW + i * colW + (colW - w) / 2, y: top - 14, size: 9, font: F.b, color: C.white });
    });
    slots.forEach((slot, si) => {
      const y = top - headH - (si + 1) * rowH;
      page.drawRectangle({ x: M, y, width: timeW, height: rowH, color: rgb(0.93, 0.94, 0.96), borderColor: C.line, borderWidth: 0.5 });
      const [a, b] = slot.split('–');
      page.drawText(a, { x: M + 8, y: y + rowH / 2 + 2, size: 10, font: F.b, color: C.navy });
      page.drawText(b, { x: M + 8, y: y + rowH / 2 - 10, size: 8.5, font: F.r, color: C.muted });
      rooms.forEach((room, ri) => {
        const x = M + timeW + ri * colW;
        const here = ls.filter(l => l.room === room && `${l.start}–${l.end}` === slot);
        const clash = here.length > 1;
        if (clash) conflicts++;
        page.drawRectangle({ x, y, width: colW, height: rowH, color: here.length ? (clash ? C.redBg : bgOf(here[0].course)) : C.white, borderColor: clash ? C.red : C.line, borderWidth: clash ? 1.2 : 0.5 });
        let cy = y + rowH - 11;
        const inner = colW - 8;
        for (const l of here) {
          if (cy < y + 6) break;
          for (const t of wrap(l.name, F.b, 7.6, inner, 2)) { page.drawText(t, { x: x + 4, y: cy, size: 7.6, font: F.b, color: clash ? C.red : C.navy }); cy -= 9; }
          const meta = [l.course, l.sub].filter(Boolean).join(' · ');
          if (meta && cy >= y + 6) for (const t of wrap(meta, F.r, 6.8, inner, 2)) { if (cy < y + 6) break; page.drawText(t, { x: x + 4, y: cy, size: 6.8, font: F.r, color: C.text }); cy -= 8; }
          for (const t of wrap(`${l.teacher} · ${l.students} o‘q.`, F.r, 6.8, inner, 2)) { if (cy < y + 6) break; page.drawText(t, { x: x + 4, y: cy, size: 6.8, font: F.r, color: C.muted }); cy -= 8; }
          cy -= 2;
        }
      });
    });
    const foot = `Manba: Edutizim (har soatda yangilanadi) · Botda “🔄 Yangilash” — eng so‘nggi holat${conflicts ? ' · Qizil katak — bir xona va vaqtda 2+ guruh' : ''}`;
    page.drawText(foot.replace('🔄 ', ''), { x: M, y: 12, size: 7.5, font: F.r, color: C.muted });
  }
  if (!order.length) {
    const page = doc.addPage([PW, PH]);
    page.drawRectangle({ x: 0, y: 0, width: PW, height: PH, color: C.cream });
    header(page, F, opts.title || '', '', opts.stamp);
    page.drawText('Aktiv guruh topilmadi.', { x: 40, y: PH / 2, size: 16, font: F.b, color: C.navy });
  }
  // Ustozlar bo'yicha qisqa ro'yxat (umumiy jadvalda)
  if (!opts.teacherId && list.length) {
    const byT = new Map<string, Lesson[]>();
    list.forEach(l => (byT.get(l.teacher || '—') || byT.set(l.teacher || '—', []).get(l.teacher || '—')!).push(l));
    const teachers = [...byT.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    let page = doc.addPage([PW, PH]);
    page.drawRectangle({ x: 0, y: 0, width: PW, height: PH, color: C.cream });
    header(page, F, 'Ustozlar bo‘yicha', `${teachers.length} ustoz · ${list.length} guruh`, opts.stamp);
    const colX = [M, M + PW / 2 - 6];
    let col = 0, y = PH - 70;
    for (const [t, ls] of teachers) {
      const need = 16 + ls.length * 11;
      if (y - need < 24) { if (col === 0) { col = 1; y = PH - 70; } else { page = doc.addPage([PW, PH]); page.drawRectangle({ x: 0, y: 0, width: PW, height: PH, color: C.cream }); header(page, F, 'Ustozlar bo‘yicha (davomi)', '', opts.stamp); col = 0; y = PH - 70; } }
      const x = colX[col];
      page.drawText(`${t} — ${ls.length} guruh, ${ls.reduce((a, l) => a + l.students, 0)} o‘quvchi`, { x, y, size: 9.5, font: F.b, color: C.navy });
      y -= 13;
      ls.sort((a, b) => a.days[0] - b.days[0] || tmin(a.start) - tmin(b.start)).forEach(l => {
        page.drawText(wrap(`${daysLabel(l.days)}  ${l.start}–${l.end}  ·  ${l.room}  ·  ${l.name}  ·  ${[l.course, l.sub].filter(Boolean).join(' · ')}`, F.r, 8, PW / 2 - 30, 1)[0] || '', { x: x + 8, y, size: 8, font: F.r, color: C.text });
        y -= 11;
      });
      y -= 5;
    }
  }
  return { bytes: await doc.save(), groups: list.length, conflicts, patterns: order.length };
}

// =========================================================
// 👩‍🏫 O'quv jarayoni jadvali (ustozlar to'ldiradi) — har ustoz bo'limi, har guruh bitta qator:
// kun · vaqt | guruh · xona | daraja | unit · mavzu | bosqich (Boshi → O'rtasi → Oxiri) | o'quvchi | yangilangan.
// Daraja/bosqich/unit/mavzu — ustoz Markaz botida kiritadi; vaqt, xona, o'quvchi soni — Edutizim.
// =========================================================
export type Progress = { level?: string | null; stage?: string | null; unit?: string | null; unit_kind?: string | null; topic?: string | null; note?: string | null; updated_at?: string | null };
export const STAGE_UZ: Record<string, string> = { new: 'Yangi ochilgan', start: 'Boshi', mid: 'O‘rtasi', end: 'Oxiri' };
const STAGE_C: Record<string, any> = { new: rgb(0.16, 0.42, 0.85), start: rgb(0.1, 0.56, 0.3), mid: rgb(0.86, 0.52, 0.02), end: rgb(0.85, 0.2, 0.14), none: rgb(0.66, 0.68, 0.72) };
const STAGE_N: Record<string, number> = { new: 0, start: 1, mid: 2, end: 3 };
// Fan profili: ingliz tili → Unit; boshqa tillar va SAT → Dars; abituriyent fanlari → Mavzu (ustoz Bob'ga ham almashtira oladi)
export type SubjProfile = 'eng' | 'lang' | 'sat' | 'abit';
export const subjectProfile = (course: string, name = ''): SubjProfile => {
  const s = `${course || ''} ${name || ''}`;
  if (/\bsat\b/i.test(s)) return 'sat';
  if (/ingliz|english|ielts|cefr/i.test(course || s)) return 'eng';
  if (/\brus\b|turk|nemis|koreys|arab|fransuz|xitoy|yapon|ispan/i.test(s)) return 'lang';
  return 'abit';
};
export const UNIT_KINDS: Record<string, string> = { unit: 'Unit', dars: 'Dars', mavzu: 'Mavzu', bob: 'Bob' };
export const unitKindOf = (course: string, name = '') => ({ eng: 'unit', lang: 'dars', sat: 'dars', abit: 'mavzu' } as Record<SubjProfile, string>)[subjectProfile(course, name)];
export const unitLabel = (u?: string | null, kind?: string | null) => {
  const s = String(u || '').trim();
  if (!s || !/^\d+$/.test(s)) return s;
  const k = kind && UNIT_KINDS[kind] ? kind : 'unit';
  return k === 'unit' ? `Unit ${s}` : `${s}-${k}`;
};
export const isFilled = (p?: Progress | null) => !!(p && (p.stage || p.unit || p.topic));
const DAYC = { toq: rgb(0.03, 0.52, 0.58), juft: rgb(0.44, 0.29, 0.74), other: rgb(0.42, 0.45, 0.5) };
const dayKind = (days: number[]): [string, any] => { const lb = daysLabel(days); if ([2, 3, 4, 5, 6, 7].every(d => days.includes(d))) return ['Har kuni', DAYC.other]; return lb === 'Du·Ch·Ju' ? ['Toq', DAYC.toq] : lb === 'Se·Pa·Sh' ? ['Juft', DAYC.juft] : [lb || '—', DAYC.other]; };
function rrect(w: number, h: number, r: number) {
  return `M ${r},0 H ${w - r} Q ${w},0 ${w},${r} V ${h - r} Q ${w},${h} ${w - r},${h} H ${r} Q 0,${h} 0,${h - r} V ${r} Q 0,0 ${r},0 Z`;
}
const fit = (t: string, font: PDFFont, size: number, w: number) => { let s = String(t || ''); while (s.length > 1 && font.widthOfTextAtSize(s, size) > w) s = s.slice(0, -2) + '…'; return s; };
const ddmm = (iso?: string | null) => { if (!iso) return ''; const d = new Date(new Date(iso).getTime() + 5 * 3600_000); return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };

export async function teacherBoardPdf(lessons: Lesson[], prog: Map<string, Progress>, opts: { stamp: string; branch: string; teacherId?: string; title?: string }) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const f = await fonts();
  const F = { r: await doc.embedFont(f.r, { subset: true }), b: await doc.embedFont(f.b, { subset: true }) };
  doc.setTitle(`Registan LC — ${opts.branch} o‘quv jarayoni`); doc.setAuthor('Registan · Markaz bot');
  const list = opts.teacherId ? lessons.filter(l => l.teacherId === opts.teacherId) : lessons;
  const byT = new Map<string, Lesson[]>();
  list.forEach(l => { const k = l.teacherId || l.teacher || '—'; (byT.get(k) || byT.set(k, []).get(k)!).push(l); });
  const isEng = (ls: Lesson[]) => ls.some(l => /ingliz|english|ielts/i.test(l.course));
  const teachers = [...byT.values()].sort((a, b) => Number(isEng(b)) - Number(isEng(a)) || a[0].course.localeCompare(b[0].course) || a[0].teacher.localeCompare(b[0].teacher));
  const dOrd = (l: Lesson) => { const k = dayKind(l.days)[0]; return k === 'Toq' ? 0 : k === 'Juft' ? 1 : 2; };
  teachers.forEach(ls => ls.sort((a, b) => dOrd(a) - dOrd(b) || tmin(a.start) - tmin(b.start)));
  const filledN = list.filter(l => isFilled(prog.get(l.id))).length;
  const stN: Record<string, number> = { new: 0, start: 0, mid: 0, end: 0, none: 0 };
  list.forEach(l => { const st = prog.get(l.id)?.stage; stN[st && STAGE_C[st] ? st : 'none']++; });
  const PW = 841.89, PH = 595.28, M = 22, W = PW - 2 * M;
  const widths = { time: 112, grp: 140, lvl: 120, topic: 0, stage: 120, cnt: 44, upd: 56 };
  widths.topic = W - (widths.time + widths.grp + widths.lvl + widths.stage + widths.cnt + widths.upd);
  const keys = ['time', 'grp', 'lvl', 'topic', 'stage', 'cnt', 'upd'] as const;
  const X: Record<string, number> = {};
  keys.reduce((x, k) => (X[k] = x, x + widths[k]), M);
  const TITLES: Record<string, string> = { time: 'KUN · VAQT', grp: 'GURUH · XONA', lvl: 'DARAJA', topic: 'QAYERGACHA · MAVZU', stage: 'BOSQICH', cnt: 'O‘QUVCHI', upd: 'YANGILANDI' };
  const RH = 26, SH = 24, CH = 17, TOP = PH - 62, BOT = 40;
  const pages: PDFPage[] = [];
  let page!: PDFPage, y = 0;
  const title = opts.title || `${opts.branch} — o‘quv jarayoni`;
  const newPage = () => {
    page = doc.addPage([PW, PH]);
    page.drawRectangle({ x: 0, y: 0, width: PW, height: PH, color: C.white });
    header(page, F, title, `${teachers.length} ustoz · to‘ldirilgan ${list.length ? Math.round(filledN / list.length * 100) : 0}%`, opts.stamp);
    pages.push(page);
    y = TOP;
  };
  const colHeader = () => {
    page.drawRectangle({ x: M, y: y - CH, width: W, height: CH, color: rgb(0.95, 0.96, 0.98) });
    for (const k of keys) {
      const t = TITLES[k], ww = F.b.widthOfTextAtSize(t, 6.6);
      const tx = k === 'cnt' || k === 'upd' ? X[k] + (widths[k] - ww) / 2 : X[k] + 8;
      page.drawText(t, { x: tx, y: y - CH + 5.6, size: 6.6, font: F.b, color: C.muted });
    }
    y -= CH;
  };
  const tile = (x: number, w: number, label: string, value: string, sub: string) => {
    page.drawSvgPath(rrect(w, 50, 8), { x, y, color: rgb(0.97, 0.975, 0.985), borderColor: C.line, borderWidth: 0.6 });
    page.drawText(label, { x: x + 12, y: y - 14, size: 7.5, font: F.b, color: C.muted });
    page.drawText(value, { x: x + 12, y: y - 34, size: 17, font: F.b, color: C.navy });
    if (sub) page.drawText(fit(sub, F.r, 7.5, w - 24 - F.b.widthOfTextAtSize(value, 17)), { x: x + 18 + F.b.widthOfTextAtSize(value, 17), y: y - 33, size: 7.5, font: F.r, color: C.muted });
  };
  newPage();
  // Yuqorida: faqat to'ldirilganlik va bosqichlar (guruh/o'quvchi soni ko'rsatilmaydi)
  if (!opts.teacherId || list.length) {
    const tw = (W - 10) / 2;
    const pct = list.length ? Math.round(filledN / list.length * 100) : 0;
    tile(M, tw, 'TO‘LDIRILGAN', `${pct}%`, 'daraja · qayergacha · mavzu (ustozlar kiritadi)');
    const bx = M + 12, bw = tw - 24;
    page.drawSvgPath(rrect(bw, 4, 2), { x: bx, y: y - 41, color: rgb(0.88, 0.89, 0.92) });
    if (pct) page.drawSvgPath(rrect(Math.max(4, bw * pct / 100), 4, 2), { x: bx, y: y - 41, color: pct === 100 ? STAGE_C.start : C.orange });
    // Bosqichlar taqsimoti
    const sx = M + tw + 10;
    page.drawSvgPath(rrect(tw, 50, 8), { x: sx, y, color: rgb(0.97, 0.975, 0.985), borderColor: C.line, borderWidth: 0.6 });
    page.drawText('BOSQICHLAR', { x: sx + 12, y: y - 14, size: 7.5, font: F.b, color: C.muted });
    let cx = sx + 12;
    const sbw = tw - 24;
    for (const k of ['new', 'start', 'mid', 'end', 'none']) {
      if (!stN[k] || !list.length) continue;
      const w = sbw * stN[k] / list.length;
      page.drawRectangle({ x: cx, y: y - 27, width: Math.max(0.5, w - 1), height: 7, color: STAGE_C[k] });
      cx += w;
    }
    let lx = sx + 12;
    for (const [k, t] of [['new', 'Yangi'], ['start', 'Boshi'], ['mid', 'O‘rta'], ['end', 'Oxiri'], ['none', '—']]) {
      const s = list.length ? `${t} ${Math.round(stN[k] / list.length * 100)}%` : t;
      page.drawCircle({ x: lx + 2.5, y: y - 39, size: 2.5, color: STAGE_C[k] });
      page.drawText(s, { x: lx + 7, y: y - 41.5, size: 6.8, font: F.r, color: C.text });
      lx += 12 + F.r.widthOfTextAtSize(s, 6.8);
    }
    y -= 62;
  }
  colHeader();
  const section = (ls: Lesson[], cont: boolean) => {
    const done = ls.filter(l => isFilled(prog.get(l.id))).length;
    y -= 6;
    page.drawSvgPath(rrect(W, SH, 6), { x: M, y, color: rgb(0.06, 0.12, 0.27) });
    page.drawRectangle({ x: M + 6, y: y - SH, width: 3, height: SH, color: C.orange });
    const name = `${ls[0].teacher || 'Ustoz'}${cont ? ' (davomi)' : ''}`;
    page.drawText(name, { x: M + 16, y: y - 15.5, size: 10.5, font: F.b, color: C.white });
    const subj = [...new Set(ls.map(l => l.course).filter(Boolean))].join(', ');
    const meta = subj;
    const badge = done === ls.length ? '✓ to‘ldirilgan' : `${ls.length - done} tasi to‘ldirilmagan`;
    const bw = F.b.widthOfTextAtSize(badge, 7.4) + 14;
    page.drawText(fit(meta, F.r, 8, W - bw - 40 - F.b.widthOfTextAtSize(name, 10.5)), { x: M + 26 + F.b.widthOfTextAtSize(name, 10.5), y: y - 15, size: 8, font: F.r, color: rgb(0.78, 0.82, 0.9) });
    page.drawSvgPath(rrect(bw, 14, 7), { x: M + W - bw - 6, y: y - 5, color: done === ls.length ? STAGE_C.start : C.orange });
    page.drawText(badge, { x: M + W - bw + 1, y: y - 15, size: 7.4, font: F.b, color: C.white });
    y -= SH + 1;
  };
  const row = (l: Lesson, i: number) => {
    const p = prog.get(l.id) || {}, filled = isFilled(p);
    const st = p.stage && STAGE_C[p.stage] ? p.stage : 'none';
    const yb = y - RH;
    if (i % 2) page.drawRectangle({ x: M, y: yb, width: W, height: RH, color: rgb(0.982, 0.985, 0.99) });
    page.drawLine({ start: { x: M, y: yb }, end: { x: M + W, y: yb }, thickness: 0.4, color: C.line });
    page.drawRectangle({ x: M, y: yb + 2, width: 2.5, height: RH - 4, color: STAGE_C[filled ? (st === 'none' ? 'mid' : st) : 'none'] });
    // Kun · vaqt
    const [dk, dc] = dayKind(l.days);
    const pw = F.b.widthOfTextAtSize(dk, 7) + 10;
    page.drawSvgPath(rrect(pw, 13, 6.5), { x: X.time + 8, y: y - 6.5, color: dc });
    page.drawText(dk, { x: X.time + 13, y: y - 16, size: 7, font: F.b, color: C.white });
    const tt = `${l.start}–${l.end}`, tAvail = widths.time - pw - 18;
    let ts = 8.4;
    while (ts > 6.6 && F.b.widthOfTextAtSize(tt, ts) > tAvail) ts -= 0.2;
    page.drawText(fit(tt, F.b, ts, tAvail), { x: X.time + pw + 13, y: y - 16, size: ts, font: F.b, color: C.navy });
    // Guruh · xona
    page.drawText(fit(l.name, F.b, 8, widths.grp - 12), { x: X.grp + 8, y: y - 11, size: 8, font: F.b, color: C.navy });
    page.drawText(fit(l.manual ? `${l.room} · qo‘lda qo‘shilgan` : l.room, F.r, 6.9, widths.grp - 12), { x: X.grp + 8, y: y - 20.5, size: 6.9, font: F.r, color: l.manual ? C.orange : C.muted });
    // Daraja (chip)
    // "Kids · O‘rta guruh" — guruh turi (rahbariyat qoidasi) binafsha, ustoz kiritgan daraja to'q ko'k
    const lvFull = String(p.level || l.sub || l.course || '—'), lAvail = widths.lvl - 26;
    let ls = 7.6;
    while (ls > 6.4 && F.b.widthOfTextAtSize(lvFull, ls) > lAvail) ls -= 0.2;
    const lv = fit(lvFull, F.b, ls, lAvail);
    const cw = F.b.widthOfTextAtSize(lv, ls) + 12;
    page.drawSvgPath(rrect(cw, 14, 4), { x: X.lvl + 8, y: y - 6, color: bgOf(l.course), borderColor: rgb(0.8, 0.83, 0.88), borderWidth: 0.4 });
    const cut = lv === lvFull ? lv.indexOf(' · ') : -1;
    if (cut > 0) {
      const head = lv.slice(0, cut);
      page.drawText(head, { x: X.lvl + 14, y: y - 16, size: ls, font: F.b, color: rgb(0.45, 0.25, 0.7) });
      page.drawText(lv.slice(cut), { x: X.lvl + 14 + F.b.widthOfTextAtSize(head, ls), y: y - 16, size: ls, font: F.b, color: C.navy });
    } else page.drawText(lv, { x: X.lvl + 14, y: y - 16, size: ls, font: F.b, color: C.navy });
    // Unit · mavzu
    const tw = widths.topic - 14;
    const un = unitLabel(p.unit, p.unit_kind || unitKindOf(l.course, l.name)), tp = String(p.topic || '').trim();
    if (un || tp) {
      page.drawText(fit(un || tp, F.b, 8.2, tw), { x: X.topic + 8, y: y - 11, size: 8.2, font: F.b, color: C.navy });
      if (un) page.drawText(fit(tp || 'mavzu yozilmagan', F.r, 7.2, tw), { x: X.topic + 8, y: y - 20.5, size: 7.2, font: F.r, color: tp ? C.text : STAGE_C.none });
    } else page.drawText('to‘ldirilmagan', { x: X.topic + 8, y: y - 16, size: 7.6, font: F.r, color: STAGE_C.none });
    // Bosqich: 3 bo'lak (Boshi → O'rtasi → Oxiri)
    const n = p.stage ? (STAGE_N[p.stage] ?? 0) : 0;
    const segW = (widths.stage - 16 - 4) / 3;
    for (let k = 0; k < 3; k++) page.drawSvgPath(rrect(segW, 5, 2.5), { x: X.stage + 8 + k * (segW + 2), y: y - 6.5, color: k < n ? STAGE_C[st] : rgb(0.88, 0.89, 0.92) });
    page.drawText(p.stage ? STAGE_UZ[p.stage] || p.stage : '—', { x: X.stage + 8, y: y - 20.5, size: 7.2, font: F.b, color: STAGE_C[st] });
    // O'quvchi, yangilangan
    const c = String(l.students), cww = F.b.widthOfTextAtSize(c, 9.5);
    page.drawText(c, { x: X.cnt + (widths.cnt - cww) / 2, y: y - 16.5, size: 9.5, font: F.b, color: C.navy });
    const ud = filled ? ddmm(p.updated_at) : '', old = !!p.updated_at && Date.now() - new Date(p.updated_at).getTime() > 21 * 86400_000;
    const us = ud || '—', uw = F.r.widthOfTextAtSize(us, 7.8);
    page.drawText(us, { x: X.upd + (widths.upd - uw) / 2, y: y - 16, size: 7.8, font: old ? F.b : F.r, color: old ? C.orange : C.muted });
    y -= RH;
  };
  for (const ls of teachers) {
    if (y - (SH + 7 + RH * Math.min(2, ls.length)) < BOT) { newPage(); colHeader(); }
    section(ls, false);
    ls.forEach((l, i) => {
      if (y - RH < BOT) { newPage(); colHeader(); section(ls, true); }
      row(l, i);
    });
    y -= 4;
  }
  if (!teachers.length) page.drawText('Aktiv guruh topilmadi.', { x: M, y: y - 30, size: 14, font: F.b, color: C.navy });
  const up = opts.branch.toUpperCase();
  pages.forEach((pg, i) => {
    pg.drawLine({ start: { x: M, y: 30 }, end: { x: PW - M, y: 30 }, thickness: 0.6, color: C.orange });
    pg.drawText(fit(`USHBU JADVAL ${up}GA TEGISHLI HISOBLANADI.`, F.b, 7.8, PW - 2 * M - 60), { x: M, y: 19, size: 7.8, font: F.b, color: C.navy });
    pg.drawText(fit(`Izoh: ayrim guruhlar aytilgan vaqt yoki mavzuga nisbatan biroz farq qilishi mumkin — ${opts.branch} menejerlaridan aniqlashtirilsin. Daraja, qayergacha kelgani va mavzuni ustozlar Markaz botida kiritadi; vaqt, xona, o‘quvchi soni — Edutizim.`, F.r, 6.8, PW - 2 * M - 60), { x: M, y: 9, size: 6.8, font: F.r, color: C.muted });
    const pn = `${i + 1} / ${pages.length}`;
    pg.drawText(pn, { x: PW - M - F.b.widthOfTextAtSize(pn, 8), y: 14, size: 8, font: F.b, color: C.navy });
  });
  const missing = teachers.map(ls => ({ teacher: ls[0].teacher, teacherId: ls[0].teacherId, n: ls.filter(l => !isFilled(prog.get(l.id))).length })).filter(x => x.n > 0);
  return { bytes: await doc.save(), teachers: teachers.length, groups: list.length, filled: filledN, missing };
}
