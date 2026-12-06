// 🖨 Print-bot: material/matn PDF'lari va fayl sahifalarini sanash
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'npm:pdf-lib@1.17.1';
import fontkit from 'npm:@pdf-lib/fontkit@1.1.1';
import { unzipSync, strFromU8 } from 'npm:fflate@0.8.2';
import { fonts } from './schedule.ts';

export type Item = { q: string; options: string[]; answer: string };
export type Section = { heading: string; items: Item[] };
export type Material = { title: string; subtitle: string; instructions: string; sections: Section[]; answer_key: boolean; name_line: boolean };

const A4: [number, number] = [595.28, 841.89];
const M = 48;
const NAVY = rgb(0.06, 0.13, 0.27), ORANGE = rgb(0.95, 0.39, 0.16), TEXT = rgb(0.1, 0.1, 0.12), MUTED = rgb(0.42, 0.45, 0.5);

// DejaVu'da yo'q belgilarni xavfsiz almashtirish (emoji va h.k.)
const clean = (s: string) => String(s ?? '').replace(/[‘’ʻʼ`]/g, '‘').replace(/[^\u0000-ɏЀ-ӿ‐-‧‰-⁞€№←-⇿∀-⋿■-◿ -ÿ‘’“”…–—×÷±√∞≤≥≠°π²³½¼¾]/g, '');

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of clean(text).split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(''); continue; }
    let line = '';
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (font.widthOfTextAtSize(t, size) <= width) { line = t; continue; }
      if (line) out.push(line);
      // juda uzun so'z — bo'lib yuborish
      let rest = w;
      while (font.widthOfTextAtSize(rest, size) > width && rest.length > 1) {
        let n = rest.length - 1;
        while (n > 1 && font.widthOfTextAtSize(rest.slice(0, n), size) > width) n--;
        out.push(rest.slice(0, n)); rest = rest.slice(n);
      }
      line = rest;
    }
    if (line) out.push(line);
  }
  return out;
}

class Writer {
  doc!: PDFDocument; F!: { r: PDFFont; b: PDFFont }; page!: PDFPage; y = 0; pageNo = 0;
  constructor(private footer: string) {}
  async init(title: string) {
    this.doc = await PDFDocument.create();
    this.doc.registerFontkit(fontkit);
    const f = await fonts();
    this.F = { r: await this.doc.embedFont(f.r, { subset: true }), b: await this.doc.embedFont(f.b, { subset: true }) };
    this.doc.setTitle(clean(title)); this.doc.setAuthor('Registan LC · Print bot');
    this.newPage();
  }
  newPage() {
    this.page = this.doc.addPage(A4); this.pageNo++;
    this.y = A4[1] - M;
    this.page.drawText(`${this.footer} · ${this.pageNo}`, { x: M, y: 24, size: 8, font: this.F.r, color: MUTED });
  }
  need(h: number) { if (this.y - h < M) this.newPage(); }
  text(s: string, o: { size?: number; bold?: boolean; color?: any; indent?: number; gap?: number } = {}) {
    const size = o.size ?? 11, font = o.bold ? this.F.b : this.F.r, x = M + (o.indent ?? 0);
    for (const ln of wrap(s, font, size, A4[0] - M - x)) {
      this.need(size * 1.45);
      this.page.drawText(ln, { x, y: this.y - size, size, font, color: o.color ?? TEXT });
      this.y -= size * 1.45;
    }
    this.y -= o.gap ?? 0;
  }
  line(x1: number, x2: number, y: number) { this.page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness: 0.6, color: MUTED }); }
  async bytes() { return await this.doc.save(); }
}

function header(w: Writer, title: string, subtitle: string) {
  w.page.drawRectangle({ x: 0, y: A4[1] - 30, width: A4[0], height: 30, color: NAVY });
  w.page.drawRectangle({ x: 0, y: A4[1] - 33, width: A4[0], height: 3, color: ORANGE });
  w.page.drawText('REGISTAN LC', { x: M, y: A4[1] - 20, size: 11, font: w.F.b, color: rgb(1, 1, 1) });
  w.y = A4[1] - 58;
  w.text(title, { size: 17, bold: true, gap: 2 });
  if (subtitle) w.text(subtitle, { size: 10.5, color: MUTED, gap: 4 });
}

/** O'quvchi varag'i (javobsiz) */
export async function materialPdf(m: Material) {
  const w = new Writer('Registan LC');
  await w.init(m.title);
  header(w, m.title, m.subtitle);
  if (m.name_line !== false) {
    w.need(26);
    const y = w.y - 16;
    w.page.drawText('Ism-familiya:', { x: M, y, size: 10, font: w.F.r, color: TEXT }); w.line(M + 66, M + 260, y - 2);
    w.page.drawText('Sinf:', { x: M + 272, y, size: 10, font: w.F.r, color: TEXT }); w.line(M + 298, M + 360, y - 2);
    w.page.drawText('Sana:', { x: M + 372, y, size: 10, font: w.F.r, color: TEXT }); w.line(M + 402, A4[0] - M, y - 2);
    w.y -= 32;
  }
  if (m.instructions) w.text(m.instructions, { size: 10.5, color: MUTED, gap: 6 });
  let n = 0;
  for (const s of m.sections || []) {
    if (s.heading) { w.need(30); w.y -= 4; w.text(s.heading, { size: 12.5, bold: true, gap: 3 }); }
    for (const it of s.items || []) {
      n++;
      w.need(34);
      w.text(`${n}. ${it.q}`, { size: 11, gap: 2 });
      const opts = (it.options || []).filter(Boolean);
      if (opts.length) {
        const L = 'ABCDEFGH';
        const parts = opts.map((o, i) => `${L[i]}) ${o}`);
        const oneLine = parts.join('     ');
        if (w.F.r.widthOfTextAtSize(clean(oneLine), 10.5) < A4[0] - 2 * M - 16) w.text(oneLine, { size: 10.5, indent: 16, gap: 4 });
        else parts.forEach((p, i) => w.text(p, { size: 10.5, indent: 16, gap: i === parts.length - 1 ? 4 : 0 }));
      } else {
        // ochiq savol — javob uchun chiziqlar
        for (let k = 0; k < 2; k++) { w.need(20); w.y -= 18; w.line(M + 16, A4[0] - M, w.y); }
        w.y -= 8;
      }
    }
  }
  return await w.bytes();
}

/** Javoblar (faqat ustozga) */
export async function answerKeyPdf(m: Material) {
  const w = new Writer('Registan LC · Javoblar');
  await w.init(m.title + ' — javoblar');
  header(w, m.title, 'Javoblar kaliti (faqat ustoz uchun)');
  let n = 0;
  for (const s of m.sections || []) {
    if (s.heading) w.text(s.heading, { size: 12, bold: true, gap: 2 });
    for (const it of s.items || []) { n++; w.text(`${n}. ${it.answer || '—'}`, { size: 11 }); }
    w.y -= 6;
  }
  return await w.bytes();
}

/** Oddiy matnni chop etish uchun PDF */
export async function textPdf(title: string, body: string) {
  const w = new Writer('Registan LC');
  await w.init(title || 'Matn');
  if (title) w.text(title, { size: 15, bold: true, gap: 6 });
  w.text(body, { size: 12 });
  return await w.bytes();
}

export const countMaterial = (m: Material) => (m.sections || []).reduce((a, s) => a + (s.items || []).length, 0);

/** Sahifalar soni: PDF — aniq; Word/PowerPoint — metadata'dan; rasm — 1 */
export async function pageCount(bytes: Uint8Array, ext: string): Promise<number | null> {
  try {
    if (ext === 'pdf') return (await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })).getPageCount();
    if (['jpg', 'jpeg', 'png', 'webp', 'heic'].includes(ext)) return 1;
    if (['docx', 'pptx'].includes(ext)) {
      const z = unzipSync(bytes, { filter: f => f.name === 'docProps/app.xml' });
      const xml = z['docProps/app.xml'] ? strFromU8(z['docProps/app.xml']) : '';
      const m = xml.match(ext === 'docx' ? /<Pages>(\d+)<\/Pages>/ : /<Slides>(\d+)<\/Slides>/);
      return m ? Number(m[1]) : null;
    }
  } catch (_) { /* buzilgan fayl */ }
  return null;
}

/** Rasm (JPG/PNG) → bitta A4 sahifali PDF (rasm sahifaga sig'diriladi, yotiq rasm — yotiq sahifa) */
export async function imagePdf(bytes: Uint8Array) {
  const d = await PDFDocument.create();
  const png = bytes[0] === 0x89 && bytes[1] === 0x50;
  const img = png ? await d.embedPng(bytes) : await d.embedJpg(bytes);
  const land = img.width > img.height;
  const [W, H] = land ? [841.89, 595.28] : [595.28, 841.89];
  const m = 18, s = Math.min((W - 2 * m) / img.width, (H - 2 * m) / img.height);
  const w = img.width * s, h = img.height * s;
  d.addPage([W, H]).drawImage(img, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h });
  return await d.save();
}

/** Har bir sahifaning pastki o'ng burchagiga kichik belgi (masalan "#12") — printerdagi varaqlarni ajratish uchun */
export async function stampPdf(bytes: Uint8Array, label: string) {
  const d = await PDFDocument.load(bytes);
  const f = await d.embedFont(StandardFonts.HelveticaBold);
  const size = 8, text = label.replace(/[^\x20-\x7E]/g, '');
  for (const p of d.getPages()) {
    const b = p.getCropBox();
    const w = f.widthOfTextAtSize(text, size);
    const rot = ((p.getRotation().angle % 360) + 360) % 360;
    // Burilgan sahifada ham ko'rinadigan pastki o'ng burchak
    const pos = rot === 90 ? { x: b.x + b.width - 16, y: b.y + b.height - 16 - w, r: 90 }
      : rot === 180 ? { x: b.x + 16 + w, y: b.y + b.height - 16, r: 180 }
      : rot === 270 ? { x: b.x + 16, y: b.y + 16 + w, r: 270 }
      : { x: b.x + b.width - 16 - w, y: b.y + 14, r: 0 };
    p.drawText(text, { x: pos.x, y: pos.y, size, font: f, color: rgb(0.35, 0.35, 0.35), rotate: { type: 'degrees' as any, angle: pos.r } as any });
  }
  return await d.save();
}
