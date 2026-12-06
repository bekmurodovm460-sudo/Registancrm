// 📄 Yakuniy ro'yxat PDF: har xona alohida sahifada, imzo ustuni bilan (chop etish uchun)
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'npm:pdf-lib@1.17.1';
import fontkit from 'npm:@pdf-lib/fontkit@1.1.1';
import { fonts } from './schedule.ts';

export type RosterRow = { name: string; grade: string; subjects: string };
export type RosterRoom = { name: string; rows: RosterRow[] };

const A4: [number, number] = [595.28, 841.89];
const M = 40;
const NAVY = rgb(0.06, 0.13, 0.27), ORANGE = rgb(0.95, 0.39, 0.16), TEXT = rgb(0.1, 0.1, 0.12), MUTED = rgb(0.42, 0.45, 0.5), LINE = rgb(0.75, 0.77, 0.8), ZEBRA = rgb(0.95, 0.96, 0.98);
// DejaVu'da yo'q belgilar (emoji va h.k.) olib tashlanadi
const clean = (s: string) => String(s ?? '').replace(/[‘’ʻʼ`]/g, '‘').replace(/[^\u0000-ɏЀ-ӿ‐-‧№‘’“”…–—·]/g, '').replace(/\s+/g, ' ').trim();
function fit(s: string, f: PDFFont, size: number, w: number) {
  let t = clean(s);
  if (f.widthOfTextAtSize(t, size) <= w) return t;
  while (t.length > 1 && f.widthOfTextAtSize(t + '…', size) > w) t = t.slice(0, -1);
  return t + '…';
}
// Ustunlar: №, F.I.Sh., Sinf, Fanlar va daraja, Keldi / imzo
const COLS = [{ h: '№', w: 26 }, { h: 'F.I.Sh.', w: 185 }, { h: 'Sinf', w: 44 }, { h: 'Fanlar va daraja', w: 170 }, { h: 'Keldi / imzo', w: 90.28 }];
const RH = 21;

export async function rosterPdf(title: string, sub: string, rooms: RosterRoom[]) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const f = await fonts();
  const F = { r: await doc.embedFont(f.r, { subset: true }), b: await doc.embedFont(f.b, { subset: true }) };
  doc.setTitle(clean(title)); doc.setAuthor('Registan LC');
  let pageNo = 0;
  const page = () => {
    const p = doc.addPage(A4); pageNo++;
    p.drawRectangle({ x: 0, y: A4[1] - 28, width: A4[0], height: 28, color: NAVY });
    p.drawRectangle({ x: 0, y: A4[1] - 31, width: A4[0], height: 3, color: ORANGE });
    p.drawText('REGISTAN LC', { x: M, y: A4[1] - 19, size: 10.5, font: F.b, color: rgb(1, 1, 1) });
    p.drawText(fit(sub, F.r, 8.5, 300), { x: A4[0] - M - F.r.widthOfTextAtSize(fit(sub, F.r, 8.5, 300), 8.5), y: A4[1] - 19, size: 8.5, font: F.r, color: rgb(1, 1, 1) });
    p.drawText(String(pageNo), { x: A4[0] / 2, y: 20, size: 8, font: F.r, color: MUTED });
    return p;
  };
  const head = (p: PDFPage, y: number) => {
    let x = M;
    p.drawRectangle({ x: M, y: y - RH, width: A4[0] - 2 * M, height: RH, color: NAVY });
    for (const c of COLS) { p.drawText(c.h, { x: x + 4, y: y - RH + 7, size: 9, font: F.b, color: rgb(1, 1, 1) }); x += c.w; }
    return y - RH;
  };
  for (const room of rooms.length ? rooms : [{ name: '—', rows: [] }]) {
    let p = page(), y = A4[1] - 56;
    p.drawText(fit(`${title} — ${room.name}`, F.b, 15, A4[0] - 2 * M), { x: M, y: y - 15, size: 15, font: F.b, color: TEXT });
    y -= 22;
    p.drawText(`${room.rows.length} o‘quvchi`, { x: M, y: y - 10, size: 10, font: F.r, color: MUTED });
    y = head(p, y - 18);
    room.rows.forEach((r, i) => {
      if (y - RH < 40) { p = page(); y = head(p, A4[1] - 56); }
      if (i % 2) p.drawRectangle({ x: M, y: y - RH, width: A4[0] - 2 * M, height: RH, color: ZEBRA });
      const cells = [String(i + 1), r.name, r.grade, r.subjects, ''];
      let x = M;
      cells.forEach((c, k) => { if (c) p.drawText(fit(c, k === 1 ? F.b : F.r, 9.5, COLS[k].w - 8), { x: x + 4, y: y - RH + 7, size: 9.5, font: k === 1 ? F.b : F.r, color: TEXT }); x += COLS[k].w; });
      p.drawLine({ start: { x: M, y: y - RH }, end: { x: A4[0] - M, y: y - RH }, thickness: 0.5, color: LINE });
      y -= RH;
    });
    // Imzo joyi
    if (y - 40 < 40) { p = page(); y = A4[1] - 56; }
    p.drawText('Nazoratchi: ______________________   Imzo: __________', { x: M, y: y - 32, size: 10, font: F.r, color: TEXT });
  }
  return await doc.save();
}
