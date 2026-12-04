// 🧒 Kids Mock testlari: javob kalitini o'qish (matn / Excel / PDF matni) va arizaga mos testni tanlash

// Kirill harflarini lotinga (А В С Д Е → A B C D E)
const CYR: Record<string, string> = { 'А': 'A', 'В': 'B', 'С': 'C', 'Д': 'D', 'Е': 'E', 'Б': 'B', 'Ц': 'C' };
const norm = (s: string) => String(s || '').toUpperCase().replace(/[АВСДЕБЦ]/g, c => CYR[c] || c);

// Kalit matni: "1A 2C 3-B 4) D", "1.A", yoki uzluksiz "ABCDA BCDAB…". Natija: n uzunlikdagi kalit ('-' — topilmagan)
export function parseKey(text: string, n: number, letters = 'ABCDE'): { key: string; missing: number[] } {
  const t = norm(text);
  const L = `[${letters}]`;
  const arr: string[] = Array(n).fill('-');
  const pairRe = new RegExp(`(\\d{1,3})\\s*[\\.\\)\\-:=]?\\s*(${L})(?![A-Z])`, 'g');
  const pairs = [...t.matchAll(pairRe)];
  if (pairs.length >= Math.min(5, n)) {
    for (const m of pairs) { const i = Number(m[1]) - 1; if (i >= 0 && i < n && arr[i] === '-') arr[i] = m[2]; }
  } else {
    // Raqamsiz: faqat javob harflari ketma-ket (so'zlar ichidagi harflar emas — 1-2 harfli bo'laklar yoki uzun harf qatorlari)
    const tokens = t.split(/[^A-Z]+/).filter(Boolean);
    const seq = tokens.filter(w => new RegExp(`^${L}+$`).test(w)).join('');
    for (let i = 0; i < Math.min(n, seq.length); i++) arr[i] = seq[i];
  }
  const missing = arr.map((c, i) => c === '-' ? i + 1 : 0).filter(Boolean);
  return { key: arr.join(''), missing };
}

// Excel qatorlari: [raqam, javob] juftliklari (istalgan ustunlarda) yoki bitta ustunda javoblar ketma-ket
export function keyFromRows(rows: unknown[][], n: number, letters = 'ABCDE'): { key: string; missing: number[] } {
  const one = new RegExp(`^[${letters}]$`);
  const parts: string[] = [];
  let pairs = 0;
  for (const r of rows) {
    const cells = (r || []).map(c => norm(String(c ?? '')).trim());
    for (let j = 0; j < cells.length; j++) {
      if (/^\d{1,3}$/.test(cells[j]) && one.test(cells[j + 1] || '')) { parts.push(`${cells[j]}${cells[j + 1]}`); pairs++; j++; }
    }
  }
  if (pairs >= Math.min(5, n)) return parseKey(parts.join(' '), n, letters);
  const seq = rows.flatMap(r => (r || []).map(c => norm(String(c ?? '')).trim())).filter(c => one.test(c)).join('');
  return parseKey(seq, n, letters);
}

// Kalitni ko'rish uchun: 10 talik qatorlar
export function keyPreview(key: string) {
  const out: string[] = [];
  for (let i = 0; i < key.length; i += 10) out.push(`${String(i + 1).padStart(2, ' ')}–${Math.min(key.length, i + 10)}: ${key.slice(i, i + 10).replace(/(.{5})/, '$1 ')}`);
  return out.join('\n');
}

// Kategoriyalar (sinflar): 2-3 va 4-6 (7–8 ham shu yerga)
export const KM_TEST_CATS: Record<string, { label: string; grades: number[] | null; short: string }> = {
  c23: { label: '2-3 sinflar', grades: [2, 3], short: '23' },
  c46: { label: '4-6 sinflar', grades: [4, 5, 6, 7, 8], short: '46' },
  all: { label: 'Hamma sinflar', grades: null, short: 'ALL' },
};
export const catOfGrades = (g: number[] | null | undefined) =>
  !g || !g.length ? 'all' : g.includes(2) || g.includes(3) ? 'c23' : 'c46';

// Arizaga mos test: aniq variant (2-fan bilan) ustun, bo'lmasa 1-fan varianti;
// so'ng sinfi mos kategoriya > kategoriyasiz; so'ng sessiyasi mos; eng yangisi (tests created_at bo'yicha kamayuvchi keladi)
export function pickKmTest<T extends { variant?: string | null; grades?: number[] | null; session?: string | null }>(
  tests: T[], exact: string, reg: { grade?: string | null; session?: string | null },
): T | undefined {
  const exactOnes = tests.filter(t => t.variant === exact);
  const pool = exactOnes.length ? exactOnes : tests;
  const g = parseInt(String(reg.grade || ''), 10);
  const fits = (t: T) => Array.isArray(t.grades) && t.grades.length ? (g ? t.grades.includes(g) : false) : null;
  const ses = (t: T) => !t.session || t.session === reg.session;
  const score = (t: T) => (fits(t) === true ? 4 : fits(t) === null ? 2 : 0) + (ses(t) ? 1 : 0);
  // Boshqa kategoriyaga tegishli test (fits === false) faqat boshqa hech narsa bo'lmasa
  const best = [...pool].sort((a, b) => score(b) - score(a))[0];
  return best;
}
