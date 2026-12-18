/* Do'kon.uz — umumiy mantiq (Telegram bot va ilova bir xil ishlatadi).
   Nusxa: dokon-app/site/dokon-core.js  (bu faylni o'zgartirsangiz, ikkinchisiga ham ko'chiring) */
(function () {
  'use strict';
  var TZ = 5 * 3600e3; // O'zbekiston vaqti
  var dayKey = function (t) { return Math.floor((t + TZ) / 864e5); };
  var uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 5); };
  var rnd = function (n) { return Math.round(n * 1000) / 1000; };
  var fm = function (n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + " so'm"; };
  var qn = function (n) { return String(rnd(n)).replace('.', ','); };
  var clone = function (o) { return JSON.parse(JSON.stringify(o || {})); };
  var norm = function (S) {
    S.products = S.products || []; S.customers = S.customers || []; S.sales = S.sales || []; S.exp = S.exp || []; S.ops = S.ops || [];
    return S;
  };
  var P = function (S, id) { return S.products.find(function (p) { return p.id == id; }); };
  var C = function (S, id) { return S.customers.find(function (c) { return c.id == id; }); };

  /** Voqeani holatga qo'llash. Qaytaradi: {ok:true} yoki {ok:false,error} */
  function applyEvent(S, ev, now) {
    norm(S); now = now || Date.parse(ev.t || '') || Date.now();
    var d = ev.payload || {};
    switch (ev.kind) {
      case 'sale': {
        var items = [], sum = 0;
        for (var i = 0; i < (d.items || []).length; i++) {
          var it = d.items[i], p = P(S, it.id); if (!p) return { ok: false, error: 'Tovar topilmadi' };
          var q = rnd(+it.q); if (!(q > 0)) return { ok: false, error: 'Miqdor noto\'g\'ri' };
          if (q > p.q + 1e-9) return { ok: false, error: p.n + ': omborda yetarli emas (' + qn(p.q) + ')' };
          items.push({ id: p.id, n: p.n, q: q, p: p.p, c: p.c, u: p.u || '' }); sum += p.p * q;
        }
        if (!items.length) return { ok: false, error: 'Chek bo\'sh' };
        var disc = Math.min(sum, Math.max(0, +d.disc || 0)); sum -= disc;
        var pay = d.pay === 'karta' || d.pay === 'nasiya' ? d.pay : 'naqd', cid = '';
        if (pay === 'nasiya') { var c = C(S, d.cid); if (!c) return { ok: false, error: 'Mijoz tanlanmagan' }; cid = c.id; }
        items.forEach(function (x) { P(S, x.id).q = rnd(Math.max(0, P(S, x.id).q - x.q)); });
        var s = { id: ev.id || uid(), t: now, items: items, sum: sum, en: ev.by || 'Telegram', emp: '', disc: disc, given: 0, pay: pay, cid: cid, src: 'tg' };
        if (cid) { var cc = C(S, cid); var due = d.due || new Date(now + 7 * 864e5).toISOString().slice(0, 10); var prev = cc.d > 0 && cc.due; s.due = due; cc.d += sum; cc.due = prev && prev < due ? prev : due; }
        S.sales.push(s); return { ok: true, sale: s };
      }
      case 'kirim': {
        var pk = P(S, d.id), qk = rnd(+d.q); if (!pk || !(qk > 0)) return { ok: false, error: 'Kirim noto\'g\'ri' };
        pk.q = rnd(pk.q + qk); return { ok: true };
      }
      case 'payment': {
        var cp = C(S, d.cid), a = +d.amount; if (!cp || !(a > 0)) return { ok: false, error: 'To\'lov noto\'g\'ri' };
        cp.d = Math.max(0, cp.d - a); if (!cp.d) cp.due = '';
        S.sales.push({ id: ev.id || uid(), t: now, items: [], sum: 0, pay: 'qarz', cid: cp.id, paid: a, en: ev.by || 'Telegram', src: 'tg' }); return { ok: true };
      }
      case 'expense': {
        var ea = +d.amount; if (!d.name || !(ea > 0)) return { ok: false, error: 'Xarajat noto\'g\'ri' };
        S.exp.push({ id: ev.id || uid(), t: now, n: String(d.name).slice(0, 80), a: ea }); return { ok: true };
      }
      case 'product': {
        if (!d.n || !(+d.p > 0)) return { ok: false, error: 'Tovar noto\'g\'ri' };
        S.products.push({ id: ev.id || uid(), n: String(d.n).slice(0, 80), e: d.e || '', b: d.b || '', k: d.k || '', x: d.x || '', u: d.u || 'dona', p: +d.p, c: +d.c || 0, q: +d.q || 0 }); return { ok: true };
      }
      case 'customer': {
        if (!d.n) return { ok: false, error: 'Ism yo\'q' };
        S.customers.push({ id: ev.id || uid(), n: String(d.n).slice(0, 60), t: d.t || '', d: 0 }); return { ok: true };
      }
    }
    return { ok: false, error: 'Noma\'lum voqea' };
  }

  /** Server holati + hali qo'llanmagan voqealar */
  function effective(state, events) {
    var S = norm(clone(state));
    (events || []).forEach(function (ev) { applyEvent(S, ev, Date.parse(ev.created_at || '') || Date.now()); });
    return S;
  }

  function summary(S, days, now) {
    norm(S); now = now || Date.now(); days = days || 1;
    var from = dayKey(now) - (days - 1);
    var ts = S.sales.filter(function (s) { return dayKey(s.t) >= from && s.pay !== 'qarz'; });
    var rev = 0, profit = 0, by = { naqd: 0, karta: 0, nasiya: 0 }, top = {};
    ts.forEach(function (s) {
      rev += s.sum; by[s.pay] = (by[s.pay] || 0) + s.sum;
      s.items.forEach(function (i) { profit += (i.p - i.c) * i.q; top[i.n] = (top[i.n] || 0) + i.q; });
      profit -= s.disc || 0;
    });
    var paid = S.sales.filter(function (s) { return dayKey(s.t) >= from && s.pay === 'qarz'; }).reduce(function (a, s) { return a + (s.paid || 0); }, 0);
    var exp = S.exp.filter(function (e) { return dayKey(e.t) >= from; }).reduce(function (a, e) { return a + e.a; }, 0);
    var tl = Object.keys(top).map(function (k) { return [k, top[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 5);
    return { count: ts.length, rev: rev, profit: profit, by: by, debtPaid: paid, exp: exp, top: tl };
  }
  var lowStock = function (S, lim) { return norm(S).products.filter(function (p) { return p.q <= (lim == null ? 5 : lim); }); };
  var debtors = function (S) { return norm(S).customers.filter(function (c) { return c.d > 0; }).sort(function (a, b) { return b.d - a.d; }); };
  function findProducts(S, text, max) {
    var t = String(text || '').trim().toLowerCase(); if (!t) return [];
    var ex = norm(S).products.filter(function (p) { return p.b && String(p.b).toLowerCase() === t; });
    if (ex.length) return ex;
    return S.products.filter(function (p) { return p.n.toLowerCase().indexOf(t) >= 0 || (p.x || '').toLowerCase().indexOf(t) >= 0 || (p.b || '').indexOf(t) >= 0; }).slice(0, max || 8);
  }

  var api = { applyEvent: applyEvent, effective: effective, summary: summary, lowStock: lowStock, debtors: debtors, findProducts: findProducts, fm: fm, qn: qn, uid: uid, clone: clone, dayKey: dayKey, norm: norm };
  (typeof globalThis !== 'undefined' ? globalThis : window).DokonCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
