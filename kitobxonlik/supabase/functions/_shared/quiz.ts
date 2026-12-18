// =========================================================
// 📚 Savollar bazasi testlari (Laylo Pardayeva to'plami)
// ka_tests.draw_mcq / draw_text belgilangan bo'lsa, ka_tests.questions —
// savol-javoblar bazasi: [{ q, ans, w? }]. Har urinishda bazadan tasodifiy
// N ta 4 variantli va M ta yozma savol tanlanadi va ka_attempts.qset ga yoziladi.
// =========================================================

export type BankItem = { q: string; ans: string; w?: boolean; b?: string };
export type Drawn = { q: string; o: string[]; a: number; b?: string } | { q: string; t: 1; ans: string; b?: string };

export const isBankTest = (t: any) => t?.kind === 'mix' || !!(t?.draw_mcq || t?.draw_text);

/** Testdagi savollar soni (baza testida — bitta urinishdagi savollar). */
export function testSize(t: any): number {
  const qs = (t?.questions as any[]) || [];
  if (t?.kind === 'mix') return (t.draw_mcq || 0) + (t.draw_text || 0);
  if (!isBankTest(t)) return qs.length;
  const w = qs.filter(x => x?.w).length;
  const nt = Math.min(t.draw_text || 0, w);
  return Math.min(qs.length, nt + (t.draw_mcq || 0));
}

/** Urinish savollari: baza testida qset, oddiy testda questions. */
export const attemptQs = (at: any): any[] => ((at?.qset as any[])?.length ? at.qset : at?.test?.questions) || [];

function shuffle<T>(a: T[]): T[] {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}

// ---------- Matnni solishtirish uchun normallashtirish ----------
const APOS = /[ʻʼ'‘’`´ʹ′]/g;
export function norm(s: string): string {
  return String(s || '').toLowerCase()
    .replace(APOS, "'")
    .replace(/[«»"“”„]/g, ' ')
    .replace(/[.,;:!?()\[\]{}…–—\-\/\\*_+=]/g, ' ')
    .replace(/\bva\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
const words = (s: string) => norm(s).split(' ').filter(Boolean);

function lev(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
const tol = (n: number) => (n <= 3 ? 0 : n <= 6 ? 1 : n <= 11 ? 2 : 3);

// O'zbek qo'shimchalari: "oyog'ini" ~ "oyog'i" ~ "oyoq" — umumiy o'zak yetarli
function wordMatch(key: string, given: string): boolean {
  if (key === given) return true;
  if (/^\d+$/.test(key) || /^\d+$/.test(given)) return key === given;
  if (lev(key, given) <= tol(Math.max(key.length, given.length))) return true;
  const min = Math.min(key.length, given.length);
  if (min < 4) return false;
  let p = 0;
  while (p < min && key[p] === given[p]) p++;
  const k2 = key.replace(/q$/, "g'").replace(/k$/, 'g'), g2 = given.replace(/q$/, "g'").replace(/k$/, 'g');
  return p >= Math.max(4, min - 2) || (k2 !== key || g2 !== given ? wordMatch(k2, g2) : false);
}

// Kalit javobdagi muqobillar: "X yoki Y", "X / Y", "X (Y)"
function alternatives(ans: string): string[] {
  const base = ans.replace(/\.$/, '');
  const alts = new Set<string>([base]);
  base.split(/\s+yoki\s+|\s*\/\s*|;/i).forEach(x => x.trim() && alts.add(x.trim()));
  const noParen = base.replace(/\([^)]*\)/g, ' ').trim();
  if (noParen) alts.add(noParen);
  (base.match(/\(([^)]+)\)/g) || []).forEach(x => alts.add(x.slice(1, -1)));
  return [...alts];
}

// Ahamiyatsiz so'zlar (yozma javobda tushib qolishi mumkin)
const STOP = new Set(['bilan', 'uchun', 'edi', 'ekan', 'deb', 'bu', 'u', 'bir', 'ham', 'esa', 'emas', "bo'ldi", "bo'lgan", 'qildi', 'qilgan', 'yil', 'yilda', 'yili',
  'tashkil', 'etilgan', 'etgan', 'qilingan', 'tegishli', 'hisoblanadi', 'deyiladi', 'degan', 'nomli', 'ismli']);
const nums = (s: string): string[] => (String(s).match(/\d+/g) || []) as string[];

/** Yozma javob to'g'rimi — katta-kichik harf, tutuq belgisi, kichik imlo xatolari kechiriladi. */
export function checkText(ans: string, given: string): boolean {
  const g = words(given);
  if (!g.length) return false;
  const gn = nums(given);
  for (const alt of alternatives(ans)) {
    const k = words(alt);
    if (!k.length) continue;
    // Raqam yozilgan bo'lsa, u aniq mos kelishi shart (1916 ≠ 1917)
    const kn = nums(alt);
    if (gn.length && !gn.every(n => kn.includes(n))) continue;
    if (kn.length && gn.length && !kn.every(n => gn.includes(n))) continue;
    const kj = k.join(''), gj = g.join('');
    if (kj === gj || (Math.min(kj.length, gj.length) >= 4 && lev(kj, gj) <= tol(Math.max(kj.length, gj.length)))) return true;
    const sig = k.filter(w => !STOP.has(w) && (w.length > 2 || /^\d+$/.test(w)));
    const need = sig.length ? sig : k;
    const hit = need.filter(kw => g.some(gw => wordMatch(kw, gw))).length;
    // 1-2 so'zli javobda hammasi, uzunroq javobda kamida 2/3 qismi
    if (need.length <= 2 ? hit === need.length : hit / need.length >= 0.66) return true;
  }
  return false;
}

// ---------- 4 variantli savol: noto'g'ri variantlarni bazadan tanlash ----------
function kind(ans: string): string {
  const w = ans.trim().split(/\s+/);
  if (/\d/.test(ans)) return 'num';
  if (w.length <= 4) return /^[A-ZА-ЯЎҚҒҲʻ'"«]/.test(ans.trim()) ? 'name' : 'short';
  return 'long';
}

function distractors(item: BankItem, pool: BankItem[]): string[] {
  const right = norm(item.ans), k = kind(item.ans), L = item.ans.length;
  const ok = (x: BankItem) => {
    const n = norm(x.ans);
    return n && n !== right && !n.includes(right) && !right.includes(n);
  };
  const picked: string[] = [];
  const seen = new Set<string>([right]);
  const tiers = [
    (x: BankItem) => kind(x.ans) === k && x.ans.length >= L * 0.5 && x.ans.length <= L * 2 + 6,
    (x: BankItem) => kind(x.ans) === k,
    (x: BankItem) => (k === 'long') === (kind(x.ans) === 'long'),
    () => true
  ];
  for (const f of tiers) {
    for (const x of shuffle(pool)) {
      if (picked.length >= 3) break;
      const n = norm(x.ans);
      if (seen.has(n) || !ok(x) || !f(x)) continue;
      seen.add(n); picked.push(x.ans);
    }
    if (picked.length >= 3) break;
  }
  return picked;
}

const clip = (s: string, n = 300) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/** Savolning kaliti (avval berilganini aniqlash uchun). */
export const qKey = (q: string) => norm(q);

/** Kitobxon oldingi urinishlarda ko'rgan savollar. */
export function seenKeys(attempts: any[]): Set<string> {
  const s = new Set<string>();
  (attempts || []).forEach(a => ((a?.qset as any[]) || []).forEach(q => q?.q && s.add(qKey(q.q))));
  return s;
}

/**
 * Bitta urinish uchun savollarni tanlash: avval 4 variantli, keyin yozma.
 * `seen` — kitobxonga avval berilgan savollar: ular qayta berilmaydi
 * (baza tugagandagina eskilaridan to'ldiriladi).
 */
export function drawAttempt(t: any, seen: Set<string> = new Set(), bankIn?: BankItem[]): Drawn[] {
  const bank = (bankIn || (t.questions as BankItem[]) || []).filter(x => x?.q && x?.ans && x.ans.length <= 400);
  const fresh = (x: BankItem) => !seen.has(qKey(x.q));
  // Avval yangi savollar, ular yetmasa — ko'rilganlardan
  const pick = (list: BankItem[], n: number) => [...shuffle(list.filter(fresh)), ...shuffle(list.filter(x => !fresh(x)))].slice(0, n);
  const written = pick(bank.filter(x => x.w), t.draw_text || 0);
  const used = new Set(written);
  const mcq = pick(bank.filter(x => !used.has(x)), t.draw_mcq || 0);
  // Aralash testda noto'g'ri variantlar o'sha kitobning o'zidan olinadi
  const byBook = new Map<string, BankItem[]>();
  bank.forEach(x => { const k = x.b || ''; if (!byBook.has(k)) byBook.set(k, []); byBook.get(k)!.push(x); });
  const out: Drawn[] = shuffle(mcq).map(x => {
    const opts = shuffle([x.ans, ...distractors(x, byBook.get(x.b || '') || bank)]).map(o => clip(o));
    return { q: x.q, o: opts, a: opts.indexOf(clip(x.ans)), ...(x.b ? { b: x.b } : {}) };
  });
  shuffle(written).forEach(x => out.push({ q: x.q, t: 1, ans: x.ans, ...(x.b ? { b: x.b } : {}) }));
  return out;
}

/** Xato javoblar ro'yxati (test yakunida ko'rsatish uchun). */
export function mistakes(qs: any[], answers: any[]) {
  const out: { n: number; q: string; b?: string; given: string; right: string }[] = [];
  qs.forEach((q, i) => {
    const a = answers[i];
    if (q?.t === 1) {
      if (typeof a === 'string' && a && checkText(q.ans, a)) return;
      out.push({ n: i + 1, q: q.q, b: q.b, given: typeof a === 'string' ? a : '', right: q.ans });
    } else if (a !== q?.a) {
      out.push({ n: i + 1, q: q.q, b: q.b, given: typeof a === 'number' ? q.o?.[a] ?? '' : '', right: q.o?.[q.a] ?? '' });
    }
  });
  return out;
}

/** Urinish ballini hisoblash (variant indeksi yoki yozma matn). */
export function scoreAttempt(qs: any[], answers: any[]): number {
  let c = 0;
  qs.forEach((q, i) => {
    const a = answers[i];
    if (q?.t === 1 ? typeof a === 'string' && checkText(q.ans, a) : a === q?.a) c++;
  });
  return c;
}

/** Yozma javob uchun mos savolmi (qisqa, aniq javob). */
export const writable = (ans: string) => {
  const a = ans.trim();
  return a.length <= 40 && a.split(/\s+/).length <= 4;
};
