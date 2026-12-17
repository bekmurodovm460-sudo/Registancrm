// =========================================================
// 🎓 Jonli dars+ (12 ta imkoniyat):
//  😕 «Tushunmadim» o'lchagichi · 🎡 tasodifiy g'ildirak · 🎟 chiqish chiptasi · 👥 kichik guruhlar
//  🎭 rollarga bo'lib o'qish · ⚖️ munozara · ✍️ matnga birgalikda izoh · 📈 faollik indeksi + ota-onaga hisobot
//  🌟 dars yulduzi · 📼 o'tkazib yuborilgan darsni to'ldirish · 🤖 konspekt · 📂 dars shablonlari
// =========================================================
import { admin, esc, getSecret, getSetting, json, send, sleep } from '../_shared/common.ts';

// deno-lint-ignore no-explicit-any
type Any = any;
type Att = { m: number; mb?: number; st?: string; g?: string; n: string; e: number };
type Who = { id: string; name: string; moderator: boolean };

/** index.ts beradi: JaaS xona tokeni (kalit faqat serverda) */
export const CTX: { token: null | ((room: string, user: Who) => Promise<Record<string, unknown> | null>) } = { token: null };

export const PLUS = ['confuse', 'confuse_reset', 'wheel', 'spoke', 'exit_set', 'exit_submit', 'exit_to_next',
  'br_start', 'br_more', 'br_stop', 'br_token', 'roles_set', 'roles_next', 'roles_star', 'roles_end',
  'deb_start', 'deb_turn', 'deb_vote', 'deb_end', 'deb_clear', 'vote', 'psg_set', 'psg_clear', 'mark_add', 'mark_del',
  'engage', 'parent_report', 'mvp_open', 'mvp_close', 'mvp_clear', 'konspekt', 'konspekt_send',
  'tpl_list', 'tpl_save', 'tpl_apply', 'tpl_del', 'rpoll_add', 'rpoll_del'];

const clip = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);
const deny = () => json({ ok: false, error: 'Faqat ustoz uchun' }, 403);
const CONFUSE_MS = 5 * 60000;
const first = (n?: string) => String(n || '').trim().split(/\s+/).slice(-1)[0] || '';
const shuffle = <T>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const rid = () => crypto.randomUUID().slice(0, 6);

async function bump(m: number, patch: Record<string, unknown> = {}) {
  const { data } = await admin.from('ka_meetings').select('rev').eq('id', m).single();
  await admin.from('ka_meetings').update({ ...patch, rev: (data?.rev || 0) + 1 }).eq('id', m);
}
async function meeting(m: number, cols = '*') {
  const { data } = await admin.from('ka_meetings').select(cols).eq('id', m).single();
  return data as Any;
}
async function award(memberId: number | null | undefined, title: string, points: number, ref: string) {
  if (!memberId || points <= 0) return;
  await admin.from('ka_completions').insert({ member_id: memberId, kind: 'lesson', title, points, ref }).then(() => {}, () => {});
}
const memberOf = (voter: string) => (/^m\d+$/.test(voter) ? Number(voter.slice(1)) : null);

/** 🎤 Gapirganlar hisobi */
export async function spoke(m: number, voter: string, name: string) {
  const { data } = await admin.from('ka_lesson_speak').select('n').eq('meeting_id', m).eq('voter', voter).maybeSingle();
  if (data) await admin.from('ka_lesson_speak').update({ n: data.n + 1, last_at: new Date().toISOString(), name }).eq('meeting_id', m).eq('voter', voter);
  else await admin.from('ka_lesson_speak').insert({ meeting_id: m, voter, name, n: 1 });
}

/** Hozir darsda (onlayn) bo'lgan o'quvchilar */
async function online(m: number) {
  const { data } = await admin.from('ka_attendance').select('member_id,name,last_seen').eq('meeting_id', m).not('member_id', 'is', null).is('left_at', null)
    .gte('last_seen', new Date(Date.now() - 150000).toISOString());
  return (data || []).map(x => ({ voter: `m${x.member_id}`, name: x.name as string, mb: x.member_id as number }));
}

// ---------------------------------------------------------
// Holat (lessonState ga qo'shiladi)
// ---------------------------------------------------------
export async function plusState(mt: Any, a: Att, host: boolean, me: string, now: number) {
  const m = mt.id;
  const since = new Date(Math.max(now - CONFUSE_MS, mt.confuse_reset ? new Date(mt.confuse_reset).getTime() : 0)).toISOString();
  const br = mt.breakout && new Date(mt.breakout.until).getTime() > now ? mt.breakout : null;
  const needVotes = !!(mt.debate || mt.mvp);
  const [{ data: conf }, { data: ex }, { data: votes }, { data: marks }, { data: sp }, onl] = await Promise.all([
    admin.from('ka_lesson_confuse').select('voter').eq('meeting_id', m).gt('at', since),
    host ? admin.from('ka_lesson_exit').select('voter,name,answers,created_at').eq('meeting_id', m).eq('kind', 'exit').order('created_at')
      : admin.from('ka_lesson_exit').select('voter').eq('meeting_id', m).eq('kind', 'exit').eq('voter', me),
    needVotes ? admin.from('ka_lesson_votes').select('kind,voter,val').eq('meeting_id', m) : Promise.resolve({ data: [] as Any[] }),
    mt.passage ? admin.from('ka_lesson_marks').select('id,sent,kind,text,name,voter').eq('meeting_id', m).eq('passage', mt.passage.id).order('id').limit(400) : Promise.resolve({ data: [] as Any[] }),
    host ? admin.from('ka_lesson_speak').select('voter,name,n').eq('meeting_id', m) : Promise.resolve({ data: [] as Any[] }),
    host || mt.mvp?.open ? online(m) : Promise.resolve([] as { voter: string; name: string; mb: number }[])
  ]);
  const C = conf || [], V = (votes || []) as Any[];
  const out: Record<string, unknown> = {};
  out.confuse = { mine: C.some(x => x.voter === me), ...(host ? { n: C.length, online: onl.length, pct: onl.length ? Math.min(100, Math.round(C.length / onl.length * 100)) : 0 } : {}) };
  out.wheel = mt.wheel && now - new Date(mt.wheel.at).getTime() < 90000 ? { ...mt.wheel, mine: mt.wheel.voter === me } : null;
  const et = mt.exit_ticket;
  out.exit = et?.qs?.length ? { qs: et.qs, on: !!et.on, done: (ex || []).some((x: Any) => x.voter === me) } : null;
  if (host) out.exits = (ex || []).map((x: Any) => ({ name: x.name, answers: x.answers, at: x.created_at }));
  out.breakout = br ? {
    id: br.id, until: br.until, task: br.task, n: br.rooms.length,
    my: br.rooms.findIndex((r: Any) => r.voters.includes(me)),
    rooms: host ? br.rooms.map((r: Any) => r.names) : br.rooms.filter((r: Any) => r.voters.includes(me)).map((r: Any) => r.names)
  } : null;
  out.roles = mt.roles ? { title: mt.roles.title, cur: mt.roles.cur, list: mt.roles.list.map((x: Any) => ({ role: x.role, name: x.name, stars: x.stars || 0, mine: x.voter === me, voter: host ? x.voter : undefined })) } : null;
  if (mt.debate) {
    const d = mt.debate, dv = V.filter(x => x.kind === `deb:${d.id}`);
    const show = d.vote || d.closed;
    out.debate = { id: d.id, topic: d.topic, turn: d.turn, until: d.until, vote: !!d.vote, closed: !!d.closed,
      sides: d.sides.map((s: Any) => ({ name: s.name, names: s.names })), mySide: d.sides.findIndex((s: Any) => s.voters.includes(me)),
      myVote: dv.find(x => x.voter === me)?.val ?? null, counts: show ? [0, 1].map(i => dv.filter(x => x.val === String(i)).length) : null };
  } else out.debate = null;
  out.passage = mt.passage ? { id: mt.passage.id, title: mt.passage.title, sents: mt.passage.sents,
    marks: (marks || []).map((x: Any) => ({ id: x.id, sent: x.sent, kind: x.kind, text: x.text, name: x.name, mine: x.voter === me })) } : null;
  if (mt.mvp) {
    const mv = V.filter(x => x.kind === `mvp:${mt.mvp.id}`);
    out.mvp = { id: mt.mvp.id, open: !!mt.mvp.open, winner: mt.mvp.winner || null, myVote: mv.find(x => x.voter === me)?.val ?? null, total: mv.length,
      cands: mt.mvp.open ? onl.filter(x => x.voter !== me).map(x => ({ voter: x.voter, name: x.name })) : [] };
  } else out.mvp = null;
  if (host) {
    out.speak = (sp || []).sort((x: Any, y: Any) => y.n - x.n);
    out.readyPolls = mt.ready_polls || [];
    out.online = onl.map(x => ({ voter: x.voter, name: x.name }));
  }
  out.replay = mt.replay_url || null;
  out.konspekt = mt.konspekt || null;
  out.play = mt.play || null;   // 🎮 Darsdagi o'yin (ka-games)
  return out;
}

// ---------------------------------------------------------
// Amallar
// ---------------------------------------------------------
export async function plusAction(action: string, a: Att, body: Any, host: boolean, me: string, m: number): Promise<Response | null> {
  switch (action) {
    // 😕 Anonim «Tushunmadim»
    case 'confuse': {
      if (body.on) await admin.from('ka_lesson_confuse').upsert({ meeting_id: m, voter: me, at: new Date().toISOString() });
      else await admin.from('ka_lesson_confuse').delete().eq('meeting_id', m).eq('voter', me);
      return null;
    }
    case 'confuse_reset': {
      if (!host) return deny();
      await admin.from('ka_lesson_confuse').delete().eq('meeting_id', m);
      await bump(m, { confuse_reset: new Date().toISOString() });
      return null;
    }

    // 🎡 G'ildirak: kam gapirganlar ustun
    case 'wheel': {
      if (!host) return deny();
      const [onl, { data: sp }, mt] = await Promise.all([online(m), admin.from('ka_lesson_speak').select('voter,n').eq('meeting_id', m), meeting(m, 'f2f')]);
      const ppl = onl.filter(x => !(mt?.f2f?.voter === x.voter));
      if (!ppl.length) return json({ ok: false, error: 'Darsda onlayn o‘quvchi yo‘q' });
      const n = new Map((sp || []).map(x => [x.voter, x.n]));
      const min = Math.min(...ppl.map(x => n.get(x.voter) || 0));
      const pool = ppl.filter(x => (n.get(x.voter) || 0) === min);
      const pick = pool[Math.floor(Math.random() * pool.length)];
      await spoke(m, pick.voter, pick.name);
      await bump(m, { wheel: { id: rid(), voter: pick.voter, name: pick.name, at: new Date().toISOString(), pool: shuffle(ppl.map(x => x.name)).slice(0, 12) } });
      return null;
    }
    case 'spoke': {
      if (!host) return deny();
      const voter = clip(body.voter, 40);
      if (voter) await spoke(m, voter, clip(body.name, 80) || '—');
      return null;
    }

    // 🎟 Chiqish chiptasi
    case 'exit_set': {
      if (!host) return deny();
      const qs = (Array.isArray(body.qs) ? body.qs : []).map((q: unknown) => clip(q, 200)).filter(Boolean).slice(0, 3);
      await bump(m, { exit_ticket: qs.length ? { qs, on: !!body.on } : null });
      return null;
    }
    case 'exit_submit': {
      if (host) return json({ ok: false, error: 'O‘quvchilar uchun' });
      const mt = await meeting(m, 'exit_ticket');
      const qs = mt?.exit_ticket?.qs || [];
      if (!qs.length) return json({ ok: false, error: 'Chiqish chiptasi yo‘q' });
      const ans = (Array.isArray(body.answers) ? body.answers : []).map((x: unknown) => clip(x, 600));
      if (ans.length < qs.length || ans.some((x: string) => x.length < 2)) return json({ ok: false, error: 'Har bir savolga javob yozing' });
      await admin.from('ka_lesson_exit').upsert({ meeting_id: m, voter: me, member_id: a.mb ?? null, name: a.n, kind: 'exit', answers: ans.slice(0, qs.length) });
      if (a.mb) await admin.from('ka_attendance').update({ exit_ok: true }).eq('meeting_id', m).eq('member_id', a.mb);
      return null;
    }
    case 'exit_to_next': {
      if (!host) return deny();
      const [mt, { data: ex }] = await Promise.all([meeting(m, 'id,title,group_id,exit_ticket'), admin.from('ka_lesson_exit').select('answers').eq('meeting_id', m).eq('kind', 'exit')]);
      const qs: string[] = mt?.exit_ticket?.qs || [];
      let qi = qs.findIndex(q => /tushun|qiyin|savol/i.test(q));
      if (qi < 0) qi = qs.length - 1;
      const seen = new Set<string>();
      const items = (ex || []).map(x => clip((x.answers || [])[qi], 140)).filter(t => t.length > 3 && !/^(yo['‘’]?q|hech|nimadir|-+)$/i.test(t))
        .filter(t => { const k = t.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 6);
      if (!items.length) return json({ ok: false, error: 'Chiptalarda «tushunarsiz» javoblar yo‘q' });
      let next: Any = null;
      if (mt?.group_id) {
        const { data } = await admin.from('ka_meetings').select('id,title,agenda,starts_at').eq('group_id', mt.group_id).neq('status', 'ended').neq('id', m)
          .gt('starts_at', new Date().toISOString()).order('starts_at').limit(1).maybeSingle();
        next = data;
      }
      if (next) {
        const agenda = [{ t: `🔁 O‘tgan darsdan takrorlash: ${items.join('; ').slice(0, 150)}` }, ...(next.agenda || [])].slice(0, 20);
        await admin.from('ka_meetings').update({ agenda }).eq('id', next.id);
      }
      return json({ ok: true, items, next: next ? { title: next.title, starts_at: next.starts_at } : null });
    }

    // 👥 Kichik guruhlar
    case 'br_start': {
      if (!host) return deny();
      const mt = await meeting(m, 'room,f2f,breakout');
      if (mt?.f2f && new Date(mt.f2f.until).getTime() > Date.now()) return json({ ok: false, error: 'Avval yuzma-yuz suhbatni yakunlang' });
      const ppl = shuffle(await online(m));
      if (ppl.length < 2) return json({ ok: false, error: 'Guruhlarga bo‘lish uchun kamida 2 ta onlayn o‘quvchi kerak' });
      const n = Math.max(2, Math.min(8, Number(body.n) || 2, ppl.length));
      const rooms = Array.from({ length: n }, () => ({ voters: [] as string[], names: [] as string[] }));
      ppl.forEach((p, i) => { rooms[i % n].voters.push(p.voter); rooms[i % n].names.push(p.name); });
      const min = Math.min(30, Math.max(2, Number(body.min) || 7));
      const id = rid();
      await bump(m, { breakout: { id, until: new Date(Date.now() + min * 60000).toISOString(), task: clip(body.task, 300) || null, rooms, base: `${mt.room}-br${id}` } });
      return null;
    }
    case 'br_more': {
      if (!host) return deny();
      const mt = await meeting(m, 'breakout');
      if (mt?.breakout) await bump(m, { breakout: { ...mt.breakout, until: new Date(Math.max(Date.now(), new Date(mt.breakout.until).getTime()) + 120000).toISOString() } });
      return null;
    }
    case 'br_stop': {
      if (!host) return deny();
      await bump(m, { breakout: null });
      return null;
    }
    case 'br_token': {
      const mt = await meeting(m, 'breakout');
      const b = mt?.breakout;
      if (!b || new Date(b.until).getTime() < Date.now()) return json({ ok: false, error: 'Guruh ishi tugagan' });
      const i = host ? Number(body.room) : b.rooms.findIndex((r: Any) => r.voters.includes(me));
      if (!(i >= 0 && i < b.rooms.length)) return json({ ok: false, error: 'Siz guruhga kirmagansiz' });
      const tok = CTX.token ? await CTX.token(`${b.base}${i + 1}`, { id: host ? String(a.st) : me, name: a.n, moderator: host }) : null;
      if (!tok) return json({ ok: false, error: 'Video sozlanmagan' });
      return json({ ok: true, ...tok, id: `${b.id}:${i}`, room: i, until: b.until });
    }

    // 🎭 Rollarga bo'lib o'qish
    case 'roles_set': {
      if (!host) return deny();
      const roles = (Array.isArray(body.roles) ? body.roles : []).map((r: unknown) => clip(r, 60)).filter(Boolean).slice(0, 12);
      if (!roles.length) return json({ ok: false, error: 'Rollarni yozing' });
      const [ppl, { data: sp }] = await Promise.all([online(m), admin.from('ka_lesson_speak').select('voter,n').eq('meeting_id', m)]);
      if (!ppl.length) return json({ ok: false, error: 'Darsda onlayn o‘quvchi yo‘q' });
      const n = new Map((sp || []).map(x => [x.voter, x.n]));
      const order = shuffle(ppl).sort((x, y) => (n.get(x.voter) || 0) - (n.get(y.voter) || 0));
      const list = roles.map((role: string, i: number) => ({ role, voter: order[i % order.length].voter, name: order[i % order.length].name, stars: 0 }));
      await bump(m, { roles: { title: clip(body.title, 120) || 'Rollarga bo‘lib o‘qish', cur: 0, list } });
      await spoke(m, list[0].voter, list[0].name);
      return null;
    }
    case 'roles_next': {
      if (!host) return deny();
      const mt = await meeting(m, 'roles');
      const r = mt?.roles; if (!r) return null;
      const i = Math.max(0, Math.min(r.list.length - 1, Number(body.i)));
      if (i !== r.cur) await spoke(m, r.list[i].voter, r.list[i].name);
      await bump(m, { roles: { ...r, cur: i } });
      return null;
    }
    case 'roles_star': {
      if (!host) return deny();
      const mt = await meeting(m, 'roles');
      const r = mt?.roles; const i = Number(body.i);
      if (!r?.list[i]) return null;
      r.list[i].stars = Math.max(0, Math.min(5, Math.round(Number(body.stars) || 0)));
      await bump(m, { roles: r });
      return null;
    }
    case 'roles_end': {
      if (!host) return deny();
      const mt = await meeting(m, 'roles,title');
      for (const x of mt?.roles?.list || []) if (x.stars) await award(memberOf(x.voter), `🎭 «${x.role}» roli — ${String(mt.title).slice(0, 60)}`, x.stars, `role:${m}:${x.voter}:${x.role}`.slice(0, 120));
      await bump(m, { roles: null });
      return null;
    }

    // ⚖️ Munozara
    case 'deb_start': {
      if (!host) return deny();
      const topic = clip(body.topic, 300);
      if (topic.length < 3) return json({ ok: false, error: 'Munozara mavzusini yozing' });
      const ppl = shuffle(await online(m));
      if (ppl.length < 2) return json({ ok: false, error: 'Kamida 2 ta onlayn o‘quvchi kerak' });
      const sides = [clip(body.a, 40) || '✅ Ha (tarafdor)', clip(body.b, 40) || '❌ Yo‘q (qarshi)'].map(name => ({ name, voters: [] as string[], names: [] as string[] }));
      ppl.forEach((p, i) => { sides[i % 2].voters.push(p.voter); sides[i % 2].names.push(p.name); });
      await bump(m, { debate: { id: rid(), topic, sides, turn: null, until: null, vote: false, closed: false } });
      return null;
    }
    case 'deb_turn': {
      if (!host) return deny();
      const mt = await meeting(m, 'debate');
      if (!mt?.debate) return null;
      const side = Number(body.side);
      const sec = Math.min(600, Math.max(15, Number(body.sec) || 90));
      await bump(m, { debate: { ...mt.debate, turn: side === 0 || side === 1 ? side : null, until: side === 0 || side === 1 ? new Date(Date.now() + sec * 1000).toISOString() : null } });
      return null;
    }
    case 'deb_vote': case 'deb_end': {
      if (!host) return deny();
      const mt = await meeting(m, 'debate');
      if (!mt?.debate) return null;
      await bump(m, { debate: { ...mt.debate, turn: null, until: null, vote: action === 'deb_vote', closed: action === 'deb_end' } });
      return null;
    }
    case 'deb_clear': {
      if (!host) return deny();
      await bump(m, { debate: null });
      return null;
    }
    // 🗳 Ovoz: munozara yoki dars yulduzi
    case 'vote': {
      const mt = await meeting(m, 'debate,mvp');
      if (body.kind === 'deb') {
        const d = mt?.debate;
        if (!d?.vote) return json({ ok: false, error: 'Ovoz berish yopiq' });
        const val = String(Number(body.val) === 1 ? 1 : 0);
        await admin.from('ka_lesson_votes').upsert({ meeting_id: m, kind: `deb:${d.id}`, voter: me, val });
      } else if (body.kind === 'mvp') {
        const v = mt?.mvp;
        if (!v?.open) return json({ ok: false, error: 'Ovoz berish yopiq' });
        const val = clip(body.val, 40);
        if (!val || val === me) return json({ ok: false, error: 'O‘zingizga ovoz berib bo‘lmaydi 🙂' });
        if (!(await online(m)).some(x => x.voter === val)) return json({ ok: false, error: 'Bu o‘quvchi darsda emas' });
        await admin.from('ka_lesson_votes').upsert({ meeting_id: m, kind: `mvp:${v.id}`, voter: me, val });
      } else return json({ ok: false, error: 'Noma’lum ovoz' });
      return null;
    }

    // ✍️ Matnga birgalikda izoh
    case 'psg_set': {
      if (!host) return deny();
      const text = String(body.text || '').replace(/\r/g, '').trim().slice(0, 8000);
      if (text.length < 20) return json({ ok: false, error: 'Parcha juda qisqa' });
      const sents = text.split(/\n+/).flatMap(p => p.match(/[^.!?…]+[.!?…]+["»”]?|[^.!?…]+$/g) || []).map(x => x.trim()).filter(Boolean).slice(0, 150);
      await bump(m, { passage: { id: rid(), title: clip(body.title, 120) || 'Matn parchasi', sents } });
      return null;
    }
    case 'psg_clear': {
      if (!host) return deny();
      await bump(m, { passage: null });
      return null;
    }
    case 'mark_add': {
      const mt = await meeting(m, 'passage');
      const p = mt?.passage;
      const sent = Number(body.sent), kind = ['hl', 'q', 'note'].includes(body.kind) ? body.kind : 'hl';
      if (!p || !(sent >= 0 && sent < p.sents.length)) return json({ ok: false, error: 'Matn topilmadi' });
      const text = clip(body.text, 300);
      if (kind !== 'hl' && text.length < 2) return json({ ok: false, error: 'Izoh yoki savolni yozing' });
      const { count } = await admin.from('ka_lesson_marks').select('id', { count: 'exact', head: true }).eq('meeting_id', m).eq('voter', me);
      if ((count || 0) >= 40) return json({ ok: false, error: 'Izohlar soni chegarasiga yetdingiz' });
      if (kind === 'hl') {
        const { data: ex } = await admin.from('ka_lesson_marks').select('id').eq('meeting_id', m).eq('passage', p.id).eq('voter', me).eq('sent', sent).eq('kind', 'hl').maybeSingle();
        if (ex) { await admin.from('ka_lesson_marks').delete().eq('id', ex.id); return null; }
      }
      await admin.from('ka_lesson_marks').insert({ meeting_id: m, passage: p.id, sent, voter: me, name: a.n, kind, text: text || null });
      return null;
    }
    case 'mark_del': {
      let q = admin.from('ka_lesson_marks').delete().eq('meeting_id', m).eq('id', Number(body.id));
      if (!host) q = q.eq('voter', me);
      await q;
      return null;
    }

    // 📈 Faollik indeksi va ota-onaga hisobot
    case 'engage': {
      if (!host) return deny();
      return json({ ok: true, ...(await engagement(m)) });
    }
    case 'parent_report': {
      if (!host) return deny();
      return json({ ok: true, ...(await parentReport(m)) });
    }

    // 🌟 Dars yulduzi
    case 'mvp_open': {
      if (!host) return deny();
      await bump(m, { mvp: { id: rid(), open: true } });
      return null;
    }
    case 'mvp_close': {
      if (!host) return deny();
      const mt = await meeting(m, 'mvp,title');
      if (!mt?.mvp?.open) return null;
      const { data: v } = await admin.from('ka_lesson_votes').select('val').eq('meeting_id', m).eq('kind', `mvp:${mt.mvp.id}`);
      const cnt = new Map<string, number>(); (v || []).forEach(x => cnt.set(x.val, (cnt.get(x.val) || 0) + 1));
      const best = [...cnt.entries()].sort((x, y) => y[1] - x[1])[0];
      let winner = null;
      if (best) {
        const mb = memberOf(best[0]);
        const { data: who } = mb ? await admin.from('ka_members').select('full_name').eq('id', mb).maybeSingle() : { data: null };
        winner = { voter: best[0], name: who?.full_name || '—', votes: best[1], total: (v || []).length };
        await award(mb, `🌟 Dars yulduzi — ${String(mt.title).slice(0, 80)}`, 10, `mvp:${m}`);
      }
      await bump(m, { mvp: { ...mt.mvp, open: false, winner } });
      return null;
    }
    case 'mvp_clear': {
      if (!host) return deny();
      await bump(m, { mvp: null });
      return null;
    }

    // 🤖 Konspekt
    case 'konspekt': {
      if (!host) return deny();
      const { text, ai } = await buildKonspekt(m);
      await bump(m, { konspekt: text });
      return json({ ok: true, text, ai });
    }
    case 'konspekt_send': {
      if (!host) return deny();
      return json({ ok: true, sent: await sendKonspekt(m) });
    }

    // 📂 Shablonlar va tayyor savollar
    case 'tpl_list': {
      if (!host) return deny();
      const { data } = await admin.from('ka_lesson_templates').select('id,title,agenda,polls,exit_qs,passage,created_at').order('id', { ascending: false }).limit(50);
      return json({ ok: true, list: (data || []).map(t => ({ id: t.id, title: t.title, steps: (t.agenda || []).length, polls: (t.polls || []).length, exit: (t.exit_qs || []).length, passage: !!t.passage, at: t.created_at })) });
    }
    case 'tpl_save': {
      if (!host) return deny();
      const title = clip(body.title, 120);
      if (title.length < 2) return json({ ok: false, error: 'Shablon nomini yozing' });
      const [mt, { data: polls }] = await Promise.all([meeting(m, 'agenda,materials,ready_polls,exit_ticket,passage'),
        admin.from('ka_lesson_polls').select('kind,question,options,correct,duration_sec').eq('meeting_id', m).in('kind', ['quiz', 'poll']).order('id')]);
      const seen = new Set<string>();
      const P = [...(mt?.ready_polls || []), ...(polls || []).filter(p => !/^🎮 /.test(p.question)).map(p => ({ kind: p.kind, question: p.question, options: p.options, correct: p.correct, duration: p.duration_sec }))]
        .filter(p => { if (seen.has(p.question)) return false; seen.add(p.question); return true; }).slice(0, 30);
      const { error } = await admin.from('ka_lesson_templates').insert({ title, agenda: mt?.agenda || [], materials: mt?.materials || [], polls: P,
        exit_qs: mt?.exit_ticket?.qs || [], passage: mt?.passage ? { title: mt.passage.title, sents: mt.passage.sents } : null, created_by: a.st });
      if (error) return json({ ok: false, error: error.message });
      return json({ ok: true });
    }
    case 'tpl_apply': {
      if (!host) return deny();
      const { data: t } = await admin.from('ka_lesson_templates').select('*').eq('id', Number(body.id)).maybeSingle();
      if (!t) return json({ ok: false, error: 'Shablon topilmadi' });
      const patch: Record<string, unknown> = { agenda: t.agenda || [], agenda_step: 0, materials: t.materials || [], ready_polls: t.polls || [] };
      if ((t.exit_qs || []).length) patch.exit_ticket = { qs: t.exit_qs, on: false };
      if (t.passage) patch.passage = { id: rid(), ...t.passage };
      await bump(m, patch);
      return null;
    }
    case 'tpl_del': {
      if (!host) return deny();
      await admin.from('ka_lesson_templates').delete().eq('id', Number(body.id));
      return json({ ok: true });
    }
    case 'rpoll_add': case 'rpoll_del': {
      if (!host) return deny();
      const mt = await meeting(m, 'ready_polls');
      let list = (mt?.ready_polls || []) as Any[];
      if (action === 'rpoll_del') list = list.filter((_, i) => i !== Number(body.i));
      else {
        const kind = body.kind === 'poll' ? 'poll' : 'quiz';
        const options = (Array.isArray(body.options) ? body.options : []).map((o: unknown) => clip(o, 120)).filter(Boolean).slice(0, 6);
        const question = clip(body.question, 300);
        if (!question || options.length < 2) return json({ ok: false, error: 'Savol va kamida 2 ta variant kiriting' });
        const correct = kind === 'quiz' ? Number(body.correct) : null;
        if (kind === 'quiz' && !(correct! >= 0 && correct! < options.length)) return json({ ok: false, error: 'To‘g‘ri javobni belgilang' });
        list = [...list, { kind, question, options, correct, duration: Math.min(600, Math.max(5, Number(body.duration) || 30)) }].slice(0, 30);
      }
      await bump(m, { ready_polls: list });
      return null;
    }
  }
  return json({ ok: false, error: 'Noma’lum amal' }, 400);
}

// ---------------------------------------------------------
// 📈 Faollik indeksi (0–100)
// ---------------------------------------------------------
async function engagement(m: number) {
  const mt = await meeting(m, 'id,title,group_id,duration_min,started_at,ended_at,status');
  const [{ data: att }, { data: polls }, { data: qa }, { data: sp }, { data: ex }, { data: mk }, roster] = await Promise.all([
    admin.from('ka_attendance').select('member_id,name,seconds,exit_ok,source').eq('meeting_id', m).not('member_id', 'is', null),
    admin.from('ka_lesson_polls').select('id,kind,correct').eq('meeting_id', m),
    admin.from('ka_lesson_qa').select('voter').eq('meeting_id', m),
    admin.from('ka_lesson_speak').select('voter,n').eq('meeting_id', m),
    admin.from('ka_lesson_exit').select('voter').eq('meeting_id', m).eq('kind', 'exit'),
    admin.from('ka_lesson_marks').select('voter').eq('meeting_id', m),
    mt?.group_id ? admin.from('ka_group_members').select('member:ka_members(id,full_name,status)').eq('group_id', mt.group_id) : Promise.resolve({ data: [] as Any[] })
  ]);
  const P = (polls || []).filter(p => p.kind !== 'pulse'), Q = P.filter(p => p.kind === 'quiz');
  const { data: ans } = P.length ? await admin.from('ka_lesson_answers').select('voter,poll_id,points').in('poll_id', P.map(p => p.id)) : { data: [] as Any[] };
  const lessonMin = mt?.started_at && mt?.ended_at ? Math.max(10, (new Date(mt.ended_at).getTime() - new Date(mt.started_at).getTime()) / 60000)
    : mt?.started_at ? Math.max(10, (Date.now() - new Date(mt.started_at).getTime()) / 60000) : mt?.duration_min || 60;
  const cnt = (rows: Any[] | null, v: string) => (rows || []).filter(x => x.voter === v).length;
  const spk = new Map((sp || []).map(x => [x.voter, x.n]));
  const rows = (att || []).filter(x => x.source !== 'catchup').map(x => {
    const v = `m${x.member_id}`;
    const my = (ans || []).filter((y: Any) => y.voter === v);
    const minutes = Math.round(x.seconds / 60);
    const pAtt = Math.min(1, minutes / (lessonMin * 0.8)) * 30;
    const pQuiz = P.length ? (my.length / P.length) * 20 + (Q.length ? my.filter((y: Any) => y.points > 0).length / Q.length * 10 : 10) : 15;
    const s = spk.get(v) || 0, asked = cnt(qa, v) + cnt(mk, v);
    const pVoice = Math.min(s, 2) * 7.5, pAsk = Math.min(asked, 3) * 5;
    const exitOk = x.exit_ok || cnt(ex, v) > 0;
    const idx = Math.round(Math.min(100, pAtt + pQuiz + pVoice + pAsk + (exitOk ? 10 : 0)));
    return { member_id: x.member_id, voter: v, name: x.name, minutes, answered: my.length, polls: P.length, correct: my.filter((y: Any) => y.points > 0).length, quizzes: Q.length, spoke: s, asked, exit: exitOk, idx };
  }).sort((x, y) => y.idx - x.idx);
  const came = new Set((att || []).map(x => x.member_id));
  const absent = ((roster as Any).data || []).map((x: Any) => x.member).filter((x: Any) => x && x.status === 'active' && !came.has(x.id)).map((x: Any) => ({ member_id: x.id, name: x.full_name }));
  const avg = rows.length ? Math.round(rows.reduce((s, r) => s + r.idx, 0) / rows.length) : 0;
  return { title: mt?.title, rows, absent, avg, polls: P.length };
}
const idxLabel = (n: number) => (n >= 80 ? '🔥 juda faol' : n >= 60 ? '👍 faol' : n >= 40 ? '🙂 o‘rtacha' : '😴 sust');

async function parentReport(m: number) {
  const e = await engagement(m);
  const ids = [...e.rows.map(r => r.member_id), ...e.absent.map((x: Any) => x.member_id)];
  if (!ids.length) return { sent: 0, kids: 0 };
  const { data: rels } = await admin.from('ka_relatives').select('member_id,chat_id,relation').in('member_id', ids).eq('notify', true).not('chat_id', 'is', null);
  const app = await getSetting<string>('miniAppUrl', '');
  let sent = 0;
  const kids = new Set<number>();
  for (const r of rels || []) {
    const row = e.rows.find(x => x.member_id === r.member_id), ab = e.absent.find((x: Any) => x.member_id === r.member_id);
    const kid = ['Ota', 'Ona'].includes(r.relation) ? 'Farzandingiz' : r.relation === 'Buvi' || r.relation === 'Bobo' ? 'Nabirangiz' : 'Yaqiningiz';
    let text = '';
    if (row) {
      text = `📊 <b>Dars hisoboti</b> — «${esc(e.title)}»\n\n👤 ${kid} <b>${esc(first(row.name))}</b>:\n⏱ Darsda: <b>${row.minutes} daqiqa</b>\n📈 Faollik indeksi: <b>${row.idx}/100</b> — ${idxLabel(row.idx)}`
        + (row.polls ? `\n✅ Savollarga javob: ${row.answered}/${row.polls}${row.quizzes ? ` · to‘g‘ri: ${row.correct}` : ''}` : '')
        + `\n🎤 Darsda gapirdi: ${row.spoke} marta\n❓ Savol/izoh yozdi: ${row.asked}\n🎟 Chiqish chiptasi: ${row.exit ? '✅ to‘ldirdi' : '— to‘ldirmadi'}`
        + `\n\n👥 Guruh o‘rtachasi: ${e.avg}/100${row.idx < 40 ? '\n\n💡 Uyda bugungi mavzu haqida 5 daqiqa suhbatlashib ko‘ring — bu juda yordam beradi.' : row.idx >= 80 ? '\n\n🌟 Maqtab qo‘ying — bugun ajoyib qatnashdi!' : ''}`;
    } else if (ab) {
      text = `❗️ <b>${kid} ${esc(first(ab.name))}</b> bugungi «${esc(e.title)}» darsiga qatnashmadi.\n\n📼 Darsni ilovadagi «O‘tkazib yuborilgan darslar» bo‘limida to‘ldirib olishi mumkin — qisqa test va mulohazadan so‘ng davomatga yoziladi.`;
    } else continue;
    const ok = await send(r.chat_id, text, app && ab ? { reply_markup: { inline_keyboard: [[{ text: '📼 Darsni to‘ldirish', web_app: { url: `${app}#missed` } }]] } } : {}).catch(() => null);
    if (ok?.ok) { sent++; kids.add(r.member_id); }
    await sleep(40);
  }
  return { sent, kids: kids.size };
}

// ---------------------------------------------------------
// 🤖 Konspekt: dars ma'lumotlaridan (reja, savollar, testlar, izohlar, chiptalar, vazifa)
// AI kaliti bo'lsa — Claude chiroyli konspekt yozadi, bo'lmasa tuzilgan konspekt
// ---------------------------------------------------------
async function buildKonspekt(m: number) {
  const [mt, { data: qa }, { data: polls }, { data: marks }, { data: ex }, { data: hw }] = await Promise.all([
    meeting(m, 'title,agenda,materials,passage,exit_ticket,book:ka_books(title,author)'),
    admin.from('ka_lesson_qa').select('text,answered,voters').eq('meeting_id', m).order('id'),
    admin.from('ka_lesson_polls').select('kind,question,options,correct').eq('meeting_id', m).eq('kind', 'quiz').order('id'),
    admin.from('ka_lesson_marks').select('sent,kind,text').eq('meeting_id', m).order('id').limit(200),
    admin.from('ka_lesson_exit').select('answers').eq('meeting_id', m).eq('kind', 'exit'),
    admin.from('ka_homework').select('description,title').eq('source_meeting_id', m)
  ]);
  const L: string[] = [];
  L.push(`📒 ${mt?.title || 'Dars'}${mt?.book ? ` — «${mt.book.title}»${mt.book.author ? `, ${mt.book.author}` : ''}` : ''}`);
  if ((mt?.agenda || []).length) L.push('\n🗺 Dars rejasi:', ...mt.agenda.map((x: Any, i: number) => `${i + 1}. ${x.t}`));
  const Qz = (polls || []).filter(p => p.correct !== null && p.options?.[p.correct]);
  if (Qz.length) L.push('\n✅ Darsdagi savollar va to‘g‘ri javoblar:', ...Qz.slice(0, 15).map(p => `• ${String(p.question).replace(/^🎮 \d+\/\d+\. /, '')} — ${p.options[p.correct]}`));
  const top = (qa || []).sort((x, y) => (y.voters?.length || 0) - (x.voters?.length || 0)).slice(0, 8);
  if (top.length) L.push('\n❓ O‘quvchilar so‘ragan savollar:', ...top.map(q => `• ${q.text}${q.answered ? ' (javob berildi)' : ''}`));
  if (mt?.passage) {
    const hl = new Map<number, number>(); (marks || []).filter(x => x.kind === 'hl').forEach(x => hl.set(x.sent, (hl.get(x.sent) || 0) + 1));
    const best = [...hl.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4).map(([i]) => mt.passage.sents[i]).filter(Boolean);
    if (best.length) L.push(`\n✍️ «${mt.passage.title}» dan eng ko‘p belgilangan fikrlar:`, ...best.map((s: string) => `• ${s}`));
    const qs = (marks || []).filter(x => x.kind === 'q' && x.text).slice(0, 5);
    if (qs.length) L.push('Matn bo‘yicha savollar:', ...qs.map(x => `• ${x.text}`));
  }
  const unclear = (ex || []).map(x => (x.answers || [])[1]).filter((t: string) => t && t.length > 3).slice(0, 8);
  if (unclear.length) L.push('\n🔁 Takrorlash kerak (chiqish chiptalaridan):', ...unclear.map((t: string) => `• ${t}`));
  if ((mt?.materials || []).length) L.push('\n📎 Materiallar:', ...mt.materials.map((x: Any) => `• ${x.title}: ${x.url}`));
  if ((hw || []).length) L.push('\n📚 Uyga vazifa:', ...hw!.map(h => `• ${h.description || h.title}`));
  const raw = L.join('\n').slice(0, 12000);
  const ai = await aiKonspekt(raw).catch(e => { console.error('ai-konspekt', e); return null; });
  return { text: (ai || raw).slice(0, 6000), ai: !!ai };
}

async function aiKonspekt(raw: string): Promise<string | null> {
  const key = await getSecret('anthropic_api_key');
  if (!key) return null;
  const { default: Anthropic } = await import('npm:@anthropic-ai/sdk@0.137.0');
  const client = new Anthropic({ apiKey: key });
  // deno-lint-ignore no-explicit-any
  const res: any = await (client.beta.messages.create as any)({
    model: 'claude-opus-5-5',
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low' },
    system: 'Sen kitobxonlik akademiyasining tajribali ustozisan. Berilgan dars ma’lumotlaridan o‘quvchilar uchun o‘zbek tilida (lotin yozuvida) qisqa, aniq va iliq dars konspektini yoz: 1) Asosiy g‘oyalar (4–6 band), 2) Muhim savollar va javoblar, 3) Takrorlash uchun 3 ta savol, 4) Uyga vazifa (berilgan bo‘lsa — aynan o‘sha). Faqat berilgan ma’lumotga tayan, o‘ylab topma. Markdown belgilari (#, **) ishlatma — emoji va oddiy matn. 1800 belgidan oshirma.',
    messages: [{ role: 'user', content: raw }]
  });
  if (res?.stop_reason === 'refusal') return null;
  const text = (res?.content || []).filter((b: Any) => b.type === 'text').map((b: Any) => b.text).join('\n').trim();
  return text || null;
}

async function sendKonspekt(m: number) {
  const mt = await meeting(m, 'title,group_id,konspekt');
  if (!mt?.konspekt) return 0;
  const [{ data: att }, roster] = await Promise.all([
    admin.from('ka_attendance').select('member:ka_members(id,chat_id,status)').eq('meeting_id', m).not('member_id', 'is', null),
    mt.group_id ? admin.from('ka_group_members').select('member:ka_members(id,chat_id,status)').eq('group_id', mt.group_id) : Promise.resolve({ data: [] as Any[] })
  ]);
  const seen = new Set<number>();
  const list = [...(att || []), ...((roster as Any).data || [])].map((x: Any) => x.member).filter((x: Any) => x?.chat_id && x.status === 'active' && !seen.has(x.id) && seen.add(x.id));
  let n = 0;
  for (const x of list) {
    const r = await send(x.chat_id, `📒 <b>Dars konspekti</b>\n\n${esc(mt.konspekt).slice(0, 3900)}`).catch(() => null);
    if (r?.ok) n++;
    await sleep(40);
  }
  return n;
}

// ---------------------------------------------------------
// 📼 O'tkazib yuborilgan darsni to'ldirish (Mini App, Telegram initData bilan)
// ---------------------------------------------------------
export async function catchup(action: string, member: { id: number; full_name: string }, meetingId: number, body: Any) {
  const { data: mt } = await admin.from('ka_meetings').select('id,title,status,group_id,invite_member_id,starts_at,started_at,duration_min,agenda,agenda_log,materials,replay_url,konspekt,passage,book:ka_books(title,author,cover_url)').eq('id', meetingId).maybeSingle();
  if (!mt) return json({ ok: false, error: 'Dars topilmadi' }, 404);
  if (mt.status !== 'ended') return json({ ok: false, error: 'Dars hali yakunlanmagan' });
  if (mt.invite_member_id) return json({ ok: false, error: 'Bu shaxsiy qo‘ng‘iroq' }, 403);
  if (mt.group_id) {
    const { data: gm } = await admin.from('ka_group_members').select('member_id').eq('group_id', mt.group_id).eq('member_id', member.id).maybeSingle();
    if (!gm) return json({ ok: false, error: 'Siz bu dars guruhida emassiz' }, 403);
  }
  const [{ data: att }, { data: polls }, { data: rec }] = await Promise.all([
    admin.from('ka_attendance').select('source,catchup_pct').eq('meeting_id', mt.id).eq('member_id', member.id).maybeSingle(),
    admin.from('ka_lesson_polls').select('id,question,options,correct').eq('meeting_id', mt.id).eq('kind', 'quiz').order('id').limit(10),
    admin.from('ka_recordings').select('url,expires_at').eq('meeting_id', mt.id).gt('expires_at', new Date().toISOString()).order('id', { ascending: false }).limit(1)
  ]);
  const Q = (polls || []).filter(p => Array.isArray(p.options) && p.correct !== null);
  if (action === 'catchup') {
    return json({ ok: true, attended: !!att && att.source !== 'catchup', done: att?.source === 'catchup' ? att.catchup_pct : null,
      meeting: { id: mt.id, title: mt.title, starts_at: mt.started_at || mt.starts_at, book: mt.book, agenda: mt.agenda || [], log: mt.agenda_log || [],
        materials: mt.materials || [], replay: mt.replay_url || rec?.[0]?.url || null, konspekt: mt.konspekt, passage: mt.passage ? { title: mt.passage.title, sents: mt.passage.sents } : null },
      quiz: Q.map(p => ({ q: String(p.question).replace(/^🎮 \d+\/\d+\. /, ''), o: p.options })) });
  }
  // catchup_done
  if (att && att.source !== 'catchup') return json({ ok: false, error: 'Siz bu darsda qatnashgansiz' });
  const text = clip(body.text, 1500);
  if (text.length < 30) return json({ ok: false, error: 'Darsdan nimani o‘rganganingizni kamida 1–2 gapda yozing' });
  const A = Array.isArray(body.answers) ? body.answers.map(Number) : [];
  const right = Q.map((p, i) => A[i] === p.correct);
  const pct = Q.length ? Math.round(right.filter(Boolean).length / Q.length * 100) : 100;
  const pass = pct >= 60;
  if (pass) {
    if (att) await admin.from('ka_attendance').update({ catchup_pct: Math.max(pct, att.catchup_pct || 0) }).eq('meeting_id', mt.id).eq('member_id', member.id);
    else await admin.from('ka_attendance').insert({ meeting_id: mt.id, member_id: member.id, name: member.full_name, source: 'catchup', seconds: 0, catchup_pct: pct, left_at: new Date().toISOString() }).then(() => {}, () => {});
    await admin.from('ka_lesson_exit').upsert({ meeting_id: mt.id, voter: `m${member.id}`, member_id: member.id, name: member.full_name, kind: 'catchup', answers: [text] });
    await award(member.id, `📼 Darsni to‘ldirdi — ${String(mt.title).slice(0, 80)}`, 3, `catchup:${mt.id}`);
  }
  return json({ ok: true, pct, pass, correct: Q.map(p => p.correct) });
}
