// =========================================================
// Telegram Mini App initData tekshiruvi (edu-app va edu-bot uchun umumiy)
// HMAC-SHA256: secret = HMAC("WebAppData", botToken); hash = HMAC(secret, data_check_string)
// auth_date 24 soatdan eski bo'lsa — rad etiladi
// =========================================================
const enc = new TextEncoder();
async function hmac(key: Uint8Array, msg: string) {
  const k = await crypto.subtle.importKey('raw', new Uint8Array(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, '0')).join('');

/** Imzo to'g'ri va yangi bo'lsa — Telegram foydalanuvchisi ({ id, first_name, … }), aks holda null */
export async function verifyInitData(initData: string, token: string, maxAgeSec = 86400): Promise<any | null> {
  if (!initData || !token) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const dcs = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = await hmac(enc.encode('WebAppData'), token);
  if (hex(await hmac(secret, dcs)) !== hash) return null;
  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Date.now() / 1000 - authDate > maxAgeSec) return null;
  try { return JSON.parse(params.get('user') || 'null'); } catch { return null; }
}
