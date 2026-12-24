// 📦 Arxiv ochish (ZIP — fflate, RAR4/RAR5 — node-unrar-js WASM). Faqat xotirada, diskka yozilmaydi.
import { unzipSync } from 'npm:fflate@0.8.2';
import { createExtractorFromData } from 'npm:node-unrar-js@2.0.2';

export type ArcKind = 'zip' | 'rar';
export type ArcEntry = { path: string; size: number };
export const ARC_MAX = 400;

/** Magic bayt bo'yicha arxiv turi */
export function arcKind(b: Uint8Array): ArcKind | null {
  if (b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5) && (b[3] === 4 || b[3] === 6)) return 'zip';
  if (b.length > 7 && b[0] === 0x52 && b[1] === 0x61 && b[2] === 0x72 && b[3] === 0x21 && b[4] === 0x1a && b[5] === 0x07) return 'rar';
  return null;
}

// fflate UTF-8 bayrog'i bo'lmagan nomlarni latin1 qilib beradi: Windows (CP866) nomlarini qayta tiklaymiz
const u8dec = new TextDecoder('utf-8', { fatal: true });
let cp866: TextDecoder | null = null;
export function fixName(s: string): string {
  if (!/[\u0080-\u00ff]/.test(s) || /[\u0100-\uffff]/.test(s)) return s;
  const bytes = Uint8Array.from(s, c => c.charCodeAt(0));
  try { return u8dec.decode(bytes); } catch { /* utf-8 emas */ }
  try { cp866 ||= new TextDecoder('ibm866'); return cp866.decode(bytes); } catch { return s; }
}

// unrar.wasm — instance ichida bir marta yuklanadi
let wasm: ArrayBuffer | null = null;
const WASM_URLS = [
  'https://cdn.jsdelivr.net/npm/node-unrar-js@2.0.2/esm/js/unrar.wasm',
  'https://unpkg.com/node-unrar-js@2.0.2/esm/js/unrar.wasm'
];
export function setWasm(b: ArrayBuffer) { wasm = b; }
async function unrarWasm(): Promise<ArrayBuffer> {
  if (wasm) return wasm;
  let err = '';
  for (const u of WASM_URLS) {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(20_000) });
      if (r.ok) { const b = await r.arrayBuffer(); if (b.byteLength > 50_000) return (wasm = b); }
      err = `HTTP ${r.status}`;
    } catch (e) { err = String((e as Error)?.message || e); }
  }
  throw new Error('RAR ochuvchi yuklanmadi: ' + err);
}
const ab = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
const rarErr = (e: unknown) => {
  const m = String((e as any)?.reason || (e as Error)?.message || e);
  return /password|ERAR_MISSING_PASSWORD|ERAR_BAD_PASSWORD/i.test(m) ? new Error('🔒 Arxiv parolli — parolsiz qilib qayta yuboring.') : /ERAR_BAD_ARCHIVE|ERAR_BAD_DATA|ERAR_EOPEN|signature/i.test(m) ? new Error('Arxiv buzilgan yoki to‘liq emas (ko‘p qismli RAR bo‘lsa — bitta faylga yig‘ib yuboring).') : new Error(m);
};

/** Arxivdagi fayllar ro'yxati (ochmasdan) */
export async function listArc(b: Uint8Array): Promise<{ kind: ArcKind; entries: ArcEntry[]; total: number }> {
  const kind = arcKind(b);
  if (!kind) throw new Error('Bu ZIP yoki RAR arxiv emas.');
  const out: ArcEntry[] = [];
  let total = 0;
  if (kind === 'zip') {
    unzipSync(b, { filter: f => { if (!f.name.endsWith('/')) { total++; if (out.length < ARC_MAX) out.push({ path: fixName(f.name), size: f.originalSize }); } return false; } });
  } else {
    try {
      const x = await createExtractorFromData({ data: ab(b), wasmBinary: await unrarWasm() });
      const l = x.getFileList();
      for (const h of l.fileHeaders) {
        if (h.flags.directory) continue;
        if (h.flags.encrypted) throw new Error('🔒 Arxiv parolli — parolsiz qilib qayta yuboring.');
        total++;
        if (out.length < ARC_MAX) out.push({ path: h.name.replace(/\\/g, '/'), size: h.unpSize });
      }
    } catch (e) { throw rarErr(e); }
  }
  return { kind, entries: out, total };
}

/** Faqat kerakli fayllarni ochish: path → bayt */
export async function extractArc(b: Uint8Array, paths: string[]): Promise<Map<string, Uint8Array>> {
  const kind = arcKind(b);
  if (!kind) throw new Error('Bu ZIP yoki RAR arxiv emas.');
  const want = new Set(paths), out = new Map<string, Uint8Array>();
  if (kind === 'zip') {
    const raw = new Map<string, string>(); // asl nom → tiklangan nom
    const z = unzipSync(b, { filter: f => { const n = fixName(f.name); if (want.has(n)) { raw.set(f.name, n); return true; } return false; } });
    for (const [k, v] of Object.entries(z)) out.set(raw.get(k) || k, v);
  } else {
    try {
      const x = await createExtractorFromData({ data: ab(b), wasmBinary: await unrarWasm() });
      const names = new Map<string, string>();
      const r = x.extract({ files: h => { const n = h.name.replace(/\\/g, '/'); if (want.has(n)) { names.set(h.name, n); return true; } return false; } });
      for (const f of r.files) if (f.extraction) out.set(names.get(f.fileHeader.name) || f.fileHeader.name, f.extraction);
    } catch (e) { throw rarErr(e); }
  }
  return out;
}
