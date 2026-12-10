// 🤖 Call CRM: qo'ng'iroq yozuvini AI (Gemini) tahlil qiladi — matn, baho, xatolar, maslahatlar
// POST { logId, script? } — skript bo'yicha 7 band (checklist) ham baholanadi → crm_call_log.qc
// POST { logId } — admin yoki operator (o'z yozuvini) chaqiradi; natija crm_call_log.ai ga yoziladi
import { admin, cors, getSecret, json } from '../_shared/common.ts';

const MODELS = ['gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-3.5-flash-lite'];
const TAGS = ['salomlashmadi', 'o‘zini tanishtirmadi', 'ehtiyojni so‘ramadi', 'e’tirozga javob bermadi', 'sinov darsini taklif qilmadi', 'keyingi qadamni kelishmadi', 'juda tez gapirdi', 'ko‘p gapirdi, tinglamadi', 'noto‘g‘ri ma’lumot berdi', 'qo‘pol yoki sovuq ohang', 'narxni erta aytdi', 'xayrlashmadi'];

const QC_KEYS = ['greet', 'reason', 'perks', 'voucher', 'need', 'trial', 'close'];
const QC_DEF: Record<string, string> = {
  greet: 'Registon o‘quv markazini va o‘zini tanishtirdi',
  reason: 'Maktabdagi test va o‘quvchining natijasini (ballini) aytdi',
  perks: 'Markaz qulayliklarini aytdi (3+3 dars, 2 ustoz, kitoblar, Kids Mock, menejer, ota-onalar guruhi, eventlar — kamida 3 tasi)',
  voucher: 'Narx va voucherni aniq raqam bilan aytdi (to‘liq narx → 2 oy chegirmali narx)',
  need: 'Ehtiyojni so‘radi (qaysi fan, qulay vaqt)',
  trial: 'Sinov darsiga yoki qayta qo‘ng‘iroqqa aniq kun va soat kelishdi',
  close: 'E’tirozga javob berdi va xayrlashuvda keyingi qadamni takrorladi'
};

const SCHEMA = {
  type: 'object',
  properties: {
    transcript: { type: 'string', description: 'Suhbat matni, "Operator:" va "Mijoz:" qatorlari bilan (lotin o‘zbek)' },
    score: { type: 'integer', description: '0–100: operator ishining sifati' },
    summary: { type: 'string', description: '1–2 gapda suhbat mazmuni' },
    result: { type: 'string', description: 'Natija: sinovga yozildi / o‘ylab ko‘radi / rad etdi / javob bermadi / boshqa' },
    good: { type: 'array', items: { type: 'string' }, description: 'Operator yaxshi qilgan narsalar (2–4 ta)' },
    mistakes: { type: 'array', items: { type: 'object', properties: { what: { type: 'string' }, better: { type: 'string', description: 'Aynan qanday deyish kerak edi (namuna gap)' } }, required: ['what', 'better'] } },
    tags: { type: 'array', items: { type: 'string', enum: TAGS } },
    objections: { type: 'array', items: { type: 'object', properties: { said: { type: 'string' }, answer: { type: 'string', description: 'Tavsiya etilgan javob' } }, required: ['said', 'answer'] } },
    tip: { type: 'string', description: 'Keyingi qo‘ng‘iroq uchun bitta eng muhim maslahat' },
    checklist: { type: 'object', description: 'Skript bandlari: operator shu bandni aytdi/bajardimi (true/false)', properties: Object.fromEntries(QC_KEYS.map(k => [k, { type: 'boolean' }])), required: QC_KEYS },
    checklist_why: { type: 'object', description: 'Har band uchun 1 qisqa izoh: nima dedi yoki nima yetishmadi', properties: Object.fromEntries(QC_KEYS.map(k => [k, { type: 'string' }])), required: QC_KEYS }
  },
  required: ['transcript', 'score', 'summary', 'result', 'good', 'mistakes', 'tags', 'objections', 'tip', 'checklist', 'checklist_why']
};

const PROMPT = `Sen Registon o‘quv markazining sotuv bo‘limi murabbiyisan. Quyidagi audio — operatorning maktab o‘quvchisi yoki ota-onasiga qilgan qo‘ng‘irog‘i (markazga sinov darsiga taklif qilish). Audio operator mikrofonidan yozilgan: mijoz ovozi past yoki eshitilmasligi mumkin — shunda faqat operator gaplari bo‘yicha xulosa qil va buni summary'da ayt.
Vazifa: suhbatni o‘zbek tilida (lotin) matnga o‘gir, operator ishini 0–100 baholab, xatolarni aniq va xushmuomala ko‘rsat. Har bir xato uchun "aynan nima deyish kerak edi" degan tayyor namuna gap ber. Mijoz e’tirozlariga tayyor javoblar yoz.
Baholash: salomlashish va tanishtirish, ehtiyojni aniqlash (sinf, fan, maqsad), markaz afzalliklarini aytish, e’tirozlar bilan ishlash, sinov darsiga aniq vaqt bilan yozish, keyingi qadamni kelishish, ohang. Haddan tashqari qattiq bo‘lma, motivatsiya ber.`;

async function gemini(body: unknown) {
  const key = await getSecret('gemini_api_key');
  if (!key) throw new Error('Gemini kaliti sozlanmagan (CRM → Sozlamalar)');
  let last = '';
  for (const m of MODELS) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, signal: AbortSignal.timeout(90_000), body: JSON.stringify(body) }).catch(e => ({ ok: false, status: 0, json: async () => ({ error: String(e) }) }) as any);
    const j: any = await r.json().catch(() => ({}));
    if (r.ok) return j;
    last = `${m} ${r.status}: ${JSON.stringify(j).slice(0, 160)}`;
    if (![0, 404, 429, 500, 503, 504].includes(r.status)) break;
  }
  throw new Error('AI xatosi: ' + last);
}

function scriptText(sc: any) {
  let t = '\n\nOPERATOR SKRIPTI (asosiy baho shu skript bo‘yicha). checklist maydonida har bandni faqat audioda haqiqatan aytilgan/bajarilgan bo‘lsa true qil; so‘zma-so‘z bo‘lishi shart emas, mazmuni yetarli:\n';
  t += QC_KEYS.map((k, i) => `${i + 1}. ${k}: ${QC_DEF[k]}`).join('\n');
  if (sc && typeof sc === 'object') {
    const steps = Array.isArray(sc.steps) ? sc.steps.slice(0, 10) : [];
    if (steps.length) t += '\n\nSkript matni:\n' + steps.map((s: any) => `- [${String(s.k || '').slice(0, 20)}] ${String(s.title || '').slice(0, 60)}: ${String(s.text || '').slice(0, 400)}`).join('\n');
    if (Array.isArray(sc.perks)) t += '\nQulayliklar: ' + sc.perks.slice(0, 12).map((x: any) => String(x).slice(0, 120)).join('; ');
    if (sc.price) t += `\nNarx: oyiga ${Number(sc.price)} so‘m; voucher: ${Number(sc.months) || 2} oy har oy ${Number(sc.disc) || 0} so‘m chegirma → ${Number(sc.newPrice) || 0} so‘m.`;
  }
  return t.slice(0, 6000);
}

// Globus ↔ Imperial statistikasi bo'yicha AI maslahat (faqat umumiy raqamlar, o'quvchi ma'lumoti yuborilmaydi); 3 soat kesh
async function advise(kind: 'fin' | 'call', force: boolean) {
  const key = 'brAdvice:' + kind;
  const { data: c } = await admin.from('crm_settings').select('value').eq('key', key).maybeSingle();
  if (!force && c?.value?.at && Date.now() - Date.parse(c.value.at) < 3 * 3600_000) return { ok: true, ...c.value, cached: true };
  const { data: st, error } = await admin.rpc('crm_branch_compare', { p_from: '2026-11-18' });
  if (error || !st?.branches) return { ok: false, error: 'Statistika o‘qilmadi' };
  const g = st.branches['668bda61c41ca0f9aa5e4b72'], im = st.branches['62e3d02744add00a582f1c27'];
  if (!g || !im) return { ok: false, error: 'Filial statistikasi yo‘q' };
  const line = (n: string, b: any) => `${n}: faol ${b.active} (yangi ${b.new}), qarzdor ${b.debtors} (${(b.debtors / Math.max(1, b.active) * 100).toFixed(1)}%), jami qarz ${b.debt} so‘m, 18-noyabrdan beri qo‘shilgan ${b.joined}, ketgan ${b.left}, shu oy to‘lagan ${b.paidMonth}, bugun to‘lagan ${b.paidToday}`;
  const focus = kind === 'fin'
    ? 'Sen o‘quv markazi MOLIYA bo‘limi (qarz undirish) uchun maslahatchisan. Maqsad: 20-dekabrgacha qarzdorlik 90% yopilsin va qarzdorlar foizi Imperialdan past bo‘lsin.'
    : 'Sen o‘quv markazi CALL-markazi (lidlarga qo‘ng‘iroq, sinov darsiga yozish, o‘qishga yozish) uchun maslahatchisan. Maqsad: 18-dekabrgacha +50 o‘quvchi va o‘sish foizi bo‘yicha Imperialdan o‘zib ketish.';
  const prompt = `${focus}\nBiz — Globus filiali. Imperial — taqqoslash uchun boshqa filial.\n${line('Globus', g)}\n${line('Imperial', im)}\nBugun: ${new Date().toISOString().slice(0, 10)}.\nO‘zbek tilida (lotin), aniq raqamlarga tayanib javob ber. 1 jumlali xulosa (summary) va 4–5 ta aniq, bugun bajarsa bo‘ladigan amaliy tavsiya (tips) ber; har tavsiya 1–2 jumla, raqamli maqsad bilan. Umumiy gaplar emas.`;
  const j = await gemini({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.5, responseMimeType: 'application/json', responseJsonSchema: { type: 'object', properties: { summary: { type: 'string' }, tips: { type: 'array', items: { type: 'string' } } }, required: ['summary', 'tips'] } }
  });
  const text = (j.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || '').join('');
  let r: any; try { r = JSON.parse(text); } catch { return { ok: false, error: 'AI javobini o‘qib bo‘lmadi' }; }
  const value = { summary: String(r.summary || '').slice(0, 400), tips: (Array.isArray(r.tips) ? r.tips : []).slice(0, 6).map((x: any) => String(x).slice(0, 400)), at: new Date().toISOString() };
  await admin.from('crm_settings').upsert({ key, value });
  return { ok: true, ...value };
}

function b64(buf: ArrayBuffer) {
  const u = new Uint8Array(buf); let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
    const { data: u } = await admin.auth.getUser(jwt);
    if (!u?.user) return json({ ok: false, error: 'Kirish kerak' }, 401);
    const { data: prof } = await admin.from('crm_profiles').select('role,full_name').eq('id', u.user.id).maybeSingle();
    const reqBody: any = await req.json().catch(() => ({}));
    if (reqBody.action === 'advise') {
      if (!prof || !['admin', 'operator', 'finance'].includes(prof.role)) return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
      return json(await advise(reqBody.kind === 'fin' ? 'fin' : 'call', !!reqBody.force && prof.role === 'admin'));
    }
    if (!prof || !['admin', 'operator'].includes(prof.role)) return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
    const { logId, force, script } = reqBody;
    const { data: log } = await admin.from('crm_call_log').select('*').eq('id', logId).maybeSingle();
    if (!log) return json({ ok: false, error: 'Yozuv topilmadi' });
    if (prof.role === 'operator' && log.user_id !== u.user.id && log.op !== prof.full_name) return json({ ok: false, error: 'Faqat o‘z qo‘ng‘irog‘ingiz' }, 403);
    if (!log.audio) return json({ ok: false, error: 'Bu qo‘ng‘iroqda ovoz yozuvi yo‘q' });
    if (log.ai && !force && (log.ai.checklist || !script)) return json({ ok: true, ai: log.ai, qc: log.qc, cached: true });
    const { data: file, error } = await admin.storage.from('call-recordings').download(log.audio);
    if (error || !file) return json({ ok: false, error: 'Audio o‘qilmadi' });
    const buf = await file.arrayBuffer();
    if (buf.byteLength < 2000) return json({ ok: false, error: 'Yozuv juda qisqa' });
    const mime = (file.type || 'audio/webm').split(';')[0];
    const j = await gemini({
      contents: [{ role: 'user', parts: [{ text: PROMPT + scriptText(script) + `\nOperator: ${log.op}. Operator belgilagan natija: ${log.k}. Izoh: ${log.note || '—'}.` }, { inline_data: { mime_type: mime, data: b64(buf) } }] }],
      generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseJsonSchema: SCHEMA }
    });
    const text = (j.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || '').join('');
    let ai: any;
    try { ai = JSON.parse(text); } catch { return json({ ok: false, error: 'AI javobini o‘qib bo‘lmadi' }); }
    ai.score = Math.max(0, Math.min(100, Number(ai.score) || 0));
    ai.at = new Date().toISOString();
    let qc: any = null;
    if (ai.checklist && typeof ai.checklist === 'object' && !['noans', 'bad'].includes(log.k)) {
      const yes = QC_KEYS.filter(k => ai.checklist[k] === true);
      qc = { talk: true, score: yes.length, total: QC_KEYS.length, yes, no: QC_KEYS.filter(k => !yes.includes(k)), by: 'ai' };
    }
    await admin.from('crm_call_log').update(qc ? { ai, qc } : { ai }).eq('id', logId);
    return json({ ok: true, ai, qc });
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message || e) }, 500);
  }
});
