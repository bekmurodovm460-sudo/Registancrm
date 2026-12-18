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
      { id: 1, title: 'O‘tkan kunlar', author: 'Abdulla Qodiriy', category: 'Badiiy', pages: 400, audio_file_id: 'x', pdf_file_id: 'x', guide: 'Asosiy g‘oya…', active: true, sort: 0, sections: ['yosh:15-19', 'yosh:20-30', 'oila'], copies: 5, shelf: 'B-3', isbn: '978-9943-01-234-5', udk: '821.512.133', bbk: '84(5O‘)' },
      { id: 2, title: 'Shum bola', author: 'G‘afur G‘ulom', category: 'Badiiy', pages: 180, pdf_file_id: 'x', active: true, sort: 0, sections: ['milliy:5-8', 'yosh:10-14'], copies: 3, shelf: 'A-1' },
      { id: 3, title: 'Kichkina shahzoda', author: 'Antuan de Sent-Ekzyuperi', category: 'Badiiy', pages: 100, audio_file_id: 'x', trailer_url: 'https://youtu.be/dQw4w9WgXcQ', active: true, sort: 0, sections: ['milliy:5-8', 'oila'], copies: 4, shelf: 'C-2' },
      { id: 4, title: 'Bolalik', author: 'Oybek', category: 'Badiiy', pages: 260, audio_file_id: 'x', pdf_file_id: 'x', active: true, sort: 0, sections: ['jadid', 'milliy:9-11'], copies: 2, shelf: 'B-1' },
      { id: 5, title: 'Matematika: attestatsiya to‘plami', author: 'Metodik qo‘llanma', category: 'O‘quv', pages: 320, pdf_file_id: 'x', active: true, sort: 1, sections: ['attest:matematika'], copies: 6, shelf: 'D-4' }
    ],
    ka_employees: [
      { id: 1, tabel_no: '001', full_name: 'Rasulova Dilfuza', position: 'Filial rahbari', department: 'Ma’muriyat', salary: 6800000, rate: 1, allowance_pct: 20, bonus_pct: 10, sick_pct: 80, active: true, hired_at: '2019-09-01', phone: '+998 90 000 10 01', card_number: '8600 **** **** 0011' },
      { id: 2, tabel_no: '002', full_name: 'Karimov Bekzod', position: 'Bosh kutubxonachi', department: 'Abonement', salary: 5200000, rate: 1, allowance_pct: 15, bonus_pct: 0, sick_pct: 80, active: true, hired_at: '2019-09-01', phone: '+998 90 000 10 02', card_number: '8600 **** **** 0022' },
      { id: 3, tabel_no: '003', full_name: 'Xolmatova Nilufar', position: 'Kutubxonachi', department: 'O‘qish zali', salary: 4600000, rate: 1, allowance_pct: 10, bonus_pct: 0, sick_pct: 80, active: true, hired_at: '2019-09-01', phone: '+998 90 000 10 03', card_number: '8600 **** **** 0033' },
      { id: 4, tabel_no: '004', full_name: 'Ergashev Sherzod', position: 'Bibliograf', department: 'Axborot-bibliografiya', salary: 4600000, rate: 0.5, allowance_pct: 10, bonus_pct: 0, sick_pct: 80, active: true, hired_at: '2019-09-01', phone: '+998 90 000 10 04', card_number: '8600 **** **** 0044' },
      { id: 5, tabel_no: '005', full_name: 'Sobirova Madina', position: 'Hisobchi', department: 'Buxgalteriya', salary: 5000000, rate: 1, allowance_pct: 15, bonus_pct: 0, sick_pct: 80, active: true, hired_at: '2019-09-01', phone: '+998 90 000 10 05', card_number: '8600 **** **** 0055' }
    ],
    ka_timesheets: [{ employee_id: 3, month: '2026-12-01', norm_days: 22, worked_days: 19, sick_days: 3, vacation_days: 0, absent_days: 0, overtime_hours: 0 }],
    ka_payroll: [
      { id: 1, month: '2026-12-01', employee_id: 1, base: 6800000.0, allowance: 1360000.0, bonus: 680000.0, overtime_pay: 0, sick_pay: 0.0, vacation_pay: 0, other_accrual: 0, gross: 8840000.0, jshds: 1060800, inps: 8840, advance: 1500000, alimony: 0, other_deduction: 0, net: 6279200.0, social_tax: 2210000, status: 'draft', details: { norm: 22, worked: 22, cfg: { jshds: 12, inps: 0.1, social: 25 }, extraBonus: 0 }, emp: { full_name: 'Rasulova Dilfuza', position: 'Filial rahbari', tabel_no: '001', card_number: '8600 **** **** 0011' } },
      { id: 2, month: '2026-12-01', employee_id: 2, base: 5200000.0, allowance: 780000.0, bonus: 0.0, overtime_pay: 0, sick_pay: 0.0, vacation_pay: 0, other_accrual: 0, gross: 5980000.0, jshds: 717600, inps: 5980, advance: 1500000, alimony: 0, other_deduction: 0, net: 3762400.0, social_tax: 1495000, status: 'draft', details: { norm: 22, worked: 22, cfg: { jshds: 12, inps: 0.1, social: 25 }, extraBonus: 0 }, emp: { full_name: 'Karimov Bekzod', position: 'Bosh kutubxonachi', tabel_no: '002', card_number: '8600 **** **** 0022' } },
      { id: 3, month: '2026-12-01', employee_id: 3, base: 3972727.27, allowance: 397272.73, bonus: 0.0, overtime_pay: 0, sick_pay: 552000.0, vacation_pay: 0, other_accrual: 0, gross: 4922000.0, jshds: 590640, inps: 4922, advance: 0, alimony: 0, other_deduction: 0, net: 4331360.0, social_tax: 1230500, status: 'draft', details: { norm: 22, worked: 19, cfg: { jshds: 12, inps: 0.1, social: 25 }, extraBonus: 0 }, emp: { full_name: 'Xolmatova Nilufar', position: 'Kutubxonachi', tabel_no: '003', card_number: '8600 **** **** 0033' } },
      { id: 4, month: '2026-12-01', employee_id: 4, base: 2300000.0, allowance: 230000.0, bonus: 0.0, overtime_pay: 0, sick_pay: 0.0, vacation_pay: 0, other_accrual: 0, gross: 2530000.0, jshds: 303600, inps: 2530, advance: 0, alimony: 0, other_deduction: 0, net: 2226400.0, social_tax: 632500, status: 'draft', details: { norm: 22, worked: 22, cfg: { jshds: 12, inps: 0.1, social: 25 }, extraBonus: 0 }, emp: { full_name: 'Ergashev Sherzod', position: 'Bibliograf', tabel_no: '004', card_number: '8600 **** **** 0044' } },
      { id: 5, month: '2026-12-01', employee_id: 5, base: 5000000.0, allowance: 750000.0, bonus: 0.0, overtime_pay: 0, sick_pay: 0.0, vacation_pay: 0, other_accrual: 0, gross: 5750000.0, jshds: 690000, inps: 5750, advance: 0, alimony: 0, other_deduction: 0, net: 5060000.0, social_tax: 1437500, status: 'draft', details: { norm: 22, worked: 22, cfg: { jshds: 12, inps: 0.1, social: 25 }, extraBonus: 0 }, emp: { full_name: 'Sobirova Madina', position: 'Hisobchi', tabel_no: '005', card_number: '8600 **** **** 0055' } }
    ],
    ka_visits: [{ kind: 'maktab', purpose: 'kitob', cnt: 18 }, { kind: 'talaba', purpose: 'oqish_zali', cnt: 7 }, { kind: 'kattalar', purpose: 'kitob', cnt: 9 }, { kind: 'bola', purpose: 'tadbir', cnt: 4 }],
    ka_events: [
      { id: 1, title: '«O‘tkan kunlar» romani muhokamasi', kind: 'davra', held_at: new Date().toISOString(), place: 'O‘qish zali', audience: 34, photo_paths: [] },
      { id: 2, title: 'Yosh shoirlar bilan ijodiy uchrashuv', kind: 'uchrashuv', held_at: new Date(Date.now() - 3 * 864e5).toISOString(), place: 'Konferens zal', audience: 58, photo_paths: [] },
      { id: 3, title: 'Yangi kitoblar ko‘rgazmasi', kind: 'korgazma', held_at: new Date(Date.now() - 8 * 864e5).toISOString(), place: 'Foye', audience: 120, photo_paths: [] }
    ],
    ka_copies: [
      { id: 1, book_id: 1, inv_no: '1001', status: 'berilgan', source: 'sotib olish', price: 45000, act_no: '12', acquired_at: '2026-09-02', book: { title: 'O‘tkan kunlar', author: 'Abdulla Qodiriy' } },
      { id: 2, book_id: 1, inv_no: '1002', status: 'fond', source: 'sotib olish', price: 45000, act_no: '12', acquired_at: '2026-09-02', book: { title: 'O‘tkan kunlar', author: 'Abdulla Qodiriy' } },
      { id: 3, book_id: 2, inv_no: '1003', status: 'fond', source: 'sovga', price: null, acquired_at: '2026-10-14', book: { title: 'Shum bola', author: 'G‘afur G‘ulom' } },
      { id: 4, book_id: 3, inv_no: '1004', status: 'yoqolgan', source: 'homiylik', price: 38000, acquired_at: '2026-10-14', book: { title: 'Bolalik', author: 'Oybek' } },
      { id: 5, book_id: 3, inv_no: '1005', status: 'fond', source: 'homiylik', price: 38000, acquired_at: '2026-11-20', book: { title: 'Bolalik', author: 'Oybek' } }
    ],
    ka_reservations: [
      { id: 1, book_id: 2, member_id: 5, status: 'new', created_at: new Date(Date.now() - 2 * 3600e3).toISOString(), book: { id: 2, title: 'Shum bola', author: 'G‘afur G‘ulom', shelf: 'B-2' }, member: { full_name: 'Nazarova Shahzoda', card_no: 'F-00005', phone: '+998 99 000 00 05' } },
      { id: 2, book_id: 3, member_id: 4, status: 'ready', created_at: new Date(Date.now() - 26 * 3600e3).toISOString(), book: { id: 3, title: 'Bolalik', author: 'Oybek', shelf: 'A-1' }, member: { full_name: 'Aliyev Sardor', card_no: 'F-00004', phone: '+998 97 000 00 04' } }
    ],
    ka_loans: [
      { id: 1, book_id: 1, member_id: 1, issued_at: iso(now - 10 * D), due_at: iso(now + 4 * D), book: { title: 'O‘tkan kunlar', author: 'Abdulla Qodiriy' }, member: { full_name: 'Karimova Dilnoza', phone: '+998 90 000 00 01', card_no: 'F-00001' } },
      { id: 2, book_id: 2, member_id: null, reader_name: 'Ergasheva Malika', reader_phone: '+998 94 111 22 33', inv_no: '1024', issued_at: iso(now - 20 * D), due_at: iso(now - 6 * D), book: { title: 'Shum bola', author: 'G‘afur G‘ulom' } },
      { id: 3, book_id: 4, member_id: 2, issued_at: iso(now - 25 * D), due_at: iso(now - 11 * D), returned_at: iso(now - 12 * D), book: { title: 'Bolalik', author: 'Oybek' }, member: { full_name: 'Rahimov Jasur', phone: '+998 93 000 00 02', card_no: 'F-00002' } }
    ],
    ka_relatives: [
      { id: 1, member_id: 5, relation: 'Ona', full_name: 'Nazarova Gulnora', phone: '+998 90 555 11 22', tg_username: 'gulnora_n', linked_at: iso(now - 2 * D), child: { full_name: 'Nazarova Shahzoda', grade: 9 } },
      { id: 2, member_id: 5, relation: 'Ota', full_name: 'Nazarov Bahodir', phone: '+998 91 555 33 44', child: { full_name: 'Nazarova Shahzoda', grade: 9 } },
      { id: 3, member_id: 3, relation: 'Buvi', full_name: 'Tursunova Saodat', phone: '+998 97 222 11 00', linked_at: iso(now - 4 * D), child: { full_name: 'Tursunova Madina' } }
    ],
    ka_pledges: [
      { id: 1, member_id: 5, kind: 'safar', text: 'Samarqandga oilaviy sayohat', status: 'active', child: { full_name: 'Nazarova Shahzoda' }, rel: { relation: 'Ona', full_name: 'Nazarova Gulnora' } },
      { id: 2, member_id: 3, kind: 'kitob', text: '«Alpomish» sovg‘a nashri', status: 'due', due_reason: '«Kitobxonlar jangi» turnirida 1-o‘rinni egalladi', child: { full_name: 'Tursunova Madina' }, rel: { relation: 'Buvi', full_name: 'Tursunova Saodat' } }
    ],
    ka_parent_notes: [
      { id: 1, kind: 'finish', created_at: iso(now - 1 * D), member: { full_name: 'Nazarova Shahzoda' }, rel: { relation: 'Ona' }, book: { title: 'Kichkina shahzoda' } },
      { id: 2, kind: 'start', created_at: iso(now - 3 * D), member: { full_name: 'Nazarova Shahzoda' }, rel: { relation: 'Ona' }, book: { title: 'Kichkina shahzoda' } },
      { id: 3, kind: 'pledge_due', created_at: iso(now - 0.2 * D), member: { full_name: 'Tursunova Madina' }, rel: { relation: 'Buvi' } }
    ],
    ka_tournaments: [{ id: 1, title: 'Kitobxonlar jangi — dekabr', age_group: '15–19 yosh', size: 8, q_count: 7, status: 'running', round: 2, hours_per_round: 24 }],
    ka_tour_entries: [1, 2, 3, 4, 5].map(i => ({ tournament_id: 1, member_id: i, member: { full_name: members.find(m => m.id === i).full_name } })),
    ka_battles: [
      { id: 1, tournament_id: 1, round: 1, slot: 0, a_id: 3, b_id: null, status: 'done', winner_id: 3, a_score: 0, b_score: 0, a_ans: [], b_ans: [] },
      { id: 2, tournament_id: 1, round: 1, slot: 1, a_id: 1, b_id: null, status: 'done', winner_id: 1, a_score: 0, b_score: 0, a_ans: [], b_ans: [] },
      { id: 3, tournament_id: 1, round: 1, slot: 2, a_id: 5, b_id: null, status: 'done', winner_id: 5, a_score: 0, b_score: 0, a_ans: [], b_ans: [] },
      { id: 4, tournament_id: 1, round: 1, slot: 3, a_id: 2, b_id: 4, status: 'done', winner_id: 2, a_score: 112, b_score: 87, a_ans: [1, 1, 1, 1, 1, 1, 1], b_ans: [1, 1, 1, 1, 1, 1, 1] },
      { id: 5, tournament_id: 1, round: 2, slot: 0, a_id: 3, b_id: 1, status: 'active', a_score: 64, b_score: 51, a_ans: [1, 1, 1, 1], b_ans: [1, 1, 1] },
      { id: 6, tournament_id: 1, round: 2, slot: 1, a_id: 5, b_id: 2, status: 'done', winner_id: 5, a_score: 98, b_score: 90, a_ans: [1, 1, 1, 1, 1, 1, 1], b_ans: [1, 1, 1, 1, 1, 1, 1] },
      { id: 7, tournament_id: null, a_id: 4, b_id: 1, status: 'done', winner_id: 4, a_score: 104, b_score: 77, created_at: '2026-12-15T15:20:00Z', a: { full_name: 'Aliyev Sardor' }, b: { full_name: 'Tursunova Madina' } },
      { id: 8, tournament_id: null, a_id: 2, b_id: null, status: 'waiting', a_score: 0, b_score: 0, created_at: '2026-12-16T09:05:00Z', a: { full_name: 'Karimova Dilnoza' } }
    ],
    ka_fcontests: [{ id: 1, title: 'Oilaviy kitobxonlik quizi — qish', description: 'Yagona kitoblar ro‘yxati bo‘yicha', fee: 50000, org_pct: 10, split: [50, 30, 20], time_limit_min: 20, status: 'registration', questions: [{ q: 'Savol', o: ['A', 'B'], a: 0 }] }],
    ka_fentries: [
      { id: 1, contest_id: 1, member_id: 5, family_name: 'Nazarovlar oilasi', family_size: 4, amount: 50000, pay_status: 'Tasdiqlandi', status: 'registered', correct: 0, prize: 0, member: { full_name: 'Nazarova Shahzoda', phone: '+998 99 000 00 05' } },
      { id: 2, contest_id: 1, member_id: 3, family_name: 'Tursunovlar oilasi', family_size: 3, amount: 50000, pay_status: 'Tasdiqlandi', status: 'registered', correct: 0, prize: 0, member: { full_name: 'Tursunova Madina', phone: '+998 97 000 00 03' } },
      { id: 3, contest_id: 1, member_id: 1, family_name: 'Karimovlar oilasi', family_size: 5, amount: 50000, pay_status: 'Kutilmoqda', receipt_file_id: 'r1', status: 'registered', correct: 0, prize: 0, member: { full_name: 'Karimova Dilnoza', phone: '+998 90 000 00 01' } }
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
      { id: 1, group_id: 1, dm_member_id: null, member_id: 1, author_name: 'Karimova Dilnoza', kind: 'text', text: 'Assalomu alaykum! 5-bobni o‘qib chiqdim 📖', created_at: iso(now - D - 3 * H) },
      { id: 2, group_id: 1, dm_member_id: null, staff_id: 'demo-user', author_name: 'Demo Ustoz', kind: 'text', text: 'Ajoyib! Bugungi darsda shu bobni muhokama qilamiz.', reply_to: 1, created_at: iso(now - D - 2 * H) },
      { id: 3, group_id: 1, dm_member_id: null, member_id: 3, author_name: 'Tursunova Madina', kind: 'text', text: 'Otabekning Marg‘ilonga qaytishi juda ta’sirli yozilgan 😢', created_at: iso(now - 50 * 60000) },
      { id: 4, group_id: 1, dm_member_id: null, staff_id: 'demo-user', author_name: 'Demo Ustoz', kind: 'call', text: 'Video dars boshlandi', created_at: iso(now - 40 * 60000) },
      { id: 5, group_id: 1, dm_member_id: null, member_id: 2, author_name: 'Rahimov Jasur', kind: 'text', text: 'Ustoz, keyingi bob uchun savollar bormi?', created_at: iso(now - 12 * 60000) },
      { id: 6, group_id: 2, dm_member_id: null, staff_id: 'demo-user', author_name: 'Demo Ustoz', kind: 'text', text: 'Ertaga soat 18:00 da tanlovga tayyorgarlik darsi bo‘ladi.', created_at: iso(now - 2 * D) },
      { id: 7, group_id: null, dm_member_id: 1, member_id: 1, author_name: 'Karimova Dilnoza', kind: 'text', text: 'Ustoz, audio taqrizimni tekshirib bera olasizmi?', created_at: iso(now - 4 * H) },
      { id: 8, group_id: null, dm_member_id: 1, staff_id: 'demo-user', author_name: 'Demo Ustoz', kind: 'text', text: 'Albatta! Bugun kechqurun eshitib, javob yozaman 👍', delivered: true, created_at: iso(now - 3 * H) },
      { id: 9, group_id: null, dm_member_id: 1, member_id: 1, author_name: 'Karimova Dilnoza', kind: 'voice', text: '', file_url: 'https://example.invalid/demo.ogg', duration_sec: 23, created_at: iso(now - 30 * 60000) },
      { id: 10, group_id: null, dm_member_id: 1, member_id: 1, author_name: 'Karimova Dilnoza', kind: 'text', text: 'Rahmat katta! 🌸', created_at: iso(now - 25 * 60000) },
      { id: 11, group_id: null, dm_member_id: 2, staff_id: 'demo-user', author_name: 'Demo Ustoz', kind: 'file', text: 'Tanlov nizomi', file_url: 'https://example.invalid/nizom.pdf', file_name: 'Tanlov_nizomi.pdf', file_size: 248000, delivered: true, created_at: iso(now - 3 * D) }
    ],
    ka_chat_reads: [],
    ka_orgs: [
      { id: 1, name: '«Navoiyazot» AJ', kind: 'korxona', inn: '200123456', contact_name: 'Rasulova Nigora (HR)', phone: '+998 79 222 33 44', seats: 120, valid_until: iso(now + 200 * D).slice(0, 10), join_code: 'NAZ7K2', departments: ['Buxgalteriya', 'Kadrlar bo‘limi', 'Ishlab chiqarish', 'IT bo‘limi'], goal_min: 15, manager_member_id: 1, premium: true, active: true, note: 'Shartnoma № 14/2026' },
      { id: 2, name: 'Navoiy viloyat hokimligi', kind: 'davlat', contact_name: 'Yo‘ldoshev Anvar', seats: 80, valid_until: iso(now + 90 * D).slice(0, 10), join_code: 'HOK3M9', departments: ['Ijtimoiy soha', 'Iqtisodiyot'], goal_min: 20, premium: true, active: true },
      { id: 3, name: '12-son maktab o‘qituvchilari', kind: 'maktab', seats: 60, valid_until: null, join_code: 'MKT12A', departments: [], goal_min: 15, premium: false, active: true }
    ],
    ka_org_challenges: [
      { id: 1, org_id: null, title: 'Navoiy oyligi: 30 kunda 600 daqiqa', description: 'Alisher Navoiy tavalludi munosabati bilan tashkilotlararo marafon', book_ids: [1, 2], goal_min: 600, starts_on: iso(now - 10 * D).slice(0, 10), ends_on: iso(now + 20 * D).slice(0, 10), prize: 'G‘olib jamoaga kitob to‘plami', active: true },
      { id: 2, org_id: 1, title: 'Yangi yil oldidan: 5 kitob', description: null, book_ids: [3], goal_min: 300, starts_on: iso(now + 5 * D).slice(0, 10), ends_on: iso(now + 35 * D).slice(0, 10), prize: null, active: true }
    ],
    ka_collections: [
      { id: 1, title: 'Jadidlar merosi', emoji: '🕊', color: '#0f766e', description: 'Behbudiy, Fitrat, Cho‘lpon — milliy uyg‘onish adabiyoti', book_ids: [1, 2], sort: 0, active: true },
      { id: 2, title: 'Yozgi ta’til uchun', emoji: '☀️', color: '#ea580c', description: 'Maktab o‘quvchilari uchun 10 ta tanlangan kitob', book_ids: [3, 1], sort: 1, active: true }
    ],
    ka_reading_days: [0, 1, 2, 3, 4, 5, 6, 7].flatMap(i => [1, 2, 3].slice(0, 3 - (i % 2)).map(m => ({ member_id: m, day: iso(now - i * D).slice(0, 10), seconds: 600 + m * 420 + i * 60 }))),
    ka_reading: [
      { member_id: 1, book_id: 1, status: 'reading', seconds: 7400, book: { title: 'O‘tkan kunlar' } },
      { member_id: 2, book_id: 3, status: 'finished', seconds: 5200, book: { title: 'Kichkina shahzoda' } },
      { member_id: 3, book_id: 2, status: 'reading', seconds: 2900, book: { title: 'Shum bola' } }
    ],
    ka_payments: [], ka_recordings: [], ka_homework: [], ka_hw_submissions: [], ka_reading_logs: [],
    ka_videos: [
      { id: 1, title: '«O‘tkan kunlar» — 1-dars: davr va qahramonlar', description: 'Roman yozilgan davr, Otabek va Kumush obrazlari', book_id: 1, book: { title: 'O‘tkan kunlar' }, video_url: 'https://youtu.be/dQw4w9WgXcQ', duration_sec: 1520, views: 34, active: true, premium: false, sort: 0 },
      { id: 2, title: 'Tanlovga tayyorgarlik: tezkor savol-javob sirlari', book: null, video_file_id: 'x', duration_sec: 960, views: 21, active: true, premium: false, sort: 1 },
      { id: 3, title: '«Kichkina shahzoda» — muhokama', book_id: 3, book: { title: 'Kichkina shahzoda' }, video_path: 'lesson/demo.mp4', duration_sec: 1785, views: 12, active: true, premium: true, sort: 2 }
    ],
    ka_sim_seasons: [{ id: 1, title: 'Yosh kitobxon — sinov tanlovi 2026', age_group: '20–30 yosh', status: 'running', current_stage: 2, created_at: iso(now - 20 * D), stages: [
      { n: 1, name: 'Mahalla bosqichi', emoji: '🏘', real: '25 test savoli, har biri 4 ball', pass: { type: 'score', value: 60 } },
      { n: 2, name: 'Tuman (shahar) bosqichi', emoji: '🏙', real: '«Tezkor savol-javob» (10 ta ovozli savol, 30 soniyada ovozli javob) va «Badiiy asarlar bilimdoni» (tasodifiy asar, 2 daqiqa ovozli sharh)', pass: { type: 'top', value: 20 } },
      { n: 3, name: 'Viloyat bosqichi', emoji: '🗺', real: 'Badiiy asarlar bilimdoni va asar taqdimoti', pass: { type: 'top', value: 10 } },
      { n: 4, name: 'Respublika finali', emoji: '🏆', real: '5 ta shart', pass: { type: 'top', value: 3 } }] }],
    ka_sim_rounds: [
      { id: 1, season_id: 1, stage: 1, ord: 1, name: 'Kitobxonlik testi', kind: 'test', questions: Array(25).fill({ q: 'Savol', o: ['A', 'B', 'C', 'D'], a: 0 }), points_per_q: 4, time_limit_min: 30, status: 'closed' },
      { id: 2, season_id: 1, stage: 2, ord: 2, name: 'Tezkor savol-javob', kind: 'voiceqa', points_per_q: 5, sec_per_q: 30, status: 'closed', questions: [
        { q: '«O‘tkan kunlar» asarining muallifi kim?', ans: 'Abdulla Qodiriy', voice: 'x' }, { q: 'Zebi qaysi asar qahramoni?', ans: '«Kecha va kunduz»', voice: 'x' },
        { q: '«Boburnoma» asarining muallifi kim?', ans: 'Zahiriddin Muhammad Bobur' }] },
      { id: 3, season_id: 1, stage: 2, ord: 3, name: 'Badiiy asarlar bilimdoni', kind: 'bookdraw', audio_max_sec: 120, max_points: 50, time_limit_min: 10, status: 'open', closes_at: iso(now + 20 * H),
        questions: [{ title: 'O‘tkan kunlar — Abdulla Qodiriy' }, { title: 'Kecha va kunduz — Cho‘lpon' }, { title: 'Sarob — Abdulla Qahhor' }, { title: 'Kichkina shahzoda — Antuan de Sent-Ekzyuperi' }] },
      { id: 4, season_id: 1, stage: 3, ord: 4, name: 'Badiiy asarlar bilimdoni', kind: 'test', questions: Array(20).fill({ q: 'Savol', o: ['A', 'B'], a: 0 }), points_per_q: 2.5, time_limit_min: 20, status: 'draft' },
      { id: 5, season_id: 1, stage: 3, ord: 5, name: 'Asar taqdimoti', kind: 'audio', questions: [], audio_max_sec: 180, max_points: 50, status: 'draft' },
      { id: 6, season_id: 1, stage: 4, ord: 6, name: 'Tezkor savol-javob', kind: 'voiceqa', questions: Array(10).fill({ q: 'Savol', ans: 'Javob' }), points_per_q: 3, sec_per_q: 30, status: 'draft' }
    ],
    ka_sim_entries: [
      { id: 1, season_id: 1, member_id: 3, stage: 2, status: 'active', history: [{ stage: 1, score: 92, rank: 1, of: 5, passed: true }], member: { full_name: 'Tursunova Madina', city: 'Qarshi' } },
      { id: 2, season_id: 1, member_id: 1, stage: 2, status: 'active', history: [{ stage: 1, score: 84, rank: 2, of: 5, passed: true }], member: { full_name: 'Karimova Dilnoza', city: 'Qarshi' } },
      { id: 3, season_id: 1, member_id: 2, stage: 2, status: 'active', history: [{ stage: 1, score: 72, rank: 3, of: 5, passed: true }], member: { full_name: 'Rahimov Jasur', city: 'Shahrisabz' } },
      { id: 4, season_id: 1, member_id: 4, stage: 1, status: 'out', out_stage: 1, history: [{ stage: 1, score: 48, rank: 5, of: 5, passed: false }], member: { full_name: 'Aliyev Sardor', city: 'Kitob' } }
    ],
    ka_sim_results: [
      { id: 1, round_id: 2, member_id: 3, score: 0, status: 'pending', qorder: [0, 1, 2], answers: [{ f: 'a1', d: 4, t: 9 }, { f: 'a2', d: 6, t: 41, late: true }, { skip: true }], duration_sec: 0 },
      { id: 2, round_id: 2, member_id: 1, score: 10, status: 'graded', correct: 2, total: 3, duration_sec: 0 },
      { id: 3, round_id: 3, member_id: 1, score: 0, status: 'pending', file_id: 'v1', duration: 112, drawn: 'Kecha va kunduz — Cho‘lpon', late: 0 },
      { id: 4, round_id: 3, member_id: 2, score: 0, status: 'in_progress', drawn: 'Sarob — Abdulla Qahhor' }
    ]
  };
  const rpc = {
    ka_chat_list: [
      { chat: 'g:1', ref_id: 1, title: 'Payshanba kitob klubi', members: 12, last_id: 5, last_text: 'Ustoz, keyingi bob uchun savollar bormi?', last_kind: 'text', last_author: 'Rahimov Jasur', last_mine: false, last_at: iso(now - 12 * 60000), unread: 2, live_meeting: 4, can_write: true },
      { chat: 'd:1', ref_id: 1, title: 'Karimova Dilnoza', members: null, last_id: 10, last_text: 'Rahmat katta! 🌸', last_kind: 'text', last_author: 'Karimova Dilnoza', last_mine: false, last_at: iso(now - 25 * 60000), unread: 2, live_meeting: null, can_write: true },
      { chat: 'g:2', ref_id: 2, title: 'Tanlovga tayyorlov', members: 8, last_id: 6, last_text: 'Ertaga soat 18:00 da tanlovga tayyorgarlik darsi bo‘ladi.', last_kind: 'text', last_author: 'Demo Ustoz', last_mine: true, last_at: iso(now - 2 * D), unread: 0, live_meeting: null, can_write: true },
      { chat: 'd:2', ref_id: 2, title: 'Rahimov Jasur', members: null, last_id: 11, last_text: 'Tanlov nizomi', last_kind: 'file', last_author: 'Demo Ustoz', last_mine: true, last_at: iso(now - 3 * D), unread: 0, live_meeting: null, can_write: true }
    ],
    ka_dashboard: { members: 5, members_week: 3, paid: 0, books: 4, opens: 4, attempts: 2, passed: 1, reviews_new: 1, completions: 2, groups: 2, payments_pending: 0, revenue_month: 0, meetings_next: 3 },
    ka_leaderboard: [
      { rank: 1, member_id: 3, full_name: 'Tursunova Madina', city: 'Qarshi', points: 18, books: 1, contests: 0 },
      { rank: 2, member_id: 2, full_name: 'Rahimov Jasur', city: 'Shahrisabz', points: 17, books: 1, contests: 0 }
    ],
    ka_jaas_webhook_url: '— demo —',
    ka_org_board: [
      { org_id: 1, name: '«Navoiyazot» AJ', kind: 'korxona', members: 64, active: 41, minutes: 18240, avg_min: 285, finished: 23 },
      { org_id: 2, name: 'Navoiy viloyat hokimligi', kind: 'davlat', members: 37, active: 19, minutes: 7030, avg_min: 190, finished: 9 },
      { org_id: 3, name: '12-son maktab o‘qituvchilari', kind: 'maktab', members: 22, active: 18, minutes: 5280, avg_min: 240, finished: 11 }
    ],
    ka_org_stats: [['Karimova Dilnoza', 'Buxgalteriya', 640, 22, 3, 2], ['Rahimov Jasur', 'IT bo‘limi', 515, 19, 2, 1], ['Tursunova Madina', 'Kadrlar bo‘limi', 470, 18, 1, 1], ['Aliyev Sardor', 'Ishlab chiqarish', 390, 14, 1, 0], ['Nazarova Shahzoda', 'IT bo‘limi', 355, 15, 2, 2], ['Qodirov Bekzod', 'Ishlab chiqarish', 210, 9, 0, 0], ['Ergasheva Lola', 'Buxgalteriya', 180, 8, 1, 1], ['Sobirov Ulug‘bek', 'Ishlab chiqarish', 0, 0, 0, 0]]
      .map(([n, d, m, dy, f, t], i) => ({ member_id: i + 1, full_name: n, dept: d, joined_at: iso(now - 40 * D), minutes: m, days: dy, finished: f, tests: t, last_day: m ? iso(now - (i % 3) * D).slice(0, 10) : null })),
    ka_library_report: { issued: 24, returned: 19, on_hand: 7, overdue: 2, readers: 17, new_members: 12, active_members: 41, opens: 136, completions: 9, fund_titles: 5, fund_copies: 20, e_titles: 5, parents: 2,
      top_books: [{ title: 'O‘tkan kunlar', n: 31 }, { title: 'Kichkina shahzoda', n: 22 }, { title: 'Shum bola', n: 14 }], by_section: { yosh: 3, milliy: 3, oila: 2, jadid: 1, attest: 1 },
      visits: 486, visits_by_kind: { maktab: 214, talaba: 96, kattalar: 131, bola: 33, boshqa: 12 }, visits_by_purpose: { kitob: 260, oqish_zali: 118, tadbir: 74, internet: 26, maslahat: 8 },
      events: 7, events_audience: 312, events_by_kind: { taqdimot: 2, uchrashuv: 2, davra: 1, kitobxonlik_soati: 2 }, reservations: 11, acquired: 48, acquired_sum: 2160000, written_off: 3, lost: 1, inventory: 20,
      top_readers: [{ name: 'Nazarova Shahzoda', n: 6 }, { name: 'Rahimov Jasur', n: 5 }, { name: 'Tursunova Madina', n: 4 }] },
    ka_next_inv: 1021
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
        if (v === 'is.null') rows = rows.filter(r => r[k] == null);
        const c = /^(lt|gt)\.(-?\d+)$/.exec(v);
        if (c) rows = rows.filter(r => r[k] == null || (c[1] === 'lt' ? r[k] < +c[2] : r[k] > +c[2]));
      }
      const ord = /^(\w+)\.desc/.exec(url.searchParams.get('order') || '');
      if (ord && ord[1] === 'id') rows.sort((a, b) => (b.id || 0) - (a.id || 0));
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
