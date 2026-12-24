// 🏆 Ustoz reytingi (pulsiz): mezonlar, ball va maslahatlar — sof funksiyalar (sinovga qulay)
export const KPI_W = { ret: 30, conv: 15, att: 20, debt: 15, hw: 10, toy: 10 } as const;
export type KpiKey = keyof typeof KPI_W;
export const KPI_L: Record<KpiKey, string> = { ret: '👥 O‘quvchini saqlash', conv: '🆕 Sinov → guruh', att: '📅 Davomat o‘z vaqtida', debt: '💰 Qarzsiz o‘quvchilar', hw: '📚 Uy vazifasi', toy: '📝 Oylik hisobot' };
export const KPI_TIP: Record<KpiKey, string> = {
  ret: 'Ketma-ket kelmayotgan o‘quvchi bo‘lsa, ota-onasi bilan gaplashing — ketishidan oldin ushlab qolish oson.',
  conv: 'Sinov darsidan keyin o‘sha kuni ota-onaga bolaning natijasini ayting — guruhga qo‘shilish oshadi.',
  att: 'Davomatni dars boshlanib 15 daqiqa ichida belgilang («📅 Davomat qilish»).',
  debt: '«💳 Qarzdorlarim» ro‘yxatini haftada bir ko‘rib, menejerga ayting.',
  hw: 'Haftasiga kamida 1 marta «📚 Uy vazifasi» bering va topshiriqlarni 48 soatda tasdiqlang.',
  toy: 'Oy oxirida «📝 Oylik hisobot»ni hamma o‘quvchiga to‘ldiring.'
};
export const HW_KPI_FROM = '2027-01'; // uy vazifasi bo'limi 2026-12-24 da ochildi — mezon keyingi oydan
export type KpiM = {
  start: number; lost: number; now: number; trials: number; converted: number;
  lessons: number; late: number; late2: number; debtors: number;
  hwN: number; hwSubs: number; hwFast: number; toyDone: number; toyAll: number;
};
export const KPI_NEUTRAL = 0.75;
const c01 = (x: number) => Math.max(0, Math.min(1, x));
const r1 = (x: number) => Math.round(x * 10) / 10;
export function kpiScore(m: KpiM, o: { hw: boolean; toy: boolean }) {
  const pts: Record<KpiKey, number | null> = {
    ret: m.start >= 3 ? r1(KPI_W.ret * c01(((m.start - m.lost) / m.start - 0.8) / 0.2)) : null,
    conv: m.trials >= 1 ? r1(KPI_W.conv * c01(m.converted / m.trials / 0.6)) : null,
    att: m.lessons >= 4 ? r1(KPI_W.att * c01(1 - (m.late + m.late2) / m.lessons * 2)) : null,
    debt: m.now >= 3 && m.debtors >= 0 ? r1(KPI_W.debt * c01(((m.now - m.debtors) / m.now - 0.7) / 0.3)) : null, // -1 = ma'lumot yo'q
    hw: o.hw ? r1(KPI_W.hw * (0.5 * c01(m.hwN / 4) + 0.5 * (m.hwSubs ? m.hwFast / m.hwSubs : m.hwN ? 1 : 0))) : null,
    toy: o.toy && m.toyAll ? r1(KPI_W.toy * c01(m.toyDone / m.toyAll)) : null
  };
  // Butun oy uchun yoqilmagan mezon (uy vazifasi, oylik hisobot) hisobga kirmaydi;
  // ustozda ma'lumot kam bo'lgan mezon — o'rtacha (75%) deb olinadi, shunda kam ma'lumotli ustoz osongina 100 olmaydi
  const on = (Object.keys(KPI_W) as KpiKey[]).filter(k => (k !== 'hw' || o.hw) && (k !== 'toy' || o.toy));
  const keys = on.filter(k => pts[k] !== null);
  const max = on.reduce((a, k) => a + KPI_W[k], 0);
  const got = on.reduce((a, k) => a + (pts[k] ?? KPI_W[k] * KPI_NEUTRAL), 0);
  const score = keys.length ? Math.round(got / max * 100) : null;
  const weak = keys.map(k => ({ k, r: (pts[k] as number) / KPI_W[k] })).filter(x => x.r < 0.8).sort((a, b) => a.r - b.r).slice(0, 2).map(x => x.k);
  return { pts, score, weak };
}
// Mezon izohi (raqamlar bilan, summasiz)
export function kpiDetail(k: KpiKey, m: KpiM) {
  switch (k) {
    case 'ret': return `oy boshida ${m.start} → ${m.lost} ta ketdi`;
    case 'conv': return `${m.converted}/${m.trials} sinovchi guruhga qo‘shildi`;
    case 'att': return `${m.lessons} dars · ${m.late} marta kechikdi${m.late2 ? ` (${m.late2} tasi juda kech)` : ''}`;
    case 'debt': return `${m.now} o‘quvchidan ${m.debtors} tasi qarzdor`;
    case 'hw': return `${m.hwN} ta vazifa · ${m.hwSubs ? `${m.hwFast}/${m.hwSubs} tasi 48 soatda tasdiqlangan` : 'topshiriq yo‘q'}`;
    case 'toy': return `${m.toyDone}/${m.toyAll} o‘quvchiga yozildi`;
  }
}
export const kpiNorm = (s: string) => String(s || '').toLowerCase().replace(/[‘’ʻʼ'`]/g, '').replace(/\s+/g, ' ').trim();
