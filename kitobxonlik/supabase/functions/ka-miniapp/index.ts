// =========================================================
// Mini App backend: guruh chati, uchrashuvlar (Jitsi), profil
// Har bir so'rov Telegram initData HMAC imzosi bilan tekshiriladi (bot tokeni).
// =========================================================
import { admin, botToken, cors, DEFAULT_MEMBERSHIP, getSecret, getSetting, isPaid, json, jitsiUrl, Membership, SUPABASE_URL, webhookSecret } from '../_shared/common.ts';
import { CATALOG, memberSections, parentsOnStart } from '../_shared/family.ts';
import { readingSummary, tashDay } from '../_shared/reading.ts';
import { orgJoin, orgLeave, orgPremium, orgSummary } from '../_shared/corp.ts';
import { mixAnswer, mixEvent, mixFinish, mixList, mixStart } from '../_shared/mixtest.ts';
import { hwMy, hwSubmit } from '../_shared/homework.ts';
import { fillDurations, listParts, TG_MAX } from '../_shared/audioparts.ts';
import { kickAudioSync, r2, r2Url } from '../_shared/r2.ts';
import { chapterSubmit, chapterTest, chapterVoiceViaBot, chaptersOf, myChecks, publicChapters } from '../_shared/chapters.ts';
import { freezeEarn, journalGet, journals, journalSave, leagueView, noteAdd, noteEdit, sessionEnd, sessionStart, sessionStats } from '../_shared/hub.ts';

// Daraja tizimi (ball bo'yicha)
const LEVELS: [number, string][] = [[0, '🌱 Yangi kitobxon'], [20, '📖 Havaskor kitobxon'], [60, '🔥 Faol kitobxon'], [120, '⭐ Kitob ishqibozi'], [250, '🏅 Kitobxon ustasi'], [500, '👑 Akademik']];
function level(points: number) {
  let i = 0; while (i + 1 < LEVELS.length && points >= LEVELS[i + 1][0]) i++;
  const next = LEVELS[i + 1];
  return { name: LEVELS[i][1], from: LEVELS[i][0], next: next ? next[0] : null, nextName: next ? next[1] : null };
}
// Mini App tugmalari → botdagi bo'limlar (foydalanuvchi nomidan bot webhook'iga)
const GO_MENU: Record<string, string> = {
  battle: '⚔️ Jang', family: '👨‍👩‍👧 1+3 Oila', library: '🏛 Kutubxona', catalog: '🗂 Katalog', tests: '📝 Testlar', results: '🏅 Natijalarim',
  contests: '🏆 Tanlovlar', sim: '🏁 Sinov tanlovi', video: '🎬 Video darslar', audio: '🎧 Audio kitoblar', pdf: '📄 PDF kitoblar'
};

const enc = new TextEncoder();
async function hmac(key: Uint8Array, msg: string) {
  const k = await crypto.subtle.importKey('raw', new Uint8Array(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, '0')).join('');

/** https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app */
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

// Oddiy spam himoyasi: bir a'zo — 2 soniyada 1 xabar (funksiya nusxasi ichida)
const lastSent = new Map<number, number>();

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'POST kerak' }, 405);
  const body = await req.json().catch(() => ({}));
  const user = await verifyInitData(String(body.initData || ''), await botToken());
  if (!user?.id) return json({ ok: false, error: 'Ilovani Telegram bot ichidan oching' }, 401);

  const { data: member } = await admin.from('ka_members').select('*').eq('tg_user_id', user.id).maybeSingle();
  if (!member) return json({ ok: false, error: 'not_registered' });
  if (member.status === 'blocked') return json({ ok: false, error: 'Hisobingiz cheklangan' }, 403);
  // Telegram profil rasmi (profil va reyting uchun)
  if (user.photo_url && user.photo_url !== member.photo_url && /^https:\/\//.test(user.photo_url)) admin.from('ka_members').update({ photo_url: String(user.photo_url).slice(0, 500) }).eq('id', member.id).then(() => {}, () => {});

  // Shaxsiy obuna yoki tashkilot (korporativ) obunasi — parallel
  const [ms, orgP] = await Promise.all([getSetting<Membership>('membership', DEFAULT_MEMBERSHIP), orgPremium(member)]);
  const paid = isPaid(member, ms) || orgP;

  async function myGroup(groupId: number) {
    const { data } = await admin.from('ka_group_members').select('group:ka_groups(*)').eq('member_id', member.id).eq('group_id', groupId).maybeSingle();
    const g = data?.group as any;
    if (!g || !g.active) return null;
    if (g.premium && !paid) return null;
    return g;
  }

  switch (String(body.action || '')) {
    case 'me': {
      // ⚡ Bir-biriga bog'liq bo'lmagan so'rovlar bir vaqtda
      const stale = admin.rpc('ka_close_stale_meetings').then(() => {}, () => {});
      const [{ data: gm }, jitsi, jaas, { data: comps }, { data: lb }, { data: bt }, { count: rels }, { count: loans }, { data: openGroups }, { data: cols }, orgRow] = await Promise.all([
        admin.from('ka_group_members').select('group:ka_groups(id,name,description,active,premium,book:ka_books(title,author))').eq('member_id', member.id),
        getSetting<{ domain: string }>('jitsi', { domain: 'meet.jit.si' }),
        getSecret('jaas_app_id'),
        admin.from('ka_completions').select('kind,points,title,created_at,book:ka_books(title,cover_url)').eq('member_id', member.id).order('id', { ascending: false }),
        admin.rpc('ka_leaderboard', { p_period: 'all', p_limit: 200 }),
        admin.from('ka_battles').select('winner_id,b_id').eq('status', 'done').or(`a_id.eq.${member.id},b_id.eq.${member.id}`).not('b_id', 'is', null),
        admin.from('ka_relatives').select('id', { count: 'exact', head: true }).eq('member_id', member.id),
        admin.from('ka_loans').select('id', { count: 'exact', head: true }).eq('member_id', member.id).is('returned_at', null),
        admin.from('ka_groups').select('id,name,description,premium,book:ka_books(title)').eq('active', true).eq('is_open', true).order('id'),
        admin.from('ka_collections').select('id,title,emoji,color,description,book_ids').eq('active', true).order('sort').order('id'),
        member.org_id ? admin.from('ka_orgs').select('name').eq('id', member.org_id).maybeSingle() : Promise.resolve({ data: null })
      ]);
      const groups = (gm || []).map(x => x.group as any).filter(g => g?.active);
      const pts = (comps || []).reduce((s, c) => s + Number(c.points || 0), 0);
      const myRank = (lb || []).find((r: any) => r.member_id === member.id)?.rank || null;
      // Guruh darslari + ochiq (tezkor) darslar — hamma a'zolar uchun (guruhlarga bog'liq) va o'qish xulosasi parallel
      await stale;
      const [{ data: meets }, rsum] = await Promise.all([
        admin.from('ka_meetings').select('id,group_id,title,notes,starts_at,duration_min,room,status,invite_member_id')
          .or(groups.length ? `group_id.is.null,group_id.in.(${groups.map(g => g.id).join(',')})` : 'group_id.is.null')
          .neq('status', 'ended').gte('starts_at', new Date(Date.now() - 6 * 3600_000).toISOString()).order('starts_at').limit(30),
        readingSummary(member, { books: (comps || []).filter(c => c.kind === 'book').length, wins: (bt || []).filter(b => b.winner_id === member.id).length, family: rels || 0, contests: (comps || []).filter(c => c.kind === 'contest').length })
      ]);
      // 📼 O'tkazib yuborilgan darslar (oxirgi 21 kun, guruh darslari)
      let missed: unknown[] = [];
      if (groups.length) {
        const { data: past } = await admin.from('ka_meetings').select('id,group_id,title,started_at,starts_at')
          .in('group_id', groups.map(g => g.id)).eq('status', 'ended').is('invite_member_id', null).not('started_at', 'is', null)
          .gte('started_at', new Date(Date.now() - 21 * 86400_000).toISOString()).order('started_at', { ascending: false }).limit(15);
        if (past?.length) {
          const { data: att } = await admin.from('ka_attendance').select('meeting_id,source').eq('member_id', member.id).in('meeting_id', past.map(x => x.id));
          const seen = new Map((att || []).map(x => [x.meeting_id, x.source]));
          missed = past.filter(x => seen.get(x.id) !== 'app' && seen.get(x.id) !== 'webhook')
            .map(x => ({ id: x.id, group_id: x.group_id, title: x.title, at: x.started_at || x.starts_at, done: seen.get(x.id) === 'catchup', url: `meet.html?catchup=${x.id}` }));
        }
      }
      if (await freezeEarn(member, rsum.streak)) { rsum.freezes = (member.freezes ?? 0) + 1; (rsum as Record<string, unknown>).freezeNew = true; }
      const joined = new Set(groups.map(g => g.id));
      return json({
        ok: true,
        member: { id: member.id, full_name: member.full_name, city: member.city, paid_until: member.paid_until },
        org: (orgRow.data as any)?.name || null,
        membership: { enabled: ms.enabled, paid, price: ms.price, days: ms.days },
        level: level(pts), rank: myRank, total: (lb || []).length,
        battles: { played: (bt || []).length, wins: (bt || []).filter(b => b.winner_id === member.id).length },
        family: rels || 0, loans: loans || 0,
        recent: (comps || []).slice(0, 6).map(c => ({ kind: c.kind, title: (c.book as any)?.title || c.title, cover: (c.book as any)?.cover_url || null, at: c.created_at, points: c.points })),
        catalog: CATALOG.map(c => ({ key: c.key, icon: c.icon, name: c.name, subs: c.subs || null })),
        mySections: memberSections(member),
        reading: rsum, league: { tier: member.league_tier || 0 },
        collections: (cols || []).filter(c => c.book_ids?.length),
        stats: { points: pts, books: (comps || []).filter(c => c.kind === 'book').length, contests: (comps || []).filter(c => c.kind === 'contest').length },
        groups: groups.map(g => ({ ...g, locked: g.premium && !paid })),
        openGroups: (openGroups || []).filter(g => !joined.has(g.id)),
        missed,
        meetings: (meets || []).filter(x => !x.invite_member_id || x.invite_member_id === member.id).filter(x => new Date(x.starts_at).getTime() + (x.duration_min + (x.status === 'live' ? 60 : 0)) * 60000 > Date.now())
          .map(x => ({ ...x, url: `meet.html?m=${x.id}`, inApp: true, jaas: !!jaas, room: undefined, invite_member_id: undefined }))
      });
    }
    // ---------- Ilova ichida o'qish / tinglash ----------
    // 🎲 Aralash test (Mini App ichida)
    // 📚 Kitobxon markazi: ⏱ seans, 📓 kundalik, 🏅 liga
    case 'session_start': return json(await sessionStart(member, body));
    case 'session_end': return json(await sessionEnd(member, body));
    case 'session_stats': return json({ ok: true, ...(await sessionStats(member)) });
    case 'journal': return json(await journalGet(member, Number(body.bookId)));
    case 'journal_save': return json(await journalSave(member, body));
    case 'journals': return json(await journals(member));
    case 'note_add': return json(await noteAdd(member, body));
    case 'note_edit': return json(await noteEdit(member, body));
    case 'league': return json(await leagueView(member));
    // 📚 Uyga vazifa (Mini App ichida topshirish)
    case 'hw_my': return json({ ok: true, ...(await hwMy(member.id)) });
    case 'hw_submit': {
      const text = String(body.text || '').trim();
      if (text.length < 20) return json({ ok: false, error: 'Javob juda qisqa — kamida 1–2 gap yozing' });
      const my = await hwMy(member.id);
      const id = Number(body.homeworkId);
      if (!my.pending.some(h => h.id === id) && !my.done.some(h => h.id === id)) return json({ ok: false, error: 'Vazifa topilmadi' });
      return json(await hwSubmit(member.id, id, text));
    }
    case 'mix_list': return json({ ok: true, tests: await mixList(member) });
    case 'mix_start': return json(await mixStart(member, Number(body.testId), paid, String(body.platform || ''), Array.isArray(body.caps) ? body.caps.map(String) : []));
    case 'mix_answer': return json(await mixAnswer(member, Number(body.attemptId), Number(body.idx), body.value, body.meta || {}));
    case 'mix_event': return json(await mixEvent(member, Number(body.attemptId), String(body.kind || ''), Number(body.idx), Number(body.ms) || 0));
    case 'mix_finish': return json(await mixFinish(member, Number(body.attemptId)));
    case 'file': {
      // ❓ Savol-javob qo'llanmasi — o'qish statistikasiga yozilmaydi
      if (body.kind === 'qa') {
        const { data: b } = await admin.from('ka_books').select('id,title,author,cover_url,premium,qa_path').eq('id', Number(body.bookId)).eq('active', true).maybeSingle();
        if (!b?.qa_path) return json({ ok: false, error: 'Qo‘llanma hali yuklanmagan' });
        if (b.premium && !paid) return json({ ok: false, error: '🔒 Bu kitob pullik a’zolar uchun — botda /azolik' });
        const { data: sig } = await admin.storage.from('ka-books').createSignedUrl(b.qa_path, 4 * 3600);
        if (!sig?.signedUrl) return json({ ok: false, error: 'Faylni ochib bo‘lmadi' });
        await admin.from('ka_book_opens').insert({ member_id: member.id, book_id: b.id, kind: 'guide' });
        return json({ ok: true, url: sig.signedUrl, title: `${b.title} — savol-javoblar`, author: b.author, cover: b.cover_url, qa: true });
      }
      const kind = body.kind === 'audio' ? 'audio' : 'pdf';
      const { data: b } = await admin.from('ka_books').select('*').eq('id', Number(body.bookId)).eq('active', true).maybeSingle();
      if (!b) return json({ ok: false, error: 'Kitob topilmadi' });
      if (b.premium && !paid) return json({ ok: false, error: '🔒 Bu kitob pullik a’zolar uchun — botda /azolik' });
      if (!b[`${kind}_path`] && !b[`${kind}_file_id`]) return json({ ok: false, error: 'Fayl hali yuklanmagan' });
      // Birinchi ochilish — ota-onaga «farzandingiz kitob boshladi» xabari; statistikaga yozish
      const { count: before } = await admin.from('ka_book_opens').select('book_id', { count: 'exact', head: true }).eq('member_id', member.id).eq('book_id', b.id).in('kind', ['pdf', 'audio']);
      if (!before) await parentsOnStart(member.id, b.id).catch(e => console.error('parents start', e));
      await admin.from('ka_book_opens').insert({ member_id: member.id, book_id: b.id, kind });
      await admin.from('ka_reading').upsert({ member_id: member.id, book_id: b.id, status: 'reading', updated_at: new Date().toISOString() }, { onConflict: 'member_id,book_id', ignoreDuplicates: true });
      const { data: rd } = await admin.from('ka_reading').select('status,pdf_page,pdf_pages,audio_pos,audio_len').eq('member_id', member.id).eq('book_id', b.id).maybeSingle();
      if (rd?.status === 'want') await admin.from('ka_reading').update({ status: 'reading' }).eq('member_id', member.id).eq('book_id', b.id);
      const meta: Record<string, unknown> = { title: b.title, author: b.author, cover: b.cover_url, progress: rd || null };
      if (kind === 'audio') {
        // 🎧 Boblar (ustoz belgilagan) va shaxsiy xatcho'plar
        const [{ data: mk }, checks, parts] = await Promise.all([
          admin.from('ka_audio_marks').select('id,pos,note,created_at').eq('member_id', member.id).eq('book_id', b.id).order('pos').limit(200),
          myChecks(member.id, b.id),
          listParts(b.id)
        ]);
        let chs = chaptersOf(b.audio_chapters);
        const rc = await r2();
        // ☁️ R2 ulangan bo'lsa: hali ko'chirilmagan Telegram fayllarini fonda ko'chirishni boshlaymiz
        if (rc && (parts.some(p => p.file_id && !p.r2_key) || (!parts.length && b.audio_file_id && !b.audio_path))) kickAudioSync();
        if (parts.length > 1 || parts.some(p => p.r2_key)) {
          if (parts.some(p => !p.duration && p.file_id && !p.r2_key && (!p.size || p.size <= TG_MAX))) await fillDurations(parts.filter(p => !p.r2_key && (!p.size || p.size <= TG_MAX)), await botToken());
          // 🎧 Ko'p qismli kitob: har qism — alohida fayl; ustoz boblarni belgilamagan bo'lsa, har qism bitta bob
          meta.parts = await Promise.all(parts.map(async (p, i) => ({
            i, id: p.id, title: p.title || `${p.idx}-qism`, dur: p.duration || null,
            url: p.r2_key && rc ? await r2Url(rc, p.r2_key) : p.path ? (await admin.storage.from('ka-books').createSignedUrl(p.path, 4 * 3600)).data?.signedUrl || null : null
          })));
          if (!chs.length) chs = parts.map((p, i) => ({ p: i, t: 0, title: p.title || `${p.idx}-qism`, q: [], w: '', v: '' }));
          chs = chs.filter(c => c.p < parts.length);
        }
        meta.chapters = publicChapters(chs);
        meta.marks = mk || [];
        meta.checks = checks;
      }
      if (b[`${kind}_path`]) {
        const { data: sig } = await admin.storage.from('ka-books').createSignedUrl(b[`${kind}_path`], 4 * 3600);
        if (sig?.signedUrl) return json({ ok: true, url: sig.signedUrl, ...meta });
      }
      return json({ ok: true, stream: true, ...meta });
    }
    case 'qa_audio': {
      // 🎙 Audio savol-javob: ustoz ovozida yozilgan qo'llanma savol-javoblari (audio kitob kabi ketma-ket)
      const { data: b } = await admin.from('ka_books').select('id,title,author,cover_url,premium').eq('id', Number(body.bookId)).eq('active', true).maybeSingle();
      if (!b) return json({ ok: false, error: 'Kitob topilmadi' });
      if (b.premium && !paid) return json({ ok: false, error: '🔒 Bu kitob pullik a’zolar uchun — botda /azolik' });
      const { data: items } = await admin.from('ka_qa_audio').select('id,idx,title,duration,path').eq('book_id', b.id).order('idx');
      if (!items?.length) return json({ ok: false, error: 'Audio savol-javob hali yuklanmagan' });
      const parts = await Promise.all(items.map(async (x, i) => ({ i, id: x.id, title: x.title || 'Savol-javob', dur: x.duration || null,
        url: x.path ? (await admin.storage.from('ka-books').createSignedUrl(x.path, 4 * 3600)).data?.signedUrl || null : null })));
      return json({ ok: true, title: b.title, author: b.author, cover: b.cover_url, parts });
    }
    case 'stream': {
      // Faqat Telegram'da saqlangan fayl (≤20 MB): bot tokeni brauzerga chiqmasligi uchun shu yerdan uzatamiz
      if (body.kind === 'qa') {
        const { data: x } = await admin.from('ka_qa_audio').select('file_id,mime,book:ka_books(premium,active)').eq('id', Number(body.part)).maybeSingle();
        const bk = x?.book as any;
        if (!x?.file_id || !bk?.active || (bk.premium && !paid)) return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
        const token = await botToken();
        const gf = await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(x.file_id)}`).then(r => r.json()).catch(() => null);
        if (!gf?.ok) return json({ ok: false, error: 'Fayl juda katta (20 MB dan ortiq)' }, 413);
        const f = await fetch(`https://api.telegram.org/file/bot${token}/${gf.result.file_path}`);
        if (!f.ok || !f.body) return json({ ok: false, error: 'Fayl olinmadi' }, 502);
        return new Response(f.body, { headers: { ...cors, 'Content-Type': x.mime || 'audio/mpeg', 'Cache-Control': 'private, max-age=3600' } });
      }
      const kind = body.kind === 'audio' ? 'audio' : 'pdf';
      const { data: b } = await admin.from('ka_books').select('id,premium,pdf_file_id,audio_file_id').eq('id', Number(body.bookId)).eq('active', true).maybeSingle();
      if (!b || (b.premium && !paid)) return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
      let fid = b[`${kind}_file_id`];
      if (kind === 'audio' && body.part) fid = (await admin.from('ka_audio_parts').select('file_id').eq('id', Number(body.part)).eq('book_id', b.id).maybeSingle()).data?.file_id || null;
      if (!fid) return json({ ok: false, error: 'Fayl yo‘q' }, 404);
      const token = await botToken();
      const gf = await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fid)}`).then(r => r.json()).catch(() => null);
      if (!gf?.ok) {
        if (kind === 'audio' && await r2()) { kickAudioSync(); return json({ ok: false, error: '⏳ Bu katta fayl ilova uchun tayyorlanmoqda — bir necha daqiqadan keyin qayta oching' }, 413); }
        return json({ ok: false, error: 'Fayl juda katta (20 MB dan ortiq) — botda oching' }, 413);
      }
      const f = await fetch(`https://api.telegram.org/file/bot${token}/${gf.result.file_path}`);
      if (!f.ok || !f.body) return json({ ok: false, error: 'Fayl olinmadi' }, 502);
      return new Response(f.body, { headers: { ...cors, 'Content-Type': kind === 'audio' ? 'audio/mpeg' : 'application/pdf', 'Cache-Control': 'private, max-age=3600' } });
    }
    case 'progress': {
      const bookId = Number(body.bookId);
      const upd: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (body.page != null) { upd.pdf_page = Math.max(0, Math.min(100000, Number(body.page) || 0)); upd.pdf_pages = Math.max(0, Math.min(100000, Number(body.pages) || 0)); }
      if (body.pos != null) { upd.audio_pos = Math.max(0, Math.round(Number(body.pos) || 0)); upd.audio_len = Math.max(0, Math.round(Number(body.len) || 0)); }
      await admin.from('ka_reading').update(upd).eq('member_id', member.id).eq('book_id', bookId);
      const sec = Math.max(0, Math.min(120, Math.round(Number(body.sec) || 0)));
      if (sec) await admin.rpc('ka_add_reading', { p_member: member.id, p_book: bookId, p_sec: sec, p_day: tashDay() });
      const { data: d } = await admin.from('ka_reading_days').select('seconds').eq('member_id', member.id).eq('day', tashDay()).maybeSingle();
      return json({ ok: true, todayMin: Math.round((d?.seconds || 0) / 60), goal: member.daily_goal_min || 15 });
    }
    // 🎧📝 Bob tekshiruvi
    case 'chapter_test': return json(await chapterTest(member, Number(body.bookId), Number(body.ch), body.answers));
    case 'chapter_submit': return json(await chapterSubmit(member, Number(body.bookId), Number(body.ch), body));
    case 'chapter_voice_bot': return json(await chapterVoiceViaBot(member, Number(body.bookId), Number(body.ch)));
    case 'chapter_checks': return json({ ok: true, checks: await myChecks(member.id, Number(body.bookId)) });
    case 'audio_mark': {
      // 🔖 Xatcho'p qo'shish / o'chirish
      if (body.del) { await admin.from('ka_audio_marks').delete().eq('id', Number(body.del)).eq('member_id', member.id); return json({ ok: true }); }
      const bookId = Number(body.bookId);
      const { count } = await admin.from('ka_audio_marks').select('id', { count: 'exact', head: true }).eq('member_id', member.id).eq('book_id', bookId);
      if ((count || 0) >= 200) return json({ ok: false, error: 'Xatcho‘plar ko‘payib ketdi (200 ta)' });
      const { data, error } = await admin.from('ka_audio_marks').insert({ member_id: member.id, book_id: bookId, pos: Math.max(0, Math.round(Number(body.pos) || 0)), note: String(body.note || '').trim().slice(0, 300) || null })
        .select('id,pos,note,created_at').single();
      return json({ ok: !error, mark: data, error: error?.message });
    }
    case 'shelf': {
      const status = ['want', 'reading', 'finished'].includes(body.status) ? body.status : null;
      const bookId = Number(body.bookId);
      if (!status) { await admin.from('ka_reading').delete().eq('member_id', member.id).eq('book_id', bookId); return json({ ok: true }); }
      const { error } = await admin.from('ka_reading').upsert({ member_id: member.id, book_id: bookId, status, updated_at: new Date().toISOString(), ...(status === 'finished' ? { finished_at: new Date().toISOString() } : {}) }, { onConflict: 'member_id,book_id' });
      return json({ ok: !error, error: error?.message });
    }
    case 'goal': {
      const min = Math.max(5, Math.min(240, Math.round(Number(body.min) || 15)));
      await admin.from('ka_members').update({ daily_goal_min: min }).eq('id', member.id);
      return json({ ok: true, goal: min });
    }
    // ---------- 🏢 Korporativ mutolaa ----------
    case 'org': return json({ ok: true, org: await orgSummary(member) });
    case 'org_join': {
      const r = await orgJoin(member, String(body.code || ''), body.dept ? String(body.dept) : null);
      return json(r);
    }
    case 'org_leave': return json(await orgLeave(member));
    case 'books': {
      if (Array.isArray(body.ids)) body.idsList = body.ids.map(Number).filter(Boolean).slice(0, 60);
      const sec = String(body.sec || '').slice(0, 40);
      const q = String(body.q || '').replace(/[%,()]/g, ' ').trim().slice(0, 60);
      let qb = admin.from('ka_books').select('id,title,author,category,description,cover_url,pages,premium,sections,pdf_path,pdf_file_id,audio_path,audio_file_id,trailer_url,qa_path,qa_file_id,qa_audio').eq('active', true);
      if (sec) qb = sec.includes(':') ? qb.contains('sections', [sec]) : qb.overlaps('sections', [sec, ...(CATALOG.find(c => c.key === sec)?.subs || []).map(([k]) => `${sec}:${k}`)]);
      if (q) qb = qb.or(`title.ilike.%${q}%,author.ilike.%${q}%`);
      if (body.idsList) qb = qb.in('id', body.idsList.length ? body.idsList : [0]);
      if (body.audio) qb = qb.or('audio_path.not.is.null,audio_file_id.not.is.null,qa_audio.gt.0');
      const [{ data: books }, { data: done }, { data: tests }] = await Promise.all([
        qb.order('sort').order('id', { ascending: false }).limit(60),
        admin.from('ka_completions').select('book_id').eq('member_id', member.id).eq('kind', 'book'),
        admin.from('ka_tests').select('book_id').eq('kind', 'book').eq('active', true)
      ]);
      const d = new Set((done || []).map(x => x.book_id)), t = new Set((tests || []).map(x => x.book_id));
      return json({ ok: true, books: (books || []).map(b => ({
        id: b.id, title: b.title, author: b.author, category: b.category, description: b.description, cover: b.cover_url, pages: b.pages, premium: b.premium && !paid,
        sections: b.sections, pdf: !!(b.pdf_path || b.pdf_file_id), audio: !!(b.audio_path || b.audio_file_id), trailer: b.trailer_url || null, test: t.has(b.id), done: d.has(b.id), qa: !!b.qa_path, qaBot: !!(b.qa_path || b.qa_file_id), qaAudio: b.qa_audio || 0
      })) });
    }
    case 'top': {
      const period = ['week', 'month', 'all'].includes(body.period) ? body.period : 'month';
      const { data } = await admin.rpc('ka_leaderboard', { p_period: period, p_limit: 30 });
      return json({ ok: true, rows: (data || []).map((r: any) => ({ rank: r.rank, name: r.full_name, city: r.city, points: r.points, books: r.books, me: r.member_id === member.id })) });
    }
    case 'go': {
      // Botdagi bo'limni shu foydalanuvchi nomidan ochish (bot o'zi javob yozadi)
      const to = String(body.to || '');
      const chatId = member.chat_id || user.id;
      const from = { id: user.id, is_bot: false, first_name: user.first_name || '', username: user.username };
      let update: any = null;
      if (GO_MENU[to]) update = { update_id: 0, message: { message_id: 0, date: Math.floor(Date.now() / 1000), chat: { id: chatId, type: 'private' }, from, text: GO_MENU[to] } };
      else {
        const m = to.match(/^(book|test|pdf|audio|qa|mix):(\d+)$/);
        if (!m) return json({ ok: false, error: 'Noma’lum bo‘lim' }, 400);
        const data = m[1] === 'book' ? `bk:${m[2]}` : m[1] === 'test' ? `tb:${m[2]}` : m[1] === 'mix' ? `tm:${m[2]}` : `f:${m[2]}:${m[1]}`;
        update = { update_id: 0, callback_query: { id: '0', from, data, message: { message_id: 0, date: Math.floor(Date.now() / 1000), chat: { id: chatId, type: 'private' } } } };
      }
      const token = await botToken();
      const r = await fetch(`${SUPABASE_URL}/functions/v1/ka-bot`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': await webhookSecret(token) }, body: JSON.stringify(update) });
      return json({ ok: r.ok });
    }
    case 'messages': {
      const g = await myGroup(Number(body.groupId));
      if (!g) return json({ ok: false, error: 'Guruhga kirish huquqi yo‘q' }, 403);
      const after = Number(body.after || 0);
      let q = admin.from('ka_messages').select('id,member_id,staff_id,author_name,text,deleted,created_at,kind,file_url,file_name,duration_sec,reply_to,meeting_id').eq('group_id', g.id);
      q = after ? q.gt('id', after).order('id').limit(100) : q.order('id', { ascending: false }).limit(60);
      const { data } = await q;
      const rows = (after ? data : (data || []).reverse()) || [];
      return json({
        ok: true, me: member.id,
        group: { id: g.id, name: g.name },
        messages: rows.map(r => ({ id: r.id, mine: r.member_id === member.id, staff: !!r.staff_id, author: r.author_name, text: r.deleted ? null : r.text, at: r.created_at,
          kind: r.deleted ? 'text' : (r.kind || 'text'), file: r.deleted ? null : r.file_url, fileName: r.file_name, dur: r.duration_sec, meeting: r.meeting_id }))
      });
    }
    case 'send': {
      const g = await myGroup(Number(body.groupId));
      if (!g) return json({ ok: false, error: 'Guruhga kirish huquqi yo‘q' }, 403);
      const text = String(body.text || '').trim().slice(0, 2000);
      if (!text) return json({ ok: false, error: 'Xabar bo‘sh' });
      const last = lastSent.get(member.id) || 0;
      if (Date.now() - last < 2000) return json({ ok: false, error: 'Biroz sekinroq 🙂' }, 429);
      lastSent.set(member.id, Date.now());
      const { data, error } = await admin.from('ka_messages').insert({ group_id: g.id, member_id: member.id, author_name: member.full_name, text }).select('id,created_at').single();
      if (error) return json({ ok: false, error: error.message });
      return json({ ok: true, id: data.id, at: data.created_at });
    }
    case 'join': {
      const id = Number(body.groupId || 0);
      const code = String(body.code || '').trim().toUpperCase();
      let q = admin.from('ka_groups').select('*').eq('active', true);
      q = id ? q.eq('id', id).eq('is_open', true) : q.eq('invite_code', code);
      const { data: g } = await q.maybeSingle();
      if (!g) return json({ ok: false, error: code ? 'Bunday kodli guruh topilmadi' : 'Guruh topilmadi' });
      if (g.premium && !paid) return json({ ok: false, error: 'Bu guruh pullik a’zolar uchun (botda /azolik)' });
      await admin.from('ka_group_members').upsert({ group_id: g.id, member_id: member.id }, { onConflict: 'group_id,member_id', ignoreDuplicates: true });
      return json({ ok: true, groupId: g.id, name: g.name });
    }
  }
  return json({ ok: false, error: 'Noma’lum amal' }, 400);
});
