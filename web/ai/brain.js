// Registan AI: savolni tushunish (model) + javobni CRM ma'lumotidan hisoblash.
// Raqamlar hech qachon "to'qilmaydi": faqat berilgan ma'lumotdan olinadi.
(function (g) {
  const M = typeof module !== 'undefined' ? require('./model.js') : g.RegistanModel;

  const CLASS_RE = /(?<![\d])(\d{1,2})\s*[-–]?\s*([abvgde])(?![a-z‘’'ʻ])/i;
  const GRADE_RE = /(?<![\d])(\d{1,2})\s*[-–]?\s*(?:sinflar|sinf|parallel)/i;

  const words = s => M.normalize(s).split(' ').filter(Boolean);
  const SUFFIX = /^(ning|ni|ga|da|dan|chi)?$/;

  // Savoldagi ism-familiyaga mos o'quvchilar (eng ko'p so'zi mos kelganlar)
  function findStudents(question, students) {
    const q = words(question).filter(w => w.length > 2);
    let best = 0, found = [];
    const matched = new Set();
    for (const s of students) {
      const hits = [];
      for (const part of words(s.fullName)) {
        if (part.length < 3) continue;
        const w = q.find(x => x.startsWith(part) && SUFFIX.test(x.slice(part.length)));
        if (w) hits.push(w);
      }
      if (!hits.length || hits.length < best) continue;
      if (hits.length > best) { best = hits.length; found = []; matched.clear(); }
      found.push(s);
      hits.forEach(h => matched.add(h));
    }
    return { found, matched };
  }

  // Aniq nom va raqamlarni umumiy belgilarga almashtirish
  function parse(question, data) {
    const cls = question.match(CLASS_RE);
    const grade = !cls && question.match(GRADE_RE);
    let text = question;
    if (cls) text = text.replace(cls[0], ' _sinf_ ');
    if (grade) text = text.replace(grade[0], ' _parallel_ ');
    const { found, matched } = findStudents(text, data.students);
    if (found.length) text = words(text).map(w => matched.has(w) ? '_ism_' : w).join(' ').replace(/_ism_( _ism_)+/g, '_ism_');
    return {
      text,
      className: cls ? `${cls[1]}-${cls[2].toUpperCase()}` : null,
      grade: grade ? grade[1] : null,
      students: found
    };
  }

  const money = n => (Number(n) || 0).toLocaleString('ru-RU') + ' so‘m';
  const gradeOf = c => (String(c || '').match(/\d+/) || [''])[0];
  const avg = list => list.length ? Math.round(list.reduce((a, s) => a + (Number(s.score) || 0), 0) / list.length * 10) / 10 : 0;
  const top = (list, n) => [...list].sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0)).slice(0, n);
  const lines = (list, f) => list.map((x, i) => `${i + 1}. ${f(x)}`).join('\n');
  const cap = (list, f, n = 15) => lines(list.slice(0, n), f) + (list.length > n ? `\n… yana ${list.length - n} ta` : '');

  const HELP = 'Men Registan AI’man. Mendan so‘rashingiz mumkin:\n• Nechta o‘quvchi bor? 7-A sinfda nechta bola?\n• 7-A sinf rahbari kim? 7-A ro‘yxati\n• Karimov Azizbek qaysi sinfda?\n• 5-sinflarda TOP-3\n• O‘rtacha ball, eng kuchli sinf\n• Raqamsiz o‘quvchilar\n• Kassa, Kids Mock, bot arizalari';

  function reply(intent, p, data) {
    const { students, classes, payments = [], mockStudents = [], registrations = [] } = data;
    const inScope = p.className ? students.filter(s => s.className === p.className)
      : p.grade ? students.filter(s => gradeOf(s.className) === p.grade) : students;
    const where = p.className ? `${p.className} sinfda` : p.grade ? `${p.grade}-sinflarda` : 'Jami';
    if (p.className && !classes.some(c => c.name === p.className) && !inScope.length) return `${p.className} sinf bazada topilmadi.`;

    switch (intent) {
      case 'salom': return 'Assalomu alaykum! ' + HELP;
      case 'rahmat': return 'Arzimaydi! Yana savol bo‘lsa, yozing.';
      case 'yordam': return HELP;
      case 'oquvchi_soni': return `${where} ${inScope.length} ta o‘quvchi bor.`;
      case 'sinf_soni': {
        const list = p.grade ? classes.filter(c => gradeOf(c.name) === p.grade) : classes;
        return `${p.grade ? p.grade + '-sinflarda' : 'Bazada'} ${list.length} ta sinf bor: ${list.map(c => c.name).join(', ')}`;
      }
      case 'sinf_rahbari': {
        if (!p.className) return 'Qaysi sinf? Masalan: “7-A sinf rahbari kim?”';
        const c = classes.find(x => x.name === p.className);
        return c?.teacher ? `${c.name} sinf rahbari: ${c.teacher}${c.phone ? `, ${c.phone}` : ''}` : `${p.className} sinf rahbari kiritilmagan.`;
      }
      case 'royxat':
        if (!p.className) return 'Qaysi sinf ro‘yxati kerak? Masalan: “7-A ro‘yxati”.';
        return inScope.length ? `${p.className} (${inScope.length} ta):\n` + cap(inScope, s => s.fullName, 40) : `${p.className} sinfda o‘quvchi yo‘q.`;
      case 'oquvchi_malumoti':
        if (!p.students.length) return 'Bunday o‘quvchini topmadim. Familiya va ismni to‘liqroq yozing.';
        return cap(p.students, s => `${s.fullName}: ${s.className}, ball ${s.score ?? '—'}, tel: ${s.phone || 'yo‘q'}`, 8);
      case 'top': return inScope.length ? `${where} eng yuqori natijalar:\n` + lines(top(inScope, 5), s => `${s.fullName} (${s.className}) — ${s.score} ball`) : 'O‘quvchi yo‘q.';
      case 'ortacha_ball': return inScope.length ? `${where} o‘rtacha ball: ${avg(inScope)} (${inScope.length} ta o‘quvchi).` : 'O‘quvchi yo‘q.';
      case 'kuchli_sinf': {
        const list = classes.filter(c => !p.grade || gradeOf(c.name) === p.grade)
          .map(c => ({ c, s: students.filter(s => s.className === c.name) })).filter(x => x.s.length)
          .map(x => ({ ...x.c, avg: avg(x.s) })).sort((a, b) => b.avg - a.avg).slice(0, 5);
        return list.length ? 'O‘rtacha ball bo‘yicha eng kuchli sinflar:\n' + lines(list, c => `${c.name} — ${c.avg} (${c.teacher || 'rahbarsiz'})`) : 'Ma’lumot yo‘q.';
      }
      case 'raqamsiz': {
        const list = inScope.filter(s => !String(s.phone || '').trim());
        return list.length ? `${where} raqamsiz o‘quvchilar: ${list.length} ta\n` + cap(list, s => `${s.fullName} (${s.className})`) : `${where} hamma o‘quvchining raqami bor.`;
      }
      case 'kassa': {
        const sum = k => payments.reduce((a, x) => a + (Number(x[k]) || 0), 0);
        return `Kassada ${payments.length} ta to‘lov yozuvi.\nTushum: ${money(sum('finalAmount'))}\nBerilgan chegirma: ${money(sum('discount'))}`;
      }
      case 'kidsmock': return mockStudents.length ? `Kids Mock natijalari: ${mockStudents.length} ta.\nEng yuqorilari:\n` + lines(top(mockStudents, 3), s => `${s.fullName} — ${s.score} ball`) : 'Kids Mock natijalari hali yo‘q.';
      case 'arizalar': return `Bot arizalari: ${registrations.filter(r => r.status !== 'Bekor').length} ta (bekor qilinganlarsiz).`;
      default: return 'Savolni tushunmadim. ' + HELP;
    }
  }

  function answer(net, question, data) {
    const p = parse(question, data);
    let { label, score } = M.predict(net, p.text);
    // Faqat ism yozilgan bo'lsa — o'quvchi qidiruvi
    if (p.students.length && words(p.text).every(w => w === '_ism_')) { label = 'oquvchi_malumoti'; score = 1; }
    if (score < 0.5) label = 'nomalum';
    return { intent: label, score, text: reply(label, p, data) };
  }

  const api = { parse, answer };
  if (typeof module !== 'undefined') module.exports = api; else g.RegistanBrain = api;
})(typeof window !== 'undefined' ? window : globalThis);
