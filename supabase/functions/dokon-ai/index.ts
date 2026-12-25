// Do'kon.uz: rasmdan tovarni tanish (Claude vision).
// Maxfiy kalit: DOKON_AI_KEY (edge function secret) — kodga yozilmaydi. Model: DOKON_AI_MODEL (ixtiyoriy).
// Himoya: faqat ro'yxatdan o'tgan do'kon (id + qurilma kaliti), kuniga DOKON_AI_LIMIT (60) ta so'rov.
import { admin, sha256Hex } from './common.ts';

const KEY = Deno.env.get('DOKON_AI_KEY') || '';
const MODEL = Deno.env.get('DOKON_AI_MODEL') || 'claude-haiku-5-5';
const LIMIT = parseInt(Deno.env.get('DOKON_AI_LIMIT') || '60') || 60;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, authorization, apikey', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });
// deno-lint-ignore no-explicit-any
type A = any;

const SYSTEM = `Sen do‘kon uchun tovarni rasmdan taniysan. Rasmda ko‘ringan SOTILADIGAN tovar(lar)ni aniqla (eng ko‘pi bilan 8 ta; javondagi bir xil tovarlar bitta). Faqat JSON qaytar, boshqa matn yo‘q:
{"items":[{"name":"...","category":"...","unit":"dona","emoji":"🍞","barcode":"","note":"","confidence":0.0}]}
Qoidalar:
- name: o‘zbek lotin yozuvida, brend + tur + hajm/og‘irlik (masalan "Coca-Cola 1.5 l", "Non (patir)", "Daftar 48 varaq").
- category: qisqa toifa (masalan "Ichimlik", "Sut mahsuloti", "Daftar", "Badiiy kitob").
- unit: faqat dona | kg | l | m | pachka | quti.
- emoji: tovarga mos 1 ta emoji.
- barcode: faqat rasmda aniq o‘qiladigan raqamlar (8-14 xona), bo‘lmasa "".
- note: muallif, brend yoki muhim izoh, bo‘lmasa "".
- confidence: 0 dan 1 gacha.
- Narx taxmin qilma. Aniq bo‘lmagan narsani to‘qima. Tovar ko‘rinmasa {"items":[]}.`;

const clean = (s: unknown, n: number) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return out({ ok: false, error: 'method' }, 405);
  if (!KEY) return out({ ok: false, error: 'ai_not_configured' }, 503);
  const b: A = await req.json().catch(() => null);
  if (!b || !b.id || !b.secret || !b.image) return out({ ok: false, error: 'bad_request' }, 400);
  const mime = ['image/jpeg', 'image/png', 'image/webp'].includes(b.mime) ? b.mime : 'image/jpeg';
  const img = String(b.image);
  if (img.length > 4_500_000) return out({ ok: false, error: 'too_big' }, 413);

  const { data: shop } = await admin.from('dokon_shops').select('id,secret_hash').eq('id', b.id).maybeSingle();
  if (!shop || (shop as A).secret_hash !== await sha256Hex(String(b.secret))) return out({ ok: false, error: 'auth' }, 401);
  const { data: hit } = await admin.rpc('dokon_ai_hit', { p_shop: (shop as A).id, p_limit: LIMIT });
  if (hit === -1) return out({ ok: false, error: 'limit', limit: LIMIT }, 429);

  const hint = b.store ? `\nDo‘kon turi: ${clean(b.store, 40)}.` : '';
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL, max_tokens: 900, system: SYSTEM + hint,
      messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: mime, data: img } }, { type: 'text', text: 'Rasmdagi tovarlarni JSON qilib ber.' }] }]
    })
  }).catch(() => null);
  if (!r) return out({ ok: false, error: 'upstream' }, 502);
  const j: A = await r.json().catch(() => null);
  if (!r.ok || !j) { console.error('dokon-ai upstream', r.status, JSON.stringify(j)?.slice(0, 300)); return out({ ok: false, error: 'upstream', status: r.status }, 502); }
  const text = (j.content || []).map((c: A) => c.text || '').join('');
  let items: A[] = [];
  try { const m = /\{[\s\S]*\}/.exec(text); items = JSON.parse(m ? m[0] : '{}').items || []; } catch { items = []; }
  items = items.slice(0, 8).map((x: A) => {
    const bc = String(x.barcode ?? '').replace(/\D/g, '');
    const unit = ['dona', 'kg', 'l', 'm', 'pachka', 'quti'].includes(x.unit) ? x.unit : 'dona';
    return { name: clean(x.name, 80), category: clean(x.category, 40), unit, emoji: clean(x.emoji, 8), barcode: bc.length >= 8 && bc.length <= 14 ? bc : '', note: clean(x.note, 80), confidence: Math.max(0, Math.min(1, +x.confidence || 0)) };
  }).filter((x: A) => x.name);
  return out({ ok: true, items, left: LIMIT - (hit as number) });
});
