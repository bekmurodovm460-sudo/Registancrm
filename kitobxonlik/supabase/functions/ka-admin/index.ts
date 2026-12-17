// =========================================================
// CRM uchun server amallari (xodim JWT bilan) va har 5 daqiqalik cron
//  setup · status · media · grade_review · payment_decide · payment_add · contest_publish
//  meeting_notify · broadcast · resend_cert · cron
// =========================================================
import {
  admin, ACADEMY, authClient, callerStaff, cors, DEFAULT_MEMBERSHIP, esc, fmtDate, getSecret, getSetting, json, meetButton, notifyStaff,
  Membership, money, send, sha256Hex, sleep, SUPABASE_URL, tg, webhookSecret
} from '../_shared/common.ts';
import { gradeReview, publishContest, sendCertificate } from '../_shared/academy.ts';
import { gradeChapter } from '../_shared/chapters.ts';
import { simAnnounce, simCloseRound, simCreate, simFinalize, simGrade, simGradeQA, simOpenRound, simStart } from '../_shared/sim.ts';
import { orgMonthlyReports } from '../_shared/corp.ts';
import { deliverDm } from '../_shared/chat.ts';
import { streakReminders } from '../_shared/reading.ts';
import { hwReminders } from '../_shared/homework.ts';
import { freezeApply, leagueRollover } from '../_shared/hub.ts';
import { battleDeadlines, battleFinish, fcFinish, fcStart, loanReminders, pledgeReminders, prizeFund, tourStart } from '../_shared/family.ts';

const ROLES: Record<string, string[]> = {
  setup: ['admin'], status: ['admin'], tour_start: ['admin', 'moderator'], tour_announce: ['admin', 'moderator'], battle_close: ['admin', 'moderator'],
  fc_start: ['admin', 'moderator'], fc_finish: ['admin', 'moderator'], fc_announce: ['admin', 'moderator'], fc_pay: ['admin', 'kassir'], loan_remind: ['admin', 'moderator', 'kassir'], res_status: ['admin', 'moderator', 'kassir'], reader_create: ['admin', 'moderator', 'kassir'], fc_fund: ['admin', 'moderator', 'kassir'], admins: ['admin'], admin_code_rotate: ['admin'], admin_remove: ['admin'], broadcast: ['admin'], resend_cert: ['admin', 'moderator'],
  media: ['admin', 'moderator', 'kassir'], grade_review: ['admin', 'moderator'], grade_chapter: ['admin', 'moderator'], chapter_voice: ['admin', 'moderator'], contest_publish: ['admin', 'moderator'],
  payment_decide: ['admin', 'kassir'], chat_dm: ['admin', 'moderator'],
  video_announce: ['admin', 'moderator'], sim_create: ['admin', 'moderator'], sim_announce: ['admin', 'moderator'], sim_start: ['admin', 'moderator'], sim_open: ['admin', 'moderator'],
  sim_close: ['admin', 'moderator'], sim_grade: ['admin', 'moderator'], sim_grade_qa: ['admin', 'moderator'], sim_finalize: ['admin', 'moderator'], payment_add: ['admin', 'kassir'], meeting_notify: ['admin', 'moderator']
};

async function canGroup(staff: { id: string; role: string }, groupId: number) {
  if (staff.role === 'admin') return true;
  const { data } = await admin.from('ka_groups').select('moderator_id').eq('id', groupId).maybeSingle();
  return data?.moderator_id === staff.id;
}

async function groupChats(groupId: number) {
  const { data } = await admin.from('ka_group_members').select('member:ka_members(chat_id,full_name,status)').eq('group_id', groupId);
  return (data || []).map(x => x.member as any).filter(m => m?.chat_id && m.status === 'active');
}

async function announceMeeting(meetingId: number, reminder: boolean) {
  const { data: mt } = await admin.from('ka_meetings').select('*, group:ka_groups(name)').eq('id', meetingId).maybeSingle();
  if (!mt) return 0;
  const members = mt.group_id ? await groupChats(mt.group_id) : [];
  let n = 0;
  for (const m of members) {
    const r = await send(m.chat_id,
      `${reminder ? '⏰ <b>Uchrashuv 30 daqiqadan so‘ng!</b>' : '📅 <b>Yangi uchrashuv</b>'}\n\n👥 ${esc((mt.group as any)?.name)}\n🎥 <b>${esc(mt.title)}</b>\n🕒 ${fmtDate(mt.starts_at)} · ${mt.duration_min} daq.${mt.notes ? `\n\n${esc(mt.notes)}` : ''}`,
      { reply_markup: { inline_keyboard: [[await meetButton('🎥 Darsga kirish', mt.id, mt.room, m.full_name)]] } });
    if (r.ok) n++;
    await sleep(40);
  }
  return n;
}

const BOT_COMMANDS = [
  { command: 'start', description: 'Bosh menyu' },
  { command: 'dars', description: '🎥 Onlayn dars — darsga kirish' },
  { command: 'jamoa', description: '🏢 Korporativ mutolaa — jamoam' },
  { command: 'ilova', description: '📱 Ilovani ochish' },
  { command: 'katalog', description: '🗂 Katalog (sinf, yosh, fanlar)' },
  { command: 'jang', description: '⚔️ Jang — 1v1 savollar jangi' },
  { command: 'oila', description: '👨‍👩‍👧 1+3 — yaqinlarim' },
  { command: 'kutubxona', description: '🏛 Kutubxona formulyari' },
  { command: 'audio', description: '🎧 Audio kitoblar' },
  { command: 'pdf', description: '📄 PDF kitoblar' },
  { command: 'nizom', description: '📜 Tanlov nizomi' },
  { command: 'royxat', description: '📋 Tanlov kitoblari ro‘yxati' },
  { command: 'kurs', description: '🎓 Tayyorlov kurslariga ro‘yxat' },
  { command: 'testlar', description: 'Kitob testlari' },
  { command: 'videolar', description: '🎬 Video darslar' },
  { command: 'sinov', description: '🏁 Sinov tanlovi (Yosh kitobxon tartibida)' },
  { command: 'tanlovlar', description: 'Yakuniy tanlovlar' },
  { command: 'natijalar', description: 'Natijalarim va sertifikatlar' },
  { command: 'kirish', description: '📱 Ilovaga kirish kodi (xodimlar)' },
  { command: 'yordam', description: 'Yordam' }
];

/** Qo'riqchi: bot webhook'i boshqa joyga (masalan bot konstruktoriga) o'zgartirilsa — qaytarib tiklash va ogohlantirish */
async function guardWebhook() {
  const token = await getSecret('telegram_bot_token');
  if (!token) return 'no-token';
  const expected = `${SUPABASE_URL}/functions/v1/ka-bot`;
  const info = await tg('getWebhookInfo', {}, token);
  if (!info.ok) {
    console.error('guard: getWebhookInfo', info.description);
    return info.error_code === 401 ? 'token-invalid' : 'error';
  }
  const url = String(info.result?.url || '');
  if (url === expected) {
    // 💳 To'lovlar uchun pre_checkout_query ham kelishi kerak — yo'q bo'lsa jimgina yangilaymiz
    const au: string[] = info.result?.allowed_updates || [];
    if (au.length && !au.includes('pre_checkout_query')) await tg('setWebhook', { url: expected, secret_token: await webhookSecret(token), allowed_updates: ['message', 'callback_query', 'pre_checkout_query'] }, token);
    return 'ok';
  }
  const wh = await tg('setWebhook', { url: expected, secret_token: await webhookSecret(token), allowed_updates: ['message', 'callback_query', 'pre_checkout_query'] }, token);
  await tg('setMyCommands', { commands: BOT_COMMANDS }, token).catch(() => {});
  const mini = await getSetting<string>('miniAppUrl', '');
  await tg('setChatMenuButton', { menu_button: mini ? { type: 'web_app', text: '📱 Ilova', web_app: { url: mini } } : { type: 'commands' } }, token).catch(() => {});
  const { data: last } = await admin.from('ka_settings').select('value').eq('key', 'webhookGuard').maybeSingle();
  const hits = Number((last?.value as any)?.hits || 0) + 1;
  await admin.from('ka_settings').upsert({ key: 'webhookGuard', value: { hits, lastUrl: url || '(o‘chirilgan)', at: new Date().toISOString() } });
  await notifyStaff(`🛡 <b>Bot qo‘riqchisi</b>\n\nBot webhook’i boshqa joyga o‘zgartirilgan edi:\n<code>${esc(url || 'o‘chirilgan')}</code>\n\n${wh.ok ? '✅ Qaytarib tiklandi, bot ishlayapti.' : '⚠️ Tiklab bo‘lmadi: ' + esc(wh.description || '')}\n\nAgar buni siz qilmagan bo‘lsangiz, bot tokeni begonalarda bo‘lishi mumkin: @BotFather → /revoke → yangi tokenni Claude’ga yuboring. Tokenni bot konstruktorlariga ulamang.`, ['admin']);
  return wh.ok ? 'restored' : 'restore-failed';
}

async function runCron() {
  const out: Record<string, any> = { reminders: 0, contests: 0, expiring: 0 };
  try { out.guard = await guardWebhook(); } catch (e) { console.error('guard', e); out.guard = 'error'; }
  // 1) 30 daqiqa ichida boshlanadigan uchrashuvlar
  const soon = new Date(Date.now() + 30 * 60000).toISOString();
  const { data: meets } = await admin.from('ka_meetings').select('id').eq('reminded', false).lte('starts_at', soon).gte('starts_at', new Date(Date.now() - 10 * 60000).toISOString());
  for (const mt of meets || []) {
    await admin.from('ka_meetings').update({ reminded: true }).eq('id', mt.id);
    out.reminders += await announceMeeting(mt.id, true);
  }
  // 2) Ochilgan tanlovlar haqida e'lon
  const { data: tests } = await admin.from('ka_tests').select('id,title,time_limit_min,closes_at,questions').eq('kind', 'contest').eq('active', true).eq('announced', false).lte('opens_at', new Date().toISOString());
  for (const t of tests || []) {
    await admin.from('ka_tests').update({ announced: true }).eq('id', t.id);
    if (t.closes_at && new Date(t.closes_at) < new Date()) continue;
    const { data: members } = await admin.from('ka_members').select('chat_id').eq('status', 'active').not('chat_id', 'is', null);
    for (const m of members || []) {
      await send(m.chat_id, `🏆 <b>Tanlov boshlandi!</b>\n\n${esc(t.title)}\n${(t.questions as any[]).length} savol${t.time_limit_min ? ` · ⏱ ${t.time_limit_min} daqiqa` : ''}${t.closes_at ? `\n⌛ ${fmtDate(t.closes_at)} gacha` : ''}\n\n🔒 Yopiq test — bitta urinish.`,
        { reply_markup: { inline_keyboard: [[{ text: '▶️ Qatnashish', callback_data: `ts:${t.id}` }]] } }).catch(() => {});
      out.contests++;
      await sleep(40);
    }
  }
  // 2b) Sinov tanlovi: muddati o'tgan shartlarni yopish
  const { data: simDue } = await admin.from('ka_sim_rounds').select('id').eq('status', 'open').lt('closes_at', new Date().toISOString());
  for (const r of simDue || []) await simCloseRound(r.id);
  out.simClosed = (simDue || []).length;
  // 2c) Jang muddatlari, kutubxona qaytarish va ota-ona va'dalari eslatmalari
  out.battles = await battleDeadlines().catch(e => { console.error('battles', e); return -1; });
  out.loans = await loanReminders().catch(e => { console.error('loans', e); return -1; });
  out.pledges = await pledgeReminders().catch(e => { console.error('pledges', e); return -1; });
  out.orgReports = await orgMonthlyReports().catch(e => { console.error('org', e); return -1; });
  out.streak = await streakReminders().catch(e => { console.error('streak', e); return -1; });
  out.freeze = await freezeApply().catch(e => { console.error('freeze', e); return -1; });
  out.league = await leagueRollover().catch(e => { console.error('league', e); return -1; });
  out.homework = await hwReminders().catch(e => { console.error('hw', e); return -1; });
  // 3) A'zolik muddati 3 kun ichida tugaydiganlar (bir marta eslatish)
  const ms = await getSetting<Membership>('membership', DEFAULT_MEMBERSHIP);
  if (ms.enabled) {
    const { data: exp } = await admin.from('ka_members').select('id,chat_id,paid_until,paid_reminded_at')
      .gt('paid_until', new Date().toISOString()).lt('paid_until', new Date(Date.now() + 3 * 86400000).toISOString());
    for (const m of exp || []) {
      if (m.paid_reminded_at && new Date(m.paid_reminded_at) > new Date(new Date(m.paid_until).getTime() - 4 * 86400000)) continue;
      await admin.from('ka_members').update({ paid_reminded_at: new Date().toISOString() }).eq('id', m.id);
      if (m.chat_id) await send(m.chat_id, `💳 A’zoligingiz <b>${fmtDate(m.paid_until)}</b> da tugaydi.\nUzaytirish: ${money(ms.price)} / ${ms.days} kun — /azolik`).catch(() => {});
      out.expiring++;
    }
  }
  return out;
}

// ---------------------------------------------------------
// Parolsiz kirish (Telegram kodi)
// ---------------------------------------------------------
async function codeLogin(raw: string) {
  const code = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const since = new Date(Date.now() - 10 * 60000).toISOString();
  const { count: fails } = await admin.from('ka_login_fails').select('id', { count: 'exact', head: true }).gte('created_at', since);
  if ((fails || 0) > 30) return json({ ok: false, error: 'Juda ko‘p noto‘g‘ri urinish. 10 daqiqadan so‘ng qayta urinib ko‘ring.' }, 429);
  const fail = async (msg: string) => { await admin.from('ka_login_fails').insert({}); return json({ ok: false, error: msg }, 401); };
  if (code.length < 6) return fail('Kodni to‘liq kiriting');

  const { data: row } = await admin.from('ka_login_codes').select('*').eq('code_hash', await sha256Hex(code)).maybeSingle();
  if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) return fail('Kod noto‘g‘ri yoki eskirgan. Botdan yangisini oling.');
  // Bir martalik: faqat birinchi so'rov ishlatadi
  const { data: used } = await admin.from('ka_login_codes').update({ used_at: new Date().toISOString() }).eq('code_hash', row.code_hash).is('used_at', null).select('code_hash');
  if (!used?.length) return fail('Kod allaqachon ishlatilgan');

  const tgId = Number(row.tg_user_id);
  let { data: st } = await admin.from('ka_staff').select('id,role,full_name').eq('tg_user_id', tgId).maybeSingle();
  if (!st) {
    // Bot admini (/admin KOD) — ilova hisobini avtomatik ochamiz
    const { data: ba } = await admin.from('ka_bot_admins').select('*').eq('tg_user_id', tgId).maybeSingle();
    if (!ba) return json({ ok: false, error: 'Siz ilova xodimi emassiz' }, 403);
    const email = `tg${tgId}@kitobxonlik.app`;
    let userId: string | null = null;
    const { data: created, error: ce } = await admin.auth.admin.createUser({
      email, email_confirm: true, user_metadata: { app: 'ka', full_name: ba.full_name || 'Admin', tg_user_id: tgId }
    });
    if (created?.user) userId = created.user.id;
    else {
      // Oldin yaratilgan bo'lsa — topamiz
      const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      userId = list?.users?.find(u => u.email === email)?.id || null;
      if (!userId) throw ce || new Error('user');
    }
    await admin.from('ka_staff').upsert({ id: userId, email, full_name: ba.full_name || 'Admin', role: 'admin', tg_user_id: tgId });
    st = { id: userId, role: 'admin', full_name: ba.full_name || 'Admin' };
  }
  if (st.role === 'pending') return json({ ok: false, error: 'Hisobingiz hali tasdiqlanmagan' }, 403);

  const { data: u } = await admin.auth.admin.getUserById(st.id);
  const email = u?.user?.email;
  if (!email) return json({ ok: false, error: 'Hisob topilmadi' }, 404);
  const { data: link, error: le } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  if (le || !link?.properties?.hashed_token) throw le || new Error('link');
  const { data: ses, error: ve } = await authClient().auth.verifyOtp({ type: 'magiclink', token_hash: link.properties.hashed_token });
  if (ve || !ses?.session) throw ve || new Error('session');
  return json({ ok: true, access_token: ses.session.access_token, refresh_token: ses.session.refresh_token, name: st.full_name, role: st.role });
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'POST kerak' }, 405);
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || '');

  // Cron (pg_cron → pg_net)
  if (action === 'cron') {
    const secret = await getSecret('cron_secret');
    if (!secret || req.headers.get('x-cron-secret') !== secret) return json({ ok: false, error: 'forbidden' }, 403);
    try { return json({ ok: true, ...(await runCron()) }); } catch (e) { console.error(e); return json({ ok: false, error: String(e) }, 500); }
  }

  // Parolsiz kirish: botdagi bir martalik kod → Supabase sessiyasi
  if (action === 'code_login') {
    try { return await codeLogin(String(body.code || '')); } catch (e) { console.error('code_login', e); return json({ ok: false, error: 'Kirishda xatolik, qayta urinib ko‘ring' }, 500); }
  }

  const staff = await callerStaff(req);
  if (!staff || !ROLES[action]?.includes(staff.role)) return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
  const token = await getSecret('telegram_bot_token');
  if (!token && action !== 'media') return json({ ok: false, error: 'Bot tokeni kiritilmagan (⚙️ Sozlamalar → Bot)' });

  try {
    switch (action) {
      // 💬 Messenger: ilovadan kitobxonga shaxsiy xabar (bot orqali yetkaziladi)
      case 'chat_dm': {
        const memberId = Number(body.memberId);
        const kind = ['text', 'image', 'file', 'voice', 'call'].includes(body.kind) ? String(body.kind) : 'text';
        const text = String(body.text || '').slice(0, 4000);
        if (kind === 'text' && !text.trim()) return json({ ok: false, error: 'Xabar bo‘sh' });
        const fileUrl = body.fileUrl ? String(body.fileUrl) : null;
        if (fileUrl && !fileUrl.startsWith(`${SUPABASE_URL}/storage/v1/object/public/ka-chat/`)) return json({ ok: false, error: 'Fayl manzili noto‘g‘ri' });
        if (['image', 'file', 'voice'].includes(kind) && !fileUrl) return json({ ok: false, error: 'Fayl yuklanmadi' });
        const { data: mem } = await admin.from('ka_members').select('id').eq('id', memberId).maybeSingle();
        if (!mem) return json({ ok: false, error: 'Kitobxon topilmadi' }, 404);
        let meetingId: number | null = null;
        if (kind === 'call') {
          const { data: mt } = await admin.from('ka_meetings').select('id,invite_member_id').eq('id', Number(body.meetingId)).maybeSingle();
          if (!mt || mt.invite_member_id !== memberId) return json({ ok: false, error: 'Qo‘ng‘iroq topilmadi' });
          meetingId = mt.id;
        }
        let replyTo: number | null = null;
        if (body.replyTo) {
          const { data: rp } = await admin.from('ka_messages').select('id').eq('id', Number(body.replyTo)).eq('dm_member_id', memberId).maybeSingle();
          replyTo = rp?.id ?? null;
        }
        const { data: msg, error } = await admin.from('ka_messages').insert({
          dm_member_id: memberId, staff_id: staff.id, author_name: staff.full_name || 'Ustoz', text: kind === 'call' ? (text || '📹 Video qo‘ng‘iroq') : text, kind,
          file_url: fileUrl, file_name: body.fileName ? String(body.fileName).slice(0, 200) : null,
          file_size: Number(body.fileSize) || null, duration_sec: Number(body.duration) || null, reply_to: replyTo, meeting_id: meetingId
        }).select('*').single();
        if (error) return json({ ok: false, error: error.message });
        const d = await deliverDm(msg, staff.full_name || 'Ustoz');
        return json({ ok: true, id: msg.id, delivered: d.ok, warn: d.ok ? undefined : d.error });
      }
      case 'status': {
        const [me, wh] = await Promise.all([tg('getMe', {}), tg('getWebhookInfo', {})]);
        return json({ ok: true, bot: me.result || null, webhook: wh.result || null, expected: `${SUPABASE_URL}/functions/v1/ka-bot`, error: me.ok ? undefined : me.description });
      }
      case 'setup': {
        const url = `${SUPABASE_URL}/functions/v1/ka-bot`;
        const wh = await tg('setWebhook', { url, secret_token: await webhookSecret(token), allowed_updates: ['message', 'callback_query', 'pre_checkout_query'], drop_pending_updates: true });
        const commands = BOT_COMMANDS;
        const cmd = await tg('setMyCommands', { commands });
        await tg('setMyDescription', { description: `${ACADEMY}: kitob o‘qing, test topshiring, audio taqriz yuboring va sertifikat oling. Kitobxonlik guruhlari, onlayn uchrashuvlar va tanlovlar.` }).catch(() => {});
        await tg('setMyShortDescription', { short_description: `📚 ${ACADEMY}` }).catch(() => {});
        const me = await tg('getMe', {});
        if (me.ok) await admin.from('ka_settings').upsert({ key: 'botUsername', value: me.result.username });
        const miniApp = String(body.miniAppUrl || await getSetting<string>('miniAppUrl', '') || '');
        let menu: any = null;
        const appUrl = String(body.appUrl || '').trim();
        if (/^https:\/\/[^\s#?]+\/$/.test(appUrl)) await admin.from('ka_settings').upsert({ key: 'appUrl', value: appUrl });
        if (miniApp) {
          await admin.from('ka_settings').upsert({ key: 'miniAppUrl', value: miniApp });
          menu = await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: '📱 Ilova', web_app: { url: miniApp } } });
        }
        if (!wh.ok) return json({ ok: false, error: wh.description });
        return json({ ok: true, url, commands: cmd.ok, miniApp: menu?.ok ? miniApp : null, miniAppError: menu && !menu.ok ? menu.description : undefined });
      }
      case 'admins':
      case 'admin_code_rotate':
      case 'admin_remove': {
        if (action === 'admin_code_rotate') {
          const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', rnd = crypto.getRandomValues(new Uint8Array(8));
          await admin.from('ka_secrets').upsert({ key: 'bot_admin_code', value: [...rnd].map(b => abc[b % abc.length]).join('') });
        }
        if (action === 'admin_remove') {
          const tgId = Number(body.tg_user_id);
          if (!tgId) return json({ ok: false, error: 'tg_user_id' }, 400);
          await admin.from('ka_bot_admins').delete().eq('tg_user_id', tgId);
          // Ilova hisobi ham bo'lsa — kirishni yopamiz (o'zini emas)
          await admin.from('ka_staff').update({ role: 'pending' }).eq('tg_user_id', tgId).neq('id', staff.id);
        }
        const [code, bot, { data: list }] = await Promise.all([
          getSecret('bot_admin_code'), getSetting<string>('botUsername', ''),
          admin.from('ka_bot_admins').select('tg_user_id,full_name,username,added_at').order('added_at')
        ]);
        return json({ ok: true, code, link: bot && code ? `https://t.me/${bot}?start=adm_${code}` : null, admins: list || [] });
      }
      case 'tour_start': return json(await tourStart(Number(body.id)));
      case 'battle_close': return json({ ok: true, battle: await battleFinish(Number(body.id), true) });
      case 'tour_announce':
      case 'fc_announce': {
        const tour = action === 'tour_announce';
        const { data: x } = await admin.from(tour ? 'ka_tournaments' : 'ka_fcontests').select('*').eq('id', Number(body.id)).maybeSingle();
        if (!x || x.status !== 'registration') return json({ ok: false, error: 'Ro‘yxat bosqichida emas' });
        const { data: ms } = await admin.from('ka_members').select('chat_id').eq('status', 'active').not('chat_id', 'is', null);
        const text = tour
          ? `⚔️ <b>Yangi jang turniri: ${esc(x.title)}</b>${x.age_group ? ` (${esc(x.age_group)})` : ''}\n\n👥 ${x.size} o‘rin · chorak final → yarim final → final!\nG‘oliblarga diplom va ota-onalar va’da qilgan rag‘bat 🎁`
          : `👨‍👩‍👧 <b>Oilaviy onlayn tanlov: ${esc(x.title)}</b>\n\n${x.description ? esc(x.description) + '\n\n' : ''}Butun oila bilan birga quiz! 💳 Badal: ${money(x.fee)}. Yig‘ilgan badallar sovrin jamg‘armasiga tushadi va 1–3-o‘rinlarga taqsimlanadi (${(x.split as number[]).join('/')}%).`;
        let sent = 0;
        for (const m of ms || []) {
          const r = await send(m.chat_id, text, { reply_markup: { inline_keyboard: [[tour ? { text: '✍️ Qatnashish', callback_data: `tj:${x.id}` } : { text: '✍️ Oilamiz bilan qatnashish', callback_data: `fr:${x.id}` }]] } }).catch(() => ({ ok: false }));
          if (r.ok) sent++;
          await sleep(40);
        }
        return json({ ok: true, sent });
      }
      case 'fc_start': return json(await fcStart(Number(body.id)));
      case 'fc_finish': return json(await fcFinish(Number(body.id)));
      case 'fc_fund': {
        const { data: c } = await admin.from('ka_fcontests').select('*').eq('id', Number(body.id)).maybeSingle();
        const { data: es } = await admin.from('ka_fentries').select('amount,pay_status').eq('contest_id', Number(body.id));
        return json({ ok: true, ...prizeFund(c, es || []) });
      }
      case 'fc_pay': {
        const st = body.ok ? 'Tasdiqlandi' : 'Rad etildi';
        const { data: e } = await admin.from('ka_fentries').update({ pay_status: st, approved_at: body.ok ? new Date().toISOString() : null })
          .eq('id', Number(body.id)).select('family_name,amount,member:ka_members(chat_id),contest:ka_fcontests(title,status)').maybeSingle();
        if (!e) return json({ ok: false, error: 'topilmadi' });
        const chat = (e.member as any)?.chat_id;
        if (chat) await send(chat, body.ok
          ? `✅ <b>${esc(e.family_name)}</b>: «${esc((e.contest as any)?.title)}» badali (${money(e.amount)}) tasdiqlandi! ${(e.contest as any)?.status === 'running' ? 'Tanlov boshlangan — 🏆 Tanlovlar bo‘limidan boshlang.' : 'Tanlov boshlanganda xabar beramiz.'}`
          : `❌ «${esc((e.contest as any)?.title)}» badali tasdiqlanmadi. Chekni tekshirib, qayta yuboring yoki kassirga murojaat qiling.`).catch(() => {});
        return json({ ok: true });
      }
      case 'loan_remind': {
        const { data: l } = await admin.from('ka_loans').select('id,due_at,book:ka_books(title),member:ka_members(chat_id)').eq('id', Number(body.id)).maybeSingle();
        const chat = (l?.member as any)?.chat_id;
        if (!chat) return json({ ok: false, error: 'Kitobxon botga ulanmagan' });
        const over = new Date(l!.due_at).getTime() < Date.now();
        await send(chat, `📕 <b>Kutubxonadan eslatma</b>\n«${esc((l!.book as any)?.title)}» kitobini ${over ? 'qaytarish muddati o‘tdi' : `${fmtDate(l!.due_at)} gacha qaytarish kerak`}. Rahmat! 🙏`);
        await admin.from('ka_loans').update({ reminded_at: new Date().toISOString() }).eq('id', l!.id);
        return json({ ok: true });
      }
      case 'res_status': {
        const st = String(body.status);
        if (!['ready', 'cancelled'].includes(st)) return json({ ok: false, error: 'Holat noto‘g‘ri' });
        const { data: r } = await admin.from('ka_reservations').update({ status: st, ...(st === 'ready' ? { ready_at: new Date().toISOString() } : { closed_at: new Date().toISOString() }) })
          .eq('id', Number(body.id)).in('status', ['new', 'ready']).select('id,book:ka_books(title,shelf),member:ka_members(chat_id)').maybeSingle();
        if (!r) return json({ ok: false, error: 'Bron topilmadi' });
        const chat = (r.member as any)?.chat_id;
        const lib = await getSetting<{ name?: string; address?: string; hours?: string }>('library', {});
        if (chat) await send(chat, st === 'ready'
          ? `📌 <b>Kitobingiz tayyor!</b>\n\n📖 «${esc((r.book as any)?.title)}» siz uchun ajratib qo‘yildi.\n🏛 ${esc(lib.name || 'Kutubxona')}${lib.address ? `\n📍 ${esc(lib.address)}` : ''}${lib.hours ? `\n🕘 ${esc(lib.hours)}` : ''}\n\n3 kun ichida olib keting. Formulyaringizni (🏛 Kutubxona bo‘limida) ko‘rsating.`
          : `📌 «${esc((r.book as any)?.title)}» kitobi bo‘yicha broningiz bekor qilindi.`).catch(() => {});
        return json({ ok: true, notified: !!chat });
      }
      case 'reader_create': {
        const name = String(body.full_name || '').trim().slice(0, 120), phone = String(body.phone || '').trim().slice(0, 30);
        if (name.length < 3) return json({ ok: false, error: 'F.I.Sh. ni to‘liq yozing' });
        if (phone.replace(/\D/g, '').length < 9) return json({ ok: false, error: 'Telefon raqamini yozing' });
        const tail = phone.replace(/\D/g, '').slice(-9);
        const { data: same } = await admin.from('ka_members').select('id,full_name,card_no,phone').not('phone', 'is', null).limit(10000);
        const dup = (same || []).find(m => String(m.phone).replace(/\D/g, '').slice(-9) === tail);
        if (dup) {
          const card = dup.card_no || `F-${String(dup.id).padStart(5, '0')}`;
          if (!dup.card_no) await admin.from('ka_members').update({ card_no: card }).eq('id', dup.id);
          return json({ ok: true, id: dup.id, card_no: card, existed: true });
        }
        const age = Number(body.age) || null, grade = Number(body.grade) || null;
        const { data: m, error } = await admin.from('ka_members').insert({ full_name: name, phone, age: age && age >= 5 && age <= 120 ? age : null, grade: grade && grade >= 1 && grade <= 11 ? grade : null, school: body.school ? String(body.school).slice(0, 120) : null, note: 'Kutubxonada ochilgan formulyar' }).select('id').single();
        if (error) return json({ ok: false, error: error.message });
        const card = `F-${String(m.id).padStart(5, '0')}`;
        await admin.from('ka_members').update({ card_no: card }).eq('id', m.id);
        return json({ ok: true, id: m.id, card_no: card });
      }
      // 🎧📝 Bob tekshiruvi: baho va ovozni tinglash
      case 'grade_chapter': {
        const dec = body.decision === 'redo' ? 'redo' : 'approved';
        return json(await gradeChapter(staff.id, Number(body.id), dec, Number(body.score), String(body.note || '')));
      }
      case 'chapter_voice': {
        const { data: r } = await admin.from('ka_chapter_checks').select('voice_path,voice_file_id').eq('id', Number(body.id)).maybeSingle();
        if (r?.voice_path) {
          const { data: sig } = await admin.storage.from('ka-books').createSignedUrl(r.voice_path, 3600);
          return json({ ok: !!sig?.signedUrl, url: sig?.signedUrl });
        }
        return json({ ok: !!r?.voice_file_id, fileId: r?.voice_file_id || null });
      }
      case 'media': {
        // Faqat bazada mavjud fayllar (taqriz ovozi yoki to'lov cheki) — bot tokeni brauzerga chiqmaydi
        const fileId = String(body.fileId || '');
        const [{ data: rv0 }, { data: pay }, { data: simr }] = await Promise.all([
          admin.from('ka_reviews').select('id').eq('file_id', fileId).limit(1).maybeSingle(),
          admin.from('ka_payments').select('id').eq('receipt_file_id', fileId).limit(1).maybeSingle(),
          admin.from('ka_sim_results').select('id').eq('file_id', fileId).limit(1).maybeSingle()
        ]);
        let rv: any = rv0 || simr;
        if (!rv && !pay) {
          // Oilaviy tanlov cheki yoki va'da bajarilgani rasmi
          const [{ data: fe }, { data: pl }] = await Promise.all([
            admin.from('ka_fentries').select('id').eq('receipt_file_id', fileId).limit(1).maybeSingle(),
            admin.from('ka_pledges').select('id').eq('report_file_id', fileId).limit(1).maybeSingle()
          ]);
          rv = fe || pl;
        }
        if (!rv && !pay) rv = (await admin.from('ka_chapter_checks').select('id').eq('voice_file_id', fileId).limit(1).maybeSingle()).data;
        if (!rv && !pay) {
          // Ovozli savol-javob: qatnashchi javobi yoki admin yozgan savol ovozi
          const [{ data: a1 }, { data: a2 }] = await Promise.all([
            admin.from('ka_sim_results').select('id').contains('answers', [{ f: fileId }]).limit(1).maybeSingle(),
            admin.from('ka_sim_rounds').select('id').contains('questions', [{ voice: fileId }]).limit(1).maybeSingle()
          ]);
          rv = a1 || a2;
        }
        const allowed = (rv && ['admin', 'moderator'].includes(staff.role)) || (pay && ['admin', 'kassir'].includes(staff.role));
        if (!allowed) return json({ ok: false, error: 'Fayl topilmadi' }, 404);
        const info = await tg('getFile', { file_id: fileId }, token);
        if (!info.ok) return json({ ok: false, error: info.description }, 404);
        const res = await fetch(`https://api.telegram.org/file/bot${token}/${info.result.file_path}`);
        const ext = String(info.result.file_path).split('.').pop()?.toLowerCase();
        const type = ext === 'oga' || ext === 'ogg' ? 'audio/ogg' : ext === 'mp3' ? 'audio/mpeg' : ext === 'm4a' ? 'audio/mp4' : ext === 'pdf' ? 'application/pdf' : ext === 'png' ? 'image/png' : 'image/jpeg';
        return new Response(res.body, { headers: { ...cors, 'Content-Type': type, 'Cache-Control': 'private, max-age=3600' } });
      }
      case 'grade_review': {
        const score = Math.max(0, Math.min(10, Math.round(Number(body.score) || 0)));
        const r = await gradeReview(Number(body.id), score, String(body.comment || '').slice(0, 1000), staff.id, !!body.again);
        return json(r);
      }
      case 'contest_publish':
        return json(await publishContest(Number(body.id)));
      case 'video_announce': {
        const { data: v } = await admin.from('ka_videos').select('id,title,description,duration_sec').eq('id', Number(body.id)).maybeSingle();
        if (!v) return json({ ok: false, error: 'Video topilmadi' });
        const { data: ms } = await admin.from('ka_members').select('chat_id').eq('status', 'active').not('chat_id', 'is', null);
        let sent = 0;
        for (const m of ms || []) {
          const r = await send(m.chat_id, `🎬 <b>Yangi video dars!</b>\n\n${esc(v.title)}${v.duration_sec ? ` · ⏱ ${Math.round(v.duration_sec / 60)} daq.` : ''}${v.description ? `\n${esc(v.description).slice(0, 300)}` : ''}`,
            { reply_markup: { inline_keyboard: [[{ text: '▶️ Ko‘rish', callback_data: `vd:${v.id}` }]] } }).catch(() => ({ ok: false }));
          if (r.ok) sent++;
          await sleep(40);
        }
        return json({ ok: true, sent, total: (ms || []).length });
      }
      case 'sim_create': return json(await simCreate(String(body.title || '').trim().slice(0, 120)));
      case 'sim_announce': return json(await simAnnounce(Number(body.id)));
      case 'sim_start': return json(await simStart(Number(body.id)));
      case 'sim_open': return json(await simOpenRound(Number(body.id), Number(body.hours) || 24));
      case 'sim_close': return json(await simCloseRound(Number(body.id)));
      case 'sim_grade': return json(await simGrade(Number(body.id), Number(body.score) || 0, String(body.comment || '').slice(0, 1000), staff.id));
      case 'sim_grade_qa': return json(await simGradeQA(Number(body.id), Array.isArray(body.marks) ? body.marks.map(Boolean) : [], String(body.comment || '').slice(0, 1000), staff.id));
      case 'sim_finalize': return json(await simFinalize(Number(body.id), !!body.force));
      case 'resend_cert':
        return json(await sendCertificate(Number(body.id)));
      case 'payment_decide': {
        const status = body.status === 'Tasdiqlandi' ? 'Tasdiqlandi' : 'Rad etildi';
        const { data: p, error } = await admin.from('ka_payments').update({ status, approved_by: staff.id, note: body.note ?? undefined }).eq('id', Number(body.id)).select('*, member:ka_members(chat_id,paid_until)').single();
        if (error) return json({ ok: false, error: error.message });
        const chat = (p.member as any)?.chat_id;
        if (chat) {
          const { data: m } = await admin.from('ka_members').select('paid_until').eq('id', p.member_id).single();
          await send(chat, status === 'Tasdiqlandi'
            ? `✅ To‘lovingiz tasdiqlandi (${money(p.amount)}).\n💳 A’zolik <b>${fmtDate(m!.paid_until)}</b> gacha faol. Rahmat!`
            : `❌ To‘lov cheki tasdiqlanmadi.${body.note ? `\nSabab: ${esc(body.note)}` : ''}\nSavollar bo‘lsa administratorga yozing.`).catch(() => {});
        }
        return json({ ok: true });
      }
      case 'payment_add': {
        const { data: p, error } = await admin.from('ka_payments').insert({
          member_id: Number(body.memberId), amount: Number(body.amount) || 0, days: Number(body.days) || 30,
          method: ['naqd', 'karta', 'o‘tkazma', 'boshqa'].includes(body.method) ? body.method : 'naqd',
          note: body.note || null, status: 'Tasdiqlandi', created_by: staff.id, approved_by: staff.id
        }).select('member_id').single();
        if (error) return json({ ok: false, error: error.message });
        const { data: m } = await admin.from('ka_members').select('chat_id,paid_until').eq('id', p.member_id).single();
        if (m?.chat_id) await send(m.chat_id, `✅ To‘lov qabul qilindi. 💳 A’zolik <b>${fmtDate(m.paid_until)}</b> gacha faol.`).catch(() => {});
        return json({ ok: true });
      }
      case 'meeting_notify': {
        const { data: mt } = await admin.from('ka_meetings').select('group_id').eq('id', Number(body.id)).maybeSingle();
        if (!mt || !(await canGroup(staff, mt.group_id))) return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
        return json({ ok: true, sent: await announceMeeting(Number(body.id), false) });
      }
      case 'broadcast': {
        const text = String(body.text || '').trim().slice(0, 3500);
        if (!text) return json({ ok: false, error: 'Matn bo‘sh' });
        let chats: number[] = [];
        if (String(body.audience || 'all').startsWith('group:')) {
          chats = (await groupChats(Number(String(body.audience).slice(6)))).map(m => m.chat_id);
        } else {
          let q = admin.from('ka_members').select('chat_id').eq('status', 'active').not('chat_id', 'is', null);
          if (body.audience === 'paid') q = q.gt('paid_until', new Date().toISOString());
          if (body.audience === 'unpaid') q = q.or(`paid_until.is.null,paid_until.lt.${new Date().toISOString()}`);
          const { data } = await q;
          chats = (data || []).map(m => m.chat_id);
        }
        let sent = 0;
        for (const c of chats) {
          const r = await send(c, `📢 ${esc(text)}`).catch(() => ({ ok: false }));
          if (r.ok) sent++;
          await sleep(40);
        }
        return json({ ok: true, total: chats.length, sent });
      }
    }
    return json({ ok: false, error: 'Noma’lum amal' }, 400);
  } catch (e) {
    console.error(action, e);
    return json({ ok: false, error: String((e as Error)?.message || e) }, 500);
  }
});
