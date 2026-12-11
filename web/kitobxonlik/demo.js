// =========================================================
// DEMO REJIM — Google Play tekshiruvchisi va tanishish uchun.
// Supabase so'rovlarini brauzerning o'zida namuna ma'lumotlar bilan javoblaydi:
// hech qanday haqiqiy ma'lumot o'qilmaydi va hech narsa yozilmaydi.
// app.js (modul) yuklanishidan oldin ishlaydi.
// =========================================================
(function () {
  let on = false;
  try { on = sessionStorage.getItem('ka-demo') === '1'; } catch (e) { /* */ }
  window.KA_DEMO = on;
  window.startDemo = function () {
    try {
      sessionStorage.setItem('ka-demo', '1');
      const exp = Math.floor(Date.now() / 1000) + 30 * 86400;
      localStorage.setItem('ka-academy-auth', JSON.stringify({
        access_token: 'demo', refresh_token: 'demo', token_type: 'bearer', expires_in: 30 * 86400, expires_at: exp,
        user: { id: 'demo-user', email: 'demo@kitobxonlik.app', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { full_name: 'Demo Ustoz' } }
      }));
    } catch (e) { /* */ }
    location.reload();
  };
  window.stopDemo = function () {
    try { sessionStorage.removeItem('ka-demo'); localStorage.removeItem('ka-academy-auth'); } catch (e) { /* */ }
    location.reload();
  };
  if (!on) return;

  const now = Date.now();
  const iso = ms => new Date(ms).toISOString();
  const H = 3600000, D = 86400000;
  const groups = [
    { id: 1, name: 'Payshanba kitob klubi', description: 'Badiiy asarlar muhokamasi', moderator_id: 'demo-user', book_id: 1, invite_code: 'DEMO01', is_open: true, premium: false, active: true, book: { title: 'O‘tkan kunlar' } },
    { id: 2, name: 'Tanlovga tayyorlov', description: '«Yosh kitobxon» tanlovi uchun', moderator_id: 'demo-user', book_id: 3, invite_code: 'DEMO02', is_open: true, premium: false, active: true, book: { title: 'Kichkina shahzoda' } }
  ];
  const g = id => ({ name: groups.find(x => x.id === id).name });
  const members = [
    { id: 1, tg_user_id: 1, full_name: 'Karimova Dilnoza', age: 24, birth_year: 2002, city: 'Qarshi', phone: '+998 90 000 00 01', tg_username: 'dilnoza_reads', status: 'active', created_at: iso(now - 9 * D) },
    { id: 2, tg_user_id: 2, full_name: 'Rahimov Jasur', age: 27, birth_year: 1999, city: 'Shahrisabz', phone: '+998 93 000 00 02', status: 'active', created_at: iso(now - 7 * D) },
    { id: 3, tg_user_id: 3, full_name: 'Tursunova Madina', age: 25, birth_year: 2001, city: 'Qarshi', phone: '+998 97 000 00 03', status: 'active', created_at: iso(now - 5 * D) },
    { id: 4, tg_user_id: 4, full_name: 'Aliyev Sardor', age: 29, birth_year: 1997, city: 'Kitob', phone: '+998 91 000 00 04', status: 'active', created_at: iso(now - 3 * D) },
    { id: 5, tg_user_id: 5, full_name: 'Nazarova Shahzoda', age: 22, birth_year: 2004, city: 'G‘uzor', phone: '+998 99 000 00 05', status: 'active', created_at: iso(now - 1 * D) }
  ];
  const mem = id => { const m = members.find(x => x.id === id); return { id: m.id, full_name: m.full_name, city: m.city, phone: m.phone, chat_id: m.id }; };
  const meetings = [
    { id: 1, group_id: 1, title: '«O‘tkan kunlar» tahlili', notes: '1–10 boblar', starts_at: iso(now - 0.3 * H), duration_min: 60, status: 'live', lobby: true, record: false, room: 'demo1', reminded: true, group: g(1) },
    { id: 2, group_id: 2, title: 'Nutq va taqdimot', starts_at: iso(now + 3 * H), duration_min: 90, status: 'scheduled', lobby: true, record: false, room: 'demo2', reminded: false, group: g(2) },
    { id: 3, group_id: 1, title: 'Test strategiyasi', starts_at: iso(now + 26 * H), duration_min: 60, status: 'scheduled', lobby: false, record: false, room: 'demo3', reminded: false, group: g(1) },
    { id: 4, group_id: 2, title: '«Kichkina shahzoda» muhokamasi', starts_at: iso(now + 50 * H), duration_min: 45, status: 'scheduled', lobby: true, record: false, room: 'demo4', reminded: false, group: g(2) },
    { id: 5, group_id: 1, title: 'Kirish darsi', starts_at: iso(now - 2 * D), duration_min: 60, status: 'ended', lobby: true, record: false, room: 'demo5', reminded: true, group: g(1) }
  ];
  const data = {
    ka_staff: [{ id: 'demo-user', email: 'demo@kitobxonlik.app', full_name: 'Demo Ustoz', role: 'admin', created_at: iso(now - 30 * D) }],
    ka_settings: [
      { key: 'membership', value: { enabled: false, price: 50000, days: 30 } },
      { key: 'rules', value: { passPct: 70, maxAttempts: 3, audioMinSec: 60, audioMaxSec: 120, reviewPass: 6 } },
      { key: 'jitsi', value: { domain: 'meet.jit.si' } }, { key: 'botUsername', value: 'Kitobchaxonbot' }
    ],
    ka_members: members,
    ka_groups: groups,
    ka_group_members: [1, 2, 3].map(i => ({ group_id: 1, member_id: i, joined_at: iso(now - 5 * D), member: mem(i) })).concat([3, 4, 5].map(i => ({ group_id: 2, member_id: i, joined_at: iso(now - 3 * D), member: mem(i) }))),
    ka_meetings: meetings,
    ka_attendance: [
      { id: 1, meeting_id: 5, member_id: 1, name: 'Karimova Dilnoza', joined_at: iso(now - 2 * D), seconds: 3300, joins: 1, left_at: iso(now - 2 * D + H) },
      { id: 2, meeting_id: 5, member_id: 2, name: 'Rahimov Jasur', joined_at: iso(now - 2 * D), seconds: 2700, joins: 2, left_at: iso(now - 2 * D + H) },
      { id: 3, meeting_id: 1, member_id: 1, name: 'Karimova Dilnoza', joined_at: iso(now - 0.25 * H), seconds: 900, joins: 1, left_at: null },
      { id: 4, meeting_id: 1, staff_id: 'demo-user', name: 'Demo Ustoz', joined_at: iso(now - 0.3 * H), seconds: 1000, joins: 1, left_at: null }
    ],
    ka_course_regs: [
      { id: 4, member_id: 5, full_name: 'Nazarova Shahzoda', birth_year: 2004, phone: '+998 99 000 00 05', city: 'G‘uzor', format: 'Onlayn', time_slot: 'Kechqurun', status: 'Yangi', created_at: iso(now - 2 * H) },
      { id: 3, member_id: 4, full_name: 'Aliyev Sardor', birth_year: 1997, phone: '+998 91 000 00 04', city: 'Kitob', format: 'Oflayn', time_slot: 'Ertalab', status: 'Bog‘lanildi', created_at: iso(now - D) },
      { id: 2, member_id: 3, full_name: 'Tursunova Madina', birth_year: 2001, phone: '+998 97 000 00 03', city: 'Qarshi', format: 'Onlayn', time_slot: 'Tushdan keyin', status: 'Qabul qilindi', created_at: iso(now - 2 * D) },
      { id: 1, member_id: 1, full_name: 'Karimova Dilnoza', birth_year: 2002, phone: '+998 90 000 00 01', city: 'Qarshi', format: 'Onlayn', time_slot: 'Kechqurun', status: 'Qabul qilindi', created_at: iso(now - 4 * D) }
    ],
    ka_books: [
      { id: 1, title: 'O‘tkan kunlar', author: 'Abdulla Qodiriy', category: 'Badiiy', pages: 400, audio_file_id: 'x', pdf_file_id: 'x', guide: 'Asosiy g‘oya…', active: true, sort: 0 },
      { id: 2, title: 'Shum bola', author: 'G‘afur G‘ulom', category: 'Badiiy', pages: 180, pdf_file_id: 'x', active: true, sort: 0 },
      { id: 3, title: 'Kichkina shahzoda', author: 'Antuan de Sent-Ekzyuperi', category: 'Badiiy', pages: 100, audio_file_id: 'x', trailer_url: 'https://youtu.be/dQw4w9WgXcQ', active: true, sort: 0 },
      { id: 4, title: 'Bolalik', author: 'Oybek', category: 'Badiiy', pages: 260, audio_file_id: 'x', pdf_file_id: 'x', active: true, sort: 0 }
    ],
    ka_book_opens: [{ book_id: 1 }, { book_id: 1 }, { book_id: 3 }, { book_id: 4 }],
    ka_tests: [{ id: 1, kind: 'book', book_id: 1, title: '«O‘tkan kunlar» testi', questions: [{ q: 'Asar muallifi kim?', o: ['Oybek', 'Abdulla Qodiriy', 'Cho‘lpon', 'Hamza'], a: 1 }], pass_pct: 70, max_attempts: 3, active: true }],
    ka_attempts: [{ test_id: 1, passed: true, status: 'done' }, { test_id: 1, passed: false, status: 'done' }],
    ka_reviews: [{ id: 1, member_id: 1, book_id: 1, attempt_id: 1, file_id: 'demo', duration: 95, status: 'Yangi', created_at: iso(now - 5 * H), member: { full_name: 'Karimova Dilnoza', city: 'Qarshi' }, book: { title: 'O‘tkan kunlar' }, attempt: { pct: 90 } }],
    ka_completions: [
      { id: 1, member_id: 2, kind: 'book', title: 'Shum bola', points: 17, cert_no: 'LPKA-2026-00001', created_at: iso(now - D), member: { full_name: 'Rahimov Jasur' } },
      { id: 2, member_id: 3, kind: 'book', title: 'Kichkina shahzoda', points: 18, cert_no: 'LPKA-2026-00002', created_at: iso(now - 2 * D), member: { full_name: 'Tursunova Madina' } }
    ],
    ka_messages: [
      { id: 1, group_id: 1, member_id: 1, author_name: 'Karimova Dilnoza', text: 'Assalomu alaykum! 5-bobni o‘qib chiqdim 📖', created_at: iso(now - 3 * H) },
      { id: 2, group_id: 1, staff_id: 'demo-user', author_name: 'Demo Ustoz', text: 'Ajoyib! Bugungi darsda shu bobni muhokama qilamiz.', created_at: iso(now - 2 * H) }
    ],
    ka_payments: [], ka_recordings: [], ka_homework: [], ka_hw_submissions: [], ka_reading_logs: [],
    ka_videos: [
      { id: 1, title: '«O‘tkan kunlar» — 1-dars: davr va qahramonlar', description: 'Roman yozilgan davr, Otabek va Kumush obrazlari', book_id: 1, book: { title: 'O‘tkan kunlar' }, video_url: 'https://youtu.be/dQw4w9WgXcQ', duration_sec: 1520, views: 34, active: true, premium: false, sort: 0 },
      { id: 2, title: 'Tanlovga tayyorgarlik: tezkor savol-javob sirlari', book: null, video_file_id: 'x', duration_sec: 960, views: 21, active: true, premium: false, sort: 1 },
      { id: 3, title: '«Kichkina shahzoda» — muhokama', book_id: 3, book: { title: 'Kichkina shahzoda' }, video_path: 'lesson/demo.mp4', duration_sec: 1785, views: 12, active: true, premium: true, sort: 2 }
    ],
    ka_sim_seasons: [{ id: 1, title: 'Yosh kitobxon — sinov tanlovi 2026', age_group: '20–30 yosh', status: 'running', current_stage: 3, created_at: iso(now - 20 * D), stages: [
      { n: 1, name: 'Mahalla bosqichi', emoji: '🏘', real: 'Sentabr · 25 test savoli, har biri 4 ball', pass: { type: 'score', value: 60 } },
      { n: 2, name: 'Sektor bosqichi', emoji: '🏢', real: 'Oktabr boshi · 40 test savoli', pass: { type: 'pct', value: 50 } },
      { n: 3, name: 'Tuman (shahar) bosqichi', emoji: '🏙', real: 'Oktabr oxiri · «Tezkor savol-javob» va «Badiiy asarlar bilimdoni»', pass: { type: 'top', value: 20 } },
      { n: 4, name: 'Viloyat bosqichi', emoji: '🗺', real: 'Noyabr–dekabr', pass: { type: 'top', value: 10 } },
      { n: 5, name: 'Respublika finali', emoji: '🏆', real: 'Dekabr o‘rtasi · 5 ta shart', pass: { type: 'top', value: 3 } }] }],
    ka_sim_rounds: [
      { id: 1, season_id: 1, stage: 1, ord: 1, name: 'Kitobxonlik testi', kind: 'test', questions: Array(25).fill({ q: 'Savol', o: ['A', 'B', 'C', 'D'], a: 0 }), points_per_q: 4, time_limit_min: 30, status: 'closed' },
      { id: 2, season_id: 1, stage: 2, ord: 2, name: 'Kitobxonlik testi', kind: 'test', questions: Array(40).fill({ q: 'Savol', o: ['A', 'B', 'C', 'D'], a: 0 }), points_per_q: 2.5, time_limit_min: 45, status: 'closed' },
      { id: 3, season_id: 1, stage: 3, ord: 3, name: 'Tezkor savol-javob', kind: 'blitz', questions: Array(20).fill({ q: '«O‘tkan kunlar» asarining muallifi kim?', o: ['Cho‘lpon', 'Abdulla Qodiriy', 'Oybek', 'Abdulla Qahhor'], a: 1 }), points_per_q: 2, sec_per_q: 15, status: 'closed' },
      { id: 4, season_id: 1, stage: 3, ord: 4, name: 'Badiiy asarlar bilimdoni', kind: 'test', questions: Array(20).fill({ q: 'Zebi qaysi asar qahramoni?', o: ['«O‘tkan kunlar»', '«Kecha va kunduz»', '«Qutlug‘ qon»', '«Ufq»'], a: 1 }), points_per_q: 3, time_limit_min: 20, status: 'open', closes_at: iso(now + 20 * H) },
      { id: 5, season_id: 1, stage: 4, ord: 5, name: 'Badiiy asarlar bilimdoni', kind: 'test', questions: Array(20).fill({ q: 'Savol', o: ['A', 'B'], a: 0 }), points_per_q: 2.5, time_limit_min: 20, status: 'draft' },
      { id: 6, season_id: 1, stage: 4, ord: 6, name: 'Asar taqdimoti', kind: 'audio', questions: [], audio_max_sec: 180, max_points: 50, status: 'draft' },
      { id: 7, season_id: 1, stage: 5, ord: 7, name: 'Tezkor savol-javob', kind: 'blitz', questions: Array(15).fill({ q: 'Savol', o: ['A', 'B'], a: 0 }), points_per_q: 2, sec_per_q: 15, status: 'draft' },
      { id: 8, season_id: 1, stage: 5, ord: 8, name: 'Sevimli asarim', kind: 'audio', questions: [], audio_max_sec: 120, max_points: 15, status: 'draft' }
    ],
    ka_sim_entries: [
      { id: 1, season_id: 1, member_id: 3, stage: 3, status: 'active', history: [{ stage: 1, score: 92, rank: 1, of: 5, passed: true }, { stage: 2, score: 87.5, rank: 1, of: 4, passed: true }], member: { full_name: 'Tursunova Madina', city: 'Qarshi' } },
      { id: 2, season_id: 1, member_id: 1, stage: 3, status: 'active', history: [{ stage: 1, score: 84, rank: 2, of: 5, passed: true }, { stage: 2, score: 80, rank: 2, of: 4, passed: true }], member: { full_name: 'Karimova Dilnoza', city: 'Qarshi' } },
      { id: 3, season_id: 1, member_id: 2, stage: 2, status: 'out', out_stage: 2, history: [{ stage: 1, score: 72, rank: 3, of: 5, passed: true }, { stage: 2, score: 55, rank: 3, of: 4, passed: false }], member: { full_name: 'Rahimov Jasur', city: 'Shahrisabz' } },
      { id: 4, season_id: 1, member_id: 4, stage: 1, status: 'out', out_stage: 1, history: [{ stage: 1, score: 48, rank: 5, of: 5, passed: false }], member: { full_name: 'Aliyev Sardor', city: 'Kitob' } }
    ],
    ka_sim_results: [
      { id: 1, round_id: 3, member_id: 3, score: 36, status: 'done', correct: 18, total: 20, duration_sec: 210 },
      { id: 2, round_id: 3, member_id: 1, score: 32, status: 'done', correct: 16, total: 20, duration_sec: 240 },
      { id: 3, round_id: 4, member_id: 3, score: 0, status: 'in_progress', duration_sec: 0 },
      { id: 4, round_id: 4, member_id: 1, score: 51, status: 'done', correct: 17, total: 20, duration_sec: 900 }
    ]
  };
  const rpc = {
    ka_dashboard: { members: 5, members_week: 3, paid: 0, books: 4, opens: 4, attempts: 2, passed: 1, reviews_new: 1, completions: 2, groups: 2, payments_pending: 0, revenue_month: 0, meetings_next: 3 },
    ka_leaderboard: [
      { rank: 1, member_id: 3, full_name: 'Tursunova Madina', city: 'Qarshi', points: 18, books: 1, contests: 0 },
      { rank: 2, member_id: 2, full_name: 'Rahimov Jasur', city: 'Shahrisabz', points: 17, books: 1, contests: 0 }
    ],
    ka_jaas_webhook_url: '— demo —'
  };
  const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...extra } });
  const { SUPABASE_URL } = window.KA_CONFIG || {};
  const realFetch = window.fetch.bind(window);
  window.fetch = async function (input, init = {}) {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    if (!SUPABASE_URL || !url.href.startsWith(SUPABASE_URL)) return realFetch(input, init);
    const method = (init.method || (typeof input !== 'string' && input.method) || 'GET').toUpperCase();
    const headers = new Headers(init.headers || (typeof input !== 'string' ? input.headers : undefined));
    const path = url.pathname;
    if (path.startsWith('/auth/v1/user')) return json({ id: 'demo-user', email: 'demo@kitobxonlik.app', aud: 'authenticated', role: 'authenticated' });
    if (path.startsWith('/auth/v1/logout')) return new Response(null, { status: 204 });
    if (path.startsWith('/auth/v1/')) return json({ error: 'demo', error_description: 'Demo rejim' }, 400);
    if (path.startsWith('/functions/v1/')) return json({ ok: false, error: 'Demo rejimda bu amal ishlamaydi — haqiqiy hisob bilan kiring.' });
    if (path.startsWith('/rest/v1/rpc/')) {
      const name = path.split('/').pop();
      return json(rpc[name] ?? []);
    }
    if (path.startsWith('/storage/')) return json({ error: 'demo' }, 400);
    if (path.startsWith('/rest/v1/')) {
      const table = path.split('/').pop();
      if (method !== 'GET' && method !== 'HEAD') {
        if (method !== 'DELETE') window.dispatchEvent(new CustomEvent('ka-demo-write'));
        return json([], 201);
      }
      let rows = (data[table] || []).slice();
      // Oddiy filtrlar: col=eq.val
      for (const [k, v] of url.searchParams) {
        if (['select', 'order', 'limit', 'offset'].includes(k)) continue;
        const m = /^eq\.(.*)$/.exec(v);
        if (m) rows = rows.filter(r => r[k] === undefined || String(r[k]) === m[1]);
      }
      const single = (headers.get('Accept') || '').includes('vnd.pgrst.object');
      return json(single ? rows[0] ?? null : rows, 200, { 'Content-Range': `0-${Math.max(0, rows.length - 1)}/${rows.length}` });
    }
    return json({});
  };
  // Realtime (WebSocket) demo rejimda kerak emas
  const RealWS = window.WebSocket;
  window.WebSocket = function (u, p) {
    if (String(u).includes('/realtime/')) return { readyState: 3, close() {}, send() {}, addEventListener() {}, removeEventListener() {} };
    return new RealWS(u, p);
  };
  window.WebSocket.prototype = RealWS.prototype;
  Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
})();
