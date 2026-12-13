'use strict';
/* Do'kon.uz — turli do'konlar savdosini tizimlashtirish va avtomatlashtirish (offline, localStorage) */
const KEY = 'dokonuz_db_v1';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => Math.round(+n || 0).toLocaleString('ru-RU');
const today = () => new Date().toISOString().slice(0, 10);
const dt = d => new Date(d).toLocaleString('ru-RU', {dateStyle:'short', timeStyle:'short'});


const TYPES = {
  general: {name: 'Umumiy / aralash', units: ['dona', 'kg', 'litr', 'metr', 'quti'], cats: ['Boshqa'], demo: [['Mahsulot A', 'Boshqa', 'dona', 5000, 7500], ['Mahsulot B', 'Boshqa', 'dona', 12000, 16000], ['Mahsulot C', 'Boshqa', 'dona', 20000, 27000]]},
  grocery: {name: "Oziq-ovqat / minimarket", units: ['dona', 'kg', 'litr', 'quti'], cats: ['Non', 'Sut mahsulotlari', 'Ichimlik', 'Go\'sht', 'Meva-sabzavot', 'Maishiy kimyo'], demo: [['Non', 'Non', 'dona', 2500, 3500], ['Sut 1L', 'Sut mahsulotlari', 'dona', 9000, 11500], ['Shakar', 'Oziq-ovqat', 'kg', 11000, 13500], ['Suv 1.5L', 'Ichimlik', 'dona', 2000, 3000], ['Sovun', 'Maishiy kimyo', 'dona', 3000, 4500]]},
  clothes: {name: "Kiyim-kechak / poyabzal", units: ['dona', 'juft'], cats: ['Erkaklar', 'Ayollar', 'Bolalar', 'Poyabzal', 'Aksessuar'], demo: [['Ko\'ylak (M)', 'Erkaklar', 'dona', 90000, 150000], ['Jinsi shim (32)', 'Erkaklar', 'dona', 120000, 210000], ['Ayollar ko\'ylagi (S)', 'Ayollar', 'dona', 110000, 190000], ['Krossovka 42', 'Poyabzal', 'juft', 180000, 320000]]},
  building: {name: "Qurilish mollari", units: ['dona', 'kg', 'metr', 'm²', 'qop', 'quti'], cats: ['Sement va qorishma', 'Bo\'yoq', 'Elektr', 'Santexnika', 'Asbob-uskuna'], demo: [['Sement M400 (50kg)', 'Sement va qorishma', 'qop', 48000, 56000], ['Emulsiya bo\'yoq 10kg', 'Bo\'yoq', 'dona', 140000, 185000], ['Kabel 2x1.5', 'Elektr', 'metr', 3500, 5000], ['Parma (drel)', 'Asbob-uskuna', 'dona', 350000, 480000]]},
  pharmacy: {name: "Dorixona", units: ['dona', 'quti', 'blister', 'flakon'], cats: ['Og\'riq qoldiruvchi', 'Vitaminlar', 'Antibiotik', 'Gigiyena', 'Bolalar uchun'], demo: [['Paratsetamol 500mg', 'Og\'riq qoldiruvchi', 'quti', 4000, 6000], ['Vitamin C', 'Vitaminlar', 'quti', 12000, 18000], ['Niqob (50 dona)', 'Gigiyena', 'quti', 15000, 25000]]},
  electronics: {name: "Elektronika / telefon", units: ['dona', 'komplekt'], cats: ['Telefon', 'Aksessuar', 'Maishiy texnika', 'Kompyuter'], demo: [['Zaryadka Type-C', 'Aksessuar', 'dona', 25000, 45000], ['Quloqchin simsiz', 'Aksessuar', 'dona', 90000, 150000], ['Powerbank 10000', 'Aksessuar', 'dona', 110000, 180000]]},
  cosmetics: {name: "Kosmetika / atir-upa", units: ['dona', 'quti', 'ml'], cats: ['Yuz parvarishi', 'Soch', 'Parfyumeriya', 'Makiyaj'], demo: [['Namlovchi krem', 'Yuz parvarishi', 'dona', 45000, 80000], ['Shampun 400ml', 'Soch', 'dona', 30000, 52000], ['Lab bo\'yog\'i', 'Makiyaj', 'dona', 25000, 48000]]},
  cafe: {name: "Kafe / fast-food", units: ['dona', 'porsiya', 'kg', 'litr'], cats: ['Taomlar', 'Ichimliklar', 'Shirinliklar', 'Fast-food'], demo: [['Lavash', 'Fast-food', 'dona', 16000, 28000], ['Osh (porsiya)', 'Taomlar', 'porsiya', 18000, 35000], ['Choy', 'Ichimliklar', 'dona', 1000, 5000], ['Kola 0.5L', 'Ichimliklar', 'dona', 4500, 8000]]},
  auto: {name: "Avto ehtiyot qismlar", units: ['dona', 'komplekt', 'litr'], cats: ['Dvigatel', 'Tormoz', 'Moy va suyuqliklar', 'Filtrlar', 'Aksessuar'], demo: [['Moy 5W-30 (4L)', 'Moy va suyuqliklar', 'dona', 220000, 290000], ['Moy filtri', 'Filtrlar', 'dona', 25000, 40000], ['Tormoz kolodkasi', 'Tormoz', 'komplekt', 120000, 185000]]},
};

let db = load();
function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (d) return d; } catch (e) {}
  return {seq:0, products:[], customers:[], suppliers:[], sales:[], purchases:[], payments:[], expenses:[], settings:{shop:"Mening do'konim", cur:"so'm", type:'general'}};
}
const save = () => localStorage.setItem(KEY, JSON.stringify(db));
const uid = () => ++db.seq;
const byId = (arr, id) => arr.find(x => x.id === +id);

/* ---------- modal forms ---------- */
function form(title, fields, onOk, okText = 'Saqlash') {
  const d = $('#dlg');
  d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${fields.map(f => `<label>${esc(f.label)}${f.list ? `<datalist id="dl_${f.k}">${f.list.map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : ''}${
    f.area ? `<textarea name="${f.k}" rows="8" placeholder="${esc(f.ph || '')}"></textarea>` : f.options ? `<select name="${f.k}">${f.options.map(o => `<option value="${esc(o[0])}"${String(o[0]) === String(f.value ?? '') ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`
    : `<input name="${f.k}" type="${f.type || 'text'}" value="${esc(f.value ?? '')}" ${f.req ? 'required' : ''} step="any" ${f.list ? `list="dl_${f.k}"` : ''} ${f.min != null ? `min="${f.min}"` : ''}>`}</label>`).join('')}
    <div class="acts"><button type="button" onclick="$('#dlg').close()">Bekor</button><button class="p">${okText}</button></div></form>`;
  d.querySelector('form').onsubmit = e => {
    const o = {}; new FormData(e.target).forEach((v, k) => o[k] = v);
    fields.forEach(f => { if (f.type === 'number') o[f.k] = +o[f.k] || 0; });
    if (onOk(o) === false) e.preventDefault(); else render();
  };
  d.showModal();
}
const toast = m => alert(m);
const confirmDo = (m, fn) => { if (confirm(m)) { fn(); save(); render(); } };

/* ---------- business logic ---------- */
function addSale({cart, customerId, discount, cash, card}) {
  const sub = cart.reduce((s, i) => s + i.qty * i.price, 0);
  const total = Math.max(0, sub - discount);
  const debt = Math.max(0, total - cash - card);
  const sale = {id: uid(), no: db.sales.length + 1, date: new Date().toISOString(), customerId: customerId || null, discount, total, cash, card, debt,
    items: cart.map(i => { const p = byId(db.products, i.pid); return {pid: i.pid, name: p.name, qty: i.qty, price: i.price, buy: p.buy}; })};
  sale.items.forEach(i => { byId(db.products, i.pid).stock -= i.qty; });
  if (debt && customerId) byId(db.customers, customerId).debt += debt;
  db.sales.push(sale); save(); return sale;
}
function voidSale(id) {
  const s = byId(db.sales, id); if (!s) return;
  s.items.forEach(i => { const p = byId(db.products, i.pid); if (p) p.stock += i.qty; });
  if (s.debt && s.customerId) { const c = byId(db.customers, s.customerId); if (c) c.debt -= s.debt; }
  db.sales = db.sales.filter(x => x.id !== s.id);
}
function addPurchase({supplierId, items, paid}) {
  const total = items.reduce((s, i) => s + i.qty * i.buy, 0);
  items.forEach(i => { const p = byId(db.products, i.pid); p.stock += i.qty; p.buy = i.buy; });
  if (supplierId) byId(db.suppliers, supplierId).debt += total - paid;
  db.purchases.push({id: uid(), date: new Date().toISOString(), supplierId: supplierId || null, items, total, paid});
  save();
}
const inRange = (d, a, b) => { const x = d.slice(0, 10); return (!a || x >= a) && (!b || x <= b); };
function summary(a, b) {
  const ss = db.sales.filter(s => inRange(s.date, a, b));
  const rev = ss.reduce((s, x) => s + x.total, 0);
  const cost = ss.reduce((s, x) => s + x.items.reduce((t, i) => t + i.qty * i.buy, 0), 0);
  const exp = db.expenses.filter(e => inRange(e.date, a, b)).reduce((s, e) => s + e.amount, 0);
  return {ss, rev, cost, gross: rev - cost, exp, net: rev - cost - exp};
}

/* ---------- views ---------- */
const views = {};
let pos = {cart: [], customerId: '', discount: 0, q: ''};

views.dashboard = () => {
  const t = summary(today(), today());
  const low = db.products.filter(p => p.stock <= p.min);
  const cd = db.customers.reduce((s, c) => s + c.debt, 0), sd = db.suppliers.reduce((s, c) => s + c.debt, 0);
  const worth = db.products.reduce((s, p) => s + p.stock * p.buy, 0);
  return `<h1>Boshqaruv paneli</h1><div class="grid">
    <div class="stat"><span>Bugungi savdo</span><b>${fmt(t.rev)}</b></div>
    <div class="stat"><span>Bugungi foyda</span><b class="ok">${fmt(t.gross)}</b></div>
    <div class="stat"><span>Sotuvlar soni</span><b>${t.ss.length}</b></div>
    <div class="stat"><span>Ombor qiymati (tannarx)</span><b>${fmt(worth)}</b></div>
    <div class="stat"><span>Mijozlar qarzi</span><b class="warn">${fmt(cd)}</b></div>
    <div class="stat"><span>Bizning qarzimiz</span><b class="bad">${fmt(sd)}</b></div></div>
    <div class="card" style="margin-top:16px"><h2>⚠️ Kam qolgan tovarlar (${low.length})</h2>${low.length ? `<div class="tw"><table><tr><th>Tovar</th><th class="r">Qoldiq</th><th class="r">Minimal</th></tr>${low.map(p => `<tr><td>${esc(p.name)}</td><td class="r bad">${p.stock} ${esc(p.unit)}</td><td class="r">${p.min}</td></tr>`).join('')}</table></div>` : '<p class="mut">Hammasi yetarli ✅</p>'}</div>
    ${db.products.length ? '' : `<div class="card"><h2>Boshlash</h2><p>Hozircha ma'lumot yo'q. Avval <a href="#settings">Sozlamalar</a>da do'kon turini tanlang, so'ng tovar qo'shing yoki <button onclick="demo()">demo ma'lumot yuklang</button>.</p></div>`}`;
};

views.pos = () => {
  const q = pos.q.toLowerCase();
  const list = db.products.filter(p => !q || p.name.toLowerCase().includes(q) || (p.barcode || '').includes(q)).slice(0, 80);
  const sub = pos.cart.reduce((s, i) => s + i.qty * i.price, 0), total = Math.max(0, sub - pos.discount);
  return `<h1>Kassa</h1><div id="posWrap"><div>
    <div class="row"><input id="posQ" placeholder="Shtrix-kod skanerlang yoki nom yozing…" value="${esc(pos.q)}" autofocus></div>
    <div class="pgrid">${list.map(p => `<button class="pitem" onclick="cartAdd(${p.id})"><b>${esc(p.name)}</b><small>${fmt(p.sell)} · ${p.stock} ${esc(p.unit)}</small></button>`).join('') || '<p class="mut">Tovar topilmadi</p>'}</div></div>
    <div class="card cart"><h2>Savat</h2>
    ${pos.cart.length ? `<table>${pos.cart.map((i, n) => { const p = byId(db.products, i.pid); return `<tr><td>${esc(p.name)}<br><small class="mut">${fmt(i.price)}</small></td>
      <td><span class="qty"><button onclick="cartQty(${n},-1)">−</button><input type="number" value="${i.qty}" min="0" step="any" onchange="cartSet(${n},this.value)"><button onclick="cartQty(${n},1)">+</button></span></td>
      <td class="r">${fmt(i.qty * i.price)}</td><td><button class="s d" onclick="cartDel(${n})">✕</button></td></tr>`; }).join('')}</table>` : '<p class="mut">Savat bo\'sh</p>'}
    <label>Mijoz<select onchange="pos.customerId=this.value"><option value="">— Oddiy xaridor —</option>${db.customers.map(c => `<option value="${c.id}"${+pos.customerId === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
    <label>Chegirma (${esc(db.settings.cur)})<input type="number" min="0" value="${pos.discount}" onchange="pos.discount=+this.value||0;render()"></label>
    <div class="total">${fmt(total)} ${esc(db.settings.cur)}</div>
    <div class="row"><button onclick="pos.cart=[];pos.discount=0;render()">Tozalash</button><span class="sp"></span><button class="p" ${pos.cart.length ? '' : 'disabled'} onclick="checkout()">To'lov →</button></div></div></div>`;
};
window.cartAdd = id => { const p = byId(db.products, id); const l = pos.cart.find(i => i.pid === id); if (l) l.qty++; else pos.cart.push({pid: id, qty: 1, price: p.sell}); render(); };
window.cartQty = (n, d) => { pos.cart[n].qty = Math.max(0, pos.cart[n].qty + d); if (!pos.cart[n].qty) pos.cart.splice(n, 1); render(); };
window.cartSet = (n, v) => { pos.cart[n].qty = +v || 0; if (!pos.cart[n].qty) pos.cart.splice(n, 1); render(); };
window.cartDel = n => { pos.cart.splice(n, 1); render(); };
window.checkout = () => {
  for (const i of pos.cart) { const p = byId(db.products, i.pid); if (i.qty > p.stock && !confirm(`«${p.name}» omborda ${p.stock} ${p.unit} bor, ${i.qty} sotilmoqda. Davom etilsinmi?`)) return; }
  const total = Math.max(0, pos.cart.reduce((s, i) => s + i.qty * i.price, 0) - pos.discount);
  form(`To'lov: ${fmt(total)} ${db.settings.cur}`, [
    {k: 'cash', label: 'Naqd', type: 'number', value: total, min: 0},
    {k: 'card', label: 'Karta / terminal', type: 'number', value: 0, min: 0}], o => {
    const debt = total - o.cash - o.card;
    if (debt < 0) { toast("To'lov summadan oshib ketdi"); return false; }
    if (debt > 0 && !pos.customerId) { toast(`Qolgan ${fmt(debt)} nasiyaga yoziladi — avval mijozni tanlang`); return false; }
    const s = addSale({cart: pos.cart, customerId: +pos.customerId, discount: pos.discount, cash: o.cash, card: o.card});
    pos = {cart: [], customerId: '', discount: 0, q: ''};
    setTimeout(() => printReceipt(s.id), 50);
  }, 'Sotish');
};
window.printReceipt = id => {
  const s = byId(db.sales, id), c = s.customerId && byId(db.customers, s.customerId);
  $('#receipt').innerHTML = `<h3 style="text-align:center;margin:0">${esc(db.settings.shop)}</h3><div>Chek №${s.no} · ${dt(s.date)}</div>${c ? `<div>Mijoz: ${esc(c.name)}</div>` : ''}<hr>
    <table width="100%">${s.items.map(i => `<tr><td colspan="2">${esc(i.name)}</td></tr><tr><td>${i.qty} × ${fmt(i.price)}</td><td align="right">${fmt(i.qty * i.price)}</td></tr>`).join('')}</table><hr>
    ${s.discount ? `<div>Chegirma: ${fmt(s.discount)}</div>` : ''}<b>JAMI: ${fmt(s.total)} ${esc(db.settings.cur)}</b><div>Naqd: ${fmt(s.cash)} · Karta: ${fmt(s.card)}${s.debt ? ` · Nasiya: ${fmt(s.debt)}` : ''}</div><p style="text-align:center">Xaridingiz uchun rahmat!</p>`;
  window.print();
};

views.products = () => `<h1>Tovarlar</h1><div class="row"><input id="fq" placeholder="Qidirish…" oninput="filterRows(this.value)"><button onclick="tplCSV()">⬇ Shablon</button><button onclick="$('#impP').click()">⬆ Import (CSV/Excel)</button><button onclick="pasteImport()">📋 Excel'dan joylash</button><input id="impP" type="file" accept=".csv,.tsv,.txt" hidden onchange="importFile(this.files[0])"><button class="p" onclick="editProduct()">+ Yangi tovar</button></div>
  <div class="card tw"><table id="ft"><tr><th>Nomi</th><th>Shtrix-kod</th><th>Toifa</th><th class="r">Tannarx</th><th class="r">Narx</th><th class="r">Qoldiq</th><th></th></tr>
  ${db.products.map(p => `<tr><td>${esc(p.name)}</td><td>${esc(p.barcode)}</td><td>${esc(p.cat)}</td><td class="r">${fmt(p.buy)}</td><td class="r">${fmt(p.sell)}</td>
  <td class="r ${p.stock <= p.min ? 'bad' : ''}">${p.stock} ${esc(p.unit)}</td><td class="r"><button class="s" onclick="editProduct(${p.id})">✎</button> <button class="s d" onclick="delItem('products',${p.id})">🗑</button></td></tr>`).join('')}</table></div>`;
window.filterRows = v => { v = v.toLowerCase(); document.querySelectorAll('#ft tr:not(:first-child)').forEach(r => r.style.display = r.textContent.toLowerCase().includes(v) ? '' : 'none'); };
window.editProduct = id => {
  const p = id ? byId(db.products, id) : {name: '', barcode: '', cat: '', unit: 'dona', buy: 0, sell: 0, min: 0, stock: 0};
  form(id ? 'Tovarni tahrirlash' : 'Yangi tovar', [
    {k: 'name', label: 'Nomi', value: p.name, req: 1}, {k: 'barcode', label: 'Shtrix-kod', value: p.barcode}, {k: 'cat', label: 'Toifa', value: p.cat, list: (TYPES[db.settings.type] || TYPES.general).cats},
    {k: 'unit', label: "O'lchov birligi", options: [...new Set([...(TYPES[db.settings.type] || TYPES.general).units, p.unit])].map(x => [x, x]), value: p.unit},
    {k: 'buy', label: 'Tannarx', type: 'number', value: p.buy, min: 0}, {k: 'sell', label: 'Sotuv narxi', type: 'number', value: p.sell, min: 0},
    {k: 'min', label: 'Minimal qoldiq', type: 'number', value: p.min, min: 0}, ...(id ? [] : [{k: 'stock', label: 'Boshlang\'ich qoldiq', type: 'number', value: 0}])], o => {
    if (o.barcode && db.products.some(x => x.barcode === o.barcode && x.id !== id)) { toast('Bu shtrix-kod boshqa tovarda bor'); return false; }
    if (id) Object.assign(p, o); else db.products.push({id: uid(), ...o});
    save();
  });
};
window.delItem = (coll, id) => confirmDo("O'chirilsinmi?", () => { db[coll] = db[coll].filter(x => x.id !== id); });


/* ---------- tovarlarni import (CSV / Excel'dan nusxa) ---------- */
const COLS = {name: ['nomi', 'nom', 'tovar', 'name', 'наименование', 'название'], barcode: ['shtrix-kod', 'shtrix', 'shtrixkod', 'barcode', 'kod', 'штрихкод'], cat: ['toifa', 'kategoriya', 'category', 'категория'],
  unit: ['birlik', "o'lchov", 'unit', 'ед', 'ед.изм'], buy: ['tannarx', 'kirim narxi', 'buy', 'cost', 'закупка'], sell: ['narx', 'sotuv narxi', 'sell', 'price', 'цена'], stock: ['qoldiq', 'soni', 'miqdor', 'stock', 'qty', 'остаток'], min: ['minimal', 'min', 'minimal qoldiq']};
function parseTable(text) {
  text = text.replace(/^﻿/, '').trim(); if (!text) return [];
  const first = text.split('\n')[0], delim = ['\t', ';', ','].map(d => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  row.push(cur); rows.push(row);
  return rows.filter(r => r.some(x => x.trim()));
}
function importProducts(text) {
  const t = parseTable(text); if (t.length < 2) return toast("Jadval bo'sh yoki sarlavha qatori yo'q");
  const head = t[0].map(h => h.trim().toLowerCase()), idx = {};
  for (const k in COLS) idx[k] = head.findIndex(h => COLS[k].includes(h));
  if (idx.name < 0) return toast("«Nomi» ustuni topilmadi. Shablonni yuklab oling.");
  const num = v => parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')) || 0;
  let add = 0, upd = 0;
  t.slice(1).forEach(r => {
    const g = k => idx[k] >= 0 ? (r[idx[k]] || '').trim() : undefined;
    const name = g('name'); if (!name) return;
    const bc = g('barcode');
    let p = (bc && db.products.find(x => x.barcode === bc)) || db.products.find(x => x.name.toLowerCase() === name.toLowerCase());
    const data = {name, barcode: bc, cat: g('cat'), unit: g('unit'), buy: g('buy') === undefined ? undefined : num(g('buy')), sell: g('sell') === undefined ? undefined : num(g('sell')), stock: g('stock') === undefined ? undefined : num(g('stock')), min: g('min') === undefined ? undefined : num(g('min'))};
    if (p) { for (const k in data) if (data[k] !== undefined && data[k] !== '') p[k] = data[k]; upd++; }
    else { db.products.push({id: uid(), barcode: '', cat: '', unit: 'dona', buy: 0, sell: 0, stock: 0, min: 0, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined && v !== ''))}); add++; }
  });
  save(); render(); toast(`Import tugadi: ${add} ta yangi, ${upd} ta yangilandi`);
}
window.importFile = f => { if (!f) return; const r = new FileReader(); r.onload = () => importProducts(r.result); r.readAsText(f); };
window.pasteImport = () => form("Excel'dan joylash", [{k: 'text', label: "Excel'da sarlavha bilan birga ustunlarni belgilab nusxalang (Ctrl+C) va shu yerga joylang (Ctrl+V)", area: 1, ph: 'Nomi\tShtrix-kod\tNarx\nNon\t123\t3500'}], o => { importProducts(o.text); }, 'Import');
window.tplCSV = () => download('tovarlar-shablon.csv', "﻿Nomi;Shtrix-kod;Toifa;Birlik;Tannarx;Narx;Qoldiq;Minimal\nNon;4780000000001;Non;dona;2500;3500;50;10\nShakar;4780000000002;Oziq-ovqat;kg;11000;13500;40;10\n", 'text/csv');

views.stock = () => `<h1>Ombor va kirim</h1><div class="row"><button class="p" onclick="newPurchase()">+ Tovar kirimi</button><button onclick="adjust()">Qoldiqni to'g'rilash (inventarizatsiya)</button></div>
  <div class="card tw"><h2>Kirimlar tarixi</h2><table><tr><th>Sana</th><th>Yetkazuvchi</th><th>Tovarlar</th><th class="r">Jami</th><th class="r">To'langan</th></tr>
  ${[...db.purchases].reverse().map(p => `<tr><td>${dt(p.date)}</td><td>${esc((byId(db.suppliers, p.supplierId) || {}).name || '—')}</td><td>${p.items.map(i => esc((byId(db.products, i.pid) || {name: '?'}).name) + ' ×' + i.qty).join(', ')}</td><td class="r">${fmt(p.total)}</td><td class="r">${fmt(p.paid)}</td></tr>`).join('') || '<tr><td colspan="5" class="mut">Kirim yo\'q</td></tr>'}</table></div>`;
window.newPurchase = () => {
  if (!db.products.length) return toast('Avval tovar qo\'shing');
  form('Tovar kirimi', [
    {k: 'pid', label: 'Tovar', options: db.products.map(p => [p.id, p.name])}, {k: 'qty', label: 'Miqdor', type: 'number', value: 1, min: 0},
    {k: 'buy', label: 'Tannarx (birligiga)', type: 'number', value: 0, min: 0},
    {k: 'sup', label: 'Yetkazuvchi', options: [['', '—'], ...db.suppliers.map(s => [s.id, s.name])]},
    {k: 'paid', label: "To'langan summa (qolgani qarz)", type: 'number', value: 0, min: 0}], o => {
    if (o.qty <= 0) { toast('Miqdor 0 dan katta bo\'lsin'); return false; }
    const total = o.qty * o.buy;
    if (o.paid > total) { toast("To'langan summa jamidan oshib ketdi"); return false; }
    if (total > o.paid && !o.sup) { toast('Qarzga olish uchun yetkazuvchini tanlang'); return false; }
    addPurchase({supplierId: +o.sup, items: [{pid: +o.pid, qty: o.qty, buy: o.buy}], paid: o.paid});
  });
};
window.adjust = () => form("Qoldiqni to'g'rilash", [{k: 'pid', label: 'Tovar', options: db.products.map(p => [p.id, `${p.name} (hozir ${p.stock})`])}, {k: 'stock', label: 'Haqiqiy qoldiq', type: 'number', value: 0}], o => { byId(db.products, o.pid).stock = o.stock; save(); });

views.sales = () => `<h1>Sotuvlar</h1><div class="card tw"><table><tr><th>№</th><th>Sana</th><th>Mijoz</th><th>Tovarlar</th><th class="r">Jami</th><th class="r">Nasiya</th><th></th></tr>
  ${[...db.sales].reverse().slice(0, 300).map(s => `<tr><td>${s.no}</td><td>${dt(s.date)}</td><td>${esc((byId(db.customers, s.customerId) || {}).name || '—')}</td><td>${s.items.map(i => esc(i.name) + ' ×' + i.qty).join(', ')}</td><td class="r">${fmt(s.total)}</td><td class="r ${s.debt ? 'warn' : ''}">${fmt(s.debt)}</td>
  <td class="r"><button class="s" onclick="printReceipt(${s.id})">🖨</button> <button class="s d" title="Bekor qilish" onclick="confirmDo('Sotuv bekor qilinib, tovar omborga qaytariladi. Davom etilsinmi?',()=>voidSale(${s.id}))">↩</button></td></tr>`).join('') || '<tr><td colspan="7" class="mut">Sotuv yo\'q</td></tr>'}</table></div>`;

function partyView(title, coll, who) {
  return `<h1>${title}</h1><div class="row"><button class="p" onclick="editParty('${coll}')">+ Qo'shish</button></div><div class="card tw"><table><tr><th>Nomi</th><th>Telefon</th><th class="r">Qarz</th><th></th></tr>
  ${db[coll].map(c => `<tr><td>${esc(c.name)}</td><td>${esc(c.phone)}</td><td class="r ${c.debt > 0 ? 'bad' : ''}">${fmt(c.debt)}</td><td class="r">
  <button class="s" onclick="payDebt('${coll}',${c.id})">💰 ${who}</button> <button class="s" onclick="editParty('${coll}',${c.id})">✎</button> <button class="s d" onclick="delItem('${coll}',${c.id})">🗑</button></td></tr>`).join('') || '<tr><td colspan="4" class="mut">Hozircha yo\'q</td></tr>'}</table></div>`;
}
views.customers = () => partyView('Mijozlar', 'customers', "Qarz to'lovi");
views.suppliers = () => partyView('Yetkazuvchilar', 'suppliers', "Qarz to'lash");
window.editParty = (coll, id) => {
  const c = id ? byId(db[coll], id) : {name: '', phone: ''};
  form(id ? 'Tahrirlash' : "Qo'shish", [{k: 'name', label: 'Ism / nomi', value: c.name, req: 1}, {k: 'phone', label: 'Telefon', value: c.phone}], o => {
    if (id) Object.assign(c, o); else db[coll].push({id: uid(), ...o, debt: 0}); save();
  });
};
window.payDebt = (coll, id) => {
  const c = byId(db[coll], id);
  form(`${c.name}: qarz ${fmt(c.debt)}`, [{k: 'amount', label: "To'lov summasi", type: 'number', value: c.debt, min: 0}], o => {
    if (o.amount <= 0 || o.amount > c.debt) { toast("Summa 0 dan katta va qarzdan oshmasin"); return false; }
    c.debt -= o.amount; db.payments.push({id: uid(), date: new Date().toISOString(), type: coll, partyId: id, amount: o.amount});
    if (coll === 'customers') db.payments[db.payments.length - 1].income = true;
    save();
  });
};

views.expenses = () => `<h1>Xarajatlar</h1><div class="row"><button class="p" onclick="addExpense()">+ Xarajat</button></div><div class="card tw"><table><tr><th>Sana</th><th>Nomi</th><th class="r">Summa</th><th></th></tr>
  ${[...db.expenses].reverse().map(e => `<tr><td>${e.date}</td><td>${esc(e.title)}</td><td class="r">${fmt(e.amount)}</td><td class="r"><button class="s d" onclick="delItem('expenses',${e.id})">🗑</button></td></tr>`).join('') || '<tr><td colspan="4" class="mut">Xarajat yo\'q</td></tr>'}</table></div>`;
window.addExpense = () => form('Yangi xarajat', [{k: 'title', label: 'Nomi (ijara, elektr, maosh…)', req: 1}, {k: 'amount', label: 'Summa', type: 'number', min: 0}, {k: 'date', label: 'Sana', type: 'date', value: today()}], o => { db.expenses.push({id: uid(), ...o}); save(); });

let rep = {a: today().slice(0, 8) + '01', b: today()};
views.reports = () => {
  const r = summary(rep.a, rep.b), top = {}, days = {};
  r.ss.forEach(s => { days[s.date.slice(0, 10)] = (days[s.date.slice(0, 10)] || 0) + s.total; s.items.forEach(i => { const t = top[i.name] ||= {q: 0, rev: 0, pr: 0}; t.q += i.qty; t.rev += i.qty * i.price; t.pr += i.qty * (i.price - i.buy); }); });
  const tops = Object.entries(top).sort((a, b) => b[1].rev - a[1].rev).slice(0, 15);
  return `<h1>Hisobotlar</h1><div class="row"><input type="date" value="${rep.a}" onchange="rep.a=this.value;render()"><input type="date" value="${rep.b}" onchange="rep.b=this.value;render()"><button onclick="exportCSV()">⬇ CSV (sotuvlar)</button></div>
  <div class="grid"><div class="stat"><span>Tushum</span><b>${fmt(r.rev)}</b></div><div class="stat"><span>Tannarx</span><b>${fmt(r.cost)}</b></div><div class="stat"><span>Yalpi foyda</span><b class="ok">${fmt(r.gross)}</b></div>
  <div class="stat"><span>Xarajatlar</span><b class="bad">${fmt(r.exp)}</b></div><div class="stat"><span>Sof foyda</span><b class="${r.net < 0 ? 'bad' : 'ok'}">${fmt(r.net)}</b></div></div>
  <div class="card tw" style="margin-top:16px"><h2>Eng ko'p sotilgan tovarlar</h2><table><tr><th>Tovar</th><th class="r">Miqdor</th><th class="r">Tushum</th><th class="r">Foyda</th></tr>${tops.map(([n, t]) => `<tr><td>${esc(n)}</td><td class="r">${t.q}</td><td class="r">${fmt(t.rev)}</td><td class="r">${fmt(t.pr)}</td></tr>`).join('') || '<tr><td colspan="4" class="mut">Ma\'lumot yo\'q</td></tr>'}</table></div>
  <div class="card tw"><h2>Kunlar bo'yicha</h2><table><tr><th>Sana</th><th class="r">Tushum</th></tr>${Object.entries(days).sort().reverse().map(([d, v]) => `<tr><td>${d}</td><td class="r">${fmt(v)}</td></tr>`).join('') || '<tr><td colspan="2" class="mut">Ma\'lumot yo\'q</td></tr>'}</table></div>`;
};
window.exportCSV = () => {
  const r = summary(rep.a, rep.b).ss;
  const rows = [['№', 'Sana', 'Jami', 'Naqd', 'Karta', 'Nasiya', 'Tovarlar'], ...r.map(s => [s.no, s.date, s.total, s.cash, s.card, s.debt, s.items.map(i => i.name + ' x' + i.qty).join('; ')])];
  download('sotuvlar.csv', '﻿' + rows.map(x => x.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv');
};
function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name; a.click(); }

views.settings = () => `<h1>Sozlamalar</h1><div class="card"><h2>Do'kon</h2><label>Do'kon nomi<input id="sShop" value="${esc(db.settings.shop)}"></label><label>Do'kon turi<select id="sType">${Object.entries(TYPES).map(([k, t]) => `<option value="${k}"${db.settings.type === k ? ' selected' : ''}>${t.name}</option>`).join('')}</select></label><label>Valyuta<input id="sCur" value="${esc(db.settings.cur)}"></label><button class="p" onclick="db.settings.shop=$('#sShop').value;db.settings.cur=$('#sCur').value;db.settings.type=$('#sType').value;save();render()">Saqlash</button></div>
  <div class="card"><h2>Zaxira nusxa</h2><p class="mut">Ma'lumotlar shu brauzerda saqlanadi. Muntazam zaxira nusxa oling!</p><div class="row"><button onclick="download('dokonuz-zaxira-'+today()+'.json',JSON.stringify(db),'application/json')">⬇ Yuklab olish</button>
  <button onclick="$('#imp').click()">⬆ Tiklash</button><input id="imp" type="file" accept=".json" hidden onchange="restore(this.files[0])"><button onclick="demo()">Demo ma'lumot (tanlangan tur)</button><button class="d" onclick="confirmDo('BARCHA ma\\'lumot o\\'chadi. Davom etilsinmi?',()=>{localStorage.removeItem(KEY);db=load()})">Hammasini o'chirish</button></div></div>`;
window.restore = f => { const r = new FileReader(); r.onload = () => { try { const d = JSON.parse(r.result); if (!d.products || !d.sales) throw 0; db = d; save(); render(); } catch (e) { toast("Fayl noto'g'ri"); } }; f && r.readAsText(f); };
window.demo = () => {
  if (db.products.length && !confirm("Demo tovarlar mavjudlariga qo'shiladi. Davom etilsinmi?")) return;
  const t = TYPES[db.settings.type] || TYPES.general;
  t.demo.forEach(([name, cat, unit, buy, sell], i) => db.products.push({id: uid(), name, cat, unit, buy, sell, stock: 20, min: 5, barcode: String(4780000000000 + db.seq + i)}));
  if (!db.customers.length) db.customers.push({id: uid(), name: 'Ali aka (doimiy)', phone: '+998901234567', debt: 0});
  if (!db.suppliers.length) db.suppliers.push({id: uid(), name: 'Ulgurji yetkazuvchi', phone: '+998712000000', debt: 0});
  save(); render();
};
window.render = render; window.db = db;

/* ---------- router ---------- */
function render() {
  window.db = db;
  const h = (location.hash || '#dashboard').slice(1), v = views[h] ? h : 'dashboard';
  $('#view').innerHTML = views[v]();
  $('#shopName').textContent = db.settings.shop;
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + v));
  const q = $('#posQ');
  if (q) {
    q.focus(); q.setSelectionRange(q.value.length, q.value.length);
    q.oninput = () => { pos.q = q.value; const pos0 = q.selectionStart; render(); };
    q.onkeydown = e => { // skaner Enter bilan tugaydi: aniq shtrix-kod bo'lsa, savatga qo'shamiz
      if (e.key !== 'Enter') return;
      const p = db.products.find(x => x.barcode && x.barcode === q.value.trim());
      if (p) { pos.q = ''; cartAdd(p.id); }
    };
  }
}
addEventListener('hashchange', render);
render();
