// =========================================================
// REGISTAN CRM — 🪪 O'quvchi ismining yagona ko'rinishi
//   "ГАФУРОВА АЗИЗА БЕКЗОД ҚИЗИ" (12-maktab) -> "Aziza Gafurova (12-maktab 75/2)"
//   • kirill -> lotin, BOSH HARF -> Bosh harf, otasining ismi tashlanadi, tartib: Ism Familiya
//   • oxiriga (maktab tarif) — tarif sozlamadan (studentTag, standart "75/2")
// Bazadagi fullName o'zgarmaydi — faqat ko'rinish.
// =========================================================
(function () {
  const AP = '‘';
  const CYR = {
    'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'yo', 'ж': 'j', 'з': 'z', 'и': 'i', 'й': 'y',
    'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ф': 'f',
    'х': 'x', 'ц': 's', 'ч': 'ch', 'ш': 'sh', 'щ': 'sh', 'ъ': AP, 'ы': 'i', 'ь': '', 'э': 'e', 'ю': 'yu', 'я': 'ya',
    'ў': 'o' + AP, 'қ': 'q', 'ғ': 'g' + AP, 'ҳ': 'h'
  };
  function translit(str) {
    let out = '';
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      const ch = s[i], lo = ch.toLowerCase();
      if (lo === 'е') {
        const prev = s[i - 1];
        const start = !prev || /[\s\-(]/.test(prev) || /[аеёиоуэюяўъь]/i.test(prev);
        out += start ? 'ye' : 'e';
        continue;
      }
      out += lo in CYR ? CYR[lo] : ch.toLowerCase();
    }
    return out;
  }
  const normAp = s => s.replace(/([oOgG])[`'ʻʼ’‘´]/g, `$1${AP}`).replace(/[`'ʻʼ’´]/g, '’');
  const cap = w => w.split('-').map(p => p ? p[0].toUpperCase() + p.slice(1) : p).join('-');
  const PATR_END = /(ovich|evich|ovna|evna|ivna|ovic|evic)$/;
  const PATR_WORD = new Set([`o${AP}g${AP}li`, 'ogli', 'ugli', 'o’g’li', `o${AP}gli`, 'qizi', 'kizi', 'gizi']);
  const SURNAME = /(ov|ova|ev|eva|yev|yeva|iy|iyev|iyeva|zoda|zada)$/;

  function plain(full) {
    let w = normAp(translit(String(full || '').replace(/\s+/g, ' ').trim())).split(' ').filter(Boolean);
    if (!w.length) return '';
    // otasining ismi
    const pi = w.findIndex(x => PATR_WORD.has(x));
    let roster = false;
    if (pi > 0) { w = w.slice(0, pi - 1).concat(w.slice(pi + 1)); roster = true; }
    else if (pi === 0) w = w.slice(1);
    if (w.length >= 3 && PATR_END.test(w[w.length - 1])) { w = w.slice(0, -1); roster = true; }
    let first, last;
    if (w.length >= 3 || (roster && w.length === 2)) { last = w[0]; first = w.slice(1).join(' '); }
    else if (w.length === 2) {
      const s0 = SURNAME.test(w[0]), s1 = SURNAME.test(w[1]);
      if (s0 && !s1) { last = w[0]; first = w[1]; } else { first = w[0]; last = w[1]; }
    } else { first = w[0]; last = ''; }
    return [first, last].filter(Boolean).map(x => x.split(' ').map(cap).join(' ')).join(' ');
  }
  function parts(full) {
    const p = plain(full).split(' ');
    return { firstName: p.slice(0, -1).join(' ') || p[0] || '', lastName: p.length > 1 ? p[p.length - 1] : '' };
  }
  const tag = () => {
    const t = (typeof state !== 'undefined' && state && state.studentTag);
    return t === undefined || t === null ? '75/2' : String(t).trim();
  };
  const cache = new Map();
  function pretty(s) {
    if (!s) return '';
    const school = s.schoolId || (window.crm && window.crm.schoolId) || '';
    const t = tag();
    const key = `${s.fullName}|${school}|${t}`;
    if (cache.has(key)) return cache.get(key);
    const suffix = [school, t].filter(Boolean).join(' ');
    const out = plain(s.fullName) + (suffix ? ` (${suffix})` : '');
    if (cache.size > 5000) cache.clear();
    cache.set(key, out);
    return out;
  }
  // Edutizim uchun: firstName = Ism, lastName = "Familiya (maktab tarif)"
  function eduParts(s) {
    const p = parts(s.fullName);
    const full = pretty(s);
    const tail = full.slice(plain(s.fullName).length).trim();
    return { firstName: p.firstName, lastName: [p.lastName, tail].filter(Boolean).join(' ') };
  }
  async function copy(id) {
    const st = (typeof state !== 'undefined' ? state.students || [] : []).find(x => String(x.id) === String(id));
    const txt = st ? pretty(st) : String(id);
    try { await navigator.clipboard.writeText(txt); }
    catch (_) { const t = document.createElement('textarea'); t.value = txt; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); }
    if (typeof showToast === 'function') showToast(`Nusxa olindi: ${txt}`, '📋');
  }
  window.crmPlainName = s => plain(typeof s === 'string' ? s : s?.fullName);
  window.crmPrettyName = pretty;
  window.crmEduNameParts = eduParts;
  window.crmCopyName = copy;
  window.crmCopyBtn = id => `<button type="button" title="Nusxa olish" onclick="event.stopPropagation();crmCopyName('${String(id).replace(/'/g, '')}')" style="border:0;background:#f1f5f9;border-radius:8px;padding:1px 6px;font-size:11px;cursor:pointer;vertical-align:1px">📋</button>`;
  window.crmNameMatch = (s, q) => !q || String(s.fullName || '').toLowerCase().includes(q) || pretty(s).toLowerCase().includes(q);
  if (typeof module !== 'undefined') module.exports = { plain, pretty, eduParts };
})();
