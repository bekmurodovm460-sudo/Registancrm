// TP-Link EX/XC oilasi (masalan XC220-G3v) — veb boshqaruv protokoli (/cgi_gdpr).
// Ochiq `tplinkrouterc6u` kutubxonasidagi TPLinkEXClient / TPLinkEXClientGCM oqimining Deno porti:
//  1) POST /cgi/getGDPRParm → RSA ochiq kaliti (nn, ee) va seq
//  2) login: AES (CBC yoki GCM) bilan shifrlangan JSON + raw RSA imzo (key, iv, md5(user+pass), seq+len)
//  3) GET / → var token="…" (keyingi so'rovlarda TokenID sarlavhasi + JSESSIONID cookie)
//  4) amallar: {"data":{stack,pstack,attrs},"operation":"gl|go|so|op|cgi","oid":"DEV2_…"} → shifrlangan JSON javob
import { createHash } from 'node:crypto';

export type TpMode = 'cbc' | 'gcm';
export type TpAct = { op: 'gl' | 'go' | 'so' | 'op' | 'cgi'; oid: string; stack?: string; pstack?: string; attrs?: string[] | Record<string, string> };
export class TpAuthError extends Error { constructor(m: string, public code = 0) { super(m); } }
export class TpCryptoError extends Error {}

export const TP_RET_OK = 0, TP_ERR_PWD = 71233, TP_ERR_BAD = 71234;
const Z = '0,0,0,0,0,0';
const te = new TextEncoder(), td = new TextDecoder();
export const b64e = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
export const b64d = (s: string) => Uint8Array.from(atob(s.trim()), c => c.charCodeAt(0));
const digits = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => String(x % 10)).join('');

export function modPow(b: bigint, e: bigint, m: bigint): bigint {
  let r = 1n; b %= m;
  while (e > 0n) { if (e & 1n) r = r * b % m; e >>= 1n; b = b * b % m; }
  return r;
}
// Raw (padding'siz) RSA: matn modul uzunligidagi bo'laklarga, oxiri \0 bilan to'ldiriladi; har blok — qat'iy uzunlikdagi hex
export function rsaRawHex(text: string, nn: string, ee: string): string {
  const n = BigInt('0x' + nn), e = BigInt('0x' + ee), len = nn.length / 2, bytes = te.encode(text);
  let out = '';
  for (let p = 0; p < bytes.length; p += len) {
    const chunk = new Uint8Array(len); chunk.set(bytes.subarray(p, p + len));
    let m = 0n; for (const x of chunk) m = (m << 8n) | BigInt(x);
    out += modPow(m, e, n).toString(16).padStart(len * 2, '0');
  }
  return out;
}
export function tpSignText(mode: TpMode, login: boolean, key: string, iv: string, hash: string, seq: number) {
  if (!login) return `h=${hash}&s=${seq}`;
  return mode === 'gcm' ? `key=${b64e(te.encode(key))}&iv=${b64e(te.encode(iv))}&h=${hash}&s=${seq}` : `key=${key}&iv=${iv}&h=${hash}&s=${seq}`;
}
export async function tpAesEnc(mode: TpMode, key: string, iv: string, plain: string): Promise<{ data: string; tag?: string }> {
  const k = await crypto.subtle.importKey('raw', te.encode(key), mode === 'gcm' ? 'AES-GCM' : 'AES-CBC', false, ['encrypt']);
  if (mode === 'cbc') return { data: b64e(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv: te.encode(iv) }, k, te.encode(plain)))) };
  const out = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: te.encode(iv), tagLength: 128 }, k, te.encode(plain)));
  return { data: b64e(out.subarray(0, out.length - 16)), tag: b64e(out.subarray(out.length - 16)) };
}
export async function tpAesDec(mode: TpMode, key: string, iv: string, text: string): Promise<string> {
  try {
    const t = text.trim();
    const k = await crypto.subtle.importKey('raw', te.encode(key), mode === 'gcm' ? 'AES-GCM' : 'AES-CBC', false, ['decrypt']);
    if (mode === 'cbc') return td.decode(await crypto.subtle.decrypt({ name: 'AES-CBC', iv: te.encode(iv) }, k, b64d(t)));
    const ct = b64d(t.slice(0, -24)), tag = b64d(t.slice(-24)), all = new Uint8Array(ct.length + tag.length);
    all.set(ct); all.set(tag, ct.length);
    return td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: te.encode(iv), tagLength: 128 }, k, all));
  } catch (e) { throw new TpCryptoError('javob ochilmadi: ' + String((e as Error)?.message || e).slice(0, 60)); }
}
export function tpParseRet(text: string): number | null {
  const m = /\$\.ret=(\d+);/.exec(text) || /"ret"\s*:\s*"?(\d+)"?/.exec(text);
  return m ? Number(m[1]) : null;
}
export function tpActBody(a: TpAct): string {
  let attrs = '';
  if (Array.isArray(a.attrs)) attrs = a.attrs.map(x => x.includes(':') ? x : `"${x}":""`).join(', ');
  else if (a.attrs) attrs = Object.entries(a.attrs).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(String(v))}`).join(', ');
  return `{"data":{"stack":"${a.stack || Z}","pstack":"${a.pstack || Z}"${attrs ? ',' + attrs : ''}},"operation":"${a.op}","oid":"${a.oid}"}`;
}
export const tpList = (v: any): any[] => v == null ? [] : Array.isArray(v) ? v : [v];

export class TpEx {
  key = ''; iv = ''; nn = ''; ee = ''; seq = 0; token = ''; hash: string;
  private jar: Record<string, string> = {};
  constructor(public base: string, private user: string, private pass: string, public mode: TpMode = 'cbc', private timeoutMs = 15000) {
    this.base = base.replace(/\/+$/, '');
    this.hash = createHash('md5').update(user + pass).digest('hex');
    this.key = digits(16); this.iv = digits(mode === 'gcm' ? 12 : 16);
  }
  private async http(path: string, body?: string, method = 'POST'): Promise<{ status: number; text: string }> {
    const headers: Record<string, string> = { 'Accept': '*/*', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:90.0) Gecko/20100101 Firefox/90.0', 'Referer': this.mode === 'gcm' ? this.base : this.base + '/' };
    if (body != null) headers['Content-Type'] = 'text/plain;charset=UTF-8';
    const ck = Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; ');
    if (ck) headers['Cookie'] = ck;
    if (this.token) headers['TokenID'] = this.token;
    let res: Response | null = null, text = '';
    for (let i = 0; i < 3; i++) {
      res = await fetch(this.base + path, { method, headers, body: method === 'GET' ? undefined : (body ?? ''), redirect: 'manual', signal: AbortSignal.timeout(this.timeoutMs) });
      const sc: string[] = (res.headers as any).getSetCookie?.() || (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')!] : []);
      for (const c of sc) { const m = /^\s*([^=;\s]+)=([^;]*)/.exec(c); if (m) this.jar[m[1]] = m[2]; }
      text = await res.text();
      if (![500, 406].includes(res.status) && !text.includes('<title>500 Internal Server Error</title>') && !text.includes('<title>406 Not Acceptable</title>')) break;
      await new Promise(r => setTimeout(r, 150));
    }
    return { status: res!.status, text };
  }
  private async sealed(plain: string, login: boolean): Promise<string> {
    const enc = await tpAesEnc(this.mode, this.key, this.iv, plain);
    const sign = rsaRawHex(tpSignText(this.mode, login, this.key, this.iv, this.hash, this.seq + enc.data.length), this.nn, this.ee);
    return `sign=${sign}\r\ndata=${enc.data}\r\n` + (enc.tag ? `tag=${enc.tag}\r\n` : '');
  }
  async login() {
    const k = await this.http(`/cgi/getGDPRParm?_=${Date.now()}`);
    if (k.status !== 200) throw new Error(`router javobi ${k.status}`);
    const ee = /var ee="(.*?)";/.exec(k.text), nn = /var nn="(.*?)";/.exec(k.text), sq = /var seq="(.*?)";/.exec(k.text);
    if (ee && nn && sq) { this.ee = ee[1]; this.nn = nn[1]; this.seq = Number(sq[1]); }
    else { try { const j = JSON.parse(k.text.slice(k.text.indexOf('{'), k.text.lastIndexOf('}') + 1)); this.ee = j.ee; this.nn = j.nn; this.seq = Number(j.seq); } catch { /* */ } }
    if (!/^[0-9a-f]+$/i.test(this.nn || '') || !/^[0-9a-f]+$/i.test(this.ee || '') || !Number.isFinite(this.seq)) throw new Error('bu router modeli emas (RSA kaliti topilmadi)');
    const b = (s: string) => b64e(te.encode(s));
    const body = await this.sealed(`{"data":{"UserName":"${b(this.user)}","Passwd":"${b(this.pass)}","Action": "1","stack":"0,0,0,0,0,0","pstack":"0,0,0,0,0,0"},"operation":"cgi","oid":"/cgi/login"}`, true);
    const r = await this.http('/cgi_gdpr?9', body);
    if (r.status !== 200 || !r.text.trim()) throw new TpCryptoError(`login javobi ${r.status}`);
    const txt = await tpAesDec(this.mode, this.key, this.iv, r.text);
    const ret = tpParseRet(txt);
    if (ret === TP_ERR_PWD) throw new TpAuthError('login yoki parol noto‘g‘ri', ret);
    if (ret === TP_ERR_BAD) throw new TpAuthError('router kirishni rad etdi (urinishlar ko‘p bo‘lishi mumkin)', ret);
    if (ret !== TP_RET_OK) throw new Error(`login xatosi ${ret}`);
    const t = await this.http('/', undefined, 'GET');
    const m = /var token="(.*?)";/.exec(t.text);
    if (!m?.[1]) throw new Error('token topilmadi');
    this.token = m[1];
  }
  async act(a: TpAct): Promise<{ data: any; ok: boolean; raw: any }> {
    const r = await this.http(`/cgi_gdpr?9?_=${Date.now()}`, await this.sealed(tpActBody(a), false));
    if (r.status !== 200) throw new Error(`${a.oid}: router javobi ${r.status}`);
    if (!r.text.trim()) return { data: null, ok: true, raw: null };
    const txt = (await tpAesDec(this.mode, this.key, this.iv, r.text)).replace(/[\r\n\t]/g, '');
    if (!txt) return { data: null, ok: true, raw: null };
    let j: any;
    try { j = JSON.parse(txt); } catch { return { data: null, ok: tpParseRet(txt) === 0, raw: txt }; }
    return { data: j?.data ?? null, ok: j?.success !== false && !j?.errorcode, raw: j };
  }
  async logout() { try { await this.act({ op: 'cgi', oid: '/cgi/logout' }); } catch { /* */ } this.token = ''; }
  async page(path: string): Promise<string> { return (await this.http(path.startsWith('/') ? path : '/' + path, undefined, 'GET')).text; }
}

// Kirish: avval saqlangan (yoki CBC) rejim; javob ochilmasa — ikkinchi rejim. Noto'g'ri parolda qayta urinmaydi.
export async function tpOpen(base: string, user: string, pass: string, mode?: TpMode | null, timeoutMs = 15000): Promise<TpEx> {
  const order: TpMode[] = mode === 'gcm' ? ['gcm', 'cbc'] : ['cbc', 'gcm'];
  let last: unknown = null;
  for (const m of order) {
    const s = new TpEx(base, user, pass, m, timeoutMs);
    try { await s.login(); return s; } catch (e) { if (!(e instanceof TpCryptoError)) throw e; last = e; }
  }
  throw last;
}

// Ulangan qurilmalar (DEV2_HOST_ENTRY)
export type TpHost = { mac: string; ip: string; name: string; conn: string; active: boolean };
const CONN: Record<string, string> = { '0': 'kabel', '1': 'Wi‑Fi 2.4', '2': 'mehmon 2.4', '3': 'Wi‑Fi 5', '4': 'mehmon 5', '5': 'Wi‑Fi 6G', '6': 'mehmon 6G', '8': 'IoT 2.4', '9': 'IoT 5' };
export const tpMac = (s: string) => String(s || '').toUpperCase().replace(/[^0-9A-F]/g, '').replace(/(..)(?!$)/g, '$1:');
export function tpHosts(data: any): TpHost[] {
  return tpList(data).filter(x => x && x.physAddress).map(x => ({ mac: tpMac(x.physAddress), ip: String(x.IPAddress || ''), name: String(x.hostName || '').trim(), conn: CONN[String(x.X_TP_LanConnType)] || 'Wi‑Fi', active: String(x.active) === '1' }));
}
export const TP_HOST_ATTRS = ['active', 'X_TP_LanConnType', 'physAddress', 'IPAddress', 'hostName'];
export const TP_WAN_ATTRS = ['enable', 'connIPv4Address', 'connIPv4Gateway'];
// Wi‑Fi parol maydoni: qiymati hozirgi parolga teng bo'lgan atribut(lar) — har bir stack uchun
export function tpFindPwField(data: any, current: string): { stack: string; attr: string }[] {
  const out: { stack: string; attr: string }[] = [];
  if (!current) return out;
  for (const x of tpList(data)) for (const [k, v] of Object.entries(x || {})) if (k !== 'stack' && String(v) === current) out.push({ stack: String(x.stack || Z), attr: k });
  return out;
}
