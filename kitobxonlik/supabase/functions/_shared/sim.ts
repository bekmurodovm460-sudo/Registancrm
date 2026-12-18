// =========================================================
// 🏁 «Yosh kitobxon» sinov tanlovi — umumiy mantiq (bot + CRM)
//  Ariza → Mahalla → Sektor → Tuman → Viloyat → Respublika finali
// =========================================================
import { admin, esc, fmtDate, send, sleep } from './common.ts';
import { sendCertificate } from './academy.ts';

export type Q = { q: string; o: string[]; a: number };
export type Pass = { type: 'score' | 'top' | 'pct'; value: number };
export type Stage = { n: number; name: string; emoji: string; real: string; pass: Pass | null };

// ---------------------------------------------------------
// Namuna savollar (o'zbek va jahon adabiyoti). CRM'da istalgancha almashtiriladi.
// ---------------------------------------------------------
function mk(q: string, right: string, wrong: string[]): Q {
  const pos = [...q].reduce((s, c) => s + c.charCodeAt(0), 0) % (wrong.length + 1);
  const o = [...wrong];
  o.splice(pos, 0, right);
  return { q, o, a: pos };
}
const W = ['Abdulla Qodiriy', 'Cho‘lpon', 'Oybek', 'Abdulla Qahhor', 'G‘afur G‘ulom', 'Said Ahmad', 'O‘tkir Hoshimov', 'Pirimqul Qodirov', 'Odil Yoqubov', 'Tog‘ay Murod'];
const others = (list: string[], who: string, seed: number) => {
  const o = list.filter(w => w !== who);
  const k = seed % o.length;
  return [o[k], o[(k + 3) % o.length], o[(k + 6) % o.length]];
};
const author = (work: string, who: string) => mk(`«${work}» asarining muallifi kim?`, who, others(W, who, work.length));
const WORLD = ['Lev Tolstoy', 'Fyodor Dostoyevskiy', 'Ernest Xeminguey', 'Jek London', 'Paulo Koelo', 'Antuan de Sent-Ekzyuperi', 'Uilyam Shekspir', 'Ivan Turgenev', 'Migel de Servantes', 'Chingiz Aytmatov'];
const wauthor = (work: string, who: string) => mk(`«${work}» asarining muallifi kim?`, who, others(WORLD, who, work.length));

export const BANK_GENERAL: Q[] = [
  author('O‘tkan kunlar', 'Abdulla Qodiriy'),
  author('Mehrobdan chayon', 'Abdulla Qodiriy'),
  author('Kecha va kunduz', 'Cho‘lpon'),
  author('Sarob', 'Abdulla Qahhor'),
  author('O‘g‘ri', 'Abdulla Qahhor'),
  author('Sinchalak', 'Abdulla Qahhor'),
  author('Qutlug‘ qon', 'Oybek'),
  author('Navoiy', 'Oybek'),
  author('Shum bola', 'G‘afur G‘ulom'),
  author('Ufq', 'Said Ahmad'),
  author('Yulduzli tunlar', 'Pirimqul Qodirov'),
  author('Ikki eshik orasi', 'O‘tkir Hoshimov'),
  author('Dunyoning ishlari', 'O‘tkir Hoshimov'),
  author('Bahor qaytmaydi', 'O‘tkir Hoshimov'),
  author('Ulug‘bek xazinasi', 'Odil Yoqubov'),
  author('Diyonat', 'Odil Yoqubov'),
  author('Otamdan qolgan dalalar', 'Tog‘ay Murod'),
  wauthor('Asrga tatigulik kun', 'Chingiz Aytmatov'),
  wauthor('Oq kema', 'Chingiz Aytmatov'),
  wauthor('Jinoyat va jazo', 'Fyodor Dostoyevskiy'),
  wauthor('Urush va tinchlik', 'Lev Tolstoy'),
  wauthor('Kichkina shahzoda', 'Antuan de Sent-Ekzyuperi'),
  wauthor('Chol va dengiz', 'Ernest Xeminguey'),
  wauthor('Alkimyogar', 'Paulo Koelo'),
  wauthor('Martin Iden', 'Jek London'),
  wauthor('Hamlet', 'Uilyam Shekspir'),
  wauthor('Ota va bolalar', 'Ivan Turgenev'),
  wauthor('Don Kixot', 'Migel de Servantes'),
  mk('«Boburnoma» asarining muallifi kim?', 'Zahiriddin Muhammad Bobur', ['Alisher Navoiy', 'Mirzo Ulug‘bek', 'Husayn Boyqaro']),
  mk('«Qutadg‘u bilig» asarining muallifi kim?', 'Yusuf Xos Hojib', ['Mahmud Koshg‘ariy', 'Ahmad Yassaviy', 'Alisher Navoiy']),
  mk('«Devonu lug‘otit turk» asarining muallifi kim?', 'Mahmud Koshg‘ariy', ['Yusuf Xos Hojib', 'Abu Rayhon Beruniy', 'Zahiriddin Muhammad Bobur']),
  mk('«Mahbub ul-qulub» asarining muallifi kim?', 'Alisher Navoiy', ['Zahiriddin Muhammad Bobur', 'Abdurahmon Jomiy', 'Lutfiy']),
  mk('«Lison ut-tayr» dostonining muallifi kim?', 'Alisher Navoiy', ['Abdurahmon Jomiy', 'Lutfiy', 'Zahiriddin Muhammad Bobur']),
  mk('Alisher Navoiyning «Xamsa»siga qaysi doston kirmaydi?', '«Lison ut-tayr»', ['«Hayrat ul-abror»', '«Farhod va Shirin»', '«Sab’ai sayyor»']),
  mk('Navoiyning «Xamsa»si nechta dostondan iborat?', '5 ta', ['3 ta', '4 ta', '7 ta']),
  mk('«Muhokamat ul-lug‘atayn» asarida qaysi ikki til qiyoslangan?', 'Turkiy va forsiy', ['Arab va forsiy', 'Turkiy va arab', 'Forsiy va hind']),
  mk('«Alpomish» qanday janrdagi asar?', 'Xalq dostoni', ['Tarixiy roman', 'Hikoya', 'G‘azal']),
  mk('Abdulla Qodiriy qaysi taxallus bilan ham ijod qilgan?', 'Julqunboy', ['Cho‘lpon', 'Fitrat', 'Hamza']),
  mk('Cho‘lponning asl ismi qanday?', 'Abdulhamid Sulaymon o‘g‘li', ['Muso Toshmuhammad o‘g‘li', 'Abdurauf Fitrat', 'Hamza Hakimzoda']),
  mk('Oybekning asl ismi qanday?', 'Muso Toshmuhammad o‘g‘li', ['Abdulhamid Sulaymon o‘g‘li', 'G‘afur G‘ulom', 'Said Ahmad']),
  mk('O‘zbek adabiyotidagi birinchi roman qaysi?', '«O‘tkan kunlar»', ['«Kecha va kunduz»', '«Qutlug‘ qon»', '«Sarob»'])
];

export const BANK_HEROES: Q[] = [
  mk('Otabek va Kumush qaysi asar qahramonlari?', '«O‘tkan kunlar»', ['«Mehrobdan chayon»', '«Kecha va kunduz»', '«Qutlug‘ qon»']),
  mk('Anvar va Ra’no qaysi asar qahramonlari?', '«Mehrobdan chayon»', ['«O‘tkan kunlar»', '«Sarob»', '«Navoiy»']),
  mk('Zebi qaysi asar qahramoni?', '«Kecha va kunduz»', ['«O‘tkan kunlar»', '«Qutlug‘ qon»', '«Ufq»']),
  mk('Saidiy qaysi asar qahramoni?', '«Sarob»', ['«Kecha va kunduz»', '«Diyonat»', '«Shum bola»']),
  mk('Yo‘lchi va Gulnor qaysi asar qahramonlari?', '«Qutlug‘ qon»', ['«Navoiy»', '«Mehrobdan chayon»', '«O‘tkan kunlar»']),
  mk('Qobil bobo qaysi hikoya qahramoni?', '«O‘g‘ri»', ['«Sinchalak»', '«Shum bola»', '«Bahor qaytmaydi»']),
  mk('Edigey qaysi asar qahramoni?', '«Asrga tatigulik kun»', ['«Oq kema»', '«Chol va dengiz»', '«Ota va bolalar»']),
  mk('Raskolnikov qaysi asar qahramoni?', '«Jinoyat va jazo»', ['«Urush va tinchlik»', '«Ota va bolalar»', '«Martin Iden»']),
  mk('Bazarov qaysi asar qahramoni?', '«Ota va bolalar»', ['«Jinoyat va jazo»', '«Urush va tinchlik»', '«Hamlet»']),
  mk('Barchin qaysi asar qahramoni?', '«Alpomish»', ['«Farhod va Shirin»', '«Layli va Majnun»', '«Boburnoma»']),
  mk('Homid qaysi asardagi salbiy qahramon?', '«O‘tkan kunlar»', ['«Kecha va kunduz»', '«Sarob»', '«Qutlug‘ qon»']),
  mk('Solih maxdum qaysi asar qahramoni?', '«Mehrobdan chayon»', ['«O‘tkan kunlar»', '«Kecha va kunduz»', '«Navoiy»']),
  mk('Miryoqub qaysi asar qahramoni?', '«Kecha va kunduz»', ['«Sarob»', '«Mehrobdan chayon»', '«Ufq»']),
  mk('«O‘tkan kunlar»da Otabekning otasi kim?', 'Yusufbek hoji', ['Mirzakarim qutidor', 'Homid', 'Solih maxdum']),
  mk('«O‘tkan kunlar»da Kumushning otasi kim?', 'Mirzakarim qutidor', ['Yusufbek hoji', 'Razzoq so‘fi', 'Solih maxdum']),
  mk('«Kecha va kunduz»da Zebining otasi kim?', 'Razzoq so‘fi', ['Miryoqub', 'Yusufbek hoji', 'Solih maxdum']),
  mk('«Chol va dengiz» qissasidagi cholning ismi nima?', 'Santyago', ['Manolin', 'Edigey', 'Bazarov']),
  mk('«Yulduzli tunlar» romanining bosh qahramoni kim?', 'Zahiriddin Muhammad Bobur', ['Alisher Navoiy', 'Mirzo Ulug‘bek', 'Amir Temur']),
  mk('«Kichkina shahzoda»da shahzodaning sayyorasida qaysi gul o‘sadi?', 'Atirgul', ['Lola', 'Boychechak', 'Nilufar']),
  mk('«Kichkina shahzoda»da shahzodaga do‘stlik sirini o‘rgatgan jonivor kim?', 'Tulki', ['Ilon', 'Qo‘y', 'Bo‘ri'])
];

function shuffle<T>(a: T[], seed: number): T[] {
  const r = [...a];
  let s = seed || 1;
  for (let i = r.length - 1; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280;
    const j = Math.floor((s / 233280) * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}
const pick = (bank: Q[], n: number, seed: number) => {
  const out: Q[] = [];
  while (out.length < n) out.push(...shuffle(bank, seed + out.length));
  return out.slice(0, n);
};

// ---------------------------------------------------------
// Rasmiy tanlov tuzilishiga mos andoza
// ---------------------------------------------------------
export const SIM_STAGES: Stage[] = [
  { n: 1, name: 'Mahalla bosqichi', emoji: '🏘', real: '25 test savoli, har biri 4 ball', pass: { type: 'score', value: 60 } },
  { n: 2, name: 'Tuman (shahar) bosqichi', emoji: '🏙', real: '«Tezkor savol-javob» (10 ta ovozli savol, 30 soniyada ovozli javob) va «Badiiy asarlar bilimdoni» (tasodifiy asar, 2 daqiqa ovozli sharh)', pass: { type: 'top', value: 20 } },
  { n: 3, name: 'Viloyat bosqichi', emoji: '🗺', real: 'Badiiy asarlar bilimdoni va asar taqdimoti', pass: { type: 'top', value: 10 } },
  { n: 4, name: 'Respublika finali', emoji: '🏆', real: '5 ta shart', pass: { type: 'top', value: 3 } }
];

/** Ovozli tezkor savol-javob: { q: savol matni, ans: to'g'ri javob, voice: admin yozgan ovoz (Telegram file_id) } */
export type VQ = { q: string; ans: string; voice?: string | null };
const vq = (x: Q): VQ => ({ q: x.q.replace(/\?$/, '?'), ans: x.o[x.a] });

/** «Badiiy asarlar bilimdoni» uchun asarlar ro'yxati (CRM'da tahrirlanadi; bo'sh bo'lsa — kitoblar bo'limidan olinadi) */
export const DEFAULT_WORKS = [
  'O‘tkan kunlar — Abdulla Qodiriy', 'Mehrobdan chayon — Abdulla Qodiriy', 'Kecha va kunduz — Cho‘lpon', 'Sarob — Abdulla Qahhor',
  'Qutlug‘ qon — Oybek', 'Shum bola — G‘afur G‘ulom', 'Yulduzli tunlar — Pirimqul Qodirov', 'Ikki eshik orasi — O‘tkir Hoshimov',
  'Dunyoning ishlari — O‘tkir Hoshimov', 'Ulug‘bek xazinasi — Odil Yoqubov', 'Otamdan qolgan dalalar — Tog‘ay Murod',
  'Asrga tatigulik kun — Chingiz Aytmatov', 'Kichkina shahzoda — Antuan de Sent-Ekzyuperi', 'Chol va dengiz — Ernest Xeminguey'
];

type Kind = 'test' | 'blitz' | 'audio' | 'voiceqa' | 'bookdraw';
type RoundTpl = { stage: number; name: string; kind: Kind; intro: string; n?: number; bank?: 'g' | 'h' | 'mix'; ppq?: number; sec?: number; min?: number; audioSec?: number; max?: number };
const ROUNDS: RoundTpl[] = [
  { stage: 1, name: 'Kitobxonlik testi', kind: 'test', n: 25, bank: 'mix', ppq: 4, min: 30, intro: '25 ta savol, har biri 4 ball (jami 100). 30 daqiqa.' },
  { stage: 2, name: 'Tezkor savol-javob', kind: 'voiceqa', n: 10, bank: 'mix', ppq: 5, sec: 30, intro: 'Bot 10 ta savolni ovozli yuboradi. Har biriga 30 soniya ichida ovozli javob yuboring. Har to‘g‘ri javob — 5 ball (jami 50).' },
  { stage: 2, name: 'Badiiy asarlar bilimdoni', kind: 'bookdraw', audioSec: 120, max: 50, min: 10, intro: 'Bot ro‘yxatdan tasodifiy bitta asar tanlaydi. Uni 2 daqiqagacha ovozli xabarda sharhlaysiz: mazmuni, g‘oyasi, qahramonlari, sizga bergan saboq. 10 daqiqa ichida yuboring. Hakamlar 50 ballgacha baholaydi.' },
  { stage: 3, name: 'Badiiy asarlar bilimdoni', kind: 'test', n: 20, bank: 'mix', ppq: 2.5, min: 20, intro: '20 ta savol, har biri 2,5 ball.' },
  { stage: 3, name: 'Asar taqdimoti', kind: 'audio', audioSec: 180, max: 50, intro: 'Ro‘yxatdagi bir asarni 3 daqiqagacha ovozli xabarda taqdim eting: mazmuni, g‘oyasi, qahramonlari va sizga bergan saboq. Hakamlar 50 ballgacha baholaydi.' },
  { stage: 4, name: 'Tezkor savol-javob', kind: 'voiceqa', n: 10, bank: 'mix', ppq: 3, sec: 30, intro: '10 ta ovozli savol, har biriga 30 soniyada ovozli javob. Har to‘g‘ri javob — 3 ball.' },
  { stage: 4, name: 'Badiiy asarlar bilimdoni', kind: 'bookdraw', audioSec: 120, max: 20, min: 10, intro: 'Tasodifiy asar — 2 daqiqalik ovozli sharh. 20 ballgacha.' },
  { stage: 4, name: 'Qahramonni top', kind: 'test', n: 10, bank: 'h', ppq: 2, min: 10, intro: 'Qahramon qaysi asardan? 10 ta savol, har biri 2 ball.' },
  { stage: 4, name: 'Sevimli asarim', kind: 'audio', audioSec: 120, max: 15, intro: 'Sevimli asaringiz haqida 2 daqiqagacha gapiring. 15 ballgacha.' },
  { stage: 4, name: 'Yoddan she’r', kind: 'audio', audioSec: 90, max: 15, intro: 'Yoddan bir she’r o‘qing (1,5 daqiqagacha). Ifoda va yodlash baholanadi — 15 ballgacha.' }
];

export const isJuryKind = (k: string) => k === 'audio' || k === 'bookdraw';
export function roundMax(r: any) {
  return isJuryKind(r.kind) ? Number(r.max_points || 0) : (r.questions as any[]).length * Number(r.points_per_q || 0);
}
export function passText(p: Pass | null, final = false) {
  if (!p) return '';
  if (final) return `eng yaxshi ${p.value} kishi — g‘olib`;
  return p.type === 'score' ? `${p.value} ball va undan yuqori` : p.type === 'top' ? `eng yaxshi ${p.value} kishi` : `eng yaxshi ${p.value}%`;
}
export const kindLabel: Record<string, string> = { test: '📝 Test', blitz: '⚡ Tezkor savol-javob (tugmali)', audio: '🎙 Audio (hakamlar)', voiceqa: '⚡🎙 Tezkor savol-javob (ovozli)', bookdraw: '🎲 Tasodifiy asar + ovozli sharh' };

export async function simCreate(title: string) {
  const { data: s, error } = await admin.from('ka_sim_seasons').insert({
    title: title || `Yosh kitobxon — sinov tanlovi ${new Date().getFullYear()}`,
    description: 'Respublika «Yosh kitobxon» tanlovi bosqichlari asosidagi sinov (mashq) tanlovi.',
    stages: SIM_STAGES
  }).select('*').single();
  if (error) return { ok: false, error: error.message };
  const seed = Date.now() % 100000;
  const { data: books } = await admin.from('ka_books').select('title,author').eq('active', true).order('sort').limit(60);
  const works = (books || []).length >= 5 ? (books || []).map(b => `${b.title}${b.author ? ` — ${b.author}` : ''}`) : DEFAULT_WORKS;
  const rows = ROUNDS.map((r, i) => {
    const qs = r.n ? pick(r.bank === 'g' ? BANK_GENERAL : r.bank === 'h' ? BANK_HEROES : [...BANK_GENERAL, ...BANK_HEROES], r.n, seed + i * 13) : [];
    return {
    season_id: s.id, stage: r.stage, ord: i + 1, name: r.name, kind: r.kind, intro: r.intro,
    questions: r.kind === 'voiceqa' ? qs.map(vq) : r.kind === 'bookdraw' ? works.map(w => ({ title: w })) : qs,
    points_per_q: r.ppq ?? 1, sec_per_q: r.sec ?? null, time_limit_min: r.min ?? null,
    audio_max_sec: r.audioSec ?? null, max_points: r.max ?? null
  }; });
  const { error: e2 } = await admin.from('ka_sim_rounds').insert(rows);
  if (e2) return { ok: false, error: e2.message };
  return { ok: true, id: s.id };
}

async function memberChats(ids: number[]) {
  if (!ids.length) return [];
  const { data } = await admin.from('ka_members').select('id,chat_id,full_name').in('id', ids).not('chat_id', 'is', null);
  return data || [];
}
async function bulk(chats: number[], text: string, extra: Record<string, unknown> = {}) {
  let sent = 0;
  for (const c of chats) {
    const r = await send(c, text, extra).catch(() => ({ ok: false }));
    if (r.ok) sent++;
    await sleep(40);
  }
  return sent;
}

/** Hamma a'zolarga tanlov e'loni (ariza tugmasi bilan) */
export async function simAnnounce(seasonId: number) {
  const { data: s } = await admin.from('ka_sim_seasons').select('*').eq('id', seasonId).maybeSingle();
  if (!s) return { ok: false, error: 'Tanlov topilmadi' };
  const { data: members } = await admin.from('ka_members').select('chat_id').eq('status', 'active').not('chat_id', 'is', null);
  const stages = (s.stages as Stage[]).map(st => `${st.emoji} ${st.name}`).join('\n');
  const text = `🏁 <b>${esc(s.title)}</b>\n${esc(s.age_group)} · respublika «Yosh kitobxon» tanlovi tartibida\n\n${stages}\n\n` +
    `Haqiqiy tanlovga tayyorgarlik uchun mashq.${s.reg_closes_at ? `\n📝 Ariza: <b>${fmtDate(s.reg_closes_at)}</b> gacha` : ''}`;
  const sent = await bulk((members || []).map(m => m.chat_id), text, { reply_markup: { inline_keyboard: [[{ text: '📝 Ariza topshirish', callback_data: `sj:${s.id}` }]] } });
  return { ok: true, sent };
}

/** Ariza qabul qilish yopiladi, 1-bosqich boshlanadi */
export async function simStart(seasonId: number) {
  const { data: s } = await admin.from('ka_sim_seasons').update({ status: 'running', current_stage: 1 }).eq('id', seasonId).eq('status', 'registration').select('*').maybeSingle();
  if (!s) return { ok: false, error: 'Tanlov allaqachon boshlangan' };
  const { data: en } = await admin.from('ka_sim_entries').select('member_id').eq('season_id', seasonId);
  const chats = await memberChats((en || []).map(e => e.member_id));
  const st = (s.stages as Stage[])[0];
  const sent = await bulk(chats.map(c => c.chat_id), `🚩 <b>${esc(s.title)}</b> boshlandi!\n\n${st.emoji} <b>${st.name}</b> — shartlar ochilganda shu yerga xabar keladi.\nO‘tish sharti: ${passText(st.pass)}.`);
  return { ok: true, participants: chats.length, sent };
}

/** Shartni ochish va shu bosqich qatnashchilariga xabar */
export async function simOpenRound(roundId: number, hours: number) {
  const closes = new Date(Date.now() + Math.max(1, hours) * 3600000).toISOString();
  const { data: r } = await admin.from('ka_sim_rounds').select('*, season:ka_sim_seasons(*)').eq('id', roundId).maybeSingle();
  if (!r) return { ok: false, error: 'Shart topilmadi' };
  if (r.season.status !== 'running' || r.season.current_stage !== r.stage) return { ok: false, error: 'Bu shart joriy bosqichga tegishli emas' };
  if (r.kind !== 'audio' && !(r.questions as any[]).length) return { ok: false, error: r.kind === 'bookdraw' ? 'Asarlar ro‘yxati bo‘sh' : 'Savollar kiritilmagan' };
  await admin.from('ka_sim_rounds').update({ status: 'open', closes_at: closes }).eq('id', roundId);
  const { data: en } = await admin.from('ka_sim_entries').select('member_id').eq('season_id', r.season_id).eq('stage', r.stage).eq('status', 'active');
  const chats = await memberChats((en || []).map(e => e.member_id));
  const st = (r.season.stages as Stage[]).find(x => x.n === r.stage)!;
  const sent = await bulk(chats.map(c => c.chat_id),
    `${st.emoji} <b>${st.name}</b>\n${kindLabel[r.kind]}: <b>${esc(r.name)}</b>\n\n${esc(r.intro || '')}\n\n⌛ <b>${fmtDate(closes)}</b> gacha. Faqat bitta urinish.`,
    { reply_markup: { inline_keyboard: [[{ text: '▶️ Boshlash', callback_data: `sr:${r.id}` }]] } });
  return { ok: true, participants: chats.length, sent };
}

/** Javoblar bo'yicha ballni hisoblash va natijani yopish */
export async function simFinishResult(resultId: number) {
  const { data: res } = await admin.from('ka_sim_results').select('*, round:ka_sim_rounds(*)').eq('id', resultId).maybeSingle();
  if (!res || res.status !== 'in_progress') return null;
  const now0 = new Date().toISOString();
  if (isJuryKind(res.round.kind)) {
    // Ovoz yuborilmagan — 0 ball
    if (res.file_id) return null;
    await admin.from('ka_sim_results').update({ status: 'done', score: 0, finished_at: now0 }).eq('id', res.id).eq('status', 'in_progress');
    return null;
  }
  if (res.round.kind === 'voiceqa') {
    const given = ((res.answers as any[]) || []).filter(a => a && a.f).length;
    const { data: upd } = await admin.from('ka_sim_results').update({ status: given ? 'pending' : 'done', total: (res.qorder as any[]).length, finished_at: now0, score: 0 })
      .eq('id', res.id).eq('status', 'in_progress').select('*').maybeSingle();
    return upd ? { ...upd, round: res.round } : null;
  }
  const qs = res.round.questions as Q[];
  const order = (res.qorder as number[]).length ? res.qorder as number[] : qs.map((_, i) => i);
  const answers = res.answers as (number | null)[];
  let correct = 0;
  order.forEach((qi, i) => { if (answers[i] !== null && answers[i] !== undefined && answers[i] === qs[qi]?.a) correct++; });
  const score = Math.round(correct * Number(res.round.points_per_q) * 100) / 100;
  const now = new Date();
  const { data: upd } = await admin.from('ka_sim_results').update({
    status: 'done', correct, total: order.length, score, finished_at: now.toISOString(),
    duration_sec: Math.round((now.getTime() - new Date(res.started_at).getTime()) / 1000)
  }).eq('id', res.id).eq('status', 'in_progress').select('*').maybeSingle();
  return upd ? { ...upd, round: res.round } : null;
}

/** Shartni yopish (tugallanmagan urinishlar hisoblanadi) */
export async function simCloseRound(roundId: number) {
  await admin.from('ka_sim_rounds').update({ status: 'closed' }).eq('id', roundId);
  const { data: open } = await admin.from('ka_sim_results').select('id').eq('round_id', roundId).eq('status', 'in_progress');
  for (const o of open || []) await simFinishResult(o.id);
  return { ok: true, finished: (open || []).length };
}

/** Hakam bahosi (audio shart) */
export async function simGrade(resultId: number, score: number, comment: string, staffId: string | null) {
  const { data: res } = await admin.from('ka_sim_results').select('*, round:ka_sim_rounds(name,max_points), member:ka_members(chat_id)').eq('id', resultId).maybeSingle();
  if (!res || !res.file_id) return { ok: false, error: 'Natija topilmadi' };
  const max = Number(res.round.max_points || 0);
  const s = Math.max(0, Math.min(max, Math.round(score * 10) / 10));
  await admin.from('ka_sim_results').update({ score: s, status: 'graded', jury_comment: comment || null, graded_by: staffId }).eq('id', resultId);
  if (res.member?.chat_id) await send(res.member.chat_id, `🎙 «${esc(res.round.name)}» sharti baholandi: <b>${s}/${max}</b> ball.${comment ? `\n💬 Hakam izohi: <i>${esc(comment)}</i>` : ''}`).catch(() => {});
  return { ok: true, score: s };
}

/** Hakam bahosi: ovozli tezkor savol-javob — har javobga ✅/❌ */
export async function simGradeQA(resultId: number, marks: boolean[], comment: string, staffId: string | null) {
  const { data: res } = await admin.from('ka_sim_results').select('*, round:ka_sim_rounds(name,points_per_q,kind), member:ka_members(chat_id)').eq('id', resultId).maybeSingle();
  if (!res || res.round.kind !== 'voiceqa') return { ok: false, error: 'Natija topilmadi' };
  const answers = ((res.answers as any[]) || []).map((a, i) => (a ? { ...a, ok: !!marks[i] && !!a.f } : a));
  const correct = answers.filter(a => a?.ok).length;
  const score = Math.round(correct * Number(res.round.points_per_q) * 100) / 100;
  const total = (res.qorder as any[]).length;
  await admin.from('ka_sim_results').update({ answers, correct, score, status: 'graded', jury_comment: comment || null, graded_by: staffId }).eq('id', resultId);
  if (res.member?.chat_id) await send(res.member.chat_id, `⚡ «${esc(res.round.name)}» baholandi: <b>${correct}/${total}</b> to‘g‘ri javob — <b>${score}</b> ball.${comment ? `\n💬 Hakam izohi: <i>${esc(comment)}</i>` : ''}`).catch(() => {});
  return { ok: true, score, correct };
}

/** Joriy bosqich natijalari (reyting) */
export async function simStageTable(seasonId: number, stage: number) {
  const [{ data: rounds }, { data: entries }] = await Promise.all([
    admin.from('ka_sim_rounds').select('id,name,kind').eq('season_id', seasonId).eq('stage', stage).order('ord'),
    admin.from('ka_sim_entries').select('id,member_id,status,stage').eq('season_id', seasonId).gte('stage', stage)
  ]);
  const ids = (rounds || []).map(r => r.id);
  const { data: results } = ids.length ? await admin.from('ka_sim_results').select('member_id,round_id,score,status,duration_sec').in('round_id', ids) : { data: [] as any[] };
  const rows = (entries || []).map(e => {
    const mine = (results || []).filter(r => r.member_id === e.member_id);
    return {
      entry: e, took: mine.length, pending: mine.filter(r => r.status === 'pending').length,
      total: Math.round(mine.reduce((s, r) => s + Number(r.score || 0), 0) * 100) / 100,
      time: mine.reduce((s, r) => s + Number(r.duration_sec || 0), 0)
    };
  }).sort((a, b) => b.total - a.total || a.time - b.time);
  return { rounds: rounds || [], rows };
}

/** Bosqichni yakunlash: o'tganlar keyingi bosqichga, finalda g'oliblar va sertifikatlar */
export async function simFinalize(seasonId: number, force = false) {
  const { data: s } = await admin.from('ka_sim_seasons').select('*').eq('id', seasonId).maybeSingle();
  if (!s || s.status !== 'running') return { ok: false, error: 'Tanlov faol emas' };
  const stages = s.stages as Stage[];
  const st = stages.find(x => x.n === s.current_stage)!;
  const isFinal = s.current_stage === Math.max(...stages.map(x => x.n));
  // Ochiq shartlarni yopish
  const { data: openRounds } = await admin.from('ka_sim_rounds').select('id').eq('season_id', seasonId).eq('stage', s.current_stage).eq('status', 'open');
  for (const r of openRounds || []) await simCloseRound(r.id);
  const { rows } = await simStageTable(seasonId, s.current_stage);
  const active = rows.filter(r => r.entry.stage === s.current_stage && r.entry.status === 'active');
  const pending = active.reduce((n, r) => n + r.pending, 0);
  if (pending && !force) return { ok: false, error: `${pending} ta audio javob hali baholanmagan`, pending };

  const played = active.filter(r => r.took > 0);
  const p = st.pass || { type: 'top', value: 3 };
  const limit = p.type === 'top' ? p.value : p.type === 'pct' ? Math.max(1, Math.ceil(played.length * p.value / 100)) : Infinity;
  let passed = 0;
  const outcome: { member_id: number; ok: boolean; rank: number; total: number }[] = [];
  for (let i = 0; i < active.length; i++) {
    const r = active[i];
    const rank = i + 1;
    const ok = r.took > 0 && (p.type === 'score' ? r.total >= p.value : rank <= limit);
    const hist = { stage: s.current_stage, score: r.total, rank, of: played.length, passed: ok };
    const { data: e } = await admin.from('ka_sim_entries').select('history').eq('id', r.entry.id).single();
    const history = [...((e?.history as any[]) || []).filter(h => h.stage !== s.current_stage), hist];
    if (isFinal) {
      await admin.from('ka_sim_entries').update({ history, place: rank, status: ok ? 'winner' : 'out', out_stage: ok ? null : s.current_stage }).eq('id', r.entry.id);
    } else {
      await admin.from('ka_sim_entries').update(ok ? { history, stage: s.current_stage + 1 } : { history, status: 'out', out_stage: s.current_stage }).eq('id', r.entry.id);
    }
    if (ok) passed++;
    outcome.push({ member_id: r.entry.member_id, ok, rank, total: r.total });
  }

  const next = stages.find(x => x.n === s.current_stage + 1);
  await admin.from('ka_sim_seasons').update(isFinal ? { status: 'finished' } : { current_stage: s.current_stage + 1 }).eq('id', seasonId);

  // Xabarlar
  const chats = new Map((await memberChats(outcome.map(o => o.member_id))).map(m => [m.id, m.chat_id]));
  let sent = 0;
  for (const o of outcome) {
    const chat = chats.get(o.member_id);
    if (isFinal) {
      // Finalchilar sertifikat oladi
      const title = `${s.title} — Respublika finali`;
      const { data: ex } = await admin.from('ka_completions').select('id').eq('member_id', o.member_id).eq('sim_season_id', seasonId).maybeSingle();
      let compId = ex?.id;
      const points = ({ 1: 30, 2: 20, 3: 10 } as Record<number, number>)[o.rank] || 5;
      if (!compId) {
        const { data: cert } = await admin.rpc('ka_next_cert');
        const { data: c } = await admin.from('ka_completions').insert({
          member_id: o.member_id, kind: 'contest', title, test_pct: Math.round(o.total), rank: o.rank, points, cert_no: cert, sim_season_id: seasonId
        }).select('id').single();
        compId = c?.id;
      }
      if (chat) {
        await send(chat, o.ok
          ? `🏆 <b>Tabriklaymiz!</b>\n«${esc(s.title)}» finalida <b>${o.rank}-o‘rin</b>ni egalladingiz! Ball: <b>${o.total}</b>`
          : `🏁 «${esc(s.title)}» finali yakunlandi.\nSizning o‘rningiz: <b>${o.rank}</b> · ball: <b>${o.total}</b>. Finalga chiqqaningiz — katta yutuq! 👏`).catch(() => {});
        if (compId) await sendCertificate(compId).catch(() => {});
        if (o.ok && o.rank <= 3) await import('./family.ts').then(f => f.pledgeDue(o.member_id, `«${s.title}» finalida ${o.rank}-o‘rinni egalladi`)).catch(() => {});
        sent++;
      }
    } else if (chat) {
      const r = await send(chat, o.ok
        ? `✅ <b>${st.name}dan o‘tdingiz!</b>\nBall: <b>${o.total}</b> · o‘rin: <b>${o.rank}</b>/${played.length}\n\nKeyingi: ${next!.emoji} <b>${next!.name}</b>. Shartlar ochilganda xabar beramiz.`
        : `${st.emoji} <b>${st.name}</b> yakunlandi.\nBall: <b>${o.total}</b> · o‘rin: <b>${o.rank}</b>/${played.length}\nO‘tish sharti: ${passText(st.pass)}.\n\n📚 Bu safar keyingi bosqichga chiqa olmadingiz — kitoblarni takrorlab, haqiqiy tanlovga tayyorlaning!`).catch(() => ({ ok: false }));
      if (r.ok) sent++;
    }
    await sleep(40);
  }
  return { ok: true, stage: st.name, participants: active.length, passed, finished: isFinal, sent };
}
