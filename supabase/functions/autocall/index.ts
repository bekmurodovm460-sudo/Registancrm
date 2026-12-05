// 📞 Avto-qo'ng'iroq (robot) — Voximplant (telefoniya) + Yandex SpeechKit (o'zbekcha ovoz)
//
// Amallar (POST JSON, `x-cron-secret` yoki CRM admin/operator JWT bilan):
//   create  {kind,title,template,items:[{name,phone,refKind,refId,vars}],by,tg,branchId}  → qoralama kampaniya (qo'ng'iroq ketmaydi)
//   start   {id}  · pause {id} · resume {id} · cancel {id}  · status {id}
//   test    {phone,text,kind,by,tg}  → bitta sinov qo'ng'irog'i (darhol)
//   tick    {}    → cron: navbatdagi qo'ng'iroqlarni boshlaydi (9:00–20:00, bir vaqtda N ta)
//   result  {id,sig,status,dtmf,duration}  → VoxEngine ssenariysidan (imzo bilan, JWT'siz)
//
// Kalitlar (crm_secrets): voximplant_account_id, voximplant_api_key, voximplant_rule_id, voximplant_caller_id, yandex_tts_key
// Sozlama (crm_settings.autocall): {startHour, endHour, concurrency, sundays, maxAttempts, retryMin, voice, emotion, speed, format}
import { admin, callerRole, cors, getSecret, getSetting, json, tg, SUPABASE_URL } from '../_shared/common.ts';

const TZ = 5 * 3600_000;
const DEF = { startHour: 9, endHour: 20, concurrency: 5, sundays: false, maxAttempts: 2, retryMin: 120, voice: 'nigora', emotion: '', speed: '0.95', format: 'mp3', dailyLimit: 600, provider: '' };
export const MENU: Record<string, string> = {
  debt: 'To‘lov qilgan bo‘lsangiz yoki shu hafta to‘lasangiz, birni bosing. Operator bilan gaplashish uchun ikkini bosing. Boshqa qo‘ng‘iroq qilmasligimiz uchun uchni bosing. Qayta eshitish uchun to‘qqizni bosing.',
  absence: 'Farzandingiz keyingi darsga kelsa, birni bosing. Operator bilan gaplashish uchun ikkini bosing. Boshqa qo‘ng‘iroq qilmasligimiz uchun uchni bosing. Qayta eshitish uchun to‘qqizni bosing.',
  lead: 'Bepul sinov darsiga yozilmoqchi bo‘lsangiz, birni bosing. Operator bilan gaplashish uchun ikkini bosing. Boshqa qo‘ng‘iroq qilmasligimiz uchun uchni bosing. Qayta eshitish uchun to‘qqizni bosing.',
  custom: 'Tasdiqlash uchun birni bosing. Operator bilan gaplashish uchun ikkini bosing. Boshqa qo‘ng‘iroq qilmasligimiz uchun uchni bosing. Qayta eshitish uchun to‘qqizni bosing.'
};
MENU.test = MENU.custom;
const BYE: Record<string, string> = { '1': 'Rahmat, javobingiz qabul qilindi. Xayr.', '2': 'Rahmat, operatorimiz tez orada qo‘ng‘iroq qiladi. Xayr.', '3': 'Tushunarli, boshqa bezovta qilmaymiz. Xayr.' };
export const DTMF_UZ: Record<string, Record<string, string>> = {
  debt: { '1': '✅ To‘ladim / to‘layman', '2': '📞 Operator so‘radi', '3': '🚫 Qo‘ng‘iroq qilmang' },
  absence: { '1': '✅ Keyingi darsga keladi', '2': '📞 Operator so‘radi', '3': '🚫 Qo‘ng‘iroq qilmang' },
  lead: { '1': '✅ Sinov darsiga yoziladi', '2': '📞 Operator so‘radi', '3': '🚫 Qo‘ng‘iroq qilmang' },
  custom: { '1': '✅ Tasdiqladi', '2': '📞 Operator so‘radi', '3': '🚫 Qo‘ng‘iroq qilmang' }
};
DTMF_UZ.test = DTMF_UZ.custom;

export const phone9 = (p: unknown) => { const d = String(p ?? '').replace(/\D/g, ''); const n = d.length >= 12 && d.startsWith('998') ? d.slice(3, 12) : d.length === 9 ? d : ''; return /^\d{9}$/.test(n) ? n : ''; };
export const fill = (t: string, v: Record<string, unknown>) => String(t || '').replace(/\{(\w+)\}/g, (_, k) => v[k] != null && v[k] !== '' ? String(v[k]) : '').replace(/\s+/g, ' ').trim();
const localNow = () => new Date(Date.now() + TZ);
const todayStartIso = () => { const d = localNow(); d.setUTCHours(0, 0, 0, 0); return new Date(d.getTime() - TZ).toISOString(); };
const ymdLocal = (plusDays = 0) => new Date(Date.now() + TZ + plusDays * 86400_000).toISOString().slice(0, 10);

async function hmac(key: string, msg: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg));
  return [...new Uint8Array(s)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
const sigFor = async (id: number) => hmac((await getSecret('cron_secret')) + ':autocall', String(id));
const cfg = async () => ({ ...DEF, ...((await getSetting<any>('autocall', {})) || {}) });

async function keys() {
  const [account, apiKey, rule, callerId, tts] = await Promise.all(['voximplant_account_id', 'voximplant_api_key', 'voximplant_rule_id', 'voximplant_caller_id', 'yandex_tts_key'].map(getSecret));
  const missing = [!account && 'voximplant_account_id', !apiKey && 'voximplant_api_key', !rule && 'voximplant_rule_id', !callerId && 'voximplant_caller_id', !tts && 'yandex_tts_key'].filter(Boolean) as string[];
  return { account, apiKey, rule, callerId: String(callerId || '').replace(/\D/g, ''), tts, missing };
}

// 🔊 O'zbekcha ovoz: matn → mp3 (Yandex SpeechKit), Storage'da keshlanadi
async function ttsUrl(text: string, c: any, ttsKey: string) {
  const name = (await hmac('tts', `${c.voice}|${c.emotion}|${c.speed}|${c.format}|${text}`)) + '.' + (c.format === 'oggopus' ? 'ogg' : c.format);
  const pub = `${SUPABASE_URL}/storage/v1/object/public/autocall/${name}`;
  const head = await fetch(pub, { method: 'HEAD' }).catch(() => null);
  if (head?.ok) return pub;
  const form = new URLSearchParams({ text, lang: 'uz-UZ', voice: c.voice, format: c.format, speed: String(c.speed) });
  if (c.emotion) form.set('emotion', c.emotion);
  const r = await fetch('https://tts.api.cloud.yandex.net/speech/v1/tts:synthesize', { method: 'POST', headers: { Authorization: `Api-Key ${ttsKey}` }, body: form });
  if (!r.ok) throw new Error(`TTS ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  const { error } = await admin.storage.from('autocall').upload(name, bytes, { contentType: c.format === 'mp3' ? 'audio/mpeg' : c.format === 'oggopus' ? 'audio/ogg' : 'audio/wav', upsert: true });
  if (error) throw new Error('Storage: ' + error.message);
  return pub;
}

async function startCall(row: any, c: any, k: Awaited<ReturnType<typeof keys>>, kind: string) {
  const audio = await ttsUrl(`${row.text} ${MENU[kind] || MENU.custom}`, c, k.tts);
  const bye: Record<string, string> = {};
  for (const d of ['1', '2', '3']) bye[d] = await ttsUrl(BYE[d], c, k.tts);
  const custom = JSON.stringify({ id: row.id, to: '998' + phone9(row.phone), from: k.callerId, audio, bye, cb: `${SUPABASE_URL}/functions/v1/autocall`, sig: await sigFor(row.id) });
  const q = new URLSearchParams({ account_id: k.account, api_key: k.apiKey, rule_id: k.rule, script_custom_data: custom });
  const r = await fetch('https://api.voximplant.com/platform_api/StartScenarios/', { method: 'POST', body: q });
  const out = await r.json().catch(() => ({}));
  if (!r.ok || out?.error || out?.result !== 1) throw new Error(`Voximplant: ${out?.error?.msg || r.status}`);
  return String(out.call_session_history_id || out.media_session_access_url || '');
}

async function eduBotSend(chatIds: (number | string)[], text: string) {
  const t = await getSecret('edu_bot_token');
  if (!t) return;
  for (const id of [...new Set(chatIds.map(String))]) await tg(t, 'sendMessage', { chat_id: id, text, parse_mode: 'HTML', disable_web_page_preview: true }).catch(() => {});
}
const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
async function staffIds(roles: string[]) {
  const { data } = await admin.from('crm_edu_bot_users').select('tg_id,role').in('role', roles);
  return (data || []).map((r: any) => r.tg_id).filter(Boolean);
}

// ---------------- create ----------------
async function create(b: any) {
  const kind = ['debt', 'absence', 'lead', 'custom', 'test'].includes(b.kind) ? b.kind : 'custom';
  const template = String(b.template || '').trim();
  if (!template) return { ok: false, error: 'Matn shabloni bo‘sh' };
  const items: any[] = Array.isArray(b.items) ? b.items.slice(0, 2000) : [];
  const { data: dnc } = await admin.from('crm_autocall_dnc').select('phone9');
  const dncSet = new Set((dnc || []).map((r: any) => r.phone9));
  const { data: today } = await admin.from('crm_autocalls').select('phone').gte('called_at', todayStartIso()).limit(5000);
  const todaySet = new Set((today || []).map((r: any) => phone9(r.phone)));
  const seen = new Set<string>();
  const skipped = { noPhone: 0, dnc: 0, dup: 0, today: 0 };
  const rows: any[] = [];
  for (const it of items) {
    const p = phone9(it.phone);
    if (!p) { skipped.noPhone++; continue; }
    if (dncSet.has(p)) { skipped.dnc++; continue; }
    if (seen.has(p)) { skipped.dup++; continue; }
    if (todaySet.has(p) && kind !== 'test') { skipped.today++; continue; }
    seen.add(p);
    const vars = { ism: it.name, farzand: it.name, ...(it.vars || {}) };
    rows.push({ ref_kind: it.refKind || null, ref_id: it.refId != null ? String(it.refId) : null, name: it.name || null, phone: '+998' + p, vars, text: fill(template, vars) });
  }
  if (!rows.length) return { ok: true, id: null, count: 0, skipped };
  const { data: camp, error } = await admin.from('crm_autocall_campaigns').insert({ kind, title: String(b.title || kind).slice(0, 120), template, branch_id: b.branchId || null, created_by: b.by || null, created_tg: b.tg || null }).select('id').single();
  if (error) return { ok: false, error: error.message };
  for (let i = 0; i < rows.length; i += 500) {
    const { error: e2 } = await admin.from('crm_autocalls').insert(rows.slice(i, i + 500).map(r => ({ ...r, campaign_id: camp.id })));
    if (e2) return { ok: false, error: e2.message };
  }
  return { ok: true, id: camp.id, count: rows.length, skipped, sample: rows[0].text };
}

async function campaignStats(id: number) {
  const { data } = await admin.from('crm_autocalls').select('status,dtmf').eq('campaign_id', id);
  const s: Record<string, number> = { total: 0, queued: 0, calling: 0, answered: 0, no_answer: 0, busy: 0, failed: 0, cancelled: 0, d1: 0, d2: 0, d3: 0 };
  for (const r of data || []) { s.total++; s[r.status] = (s[r.status] || 0) + 1; if (r.status === 'done') s.answered++; if (r.dtmf && s['d' + r.dtmf] !== undefined) s['d' + r.dtmf]++; }
  return s;
}

// ---------------- tick ----------------
async function tick(force = false) {
  const c = await cfg();
  const k = await keys();
  const res: any = { started: 0, failed: 0 };
  // Javobsiz qolgan "calling" (ssenariy natija yubormagan) — 15 daqiqadan keyin yakunlanadi
  const stale = new Date(Date.now() - 15 * 60_000).toISOString();
  const { data: st } = await admin.from('crm_autocalls').select('id,attempts,campaign_id').eq('status', 'calling').lt('called_at', stale);
  for (const r of st || []) await finish(r.id, { status: 'failed', note: 'natija kelmadi' }, c);
  await closeCampaigns();
  if (c.provider === 'phone') return { ...res, skipped: 'phone' }; // qo'ng'iroqlarni kompyuterdagi telefon agenti oladi (phone-queue)
  if (k.missing.length) return { ...res, skipped: 'keys', missing: k.missing };
  const now = localNow(), h = now.getUTCHours();
  if (!force && (h < c.startHour || h >= c.endHour || (!c.sundays && now.getUTCDay() === 0))) return { ...res, skipped: 'hours' };
  const { count: callingNow } = await admin.from('crm_autocalls').select('id', { count: 'exact', head: true }).eq('status', 'calling');
  const { count: doneToday } = await admin.from('crm_autocalls').select('id', { count: 'exact', head: true }).gte('called_at', todayStartIso());
  const free = Math.min(Math.max(0, Number(c.concurrency) - (callingNow || 0)), Math.max(0, Number(c.dailyLimit) - (doneToday || 0)));
  if (!free) return { ...res, skipped: 'busy' };
  const { data: rows, error } = await admin.rpc('crm_autocall_claim', { p_limit: free });
  if (error) return { ...res, error: error.message };
  const kinds = new Map<number, string>();
  for (const r of (rows || []) as any[]) {
    if (!kinds.has(r.campaign_id)) { const { data: kc } = await admin.from('crm_autocall_campaigns').select('kind').eq('id', r.campaign_id).maybeSingle(); kinds.set(r.campaign_id, kc?.kind || 'custom'); }
    try {
      const sid = await startCall(r, c, k, kinds.get(r.campaign_id)!);
      await admin.from('crm_autocalls').update({ session_id: sid }).eq('id', r.id);
      res.started++;
    } catch (e) {
      res.failed++;
      await finish(r.id, { status: 'failed', note: String((e as Error).message || e).slice(0, 300) }, c);
      res.error = String((e as Error).message || e).slice(0, 300);
    }
  }
  return res;
}

async function closeCampaigns() {
  const { data: run } = await admin.from('crm_autocall_campaigns').select('id,title,kind,created_tg').eq('status', 'running');
  for (const k of run || []) {
    const { count } = await admin.from('crm_autocalls').select('id', { count: 'exact', head: true }).eq('campaign_id', k.id).in('status', ['queued', 'calling']);
    if (count) continue;
    const s = await campaignStats(k.id);
    await admin.from('crm_autocall_campaigns').update({ status: 'done', finished_at: new Date().toISOString(), stats: s }).eq('id', k.id);
    const L = DTMF_UZ[k.kind] || DTMF_UZ.custom;
    const txt = `🤖 <b>Avto-qo‘ng‘iroq tugadi</b> · ${esc(k.title)}\n\n📞 Jami: <b>${s.total}</b> · javob berdi: <b>${s.answered}</b>\n🔕 Ko‘tarmadi: ${s.no_answer} · band: ${s.busy} · xato: ${s.failed}\n\n${L['1']}: <b>${s.d1}</b>\n${L['2']}: <b>${s.d2}</b>\n${L['3']}: <b>${s.d3}</b>`;
    const ids = [...(k.created_tg ? [k.created_tg] : []), ...(k.kind === 'test' ? [] : await staffIds(['top']))];
    await eduBotSend(ids, txt);
  }
}

// ---------------- natija ----------------
async function finish(id: number, r: { status: string; dtmf?: string | null; duration?: number; note?: string }, c: any) {
  const { data: row } = await admin.from('crm_autocalls').select('*, crm_autocall_campaigns(kind,created_tg,title)').eq('id', id).maybeSingle();
  if (!row || !['calling', 'queued'].includes(row.status)) return { ok: true, ignored: true };
  const kind = (row as any).crm_autocall_campaigns?.kind || 'custom';
  const retry = ['no_answer', 'busy', 'failed'].includes(r.status) && row.attempts < Number(c.maxAttempts) && kind !== 'test';
  const dtmf = r.dtmf && /^[123]$/.test(r.dtmf) ? r.dtmf : null;
  const upd: any = retry
    ? { status: 'queued', next_try_at: new Date(Date.now() + Number(c.retryMin) * 60_000).toISOString(), result_note: r.note || r.status }
    : { status: r.status === 'answered' ? 'done' : r.status, dtmf, duration: r.duration ?? null, result_note: r.note || null, finished_at: new Date().toISOString() };
  await admin.from('crm_autocalls').update(upd).eq('id', id);
  if (retry || !dtmf) return { ok: true, retry };
  const p9 = phone9(row.phone);
  const label = (DTMF_UZ[kind] || DTMF_UZ.custom)[dtmf];
  if (dtmf === '3') await admin.from('crm_autocall_dnc').upsert({ phone9: p9, reason: `robot: ${kind}` });
  if (dtmf === '1' && kind === 'debt' && row.ref_kind === 'edu' && row.ref_id) {
    await admin.from('crm_fin_promises').insert({ status: 'open', student_id: row.ref_id, name: row.name, phone: row.phone, amount: Number(row.vars?.debtRaw) || null, promised_date: ymdLocal(3), by_name: '🤖 Robot qo‘ng‘iroq', balance_at: -(Number(row.vars?.debtRaw) || 0) }).then(() => {}, () => {});
  }
  if (dtmf === '1' && kind === 'lead' && row.ref_kind === 'crm' && row.ref_id) {
    const { data: s } = await admin.from('crm_students').select('data').eq('id', Number(row.ref_id)).maybeSingle();
    if (s) await admin.from('crm_students').update({ data: { ...s.data, callStatus: 'Sinov darsiga yozildi', note: `${s.data?.note ? s.data.note + ' · ' : ''}🤖 robot: sinovga yozildi` } }).eq('id', Number(row.ref_id));
  }
  if (dtmf === '2' || (dtmf === '1' && kind === 'lead')) {
    const roles = kind === 'debt' ? ['call', 'finance'] : ['call'];
    const camp = (row as any).crm_autocall_campaigns || {};
    await eduBotSend([...(await staffIds(roles)), ...(kind === 'test' && camp.created_tg ? [camp.created_tg] : [])],
      `🤖📞 <b>${esc(label)}</b>\n👤 ${esc(row.name || '—')} · <a href="tel:${esc(row.phone)}">${esc(row.phone)}</a>\n🗂 ${esc(camp.title || '')}\n\nIltimos, hoziroq qo‘ng‘iroq qiling.`);
  }
  return { ok: true };
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const b = await req.json().catch(() => ({}));
  try {
    // VoxEngine natijasi — har qo'ng'iroq uchun alohida imzo
    if (b.action === 'result') {
      const id = Number(b.id);
      if (!id || b.sig !== await sigFor(id)) return json({ ok: false, error: 'bad sig' }, 403);
      const status = ['answered', 'no_answer', 'busy', 'failed'].includes(b.status) ? b.status : 'failed';
      return json(await finish(id, { status, dtmf: b.dtmf ? String(b.dtmf) : null, duration: Number(b.duration) || 0, note: b.note ? String(b.note).slice(0, 200) : undefined }, await cfg()));
    }
    const cron = await getSecret('cron_secret');
    const viaCron = !!cron && req.headers.get('x-cron-secret') === cron;
    const role = viaCron ? 'cron' : await callerRole(req);
    if (!['admin', 'operator', 'cron'].includes(role)) return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
    const id = Number(b.id) || 0;
    switch (b.action) {
      case 'config': { const k = await keys(), c = await cfg(); return json({ ok: true, ready: c.provider === 'phone' || !k.missing.length, missing: c.provider === 'phone' ? [] : k.missing, cfg: c }); }
      case 'create': return json(await create(b));
      case 'start': case 'resume': {
        await admin.from('crm_autocall_campaigns').update({ status: 'running', approved_at: new Date().toISOString() }).eq('id', id).in('status', ['draft', 'paused']);
        return json({ ok: true, tick: await tick() });
      }
      case 'pause': await admin.from('crm_autocall_campaigns').update({ status: 'paused' }).eq('id', id).eq('status', 'running'); return json({ ok: true });
      case 'cancel':
        await admin.from('crm_autocall_campaigns').update({ status: 'cancelled', finished_at: new Date().toISOString() }).eq('id', id);
        await admin.from('crm_autocalls').update({ status: 'cancelled' }).eq('campaign_id', id).eq('status', 'queued');
        return json({ ok: true });
      case 'status': {
        const { data: k } = await admin.from('crm_autocall_campaigns').select('*').eq('id', id).maybeSingle();
        return json({ ok: !!k, campaign: k, stats: await campaignStats(id) });
      }
      case 'test': {
        const k = await keys();
        const phoneMode = (await cfg()).provider === 'phone';
        if (!phoneMode && k.missing.length) return json({ ok: false, error: 'Kalitlar kiritilmagan: ' + k.missing.join(', ') });
        const kind = ['debt', 'absence', 'lead'].includes(b.kind) ? b.kind : 'custom';
        const cr = await create({ kind: 'test', title: `🔊 Sinov (${kind}) · ${b.by || ''}`, template: b.text, items: [{ name: b.name || 'Sinov', phone: b.phone, vars: b.vars || {} }], by: b.by, tg: b.tg });
        if (!cr.ok || !cr.id) return json({ ok: false, error: cr.error || 'Raqam noto‘g‘ri' });
        await admin.from('crm_autocall_campaigns').update({ status: 'running', approved_at: new Date().toISOString(), template: b.text }).eq('id', cr.id);
        if (phoneMode) return json({ ok: true, id: cr.id, queued: true }); // sinov qo'ng'irog'ini telefon agenti oladi
        // Faqat shu sinov qo'ng'irog'i (umumiy navbatga tegilmaydi); menyu tanlangan turdagi
        const { data: row } = await admin.from('crm_autocalls').update({ status: 'calling', attempts: 1, called_at: new Date().toISOString() })
          .eq('campaign_id', cr.id).eq('status', 'queued').select('*').maybeSingle();
        if (!row) return json({ ok: false, error: 'Navbatdan olinmadi' });
        try { const sid = await startCall(row, await cfg(), k, kind); await admin.from('crm_autocalls').update({ session_id: sid }).eq('id', row.id); return json({ ok: true, id: cr.id, callId: row.id }); }
        catch (e) { await finish(row.id, { status: 'failed', note: String((e as Error).message) }, await cfg()); return json({ ok: false, error: String((e as Error).message || e) }); }
      }
      case 'tick': return json({ ok: true, ...(await tick(!!b.force)) });
      default: return json({ ok: false, error: 'Noma’lum amal' }, 400);
    }
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message || e) }, 500);
  }
});
