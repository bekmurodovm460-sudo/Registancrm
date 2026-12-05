// 🤖 Print-bot AI: oddiy gapni tushunish, material yozish, faylni tekshirish (Claude)
import Anthropic from 'npm:@anthropic-ai/sdk@1.9.0';
import { getSecret } from './common.ts';
import type { Material } from './printpdf.ts';

const MODEL = 'claude-opus-5-5';
let client: Anthropic | null = null, clientKey = '';
async function ai() {
  const key = await getSecret('anthropic_api_key');
  if (!key) throw new Error('AI kaliti sozlanmagan');
  if (!client || key !== clientKey) { client = new Anthropic({ apiKey: key }); clientKey = key; }
  return client;
}

// Strukturali JSON javob (output_config.format); thinking Opus 5.5'da doim yoqiq
async function structured<T>(system: string, content: any, schema: Record<string, unknown>, effort: 'low' | 'medium' | 'high', maxTokens = 4000): Promise<T> {
  const c = await ai();
  const res = await c.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content }],
    output_config: { effort, format: { type: 'json_schema', schema } },
  } as any);
  if (res.stop_reason === 'refusal') throw new Error('AI so‘rovni rad etdi');
  if (res.stop_reason === 'max_tokens') throw new Error('AI javobi juda uzun bo‘lib ketdi');
  const txt = (res.content as any[]).filter(b => b.type === 'text').map(b => b.text).join('');
  return JSON.parse(txt) as T;
}

const TRI = { type: 'string', enum: ['yes', 'no', 'unknown'] };
const BASE_RULES = 'Sen Registan LC o‘quv markazining chop etish (print) botidagi yordamchisan. Foydalanuvchilar — ustozlar. Doim o‘zbek tilida (lotin), qisqa va samimiy javob ber. Telegram HTML ishlatma, oddiy matn yoz.';

export type Intent = {
  action: 'make_material' | 'print_text' | 'status' | 'chat';
  reply: string;
  copies: number;
  duplex: 'yes' | 'no' | 'unknown';
  color: 'yes' | 'no' | 'unknown';
  material_request: string;
  print_title: string;
  print_body: string;
};
const INTENT_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['action', 'reply', 'copies', 'duplex', 'color', 'material_request', 'print_title', 'print_body'],
  properties: {
    action: { type: 'string', enum: ['make_material', 'print_text', 'status', 'chat'] },
    reply: { type: 'string' },
    copies: { type: 'integer' },
    duplex: TRI, color: TRI,
    material_request: { type: 'string' },
    print_title: { type: 'string' },
    print_body: { type: 'string' },
  },
};
export async function understand(text: string, teacher: string): Promise<Intent> {
  return await structured<Intent>(
    `${BASE_RULES}
Foydalanuvchi xabarini tahlil qil va bitta harakatni tanla:
- make_material — test, misollar, mashq varag‘i, diktant, nazorat ishi, kartochka va h.k. TAYYORLASH so‘ralsa. material_request ga to‘liq topshiriqni yoz (fan, sinf, mavzu, savollar soni, turi, variantlar, til, qiyinlik — aytilganlarini).
- print_text — foydalanuvchi o‘zi yozgan tayyor matnni qog‘ozga chiqarishni so‘rasa. print_title (qisqa sarlavha) va print_body (matnning o‘zi, o‘zgartirmasdan) ni to‘ldir.
- status — so‘rovlari, navbat, printer holati haqida so‘rasa.
- chat — salomlashish, savol, tushunarsiz xabar. reply da qisqa javob ber va nimalar qila olishingni eslat: fayl yuborsa chop etasan, "5-sinfga kasrlardan 20 ta misol" desa varaq tayyorlaysan.
copies — aytilgan nusxa soni (aytilmagan bo‘lsa 0). duplex — "ikki tomonlama/orqa-oldi" bo‘lsa yes, "bir tomonlama" bo‘lsa no, aks holda unknown. color — "rangli" yes, "oq-qora" no, aks holda unknown.
reply — foydalanuvchiga 1-2 gaplik javob (masalan: "Tayyorlayapman…"). Foydalanuvchi: ${teacher || 'ustoz'}.`,
    String(text).slice(0, 4000), INTENT_SCHEMA, 'low', 3000);
}

const MATERIAL_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['title', 'subtitle', 'instructions', 'sections', 'answer_key', 'name_line'],
  properties: {
    title: { type: 'string' }, subtitle: { type: 'string' }, instructions: { type: 'string' },
    answer_key: { type: 'boolean' }, name_line: { type: 'boolean' },
    sections: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['heading', 'items'],
        properties: {
          heading: { type: 'string' },
          items: {
            type: 'array',
            items: { type: 'object', additionalProperties: false, required: ['q', 'options', 'answer'], properties: { q: { type: 'string' }, options: { type: 'array', items: { type: 'string' } }, answer: { type: 'string' } } },
          },
        },
      },
    },
  },
};
export async function writeMaterial(request: string, feedback = '', previous?: Material): Promise<Material> {
  const content = previous
    ? `Avvalgi variant:\n${JSON.stringify(previous).slice(0, 12000)}\n\nUstozning izohi (shunga ko‘ra qayta yoz): ${feedback}\n\nAsl topshiriq: ${request}`
    : `Topshiriq: ${request}`;
  return await structured<Material>(
    `${BASE_RULES}
Sen tajribali metodist-ustozsan. Topshiriq bo‘yicha qog‘ozga chop etiladigan o‘quv materiali tayyorla.
Qoidalar:
- Mazmun sinf darajasiga mos, xatosiz va aniq bo‘lsin. Matematikada hisob-kitoblarni tekshir, javoblar to‘g‘ri bo‘lsin.
- Til: topshiriqda boshqa til aytilmasa — o‘zbek (lotin). Ingliz yoki rus tili darsi uchun savollar o‘sha tilda bo‘lishi mumkin.
- Test savollarida options ga 3-4 variant yoz (harfsiz, faqat matn), answer ga to‘g‘ri variant harfi va matnini yoz (masalan "B) 3/4"). Ochiq savollarda options bo‘sh massiv, answer — qisqa to‘g‘ri javob.
- Variantlar so‘ralsa, har variant alohida section ("1-variant", "2-variant"). Bo‘lmasa bitta section, heading bo‘sh bo‘lishi mumkin.
- Savollar sonini topshiriqdagidek qil (aytilmagan bo‘lsa 10 ta). Ko‘pi bilan 60 ta.
- title qisqa (masalan "Kasrlarni qo‘shish"), subtitle: fan va sinf (masalan "Matematika · 5-sinf"), instructions: o‘quvchiga 1 gaplik ko‘rsatma.
- answer_key: javoblar kaliti alohida kerakmi (test va misollarda doim true). name_line: o‘quvchi ism-sinf qatori (odatda true).
- Formulalarni oddiy matnda yoz: 3/4, x², √16, 2·3. Rasm chizish kerak bo‘lgan savollar berma.`,
    content, MATERIAL_SCHEMA, 'medium', 16000);
}

export type FileCheck = { summary: string; readable: boolean; issues: string[]; title: string; copies: number; duplex: 'yes' | 'no' | 'unknown'; color: 'yes' | 'no' | 'unknown' };
const CHECK_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['summary', 'readable', 'issues', 'title', 'copies', 'duplex', 'color'],
  properties: { summary: { type: 'string' }, readable: { type: 'boolean' }, issues: { type: 'array', items: { type: 'string' } }, title: { type: 'string' }, copies: { type: 'integer' }, duplex: TRI, color: TRI },
};
export async function checkFile(bytes: Uint8Array | null, mime: string, caption: string, fileName: string, pages: number | null): Promise<FileCheck> {
  const parts: any[] = [];
  if (bytes) {
    const data = b64(bytes);
    parts.push(mime === 'application/pdf'
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }
      : { type: 'image', source: { type: 'base64', media_type: mime, data } });
  }
  parts.push({ type: 'text', text: `Fayl: ${fileName || 'nomsiz'}${pages ? ` · ${pages} sahifa` : ''}\nUstoz izohi: ${caption || '(yo‘q)'}` });
  return await structured<FileCheck>(
    `${BASE_RULES}
Ustoz chop etish uchun fayl yubordi. Chop etishdan oldin tekshir:
- summary: fayl nima ekanini 1 gapda yoz (masalan "5-sinf matematika testi, 20 ta savol").
- readable: matn o‘qiladimi (rasm xira, qiyshiq, juda qorong‘i, kesilgan emasmi). Fayl ko‘rsatilmagan bo‘lsa true.
- issues: chop etishga xalaqit beradigan muammolar (bo‘sh sahifalar, xiralik, qirqilgan chetlar, juda mayda shrift). Yo‘q bo‘lsa bo‘sh massiv.
- title: qisqa nom (3-5 so‘z).
- copies/duplex/color — faqat ustoz izohidan (nusxa aytilmagan bo‘lsa 0; ikki tomonlama — yes; rangli — yes; aytilmagan — unknown).`,
    parts, CHECK_SCHEMA, 'low', 3000);
}

function b64(bytes: Uint8Array) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
