// =========================================================
// 🗂 Katalog · 👨‍👩‍👧 «1+3» (ota-ona xabarlari, va'dalar) · ⚔️ Jang va turnir · 👨‍👩‍👧 Oilaviy tanlov
// Bot va CRM (ka-admin) uchun umumiy mantiq
// =========================================================
import { admin, esc, fmtDate, money, send, sleep, tg } from './common.ts';
import { sendBookFile, sendCertificate } from './academy.ts';
import { BANK_GENERAL, BANK_HEROES, Q } from './sim.ts';

// ---------------------------------------------------------
// 🗂 Ierarxik katalog
// ---------------------------------------------------------
export type CatSec = { key: string; icon: string; name: string; note?: string; subs?: [string, string][] };
export const CATALOG: CatSec[] = [
  { key: 'milliy', icon: '🇺🇿', name: 'Milliy kitobxonlik harakati', subs: [['1-4', '1–4-sinflar'], ['5-8', '5–8-sinflar'], ['9-11', '9–11-sinflar']] },
  { key: 'yosh', icon: '🏆', name: 'Yosh kitobxon tanlovi', subs: [['10-14', '10–14 yosh'], ['15-19', '15–19 yosh'], ['20-30', '20–30 yosh']] },
  { key: 'jadid', icon: '📜', name: 'Jadidlar izidan tanlovi' },
  { key: 'oila', icon: '👨‍👩‍👧', name: 'Yosh kitobxon oila tanlovi', note: 'Yagona kitoblar ro‘yxati' },
  { key: 'sertifikat', icon: '🎓', name: 'Milliy sertifikat kitoblari' },
  { key: 'attest', icon: '👩‍🏫', name: 'Attestatsiyaga tayyorgarlik', note: 'Fanlar kesimida', subs: [['matematika', 'Matematika'], ['ingliz', 'Ingliz tili'], ['ona-tili', 'Ona tili va adabiyot'], ['tarix', 'Tarix'], ['pedagogika', 'Pedagogika tarixi'], ['psixologiya', 'Psixologiya'], ['boshqa', 'Boshqa fanlar']] }
];
export function catLabel(key: string) {
  const [k, sub] = key.split(':');
  const s = CATALOG.find(c => c.key === k);
  if (!s) return key;
  const sl = sub ? s.subs?.find(x => x[0] === sub)?.[1] : '';
  return `${s.icon} ${s.name}${sl ? ' · ' + sl : ''}`;
}
/** A'zoning yoshi/sinfiga mos katalog bo'limlari (tavsiya uchun) */
export function memberSections(m: any): string[] {
  const age = m?.age || (m?.birth_year ? new Date().getFullYear() - m.birth_year : 0);
  const out: string[] = [];
  if (m?.grade) out.push(`milliy:${m.grade <= 4 ? '1-4' : m.grade <= 8 ? '5-8' : '9-11'}`);
  if (age >= 10 && age <= 14) out.push('yosh:10-14');
  else if (age >= 15 && age <= 19) out.push('yosh:15-19');
  else if (age >= 20 && age <= 30) out.push('yosh:20-30');
  if (!m?.grade && age >= 7 && age <= 17) out.push(`milliy:${age <= 10 ? '1-4' : age <= 14 ? '5-8' : '9-11'}`);
  return out;
}

export const rnd = (n = 8) => {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', b = crypto.getRandomValues(new Uint8Array(n));
  return [...b].map(x => abc[x % abc.length]).join('');
};
function shuffle<T>(a: T[]) {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}

// ---------------------------------------------------------
// 👨‍👩‍👧 «1+3»: ota-onaga trigger xabarlar
// ---------------------------------------------------------
export const RELATIONS = ['Ota', 'Ona', 'Buvi', 'Bobo', 'Aka / opa', 'Amaki / xola', 'Boshqa'];
export const PLEDGE_KINDS: Record<string, string> = { kitob: '📚 Kitob', sovga: '🎁 Sovg‘a', safar: '✈️ Safar / sayohat', boshqa: '✍️ Boshqa' };

async function linkedRelatives(memberId: number) {
  const { data } = await admin.from('ka_relatives').select('id,chat_id,relation,full_name').eq('member_id', memberId).eq('notify', true).not('chat_id', 'is', null);
  return data || [];
}
async function logNote(relId: number, memberId: number, kind: string, bookId: number | null, text: string) {
  const { error } = await admin.from('ka_parent_notes').insert({ relative_id: relId, member_id: memberId, kind, book_id: bookId, text: text.slice(0, 2000) });
  return !error; // takroriy (unique) — yubormaymiz
}
const childWord = (rel: string) => (['Ota', 'Ona'].includes(rel) ? 'Farzandingiz' : rel === 'Buvi' || rel === 'Bobo' ? 'Nabirangiz' : 'Yaqiningiz');

/** Kitob o'qishni boshladi (birinchi marta PDF/audio oldi) */
export async function parentsOnStart(memberId: number, bookId: number) {
  const rels = await linkedRelatives(memberId);
  if (!rels.length) return;
  const [{ data: m }, { data: b }] = await Promise.all([
    admin.from('ka_members').select('full_name').eq('id', memberId).maybeSingle(),
    admin.from('ka_books').select('title,author,description').eq('id', bookId).maybeSingle()
  ]);
  if (!m || !b) return;
  for (const r of rels) {
    const text = `📖 ${childWord(r.relation)} <b>${esc(m.full_name)}</b> «${esc(b.title)}»${b.author ? ` (${esc(b.author)})` : ''} kitobini o‘qishni boshladi.\n\n${b.description ? `📝 <b>Annotatsiya:</b> ${esc(String(b.description).slice(0, 700))}\n\n` : ''}💬 Kechqurun kitob haqida so‘rab ko‘ring — qiziqishingiz uni ruhlantiradi!`;
    if (await logNote(r.id, memberId, 'start', bookId, text)) await send(r.chat_id, text).catch(() => {});
    await sleep(40);
  }
}

/** Kitob yakunlandi (test + taqriz) — tashakkur, annotatsiya, taqriz; har 4 kitobda motivatsiya + tavsiya */
export async function parentsOnFinish(memberId: number, bookId: number) {
  const rels = await linkedRelatives(memberId);
  if (!rels.length) return;
  const [{ data: m }, { data: b }, { count }] = await Promise.all([
    admin.from('ka_members').select('*').eq('id', memberId).maybeSingle(),
    admin.from('ka_books').select('id,title,author,description,review_text').eq('id', bookId).maybeSingle(),
    admin.from('ka_completions').select('id', { count: 'exact', head: true }).eq('member_id', memberId).eq('kind', 'book')
  ]);
  if (!m || !b) return;
  const n = count || 0;
  for (const r of rels) {
    const text = `🌟 <b>Tashakkurnoma</b>\n\n${childWord(r.relation)} <b>${esc(m.full_name)}</b> zamonaviy axborot asrida «<b>${esc(b.title)}</b>» kitobini o‘qib tugatdi, bilim testidan o‘tdi va taqriz topshirdi.\n\nBu — ta’limga e’tiborli oilada o‘sayotgan, sog‘lom muhit mevasi. Farzandingizni tarbiyalaganingiz uchun tashakkur! 🙏` +
      (b.description ? `\n\n📝 <b>Annotatsiya:</b> ${esc(String(b.description).slice(0, 800))}` : '') +
      (b.review_text ? `\n\n🖋 <b>Taqriz:</b> ${esc(String(b.review_text).slice(0, 1200))}` : '') +
      `\n\n📚 Jami o‘qigan kitoblari: <b>${n}</b>`;
    if (await logNote(r.id, memberId, 'finish', bookId, text)) await send(r.chat_id, text).catch(() => {});
    await sleep(40);
  }
  if (n > 0 && n % 4 === 0) await parentsMotivation(m, n, rels);
}

async function parentsMotivation(m: any, n: number, rels: any[]) {
  // Yoshiga mos, hali o'qilmagan kitob (audio bo'lsa — afzal)
  const { data: done } = await admin.from('ka_completions').select('book_id').eq('member_id', m.id).eq('kind', 'book');
  const doneIds = new Set((done || []).map(d => d.book_id));
  const secs = memberSections(m);
  let pool: any[] = [];
  if (secs.length) ({ data: pool = [] } = await admin.from('ka_books').select('*').eq('active', true).overlaps('sections', secs).limit(50) as any);
  if (!pool?.length) ({ data: pool = [] } = await admin.from('ka_books').select('*').eq('active', true).limit(50) as any);
  const cand = (pool || []).filter(b => !doneIds.has(b.id));
  const pick = cand.find(b => b.audio_path || b.audio_file_id) || cand[0];
  for (const r of rels) {
    const text = `💐 <b>${childWord(r.relation)} allaqachon ${n} ta asarni yakunladi!</b>\n\nKitobga bo‘lgan muhabbat irsiy — genlaringizdagi sog‘lom qiziqish davom etmoqda. Sizning o‘qish madaniyatingizni qo‘llab-quvvatlash uchun mutolaa uchun maxsus tavsiya${pick ? ` — «<b>${esc(pick.title)}</b>»${pick.author ? ` (${esc(pick.author)})` : ''}` : ''} va audiokitobni havola qilamiz. 🎧` +
      (pick?.description ? `\n\n📝 ${esc(String(pick.description).slice(0, 500))}` : '');
    await logNote(r.id, m.id, 'motivation', pick?.id || null, text);
    await send(r.chat_id, text).catch(() => {});
    if (pick) {
      const kind = pick.audio_path || pick.audio_file_id ? 'audio' : pick.pdf_path || pick.pdf_file_id ? 'pdf' : null;
      if (kind) await sendBookFile(r.chat_id, pick, kind as any).catch(() => {});
    }
    await sleep(60);
  }
}

/** G'alaba: ota-onalik va'dalari «bajarilishi kerak» holatiga o'tadi va ota-onaga xabar boradi */
export async function pledgeDue(memberId: number, reason: string) {
  const { data: pls } = await admin.from('ka_pledges').select('*, rel:ka_relatives(chat_id,relation)').eq('member_id', memberId).eq('status', 'active');
  if (!pls?.length) return 0;
  const { data: m } = await admin.from('ka_members').select('full_name,chat_id').eq('id', memberId).maybeSingle();
  for (const p of pls) {
    await admin.from('ka_pledges').update({ status: 'due', due_reason: reason, due_at: new Date().toISOString(), reminded_at: new Date().toISOString(), remind_count: 1 }).eq('id', p.id);
    const chat = (p.rel as any)?.chat_id;
    if (chat) {
      const text = `🏆 <b>Xushxabar!</b> ${childWord((p.rel as any).relation)} <b>${esc(m?.full_name)}</b> — ${esc(reason)}!\n\nAkademiya rasmiy sertifikat va e’tirofni taqdim etdi. Endi navbat sizda 🙂\n🤝 Siz va’da qilgan rag‘bat: <b>${PLEDGE_KINDS[p.kind] || ''} — ${esc(p.text)}</b>\n\nVa’dani bajargach, rasmga olib shu yerga yuboring.`;
      await send(chat, text, { reply_markup: { inline_keyboard: [[{ text: '✅ Va’dani bajardim (rasm yuborish)', callback_data: `pf:${p.id}` }]] } }).catch(() => {});
      await logNote(p.relative_id, memberId, 'pledge_due', null, text);
    }
  }
  if (m?.chat_id) await send(m.chat_id, `🤝 Oilangiz bergan va’da (${pls.length} ta) haqida ota-onangizga eslatdik. Tabriklaymiz! 🎉`).catch(() => {});
  return pls.length;
}

/** Cron: bajarilmagan va'dalarni 3 kunda bir eslatish (ko'pi bilan 5 marta) */
export async function pledgeReminders() {
  const { data } = await admin.from('ka_pledges').select('*, rel:ka_relatives(chat_id,relation), member:ka_members(full_name)')
    .eq('status', 'due').lt('reminded_at', new Date(Date.now() - 3 * 86400000).toISOString()).lt('remind_count', 5).limit(30);
  let n = 0;
  for (const p of data || []) {
    const chat = (p.rel as any)?.chat_id;
    await admin.from('ka_pledges').update({ reminded_at: new Date().toISOString(), remind_count: p.remind_count + 1 }).eq('id', p.id);
    if (!chat) continue;
    await send(chat, `⏰ <b>Eslatma:</b> ${esc((p.member as any)?.full_name)} g‘alabasi uchun va’da qilingan rag‘bat — <b>${esc(p.text)}</b>.\nBola sizning so‘zingizga ishonadi 💛 Bajargach, rasmini yuboring.`, {
      reply_markup: { inline_keyboard: [[{ text: '✅ Bajardim (rasm yuborish)', callback_data: `pf:${p.id}` }]] }
    }).catch(() => {});
    n++; await sleep(40);
  }
  return n;
}

// ---------------------------------------------------------
// ⚔️ Jang (1v1 quiz)
// ---------------------------------------------------------
export const BATTLE_SEC = 20;
async function battleQuestions(n: number): Promise<Q[]> {
  const { data: tests } = await admin.from('ka_tests').select('questions').eq('kind', 'book').eq('active', true).limit(30);
  const fromBooks = (tests || []).flatMap(t => (t.questions as Q[]) || []).filter(q => q?.o?.length >= 2 && q.a >= 0);
  return shuffle([...BANK_GENERAL, ...BANK_HEROES, ...fromBooks]).slice(0, n);
}
async function names(ids: (number | null)[]) {
  const { data } = await admin.from('ka_members').select('id,full_name,chat_id').in('id', ids.filter(Boolean) as number[]);
  return new Map((data || []).map(m => [m.id, m]));
}
const dots = (ans: any[], n: number) => Array.from({ length: n }, (_, i) => (ans[i] ? (ans[i].ok ? '🟢' : '🔴') : '⚪')).join('');

export function battleBoard(b: any, A: any, B: any) {
  const n = (b.questions as Q[]).length;
  const head = b.tournament_id ? `🏆 Turnir · ${roundName(b.round, b._rounds)}\n` : '';
  const st = b.status === 'done' ? `\n\n🏁 <b>Jang tugadi!</b> G‘olib: <b>${esc((b.winner_id === b.a_id ? A : B)?.full_name || '—')}</b> 🎉` : b.status === 'waiting' ? '\n\n⏳ Raqib kutilmoqda…' : '';
  return `⚔️ <b>JANG</b> — jonli tablo\n${head}\n🔵 <b>${esc(A?.full_name || '—')}</b>: ${Number(b.a_score)} ball\n${dots(b.a_ans, n)}\n\n🔴 <b>${esc(B?.full_name || '…')}</b>: ${Number(b.b_score)} ball\n${dots(b.b_ans, n)}${st}`;
}
export function roundName(r: number, total?: number) {
  if (!total) return `${r}-tur`;
  const left = total - r;
  return left === 0 ? 'FINAL' : left === 1 ? 'Yarim final' : left === 2 ? 'Chorak final' : `1/${2 ** left} final`;
}
async function tourRounds(tid: number | null) {
  if (!tid) return undefined;
  const { data: t } = await admin.from('ka_tournaments').select('size').eq('id', tid).maybeSingle();
  return t ? Math.log2(t.size) : undefined;
}

/** Tablo xabarlarini ikkala o'yinchida yangilash */
export async function refreshBoards(battleId: number) {
  const { data: b } = await admin.from('ka_battles').select('*').eq('id', battleId).maybeSingle();
  if (!b) return;
  b._rounds = await tourRounds(b.tournament_id);
  const ms = await names([b.a_id, b.b_id]);
  const A = ms.get(b.a_id), B = ms.get(b.b_id);
  const text = battleBoard(b, A, B);
  for (const [who, msg] of [[A, b.a_msg], [B, b.b_msg]] as [any, number][]) {
    if (who?.chat_id && msg) await tg('editMessageText', { chat_id: who.chat_id, message_id: msg, text, parse_mode: 'HTML' }).catch(() => {});
  }
}

export async function battleCreate(memberId: number, q = 7) {
  const { data, error } = await admin.from('ka_battles').insert({ a_id: memberId, invite_code: rnd(6), questions: await battleQuestions(q), status: 'waiting' }).select('*').single();
  if (error) throw error;
  return data;
}

/** Raqib qo'shildi — jang boshlanadi */
export async function battleJoin(battleId: number, memberId: number) {
  const { data: b } = await admin.from('ka_battles').update({ b_id: memberId, status: 'active', started_at: new Date().toISOString(), deadline: new Date(Date.now() + 2 * 3600000).toISOString() })
    .eq('id', battleId).eq('status', 'waiting').is('b_id', null).neq('a_id', memberId).select('*').maybeSingle();
  if (!b) return null;
  await battleAnnounce(b);
  return b;
}

/** Ikkala o'yinchiga tablo + «Boshlash» */
export async function battleAnnounce(b: any) {
  b._rounds = await tourRounds(b.tournament_id);
  const ms = await names([b.a_id, b.b_id]);
  const A = ms.get(b.a_id), B = ms.get(b.b_id);
  const upd: Record<string, number> = {};
  for (const [side, me, op] of [['a', A, B], ['b', B, A]] as [string, any, any][]) {
    if (!me?.chat_id) continue;
    const r = await send(me.chat_id, battleBoard(b, A, B));
    if (r.ok) upd[`${side}_msg`] = r.result.message_id;
    await send(me.chat_id, `⚔️ Raqibingiz: <b>${esc(op?.full_name || '—')}</b>\n📝 ${(b.questions as Q[]).length} ta savol · har biriga ${BATTLE_SEC} soniya.\nTo‘g‘ri javob + tezlik = ko‘proq ball!${b.deadline ? `\n⏳ Muddat: ${fmtDate(b.deadline)}` : ''}`, {
      reply_markup: { inline_keyboard: [[{ text: '▶️ Jangni boshlash', callback_data: `bs:${b.id}` }]] }
    }).catch(() => {});
  }
  if (Object.keys(upd).length) await admin.from('ka_battles').update(upd).eq('id', b.id);
}

export async function battleSendQ(chatId: number, b: any, side: 'a' | 'b', messageId?: number) {
  const qs = b.questions as Q[];
  const idx = b[`${side}_cur`];
  if (idx >= qs.length) return;
  const q = qs[idx];
  const text = `⚔️ <b>${idx + 1}/${qs.length}</b> · ⏱ ${BATTLE_SEC} s\n\n<b>${esc(q.q)}</b>`;
  const kb = { inline_keyboard: q.o.map((o, i) => [{ text: `${'ABCDEF'[i]}) ${o}`.slice(0, 60), callback_data: `ba:${b.id}:${idx}:${i}` }]) };
  await admin.from('ka_battles').update({ [`${side}_q_at`]: new Date().toISOString() }).eq('id', b.id);
  if (messageId) await tg('editMessageText', { chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup: kb });
  else await send(chatId, text, { reply_markup: kb });
}

export async function battleAnswer(chatId: number, memberId: number, battleId: number, idx: number, opt: number, messageId: number) {
  const { data: b } = await admin.from('ka_battles').select('*').eq('id', battleId).maybeSingle();
  if (!b || b.status !== 'active') return 'Jang yakunlangan';
  const side = b.a_id === memberId ? 'a' : b.b_id === memberId ? 'b' : null;
  if (!side || b[`${side}_cur`] !== idx) return '';
  const q = (b.questions as Q[])[idx];
  const ms = Date.now() - new Date(b[`${side}_q_at`] || Date.now()).getTime();
  const late = ms > (BATTLE_SEC + 2) * 1000;
  const ok = !late && opt === q.a;
  const pts = ok ? 10 + Math.max(0, 10 - Math.floor(ms / 2000)) : 0;   // tezlik bonusi
  const ans = [...(b[`${side}_ans`] as any[]), { o: opt, ok, ms, late }];
  const { data: upd } = await admin.from('ka_battles').update({ [`${side}_ans`]: ans, [`${side}_cur`]: idx + 1, [`${side}_score`]: Number(b[`${side}_score`]) + pts })
    .eq('id', b.id).eq(`${side}_cur`, idx).select('*').maybeSingle();
  if (!upd) return '';
  if (idx + 1 < (b.questions as Q[]).length) await battleSendQ(chatId, upd, side, messageId);
  else await tg('editMessageText', { chat_id: chatId, message_id: messageId, text: `✅ Javoblaringiz qabul qilindi! Ball: <b>${Number(upd[`${side}_score`])}</b>\nRaqib tugatishini kutamiz — tablo avtomatik yangilanadi.`, parse_mode: 'HTML' });
  const other = side === 'a' ? 'b' : 'a';
  if (idx + 1 >= (b.questions as Q[]).length && upd[`${other}_cur`] >= (b.questions as Q[]).length) await battleFinish(b.id);
  else await refreshBoards(b.id);
  return late ? '⏱ Vaqt tugadi' : ok ? `✅ +${pts}` : '❌';
}

/** Jangni yakunlash (ikkalasi tugatdi yoki muddat o'tdi) */
export async function battleFinish(battleId: number, forced = false) {
  const { data: b } = await admin.from('ka_battles').select('*').eq('id', battleId).maybeSingle();
  if (!b || b.status === 'done') return b;
  let winner = b.a_id;
  if (!b.b_id) winner = b.a_id;
  else if (!b.a_id) winner = b.b_id;
  else {
    const sa = Number(b.a_score), sb = Number(b.b_score);
    if (sa !== sb) winner = sa > sb ? b.a_id : b.b_id;
    else {
      const ta = (b.a_ans as any[]).reduce((s, x) => s + (x.ms || 0), 0) + (b.questions.length - b.a_cur) * 99999;
      const tb = (b.b_ans as any[]).reduce((s, x) => s + (x.ms || 0), 0) + (b.questions.length - b.b_cur) * 99999;
      winner = ta <= tb ? b.a_id : b.b_id;
    }
  }
  const { data: done } = await admin.from('ka_battles').update({ status: 'done', winner_id: winner, finished_at: new Date().toISOString() }).eq('id', b.id).neq('status', 'done').select('*').maybeSingle();
  if (!done) return b;
  await refreshBoards(b.id);
  const ms = await names([b.a_id, b.b_id]);
  for (const id of [b.a_id, b.b_id]) {
    const m = ms.get(id);
    if (!m?.chat_id) continue;
    await send(m.chat_id, id === winner
      ? `🏆 <b>G‘alaba!</b> Siz jangda yutdingiz! ${forced ? '(muddat tugadi)' : ''}${b.tournament_id ? '\nTurnirda keyingi bosqichga chiqdingiz — keyingi jang haqida xabar beramiz.' : ''}`
      : `💪 Bu safar raqib kuchliroq chiqdi. ${b.tournament_id ? 'Turnirdagi ishtirokingiz uchun rahmat!' : 'Yana jang qiling — har jang bilimni oshiradi!'}`, {
      reply_markup: b.tournament_id ? undefined : { inline_keyboard: [[{ text: '⚔️ Yana jang', callback_data: 'bt' }]] }
    }).catch(() => {});
  }
  if (b.tournament_id) await tourAdvance(b.tournament_id);
  return done;
}

// ---------------------------------------------------------
// 🏆 Turnir setkasi
// ---------------------------------------------------------
export async function tourStart(tid: number) {
  const { data: t } = await admin.from('ka_tournaments').select('*').eq('id', tid).maybeSingle();
  if (!t || t.status !== 'registration') return { ok: false, error: 'Turnir ro‘yxat bosqichida emas' };
  const { data: es } = await admin.from('ka_tour_entries').select('member_id').eq('tournament_id', tid);
  const players = shuffle((es || []).map(e => e.member_id));
  if (players.length < 2) return { ok: false, error: 'Kamida 2 ishtirokchi kerak' };
  let size = 2; while (size < players.length) size *= 2;
  size = Math.min(Math.max(size, 4), t.size);
  const list = players.slice(0, size);
  for (let i = 0; i < list.length; i++) await admin.from('ka_tour_entries').update({ seed: i + 1 }).eq('tournament_id', tid).eq('member_id', list[i]);
  await admin.from('ka_tournaments').update({ status: 'running', round: 1, size }).eq('id', tid);
  // Kuchli juftlik bo'lmasligi uchun bye'lar oxirida
  const pairs: [number, number | null][] = [];
  for (let s = 0; s < size / 2; s++) pairs.push([list[s] ?? null, list[size - 1 - s] ?? null] as any);
  await createRound({ ...t, size }, 1, pairs);
  return { ok: true, players: list.length, size };
}

async function createRound(t: any, round: number, pairs: [number | null, number | null][]) {
  const deadline = new Date(Date.now() + (t.hours_per_round || 24) * 3600000).toISOString();
  for (let slot = 0; slot < pairs.length; slot++) {
    const [a, bId] = pairs[slot];
    const bye = !a || !bId;
    const { data: b } = await admin.from('ka_battles').insert({
      tournament_id: t.id, round, slot, a_id: a || bId, b_id: bye ? null : bId,
      questions: bye ? [] : await battleQuestions(t.q_count || 7),
      status: bye ? 'done' : 'active', winner_id: bye ? (a || bId) : null, started_at: new Date().toISOString(),
      finished_at: bye ? new Date().toISOString() : null, deadline
    }).select('*').single();
    if (b && !bye) await battleAnnounce(b);
    else if (b && bye) {
      const ms = await names([b.a_id]);
      const m = ms.get(b.a_id);
      if (m?.chat_id) await send(m.chat_id, `🏆 «${esc(t.title)}»: bu turda raqibingiz yo‘q — avtomatik keyingi bosqichga o‘tdingiz!`).catch(() => {});
    }
    await sleep(40);
  }
  await tourAdvance(t.id);
}

/** Tur yakunlandimi — keyingi turni yaratish yoki turnirni yakunlash */
export async function tourAdvance(tid: number) {
  const { data: t } = await admin.from('ka_tournaments').select('*').eq('id', tid).maybeSingle();
  if (!t || t.status !== 'running') return;
  const { data: bs } = await admin.from('ka_battles').select('*').eq('tournament_id', tid).eq('round', t.round).order('slot');
  if (!bs?.length || bs.some(b => b.status !== 'done')) return;
  const winners = bs.map(b => b.winner_id);
  // Mag'lublar
  for (const b of bs) {
    const loser = b.winner_id === b.a_id ? b.b_id : b.a_id;
    if (loser) await admin.from('ka_tour_entries').update({ out_round: t.round }).eq('tournament_id', tid).eq('member_id', loser);
  }
  if (winners.length === 1) {
    // Final tugadi: 1-2-3 o'rinlar
    const fin = bs[0];
    const second = fin.winner_id === fin.a_id ? fin.b_id : fin.a_id;
    const { data: semis } = await admin.from('ka_battles').select('*').eq('tournament_id', tid).eq('round', t.round - 1);
    const semiLosers = (semis || []).map(s => ({ id: s.winner_id === s.a_id ? s.b_id : s.a_id, score: Number(s.winner_id === s.a_id ? s.b_score : s.a_score) }))
      .filter(x => x.id).sort((x, y) => y.score - x.score);
    const places: [number, number][] = [[fin.winner_id, 1], ...(second ? [[second, 2]] as [number, number][] : []), ...semiLosers.map((x, i) => [x.id, 3 + i] as [number, number])];
    await admin.from('ka_tournaments').update({ status: 'finished' }).eq('id', tid);
    for (const [mid, place] of places) {
      await admin.from('ka_tour_entries').update({ place }).eq('tournament_id', tid).eq('member_id', mid);
      if (place <= 3) await awardCert(mid, `tour:${tid}`, `${t.title} — ⚔️ Jang turniri`, place, ({ 1: 30, 2: 20, 3: 10 } as any)[place]);
      if (place <= 3) await pledgeDue(mid, `«${t.title}» jang turnirida ${place}-o‘rinni egalladi`);
    }
    return;
  }
  const next = t.round + 1;
  await admin.from('ka_tournaments').update({ round: next }).eq('id', tid);
  const pairs: [number, number][] = [];
  for (let i = 0; i < winners.length; i += 2) pairs.push([winners[i], winners[i + 1]]);
  await createRound(t, next, pairs);
}

/** Cron: muddati o'tgan turnir janglarini yopish */
export async function battleDeadlines() {
  const { data } = await admin.from('ka_battles').select('id').eq('status', 'active').lt('deadline', new Date().toISOString()).limit(20);
  for (const b of data || []) await battleFinish(b.id, true);
  // Raqibsiz qolgan oddiy chaqiriqlar (1 kun) — bekor
  await admin.from('ka_battles').update({ status: 'cancelled' }).eq('status', 'waiting').is('tournament_id', null).lt('created_at', new Date(Date.now() - 86400000).toISOString());
  return data?.length || 0;
}

export async function awardCert(memberId: number, ref: string, title: string, rank: number, points: number, pct = 100) {
  const { data: ex } = await admin.from('ka_completions').select('id').eq('member_id', memberId).eq('ref', ref).maybeSingle();
  if (ex) return ex.id;
  const { data: cert } = await admin.rpc('ka_next_cert');
  const { data: c } = await admin.from('ka_completions').insert({ member_id: memberId, kind: 'contest', title, rank, points, test_pct: pct, cert_no: cert, ref }).select('id').single();
  if (c) await sendCertificate(c.id).catch(() => {});
  return c?.id;
}

// ---------------------------------------------------------
// 👨‍👩‍👧 Oilaviy onlayn tanlov + sovrin jamg'armasi
// ---------------------------------------------------------
export function prizeFund(c: any, entries: any[]) {
  const collected = entries.filter(e => e.pay_status === 'Tasdiqlandi').reduce((s, e) => s + Number(e.amount || 0), 0);
  const org = Math.round(collected * Number(c.org_pct || 0) / 100);
  const fund = collected - org;
  const split = (c.split as number[]) || [50, 30, 20];
  const prizes = split.map(p => Math.floor(fund * p / 100));
  return { collected, org, fund, prizes };
}

export async function fcStart(id: number) {
  const { data: c } = await admin.from('ka_fcontests').select('*').eq('id', id).maybeSingle();
  if (!c || c.status !== 'registration') return { ok: false, error: 'Tanlov ro‘yxat bosqichida emas' };
  if (!(c.questions as Q[])?.length) return { ok: false, error: 'Savollar kiritilmagan' };
  await admin.from('ka_fcontests').update({ status: 'running' }).eq('id', id);
  const { data: es } = await admin.from('ka_fentries').select('id,family_name,member:ka_members(chat_id)').eq('contest_id', id).eq('pay_status', 'Tasdiqlandi');
  let sent = 0;
  for (const e of es || []) {
    const chat = (e.member as any)?.chat_id;
    if (!chat) continue;
    const r = await send(chat, `👨‍👩‍👧 <b>«${esc(c.title)}» boshlandi!</b>\n\n${esc(e.family_name)} oilasi, barcha oila a’zolarini yoningizga yig‘ing 🙂\n📝 ${(c.questions as Q[]).length} ta savol · ⏳ ${c.time_limit_min} daqiqa.\nTayyor bo‘lsangiz — boshlang!`, {
      reply_markup: { inline_keyboard: [[{ text: '▶️ Oilaviy testni boshlash', callback_data: `fs:${e.id}` }]] }
    }).catch(() => ({ ok: false }));
    if (r.ok) sent++;
    await sleep(40);
  }
  return { ok: true, sent };
}

export async function fcSendQ(chatId: number, entryId: number, messageId?: number) {
  const { data: e } = await admin.from('ka_fentries').select('*, contest:ka_fcontests(*)').eq('id', entryId).maybeSingle();
  if (!e) return;
  const c = e.contest as any, qs = c.questions as Q[];
  const left = e.started_at ? c.time_limit_min * 60 - Math.floor((Date.now() - new Date(e.started_at).getTime()) / 1000) : 0;
  if (e.current >= qs.length || left <= 0 || c.status !== 'running') return fcFinishEntry(chatId, entryId, messageId);
  const q = qs[e.current];
  const text = `👨‍👩‍👧 <b>${e.current + 1}/${qs.length}</b> · ⏳ ${Math.ceil(left / 60)} daq. qoldi\n\n<b>${esc(q.q)}</b>\n\n<i>Oila bo‘lib maslahatlashing!</i>`;
  const kb = { inline_keyboard: q.o.map((o, i) => [{ text: `${'ABCDEF'[i]}) ${o}`.slice(0, 60), callback_data: `fa:${e.id}:${e.current}:${i}` }]) };
  if (messageId) await tg('editMessageText', { chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup: kb });
  else await send(chatId, text, { reply_markup: kb });
}

export async function fcAnswer(chatId: number, memberId: number, entryId: number, idx: number, opt: number, messageId: number) {
  const { data: e } = await admin.from('ka_fentries').select('*, contest:ka_fcontests(questions)').eq('id', entryId).eq('member_id', memberId).maybeSingle();
  if (!e || e.status !== 'in_progress' || e.current !== idx) return;
  const q = ((e.contest as any).questions as Q[])[idx];
  const ok = opt === q.a;
  const { data: u } = await admin.from('ka_fentries').update({ answers: [...(e.answers as any[]), opt], current: idx + 1, correct: e.correct + (ok ? 1 : 0) })
    .eq('id', e.id).eq('current', idx).select('id').maybeSingle();
  if (u) await fcSendQ(chatId, e.id, messageId);
}

async function fcFinishEntry(chatId: number, entryId: number, messageId?: number) {
  const { data: e } = await admin.from('ka_fentries').select('*, contest:ka_fcontests(title,questions)').eq('id', entryId).maybeSingle();
  if (!e) return;
  if (e.status !== 'done') {
    const dur = e.started_at ? Math.round((Date.now() - new Date(e.started_at).getTime()) / 1000) : null;
    await admin.from('ka_fentries').update({ status: 'done', finished_at: new Date().toISOString(), duration_sec: dur }).eq('id', e.id);
  }
  const n = ((e.contest as any).questions as Q[]).length;
  const text = `🏁 <b>${esc(e.family_name)}</b> oilasi testni yakunladi!\n✅ To‘g‘ri javoblar: <b>${e.correct}/${n}</b>\n\nNatijalar va sovrinlar tanlov yakunida e’lon qilinadi. 🏆`;
  if (messageId) await tg('editMessageText', { chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML' });
  else await send(chatId, text);
}

/** Tanlovni yakunlash: o'rinlar, sovrin jamg'armasini 1-2-3 o'ringa avtomatik taqsimlash, sertifikatlar */
export async function fcFinish(id: number) {
  const { data: c } = await admin.from('ka_fcontests').select('*').eq('id', id).maybeSingle();
  if (!c || c.status === 'finished') return { ok: false, error: 'Tanlov topilmadi yoki yakunlangan' };
  const { data: es } = await admin.from('ka_fentries').select('*, member:ka_members(chat_id,full_name)').eq('contest_id', id);
  const all = es || [];
  const fund = prizeFund(c, all);
  const ranked = all.filter(e => e.pay_status === 'Tasdiqlandi' && e.status !== 'registered')
    .sort((a, b) => b.correct - a.correct || (a.duration_sec ?? 1e9) - (b.duration_sec ?? 1e9));
  const n = (c.questions as Q[]).length || 1;
  for (let i = 0; i < ranked.length; i++) {
    const e = ranked[i], place = i + 1, prize = fund.prizes[i] || 0;
    await admin.from('ka_fentries').update({ place, prize, status: 'done' }).eq('id', e.id);
    const chat = (e.member as any)?.chat_id;
    if (chat) await send(chat, place <= 3
      ? `🏆 <b>Tabriklaymiz!</b> «${esc(c.title)}» oilaviy tanlovida <b>${esc(e.family_name)}</b> oilasi <b>${place}-o‘rin</b>ni egalladi!\n✅ ${e.correct}/${n} · 💰 Sovrin: <b>${money(prize)}</b>`
      : `👨‍👩‍👧 «${esc(c.title)}» yakunlandi. ${esc(e.family_name)} oilasi: <b>${place}-o‘rin</b> (${e.correct}/${n}). Ishtirokingiz uchun rahmat!`).catch(() => {});
    if (place <= 3) {
      await awardCert(e.member_id, `fc:${id}`, `${c.title} — oilaviy tanlov`, place, ({ 1: 30, 2: 20, 3: 10 } as any)[place], Math.round(e.correct / n * 100));
      await pledgeDue(e.member_id, `«${c.title}» oilaviy tanlovida ${place}-o‘rinni egalladi`);
    }
    await sleep(40);
  }
  await admin.from('ka_fcontests').update({ status: 'finished', finished_at: new Date().toISOString() }).eq('id', id);
  return { ok: true, participants: ranked.length, ...fund };
}

// ---------------------------------------------------------
// 🏛 Kutubxona: qaytarish muddati eslatmalari
// ---------------------------------------------------------
export async function loanReminders() {
  const soon = new Date(Date.now() + 86400000).toISOString();
  const { data } = await admin.from('ka_loans').select('id,due_at,reminded_at,book:ka_books(title),member:ka_members(chat_id)')
    .is('returned_at', null).not('member_id', 'is', null).lt('due_at', soon)
    .or(`reminded_at.is.null,reminded_at.lt.${new Date(Date.now() - 2 * 86400000).toISOString()}`).limit(30);
  let n = 0;
  for (const l of data || []) {
    const chat = (l.member as any)?.chat_id;
    await admin.from('ka_loans').update({ reminded_at: new Date().toISOString() }).eq('id', l.id);
    if (!chat) continue;
    const over = new Date(l.due_at).getTime() < Date.now();
    await send(chat, over
      ? `📕 <b>Kitob qaytarish muddati o‘tdi</b>\n«${esc((l.book as any)?.title)}» — ${fmtDate(l.due_at)} gacha edi.\nIltimos, kutubxonaga qaytaring yoki muddatni uzaytirish uchun kutubxonachiga murojaat qiling.`
      : `📗 <b>Eslatma:</b> «${esc((l.book as any)?.title)}» kitobini ertaga (${fmtDate(l.due_at)}) qaytarish kerak.`).catch(() => {});
    n++; await sleep(40);
  }
  return n;
}
