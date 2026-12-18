// =========================================================
// Video-darslar (Zoom o'rnida): 8x8 Jitsi as a Service (JaaS)
//  token  — xodim (Supabase JWT, moderator) yoki a'zo (Telegram initData, oddiy qatnashuvchi) uchun
//           JaaS JWT (RS256) + davomat tokeni
//  instant— xodim: tezkor dars yaratib darhol boshlash
//  end    — xodim: darsni yakunlash
//  ping   — davomat (join / ping / leave), davomat tokeni bilan
//  status — admin: JaaS ulanganmi
//  ?hook=<maxfiy> — JaaS webhook: yozuv tayyor (RECORDING_UPLOADED), xona yopildi (ROOM_DESTROYED)
// Shaxsiy kalit faqat serverda (ka_secrets) — brauzerga hech qachon chiqmaydi.
// =========================================================
import { drawAttempt } from '../_shared/quiz.ts';
import { catchup, CTX, PLUS, plusAction, plusState, spoke } from './plus.ts';
import { mixBank } from '../_shared/mixtest.ts';
import { hwGraded, hwMissing, hwNudge, hwSubmit, notifyHomework } from '../_shared/homework.ts';
import { admin, botToken, callerStaff, cors, esc, fmtDate, getSecret, getSetting, guestCode, json, jitsiUrl, meetButton, notifyStaff, send, siteBase } from '../_shared/common.ts';

const enc = new TextEncoder();
const b64u = (b: Uint8Array | string) => {
  const bytes = typeof b === 'string' ? enc.encode(b) : b;
  let s = '';
  bytes.forEach(x => { s += String.fromCharCode(x); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));

async function hmac(key: Uint8Array, msg: string) {
  const k = await crypto.subtle.importKey('raw', new Uint8Array(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, '0')).join('');

// ---------------- Telegram initData ----------------
async function verifyInitData(initData: string, token: string) {
  if (!initData || !token) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const dcs = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = await hmac(enc.encode('WebAppData'), token);
  if (hex(await hmac(secret, dcs)) !== hash) return null;
  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Date.now() / 1000 - authDate > 86400) return null;
  try { return JSON.parse(params.get('user') || 'null'); } catch { return null; }
}

// ---------------- JaaS JWT (RS256) ----------------
// PKCS#1 ("BEGIN RSA PRIVATE KEY") kalitni PKCS#8 ga o'rash (WebCrypto faqat PKCS#8 qabul qiladi)
function derLen(n: number) {
  if (n < 0x80) return [n];
  const out: number[] = [];
  while (n > 0) { out.unshift(n & 0xff); n >>= 8; }
  return [0x80 | out.length, ...out];
}
function pkcs1to8(pkcs1: Uint8Array) {
  const algId = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  const octet = [0x04, ...derLen(pkcs1.length), ...pkcs1];
  const body = [0x02, 0x01, 0x00, ...algId, ...octet];
  return new Uint8Array([0x30, ...derLen(body.length), ...body]);
}

let keyCache: { pem: string; key: CryptoKey } | null = null;
async function signingKey(pem: string) {
  if (keyCache?.pem === pem) return keyCache.key;
  const isPkcs1 = /BEGIN RSA PRIVATE KEY/.test(pem);
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', isPkcs1 ? pkcs1to8(der) : der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  keyCache = { pem, key };
  return key;
}

type Jaas = { appId: string; kid: string; pem: string };
async function jaasConfig(): Promise<Jaas | null> {
  const [appId, kid, pem] = await Promise.all([getSecret('jaas_app_id'), getSecret('jaas_kid'), getSecret('jaas_private_key')]);
  if (!appId || !kid || !pem) return null;
  return { appId: appId.trim(), kid: kid.includes('/') ? kid.trim() : `${appId.trim()}/${kid.trim()}`, pem };
}

async function jaasJwt(cfg: Jaas, room: string, user: { id: string; name: string; moderator: boolean }, ttlSec: number) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', kid: cfg.kid, typ: 'JWT' };
  const payload = {
    aud: 'jitsi', iss: 'chat', sub: cfg.appId, room, nbf: now - 30, exp: now + ttlSec,
    context: {
      user: { id: user.id, name: user.name, avatar: '', email: '', moderator: user.moderator ? 'true' : 'false' },
      features: { livestreaming: 'false', recording: user.moderator ? 'true' : 'false', transcription: 'false', 'outbound-call': 'false' }
    }
  };
  const data = `${b64u(JSON.stringify(header))}.${b64u(JSON.stringify(payload))}`;
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', await signingKey(cfg.pem), enc.encode(data)));
  return `${data}.${b64u(sig)}`;
}

// Kichik guruh xonalari uchun token (plus.ts)
CTX.token = async (room, user) => {
  const cfg = await jaasConfig();
  if (!cfg) return null;
  return { domain: '8x8.vc', roomName: `${cfg.appId}/${room}`, jwt: await jaasJwt(cfg, room, user, 3600) };
};

// ---------------- Davomat tokeni ----------------
type Att = { m: number; mb?: number; st?: string; g?: string; n: string; e: number };
async function attendToken(a: Att) {
  const body = b64u(JSON.stringify(a));
  return `${body}.${b64u(await hmac(enc.encode(await getSecret('meet_secret')), body))}`;
}
async function readAttend(t: string): Promise<Att | null> {
  const [body, sig] = String(t || '').split('.');
  if (!body || !sig) return null;
  if (b64u(await hmac(enc.encode(await getSecret('meet_secret')), body)) !== sig) return null;
  try {
    const a = JSON.parse(new TextDecoder().decode(unb64u(body))) as Att;
    return a.e > Date.now() / 1000 ? a : null;
  } catch { return null; }
}

// ---------------- Yordamchilar ----------------
async function canHost(staff: { id: string; role: string }, mt: any) {
  if (staff.role === 'admin') return true;
  if (staff.role !== 'moderator') return false;
  if (!mt.group_id) return true;
  const { data } = await admin.from('ka_groups').select('moderator_id').eq('id', mt.group_id).maybeSingle();
  return data?.moderator_id === staff.id;
}

function joinWindowOk(mt: any) {
  if (mt.status === 'live') return true;
  if (mt.status === 'ended') return false;
  const start = new Date(mt.starts_at).getTime();
  return Date.now() >= start - 15 * 60000 && Date.now() <= start + (mt.duration_min + 60) * 60000;
}

async function tokenResponse(cfg: Jaas, mt: any, user: { id: string; name: string; moderator: boolean }, att: Omit<Att, 'e'>) {
  const ttl = Math.max(3600, Math.round((new Date(mt.starts_at).getTime() + (mt.duration_min + 120) * 60000 - Date.now()) / 1000));
  const { data: g } = mt.group_id ? await admin.from('ka_groups').select('name').eq('id', mt.group_id).maybeSingle() : { data: null };
  return json({
    ok: true,
    domain: '8x8.vc',
    appId: cfg.appId,
    roomName: `${cfg.appId}/${mt.room}`,
    jwt: await jaasJwt(cfg, mt.room, user, Math.min(ttl, 12 * 3600)),
    attend: await attendToken({ ...att, e: Math.floor(Date.now() / 1000) + 12 * 3600 }),
    moderator: user.moderator,
    attendName: user.name,
    meeting: { id: mt.id, title: mt.title, notes: mt.notes, starts_at: mt.starts_at, duration_min: mt.duration_min, lobby: mt.lobby, record: mt.record, status: mt.status, group: g?.name || null }
  });
}

async function startMeeting(mt: any, staffId: string) {
  if (mt.status === 'live') return mt;
  const { data } = await admin.from('ka_meetings').update({ status: 'live', started_at: new Date().toISOString(), host_id: staffId, reminded: true })
    .eq('id', mt.id).neq('status', 'live').select('*').maybeSingle();
  if (!data) return mt;
  // Bir ustozda bir vaqtda faqat bitta jonli dars: eski ochiq qolganlari yopiladi,
  // aks holda o'quvchilar eski xonaga kirib, ustozni ko'rmay qoladi
  const { data: old } = await admin.from('ka_meetings').update({ status: 'ended', ended_at: new Date().toISOString() })
    .eq('status', 'live').neq('id', data.id).or(`host_id.eq.${staffId},created_by.eq.${staffId}`).select('id');
  if (old?.length) await admin.from('ka_attendance').update({ left_at: new Date().toISOString() }).in('meeting_id', old.map(x => x.id)).is('left_at', null);
  // Dars boshlandi — o'quvchilarga botda «Darsga kirish» tugmasi (ilova ichida ochiladi)
  const job = notifyLive(data).catch(e => console.error('notifyLive', e));
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(job); else await job;
  return data;
}

/** Dars jonli boshlanganda: guruh darsi — guruh a'zolariga, ochiq (tezkor) dars — barcha faol a'zolarga. */
async function notifyLive(mt: any) {
  let members: { chat_id: number; full_name: string }[] = [];
  let groupName = '';
  if (mt.group_id) {
    const [{ data }, { data: g }] = await Promise.all([
      admin.from('ka_group_members').select('member:ka_members(chat_id,full_name,status)').eq('group_id', mt.group_id),
      admin.from('ka_groups').select('name').eq('id', mt.group_id).maybeSingle()
    ]);
    members = (data || []).map(x => x.member as any).filter(m => m?.chat_id && m.status === 'active');
    groupName = g?.name || '';
  } else {
    const { data } = await admin.from('ka_members').select('chat_id,full_name').eq('status', 'active').not('chat_id', 'is', null).limit(3000);
    members = (data || []) as any;
  }
  const btn = await meetButton('🎥 Darsga kirish', mt.id, mt.room);
  let n = 0;
  for (const m of members) {
    const r = await send(m.chat_id,
      `🔴 <b>Dars boshlandi!</b>\n\n🎥 <b>${esc(mt.title)}</b>${groupName ? `\n👥 ${esc(groupName)}` : ''}\n🕒 ${mt.duration_min} daqiqa\n\nPastdagi tugmani bosing — dars ilova ichida ochiladi.`,
      { reply_markup: { inline_keyboard: [[btn]] } }).catch(() => null);
    if (r?.ok) n++;
    await new Promise(r => setTimeout(r, 40));
  }
  return n;
}


// =========================================================
// 🎓 Interaktiv sinf: reja, e'lon, taymer, savol-javob, so'rovnoma/viktorina,
// qo'l ko'tarish, baholash. Kirish — davomat tokeni (ustoz tokenida `st` bo'ladi).
// =========================================================
const voterOf = (a: Att) => a.st ? `s${a.st}` : a.g ? `g${a.g}` : `m${a.mb}`;
const clip = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);

// ⚡ Kutish vaqtidagi viktorina: dars kitobi bo'yicha (bo'lmasa — aralash) savollar to'plami
async function ensureDrill(m: number) {
  const { data: mt } = await admin.from('ka_meetings').select('drill,book_id').eq('id', m).single();
  if (mt?.drill?.qs?.length) return;
  // deno-lint-ignore no-explicit-any
  const short = (x: any) => x?.q && x?.ans && !x.w && x.ans.length <= 110 && x.q.length <= 280;
  // deno-lint-ignore no-explicit-any
  let bank: any[] = [], title = 'Aralash viktorina';
  if (mt?.book_id) {
    const { data: t } = await admin.from('ka_tests').select('questions,draw_mcq,book:ka_books(title)').eq('kind', 'book').eq('book_id', mt.book_id).eq('active', true).not('draw_mcq', 'is', null).limit(1).maybeSingle();
    // deno-lint-ignore no-explicit-any
    if (t) { bank = (t.questions || []).filter(short); title = (t.book as any)?.title || title; }
  }
  if (bank.length < 8) { bank = (await mixBank()).bank.filter(short); title = 'Aralash viktorina'; }
  // deno-lint-ignore no-explicit-any
  const qs = drawAttempt({ draw_mcq: 40, draw_text: 0 }, new Set(), bank).filter((x: any) => Array.isArray(x.o) && x.a >= 0)
    // deno-lint-ignore no-explicit-any
    .map((x: any) => ({ q: clip(x.q, 300), o: x.o.map((o: string) => clip(o, 120)), a: x.a }));
  if (qs.length) await admin.from('ka_meetings').update({ drill: { title, qs } }).eq('id', m);
}
// deno-lint-ignore no-explicit-any
function drillNext(qs: any[], answered: number[], voter: string) {
  if (answered.length >= qs.length) return null;
  // Har bir o'quvchi boshqa joydan boshlaydi — yonidagidan ko'chirib bo'lmaydi
  let h = 0; for (const c of voter) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  for (let k = 0; k < qs.length; k++) { const i = (h + k * 7) % qs.length; if (!answered.includes(i)) return i; }
  for (let i = 0; i < qs.length; i++) if (!answered.includes(i)) return i;
  return null;
}

// 🏆 Navbat viktorina natijasiga qarab: kim ko'p ball olsa — eng oldingi bo'sh navbat o'shaniki
// deno-lint-ignore no-explicit-any
function rankSlots(slots: any[], score: Map<string, number>, start: number, now: number) {
  const open = slots.filter(x => !x.done && x.voter && start + (x.at + 5) * 60000 > now);
  if (open.length < 2) return slots;
  const times = open.map(x => x.at).sort((p, q) => p - q);
  const people = [...open].sort((p, q) => (score.get(q.voter) || 0) - (score.get(p.voter) || 0) || p.at - q.at);
  const moved = new Map(people.map((x, i) => [times[i], { ...x, at: times[i] }]));
  return slots.map(x => (open.includes(x) ? moved.get(x.at) : x)).sort((p, q) => p.at - q.at);
}
async function rankedSlots(m: number) {
  const [{ data: mt }, { data: dr }] = await Promise.all([
    admin.from('ka_meetings').select('slots,started_at,starts_at').eq('id', m).single(),
    admin.from('ka_meet_drill').select('voter,score').eq('meeting_id', m)
  ]);
  const start = new Date(mt?.started_at || mt?.starts_at || Date.now()).getTime();
  return rankSlots(mt?.slots || [], new Map((dr || []).map(x => [x.voter, x.score])), start, Date.now());
}

async function lessonState(a: Att, host: boolean) {
  const me = voterOf(a);
  const [{ data: mt }, { data: polls }, { data: qa }, { data: hands }] = await Promise.all([
    admin.from('ka_meetings').select('id,title,notes,status,starts_at,started_at,duration_min,group_id,agenda,agenda_step,materials,announce,timer_end,timer_label,rev,game_pin,game,f2f,slots,slots_open,drill,confuse_reset,wheel,exit_ticket,breakout,roles,debate,passage,mvp,replay_url,konspekt,ready_polls,play,book:ka_books(id,title,author,cover_url)').eq('id', a.m).maybeSingle(),
    admin.from('ka_lesson_polls').select('*').eq('meeting_id', a.m).order('id', { ascending: false }).limit(30),
    admin.from('ka_lesson_qa').select('*').eq('meeting_id', a.m).order('id').limit(200),
    admin.from('ka_lesson_hands').select('voter,name,raised_at').eq('meeting_id', a.m).order('raised_at')
  ]);
  if (!mt) return null;
  const P = polls || [];
  const now = Date.now();
  // Muddati o'tgan so'rovnomalarni yopamiz
  const expired = P.filter(p => !p.closed_at && new Date(p.opened_at).getTime() + p.duration_sec * 1000 + 1500 < now);
  if (expired.length) {
    const ts = new Date().toISOString();
    await admin.from('ka_lesson_polls').update({ closed_at: ts }).in('id', expired.map(p => p.id)).is('closed_at', null);
    expired.forEach(p => { p.closed_at = ts; });
  }
  const ids = P.map(p => p.id);
  const { data: ans } = ids.length ? await admin.from('ka_lesson_answers').select('poll_id,voter,name,option,points,ms').in('poll_id', ids) : { data: [] };
  const A = ans || [];
  // Reyting (viktorina ballari)
  const sc = new Map<string, { name: string; points: number; correct: number }>();
  A.forEach(x => { const r = sc.get(x.voter) || { name: x.name, points: 0, correct: 0 }; r.points += x.points; if (x.points > 0) r.correct++; sc.set(x.voter, r); });
  const board = [...sc.entries()].filter(([, r]) => r.points > 0).sort((x, y) => y[1].points - x[1].points);
  const myRank = board.findIndex(([v]) => v === me) + 1;
  // Ko'rsatiladigan so'rovnoma: ochiq yoki 2 daqiqa ichida yopilgan
  const cur = P.find(p => !p.closed_at) || P.find(p => p.closed_at && now - new Date(p.closed_at).getTime() < 120000) || null;
  let poll = null;
  if (cur) {
    const pa = A.filter(x => x.poll_id === cur.id);
    const mine = pa.find(x => x.voter === me);
    const closed = !!cur.closed_at;
    const showCounts = closed || host || (cur.kind !== 'quiz' && !!mine);
    poll = {
      id: cur.id, kind: cur.kind, question: cur.question, options: cur.options, duration: cur.duration_sec,
      endsAt: new Date(cur.opened_at).getTime() + cur.duration_sec * 1000, closed, total: pa.length,
      my: mine ? mine.option : null, myPoints: mine?.points || 0,
      counts: showCounts ? cur.options.map((_: string, i: number) => pa.filter(x => x.option === i).length) : null,
      correct: (closed || host) && cur.kind === 'quiz' ? cur.correct : null,
      fastest: closed && cur.kind === 'quiz' ? pa.filter(x => x.option === cur.correct).sort((x, y) => x.ms - y.ms).slice(0, 3).map(x => ({ name: x.name, sec: Math.round(x.ms / 100) / 10 })) : null
    };
  }
  // ⚡ Kutish viktorinasi reytingi
  let drill = null;
  const drillScore = new Map<string, number>();
  if (mt.drill?.qs?.length) {
    const { data: dr } = await admin.from('ka_meet_drill').select('voter,name,score,correct').eq('meeting_id', a.m).gt('score', 0).order('score', { ascending: false }).limit(500);
    const D = dr || [], myI = D.findIndex(x => x.voter === me);
    D.forEach(x => drillScore.set(x.voter, x.score));
    drill = { title: mt.drill.title, n: mt.drill.qs.length, top: D.slice(0, 5).map((x, i) => ({ rank: i + 1, name: x.name, score: x.score, correct: x.correct, me: x.voter === me })), myRank: myI + 1, myScore: myI >= 0 ? D[myI].score : 0, players: D.length };
  }
  const out: Record<string, unknown> = {
    ok: true, host, me, rev: mt.rev, drill,
    meeting: { id: mt.id, title: mt.title, notes: mt.notes, status: mt.status, starts_at: mt.starts_at, started_at: mt.started_at, duration_min: mt.duration_min,
      agenda: mt.agenda || [], step: mt.agenda_step || 0, materials: mt.materials || [], announce: mt.announce, timerEnd: mt.timer_end, timerLabel: mt.timer_label, book: mt.book,
      // 🎙 Yuzma-yuz: suhbat alohida xonada (boshqalar ko'rmaydi/eshitmaydi), ism esa hammaga ko'rinadi
      f2f: mt.f2f && new Date(mt.f2f.until).getTime() > now ? { id: mt.f2f.id, until: mt.f2f.until, mine: mt.f2f.voter === me, name: mt.f2f.name } : null,
      slots: rankSlots(mt.slots || [], drillScore, new Date(mt.started_at || mt.starts_at || now).getTime(), now).map((x: any) => ({ at: x.at, done: !!x.done, mine: x.voter === me, name: x.name, voter: host ? x.voter : null })),
      slotsOpen: mt.slots_open !== false,
      gamePin: mt.game_pin || null, game: mt.game ? { title: mt.game.title, i: mt.game.i, n: (mt.game.qs || []).length, done: !!mt.game.done } : null },
    poll,
    qa: (qa || []).map(q => ({ id: q.id, name: q.author_name, text: q.text, votes: q.voters.length, voted: q.voters.includes(me), answered: q.answered, pinned: q.pinned, mine: q.voter === me }))
      .sort((x, y) => Number(y.pinned) - Number(x.pinned) || Number(x.answered) - Number(y.answered) || y.votes - x.votes || x.id - y.id),
    hands: (hands || []).map(h => ({ voter: h.voter, name: h.name, at: h.raised_at })),
    myHand: (hands || []).some(h => h.voter === me),
    board: board.slice(0, 10).map(([v, r], i) => ({ rank: i + 1, name: r.name, points: r.points, correct: r.correct, me: v === me })),
    my: { points: sc.get(me)?.points || 0, rank: myRank, quizzes: P.filter(p => p.kind === 'quiz').length }
  };
  Object.assign(out, await plusState(mt, a, host, me, now));
  if (host) {
    const [{ data: att }, { data: fb }, roster] = await Promise.all([
      admin.from('ka_attendance').select('member_id,staff_id,name,joined_at,left_at,seconds,last_seen').eq('meeting_id', a.m).order('joined_at'),
      admin.from('ka_lesson_feedback').select('name,stars,comment,created_at').eq('meeting_id', a.m).order('created_at', { ascending: false }),
      mt.group_id ? admin.from('ka_group_members').select('member:ka_members(id,full_name)').eq('group_id', mt.group_id) : Promise.resolve({ data: [] as any[] })
    ]);
    const came = new Set((att || []).filter(x => x.member_id).map(x => x.member_id));
    out.attendance = (att || []).map(x => ({ voter: x.member_id ? `m${x.member_id}` : null, name: x.name, staff: !!x.staff_id, joined: x.joined_at, online: !x.left_at && now - new Date(x.last_seen).getTime() < 150000, minutes: Math.round(x.seconds / 60) }));
    out.absent = ((roster as any).data || []).map((x: any) => x.member).filter((x: any) => x && !came.has(x.id)).map((x: any) => x.full_name);
    const F = fb || [];
    out.feedback = { count: F.length, avg: F.length ? Math.round(F.reduce((s, f) => s + f.stars, 0) / F.length * 10) / 10 : null, items: F.slice(0, 20) };
    out.polls = P.slice(0, 15).map(p => {
      const pa = A.filter(x => x.poll_id === p.id);
      return { id: p.id, kind: p.kind, question: p.question, total: pa.length, correctPct: p.kind === 'quiz' && pa.length ? Math.round(pa.filter(x => x.option === p.correct).length / pa.length * 100) : null };
    });
  }
  return out;
}

/** Uyga vazifa berilganda: guruh darsi — guruhga, ochiq dars — shu darsda qatnashganlarga */
// deno-lint-ignore no-explicit-any
async function bump(m: number, patch: Record<string, unknown> = {}) {
  const { data } = await admin.from('ka_meetings').select('rev').eq('id', m).single();
  await admin.from('ka_meetings').update({ ...patch, rev: (data?.rev || 0) + 1 }).eq('id', m);
}

async function classroom(action: string, a: Att, body: any) {
  const host = !!a.st, me = voterOf(a), m = a.m;
  const deny = () => json({ ok: false, error: 'Faqat ustoz uchun' }, 403);
  switch (action) {
    case 'state': break;
    case 'ask': {
      const text = clip(body.text, 500);
      if (text.length < 2) return json({ ok: false, error: 'Savolni yozing' });
      const { count } = await admin.from('ka_lesson_qa').select('id', { count: 'exact', head: true }).eq('meeting_id', m).eq('voter', me);
      if ((count || 0) >= 15) return json({ ok: false, error: 'Savollar soni chegarasiga yetdingiz' });
      await admin.from('ka_lesson_qa').insert({ meeting_id: m, voter: me, author_name: a.n, member_id: a.mb ?? null, text });
      break;
    }
    case 'qvote': {
      const { data: q } = await admin.from('ka_lesson_qa').select('id,voters').eq('id', Number(body.id)).eq('meeting_id', m).maybeSingle();
      if (q) await admin.from('ka_lesson_qa').update({ voters: q.voters.includes(me) ? q.voters.filter((v: string) => v !== me) : [...q.voters, me] }).eq('id', q.id);
      break;
    }
    case 'qmod': {
      const id = Number(body.id);
      const { data: q } = await admin.from('ka_lesson_qa').select('id,voter,answered,pinned').eq('id', id).eq('meeting_id', m).maybeSingle();
      if (!q) break;
      if (body.op === 'del' && (host || q.voter === me)) await admin.from('ka_lesson_qa').delete().eq('id', id);
      else if (!host) return deny();
      else if (body.op === 'answered') await admin.from('ka_lesson_qa').update({ answered: !q.answered, pinned: false }).eq('id', id);
      else if (body.op === 'pin') { await admin.from('ka_lesson_qa').update({ pinned: false }).eq('meeting_id', m); if (!q.pinned) await admin.from('ka_lesson_qa').update({ pinned: true }).eq('id', id); }
      break;
    }
    case 'hand': {
      if (body.up) await admin.from('ka_lesson_hands').upsert({ meeting_id: m, voter: me, name: a.n }, { onConflict: 'meeting_id,voter', ignoreDuplicates: true });
      else await admin.from('ka_lesson_hands').delete().eq('meeting_id', m).eq('voter', me);
      break;
    }
    case 'hand_lower': {
      if (!host) return deny();
      let q = admin.from('ka_lesson_hands').delete().eq('meeting_id', m);
      if (body.voter) {
        q = q.eq('voter', String(body.voter));
        const { data: hd } = await admin.from('ka_lesson_hands').select('name').eq('meeting_id', m).eq('voter', String(body.voter)).maybeSingle();
        if (hd) await spoke(m, String(body.voter), hd.name);
      }
      await q;
      break;
    }
    case 'answer': {
      const { data: p } = await admin.from('ka_lesson_polls').select('*').eq('id', Number(body.pollId)).eq('meeting_id', m).maybeSingle();
      const opt = Number(body.option);
      if (!p || p.closed_at) return json({ ok: false, error: 'Savol yopilgan' });
      const ms = Date.now() - new Date(p.opened_at).getTime();
      if (ms > p.duration_sec * 1000 + 1500) return json({ ok: false, error: 'Vaqt tugadi ⏰' });
      if (!(opt >= 0 && opt < p.options.length)) return json({ ok: false, error: 'Variant noto‘g‘ri' });
      const points = p.kind === 'quiz' && opt === p.correct ? 10 + Math.max(0, Math.round(10 * (1 - ms / (p.duration_sec * 1000)))) : 0;
      await admin.from('ka_lesson_answers').upsert({ poll_id: p.id, voter: me, name: a.n, member_id: a.mb ?? null, option: opt, ms, points }, { onConflict: 'poll_id,voter', ignoreDuplicates: true });
      break;
    }
    case 'poll_open': {
      if (!host) return deny();
      const kind = ['poll', 'quiz', 'pulse'].includes(body.kind) ? body.kind : 'poll';
      const options = kind === 'pulse' ? ['👍 Tushundim', '🤔 Qisman', '😕 Tushunmadim'] : (Array.isArray(body.options) ? body.options : []).map((o: unknown) => clip(o, 120)).filter(Boolean).slice(0, 6);
      const question = kind === 'pulse' ? (clip(body.question, 200) || 'Mavzu tushunarlimi?') : clip(body.question, 300);
      if (!question || options.length < 2) return json({ ok: false, error: 'Savol va kamida 2 ta variant kiriting' });
      const correct = kind === 'quiz' ? Number(body.correct) : null;
      if (kind === 'quiz' && !(correct! >= 0 && correct! < options.length)) return json({ ok: false, error: 'To‘g‘ri javobni belgilang' });
      await admin.from('ka_lesson_polls').update({ closed_at: new Date().toISOString() }).eq('meeting_id', m).is('closed_at', null);
      await admin.from('ka_lesson_polls').insert({ meeting_id: m, kind, question, options, correct, duration_sec: Math.min(600, Math.max(5, Number(body.duration) || 30)) });
      break;
    }
    // 📚 Uyga vazifa
    case 'hw_submit': {
      if (!a.mb) return json({ ok: false, error: 'Faqat o‘quvchi uchun' }, 403);
      const text = clip(body.text, 4000);
      if (text.length < 20) return json({ ok: false, error: 'Javob juda qisqa — kamida 1–2 gap yozing' });
      const { data: hw } = await admin.rpc('ka_lesson_homework', { p_meeting: m });
      // deno-lint-ignore no-explicit-any
      if (!(hw || []).some((h: any) => h.id === Number(body.homeworkId))) return json({ ok: false, error: 'Vazifa topilmadi' });
      return json(await hwSubmit(a.mb, Number(body.homeworkId), text));
    }
    case 'hw_give': {
      if (!host) return deny();
      const task = clip(body.task, 2000);
      if (task.length < 5) return json({ ok: false, error: 'Vazifani yozing' });
      const { data: mt } = await admin.from('ka_meetings').select('id,title,group_id').eq('id', m).single();
      const { data: hw, error } = await admin.from('ka_homework').insert({ group_id: mt?.group_id ?? null, source_meeting_id: m, title: task.slice(0, 120), description: task, created_by: a.st }).select('id').single();
      if (error) return json({ ok: false, error: error.message });
      const job = notifyHomework(hw.id, mt, task).catch(e => console.error('notifyHomework', e));
      // deno-lint-ignore no-explicit-any
      const rt = (globalThis as any).EdgeRuntime; if (rt?.waitUntil) rt.waitUntil(job); else await job;
      return json({ ok: true });
    }
    case 'hw_list': {
      if (!host) return deny();
      const [{ data: due }, { data: given }] = await Promise.all([
        admin.rpc('ka_lesson_homework', { p_meeting: m }),
        admin.from('ka_homework').select('*').eq('source_meeting_id', m).order('id')
      ]);
      // deno-lint-ignore no-explicit-any
      const all = [...(due || []), ...(given || [])] as any[];
      const ids = all.map(h => h.id);
      const { data: subs } = ids.length ? await admin.from('ka_hw_submissions').select('id,homework_id,text,score,created_at,member:ka_members(full_name)').in('homework_id', ids).order('created_at') : { data: [] };
      // deno-lint-ignore no-explicit-any
      const pack = (h: any) => ({ id: h.id, task: h.description || h.title, at: h.created_at, subs: (subs || []).filter((x: any) => x.homework_id === h.id).map((x: any) => ({ id: x.id, name: x.member?.full_name || '—', text: x.text, score: x.score, at: x.created_at })) });
      // deno-lint-ignore no-explicit-any
      const withMissing = async (h: any) => ({ ...pack(h), missing: (await hwMissing(h)).map(x => x.full_name) });
      return json({ ok: true, due: await Promise.all((due || []).map(withMissing)), given: await Promise.all((given || []).map(withMissing)) });
    }
    case 'hw_grade': {
      if (!host) return deny();
      const score = Math.round(Number(body.score));
      if (!(score >= 1 && score <= 5)) return json({ ok: false, error: 'Baho 1–5' });
      const { data: own } = await admin.from('ka_hw_submissions').select('id,hw:ka_homework(source_meeting_id,group_id)').eq('id', Number(body.subId)).maybeSingle();
      if (!own) return json({ ok: false, error: 'Javob topilmadi' });
      await hwGraded(own.id, score, clip(body.comment, 500) || null);
      return json({ ok: true });
    }
    case 'hw_nudge': {
      if (!host) return deny();
      const { data: hw } = await admin.rpc('ka_lesson_homework', { p_meeting: m });
      const { data: given } = await admin.from('ka_homework').select('id').eq('source_meeting_id', m);
      const ok = [...(hw || []), ...(given || [])].some((h: { id: number }) => h.id === Number(body.homeworkId));
      if (!ok) return json({ ok: false, error: 'Vazifa topilmadi' });
      return json({ ok: true, sent: await hwNudge(Number(body.homeworkId)) });
    }

    // 🎙 Yuzma-yuz savol-javob — alohida xonada (boshqalar ko'rmaydi/eshitmaydi)
    case 'f2f_start': {
      if (!host) return deny();
      { const { data: b } = await admin.from('ka_meetings').select('breakout').eq('id', m).single(); if (b?.breakout && new Date(b.breakout.until).getTime() > Date.now()) return json({ ok: false, error: 'Avval kichik guruhlarni yakunlang' }); }
      const ranked = await rankedSlots(m);
      // Navbat vaqti kelgan bo'lsa — o'sha vaqtdagi (viktorina reytingi bo'yicha) o'quvchi
      // deno-lint-ignore no-explicit-any
      const at = body.slotAt !== undefined ? ranked.find((x: any) => x.at === Number(body.slotAt)) : null;
      if (at?.voter) { body.voter = at.voter; body.name = at.name; }
      const voter = clip(body.voter, 40), name = clip(body.name, 80);
      if (!voter) return json({ ok: false, error: 'O‘quvchini tanlang' });
      const min = Math.min(30, Math.max(1, Number(body.min) || 5));
      const { data: mt } = await admin.from('ka_meetings').select('room').eq('id', m).single();
      const slots = ranked.map((x: any) => (body.slotAt !== undefined ? x.at === Number(body.slotAt) : x.voter === voter && !x.done) ? { ...x, done: true } : x);
      await ensureDrill(m).catch(e => console.error('drill', e));
      await bump(m, { f2f: { id: crypto.randomUUID().slice(0, 8), voter, name, until: new Date(Date.now() + min * 60000).toISOString(), room: `${mt?.room}-yy${crypto.randomUUID().slice(0, 6)}` }, slots });
      break;
    }
    // ⚡ Kutish viktorinasi: navbatdagi savol / javob
    case 'drill_q':
    case 'drill_answer': {
      if (host) return json({ ok: false, error: 'O‘quvchilar uchun' });
      const { data: mt } = await admin.from('ka_meetings').select('drill').eq('id', m).single();
      const qs = mt?.drill?.qs || [];
      if (!qs.length) return json({ ok: false, error: 'Viktorina tayyor emas' });
      const { data: row0 } = await admin.from('ka_meet_drill').select('*').eq('meeting_id', m).eq('voter', me).maybeSingle();
      const row = row0 || { meeting_id: m, voter: me, name: a.n, answered: [], score: 0, correct: 0, streak: 0 };
      let res: Record<string, unknown> = {};
      if (action === 'drill_answer') {
        const i = Number(body.i), o = Number(body.o);
        if (!(i >= 0 && i < qs.length) || row.answered.includes(i)) return json({ ok: false, error: 'Bu savolga javob berilgan' });
        const right = qs[i].a === o;
        row.answered = [...row.answered, i];
        row.streak = right ? row.streak + 1 : 0;
        const gain = right ? 10 + Math.min(row.streak - 1, 5) * 2 : 0;
        row.score += gain; if (right) row.correct++;
        await admin.from('ka_meet_drill').upsert({ ...row, name: a.n, updated_at: new Date().toISOString() });
        res = { right, a: qs[i].a, gain, streak: row.streak };
      }
      const ni = drillNext(qs, row.answered, me);
      return json({ ok: true, ...res, score: row.score, correct: row.correct, done: row.answered.length, n: qs.length,
        next: ni === null ? null : { i: ni, q: qs[ni].q, o: qs[ni].o } });
    }
    case 'f2f_more': {
      if (!host) return deny();
      const { data: mt } = await admin.from('ka_meetings').select('f2f').eq('id', m).single();
      if (mt?.f2f) await bump(m, { f2f: { ...mt.f2f, until: new Date(Math.max(Date.now(), new Date(mt.f2f.until).getTime()) + 60000).toISOString() } });
      break;
    }
    case 'f2f_stop': {
      if (!host) return deny();
      await bump(m, { f2f: null });
      break;
    }
    case 'f2f_token': {
      const { data: mt } = await admin.from('ka_meetings').select('f2f').eq('id', m).single();
      const f = mt?.f2f;
      if (!f || new Date(f.until).getTime() < Date.now()) return json({ ok: false, error: 'Suhbat tugagan' });
      if (!host && f.voter !== me) return deny();
      const cfg = await jaasConfig();
      if (!cfg) return json({ ok: false, error: 'Video sozlanmagan' });
      return json({ ok: true, domain: '8x8.vc', roomName: `${cfg.appId}/${f.room}`, id: f.id, until: f.until,
        jwt: await jaasJwt(cfg, f.room, { id: host ? String(a.st) : me, name: a.n, moderator: host }, 3600) });
    }
    case 'slot_set': {
      if (!host) return deny();
      const at = Number(body.at);
      const { data: mt } = await admin.from('ka_meetings').select('slots').eq('id', m).single();
      // deno-lint-ignore no-explicit-any
      let slots = (await rankedSlots(m)).filter((x: any) => x.at !== at);
      if (body.voter) slots = [...slots.filter((x: any) => x.voter !== body.voter || x.done), { at, voter: clip(body.voter, 40), name: clip(body.name, 80) }];
      await bump(m, { slots: slots.sort((x: any, y: any) => x.at - y.at) });
      break;
    }
    case 'slot_book': case 'slot_free': {
      const { data: mt } = await admin.from('ka_meetings').select('slots,slots_open,duration_min').eq('id', m).single();
      if (mt?.slots_open === false) return json({ ok: false, error: 'Navbatni ustoz belgilaydi' });
      // deno-lint-ignore no-explicit-any
      let slots = (await rankedSlots(m)).filter((x: any) => !(x.voter === me && !x.done));
      if (action === 'slot_book') {
        const at = Number(body.at);
        if (!(at >= 0 && at < (mt?.duration_min || 120) && at % 5 === 0)) return json({ ok: false, error: 'Vaqt noto‘g‘ri' });
        // deno-lint-ignore no-explicit-any
        if (slots.some((x: any) => x.at === at)) return json({ ok: false, error: 'Bu vaqt band — boshqasini tanlang' });
        slots = [...slots, { at, voter: me, name: a.n }];
      }
      // deno-lint-ignore no-explicit-any
      await bump(m, { slots: slots.sort((x: any, y: any) => x.at - y.at) });
      break;
    }
    case 'slots_open': {
      if (!host) return deny();
      await bump(m, { slots_open: !!body.v });
      break;
    }

    // 🎮 Viktorina o'yini: kitob savollar bazasidan ketma-ket savollar, tezlik uchun ball, oxirida shohsupa
    case 'game_books': {
      if (!host) return deny();
      const { data } = await admin.from('ka_tests').select('id,kind,title,draw_mcq,book:ka_books(title)').in('kind', ['book', 'mix']).eq('active', true).order('kind', { ascending: false }).order('id');
      // deno-lint-ignore no-explicit-any
      return json({ ok: true, list: (data || []).filter((t: any) => t.kind === 'mix' || (t.book && t.draw_mcq)).map((t: any) => ({ id: t.id, title: t.kind === 'mix' ? '🎲 Aralash — barcha kitoblar' : t.book.title })) });
    }
    case 'game_start': {
      if (!host) return deny();
      const { data: t } = await admin.from('ka_tests').select('id,kind,title,questions,book:ka_books(title)').eq('id', Number(body.testId)).maybeSingle();
      if (!t) return json({ ok: false, error: 'Test topilmadi' });
      const n = Math.min(20, Math.max(3, Number(body.count) || 10));
      // deno-lint-ignore no-explicit-any
      const short = (x: any) => x?.q && x?.ans && !x.w && x.ans.length <= 110 && x.q.length <= 280;
      // deno-lint-ignore no-explicit-any
      const bank = (t.kind === 'mix' ? (await mixBank()).bank : (t.questions || [])).filter(short) as any[];
      if (bank.length < 4) return json({ ok: false, error: 'Bu kitobda o‘yin uchun savollar yetarli emas' });
      // deno-lint-ignore no-explicit-any
      const qs = drawAttempt({ draw_mcq: n, draw_text: 0 }, new Set(), bank).filter((x: any) => Array.isArray(x.o) && x.a >= 0)
        // deno-lint-ignore no-explicit-any
        .map((x: any) => ({ q: clip(x.q, 300), o: x.o.map((o: string) => clip(o, 120)), a: x.a }));
      // deno-lint-ignore no-explicit-any
      const title = t.kind === 'mix' ? 'Aralash viktorina' : (t.book as any)?.title || t.title;
      await bump(m, { game: { title, qs, i: -1, sec: Math.min(60, Math.max(10, Number(body.sec) || 20)), done: false } });
      return classroom('game_next', a, {});
    }
    case 'game_next': {
      if (!host) return deny();
      const { data: mt } = await admin.from('ka_meetings').select('game').eq('id', m).single();
      const g = mt?.game; if (!g) return json({ ok: false, error: 'O‘yin boshlanmagan' });
      await admin.from('ka_lesson_polls').update({ closed_at: new Date().toISOString() }).eq('meeting_id', m).is('closed_at', null);
      g.i = (g.i ?? -1) + 1;
      if (g.i >= g.qs.length) { g.done = true; await bump(m, { game: g }); break; }
      const q = g.qs[g.i];
      await admin.from('ka_lesson_polls').insert({ meeting_id: m, kind: 'quiz', question: `🎮 ${g.i + 1}/${g.qs.length}. ${q.q}`, options: q.o, correct: q.a, duration_sec: g.sec });
      await bump(m, { game: g });
      break;
    }
    case 'game_end': {
      if (!host) return deny();
      await admin.from('ka_lesson_polls').update({ closed_at: new Date().toISOString() }).eq('meeting_id', m).is('closed_at', null);
      await bump(m, { game: null });
      break;
    }
    case 'poll_close': {
      if (!host) return deny();
      await admin.from('ka_lesson_polls').update({ closed_at: new Date().toISOString() }).eq('meeting_id', m).is('closed_at', null);
      break;
    }
    case 'set': {
      if (!host) return deny();
      const patch: Record<string, unknown> = {};
      if (Array.isArray(body.agenda)) patch.agenda = body.agenda.map((x: any) => ({ t: clip(x?.t ?? x, 160) })).filter((x: any) => x.t).slice(0, 20);
      if (body.step !== undefined) patch.agenda_step = Math.max(0, Number(body.step) || 0);
      if (body.step !== undefined) {
        const { data: cur } = await admin.from('ka_meetings').select('agenda_log,started_at,starts_at').eq('id', m).single();
        const sec = Math.max(0, Math.round((Date.now() - new Date(cur?.started_at || cur?.starts_at || Date.now()).getTime()) / 1000));
        patch.agenda_log = [...(cur?.agenda_log || []).filter((x: any) => x.step !== patch.agenda_step), { step: patch.agenda_step, sec }].slice(-40);
      }
      if (body.replayUrl !== undefined) patch.replay_url = /^https?:\/\//.test(String(body.replayUrl || '')) ? clip(body.replayUrl, 500) : null;
      if (Array.isArray(body.materials)) patch.materials = body.materials.map((x: any) => ({ title: clip(x?.title, 120), url: /^https?:\/\//.test(String(x?.url || '')) ? clip(x.url, 500) : '' })).filter((x: any) => x.title && x.url).slice(0, 15);
      if (body.announce !== undefined) patch.announce = clip(body.announce, 300) || null;
      if (body.timerSec !== undefined) { const t = Number(body.timerSec) || 0; patch.timer_end = t > 0 ? new Date(Date.now() + Math.min(t, 7200) * 1000).toISOString() : null; patch.timer_label = t > 0 ? clip(body.timerLabel, 80) || null : null; }
      if (body.bookId !== undefined) patch.book_id = Number(body.bookId) || null;
      if (body.gamePin !== undefined) { const pin = String(body.gamePin || '').replace(/\D/g, ''); patch.game_pin = pin.length >= 4 && pin.length <= 12 ? pin : null; }
      await bump(m, patch);
      break;
    }
    case 'feedback': {
      const stars = Math.round(Number(body.stars));
      if (!(stars >= 1 && stars <= 5)) return json({ ok: false, error: 'Baho 1–5' });
      await admin.from('ka_lesson_feedback').upsert({ meeting_id: m, voter: me, name: a.n, member_id: a.mb ?? null, stars, comment: clip(body.comment, 500) || null }, { onConflict: 'meeting_id,voter' });
      if (stars <= 2 || body.comment) {
        const { data: mt } = await admin.from('ka_meetings').select('title').eq('id', m).single();
        if (stars <= 2) await notifyStaff(`⭐ Dars bahosi: <b>${stars}/5</b> — ${esc(mt?.title || '')}\n👤 ${esc(a.n)}${body.comment ? `\n💬 ${esc(clip(body.comment, 500))}` : ''}`, ['admin']).catch(() => null);
      }
      return json({ ok: true });
    }
    case 'remind': {
      if (!host) return deny();
      const { data: mt } = await admin.from('ka_meetings').select('id,title,room,group_id').eq('id', m).single();
      if (!mt?.group_id) return json({ ok: false, error: 'Ochiq darsda guruh ro‘yxati yo‘q' });
      const [{ data: gm }, { data: att }] = await Promise.all([
        admin.from('ka_group_members').select('member:ka_members(id,chat_id,full_name,status)').eq('group_id', mt.group_id),
        admin.from('ka_attendance').select('member_id').eq('meeting_id', m)
      ]);
      const came = new Set((att || []).map(x => x.member_id));
      const btn = await meetButton('🎥 Darsga kirish', mt.id, mt.room);
      let n = 0;
      for (const x of (gm || []).map(g => g.member as any)) {
        if (!x?.chat_id || x.status !== 'active' || came.has(x.id)) continue;
        const r = await send(x.chat_id, `⏰ <b>${esc(x.full_name.split(' ').slice(-1)[0])}, dars ketyapti — sizni kutyapmiz!</b>\n🎥 ${esc(mt.title)}`, { reply_markup: { inline_keyboard: [[btn]] } }).catch(() => null);
        if (r?.ok) n++;
        await new Promise(r => setTimeout(r, 40));
      }
      return json({ ok: true, sent: n });
    }
    case 'summary': {
      const st = await lessonState(a, false) as any;
      const { data: att } = a.mb ? await admin.from('ka_attendance').select('seconds').eq('meeting_id', m).eq('member_id', a.mb).maybeSingle() : { data: null };
      const { data: fb } = await admin.from('ka_lesson_feedback').select('stars').eq('meeting_id', m).eq('voter', me).maybeSingle();
      const { data: my } = await admin.from('ka_lesson_answers').select('points,poll:ka_lesson_polls!inner(meeting_id,kind)').eq('voter', me).eq('poll.meeting_id', m);
      return json({ ok: true, minutes: Math.round((att?.seconds || 0) / 60), points: st?.my.points || 0, rank: st?.my.rank || 0, answered: (my || []).length,
        correct: (my || []).filter((x: any) => x.points > 0).length, quizzes: st?.my.quizzes || 0, rated: fb?.stars || null, board: st?.board || [] });
    }
    default: {
      const r = await plusAction(action, a, body, host, me, m);
      if (r) return r;
    }
  }
  return json(await lessonState(a, host) || { ok: false, error: 'Dars topilmadi' });
}

// ---------------- JaaS webhook ----------------
async function onWebhook(body: any) {
  const type = String(body.eventType || '');
  const fqn = String(body.fqn || body.data?.fqn || '');
  const room = fqn.includes('/') ? fqn.split('/').slice(1).join('/') : fqn;
  const { data: mt } = room ? await admin.from('ka_meetings').select('id,title,group_id').eq('room', room).maybeSingle() : { data: null };
  if (type === 'RECORDING_UPLOADED' && body.data?.preAuthenticatedLink) {
    await admin.from('ka_recordings').insert({
      meeting_id: mt?.id || null, room, url: body.data.preAuthenticatedLink,
      duration_sec: Number(body.data.durationSec || body.data.duration || 0) || null,
      expires_at: new Date(Date.now() + 24 * 3600_000).toISOString()
    });
    await notifyStaff(`🎬 <b>Dars yozuvi tayyor</b>${mt ? `: ${esc(mt.title)}` : ''}\n⚠️ Havola 24 soat amal qiladi — yuklab oling.\n${esc(body.data.preAuthenticatedLink)}`, ['admin', 'moderator']);
  }
  if (type === 'ROOM_DESTROYED' && mt) {
    await admin.from('ka_meetings').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('id', mt.id).neq('status', 'ended');
    await admin.from('ka_attendance').update({ left_at: new Date().toISOString() }).eq('meeting_id', mt.id).is('left_at', null);
  }
  return json({ ok: true });
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'POST kerak' }, 405);
  const url = new URL(req.url);
  const body = await req.json().catch(() => ({}));

  const hook = url.searchParams.get('hook');
  if (hook !== null) {
    const real = await getSecret('jaas_webhook_secret');
    if (!real || hook !== real) return json({ ok: false }, 403);
    return onWebhook(body);
  }

  const action = String(body.action || '');

  // Bir martalik: JaaS kalit juftligini serverda yaratish (shaxsiy kalit bazadan chiqmaydi, ochiq kalit qaytadi).
  // Faqat bazaning o'zidan (pg_net, cron_secret bilan) chaqiriladi.
  if (action === 'genkey') {
    const secret = await getSecret('cron_secret');
    if (!secret || req.headers.get('x-cron-secret') !== secret) return json({ ok: false }, 403);
    const existing = await getSecret('jaas_public_key');
    if (existing && !body.force) return json({ ok: true, existed: true, publicKey: existing });
    const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
    const pem = (der: ArrayBuffer, label: string) => `-----BEGIN ${label}-----\n${btoa(String.fromCharCode(...new Uint8Array(der))).match(/.{1,64}/g)!.join('\n')}\n-----END ${label}-----`;
    const priv = pem(await crypto.subtle.exportKey('pkcs8', kp.privateKey), 'PRIVATE KEY');
    const pub = pem(await crypto.subtle.exportKey('spki', kp.publicKey), 'PUBLIC KEY');
    await admin.from('ka_secrets').upsert([{ key: 'jaas_private_key', value: priv }, { key: 'jaas_public_key', value: pub }]);
    keyCache = null;
    return json({ ok: true, publicKey: pub });
  }

  try {
    // Davomat (token bilan — Telegram ichida ham, brauzerda ham ishlaydi)
    if (action === 'ping') {
      const a = await readAttend(body.t);
      if (!a) return json({ ok: false, error: 'token' }, 401);
      const ev = ['join', 'ping', 'leave'].includes(body.event) ? body.event : 'ping';
      await admin.rpc('ka_attend', { p_meeting: a.m, p_member: a.mb ?? null, p_staff: a.st ?? null, p_name: a.n, p_event: ev });
      return json({ ok: true });
    }

    // 🔗 Taklif havolasi (faqat ustoz): istalgan odam — ro'yxatdan o'tmagan bo'lsa ham — bir bosishda kiradi
    if (action === 'invite') {
      const a = await readAttend(body.t);
      if (!a?.st) return json({ ok: false, error: 'Faqat ustoz uchun' }, 403);
      const [base, bot] = await Promise.all([siteBase(), getSetting<string>('botUsername', '')]);
      return json({ ok: true, link: `${base}meet.html?g=${await guestCode(a.m)}`, tg: bot ? `https://t.me/${bot}?start=ls_${a.m}` : null });
    }
    if (action === 'guest_info' || action === 'guest') {
      const [idS, sig] = String(body.g || '').split('.');
      const id = Number(idS);
      if (!id || !sig || (await guestCode(id)) !== `${id}.${sig}`) return json({ ok: false, error: 'Havola noto‘g‘ri' }, 403);
      await admin.rpc('ka_close_stale_meetings').then(() => {}, () => {});
      const { data: mt } = await admin.from('ka_meetings').select('*').eq('id', id).maybeSingle();
      if (!mt) return json({ ok: false, error: 'Dars topilmadi' }, 404);
      if (mt.invite_member_id) return json({ ok: false, error: 'Bu shaxsiy qo‘ng‘iroq' }, 403);
      if (!joinWindowOk(mt)) return json({ ok: false, error: mt.status === 'ended' ? 'Dars yakunlangan' : `Dars ${fmtDate(mt.starts_at)} da boshlanadi — 15 daqiqa oldin kirish ochiladi` });
      if (action === 'guest_info') return json({ ok: true, title: mt.title, live: mt.status === 'live' });
      const name = String(body.name || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
      if (name.length < 2) return json({ ok: false, error: 'Ismingizni yozing' });
      const gid = crypto.randomUUID().slice(0, 8);
      const cfg = await jaasConfig();
      if (!cfg) {
        const jitsi = await getSetting<{ domain: string }>('jitsi', { domain: 'meet.jit.si' });
        return json({ ok: true, fallback: true, moderator: false, attendName: name, url: jitsiUrl(jitsi.domain, mt.room, name),
          attend: await attendToken({ m: mt.id, g: gid, n: `${name} (mehmon)`, e: Math.floor(Date.now() / 1000) + 12 * 3600 }),
          meeting: { id: mt.id, title: mt.title, status: mt.status, starts_at: mt.starts_at, duration_min: mt.duration_min } });
      }
      return tokenResponse(cfg, mt, { id: `g${gid}`, name, moderator: false }, { m: mt.id, g: gid, n: `${name} (mehmon)` });
    }

    if (action === 'catchup' || action === 'catchup_done') {
      const user = await verifyInitData(String(body.initData || ''), await botToken());
      if (!user?.id) return json({ ok: false, error: 'Ilovani Telegram bot ichidan oching' }, 401);
      const { data: member } = await admin.from('ka_members').select('id,full_name,status').eq('tg_user_id', user.id).maybeSingle();
      if (!member || member.status !== 'active') return json({ ok: false, error: 'Avval botda ro‘yxatdan o‘ting' }, 403);
      return catchup(action, member, Number(body.meetingId), body);
    }
    if (action === 'diag') {
      const a = await readAttend(body.t);
      if (a) console.log('meet-diag', JSON.stringify({ m: a.m, who: a.n, ev: String(body.ev || '').slice(0, 20), d: String(body.d || '').slice(0, 400), ua: String(body.ua || '').slice(0, 160) }));
      return json({ ok: true });
    }

    // Interaktiv sinf (davomat tokeni bilan)
    const CLASS = ['drill_q', 'drill_answer', 'hw_submit', 'hw_give', 'hw_list', 'hw_grade', 'hw_nudge', 'f2f_start', 'f2f_more', 'f2f_stop', 'f2f_token', 'slot_set', 'slot_book', 'slot_free', 'slots_open', 'game_books', 'game_start', 'game_next', 'game_end', 'state', 'ask', 'qvote', 'qmod', 'hand', 'hand_lower', 'answer', 'poll_open', 'poll_close', 'set', 'feedback', 'remind', 'summary', ...PLUS];
    if (CLASS.includes(action)) {
      const a = await readAttend(body.t);
      if (!a) return json({ ok: false, error: 'Sessiya tugadi — darsga qayta kiring' }, 401);
      return await classroom(action, a, body);
    }

    const staff = await callerStaff(req);
    if (action === 'status') {
      if (staff?.role !== 'admin') return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
      const cfg = await jaasConfig();
      if (!cfg) return json({ ok: true, configured: false });
      try { await signingKey(cfg.pem); } catch (e) { return json({ ok: true, configured: false, error: 'Shaxsiy kalit o‘qilmadi: ' + String((e as Error).message || e) }); }
      return json({ ok: true, configured: true, appId: cfg.appId, kid: cfg.kid });
    }

    if (['instant', 'token'].includes(action)) await admin.rpc('ka_close_stale_meetings').then(() => {}, () => {});
    const cfg = await jaasConfig();
    // JaaS kalitlari kiritilmaguncha — bepul meet.jit.si yangi oynada (davomat avtomatik yozilmaydi)
    // Bepul Jitsi (meet.jit.si): ilovaga joylab bo'lmaydi (5 daqiqa cheklovi) — alohida ochiladi,
    // lekin kirish davomatga yoziladi (davomat tokeni bilan)
    const fallback = async (mt: any, name: string, att: Omit<Att, 'e'>, moderator: boolean) => {
      const jitsi = await getSetting<{ domain: string }>('jitsi', { domain: 'meet.jit.si' });
      return json({
        ok: true, fallback: true, moderator, attendName: name, url: jitsiUrl(jitsi.domain, mt.room, name),
        attend: await attendToken({ ...att, e: Math.floor(Date.now() / 1000) + 12 * 3600 }),
        meeting: { id: mt.id, title: mt.title, status: mt.status, starts_at: mt.starts_at, duration_min: mt.duration_min }
      });
    };

    // ---- Xodim (CRM / PWA)
    if (staff && ['admin', 'moderator'].includes(staff.role)) {
      if (action === 'instant') {
        // Ikki marta bosilsa yoki ikki qurilmadan — yangi xona ochilmaydi, 3 daqiqa ichidagi o'sha darsga ulanadi
        let dq = admin.from('ka_meetings').select('*').eq('created_by', staff.id).neq('status', 'ended')
          .gte('starts_at', new Date(Date.now() - 3 * 60000).toISOString()).order('id', { ascending: false }).limit(1);
        const inviteId = body.memberId ? Number(body.memberId) : null;
        if (inviteId) {
          const { data: im } = await admin.from('ka_members').select('id').eq('id', inviteId).maybeSingle();
          if (!im) return json({ ok: false, error: 'Kitobxon topilmadi' }, 404);
        }
        dq = body.groupId ? dq.eq('group_id', Number(body.groupId)) : dq.is('group_id', null);
        dq = inviteId ? dq.eq('invite_member_id', inviteId) : dq.is('invite_member_id', null);
        const { data: dup } = await dq.maybeSingle();
        if (dup) {
          const live = dup.status === 'live' ? dup : await startMeeting(dup, staff.id);
          if (!cfg) return fallback(live, staff.full_name || 'Ustoz', { m: live.id, st: staff.id, n: staff.full_name || 'Ustoz' }, true);
          return tokenResponse(cfg, live, { id: staff.id, name: staff.full_name || 'Ustoz', moderator: true }, { m: live.id, st: staff.id, n: staff.full_name || 'Ustoz' });
        }
        const { data: mt, error } = await admin.from('ka_meetings').insert({
          group_id: body.groupId ? Number(body.groupId) : null, title: String(body.title || 'Tezkor dars').slice(0, 120),
          starts_at: new Date().toISOString(), duration_min: Number(body.duration) || 60, lobby: body.lobby !== false, record: !!body.record,
          created_by: staff.id, reminded: true, invite_member_id: body.groupId ? null : inviteId
        }).select('*').single();
        if (error) return json({ ok: false, error: error.message });
        const live = await startMeeting(mt, staff.id);
        if (!cfg) return fallback(live, staff.full_name || 'Ustoz', { m: live.id, st: staff.id, n: staff.full_name || 'Ustoz' }, true);
        return tokenResponse(cfg, live, { id: staff.id, name: staff.full_name || 'Ustoz', moderator: true }, { m: live.id, st: staff.id, n: staff.full_name || 'Ustoz' });
      }
      if (action === 'token' || action === 'end') {
        const { data: mt } = await admin.from('ka_meetings').select('*').eq('id', Number(body.meetingId)).maybeSingle();
        if (!mt) return json({ ok: false, error: 'Dars topilmadi' }, 404);
        if (!(await canHost(staff, mt))) return json({ ok: false, error: 'Bu dars sizning guruhingizniki emas' }, 403);
        if (action === 'end') {
          await admin.from('ka_meetings').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('id', mt.id);
          await admin.from('ka_attendance').update({ left_at: new Date().toISOString() }).eq('meeting_id', mt.id).is('left_at', null);
          return json({ ok: true });
        }
        const live = await startMeeting(mt, staff.id);
        if (!cfg) return fallback(live, staff.full_name || 'Ustoz', { m: live.id, st: staff.id, n: staff.full_name || 'Ustoz' }, true);
        return tokenResponse(cfg, live, { id: staff.id, name: staff.full_name || 'Ustoz', moderator: true }, { m: live.id, st: staff.id, n: staff.full_name || 'Ustoz' });
      }
    }


    // ---- A'zo (Telegram Mini App)
    if (action === 'token' && body.initData) {
      const user = await verifyInitData(String(body.initData), await botToken());
      if (!user?.id) return json({ ok: false, error: 'Ilovani Telegram bot ichidan oching' }, 401);
      const { data: member } = await admin.from('ka_members').select('id,full_name,status').eq('tg_user_id', user.id).maybeSingle();
      if (!member || member.status !== 'active') return json({ ok: false, error: 'Avval botda ro‘yxatdan o‘ting' }, 403);
      let { data: mt } = await admin.from('ka_meetings').select('*').eq('id', Number(body.meetingId)).maybeSingle();
      if (!mt) return json({ ok: false, error: 'Dars topilmadi' }, 404);
      // Eski (yakunlangan) dars havolasi bosilsa — hozir jonli ketayotgan darsga yo'naltiramiz
      if (mt.status === 'ended' && !mt.invite_member_id) {
        const { data: gm } = await admin.from('ka_group_members').select('group_id').eq('member_id', member.id);
        const gids = (gm || []).map(x => x.group_id);
        const { data: now } = await admin.from('ka_meetings').select('*').eq('status', 'live').is('invite_member_id', null)
          .or(gids.length ? `group_id.is.null,group_id.in.(${gids.join(',')})` : 'group_id.is.null')
          .order('started_at', { ascending: false }).limit(1).maybeSingle();
        if (now) mt = now;
      }
      // Guruh darsi — faqat guruh a'zolari; ochiq (tezkor) dars — barcha faol a'zolar
      if (mt.group_id) {
        const { data: gm } = await admin.from('ka_group_members').select('member_id').eq('group_id', mt.group_id).eq('member_id', member.id).maybeSingle();
        if (!gm) return json({ ok: false, error: 'Siz bu dars guruhida emassiz' }, 403);
      }
      // Shaxsiy video qo'ng'iroq — faqat taklif qilingan kitobxon
      if (mt.invite_member_id && mt.invite_member_id !== member.id) return json({ ok: false, error: 'Bu shaxsiy qo‘ng‘iroq sizga emas' }, 403);
      if (!joinWindowOk(mt)) {
        return json({ ok: false, error: mt.status === 'ended' ? 'Dars yakunlangan' : `Dars ${fmtDate(mt.starts_at)} da boshlanadi — 15 daqiqa oldin kirish ochiladi` });
      }
      // 📚 Uyga vazifa bajarilmagan bo'lsa — avval vazifa (darsga kirish sharti)
      const { data: pend } = await admin.rpc('ka_pending_homework', { p_meeting: mt.id, p_member: member.id });
      if (pend?.length) {
        return json({ ok: true, gate: { homework: (pend as any[]).map(h => ({ id: h.id, task: h.description || h.title })) },
          attend: await attendToken({ m: mt.id, mb: member.id, n: member.full_name, e: Math.floor(Date.now() / 1000) + 3 * 3600 }),
          meeting: { id: mt.id, title: mt.title } });
      }
      if (!cfg) return fallback(mt, member.full_name, { m: mt.id, mb: member.id, n: member.full_name }, false);
      return tokenResponse(cfg, mt, { id: `m${member.id}`, name: member.full_name, moderator: false }, { m: mt.id, mb: member.id, n: member.full_name });
    }

    return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
  } catch (e) {
    console.error(action, e);
    return json({ ok: false, error: String((e as Error)?.message || e) }, 500);
  }
});
