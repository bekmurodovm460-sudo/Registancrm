// 📚 Uyga vazifa: tarqatish, topshirish (ball + seriya), baho, eslatmalar va ota-onaga xabar
import { admin, esc, getSetting, send, sleep } from './common.ts';

export const HW_POINTS = 3, HW_EARLY = 2; // topshirgani uchun +3, 24 soat ichida topshirsa +2, baho (1–5) qo'shiladi
const DAY = 86400_000;
const tashHour = () => (new Date().getUTCHours() + 5) % 24;
const tashDay = (d = new Date()) => new Date(d.getTime() + 5 * 3600_000).toISOString().slice(0, 10);
const first = (n?: string) => String(n || '').trim().split(/\s+/).slice(-1)[0] || '';

// deno-lint-ignore no-explicit-any
type Hw = any;

/** Vazifa kimga berilgan: guruh a'zolari yoki manba darsda qatnashganlar */
export async function hwRecipients(hw: Hw) {
  // deno-lint-ignore no-explicit-any
  let rows: any[] = [];
  if (hw.group_id) {
    const { data } = await admin.from('ka_group_members').select('member:ka_members(id,chat_id,full_name,status)').eq('group_id', hw.group_id);
    rows = (data || []).map(x => x.member);
  } else if (hw.source_meeting_id) {
    const { data } = await admin.from('ka_attendance').select('member:ka_members(id,chat_id,full_name,status)').eq('meeting_id', hw.source_meeting_id).not('member_id', 'is', null);
    rows = (data || []).map(x => x.member);
  }
  const seen = new Set<number>();
  return rows.filter(m => m && m.status === 'active' && !seen.has(m.id) && seen.add(m.id)) as { id: number; chat_id: number | null; full_name: string }[];
}

const hwButtons = async (hwId: number) => {
  const app = await getSetting<string>('miniAppUrl', '');
  return { inline_keyboard: [[{ text: '✍️ Javob yozish', callback_data: `hw:${hwId}` }], ...(app ? [[{ text: '📱 Ilovada topshirish', web_app: { url: `${app}#hw` } }]] : [])] };
};

/** Yangi vazifani botda tarqatish */
export async function notifyHomework(hwId: number, mt: Hw, task: string) {
  const { data: hw } = await admin.from('ka_homework').select('*').eq('id', hwId).single();
  const list = await hwRecipients(hw);
  const kb = await hwButtons(hwId);
  for (const x of list) {
    if (!x.chat_id) continue;
    await send(x.chat_id, `📚 <b>Uyga vazifa</b> — «${esc(mt.title)}»\n\n${esc(task)}\n\n🎁 Topshirsangiz <b>+${HW_POINTS} ball</b>, 24 soat ichida topshirsangiz yana <b>+${HW_EARLY} bonus</b>, ustoz bahosi ham ballga qo‘shiladi.\n🔒 Vazifa bajarilmasa keyingi darsga kirish ochilmaydi.`, { reply_markup: kb }).catch(() => null);
    await sleep(40);
  }
}

/** Ketma-ket bajarilgan vazifalar (seriya) */
export async function hwStreak(memberId: number) {
  const [{ data: gm }, { data: att }] = await Promise.all([
    admin.from('ka_group_members').select('group_id').eq('member_id', memberId),
    admin.from('ka_attendance').select('meeting_id').eq('member_id', memberId).gte('joined_at', new Date(Date.now() - 120 * DAY).toISOString())
  ]);
  const gs = (gm || []).map(x => x.group_id), ms = (att || []).map(x => x.meeting_id);
  const ors = [gs.length ? `group_id.in.(${gs.join(',')})` : '', ms.length ? `and(group_id.is.null,source_meeting_id.in.(${ms.join(',')}))` : ''].filter(Boolean).join(',');
  if (!ors) return 0;
  const { data: hws } = await admin.from('ka_homework').select('id,created_at').or(ors).gte('created_at', new Date(Date.now() - 120 * DAY).toISOString()).order('created_at', { ascending: false }).limit(60);
  if (!hws?.length) return 0;
  const { data: subs } = await admin.from('ka_hw_submissions').select('homework_id').eq('member_id', memberId).in('homework_id', hws.map(h => h.id));
  const done = new Set((subs || []).map(s => s.homework_id));
  let n = 0;
  for (const h of hws) {
    if (done.has(h.id)) { n++; continue; }
    if (Date.now() - new Date(h.created_at).getTime() < 7 * DAY) continue; // hali muddati bor — seriyani uzmaydi
    break;
  }
  return n;
}

async function parents(memberId: number) {
  const { data } = await admin.from('ka_relatives').select('id,chat_id,relation').eq('member_id', memberId).eq('notify', true).not('chat_id', 'is', null);
  return data || [];
}
const childWord = (rel: string) => (['Ota', 'Ona'].includes(rel) ? 'Farzandingiz' : rel === 'Buvi' || rel === 'Bobo' ? 'Nabirangiz' : 'Yaqiningiz');

/** Topshirish: saqlash + ball + seriya + ota-onaga xushxabar. Qaytaradi: matnli tabrik */
export async function hwSubmit(memberId: number, hwId: number, text: string) {
  const { data: hw } = await admin.from('ka_homework').select('id,title,created_at').eq('id', hwId).maybeSingle();
  if (!hw) return { ok: false, error: 'Vazifa topilmadi' };
  const { data: prev } = await admin.from('ka_hw_submissions').select('id,score').eq('homework_id', hwId).eq('member_id', memberId).maybeSingle();
  const { error } = await admin.from('ka_hw_submissions').upsert({ homework_id: hwId, member_id: memberId, text: text.slice(0, 4000), kind: 'text', status: 'Yangi', score: null }, { onConflict: 'homework_id,member_id' });
  if (error) return { ok: false, error: error.message };
  if (prev) return { ok: true, again: true, points: 0, streak: await hwStreak(memberId), msg: '♻️ Javobingiz yangilandi — ustoz yangisini ko‘radi.' };
  const early = Date.now() - new Date(hw.created_at).getTime() < DAY;
  const points = HW_POINTS + (early ? HW_EARLY : 0);
  await admin.from('ka_completions').insert({ member_id: memberId, kind: 'hw', title: `📚 ${String(hw.title).slice(0, 80)}`, points, ref: `hw:${hwId}` }).then(() => {}, () => {});
  const streak = await hwStreak(memberId);
  const { data: m } = await admin.from('ka_members').select('full_name').eq('id', memberId).maybeSingle();
  for (const r of await parents(memberId)) {
    await send(r.chat_id, `✅ ${childWord(r.relation)} <b>${esc(m?.full_name)}</b> uyga vazifani topshirdi${early ? ' — o‘z vaqtida, hatto muddatidan oldin! 👏' : '.'}\n📚 «${esc(hw.title)}»${streak >= 2 ? `\n🔥 Ketma-ket ${streak}-vazifa!` : ''}\n\n💬 Bir og‘iz maqtov — eng katta rag‘bat 😊`).catch(() => null);
  }
  const badge = streak >= 10 ? '🏆' : streak >= 5 ? '🥇' : streak >= 3 ? '🔥' : '⭐';
  return {
    ok: true, points, early, streak,
    msg: `✅ Vazifa qabul qilindi! <b>+${points} ball</b>${early ? ` (shundan +${HW_EARLY} — tez topshirganingiz uchun ⚡)` : ''}\n${badge} Ketma-ket bajarilgan vazifalar: <b>${streak}</b>${streak >= 3 ? ' — zo‘r seriya, uzmang!' : ''}\n🔓 Keyingi darsga kirish ochiq. Ustoz baholasa — bahosi ham ballingizga qo‘shiladi.`
  };
}

/** Ustoz baholadi: ballga qo'shish, o'quvchi va ota-onaga xabar */
export async function hwGraded(subId: number, score: number, comment: string | null) {
  const { data: sub } = await admin.from('ka_hw_submissions').update({ score, status: 'Baholandi', comment }).eq('id', subId)
    .select('id,homework_id,member_id,member:ka_members(chat_id,full_name),hw:ka_homework(title,created_at)').maybeSingle();
  if (!sub) return;
  // deno-lint-ignore no-explicit-any
  const s = sub as any;
  const { data: c } = await admin.from('ka_completions').select('id,created_at').eq('member_id', s.member_id).eq('ref', `hw:${s.homework_id}`).maybeSingle();
  if (c) {
    const early = new Date(c.created_at).getTime() - new Date(s.hw?.created_at).getTime() < DAY;
    await admin.from('ka_completions').update({ points: HW_POINTS + (early ? HW_EARLY : 0) + score, review_score: score }).eq('id', c.id);
  }
  const praise = score >= 5 ? '🏆 A’lo! Ajoyib ish!' : score >= 4 ? '👏 Juda yaxshi!' : score >= 3 ? '👍 Yaxshi, yana biroz harakat!' : '💪 Keyingisida albatta yaxshiroq bo‘ladi!';
  if (s.member?.chat_id) await send(s.member.chat_id, `📚 Uyga vazifangiz baholandi: <b>${'⭐'.repeat(score)}</b> (${score}/5) · <b>+${score} ball</b>\n«${esc(s.hw?.title || '')}»\n${praise}${comment ? `\n💬 Ustoz: ${esc(comment)}` : ''}`).catch(() => null);
  for (const r of await parents(s.member_id)) {
    await send(r.chat_id, `📚 ${childWord(r.relation)} <b>${esc(s.member?.full_name)}</b> uyga vazifadan <b>${'⭐'.repeat(score)} ${score}/5</b> oldi.\n«${esc(s.hw?.title || '')}»${comment ? `\n💬 Ustoz izohi: ${esc(comment)}` : ''}${score >= 4 ? '\n\n🎉 Maqtab qo‘ying — bu uning mehnati!' : '\n\n🤝 Keyingi vazifada birga bir ko‘z yugurtirib chiqsangiz — natija albatta oshadi.'}`).catch(() => null);
  }
}

/** Bir marta yuborish belgisi (takror bo'lsa — false) */
async function mark(hwId: number, memberId: number, kind: string) {
  const { error } = await admin.from('ka_hw_reminders').insert({ homework_id: hwId, member_id: memberId, kind });
  return !error;
}

/** Bajarmaganlar ro'yxati */
export async function hwMissing(hw: Hw) {
  const list = await hwRecipients(hw);
  const { data: subs } = await admin.from('ka_hw_submissions').select('member_id').eq('homework_id', hw.id);
  const done = new Set((subs || []).map(s => s.member_id));
  return list.filter(m => !done.has(m.id));
}

/** Ustoz «📩 Eslatish» bosdi — bajarmaganlarga hozir xabar */
export async function hwNudge(hwId: number) {
  const { data: hw } = await admin.from('ka_homework').select('*').eq('id', hwId).maybeSingle();
  if (!hw) return 0;
  const kb = await hwButtons(hw.id);
  let n = 0;
  for (const m of await hwMissing(hw)) {
    if (!m.chat_id || !await mark(hw.id, m.id, `nudge:${tashDay()}`)) continue;
    await send(m.chat_id, `👩‍🏫 <b>Ustoz eslatmoqda:</b> ${esc(first(m.full_name))}, uyga vazifangizni kutyapmiz!\n\n📚 ${esc(hw.description || hw.title)}\n\n🎁 +${HW_POINTS} ball · 🔒 bajarilmasa darsga kirish yopiq`, { reply_markup: kb }).catch(() => null);
    n++; await sleep(40);
  }
  return n;
}

/** Cron (har 2 daqiqa): kechki eslatma, darsdan 3 va 1 soat oldin, ota-onaga bir marta */
export async function hwReminders() {
  const { data: hws } = await admin.from('ka_homework').select('*').not('source_meeting_id', 'is', null).gte('created_at', new Date(Date.now() - 10 * DAY).toISOString());
  let sent = 0;
  const now = Date.now(), h = tashHour(), evening = h >= 19 && h < 21;
  for (const hw of hws || []) {
    const age = now - new Date(hw.created_at).getTime();
    // Keyingi dars (guruh darsi): vazifa berilgandan keyingi, hali tugamagan
    let next: { starts_at: string; title: string; duration_min: number; status: string } | null = null;
    if (hw.group_id) {
      const { data } = await admin.from('ka_meetings').select('starts_at,title,duration_min,status').eq('group_id', hw.group_id).gt('starts_at', hw.created_at).neq('id', hw.source_meeting_id).order('starts_at').limit(1).maybeSingle();
      next = data;
    }
    if (next && (next.status === 'ended' || new Date(next.starts_at).getTime() + next.duration_min * 60000 < now)) continue; // dars o'tib ketdi
    if (!next && age > 7 * DAY) continue;
    const until = next ? new Date(next.starts_at).getTime() - now : Infinity;
    const kinds: string[] = [];
    if (until > 0 && until <= 70 * 60000) kinds.push('pre1');
    else if (until > 0 && until <= 3 * 3600_000) kinds.push('pre3');
    else if (evening && age > 3 * 3600_000) kinds.push(`d:${tashDay()}`);
    const parentNow = (until > 0 && until <= 3 * 3600_000) || (evening && age > 30 * 3600_000);
    if (!kinds.length && !parentNow) continue;
    const missing = await hwMissing(hw);
    if (!missing.length) continue;
    const kb = await hwButtons(hw.id);
    const when = next ? `${new Date(new Date(next.starts_at).getTime() + 5 * 3600_000).toISOString().slice(11, 16)}` : '';
    for (const m of missing) {
      for (const k of kinds) {
        if (!m.chat_id || !await mark(hw.id, m.id, k)) continue;
        const nm = esc(first(m.full_name));
        const txt = k === 'pre1'
          ? `⏰ <b>${nm}, dars 1 soatdan keyin (${when})!</b>\nUyga vazifa hali topshirilmagan — <b>topshirmasangiz darsga kira olmaysiz</b> 🔒\n\n📚 ${esc(hw.description || hw.title)}`
          : k === 'pre3'
            ? `⏳ <b>${nm}, bugun ${when} da dars.</b>\nUyga vazifani hozir bajarib qo‘ying — 10 daqiqa yetadi 💪\n🔒 Bajarilmasa darsga kirish yopiq bo‘ladi.\n\n📚 ${esc(hw.description || hw.title)}`
            : `🌙 <b>${nm}, uyga vazifa sizni kutyapti!</b>\n📚 ${esc(hw.description || hw.title)}\n\n🎁 Topshirsangiz <b>+${HW_POINTS} ball</b> va seriyangiz davom etadi 🔥${next ? `\n📅 Keyingi dars: ${esc(next.title)}` : ''}`;
        await send(m.chat_id, txt, { reply_markup: kb }).catch(() => null);
        sent++; await sleep(40);
      }
      if (parentNow) {
        const rels = await parents(m.id);
        if (rels.length && await mark(hw.id, m.id, 'parent')) {
          for (const r of rels) {
            await send(r.chat_id, `📚 Assalomu alaykum! ${childWord(r.relation)} <b>${esc(m.full_name)}</b> uyga vazifani hali topshirmadi.\n\n📝 Vazifa: ${esc(hw.description || hw.title)}${next ? `\n📅 Dars: ${when}` : ''}\n\n🔒 Vazifa bajarilmasa keyingi darsga kira olmaydi. Iltimos, eslatib qo‘ying — sizning qo‘llab-quvvatlashingiz juda muhim 🙏`).catch(() => null);
            sent++; await sleep(40);
          }
        }
      }
      if (sent >= 400) return { sent };
    }
  }
  return { sent };
}

/** Mini App: mening vazifalarim */
export async function hwMy(memberId: number) {
  const [{ data: gm }, { data: att }] = await Promise.all([
    admin.from('ka_group_members').select('group_id').eq('member_id', memberId),
    admin.from('ka_attendance').select('meeting_id').eq('member_id', memberId).gte('joined_at', new Date(Date.now() - 30 * DAY).toISOString())
  ]);
  const gs = (gm || []).map(x => x.group_id), ms = (att || []).map(x => x.meeting_id);
  const ors = [gs.length ? `group_id.in.(${gs.join(',')})` : '', ms.length ? `and(group_id.is.null,source_meeting_id.in.(${ms.join(',')}))` : ''].filter(Boolean).join(',');
  if (!ors) return { pending: [], done: [], streak: 0 };
  const { data: hws } = await admin.from('ka_homework').select('id,title,description,created_at,source_meeting_id').or(ors).not('source_meeting_id', 'is', null)
    .gte('created_at', new Date(Date.now() - 30 * DAY).toISOString()).order('created_at', { ascending: false }).limit(30);
  const ids = (hws || []).map(h => h.id);
  const { data: subs } = ids.length ? await admin.from('ka_hw_submissions').select('homework_id,text,score,comment,created_at').eq('member_id', memberId).in('homework_id', ids) : { data: [] };
  const by = new Map((subs || []).map(s => [s.homework_id, s]));
  const pending = (hws || []).filter(h => !by.has(h.id) && Date.now() - new Date(h.created_at).getTime() < 10 * DAY).map(h => ({ id: h.id, task: h.description || h.title, at: h.created_at }));
  const done = (hws || []).filter(h => by.has(h.id)).slice(0, 8).map(h => ({ id: h.id, task: h.description || h.title, score: by.get(h.id)!.score, comment: by.get(h.id)!.comment, at: by.get(h.id)!.created_at }));
  return { pending, done, streak: await hwStreak(memberId), points: HW_POINTS, early: HW_EARLY };
}
