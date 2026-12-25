// Demo rejim: server yo'q, ma'lumotlar faqat shu brauzerda (localStorage).
const KEY = 'mz-demo-v1';
const uid = () => crypto.randomUUID();
export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tashkent' });

function seed() {
  const day = today(), month = day.slice(0, 7) + '-01';
  const teachers = [{ id: uid(), name: 'Dilnoza Karimova', phone: '+998 90 111 22 33', salary_percent: 40, salary_fixed: 0 },
    { id: uid(), name: 'Jasur Aliyev', phone: '+998 93 444 55 66', salary_percent: 0, salary_fixed: 3000000 }];
  const groups = [{ id: uid(), name: 'Ingliz tili B1', course: 'Ingliz tili', teacher_id: teachers[0].id, days: 'Du-Chor-Ju', start_time: '14:00', room: '1', fee: 450000, archived: false },
    { id: uid(), name: 'Matematika 9', course: 'Matematika', teacher_id: teachers[1].id, days: 'Se-Pay-Sha', start_time: '16:00', room: '2', fee: 400000, archived: false }];
  const names = ['Aziza Rahimova', 'Bekzod Tursunov', 'Kamola Yusupova', 'Sardor Nazarov', 'Madina Ergasheva', 'Otabek Qodirov'];
  const students = names.map((name, i) => ({ id: uid(), name, phone: `+998 90 000 00 0${i}`, parent_phone: '', note: '', archived: false }));
  const enrollments = students.map((s, i) => ({ id: uid(), student_id: s.id, group_id: groups[i % 2].id, fee: null, joined: month, left_at: null }));
  const charges = enrollments.map(e => ({ id: uid(), student_id: e.student_id, group_id: e.group_id, month, amount: groups.find(g => g.id === e.group_id).fee }));
  const payments = students.slice(0, 4).map((s, i) => ({ id: uid(), student_id: s.id, amount: i === 3 ? 200000 : charges[i].amount, method: i % 2 ? 'Karta' : 'Naqd', day, note: '' }));
  return {
    mz_teachers: teachers, mz_groups: groups, mz_students: students, mz_enrollments: enrollments, mz_charges: charges, mz_payments: payments,
    mz_attendance: [], mz_invites: [], mz_members: [],
    mz_expenses: [{ id: uid(), amount: 2000000, category: 'Ijara', day, note: '' }],
    mz_leads: [{ id: uid(), name: 'Shahzod', phone: '+998 99 123 45 67', course: 'Ingliz tili', source: 'Instagram', note: '', status: 'yangi', created_at: day }]
  };
}

export function demo() {
  let db;
  try { db = JSON.parse(localStorage.getItem(KEY)); } catch { db = null; }
  db ||= seed();
  const save = () => localStorage.setItem(KEY, JSON.stringify(db));
  save();
  const center = { id: 'demo', name: 'Demo o\'quv markaz', paid_until: '2099-12-31' };
  return {
    list: async t => structuredClone(db[t] || []),
    async insert(t, row) { const r = { id: uid(), created_at: today(), ...row }; if (t === 'mz_invites') r.code = r.id.slice(0, 8).toUpperCase(); db[t].push(r); save(); return r; },
    async update(t, id, row) { Object.assign(db[t].find(r => r.id === id), row); save(); },
    async remove(t, id, key = 'id') { db[t] = db[t].filter(r => r[key] !== id); save(); },
    async attendance(rows) {
      rows.forEach(n => {
        const old = db.mz_attendance.find(a => a.group_id === n.group_id && a.student_id === n.student_id && a.day === n.day);
        if (old) old.present = n.present; else db.mz_attendance.push({ id: uid(), ...n });
      });
      save();
    },
    async rpc(fn, { p_month }) {
      if (fn !== 'mz_charge_month') throw new Error('Demo rejimda mavjud emas');
      const m = p_month.slice(0, 7); let n = 0;
      db.mz_enrollments.forEach(e => {
        const g = db.mz_groups.find(x => x.id === e.group_id), s = db.mz_students.find(x => x.id === e.student_id);
        if (g.archived || s.archived || e.joined.slice(0, 7) > m || (e.left_at && e.left_at.slice(0, 7) < m)) return;
        if (db.mz_charges.some(c => c.student_id === e.student_id && c.group_id === e.group_id && c.month.startsWith(m))) return;
        db.mz_charges.push({ id: uid(), student_id: s.id, group_id: g.id, month: m + '-01', amount: e.fee ?? g.fee }); n++;
      });
      save();
      return n;
    },
    me: async () => ({ member: { role: 'owner', full_name: 'Demo rahbar' }, center, platform: false }),
    signOut: async () => { localStorage.removeItem(KEY); }
  };
}
