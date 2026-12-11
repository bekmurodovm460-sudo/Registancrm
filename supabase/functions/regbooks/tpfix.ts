// teleproto'ning Supabase edge runtime'dagi muammolari uchun yamoqlar (teleproto yuklangandan keyin):
// 1) gzip_packed javoblarni ochish: cifrante node:zlib.gunzipSync(data, {info:true}) dan {buffer, engine} kutadi,
//    runtime esa oddiy Buffer qaytaradi → "reading 'bytesWritten'" → Telegram javobi tashlab yuboriladi.
//    node:zlib obyekti muzlatilgan (o'zgartirib bo'lmaydi), shuning uchun teleproto'ning gunzip'ini o'raymiz: xato bo'lsa — fflate (sof JS).
// 2) crc32 manfiy qaytsa — ishorasiz (TCPFull kodeki uchun).
import { Buffer } from 'node:buffer';
import { gunzipSync } from 'npm:fflate@0.8.2';
import * as comp from 'npm:teleproto@1.236.0/platform/compression/index.js';

export const tpFix: { gunzip: boolean; crc32: boolean; fallbacks: number; err?: string } = { gunzip: false, crc32: false, fallbacks: 0 };

try {
  const m: any = (comp as any).default ?? comp;
  const gz = m.gunzip, crc = m.crc32;
  if (typeof gz === 'function') {
    m.gunzip = (data: Uint8Array) => {
      try { return gz(data); } catch (e) {
        if (!(e instanceof TypeError)) throw e;
        tpFix.fallbacks++;
        const u = gunzipSync(data instanceof Uint8Array ? data : new Uint8Array(data as any));
        return Buffer.from(u.buffer, u.byteOffset, u.byteLength);
      }
    };
    tpFix.gunzip = m.gunzip !== gz;
  }
  if (typeof crc === 'function') {
    m.crc32 = (data: Uint8Array, prev?: number) => crc(data, prev) >>> 0;
    tpFix.crc32 = m.crc32 !== crc;
  }
} catch (e) {
  tpFix.err = String((e as Error)?.message || e);
}
