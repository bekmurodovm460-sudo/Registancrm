// =========================================================
// 📄 To'lov kartochkalari (PDF): har o'quvchiga ixcham kartochka — A4 da 16 ta (2×8), kesib tarqatish uchun
// Ma'lumot: crm_fin_cards (Edutizim "To'lanishi kerak" surati)
// =========================================================
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'npm:pdf-lib@1.17.1';
import fontkit from 'npm:@pdf-lib/fontkit@1.1.1';
import { fonts } from './schedule.ts';

export type CardRow = { name: string; groups: string | null; lessons: number; left_amount: number; balance: number; must_pay: number; section?: string; badge?: string; gkey?: string };
const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const C = { orange: hex('#F2642A'), ink: hex('#2a1f19'), muted: hex('#8a7d74'), red: hex('#c62828'), green: hex('#2e7d32'), line: hex('#e6ddd5'), white: rgb(1, 1, 1) };
export const som = (n: number) => `${Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} so'm`;
// Shriftda yo'q belgilar (‘ ’ ʻ ʼ) → oddiy apostrof
const clean = (t: string) => String(t || '').replace(/[‘’ʻʼ`´]/g, "'").replace(/[^\x20-ӿ]/g, '');
function fit(f: PDFFont, text: string, size: number, maxW: number) {
  let t = clean(text);
  while (size > 6 && f.widthOfTextAtSize(t, size) > maxW) size -= 0.3;
  if (f.widthOfTextAtSize(t, size) > maxW) { while (t && f.widthOfTextAtSize(t + '…', size) > maxW) t = t.slice(0, -1); t += '…'; }
  return { t, size };
}
function right(page: PDFPage, f: PDFFont, text: string, size: number, xr: number, y: number, color: any) {
  const t = clean(text);
  page.drawText(t, { x: xr - f.widthOfTextAtSize(t, size), y, size, font: f, color });
}
function dash(page: PDFPage, x: number, y: number, w: number, h: number) {
  const seg = (x1: number, y1: number, x2: number, y2: number) => page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.6, color: C.line, dashArray: [2, 2] });
  seg(x, y, x + w, y); seg(x, y + h, x + w, y + h); seg(x, y, x, y + h); seg(x + w, y, x + w, y + h);
}

export async function cardsPdf(rows: CardRow[], opts: { branch: string; month: string; stamp: string; deadline: string }) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const f = await fonts();
  const R = await doc.embedFont(f.r, { subset: true }), B = await doc.embedFont(f.b, { subset: true });
  doc.setTitle(`Registan LC — ${opts.month} to'lovi · ${opts.branch}`); doc.setAuthor('Registan · Markaz bot');
  const PW = 595.28, PH = 841.89, M = 20, GAP = 6, COLS = 2, ROWS = 8, HEAD = 20;
  const cw = (PW - 2 * M - GAP) / COLS, ch = (PH - 2 * M - HEAD - GAP * (ROWS - 1)) / ROWS, p = 8;
  let page!: PDFPage, slot = 0, sec = '\u0000', grp = '\u0000', pageNo = 0;
  const newPage = (title: string, cont: boolean) => {
    page = doc.addPage([PW, PH]); slot = 0; pageNo++;
    page.drawText(clean(`${title}${cont ? ' (davomi)' : ''}`), { x: M, y: PH - M - 13, size: 12, font: B, color: C.ink });
    right(page, R, `${opts.branch} · ${opts.month} to'lovi · ${pageNo}-bet`, 7.5, PW - M, PH - M - 12, C.muted);
    page.drawLine({ start: { x: M, y: PH - M - HEAD + 3 }, end: { x: PW - M, y: PH - M - HEAD + 3 }, thickness: 1, color: C.orange });
  };
  for (const s of rows) {
    const section = s.section || 'O‘quvchilar';
    if (section !== sec) { newPage(section, false); sec = section; grp = s.gkey || ''; }
    else if ((s.gkey || '') !== grp) { grp = s.gkey || ''; if (slot % COLS) slot++; }   // har guruh yangi qatordan
    if (slot >= COLS * ROWS) newPage(section, true);
    const col = slot % COLS, row = Math.floor(slot / COLS);
    slot++;
    const x = M + col * (cw + GAP), y = PH - M - HEAD - (row + 1) * ch - row * GAP;
    dash(page, x, y, cw, ch);
    page.drawRectangle({ x, y: y + ch - 13, width: cw, height: 13, color: C.orange });
    page.drawText(clean(`REGISTAN LC · ${opts.month.toUpperCase()} TO'LOVI`), { x: x + p, y: y + ch - 9.3, size: 7.2, font: B, color: C.white });
    right(page, B, s.badge || opts.branch, 6.8, x + cw - p, y + ch - 9.3, C.white);
    const nm = fit(B, s.name, 10.5, cw - 2 * p);
    page.drawText(nm.t, { x: x + p, y: y + ch - 25, size: nm.size, font: B, color: C.ink });
    const gr = fit(R, s.groups || '—', 7, cw - 2 * p);
    page.drawText(gr.t, { x: x + p, y: y + ch - 34, size: gr.size, font: R, color: C.muted });
    let yy = y + ch - 45;
    const bal = Number(s.balance) || 0;
    const line = (k1: string, v: string, col0: any) => { page.drawText(clean(k1), { x: x + p, y: yy, size: 7, font: R, color: C.muted }); right(page, B, v, 7.3, x + cw - p, yy, col0); yy -= 9.5; };
    line(`${opts.month}dagi qolgan darslar`, `${s.lessons || 0} ta · ${som(s.left_amount)}`, C.ink);
    line('Joriy balans', bal < 0 ? `qarz ${som(-bal)}` : som(bal), bal < 0 ? C.red : C.green);
    page.drawLine({ start: { x: x + p, y: yy + 4 }, end: { x: x + cw - p, y: yy + 4 }, thickness: 0.6, color: C.line });
    const due = Number(s.must_pay) || 0;
    page.drawText("TO'LASH KERAK", { x: x + p, y: yy - 8, size: 8, font: B, color: C.ink });
    right(page, B, due > 0 ? som(due) : "To'langan", 12, x + cw - p, yy - 9, due > 0 ? C.red : C.green);
    page.drawText(clean(`Muddat: ${opts.deadline} · ${opts.stamp} holatiga (Edutizim) · ${opts.branch}`), { x: x + p, y: y + 4.5, size: 6.2, font: R, color: C.muted });
  }
  if (!rows.length) doc.addPage([PW, PH]);
  return new Uint8Array(await doc.save());
}
