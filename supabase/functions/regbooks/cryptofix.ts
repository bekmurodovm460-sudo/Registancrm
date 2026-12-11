// Supabase edge runtime: node:crypto.getCiphers() ba'zi shifrlarni (masalan aes-256-ctr) "bor" deb ko'rsatadi,
// lekin createCipheriv ularni "Unknown cipher" bilan rad etadi. teleproto ishlatadigan cifrante kutubxonasi
// getCiphers() ro'yxatiga qarab "native" yo'lni tanlaydi va shu yerda yiqiladi.
// Bu modul ishlamaydigan shifrlarni ro'yxatdan olib tashlaydi → cifrante o'zining WASM/JS AES'iga o'tadi.
// teleproto'dan OLDIN import qilinadi (cifrante ro'yxatni birinchi ishlatilganda keshlaydi).
import { createRequire } from 'node:module';
import * as nc from 'node:crypto';

export const cryptoFix: { removed: string[]; patched: number; err?: string } = { removed: [], patched: 0 };

const PROBE = [
  'aes-128-ctr', 'aes-192-ctr', 'aes-256-ctr',
  'aes-128-cbc', 'aes-192-cbc', 'aes-256-cbc',
  'aes-128-ecb', 'aes-192-ecb', 'aes-256-ecb',
  'aes-128-gcm', 'aes-192-gcm', 'aes-256-gcm',
  'chacha20-poly1305',
];

function works(c: any, name: string): boolean {
  try {
    const chacha = name.startsWith('chacha');
    const keyLen = chacha ? 32 : +name.split('-')[1] / 8;
    const ivLen = name.endsWith('ecb') ? 0 : name.endsWith('gcm') || chacha ? 12 : 16;
    const ci = c.createCipheriv(name, new Uint8Array(keyLen), ivLen ? new Uint8Array(ivLen) : null, chacha ? { authTagLength: 16 } : undefined);
    ci.update(new Uint8Array(16));
    ci.final();
    return true;
  } catch {
    return false;
  }
}

function requireNode(id: string): any {
  for (const base of [import.meta.url, '/tmp/regbooks.js']) {
    try { return createRequire(base)(id); } catch { /* keyingisi */ }
  }
  return undefined;
}
const requireCrypto = () => requireNode('node:crypto');

try {
  const objs = new Set<any>([requireCrypto(), (nc as any).default].filter(Boolean));
  for (const c of objs) {
    if (typeof c.getCiphers !== 'function' || c.__rbFixed) continue;
    const listed = new Set<string>(c.getCiphers().map((n: string) => n.toLowerCase()));
    const bad = new Set(PROBE.filter((n) => listed.has(n) && !works(c, n)));
    const getCiphers = c.getCiphers, getFips = c.getFips;
    c.getCiphers = () => getCiphers.call(c).filter((n: string) => !bad.has(n.toLowerCase()));
    // cifrante ro'yxatda yo'q shifr uchun getFips() ni chaqiradi — runtime'da bo'lmasa yiqilmasin
    c.getFips = () => { try { return typeof getFips === 'function' ? getFips.call(c) : 0; } catch { return 0; } };
    c.__rbFixed = true;
    cryptoFix.patched++;
    for (const n of bad) if (!cryptoFix.removed.includes(n)) cryptoFix.removed.push(n);
  }
} catch (e) {
  cryptoFix.err = String((e as Error)?.message || e);
}
