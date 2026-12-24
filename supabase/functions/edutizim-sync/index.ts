// Registan.edutizim.uz bilan sinxronlash (login/parol orqali)
// Edutizim frontend API: https://backend.edutizim.uz/moderator-web-api
//   POST /sign-with-password {phoneNumber, password}      -> data.token, data.branches[]
//   POST /student-list/students-pagin {page, limit}       -> data.{total, data[]}
//   POST /group-pagin {page, limit}                       -> data.{total, data[]}
// Tashkilot `Origin` (subdomen) orqali, filial `branch` sarlavhasi orqali aniqlanadi.
//   GET  /statuses, POST /courses-pagin                    -> lid bosqichlari, kurslar
//   POST /order {statusId, courseId, studentParams{firstName,lastName,phoneNumber}} -> yangi lid
// Chaqirish: CRM xodimi JWT bilan yoki `x-cron-secret` (crm_secrets.cron_secret) bilan (avtomatik sinxron).
import { admin, callerInfo, cors, getSecret, getSetting, json } from '../_shared/common.ts';

const DEFAULT_BASE = 'https://backend.edutizim.uz/moderator-web-api';
const DEFAULT_SITE = 'https://registan.edutizim.uz';

function baseHeaders(site: string): Record<string, string> {
  return { 'Content-Type': 'application/json', Accept: 'application/json', Origin: site, Referer: site + '/' };
}

async function login(base: string, site: string, phone: string, password: string) {
  const digits = phone.replace(/\D/g, '');
  const variants = [...new Set(['+998' + digits.slice(-9), phone.trim()])];
  let last = '';
  for (const phoneNumber of variants) {
    const res = await fetch(`${base}/sign-with-password`, {
      method: 'POST',
      headers: baseHeaders(site),
      body: JSON.stringify({ phoneNumber, password })
    });
    const body = await res.json().catch(() => ({}));
    const token = body?.data?.token;
    if (token) return { token, branches: (body?.data?.branches || []) as any[] };
    if (body?.data?.isTwoStepVerificationEnabled) {
      throw new Error('Edutizim hisobida 2 bosqichli tasdiqlash yoqilgan — integratsiya uchun 2FA siz hisob kerak.');
    }
    last = `${res.status} ${body?.message || body?.code || ''}`;
  }
  throw new Error('Edutizimga kirib bo‘lmadi (telefon/parolni tekshiring): ' + last);
}

// Biriktirilgan (shaxsiy) akkaunt tokeni 10 daqiqa keshlanadi: Edutizim bir vaqtdagi ikki kirishni rad etadi ("AllreadyExist")
async function linkedLogin(base: string, site: string, phone: string, password: string) {
  const key = 'eduTok:' + phone.replace(/\D/g, '').slice(-9);
  const read = async () => { const { data } = await admin.from('crm_secrets').select('value').eq('key', key).maybeSingle(); try { const v = JSON.parse(String(data?.value || 'null')); return v && Date.now() - v.at < 10 * 60_000 ? v : null; } catch { return null; } };
  const c = await read();
  if (c) return { token: c.token, branches: c.branches };
  for (let i = 0; i < 3; i++) {
    try {
      const la = await login(base, site, phone, password);
      await admin.from('crm_secrets').upsert({ key, value: JSON.stringify({ token: la.token, branches: la.branches, at: Date.now() }) });
      return la;
    } catch (e) {
      if (!/AllreadyExist|AlreadyExist/i.test(String((e as Error).message)) || i === 2) throw e;
      await new Promise(r => setTimeout(r, 1200 + i * 800));
      const c2 = await read();
      if (c2) return { token: c2.token, branches: c2.branches };
    }
  }
  throw new Error('Edutizim: kirib bo‘lmadi');
}

async function fetchPage(base: string, path: string, headers: Record<string, string>, page: number, limit: number, extra: Record<string, unknown> = {}) {
  const res = await fetch(`${base}${path}`, { method: 'POST', headers, body: JSON.stringify({ ...extra, page, limit }) });
  if (res.status === 401) throw new Error('Edutizim sessiyasi rad etildi (401)');
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path}: ${res.status} ${body?.message || ''}`);
  const d = body?.data;
  const items: any[] = Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : [];
  return { items, total: typeof d?.total === 'number' ? d.total : null };
}

// 1-sahifadan jami sonni bilib, qolgan sahifalarni 8 tadan parallel olamiz
async function fetchAll(base: string, path: string, headers: Record<string, string>, extra: Record<string, unknown> = {}) {
  const seen = new Map<string, any>();
  const add = (items: any[]) => items.forEach(it => {
    const id = String(it?._id ?? it?.id ?? it?.uuid ?? '');
    if (id && !seen.has(id)) seen.set(id, it);
  });
  const first = await fetchPage(base, path, headers, 1, 100, extra);
  add(first.items);
  const limit = first.items.length || 100;
  const pages = first.total ? Math.min(300, Math.ceil(first.total / limit)) : 1;
  for (let p = 2; p <= pages; p += 8) {
    const batch = [];
    for (let q = p; q < p + 8 && q <= pages; q++) batch.push(fetchPage(base, path, headers, q, limit, extra));
    (await Promise.all(batch)).forEach(r => add(r.items));
  }
  return [...seen.values()];
}

// Edutizim o'quvchi holati (Edutizim'dagi "Aktiv" / "Yangi" sonlari aynan shu filtr bilan): id → 'active' | 'new'
// Umumiy ro'yxatda bo'lmagan aktiv/yangi o'quvchilar `students` ga qo'shiladi
async function studentStates(base: string, headers: Record<string, string>, students: any[]) {
  const m = new Map<string, string>();
  const have = new Set(students.map((x: any) => String(x._id ?? x.uuid)));
  for (const st of ['new', 'active']) {
    const list = await fetchAll(base, '/student-list/students-pagin', headers, { state: st }).catch(() => null);
    if (!list) return null;
    list.forEach((x: any) => { const id = String(x._id ?? x.uuid); m.set(id, st); if (!have.has(id)) { have.add(id); students.push(x); } });
  }
  return m;
}

// Edutizim "aktiv" filtri ba'zan ro'yxatni to'liq bermaydi (Globus: 316 o'rniga 190) — shu filial guruhida
// holati "active" bo'lgan o'quvchi ham aktiv sanaladi
function fixStates(states: Map<string, string> | null, students: any[], groups: any[]) {
  if (!states) return states;
  const gids = new Set(groups.map((g: any) => String(g._id)));
  for (const s of students) {
    const id = String(s._id ?? s.uuid);
    const cur = states.get(id);
    if (cur === 'active' || cur === 'new') continue;
    const gl = Array.isArray(s.groupsList) ? s.groupsList : [];
    if (gl.some((g: any) => g?.state === 'active' && gids.has(String(g?._id ?? g?.group?._id ?? '')))) states.set(id, 'active');
  }
  return states;
}

const nameOf = (s: any) =>
  (s?.fullName || '').trim() || [s?.lastName, s?.firstName].filter(Boolean).join(' ').trim() || s?.name || '';
const phoneOf = (s: any) =>
  s?.phoneNumber || s?.parent?.motherPhoneNumber || s?.parent?.fatherPhoneNumber || '';
const groupsOf = (s: any) => {
  const list = Array.isArray(s?.groupsList) ? s.groupsList : [];
  const names = list.map((x: any) => x?.name || x?.group?.name || '').filter(Boolean);
  if (!names.length && s?.groupName) names.push(s.groupName);
  return names.join(', ');
};


// ---------------------------------------------------------
// CRM -> Edutizim: o'quvchini lid (order) sifatida yuborish
// ---------------------------------------------------------
const last9 = (p: string) => String(p || '').replace(/\D/g, '').slice(-9);

function splitName(full: string) {
  const parts = String(full || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { firstName: parts[0] || '', lastName: '' };
  // CRM formati: "Familiya Ism [Otasining ismi]"
  return { lastName: parts[0], firstName: parts.slice(1).join(' ') };
}

// Brauzer yagona ko'rinishdagi ismni yuborsa (Ism + "Familiya (maktab tarif)") — o'shani ishlatamiz
const namePartsOf = (st: any, name: string) =>
  st?.firstName ? { firstName: String(st.firstName).trim(), lastName: String(st.lastName || '').trim() } : splitName(name);

async function eduMeta(base: string, headers: Record<string, string>) {
  const st = await fetch(`${base}/statuses`, { headers }).then(r => r.json()).catch(() => ({}));
  const cr = await fetch(`${base}/courses-pagin`, { method: 'POST', headers, body: JSON.stringify({ page: 1, limit: 100 }) }).then(r => r.json()).catch(() => ({}));
  const statuses = (Array.isArray(st?.data) ? st.data : []).map((x: any) => ({ id: x._id, name: x.name, position: x.position ?? 0 }))
    .sort((a: any, b: any) => a.position - b.position);
  const courses = (Array.isArray(cr?.data?.data) ? cr.data.data : []).map((x: any) => ({ id: x._id, name: x.name }));
  return { statuses, courses };
}

async function pushLeads(base: string, headers: Record<string, string>, body: any, userId: string | null) {
  const list: any[] = Array.isArray(body.students) ? body.students.slice(0, 50) : [];
  if (!list.length) return { ok: false, error: 'O‘quvchi tanlanmagan' };
  const defaults = await getSetting<any>('eduLeadDefaults', {});
  let statusId = body.statusId || defaults.statusId;
  const courseId = body.courseId || defaults.courseId || undefined;
  if (!statusId) {
    const meta = await eduMeta(base, headers);
    statusId = (meta.statuses.find((s: any) => s.position === 0) || meta.statuses.find((s: any) => s.position >= 0))?.id;
  }
  const results = [];
  for (const st of list) {
    const phone9 = last9(st.phone);
    const name = String(st.fullName || '').trim();
    const row: any = { crm_student_id: st.crmId || null, school_id: st.schoolId || null, full_name: name, phone: phone9 ? '+998' + phone9 : '', created_by: userId };
    try {
      if (!name) throw new Error('Ism yo‘q');
      // Mavjud Edutizim o'quvchisiga buyurtma (yangi o'quvchi yaratilmaydi) — Edutizim saytining o'zi ham shunday yuboradi
      if (st.eduStudentId) {
        const sid = String(st.eduStudentId);
        row.edu_student_id = sid;
        if (!body.force) {
          const { data: rec } = await admin.from('crm_edu_pushes').select('created_at,message').eq('edu_student_id', sid).eq('ok', true)
            .gte('created_at', new Date(Date.now() - 14 * 86400_000).toISOString()).order('created_at', { ascending: false }).limit(1);
          if (rec?.length) { results.push({ ok: true, skipped: 'recent', message: `Oxirgi 14 kunda buyurtma ochilgan (${String(rec[0].created_at).slice(0, 10)})` }); continue; }
        }
        const { firstName, lastName } = namePartsOf(st, name);
        const payload = {
          statusId, courseId, referredByStudentId: null, customFields: [], studentId: sid,
          studentParams: { _id: sid, firstName, lastName, phoneNumber: phone9 ? '+998' + phone9 : '', customFields: [] }
        };
        const res = await fetch(`${base}/order`, { method: 'POST', headers, body: JSON.stringify(payload) });
        const out = await res.json().catch(() => ({}));
        if (!res.ok || (out?.code && out.code !== 0)) throw new Error(`${res.status} ${out?.message || out?.messages?.uz || ''}`.trim());
        row.edu_order_id = out?.data?._id || null;
        row.ok = true;
        row.message = 'Buyurtma (mavjud o‘quvchi)';
        results.push({ ok: true, orderId: row.edu_order_id, studentId: sid, message: row.message });
        await admin.from('crm_edu_pushes').insert(row);
        continue;
      }
      // Takroriy yuborishning oldini olish
      const { data: prev } = await admin.from('crm_edu_pushes').select('id,created_at').eq('crm_student_id', st.crmId).eq('ok', true).limit(1);
      if (st.crmId && prev?.length && !body.force) { results.push({ crmId: st.crmId, ok: true, skipped: 'already_pushed', message: 'Avval yuborilgan' }); continue; }
      if (phone9) {
        const { data: ex } = await admin.from('crm_edu_students').select('id,full_name').eq('phone_digits', phone9).limit(1);
        if (ex?.length && !body.force) { results.push({ crmId: st.crmId, ok: true, skipped: 'exists', message: `Edutizimda bor: ${ex[0].full_name}` }); continue; }
      }
      const { firstName, lastName } = namePartsOf(st, name);
      const payload = {
        statusId, courseId, referredByStudentId: null, customFields: [],
        studentParams: { firstName, lastName, phoneNumber: phone9 ? '+998' + phone9 : '', customFields: [] }
      };
      const res = await fetch(`${base}/order`, { method: 'POST', headers, body: JSON.stringify(payload) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || (out?.code && out.code !== 0)) throw new Error(`${res.status} ${out?.message || out?.messages?.uz || ''}`.trim());
      row.edu_order_id = out?.data?._id || null;
      row.edu_student_id = out?.data?.studentId || out?.data?.student?._id || null;
      row.ok = true;
      row.message = 'Lid yaratildi';
      results.push({ crmId: st.crmId, ok: true, orderId: row.edu_order_id, studentId: row.edu_student_id, message: row.message });
    } catch (e) {
      row.ok = false;
      row.message = String((e as Error).message || e).slice(0, 300);
      results.push({ crmId: st.crmId, ok: false, message: row.message });
    }
    await admin.from('crm_edu_pushes').insert(row);
  }
  return { ok: true, results, statusId, courseId: courseId || null };
}

// ---------------------------------------------------------
// Call CRM -> Edutizim: sinov darsiga yozish
//   1) POST /order (lid; mavjud o'quvchi bo'lsa studentId bilan)  2) PUT /order-set-group {groupId, _id, activatesAt}
//   Edutizim saytining o'zi ham buyurtmani guruhga shunday biriktiradi.
// ---------------------------------------------------------
async function putJson(base: string, headers: Record<string, string>, path: string, body: unknown) {
  const res = await fetch(`${base}${path}`, { method: 'PUT', headers, body: JSON.stringify(body) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok || (out?.code && out.code !== 0)) throw new Error(`${path}: ${res.status} ${out?.message || out?.messages?.uz || ''}`.trim());
  return out;
}
async function pushTrial(base: string, headers: Record<string, string>, body: any, userId: string | null) {
  const s = body.student || {};
  const firstName = String(s.firstName || '').trim().slice(0, 120);
  const lastName = String(s.lastName || '').trim().slice(0, 160);
  const phone9 = last9(s.phone);
  const groupId = String(body.groupId || '').trim();
  if (!firstName) return { ok: false, error: 'Ism yo‘q' };
  const noGroup = !!body.noGroup;
  if (!groupId && !noGroup) return { ok: false, error: 'Guruh tanlanmagan' };
  const orderRowId = body.orderId ? Number(body.orderId) : null;
  if (orderRowId && !body.force) {
    const { data: o } = await admin.from('crm_call_orders').select('edu_order_id').eq('id', orderRowId).maybeSingle();
    if (o?.edu_order_id) return { ok: true, skipped: 'already', message: 'Bu buyurtma Edutizimga avval yuborilgan', orderId: o.edu_order_id };
  }
  let statusId = body.statusId || await getSetting<any>('eduTrialStatusId', null);
  let statusName = '';
  if (!statusId) {
    const meta = await eduMeta(base, headers);
    const st = meta.statuses.find((x: any) => /sinov|trial|probn|пробн/i.test(x.name)) || meta.statuses.find((x: any) => x.position === 0) || meta.statuses[0];
    statusId = st?.id; statusName = st?.name || '';
  }
  let eduStudentId = s.eduStudentId ? String(s.eduStudentId) : null;
  if (!eduStudentId && phone9) {
    const { data: ex } = await admin.from('crm_edu_students').select('id').eq('phone_digits', phone9).limit(1);
    eduStudentId = ex?.[0]?.id ? String(ex[0].id) : null;
  }
  const phone = phone9 ? '+998' + phone9 : '';
  const activatesAt = body.trialAt ? new Date(body.trialAt).toISOString() : undefined;
  const orderPayload: any = {
    statusId, courseId: body.courseId || undefined, referredByStudentId: null, customFields: [],
    ...(eduStudentId ? { studentId: eduStudentId } : {}),
    studentParams: { ...(eduStudentId ? { _id: eduStudentId } : {}), firstName, lastName, phoneNumber: phone, customFields: [] }
  };
  if (body.dry) return { ok: true, dry: true, by: body.byName || 'Asosiy akkaunt', order: orderPayload, setGroup: noGroup ? null : { groupId, _id: '<buyurtma id>', activatesAt }, statusName, existingStudent: !!eduStudentId };
  const row: any = { crm_student_id: s.crmId || null, school_id: s.schoolId || null, full_name: `${firstName} ${lastName}`.trim(), phone, created_by: userId, edu_student_id: eduStudentId };
  const by = String(body.byName || '').slice(0, 80) || 'Asosiy akkaunt';
  let orderId: string | null = null;
  try {
    const out = await postJson(base, headers, '/order', orderPayload);
    if (out?.code && out.code !== 0) throw new Error(`/order: ${out?.message || out?.messages?.uz || out.code}`);
    orderId = out?.data?._id || null;
    row.edu_order_id = orderId;
    row.edu_student_id = row.edu_student_id || out?.data?.studentId || out?.data?.student?._id || null;
    if (!orderId) throw new Error('Edutizim buyurtma id qaytarmadi');
    if (noGroup) { row.ok = true; row.message = `Lid ochildi (o‘qishga yozildi) · ${by}`; }
    else {
      await putJson(base, headers, '/order-set-group', { groupId, _id: orderId, activatesAt });
      row.ok = true; row.message = `Sinov darsi: guruhga biriktirildi${activatesAt ? ' (' + activatesAt.slice(0, 10) + ')' : ''} · ${by}`;
    }
  } catch (e) {
    row.ok = false; row.message = String((e as Error).message || e).slice(0, 300);
    if (orderId) row.message = 'Lid yaratildi, lekin guruhga biriktirilmadi: ' + row.message;
  }
  await admin.from('crm_edu_pushes').insert(row);
  if (orderRowId) await admin.from('crm_call_orders').update({ edu_order_id: orderId, edu_student_id: row.edu_student_id, edu_pushed_at: new Date().toISOString(), edu_error: row.ok ? null : row.message, edu_by: by }).eq('id', orderRowId);
  return { ok: row.ok, orderId, studentId: row.edu_student_id, message: row.message, error: row.ok ? undefined : row.message };
}

// ---------------------------------------------------------
// 💰 Kassa: kirim / chiqim (Edutizim → Moliya → Kassa)
//   GET  /cashboxes, GET /payment-transactions (type payIn|payOut), GET /settings/payment-methods
//   POST /cashbox/payment {cashboxId, amount, paymentTransactionId, paymentMethodId, studentId?, comment, actualDate}
// ---------------------------------------------------------
const listOf = (b: any) => (Array.isArray(b?.data) ? b.data : Array.isArray(b?.data?.data) ? b.data.data : Array.isArray(b) ? b : []);
async function getJson(url: string, headers: Record<string, string>) {
  const r = await fetch(url, { headers });
  return r.json().catch(() => ({}));
}
async function kassaMeta(base: string, headers: Record<string, string>, raw = false) {
  const [cb, pt, pm] = await Promise.all([
    getJson(`${base}/cashboxes`, headers),
    getJson(`${base}/payment-transactions`, headers),
    getJson(`${base}/settings/payment-methods`, headers)
  ]);
  const cashboxes = listOf(cb).map((x: any) => ({ id: x._id, name: x.name, main: !!x.isMain, frozen: !!x.isFrozen, cash: x.cash || 0, card: x.card || 0, terminal: x.terminal || 0, transfer: x.transfer || 0 }));
  const types = listOf(pt).map((x: any) => ({ id: x._id, name: x.name, type: x.type, subtype: x.subtype || 'other', min: x.minAmount || 0, max: x.maxAmount || 0 }));
  const methods = listOf(pm).map((x: any) => ({ id: x._id, name: x.name }));
  const out: any = { cashboxes, types, methods };
  if (raw) out.raw = { cb: JSON.stringify(cb).slice(0, 1500), pt: JSON.stringify(pt).slice(0, 1500), pm: JSON.stringify(pm).slice(0, 800) };
  return out;
}
async function kassaPay(base: string, headers: Record<string, string>, b: any) {
  const amount = Math.round(Number(b.amount) || 0);
  if (!b.cashboxId || !b.paymentTransactionId || !b.paymentMethodId || amount <= 0) return { ok: false, error: 'Kassa, tur, to‘lov usuli va summa kerak' };
  const payload: Record<string, unknown> = {
    cashboxId: b.cashboxId, amount, paymentTransactionId: b.paymentTransactionId, paymentMethodId: b.paymentMethodId,
    studentId: b.studentId || undefined, comment: b.comment || null, actualDate: new Date().toISOString()
  };
  const by = b.byName || b.by || null;
  if (b.dry) return { ok: true, dry: true, payload, by };
  // Dublikatdan himoya: shu o'quvchiga shu summa oxirgi 2 daqiqada yozilgan bo'lsa
  if (b.studentId && !b.force) {
    const { data: rec } = await admin.from('crm_sync_log').select('id,stats').eq('source', 'edutizim-kassa').eq('ok', true)
      .gte('created_at', new Date(Date.now() - 120000).toISOString()).limit(50);
    if ((rec || []).some((r: any) => r.stats?.payload?.studentId === b.studentId && Number(r.stats?.payload?.amount) === amount)) {
      return { ok: false, duplicate: true, error: 'Bu o‘quvchiga shu summa 2 daqiqa ichida allaqachon yozilgan' };
    }
  }
  const res = await fetch(`${base}/cashbox/payment`, { method: 'POST', headers, body: JSON.stringify(payload) });
  const out = await res.json().catch(() => ({}));
  const ok = res.ok && (!out?.code || out.code === 0);
  await admin.from('crm_sync_log').insert({ source: 'edutizim-kassa', ok, message: `${b.kind || ''} ${amount} · ${b.comment || ''}${by ? ' · ' + by : ''}`.slice(0, 300), stats: { payload, by, response: ok ? { id: out?.data?._id } : out } });
  if (!ok) return { ok: false, error: `${res.status} ${out?.message || out?.messages?.uz || ''}`.trim() };
  // Mahalliy nusxadagi balansni darhol yangilaymiz (keyingi sinxrongacha ro'yxat to'g'ri ko'rinsin)
  let balance: number | null = null;
  if (b.studentId) {
    const { data: st } = await admin.from('crm_edu_students').select('data').eq('id', String(b.studentId)).maybeSingle();
    if (st?.data) {
      balance = (Number(st.data.balance) || 0) + amount;
      await admin.from('crm_edu_students').update({ data: { ...st.data, balance, lastPaidAt: new Date().toISOString() } }).eq('id', String(b.studentId));
    }
    // 💰 CRM orqali yopilgan to'lov jurnali (kunlik maqsad, streak, musobaqa shundan hisoblanadi)
    // Edutizimdan yangi "To'lanish kerak" va balans (keyingi soatlik yangilanishni kutmaslik uchun)
    const fresh = await getStudent(base, headers, String(b.studentId)).catch(() => null);
    if (fresh) {
      const left = Number(fresh.leftAmountAndLessonsCount?.leftPriceAmount) || 0, fb = Number(fresh.balance) || 0;
      balance = fb;
      if (st?.data) await admin.from('crm_edu_students').update({ data: { ...st.data, balance: fb, lastPaidAt: new Date().toISOString() } }).eq('id', String(b.studentId));
      await admin.from('crm_edu_must').upsert({ student_id: String(b.studentId), branch_id: headers.branch || null, left_sum: Math.round(left), lessons: Number(fresh.leftAmountAndLessonsCount?.lessonsCount) || 0, balance: Math.round(fb), must_pay: Math.round(Math.max(0, left - fb)), at: new Date().toISOString() }).then(() => {}, () => {});
    }
    if (b.kind !== 'out') await admin.from('crm_edu_payments').insert({ student_id: String(b.studentId), full_name: st?.data?.fullName || b.fullName || null, branch_id: headers.branch || st?.data?._branch?.id || null, amount, by_name: by, edu_id: out?.data?._id || null }).then(() => {}, () => {});
  }
  return { ok: true, id: out?.data?._id || null, balance, by };
}
// 🤝 To'lov va'dasi: CRM'da yoziladi + Edutizimdagi "To'lov sanasi" (paymentDate) va'da kuniga o'rnatiladi
async function promisePay(base: string, headers: Record<string, string>, b: any) {
  const due = String(b.dueDate || '').slice(0, 10);
  if (!b.studentId || !/^\d{4}-\d{2}-\d{2}$/.test(due)) return { ok: false, error: 'O‘quvchi va sana kerak' };
  const today = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
  if (due < today) return { ok: false, error: 'Sana o‘tib ketgan' };
  const by = b.byName || null;
  if (b.dry) {
    const cur = await getStudent(base, headers, String(b.studentId));
    return { ok: true, dry: true, by, payload: studentPutPayload(cur, new Date(`${due}T00:00:00+05:00`).toISOString()) };
  }
  await admin.from('crm_edu_promises').update({ status: 'replaced' }).eq('student_id', String(b.studentId)).eq('status', 'pending');
  const { data: row, error } = await admin.from('crm_edu_promises').insert({
    student_id: String(b.studentId), branch_id: b.branchId || null, full_name: b.fullName || null,
    amount: Math.max(0, Math.round(Number(b.amount) || 0)), due_date: due, note: b.note || null, by_name: by, by_phone: b.asPhone || null,
    // 🧩 Qisman to'lovdan keyingi "qolgan qism" va'dasi (107_promise_rest.sql)
    kind: b.kind === 'rest' ? 'rest' : 'promise', part_paid: b.kind === 'rest' ? (Math.round(Number(b.partPaid) || 0) || null) : null
  }).select('*').single();
  if (error) return { ok: false, error: error.message };
  let eduOk = false, eduErr: string | null = null;
  if (b.writeEdu !== false) {
    try {
      const cur = await getStudent(base, headers, String(b.studentId));
      const payload = studentPutPayload(cur, new Date(`${due}T00:00:00+05:00`).toISOString());
      const r = await fetch(`${base}/student-list/student`, { method: 'PUT', headers, body: JSON.stringify(payload) });
      const j = await r.json().catch(() => ({}));
      eduOk = r.ok && (!j?.code || j.code === 0);
      if (!eduOk) eduErr = `${r.status} ${j?.message || ''}`.trim();
      else {
        const { data: st } = await admin.from('crm_edu_students').select('data').eq('id', String(b.studentId)).maybeSingle();
        if (st?.data) await admin.from('crm_edu_students').update({ data: { ...st.data, paymentDate: payload.paymentDate } }).eq('id', String(b.studentId));
      }
    } catch (e) { eduErr = String((e as Error).message || e).slice(0, 300); }
    await admin.from('crm_edu_promises').update({ edu_date_ok: eduOk, edu_error: eduErr }).eq('id', row.id);
  }
  return { ok: true, promise: { ...row, edu_date_ok: eduOk, edu_error: eduErr }, eduOk, eduError: eduErr, by };
}
// Kassa tarixi: POST /cashbox/payments-pagin {page, limit, cashboxId, dateFrom, dateTo, type?}
async function kassaTx(base: string, headers: Record<string, string>, b: any) {
  const filter: Record<string, unknown> = { cashboxId: b.cashboxId, dateFrom: b.dateFrom, dateTo: b.dateTo, type: b.type || undefined };
  const items: any[] = [];
  let total: number | null = null;
  let rawSample = '';
  for (let page = 1; page <= 60; page++) {
    const res = await fetch(`${base}/cashbox/payments-pagin`, { method: 'POST', headers, body: JSON.stringify({ page, limit: 100, ...filter }) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: `${res.status} ${body?.message || ''}`.trim() };
    if (page === 1 && b.raw) rawSample = JSON.stringify(body).slice(0, 2500);
    const d = body?.data;
    const list: any[] = Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : [];
    if (typeof d?.total === 'number') total = d.total;
    items.push(...list);
    if (list.length < 100 || (total !== null && items.length >= total)) break;
  }
  const tx = items.map((x: any) => ({
    id: x._id, amount: Number(x.amount) || 0, type: x.type || x.shiftTransaction?.type || '',
    category: x.shiftTransaction?.name || x.paymentTransaction?.name || '—', categoryId: x.paymentTransactionId || null,
    subtype: x.shiftTransaction?.subtype || '', method: x.paymentMethod?.name || '', date: x.actualDate || x.createdAt,
    studentId: x.studentId || x.student?._id || null,
    comment: x.comment || '', person: [x.employee?.firstName, x.employee?.lastName].filter(Boolean).join(' ') || [x.student?.firstName, x.student?.lastName].filter(Boolean).join(' '),
    cancelled: !!(x.cancelledAt || x.isCancelled || x.cancelled || x.state === 'cancelled')
  }));
  return { ok: true, total: total ?? tx.length, count: tx.length, tx, ...(b.raw ? { raw: rawSample } : {}) };
}

// Faqat o'qish: ruxsat etilgan ro'yxat endpointlari (davomat, izohlar, o'qituvchi analitikasi...)
const READ_PATHS = new Set([
  '/attendance-histoy-pagin', '/comments-pagin', '/analitics/student/teacher', '/analitics/teacher/students',
  '/teacher-students-pagin', '/hr/employees-pagin', '/group-pagin', '/shift-bells-pagin', '/student-list/students-pagin',
  '/courses-pagin', '/reasons/attendance', '/analitics/headcount', '/student/transactions-pagin', '/student-list/students-debit-credit'
]);
async function eduRead(base: string, headers: Record<string, string>, b: any) {
  const path = String(b.path || '');
  if (!READ_PATHS.has(path)) return { ok: false, error: 'Ruxsat etilmagan yo‘l' };
  const limit = Math.min(Number(b.limit) || 100, 200);
  const maxPages = Math.min(Number(b.pages) || 1, 60);
  const items: any[] = [];
  let total: number | null = null, raw = '', extra: any = null;
  for (let page = Number(b.page) || 1, n = 0; n < maxPages; page++, n++) {
    const res = await fetch(`${base}${path}`, { method: b.method === 'get' ? 'GET' : 'POST', headers, body: b.method === 'get' ? undefined : JSON.stringify({ ...(b.body || {}), page, limit }) });
    if (res.status === 401) throw new Error('Edutizim sessiyasi rad etildi (401)');
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, status: res.status, error: `${res.status} ${body?.message || ''}`.trim(), raw: JSON.stringify(body).slice(0, 600) };
    if (n === 0 && b.raw) raw = JSON.stringify(body).slice(0, Number(b.raw) > 1 ? Number(b.raw) : 3000);
    const d = body?.data;
    const list: any[] = Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : [];
    if (typeof d?.total === 'number') total = d.total;
    if (n === 0 && d && !Array.isArray(d)) { const { data: _x, ...rest } = d; extra = rest; }
    items.push(...list);
    if (list.length < limit || (total !== null && items.length >= total)) break;
  }
  return { ok: true, total: total ?? items.length, count: items.length, items: b.noItems ? undefined : items, extra, ...(b.raw ? { raw } : {}) };
}


// =========================================================
// 👥 Xodimlar, 📅 davomat, ⚠️ notcoming xavfi, 💬 izohlar, 👩‍🏫 o'qituvchi hisoboti
// =========================================================
async function postJson(base: string, headers: Record<string, string>, path: string, body: unknown) {
  const res = await fetch(`${base}${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path}: ${res.status} ${out?.message || ''}`.trim());
  return out;
}
// Ro'yxatni to'liq olish: 1-sahifadan jami son, keyin 6 tadan parallel
async function pageAll(base: string, headers: Record<string, string>, path: string, body: Record<string, unknown>, limit = 200, maxPages = 40) {
  const listOfData = (o: any) => { const d = o?.data; return { list: (Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : []) as any[], total: typeof d?.total === 'number' ? d.total : null }; };
  const first = listOfData(await postJson(base, headers, path, { ...body, page: 1, limit }));
  const items = [...first.list];
  const pages = first.total ? Math.min(maxPages, Math.ceil(first.total / limit)) : 1;
  for (let p = 2; p <= pages; p += 6) {
    const batch = [];
    for (let q = p; q < p + 6 && q <= pages; q++) batch.push(postJson(base, headers, path, { ...body, page: q, limit }).then(listOfData));
    (await Promise.all(batch)).forEach(r => items.push(...r.list));
  }
  return items;
}
const fullName = (o: any) => [o?.firstName, o?.lastName].filter(Boolean).join(' ').trim() || o?.fullName || '';

async function employees(base: string, headers: Record<string, string>) {
  const list = await pageAll(base, headers, '/hr/employees-pagin', {}, 100, 10);
  return list.map((e: any) => ({ id: e._id, name: fullName(e), phone: e.phoneNumber || '', digits: String(e.phoneNumber || '').replace(/\D/g, '').slice(-9), roles: (e.roles || e.role ? [].concat(e.roles || e.role).map((r: any) => r?.name || r).filter(Boolean) : []), isTeacher: !!(e.isTeacher ?? (e.type === 'teacher')),
    role: e.role?.name || '', birthdate: e.birthdate ? String(e.birthdate).slice(0, 10) : null, activeGroups: Number(e.activeGroups) || 0, activeStudents: Number(e.activeStudents) || 0 }));
}

const mapAtt = (a: any) => ({
  id: a._id, studentId: a.studentId || a.student?._id, name: fullName(a.student), phone: a.student?.phoneNumber || '', balance: Number(a.student?.balance) || 0,
  groupId: a.groupId || a.group?._id, group: a.group?.name || '', teacherId: a.teacherId || a.teacher?._id, teacher: fullName(a.teacher),
  manager: fullName(a.moderator), managerId: a.moderator?._id || a.student?.moderatorId || null, lessonDate: a.lessonDate || a.date, state: a.state,
  reason: a.reason?.name || a.reason || '', teacherComment: a.comment || '', sgState: a.studentGroup?.state || '', status: a.student?.status?.name || ''
});
async function attendance(base: string, headers: Record<string, string>, states: string[], fromDate: string, toDate: string) {
  const res = await Promise.all(states.map(state => pageAll(base, headers, '/attendance-histoy-pagin', { state, fromDate, toDate }, 200, 30)));
  return res.flat().map(mapAtt);
}

// Ketma-ket qoldirilgan darslar: har o'quvchi+guruh bo'yicha oxirgi darslardan boshlab sanaladi
async function absenceRisk(base: string, headers: Record<string, string>, days = 21) {
  const to = new Date(), from = new Date(Date.now() - days * 86400_000);
  const rows = await attendance(base, headers, ['attended', 'reasonable', 'unreasonable'], from.toISOString(), to.toISOString());
  const by = new Map<string, any[]>();
  rows.forEach(r => { const k = `${r.studentId}|${r.groupId}`; (by.get(k) || by.set(k, []).get(k)!).push(r); });
  const out: any[] = [];
  for (const list of by.values()) {
    list.sort((a, b) => new Date(b.lessonDate).getTime() - new Date(a.lessonDate).getTime());
    if (list[0].sgState && list[0].sgState !== 'active') continue;
    let streak = 0, unr = 0;
    for (const r of list) { if (r.state === 'attended') break; streak++; if (r.state === 'unreasonable') unr++; }
    if (streak >= 2) out.push({ ...list[0], streak, unreasonable: unr, dates: list.slice(0, streak).map(r => r.lessonDate) });
  }
  return out.sort((a, b) => b.streak - a.streak || a.name.localeCompare(b.name));
}

async function commentsFor(base: string, headers: Record<string, string>, ids: string[], limit = 5) {
  const out: Record<string, any[]> = {};
  const uniq = [...new Set(ids.filter(Boolean))].slice(0, 150);
  for (let i = 0; i < uniq.length; i += 8) {
    await Promise.all(uniq.slice(i, i + 8).map(async id => {
      try {
        const r = await postJson(base, headers, '/comments-pagin', { studentId: id, page: 1, limit });
        const list = Array.isArray(r?.data?.data) ? r.data.data : [];
        out[id] = list.map((c: any) => ({ text: c.text || '', by: fullName(c.moderator), at: c.createdAt || c.updatedAt }));
      } catch { out[id] = []; }
    }));
  }
  return out;
}

// O'qituvchi hisoboti: guruhlar, aktiv, kelgan, ketgan (arxiv), bitirgan, konversiya (sinov → guruh)
async function teacherReport(base: string, headers: Record<string, string>, b: any) {
  const from = new Date(b.fromDate).getTime(), to = new Date(b.toDate).getTime();
  const inP = (d: any) => { const t = d ? new Date(d).getTime() : NaN; return t >= from && t <= to; };
  const [ts, trials, emps] = await Promise.all([
    pageAll(base, headers, '/teacher-students-pagin', b.teacherId ? { teacherId: b.teacherId } : {}, 200, 40),
    pageAll(base, headers, '/attendance-histoy-pagin', { state: 'trial', fromDate: b.fromDate, toDate: b.toDate, ...(b.teacherId ? { teacherId: b.teacherId } : {}) }, 200, 20).catch(() => []),
    employees(base, headers).catch(() => [])
  ]);
  const T = new Map<string, any>();
  const get = (t: any) => {
    const id = t?._id || 'none';
    if (!T.has(id)) T.set(id, { teacherId: id, name: fullName(t) || '—', phone: t?.phoneNumber || '', groups: new Map<string, { name: string; active: number }>(), active: 0, joined: [], left: [], graduated: [], frozen: 0, trials: new Set<string>(), converted: new Set<string>(), startSet: new Set<string>(), endSet: new Set<string>(), stInfo: new Map<string, any>() });
    return T.get(id);
  };
  // Berilgan vaqtda guruhda aktiv bo'lganmi (qo'shilgan va hali chiqmagan)
  const endT = Math.min(to, Date.now());
  const ts0 = (d: any) => (d ? new Date(d).getTime() : NaN);
  const activeAt = (g: any, T: number) => {
    const j = ts0(g.joinedAt);
    if (!(j <= T)) return false;
    if (g.state === 'active') return true;
    if (g.state === 'frozen') return true;
    const end = ts0(g.leftAt || g.graduatedAt || g.archivedAt);
    return Number.isFinite(end) ? end > T : false;
  };
  const cStart = new Set<string>(), cEnd = new Set<string>(), cJoined = new Set<string>(), cLeft = new Set<string>(), cGrad = new Set<string>();
  for (const row of ts) {
    if (b.teacherId && row.teacher?._id !== b.teacherId) continue;
    const t = get(row.teacher);
    const st = { id: row.student?._id, name: fullName(row.student), phone: row.student?.phoneNumber || '', uuid: row.student?.uuid || '' };
    t.stInfo.set(st.id, st);
    let isActive = false;
    for (const g of row.groups || []) {
      if (activeAt(g, from)) { t.startSet.add(st.id); cStart.add(st.id); }
      if (activeAt(g, endT)) { t.endSet.add(st.id); cEnd.add(st.id); }
      if (inP(g.joinedAt)) cJoined.add(st.id);
      if ((g.state === 'left' || g.state === 'archive') && inP(g.leftAt || g.archivedAt)) cLeft.add(st.id);
      if (g.state === 'graduated' && inP(g.graduatedAt)) cGrad.add(st.id);
      const gname = g.group?.name || '—';
      const gi = t.groups.get(g.group?._id) || { name: gname, active: 0 };
      if (g.state === 'active') { gi.active++; isActive = true; }
      if (g.state === 'frozen') t.frozen++;
      t.groups.set(g.group?._id, gi);
      const leftAt = g.leftAt || g.archivedAt;
      if (inP(g.joinedAt)) t.joined.push({ ...st, group: gname, date: g.joinedAt, price: g.price || 0, state: g.state });
      if ((g.state === 'left' || g.state === 'archive') && inP(leftAt)) t.left.push({ ...st, group: gname, date: leftAt, price: g.price || 0, reason: g.reason || g.leftReason || '' });
      if (g.state === 'graduated' && inP(g.graduatedAt)) t.graduated.push({ ...st, group: gname, date: g.graduatedAt });
    }
    if (isActive) t.active++;
  }
  const joinedByTeacher = new Map<string, Set<string>>();
  const cTrials = new Set<string>(), cConv = new Set<string>();
  // O'quvchi → mas'ul menejer (soatlik sinxron nusxasidan)
  const modOf = new Map<string, { id: string; name: string }>();
  for (let fromRow = 0; fromRow < 20000; fromRow += 1000) {
    const { data } = await admin.from('crm_edu_students').select('id,mod:data->moderator').range(fromRow, fromRow + 999);
    (data || []).forEach((r: any) => { if (r.mod?._id) modOf.set(r.id, { id: r.mod._id, name: String(r.mod.fullName || fullName(r.mod)).trim() }); });
    if (!data || data.length < 1000) break;
  }
  const M = new Map<string, any>();
  const mgr = (m: { id: string; name: string } | undefined) => {
    const k = m?.id || 'none';
    if (!M.has(k)) M.set(k, { id: k, name: m?.name || '—', trials: new Set<string>(), converted: new Set<string>(), newStudents: 0, left: 0 });
    return M.get(k);
  };
  T.forEach((t, id) => joinedByTeacher.set(id, new Set(t.joined.map((j: any) => j.id))));
  for (const a of trials) {
    const tid = a.teacher?._id || a.teacherId;
    if (b.teacherId && tid !== b.teacherId) continue;
    const t = get(a.teacher || { _id: tid });
    const sid = a.student?._id || a.studentId;
    t.trials.add(sid); cTrials.add(sid);
    if (joinedByTeacher.get(tid)?.has(sid)) { t.converted.add(sid); cConv.add(sid); }
    const mm = mgr(a.moderator?._id ? { id: a.moderator._id, name: fullName(a.moderator) } : modOf.get(sid));
    mm.trials.add(sid);
    if (cJoined.has(sid)) mm.converted.add(sid);
  }
  const empPhone = new Map(emps.map((e: any) => [e.id, e.phone]));
  const teachers = [...T.values()].filter(t => t.teacherId !== 'none' && (t.active || t.joined.length || t.left.length || t.trials.size)).map(t => ({
    teacherId: t.teacherId, name: t.name, phone: t.phone || empPhone.get(t.teacherId) || '',
    groups: [...t.groups.values()].filter((g: any) => g.active > 0).map((g: any) => `${g.name} (${g.active})`),
    active: t.active, frozen: t.frozen, joined: t.joined, left: t.left, graduated: t.graduated,
    trials: t.trials.size, converted: t.converted.size, conversion: t.trials.size ? Math.round((t.converted.size / t.trials.size) * 100) : null,
    // Oy boshida → hozir (yoki davr oxirida)
    start: t.startSet.size, now: t.endSet.size, delta: t.endSet.size - t.startSet.size,
    leftActive: [...t.startSet].filter((id: string) => !t.endSet.has(id)).map((id: string) => t.stInfo.get(id)),
    newActive: [...t.endSet].filter((id: string) => !t.startSet.has(id)).length
  })).filter(t => t.start || t.now || t.joined.length || t.left.length || t.trials).sort((a, b) => b.now - a.now);
  // 🆕 Yangi talabalar: markazga birinchi marta shu davrda qo'shilganlar
  const first = new Map<string, any>();
  // Talabaning hozirgi holati — barcha guruhlari bo'yicha (guruh almashtirgan bo'lsa ham)
  const nowInfo = new Map<string, { active: boolean; group: string; teacher: string; leftAt: number; reason: string; leftGroup: string }>();
  for (const row of ts) for (const g of row.groups || []) {
    const sid = row.student?._id;
    if (!sid) continue;
    const ni = nowInfo.get(sid) || { active: false, group: '', teacher: '', leftAt: 0, reason: '', leftGroup: '' };
    if (g.state === 'active' || g.state === 'frozen') { ni.active = true; ni.group = g.group?.name || ni.group; ni.teacher = fullName(row.teacher) || ni.teacher; }
    const la = ts0(g.leftAt || g.graduatedAt);
    if (Number.isFinite(la) && la > ni.leftAt) { ni.leftAt = la; ni.reason = g.reason || ''; ni.leftGroup = g.group?.name || ''; }
    nowInfo.set(sid, ni);
  }
  for (const row of ts) for (const g of row.groups || []) {
    const sid = row.student?._id, j = ts0(g.joinedAt);
    if (!sid || !Number.isFinite(j)) continue;
    const cur = first.get(sid);
    if (!cur || j < cur.j) first.set(sid, { j, sid, name: fullName(row.student), phone: row.student?.phoneNumber || '', group: g.group?.name || '', teacher: fullName(row.teacher), price: g.price || 0, state: g.state });
  }
  const newStudents = [...first.values()].filter(x => x.j >= from && x.j <= to).sort((a, b) => b.j - a.j)
    .map(x => {
      const m = modOf.get(x.sid); mgr(m).newStudents++;
      const ni = nowInfo.get(x.sid);
      const active = !!ni?.active;
      return { id: x.sid, name: x.name, phone: x.phone, group: active && ni?.group ? ni.group : x.group, teacher: active && ni?.teacher ? ni.teacher : x.teacher, firstGroup: x.group,
        date: new Date(x.j).toISOString(), price: x.price, state: active ? 'active' : 'left', manager: m?.name || '—', managerId: m?.id || null,
        leftAt: !active && ni?.leftAt ? new Date(ni.leftAt).toISOString() : null, reason: !active ? ni?.reason || '' : '', leftGroup: !active ? ni?.leftGroup || '' : '' };
    });
  for (const id of cLeft) mgr(modOf.get(id)).left++;
  const managers = [...M.values()].filter(m => m.id !== 'none' && (m.trials.size || m.newStudents)).map(m => ({
    id: m.id, name: m.name, trials: m.trials.size, converted: m.converted.size, conversion: m.trials.size ? Math.round((m.converted.size / m.trials.size) * 100) : null, newStudents: m.newStudents, left: m.left
  })).sort((a, b) => b.newStudents - a.newStudents);
  const center = {
    newStudents: newStudents.length,
    start: cStart.size, now: cEnd.size, delta: cEnd.size - cStart.size,
    joined: cJoined.size, left: cLeft.size, graduated: cGrad.size,
    leftActive: [...cStart].filter(id => !cEnd.has(id)).length, newActive: [...cEnd].filter(id => !cStart.has(id)).length,
    trials: cTrials.size, converted: cConv.size, conversion: cTrials.size ? Math.round((cConv.size / cTrials.size) * 100) : null,
    teachers: teachers.length
  };
  return { ok: true, fromDate: b.fromDate, toDate: b.toDate, endAt: new Date(endT).toISOString(), center, teachers, newStudents, managers };
}

// 📩 SMS: Edutizim integratsiyasi orqali (Eskiz va h.k.)
async function smsMeta(base: string, headers: Record<string, string>, raw = false) {
  const [integ, dev, tpl] = await Promise.all([
    postJson(base, headers, '/integrations', { isActive: true, service: 'sms' }).catch(e => ({ error: String(e) })),
    postJson(base, headers, '/sms-devices', { state: 'active' }).catch(e => ({ error: String(e) })),
    postJson(base, headers, '/sms-templates-pagin', { page: 1, limit: 50 }).catch(e => ({ error: String(e) }))
  ]);
  const L = (o: any) => (Array.isArray(o?.data) ? o.data : Array.isArray(o?.data?.data) ? o.data.data : []);
  return {
    integrations: L(integ).map((x: any) => ({ id: x._id, name: x.name || x.type || x.provider || 'SMS', type: x.type || x.provider || '' })),
    devices: L(dev).map((x: any) => ({ id: x._id, name: x.name || x.phoneNumber || 'Qurilma' })),
    templates: L(tpl).map((x: any) => ({ id: x._id, name: x.name || x.title || '', content: x.content || x.text || '' })),
    ...(raw ? { raw: { integ: JSON.stringify(integ).slice(0, 800), dev: JSON.stringify(dev).slice(0, 500), tpl: JSON.stringify(tpl).slice(0, 1200) } } : {})
  };
}
// Bir xil matn — bitta so'rov; shaxsiy matn (ism/qarz) — har biriga alohida.
// Edutizim: sekundiga 20 so'rovdan oshmaslik (5 tadan, oraliq bilan); "ParentNotFound" bo'lsa (fallbackStudent) — o'quvchining o'ziga.
// Natijada okIds / failIds (o'quvchi id → xato) — qaysi o'quvchiga ketgani aniq bo'lsin.
async function sendSms(base: string, headers: Record<string, string>, b: any) {
  const tgt = (to: string) => ({ toStudent: to !== 'parent', toParent: to === 'parent' || to === 'both' });
  const common = { integrationId: b.integrationId || null, ...(b.smsDeviceIds?.length ? { smsDeviceIds: b.smsDeviceIds } : {}) };
  const msgs: { ids: string[]; content: string; to: string }[] = Array.isArray(b.messages) ? b.messages.map((m: any) => ({ ids: [m.studentId], content: String(m.content || '').slice(0, 900), to: String(m.to || b.to || 'student') }))
    : [{ ids: (b.studentIds || []).slice(0, 500), content: String(b.content || '').slice(0, 900), to: String(b.to || 'student') }];
  let sent = 0, failed = 0, toStudent = 0; const errors: string[] = []; const okIds: string[] = []; const failIds: Record<string, string> = {};
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  const post = async (m: { ids: string[]; content: string }, to: string) => {
    for (let a = 0; ; a++) {
      try { const r = await postJson(base, headers, '/sms', { ...common, ...tgt(to), studentIds: m.ids, content: m.content }); if (r?.code && r.code !== 0) throw new Error(r.message); return; }
      catch (e) { if (a < 2 && /requests per 1 second|Too Many|429/i.test(String((e as Error).message || e))) { await wait(600 * (a + 1)); continue; } throw e; }
    }
  };
  for (let i = 0; i < msgs.length; i += 5) {
    if (i) await wait(350);
    await Promise.all(msgs.slice(i, i + 5).map(async m => {
      if (!m.ids.length || !m.content) return;
      try { await post(m, m.to); sent += m.ids.length; okIds.push(...m.ids); }
      catch (e) {
        let err = String((e as Error).message || e);
        if (b.fallbackStudent && m.to === 'parent' && /ParentNotFound/i.test(err)) {
          try { await post(m, 'student'); sent += m.ids.length; toStudent += m.ids.length; okIds.push(...m.ids); return; } catch (e2) { err = String((e2 as Error).message || e2); }
        }
        failed += m.ids.length; m.ids.forEach(id => { failIds[id] = err.slice(0, 160); });
        if (errors.length < 3) errors.push(err.slice(0, 160));
      }
    }));
  }
  await admin.from('crm_sync_log').insert({ source: 'edutizim-sms', ok: failed === 0, message: `SMS: ${sent} yuborildi${toStudent ? ` (${toStudent} tasi o‘quvchiga)` : ''}, ${failed} xato · ${b.by || ''}`.slice(0, 300), stats: { sent, failed, toStudent, errors, to: b.to, sample: msgs[0]?.content?.slice(0, 200) } });
  return { ok: sent > 0 && failed === 0, sent, failed, toStudent, errors, okIds, failIds };
}

// 🔄 Kids Mock arizalari raqamlarini Edutizim'dan yangilash (Edutizim'dan FAQAT o'qiladi, yozish — faqat CRM jadvaliga).
// Ota-ona raqami bo'lmasa — o'quvchining Edutizim raqami "phone" ga (phone_src='student'); qo'lda kiritilgan ('manual') raqamga tegilmaydi.
const ph998 = (v: unknown) => { const d = String(v ?? '').replace(/\D/g, ''); return d.length >= 9 ? '+998' + d.slice(-9) : null; };
const nameKey = (s: unknown) => String(s ?? '').toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-zа-яё0-9]/gi, '');
async function regPhones(base: string, headers: Record<string, string>, b: any) {
  let session = b.session ? String(b.session) : '';
  if (!session) {
    const { data: last } = await admin.from('crm_mock_registrations').select('session').not('session', 'is', null).order('created_at', { ascending: false }).limit(1).maybeSingle();
    session = String(last?.session || '');
  }
  const { data: regs } = await admin.from('crm_mock_registrations').select('id,full_name,phone,phone_src,parent_name,student_phone,edu_student_id').eq('session', session).neq('status', 'Bekor');
  const list = (regs || []) as any[];
  // edu_student_id yo'q arizalar — nusxadan aniq ism bo'yicha yagona moslik
  const noId = list.filter(r => !r.edu_student_id);
  if (noId.length) {
    for (const r of noId) {
      const first = String(r.full_name || '').replace(/\([^)]*\)/g, '').trim().split(/\s+/)[0];
      if (!first) continue;
      const { data: cand } = await admin.from('crm_edu_students').select('id,name:data->>fullName,fn:data->>firstName,ln:data->>lastName').ilike('data->>firstName', first).limit(50);
      const k = nameKey(r.full_name);
      const hit = ((cand || []) as any[]).filter(c => nameKey(c.name || `${c.fn} ${c.ln}`) === k || nameKey(`${c.fn} ${c.ln}`) === k || nameKey(`${c.ln} ${c.fn}`) === k);
      if (hit.length === 1) r._newId = String(hit[0].id);
    }
  }
  const ids = [...new Set(list.map(r => r.edu_student_id || r._newId).filter(Boolean).map(String))];
  const cards = new Map<string, any>();
  for (let i = 0; i < ids.length; i += 6) {
    await Promise.all(ids.slice(i, i + 6).map(async id => { const st = await getStudent(base, headers, id).catch(() => null); if (st) cards.set(id, st); }));
  }
  const miss = ids.filter(id => !cards.has(id));
  let live = cards.size;
  for (let i = 0; i < miss.length; i += 150) {
    const { data: st } = await admin.from('crm_edu_students').select('id,data').in('id', miss.slice(i, i + 150));
    ((st || []) as any[]).forEach(x => cards.set(String(x.id), x.data || {}));
  }
  let updated = 0, parentFound = 0, fromStudent = 0;
  const noPhone: { id: number; name: string }[] = [];
  for (const r of list) {
    const sid = String(r.edu_student_id || r._newId || '');
    const c = sid ? cards.get(sid) : null;
    const patch: Record<string, unknown> = {};
    if (r._newId) patch.edu_student_id = r._newId;
    if (c) {
      const par = c.parent || {};
      const mom = ph998(par.motherPhoneNumber), dad = ph998(par.fatherPhoneNumber), stu = ph998(c.phoneNumber);
      const pname = String((mom ? par.motherName : dad ? par.fatherName : '') || '').trim();
      if (stu && stu !== r.student_phone) patch.student_phone = stu;
      // Ustiga yozish mumkin: bo'sh, avval Edutizim'dan olingan (parent/student) yoki o'quvchi raqamining o'zi. Qo'lda/ota-ona kiritgan raqam qoladi.
      const canOverwrite = !r.phone || r.phone_src === 'parent' || r.phone_src === 'student' || (!!stu && r.phone === stu);
      if (mom || dad) {
        parentFound++;
        if (canOverwrite && ((mom || dad) !== r.phone || r.phone_src !== 'parent')) Object.assign(patch, { phone: mom || dad, phone_src: 'parent' });
        else if (!canOverwrite && r.phone === (mom || dad) && !r.phone_src) patch.phone_src = 'parent';
        if (pname && (!r.parent_name || patch.phone_src === 'parent') && pname !== r.parent_name) patch.parent_name = pname;
      } else if (canOverwrite) {
        const v = stu || r.phone || ph998(r.student_phone);
        if (v) { fromStudent++; if (v !== r.phone || r.phone_src !== 'student') Object.assign(patch, { phone: v, phone_src: 'student' }); }
      }
    } else if (!r.phone && r.student_phone) { fromStudent++; Object.assign(patch, { phone: r.student_phone, phone_src: 'student' }); }
    const finalPhone = (patch.phone as string) || r.phone || (patch.student_phone as string) || r.student_phone;
    if (!finalPhone) noPhone.push({ id: r.id, name: r.full_name });
    if (Object.keys(patch).length) {
      const { error } = await admin.from('crm_mock_registrations').update(patch).eq('id', r.id);
      if (!error) updated++;
    }
  }
  const res = { ok: true, session, checked: list.length, live, updated, parentFound, fromStudent, noPhone };
  await admin.from('crm_sync_log').insert({ source: 'edu-reg-phones', ok: true, message: `Kids Mock raqamlari: ${list.length} tekshirildi, ${updated} yangilandi, ${fromStudent} tasiga o‘quvchi raqami · ${b.by || ''}`.slice(0, 300), stats: { ...res, noPhone: noPhone.length } });
  return res;
}

// 🔔 Kassa qo'ng'iroqchalari (shift-bells): guruhdan chiqqan yoki narxi o'zgargan o'quvchilar
async function bells(base: string, headers: Record<string, string>) {
  const list = await pageAll(base, headers, '/shift-bells-pagin', {}, 100, 10);
  return list.map((b: any) => ({
    id: b._id, type: b.oldPrice !== undefined || b.newPrice !== undefined ? 'price' : 'left',
    studentId: b.student?._id, name: fullName(b.student), phone: b.student?.phoneNumber || '', groupId: b.group?._id, group: b.group?.name || '',
    oldPrice: b.oldPrice ?? null, newPrice: b.newPrice ?? null, leftAt: b.leftAt || null, joinedAt: b.joinedAt || null, reason: b.leftReason || b.reason || ''
  }));
}
// 🎯 O'qituvchi bo'yicha kechikkan qarzdorlar (faqat o'qish): aktiv guruh → o'qituvchi, balans/oxirgi to'lov — CRM nusxasidan
async function debtByTeacher(base: string, headers: Record<string, string>) {
  const { data: st } = await admin.from('crm_settings').select('value').eq('key', 'debtStages').maybeSingle();
  const lateD = Number((st?.value as any)?.late) || 30, heavyD = Number((st?.value as any)?.heavy) || 60;
  const minDebt = (st?.value as any)?.min != null ? Number((st?.value as any).min) : 50000;
  const ts = await pageAll(base, headers, '/teacher-students-pagin', {}, 200, 40);
  const links: { sid: string; teacherId: string; teacher: string; group: string }[] = [];
  for (const row of ts) for (const g of row.groups || []) {
    if (g.state !== 'active') continue;
    const sid = String(row.student?._id || '');
    if (sid) links.push({ sid, teacherId: String(row.teacher?._id || 'none'), teacher: fullName(row.teacher) || '—', group: g.group?.name || '' });
  }
  const ids = [...new Set(links.map(l => l.sid))];
  const info = new Map<string, { name: string; bal: number; lp: string | null }>();
  for (let i = 0; i < ids.length; i += 150) {
    const { data } = await admin.from('crm_edu_students').select('id,full_name,bal:data->>balance,lp:data->>lastPaidAt').in('id', ids.slice(i, i + 150));
    (data || []).forEach((r: any) => info.set(String(r.id), { name: r.full_name || '', bal: Number(r.bal) || 0, lp: r.lp || null }));
  }
  const now = Date.now();
  const T = new Map<string, { teacherId: string; teacher: string; students: any[] }>();
  for (const l of links) {
    const s = info.get(l.sid);
    if (!s || s.bal >= 0 || -s.bal < minDebt) continue;
    const days = s.lp ? Math.floor((now - Date.parse(s.lp)) / 86400_000) : null;
    const stage = days == null || days >= heavyD ? 'heavy' : days >= lateD ? 'late' : '';
    if (!stage) continue;
    const t = T.get(l.teacherId) || T.set(l.teacherId, { teacherId: l.teacherId, teacher: l.teacher, students: [] }).get(l.teacherId)!;
    if (!t.students.some(x => x.id === l.sid && x.group === l.group)) t.students.push({ id: l.sid, name: s.name.replace(/\s*\([^)]*\)\s*$/, '').trim(), group: l.group, debt: -s.bal, days, stage });
  }
  const teachers = [...T.values()].map(t => ({ ...t, students: t.students.sort((a, b) => (b.days ?? 9999) - (a.days ?? 9999)) })).sort((a, b) => b.students.length - a.students.length);
  return { ok: true, late: lateD, heavy: heavyD, min: minDebt, teachers };
}

// 💲 Narx nazorati: guruhdoshlari to'laydigan narxdan (guruh me'yori) farq qiladigan aktiv o'quvchilar
// 🤖 Agent: yozuvchi amallar (Edutizim veb-ilovasi so'rovlari bilan bir xil)
const AGENT_WRITE = ['groupStudentAdd', 'groupStudentRemove', 'groupStudentFreeze', 'groupStudentUnfreeze', 'attendanceCancel', 'attendanceSet'];
function agentWritePayload(b: any): { path: string; payload: Record<string, unknown> } | { error: string } {
  const sid = String(b.studentId || ''), gid = String(b.groupId || '');
  const ymd = (v: any) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '').slice(0, 10)) ? String(v).slice(0, 10) : '';
  if (b.action === 'attendanceCancel') {
    const ids = (Array.isArray(b.attendanceIds) ? b.attendanceIds : []).map(String).filter(Boolean);
    if (!b.lessonId || !ids.length) return { error: 'lessonId va attendanceIds kerak' };
    return { path: '/attendance-cancel', payload: { lessonId: String(b.lessonId), attendanceIds: ids } };
  }
  if (b.action === 'attendanceSet') {
    const st = (Array.isArray(b.students) ? b.students : []).map((x: any) => ({ studentId: String(x?.studentId || ''), state: String(x?.state || ''), isTrial: x?.isTrial === true, reason: String(x?.reason || '').slice(0, 100) }));
    if (!gid || !b.lessonId) return { error: 'groupId va lessonId kerak' };
    if (!st.length || st.length > 40) return { error: '1–40 o‘quvchi' };
    if (st.some((x: any) => !x.studentId || !['attended', 'reasonable', 'unreasonable'].includes(x.state))) return { error: 'studentId yoki holat noto‘g‘ri' };
    // Edutizim veb-ilovasidagi bitta o'quvchi belgisini qo'yish so'rovi bilan bir xil
    return { path: '/attendance-set', payload: { groupId: gid, lessonId: String(b.lessonId), students: st.map((x: any) => ({ studentId: x.studentId, moderatorState: x.state, isTrial: x.isTrial && x.state === 'attended', reason: x.reason })) } };
  }
  if (!sid || !gid) return { error: 'studentId va groupId kerak' };
  if (b.action === 'groupStudentAdd') {
    const d = ymd(b.activatesAt) || new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
    return { path: '/group-student-add', payload: { studentId: sid, groupId: gid, activatesAt: new Date(`${d}T00:00:00+05:00`).toISOString(), ...(b.abonimentId ? { abonimentId: String(b.abonimentId) } : {}) } };
  }
  if (b.action === 'groupStudentRemove') {
    if (!b.reasonId && !String(b.reason || '').trim()) return { error: 'Chiqish sababi kerak' };
    return { path: '/group-student-remove', payload: { studentId: sid, groupId: gid, reason: String(b.reason || '').slice(0, 300), reasonId: b.reasonId ? String(b.reasonId) : null } };
  }
  if (b.action === 'groupStudentFreeze') {
    const till = ymd(b.frozenTill);
    if (!till && !b.fullFrozen) return { error: 'Muzlatish muddati (sana) kerak' };
    return { path: '/group-student-freeze', payload: { studentId: sid, groupId: gid, ...(b.fullFrozen ? { fullFrozen: true } : { frozenTill: till }), frozenReasonId: b.reasonId ? String(b.reasonId) : null, ...(b.reason ? { frozenReason: String(b.reason).slice(0, 300) } : {}) } };
  }
  if (b.action === 'groupStudentUnfreeze') {
    const d = new Date(Date.now() + 5 * 3600_000 - 86400_000).toISOString().slice(0, 10);
    return { path: '/group-student-unfreeze', payload: { studentId: sid, groupId: gid, frozenTill: d } };
  }
  return { error: 'Noma’lum amal' };
}
// 🤖 Agent narx qoidasi uchun: har aktiv o'quvchi — barcha aktiv guruhlari, dars narxi, kurs (telefonsiz)
async function studentPrices(base: string, headers: Record<string, string>, branchId: string) {
  const [ts, courses, groups] = await Promise.all([
    pageAll(base, headers, '/teacher-students-pagin', {}, 200, 40),
    pageAll(base, headers, '/courses-pagin', {}, 100, 5).catch(() => []),
    pageAll(base, headers, '/group-pagin', {}, 100, 10).catch(() => [])
  ]);
  const courseName = new Map<string, string>();
  courses.forEach((c: any) => courseName.set(String(c._id), String(c.name || '')));
  const gMeta = new Map<string, { course: string; sub: string }>();
  groups.forEach((g: any) => gMeta.set(String(g._id), { course: courseName.get(String(g.courseId || g.course?._id || '')) || String(g.course?.name || ''), sub: String(g.subCourse?.name || '') }));
  const by = new Map<string, any>();
  for (const row of ts) {
    const sid = String(row.student?._id || '');
    if (!sid) continue;
    const s = by.get(sid) || by.set(sid, { studentId: sid, name: fullName(row.student), groups: [] as any[] }).get(sid);
    for (const g of row.groups || []) {
      if (g.state !== 'active' && g.state !== 'frozen') continue;
      const gid = String(g.group?._id || '');
      if (!gid || s.groups.some((x: any) => x.groupId === gid)) continue;
      const m = gMeta.get(gid);
      s.groups.push({ groupId: gid, group: String(g.group?.name || ''), price: Number(g.price) || 0, state: g.state, course: m?.course || '', sub: m?.sub || '', teacher: fullName(row.teacher) });
    }
  }
  void branchId;
  return [...by.values()].filter(s => s.groups.some((g: any) => g.state === 'active'));
}
async function priceAudit(base: string, headers: Record<string, string>, branchId: string) {
  const [ts, courses, groups] = await Promise.all([
    pageAll(base, headers, '/teacher-students-pagin', {}, 200, 40),
    pageAll(base, headers, '/courses-pagin', {}, 100, 5).catch(() => []),
    pageAll(base, headers, '/group-pagin', {}, 100, 10).catch(() => [])
  ]);
  const coursePrice = new Map<string, { name: string; price: number | null }>();
  courses.forEach((c: any) => coursePrice.set(c._id, { name: c.name, price: (c.branches || []).find((b: any) => b.branchId === branchId)?.price ?? null }));
  const groupCourse = new Map<string, string>();
  groups.forEach((g: any) => groupCourse.set(g._id, g.courseId || g.course?._id));
  const byGroup = new Map<string, any[]>();
  for (const row of ts) for (const g of row.groups || []) {
    if (g.state !== 'active') continue;
    const gid = g.group?._id;
    (byGroup.get(gid) || byGroup.set(gid, []).get(gid)!).push({ studentId: row.student?._id, name: fullName(row.student), phone: row.student?.phoneNumber || '', teacher: fullName(row.teacher), groupId: gid, group: g.group?.name || '', price: Number(g.price) || 0, joinedAt: g.joinedAt });
  }
  const out: any[] = [];
  for (const [gid, list] of byGroup) {
    const freq = new Map<number, number>();
    list.forEach(x => freq.set(x.price, (freq.get(x.price) || 0) + 1));
    const [norm, normCount] = [...freq.entries()].sort((a, b) => b[1] - a[1])[0] || [0, 0];
    const course = coursePrice.get(groupCourse.get(gid) || '');
    const expected = normCount >= 2 ? norm : (course?.price ?? norm);
    for (const x of list) if (x.price !== expected) out.push({ ...x, expected, coursePrice: course?.price ?? null, course: course?.name || '', groupSize: list.length, normCount, discount: /\d+\s*%|chegirma|aka-?uka|opa-?singil/i.test(x.name) });
  }
  return out.sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
}
async function deleteBell(base: string, headers: Record<string, string>, id: string) {
  const res = await fetch(`${base}/shift-bell/${encodeURIComponent(id)}`, { method: 'DELETE', headers });
  const out = await res.json().catch(() => ({}));
  return res.ok && (!out?.code || out.code === 0) ? { ok: true } : { ok: false, error: `${res.status} ${out?.message || ''}`.trim() };
}

async function kassaCancel(base: string, headers: Record<string, string>, b: any) {
  if (!b.transactionId) return { ok: false, error: 'transactionId kerak' };
  const res = await fetch(`${base}/cashbox/transaction/cancel`, { method: 'POST', headers, body: JSON.stringify({ transactionId: b.transactionId }) });
  const out = await res.json().catch(() => ({}));
  const ok = res.ok && (!out?.code || out.code === 0);
  await admin.from('crm_sync_log').insert({ source: 'edutizim-kassa', ok, message: `bekor ${b.transactionId}`, stats: { by: b.by || null, response: ok ? null : out } });
  return ok ? { ok: true } : { ok: false, error: `${res.status} ${out?.message || ''}`.trim() };
}

// =========================================================
// 📅 "To'lov sanasi" (paymentDate): balans 0 ga tushgan kun (qarzdor/0) yoki pul tugaydigan kun (musbat balans)
//   GET /student/transactions-pagin {studentId}  — beforeAmount/afterAmount bilan balans tarixi
//   GET /student-list/student/:id → PUT /student-list/student (Edutizim saytining tahrirlash formasi kabi to'liq karta)
// =========================================================
const TZH = 5 * 3600_000;
const localDay = (iso: string | number | Date) => new Date(new Date(iso).getTime() + TZH).toISOString().slice(0, 10);
const dayIso = (d: string) => new Date(`${d}T00:00:00+05:00`).toISOString(); // Edutizim formasi saqlagandek (mahalliy yarim tun)

function pastZeroDay(tx: any[]) {
  const list = [...tx].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  let cand: any = null;
  list.forEach((t, i) => {
    const before = Number(t.beforeAmount), after = Number(t.afterAmount);
    if (!Number.isFinite(after)) return;
    if (after <= 0 && (before > 0 || i === 0)) cand = t;
  });
  if (!cand) return null;
  return cand.lesson?.date ? String(cand.lesson.date).slice(0, 10) : localDay(cand.actualDate || cand.createdAt);
}

function futureZeroDay(balance: number, groups: { price: number; days: number[]; endsAt?: string | null; chargedToday: boolean }[], today: string) {
  const g = groups.filter(x => x.price > 0 && x.days.length);
  if (!g.length) return null;
  let b = balance;
  const t0 = new Date(`${today}T00:00:00Z`).getTime();
  for (let i = 0; i < 400; i++) {
    const d = new Date(t0 + i * 86400_000), ds = d.toISOString().slice(0, 10), wd = d.getUTCDay() + 1; // 1 = yakshanba
    for (const x of g) {
      if (!x.days.includes(wd) || (i === 0 && x.chargedToday) || (x.endsAt && ds > String(x.endsAt).slice(0, 10))) continue;
      b -= x.price;
      if (b <= 0) return ds;
    }
  }
  return null;
}

function studentPutPayload(s: any, paymentDate: string | null) {
  const a = s.additional || {}, p = s.parent || {};
  const idOf = (v: any) => (v && typeof v === 'object' ? v._id ?? v.value ?? null : v ?? null);
  return {
    customFields: (Array.isArray(s.customFields) ? s.customFields : []).filter((x: any) => x?._id && x.value !== undefined).map((x: any) => ({ _id: x._id, value: x.value })),
    _id: s._id, firstName: s.firstName ?? null, lastName: s.lastName ?? null, email: s.email ?? null,
    birthdate: s.birthdate ?? null, paymentDate, phoneNumber: s.phoneNumber ?? null,
    phoneVerified: true, skipPhoneVerify: true,
    moderatorId: idOf(s.moderator) ?? s.moderatorId ?? null, lessonType: idOf(s.lessonType), categoryId: idOf(s.category) ?? s.categoryId ?? null,
    language: idOf(s.language), surveyId: idOf(s.survey) ?? s.surveyId ?? null,
    additional: { homeAddress: a.homeAddress ?? null, targetUniversity: a.targetUniversity ?? null, organization: a.organization ?? null, comment: a.comment ?? null },
    parent: { fatherName: p.fatherName ?? null, fatherPhoneNumber: p.fatherPhoneNumber ?? null, fatherJob: p.fatherJob ?? null, motherName: p.motherName ?? null, motherPhoneNumber: p.motherPhoneNumber ?? null, motherJob: p.motherJob ?? null },
    tagIds: (s.tags || s.tagIds || []).map((t: any) => idOf(t)).filter(Boolean)
  };
}

async function getStudent(base: string, headers: Record<string, string>, id: string) {
  const r = await fetch(`${base}/student-list/student/${encodeURIComponent(id)}`, { headers });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j?.data?._id) throw new Error(`student ${r.status} ${j?.message || ''}`.trim());
  return j.data;
}

// 💳 To'lov rejasi: har bir o'quvchining faol guruhlari, 1 dars narxi va dars kunlari (bot "oy oxirigacha" hisobi uchun)
async function savePayPlan(base: string, headers: Record<string, string>, stamp?: string, clear = true) {
  const ts = await pageAll(base, headers, '/teacher-students-pagin', {}, 200, 40);
  const { data: grs } = await admin.from('crm_edu_groups').select('id,name,days:data->courseDay->days,endsAt:data->endsAt');
  const gmap = new Map((grs || []).map((g: any) => [g.id, g]));
  const plan = new Map<string, any[]>();
  for (const row of ts) for (const g of row.groups || []) {
    const sid = row.student?._id, gid = g.group?._id;
    if (!sid || !gid || g.state !== 'active') continue;
    const gr: any = gmap.get(gid) || {};
    const list = plan.get(sid) || plan.set(sid, []).get(sid)!;
    if (!list.some(x => x.gid === gid)) list.push({ gid, name: g.group?.name || gr.name || '', price: Number(g.price) || 0, days: Array.isArray(gr.days) ? gr.days.map(Number) : [], endsAt: gr.endsAt || null });
  }
  const now = stamp || new Date().toISOString();
  const rows = [...plan].map(([student_id, groups]) => ({ student_id, groups, updated_at: now }));
  for (let i = 0; i < rows.length; i += 500) await admin.from('crm_edu_pay_plan').upsert(rows.slice(i, i + 500));
  // Endi hech qaysi faol guruhda bo'lmaganlar — rejasi bo'shatiladi
  if (clear && rows.length) await admin.from('crm_edu_pay_plan').update({ groups: [], updated_at: now }).lt('updated_at', now);
  return rows.length;
}

async function paymentDates(base: string, headers: Record<string, string>, b: any) {
  const today = localDay(Date.now());
  const runId = String(b.runId || `pd-${today}`);
  // Faqat faol guruhda o'qiyotganlar (groupsCount eskirgan bo'lishi mumkin — groupsList holatiga qaraymiz)
  let q = admin.from('crm_edu_students').select('id,full_name,data').gt('data->>groupsCount', '0').order('id').limit(5000);
  if (Array.isArray(b.ids) && b.ids.length) q = q.in('id', b.ids.map(String));
  const { data: all, error } = await q;
  if (error) throw error;
  // Kutilayotgan to'lov va'dasi bor o'quvchilar — "To'lov sanasi" va'da kuni bo'lib qoladi
  const { data: prom } = await admin.from('crm_edu_promises').select('student_id').eq('status', 'pending');
  const promised = new Set((prom || []).map((p: any) => String(p.student_id)));
  const act = (all || []).filter((x: any) => !promised.has(String(x.id)) && (x.data?.groupsList || []).some((g: any) => g?.state === 'active'));
  const off = Number(b.offset) || 0;
  const studs = b.ids?.length ? act : act.slice(off, off + Math.min(Number(b.limit) || 20, 60));
  // Guruh narxi (1 dars) va holati — /teacher-students-pagin; dars kunlari — CRM'dagi guruh nusxasi
  const ts = await pageAll(base, headers, '/teacher-students-pagin', {}, 200, 40);
  const price = new Map<string, { gid: string; price: number; state: string }[]>();
  for (const row of ts) for (const g of row.groups || []) {
    const sid = row.student?._id; if (!sid) continue;
    (price.get(sid) || price.set(sid, []).get(sid)!).push({ gid: g.group?._id, price: Number(g.price) || 0, state: g.state });
  }
  const { data: grs } = await admin.from('crm_edu_groups').select('id,days:data->courseDay->days,endsAt:data->endsAt,state:data->state');
  const gmap = new Map((grs || []).map((g: any) => [g.id, g]));
  const out: any[] = [];
  for (const st of studs || []) {
    const sid = String(st.id), bal = Number(st.data?.balance) || 0, old = st.data?.paymentDate || null;
    const row: any = { run_id: runId, student_id: sid, full_name: st.full_name, balance: bal, old_date: old };
    try {
      const tx = await pageAll(base, headers, '/student/transactions-pagin', { studentId: sid }, 200, 30);
      let day: string | null;
      if (bal <= 0) { row.kind = 'past'; day = pastZeroDay(tx); }
      else {
        row.kind = 'future';
        const charged = new Set(tx.filter((t: any) => t.type === 'attendance' && t.lesson?.date && String(t.lesson.date).slice(0, 10) === today).map((t: any) => t.group?._id));
        const gs = (price.get(sid) || []).filter(x => x.state === 'active').map(x => {
          const g: any = gmap.get(x.gid) || {};
          // Narx 0 bo'lsa — shu guruh uchun oxirgi dars yechimi
          const last = [...tx].reverse().find((t: any) => t.type === 'attendance' && t.group?._id === x.gid && Number(t.amount) < 0);
          return { price: x.price || Math.abs(Number(last?.amount) || 0), days: Array.isArray(g.days) ? g.days.map(Number) : [], endsAt: g.endsAt || null, chargedToday: charged.has(x.gid) };
        });
        day = futureZeroDay(bal, gs, today);
      }
      row.new_date = day;
      if (!day) { row.ok = false; row.error = 'sanani aniqlab bo‘lmadi'; }
      else if (old && localDay(old) === day) { row.ok = true; row.error = 'o‘zgarmagan'; }
      else if (b.write) {
        const cur = await getStudent(base, headers, sid);
        const payload = studentPutPayload(cur, dayIso(day));
        const r = await fetch(`${base}/student-list/student`, { method: 'PUT', headers, body: JSON.stringify(payload) });
        const j = await r.json().catch(() => ({}));
        row.ok = r.ok && (!j?.code || j.code === 0);
        if (!row.ok) row.error = `${r.status} ${j?.message || JSON.stringify(j).slice(0, 200)}`.trim();
        if (b.verify) { row._before = cur; row._after = await getStudent(base, headers, sid); row._payload = payload; }
      } else row.ok = null;
    } catch (e) { row.ok = false; row.error = String((e as Error).message || e).slice(0, 300); }
    const { _before, _after, _payload, ...log } = row;
    if (b.write) await admin.from('crm_edu_paydate_log').insert(log);
    out.push(b.verify ? row : log);
  }
  return { ok: true, runId, today, total: act.length, count: out.length, written: out.filter(r => r.ok && !r.error).length, rows: out };
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const cronSecret = await getSecret('cron_secret');
  const viaCron = !!cronSecret && req.headers.get('x-cron-secret') === cronSecret;
  const ci = viaCron ? { userId: null, role: 'cron' } : await callerInfo(req);
  const role = ci.role;
  if (!['admin', 'operator', 'cron', 'finance'].includes(role)) return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
  const body = await req.json().catch(() => ({}));
  // 💰 Moliyachi: faqat Moliya bo'limi amallari; yozish — faqat o'ziga biriktirilgan Edutizim akkaunti orqali
  if (role === 'finance') {
    const FIN_OK = ['test', 'eduAccounts', 'kassaMeta', 'kassaPay', 'promise', 'commentsFor', 'smsMeta', 'debtSms'];
    if (!FIN_OK.includes(body.action)) return json({ ok: false, error: 'Moliyachiga ruxsat yo‘q' }, 403);
    const { data: prof } = await admin.from('crm_profiles').select('full_name,edu_phone').eq('id', ci.userId).maybeSingle();
    if (['kassaPay', 'promise'].includes(body.action)) {
      if (!prof?.edu_phone) return json({ ok: false, needAccount: true, error: 'Sizga Edutizim akkaunti biriktirilmagan — admin “Xodimlar” bo‘limida biriktiradi' });
      body.asPhone = prof.edu_phone; body.requirePersonal = true;
      body.byName = prof.full_name || body.byName; delete body.asTg; delete body.force;
    }
    if (body.action === 'debtSms') { body.byName = prof?.full_name || 'Moliyachi'; delete body.force; }
  }

  const base = (await getSecret('edutizim_base_url')) || DEFAULT_BASE;
  const site = (await getSecret('edutizim_site_url')) || DEFAULT_SITE;
  const phone = await getSecret('edutizim_login');
  const password = await getSecret('edutizim_password');
  if (!phone || !password) return json({ ok: false, error: 'Edutizim login (telefon) va parol kiritilmagan' });

  const started = Date.now();
  try {
    // Yozuvchi amallar xodimning shaxsiy Edutizim akkaunti orqali (bo'lsa) — Edutizim'da uning nomi bilan tushadi
    const WRITE = new Set(['comment', 'kassaPay', 'promise', 'kassaCancel', 'sendSms', 'changePrice', 'bellDelete', 'pushLead', 'pushTrial', ...AGENT_WRITE]);
    let personalAcc: any = null, personalErr = '';
    // Sinov darsi: admin/operator "kim tomondan kiritilsin" deb xodim akkauntini tanlaydi
    if (body.action === 'pushTrial' && body.asPhone && ['admin', 'operator'].includes(role)) body.requirePersonal = true;
    // To'lov olish: admin "kim tomondan kiritilsin" deb xodim akkauntini tanlaydi
    if (['kassaPay', 'promise'].includes(body.action) && body.asPhone && ['admin', 'finance'].includes(role)) body.requirePersonal = true;
    if ((role === 'cron' || (body.action === 'pushTrial' && ['admin', 'operator'].includes(role)) || (['kassaPay', 'promise'].includes(body.action) && ['admin', 'finance'].includes(role))) && WRITE.has(body.action) && (body.asTg || body.asPhone)) {
      let digits = body.asPhone ? String(body.asPhone).replace(/\D/g, '').slice(-9) : '';
      if (!digits && body.asTg) {
        const { data: u } = await admin.from('crm_edu_bot_users').select('phone').eq('tg_id', Number(body.asTg)).maybeSingle();
        digits = String(u?.phone || '').replace(/\D/g, '').slice(-9);
      }
      if (digits) { const { data: a } = await admin.from('crm_edu_accounts').select('*').eq('phone_digits', digits).maybeSingle(); personalAcc = a; }
    }
    if (body.action === 'linkAccount') {
      if (role !== 'cron') return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
      const digits = String(body.phone || '').replace(/\D/g, '').slice(-9);
      if (digits.length !== 9 || !body.password) return json({ ok: false, error: 'Telefon va parol kerak' });
      let la: any;
      try { la = await login(base, site, '+998' + digits, String(body.password)); }
      catch (e) { return json({ ok: false, error: String((e as Error).message || e) }); }
      const accBranches = (la.branches || []).map((b: any) => ({ id: String(b._id), name: b.name }));
      await admin.from('crm_edu_accounts').upsert({ phone_digits: digits, phone: '+998' + digits, password: String(body.password), tg_id: body.tgId || null, full_name: body.name || null, ok: true, branches: accBranches, checked_at: new Date().toISOString(), updated_at: new Date().toISOString() });
      return json({ ok: true, branches: accBranches });
    }
    if (body.action === 'unlinkAccount') {
      if (role !== 'cron') return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
      const digits = String(body.phone || '').replace(/\D/g, '').slice(-9);
      await admin.from('crm_edu_accounts').delete().eq('phone_digits', digits);
      return json({ ok: true });
    }
    // Ulangan xodim akkauntlari ro'yxati (parolsiz) — "kim tomondan kiritilsin" tanlovi uchun
    if (body.action === 'eduAccounts') {
      const { data } = await admin.from('crm_edu_accounts').select('phone,phone_digits,full_name,ok,branches,checked_at').order('full_name');
      return json({ ok: true, accounts: (data || []).map((a: any) => ({ phone: a.phone, name: a.full_name || a.phone, ok: a.ok !== false, branches: a.branches || [] })) });
    }
    if (body.action === 'accountStatus') {
      const digits = String(body.phone || '').replace(/\D/g, '').slice(-9);
      const { data: a } = await admin.from('crm_edu_accounts').select('phone,ok,checked_at').eq('phone_digits', digits).maybeSingle();
      return json({ ok: true, linked: !!a, phone: a?.phone || null, checkedAt: a?.checked_at || null });
    }
    let auth: any = null;
    if (personalAcc) {
      try { auth = await login(base, site, personalAcc.phone, personalAcc.password); }
      catch (e) { personalErr = String((e as Error).message || e); await admin.from('crm_edu_accounts').update({ ok: false, checked_at: new Date().toISOString() }).eq('phone_digits', personalAcc.phone_digits); }
    }
    const personal = !!auth;
    // "Menejer nomidan yozilsin" — shaxsiy akkaunt bo'lmasa umumiy akkauntga o'tmaymiz, hech narsa yozilmaydi
    if (body.requirePersonal && WRITE.has(body.action) && !personal) {
      return json({ ok: false, needAccount: true, error: personalErr ? `Shaxsiy Edutizim akkauntiga kirib bo‘lmadi: ${personalErr}` : 'Shaxsiy Edutizim akkaunti ulanmagan' });
    }
    if (!auth) auth = await linkedLogin(base, site, phone, password);
    const branches: { id: string; name: string }[] = auth.branches.map((b: any) => ({ id: String(b._id), name: b.name }));
    if (body.action === 'test') return json({ ok: true, branches });
    // 'cron' roli = ichki chaqiruv (pg_cron yoki Telegram bot admin bo'limi, x-cron-secret bilan)
    if (['meta', 'pushLead', 'pushTrial', 'kassaMeta', 'kassaPay', 'promise', 'kassaCancel', 'kassaTx', 'read', 'employees', 'absences', 'absenceRisk', 'commentsFor', 'comment', 'teacherReport', 'debtByTeacher', 'smsMeta', 'sendSms', 'debtSms', 'attLog', 'bells', 'bellDelete', 'priceAudit', 'changePrice', 'paymentDates', 'studentTxMany', 'mustPayMany', 'mustSync', 'employeeGet', 'studentGetMany', 'regPhones', 'studentPrices', 'studentGroups', 'attendanceGet', 'leaveReasons', 'attMarked', 'attRows', 'attStates', ...AGENT_WRITE].includes(body.action)) {
      let br = body.branchId ? branches.find(b => b.id === body.branchId) : branches[0];
      // Asosiy akkaunt ko'rmaydigan filial (masalan Imperial) — shu filial biriktirilgan shaxsiy akkaunt orqali (faqat o'qish va SMS)
      if (!br && ['pushTrial', 'kassaPay', 'promise', ...AGENT_WRITE].includes(body.action) && personal) throw new Error('Tanlangan xodim akkauntida bu filial yo‘q');
      if (!br && body.branchId && ['kassaMeta', 'kassaTx', 'priceAudit', 'teacherReport', 'debtByTeacher', 'smsMeta', 'sendSms', 'debtSms', 'studentTxMany', 'mustPayMany', 'mustSync', 'absences', 'absenceRisk', 'read', 'commentsFor', 'comment', 'pushTrial', 'studentPrices', 'studentGroups', 'attendanceGet', 'leaveReasons', 'attMarked', 'attRows', 'attStates', 'attLog'].includes(body.action)) {
        const { data: accs } = await admin.from('crm_edu_accounts').select('phone,password,branches').eq('ok', true).not('branches', 'is', null);
        const acc = (accs || []).find((a: any) => ((a.branches || []) as any[]).some((b: any) => String(b?.id) === String(body.branchId)));
        if (acc) {
          const la = await linkedLogin(base, site, acc.phone, acc.password);
          const b2 = (la.branches || []).map((x: any) => ({ id: String(x._id), name: x.name })).find((x: any) => x.id === String(body.branchId));
          if (b2) { auth = la; br = b2; }
        }
      }
      if (!br) throw new Error('Filial topilmadi');
      const headers = { ...baseHeaders(site), Authorization: `Bearer ${auth.token}`, branch: br.id };
      if (body.action === 'meta') return json({ ok: true, branch: br, ...(await eduMeta(base, headers)), defaults: await getSetting('eduLeadDefaults', {}) });
      if (body.action === 'kassaMeta') return json({ ok: true, branch: br, ...(await kassaMeta(base, headers, !!body.raw)) });
      if (body.action === 'promise') {
        if (!['cron', 'admin', 'finance'].includes(role)) return json({ ok: false, error: 'Faqat admin' }, 403);
        return json(await promisePay(base, headers, body));
      }
      if (body.action === 'kassaPay') {
        if (!['cron', 'admin', 'finance'].includes(role)) return json({ ok: false, error: 'Faqat admin' }, 403);
        return json(await kassaPay(base, headers, body));
      }
      if (body.action === 'kassaTx') return json(await kassaTx(base, headers, body));
      if (body.action === 'read') return json(await eduRead(base, headers, body));
      // O'quvchi to'liq kartasi (faqat o'qish)
      if (body.action === 'studentGetMany') {
        const ids: string[] = (Array.isArray(body.ids) ? body.ids : []).map(String).slice(0, 100);
        const out: Record<string, any> = {};
        for (let i = 0; i < ids.length; i += 6) {
          await Promise.all(ids.slice(i, i + 6).map(async id => { const st = await getStudent(base, headers, id).catch(() => null); if (st) out[id] = st; }));
        }
        return json({ ok: true, students: out });
      }
      // Xodim profili (faqat o'qish): oylik turi va foizi
      if (body.action === 'employeeGet') {
        const ids: string[] = (Array.isArray(body.ids) ? body.ids : [body.id]).filter(Boolean).map(String).slice(0, 60);
        const out: Record<string, any> = {};
        for (let i = 0; i < ids.length; i += 6) {
          await Promise.all(ids.slice(i, i + 6).map(async id => {
            const r = await fetch(`${base}/hr/employee/${encodeURIComponent(id)}`, { headers });
            const j = await r.json().catch(() => ({}));
            if (r.ok && j?.data) out[id] = j.data;
          }));
        }
        return json({ ok: true, employees: out });
      }
      // 💰 Moliya: aktiv/yangi o'quvchilarning Edutizimdagi "To'lanish kerak" va balansini bazaga yozish (faqat o'qish Edutizimdan)
      if (body.action === 'mustSync' && ['cron', 'admin'].includes(role)) {
        const brId = String(body.branchId || headers.branch || '');
        const { data: sts } = await admin.from('crm_edu_students').select('id,data').in('data->>_state', ['active', 'new']).eq('data->_branch->>id', brId).limit(3000);
        let n = 0, fixed = 0, failed = 0;
        const list = sts || [], at = new Date().toISOString();
        for (let i = 0; i < list.length; i += 4) {
          const rows: any[] = [];
          await Promise.all(list.slice(i, i + 4).map(async (row: any) => {
            let st = await getStudent(base, headers, row.id).catch(() => null);
            for (let t = 1; !st && t <= 2; t++) { await new Promise(r => setTimeout(r, 700 * t)); st = await getStudent(base, headers, row.id).catch(() => null); }
            if (!st) { failed++; return; }
            const left = Number(st.leftAmountAndLessonsCount?.leftPriceAmount) || 0, bal = Number(st.balance) || 0;
            rows.push({ student_id: row.id, branch_id: brId, left_sum: Math.round(left), lessons: Number(st.leftAmountAndLessonsCount?.lessonsCount) || 0, balance: Math.round(bal), must_pay: Math.round(Math.max(0, left - bal)), at });
            if (Number(row.data?.balance) !== bal) { fixed++; await admin.from('crm_edu_students').update({ data: { ...row.data, balance: bal } }).eq('id', row.id); }
          }));
          if (rows.length) { await admin.from('crm_edu_must').upsert(rows); n += rows.length; }
        }
        return json({ ok: true, n, fixed, failed });
      }
      // Edutizim kartasidagi "To'lanish kerak" (qolgan darslar summasi − balans) — faqat o'qish, 6 tadan parallel
      if (body.action === 'mustPayMany') {
        const ids: string[] = (Array.isArray(body.ids) ? body.ids : []).map(String).slice(0, 200);
        const must: Record<string, any> = {};
        for (let i = 0; i < ids.length; i += 6) {
          await Promise.all(ids.slice(i, i + 6).map(async id => {
            const st = await getStudent(base, headers, id).catch(() => null);
            if (st) {
              const left = Number(st.leftAmountAndLessonsCount?.leftPriceAmount) || 0, bal = Number(st.balance) || 0;
              must[id] = { left, lessons: Number(st.leftAmountAndLessonsCount?.lessonsCount) || 0, balance: bal, mustPay: Math.max(0, left - bal) };
            }
          }));
        }
        return json({ ok: true, must });
      }
      // Bir necha o'quvchining balans tarixi — bitta kirishda (faqat o'qish), 4 tadan parallel
      if (body.action === 'studentTxMany') {
        const ids: string[] = (Array.isArray(body.ids) ? body.ids : []).map(String).slice(0, 60);
        const out: Record<string, any[]> = {};
        const must: Record<string, any> = {};
        for (let i = 0; i < ids.length; i += 4) {
          await Promise.all(ids.slice(i, i + 4).map(async id => {
            out[id] = await pageAll(base, headers, '/student/transactions-pagin', { studentId: id }, 200, 10).catch(() => []);
            // Edutizim kartasidagi "To'lanish kerak": qolgan darslar summasi − balans (sayt formulasi bilan bir xil)
            const st = await getStudent(base, headers, id).catch(() => null);
            if (st) {
              const left = Number(st.leftAmountAndLessonsCount?.leftPriceAmount) || 0, bal = Number(st.balance) || 0;
              // Profildagi "Chegirma turi" maxsus maydoni (vaucher kategoriyasi)
              const cfId = (st.customFieldsData || []).find((f: any) => /chegirma/i.test(String(f?.name || '')))?._id;
              const chegirma = cfId ? String((st.customFields || []).find((f: any) => f?._id === cfId)?.value ?? '').trim() : '';
              must[id] = { left, lessons: Number(st.leftAmountAndLessonsCount?.lessonsCount) || 0, balance: bal, mustPay: Math.max(0, left - bal), chegirma };
            }
          }));
        }
        return json({ ok: true, tx: out, must });
      }
      if (body.action === 'employees') return json({ ok: true, employees: await employees(base, headers) });
      if (body.action === 'absences') return json({ ok: true, rows: await attendance(base, headers, ['reasonable', 'unreasonable'], body.fromDate, body.toDate) });
      if (body.action === 'absenceRisk') return json({ ok: true, rows: await absenceRisk(base, headers, Number(body.days) || 21) });
      if (body.action === 'commentsFor') return json({ ok: true, comments: await commentsFor(base, headers, body.studentIds || [], Math.min(Number(body.limit) || 5, 20)) });
      if (body.action === 'teacherReport') return json(await teacherReport(base, headers, body));
      if (body.action === 'debtByTeacher') {
        if (role !== 'cron' && role !== 'admin') return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
        return json({ ...(await debtByTeacher(base, headers)), branch: br });
      }
      if (body.action === 'bells') return json({ ok: true, bells: await bells(base, headers) });
      if (body.action === 'priceAudit') return json({ ok: true, rows: await priceAudit(base, headers, br.id) });
      if (body.action === 'bellDelete' || body.action === 'changePrice') {
        if (role !== 'cron' && role !== 'admin') return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
        let r: any;
        if (body.action === 'bellDelete') r = await deleteBell(base, headers, String(body.id || ''));
        else {
          const price = Math.round(Number(body.price) || 0);
          if (!body.studentId || !body.groupId || price <= 0) return json({ ok: false, error: 'studentId, groupId va narx kerak' });
          const out = await postJson(base, headers, '/group-student-change-price', { studentId: body.studentId, groupId: body.groupId, price });
          r = { ok: !out?.code || out.code === 0 };
        }
        await admin.from('crm_sync_log').insert({ source: 'edutizim-fix', ok: !!r.ok, message: `${body.action} ${body.id || body.studentId || ''} ${body.price || ''} · ${body.by || ''}`.slice(0, 300) });
        return json(r);
      }
      // 🤖 Agent (faqat ichki chaqiruv): o'quvchilar narxlari, o'quvchi guruhlari, davomat, chiqish sabablari — o'qish
      if (['studentPrices', 'studentGroups', 'attendanceGet', 'leaveReasons', 'attMarked', 'attRows', 'attStates'].includes(body.action) && role !== 'cron' && role !== 'admin') return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
      // ⏰ Davomat nazorati: berilgan oraliqda belgisi bor guruhlar (faqat o'qish)
      if (body.action === 'attMarked') {
        if (!body.fromDate || !body.toDate) return json({ ok: false, error: 'fromDate/toDate kerak' });
        const rows = await attendance(base, headers, ['attended', 'reasonable', 'unreasonable'], body.fromDate, body.toDate);
        const g: Record<string, string[]> = {};
        rows.forEach(r => { if (r.groupId) (g[String(r.groupId)] ||= []).includes(String(r.lessonDate || '').slice(0, 10)) || g[String(r.groupId)].push(String(r.lessonDate || '').slice(0, 10)); });
        return json({ ok: true, groups: g, n: rows.length });
      }
      // 👨‍👩‍👧 Ota-ona paneli: filialning oraliqdagi barcha davomat belgilari (faqat o'qish)
      if (body.action === 'attLog') {
        if (!body.fromDate || !body.toDate) return json({ ok: false, error: 'fromDate/toDate kerak' });
        const rows = await attendance(base, headers, ['attended', 'reasonable', 'unreasonable'], body.fromDate, body.toDate);
        return json({ ok: true, rows: rows.map(r => ({ id: r.id, studentId: r.studentId, groupId: r.groupId, group: r.group, teacherId: r.teacherId, lessonDate: r.lessonDate, state: r.state, reason: r.reason })) });
      }
      // 🔁 Qaytdi/qaytmadi: berilgan o'quvchilarning oraliqdagi barcha belgilari (faqat o'qish)
      if (body.action === 'attRows') {
        if (!body.fromDate || !body.toDate) return json({ ok: false, error: 'fromDate/toDate kerak' });
        const ids = new Set(((Array.isArray(body.studentIds) ? body.studentIds : []) as any[]).map(String));
        const rows = await attendance(base, headers, ['attended', 'reasonable', 'unreasonable'], body.fromDate, body.toDate);
        return json({ ok: true, rows: rows.filter(r => !ids.size || ids.has(String(r.studentId))).map(r => ({ studentId: r.studentId, groupId: r.groupId, lessonDate: r.lessonDate, state: r.state })) });
      }
      // 🆕 Sinov darsi kuzatuvi: berilgan holatdagi belgilar (faqat o'qish; ruxsat etilgan holatlar)
      if (body.action === 'attStates') {
        if (!body.fromDate || !body.toDate) return json({ ok: false, error: 'fromDate/toDate kerak' });
        const states = ((Array.isArray(body.states) ? body.states : ['trial']) as any[]).map(String).filter(x => ['trial', 'attended', 'reasonable', 'unreasonable'].includes(x));
        if (!states.length) return json({ ok: false, error: 'states kerak' });
        const rows = await attendance(base, headers, states, body.fromDate, body.toDate);
        return json({ ok: true, rows: rows.map(r => ({ studentId: r.studentId, name: r.name, groupId: r.groupId, group: r.group, teacher: r.teacher, manager: r.manager, managerId: r.managerId, lessonDate: r.lessonDate, state: r.state, sgState: r.sgState, status: r.status })) });
      }
      if (body.action === 'studentPrices') return json({ ok: true, branch: br, rows: await studentPrices(base, headers, br.id) });
      if (body.action === 'studentGroups') {
        const sid = String(body.studentId || '');
        if (!sid) return json({ ok: false, error: 'studentId kerak' });
        const r = await fetch(`${base}/group-student/${encodeURIComponent(sid)}`, { headers });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) return json({ ok: false, error: `${r.status} ${j?.message || ''}`.trim() });
        return json({ ok: true, groups: Array.isArray(j?.data) ? j.data : Array.isArray(j?.data?.data) ? j.data.data : [] });
      }
      if (body.action === 'attendanceGet') {
        if (!body.groupId) return json({ ok: false, error: 'groupId kerak' });
        const now = new Date(Date.now() + 5 * 3600_000);
        const out = await postJson(base, headers, '/attendance-get', { groupId: String(body.groupId), month: Number(body.month) || now.getUTCMonth() + 1, year: Number(body.year) || now.getUTCFullYear() });
        return json({ ok: true, data: out?.data ?? null });
      }
      if (body.action === 'leaveReasons') {
        const r = await fetch(`${base}/reasons/student-remove`, { headers });
        const j = await r.json().catch(() => ({}));
        const list = Array.isArray(j?.data) ? j.data : Array.isArray(j?.data?.data) ? j.data.data : [];
        return json({ ok: r.ok, reasons: list.map((x: any) => ({ id: String(x._id || x.id || ''), name: String(x.name || '') })).filter((x: any) => x.id) });
      }
      // 🤖 Agent yozuvlari: faqat bot (cron) — egasi ✅ bosgandan keyin; shaxsiy akkaunt bo'lsa shundan, aks holda asosiy akkauntdan
      if (AGENT_WRITE.includes(body.action)) {
        if (role !== 'cron') return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
        const req = agentWritePayload(body);
        if ('error' in req) return json({ ok: false, error: req.error });
        if (body.dry) return json({ ok: true, dry: true, path: req.path, payload: req.payload });
        let ok = false, err = '', resp: any = null;
        try { resp = await postJson(base, headers, req.path, req.payload); ok = !resp?.code || resp.code === 0; if (!ok) err = String(resp?.message || resp?.code); }
        catch (e) { err = String((e as Error).message || e).slice(0, 300); }
        await admin.from('crm_sync_log').insert({ source: 'edutizim-agent', ok, message: `${body.action} ${body.studentId || ''} ${body.groupId || ''} · ${body.by || ''}`.slice(0, 300), stats: { path: req.path, payload: req.payload, by: body.by || null, response: ok ? null : (resp || err) } });
        return json(ok ? { ok: true } : { ok: false, error: err || 'Edutizim xatosi' });
      }
      if (body.action === 'paymentDates') {
        if (role !== 'cron' && role !== 'admin') return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
        return json(await paymentDates(base, headers, body));
      }
      if (body.action === 'regPhones') return json(await regPhones(base, headers, body));
      if (body.action === 'smsMeta') return json({ ok: true, ...(await smsMeta(base, headers, !!body.raw)) });
      if (body.action === 'sendSms') {
        if (role !== 'cron' && role !== 'admin') return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
        return json(await sendSms(base, headers, body));
      }
      // 📩 Qarzdor ota-onasiga BITTA shaxsiy SMS (har biri qo'lda tasdiqlanadi; 20 soatda bir martadan ko'p emas)
      if (body.action === 'debtSms') {
        if (!['admin', 'finance'].includes(role)) return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
        const sid = String(body.studentId || ''), content = String(body.content || '').trim().slice(0, 500);
        if (!sid || content.length < 10) return json({ ok: false, error: 'O‘quvchi va matn kerak' });
        const { data: rec } = await admin.from('crm_debt_sms').select('id').eq('student_id', sid).eq('ok', true).gte('created_at', new Date(Date.now() - 20 * 3600e3).toISOString()).limit(1);
        if (rec?.length && !(role === 'admin' && body.force)) return json({ ok: false, recent: true, error: 'Bu o‘quvchiga oxirgi 20 soatda SMS yuborilgan' });
        const { data: st } = await admin.from('crm_edu_students').select('full_name,data').eq('id', sid).maybeSingle();
        const r = await sendSms(base, headers, { integrationId: body.integrationId || null, smsDeviceIds: body.smsDeviceIds, messages: [{ studentId: sid, content, to: 'parent' }], fallbackStudent: true, by: body.byName || '' });
        await admin.from('crm_debt_sms').insert({ student_id: sid, full_name: st?.full_name || null, branch_id: st?.data?._branch?.id || headers.branch || null, target: r.toStudent ? 'student' : 'parent', content, ok: !!r.ok, error: r.ok ? null : (r.errors?.[0] || 'xato'), debt: Math.round(Math.max(0, -(Number(st?.data?.balance) || 0))), by_name: body.byName || null, kind: String(body.kind || 'debt').slice(0, 20) });
        return json({ ...r, toStudent: !!r.toStudent });
      }
      if (body.action === 'comment') {
        if (role !== 'cron' && role !== 'admin') return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
        const raw = String(body.text || '').trim().slice(0, 1000);
        if (!body.studentId || !raw) return json({ ok: false, error: 'studentId va matn kerak' });
        const text = personal ? raw : `${body.prefix || ''}${raw}`.slice(0, 1000);
        const r = await postJson(base, headers, '/comment', { studentId: body.studentId, text });
        return json({ ok: !r?.code, id: r?.data?._id || null, personal, personalErr: personalErr || undefined });
      }
      if (body.action === 'kassaCancel') {
        if (role !== 'cron' && role !== 'admin') return json({ ok: false, error: 'Faqat admin' }, 403);
        return json(await kassaCancel(base, headers, body));
      }
      let userId: string | null = null;
      const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
      if (jwt) { const { data: u } = await admin.auth.getUser(jwt); userId = u?.user?.id || null; }
      if (body.action === 'pushTrial') return json({ ...(await pushTrial(base, headers, body, userId)), branch: br, personal });
      return json({ ...(await pushLeads(base, headers, body, userId)), personal });
    }
    if (!branches.length) throw new Error('Hisobga filial biriktirilmagan');

    const sRows: any[] = [];
    const gRows: any[] = [];
    const now = new Date().toISOString();
    const targets = body.branchId ? branches.filter(b => b.id === body.branchId) : branches;
    for (const br of targets) {
      const headers = { ...baseHeaders(site), Authorization: `Bearer ${auth.token}`, branch: br.id };
      const students = await fetchAll(base, '/student-list/students-pagin', headers);
      const groups = await fetchAll(base, '/group-pagin', headers).catch(() => []);
      const states = fixStates(await studentStates(base, headers, students), students, groups);
      students.forEach(s => sRows.push({
        id: String(s._id ?? s.uuid),
        full_name: nameOf(s),
        phone: phoneOf(s),
        groups: groupsOf(s),
        data: { ...s, _branch: br, ...(states ? { _state: states.get(String(s._id ?? s.uuid)) || 'other', _states: { [br.id]: states.get(String(s._id ?? s.uuid)) || 'other' } } : {}) },
        synced_at: now
      }));
      groups.forEach(g => gRows.push({ id: String(g._id), name: g.name || '', data: { ...g, _branch: br }, synced_at: now }));
    }
    // Asosiy akkaunt ko'rmaydigan filiallar — shu filialga biriktirilgan shaxsiy akkaunt (masalan moliyachi) orqali
    const extra: { token: string; br: { id: string; name: string } }[] = [];
    if (!body.branchId) {
      const seen = new Set(targets.map(b => b.id));
      const { data: accs } = await admin.from('crm_edu_accounts').select('phone,password,branches').eq('ok', true).not('branches', 'is', null);
      for (const a of accs || []) {
        const want = ((a.branches || []) as any[]).filter((b: any) => b?.id && !seen.has(String(b.id)));
        if (!want.length) continue;
        try {
          const la = await linkedLogin(base, site, a.phone, a.password);
          for (const b of (la.branches || []).map((x: any) => ({ id: String(x._id), name: x.name })).filter((x: any) => want.some((w: any) => String(w.id) === x.id) && !seen.has(x.id))) {
            seen.add(b.id);
            const headers = { ...baseHeaders(site), Authorization: `Bearer ${la.token}`, branch: b.id };
            const students = await fetchAll(base, '/student-list/students-pagin', headers);
            const groups = await fetchAll(base, '/group-pagin', headers).catch(() => []);
            const states = fixStates(await studentStates(base, headers, students), students, groups);
            students.forEach(st => sRows.push({ id: String(st._id ?? st.uuid), full_name: nameOf(st), phone: phoneOf(st), groups: groupsOf(st), data: { ...st, _branch: b, ...(states ? { _state: states.get(String(st._id ?? st.uuid)) || 'other', _states: { [b.id]: states.get(String(st._id ?? st.uuid)) || 'other' } } : {}) }, synced_at: now }));
            groups.forEach(g => gRows.push({ id: String(g._id), name: g.name || '', data: { ...g, _branch: b }, synced_at: now }));
            extra.push({ token: la.token, br: b });
          }
        } catch (e) { console.error('extra branch sync', String((e as Error).message || e)); }
      }
    }
    // Ikkala filialda bor o'quvchi — bitta yozuv, holati har filial uchun alohida (_states); asosiy filial — aktiv bo'lgani
    { const byId = new Map<string, any>();
      for (const r of sRows) {
        const ex = byId.get(r.id);
        if (!ex) { byId.set(r.id, r); continue; }
        const states = { ...(ex.data._states || {}), ...(r.data._states || {}) };
        const keep = r.data._state === 'active' && ex.data._state !== 'active' ? r : ex;
        const anyState = Object.values(states).includes('active') ? 'active' : Object.values(states).includes('new') ? 'new' : keep.data._state;
        byId.set(r.id, { ...keep, data: { ...keep.data, _states: states, _state: anyState } });
      }
      sRows.length = 0; sRows.push(...byId.values()); }
    for (let i = 0; i < sRows.length; i += 500) {
      const { error } = await admin.from('crm_edu_students').upsert(sRows.slice(i, i + 500));
      if (error) throw error;
    }
    for (let i = 0; i < gRows.length; i += 500) {
      const { error } = await admin.from('crm_edu_groups').upsert(gRows.slice(i, i + 500));
      if (error) throw error;
    }
    // 🤝 Muddati o'tgan va'dalar → buzildi (to'langanlarini trigger allaqachon yopgan)
    await admin.rpc('crm_edu_promises_overdue').then(() => {}, () => {});
    // 🎯 Kunlik qarz surati (KPI: kechikkan / og'ir qarzdorlar)
    await admin.rpc('crm_debt_snapshot').then(() => {}, () => {});
    let payPlan: number | string = 0;
    // Har bir filial uchun (ikkinchi filial biriktirilsa — u ham)
    try {
      const jobs = [...targets.map(b => ({ token: auth.token, br: b })), ...extra];
      let n = 0; const stamp = new Date().toISOString();
      for (let i = 0; i < jobs.length; i++) n += Number(await savePayPlan(base, { ...baseHeaders(site), Authorization: `Bearer ${jobs[i].token}`, branch: jobs[i].br.id }, stamp, i === jobs.length - 1)) || 0;
      payPlan = n;
    } catch (e) { payPlan = String((e as Error).message || e).slice(0, 120); }
    const stats = { students: sRows.length, groups: gRows.length, payPlan, branches: [...targets.map(b => b.name), ...extra.map(x => x.br.name)], ms: Date.now() - started, by: role };
    await admin.from('crm_sync_log').insert({ source: 'edutizim', ok: true, message: `${sRows.length} o‘quvchi, ${gRows.length} guruh (${stats.branches.join(', ')})`, stats });
    return json({ ok: true, ...stats });
  } catch (e) {
    const message = String((e as Error).message || e);
    // Token eskirgan/bekor qilingan bo'lsa — kesh tozalanadi, keyingi so'rov qayta kiradi
    if (/\b401\b|sessiya/i.test(message)) await admin.from('crm_secrets').delete().like('key', 'eduTok:%');
    await admin.from('crm_sync_log').insert({ source: 'edutizim', ok: false, message });
    return json({ ok: false, error: message });
  }
});
