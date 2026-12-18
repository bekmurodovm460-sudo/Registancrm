// =========================================================
//  ☁️ Cloudflare R2 (S3-mos ombor): katta audio fayllar uchun.
//  Trafik tekin — kitobxonlar audioni to'g'ridan R2'dan (imzolangan havola) eshitadi.
// =========================================================
import { AwsClient } from 'npm:aws4fetch@1.0.20';
import { getSecret, SUPABASE_URL } from './common.ts';

export type R2 = { aws: AwsClient; base: string; bucket: string };
let R2C: { at: number; v: R2 | null } | null = null;

export async function r2(): Promise<R2 | null> {
  if (R2C && Date.now() - R2C.at < 30_000) return R2C.v;
  const [acc, kid, sec, bucket] = await Promise.all(['r2_account_id', 'r2_access_key_id', 'r2_secret_access_key', 'r2_bucket'].map(getSecret));
  const v = acc && kid && sec && bucket
    ? { aws: new AwsClient({ accessKeyId: kid, secretAccessKey: sec, service: 's3', region: 'auto' }), base: `https://${acc.trim()}.r2.cloudflarestorage.com/${encodeURIComponent(bucket.trim())}`, bucket: bucket.trim() }
    : null;
  R2C = { at: Date.now(), v };
  return v;
}
// aws4fetch tiplari Deno'ning RequestInit'iga mos emas — init'ni to'g'ridan uzatamiz
const af = (c: R2, url: string, init: Record<string, unknown>) => c.aws.fetch(url, init as never);
const keyUrl = (c: R2, key: string) => `${c.base}/${key.split('/').map(encodeURIComponent).join('/')}`;

/** Vaqtinchalik o'qish havolasi (Range qo'llab-quvvatlanadi — pleyer istalgan joyga o'tadi) */
export async function r2Url(c: R2, key: string, sec = 6 * 3600) {
  const u = new URL(keyUrl(c, key));
  u.searchParams.set('X-Amz-Expires', String(sec));
  const r = await c.aws.sign(u.toString(), { method: 'GET', aws: { signQuery: true, allHeaders: true } } as never);
  return r.url;
}

async function call(c: R2, url: string, init: RequestInit & { headers?: Record<string, string> }) {
  const res = await af(c, url, { ...init, headers: { 'x-amz-content-sha256': 'UNSIGNED-PAYLOAD', ...(init.headers || {}) } });
  if (!res.ok) throw new Error(`R2 ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}
export async function r2Put(c: R2, key: string, body: Uint8Array, type = 'application/octet-stream') {
  await call(c, keyUrl(c, key), { method: 'PUT', body, headers: { 'Content-Type': type } });
}
export async function r2Delete(c: R2, key: string) {
  await af(c, keyUrl(c, key), { method: 'DELETE' }).catch(() => null);
}
// --- Ko'p bo'lakli yuklash (katta fayl bo'laklab, uzilsa davom ettiriladi) ---
export async function mpStart(c: R2, key: string, type: string) {
  const res = await call(c, keyUrl(c, key) + '?uploads', { method: 'POST', headers: { 'Content-Type': type } });
  const id = (await res.text()).match(/<UploadId>([^<]+)<\/UploadId>/)?.[1];
  if (!id) throw new Error('R2: UploadId olinmadi');
  return id;
}
export async function mpPart(c: R2, key: string, uploadId: string, n: number, body: Uint8Array) {
  const res = await call(c, `${keyUrl(c, key)}?partNumber=${n}&uploadId=${encodeURIComponent(uploadId)}`, { method: 'PUT', body });
  return (res.headers.get('etag') || '').replace(/"/g, '');
}
export async function mpDone(c: R2, key: string, uploadId: string, etags: string[]) {
  const xml = `<CompleteMultipartUpload>${etags.map((e, i) => `<Part><PartNumber>${i + 1}</PartNumber><ETag>"${e}"</ETag></Part>`).join('')}</CompleteMultipartUpload>`;
  await call(c, `${keyUrl(c, key)}?uploadId=${encodeURIComponent(uploadId)}`, { method: 'POST', body: xml, headers: { 'Content-Type': 'application/xml' } });
}
export async function mpAbort(c: R2, key: string, uploadId: string) {
  await af(c, `${keyUrl(c, key)}?uploadId=${encodeURIComponent(uploadId)}`, { method: 'DELETE' }).catch(() => null);
}

/** Ko'chirish navbatini fonda ishga tushirish (javobni kutmaymiz) */
export function kickAudioSync(part?: number) {
  const p = fetch(`${SUPABASE_URL}/functions/v1/ka-audio-sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` },
    body: JSON.stringify({ action: 'run', ...(part ? { part } : {}) })
  }).then(r => r.body?.cancel()).catch(e => console.error('kick sync', e));
  // deno-lint-ignore no-explicit-any
  try { (globalThis as any).EdgeRuntime?.waitUntil(p); } catch (_) { /* */ }
  return p;
}
