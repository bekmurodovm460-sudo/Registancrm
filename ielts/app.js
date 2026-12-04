(() => {
const T = window.TEST, $ = s => document.querySelector(s), app = $('#app');
const store = { get: () => JSON.parse(localStorage.getItem('ielts_hist') || '[]'), add(r){ const h = this.get(); h.unshift(r); localStorage.setItem('ielts_hist', JSON.stringify(h.slice(0,50))); } };
let tick = null, onFinish = null;

const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const norm = s => String(s).trim().toLowerCase().replace(/[.,;!]+$/,'').replace(/\s+/g,' ');

// Raw ball -> band (10 ta savol uchun 40 talik shkalaga o'tkaziladi)
function band(raw, total){
  const p = raw / total, t = [[.975,9],[.9,8.5],[.825,8],[.75,7.5],[.675,7],[.6,6.5],[.5,6],[.425,5.5],[.35,5],[.275,4.5],[.2,4],[.125,3.5],[.075,3],[.03,2.5]];
  for (const [m,b] of t) if (p >= m) return b;
  return raw ? 2 : 0;
}
const fmt = s => String(Math.floor(s/60)).padStart(2,'0') + ':' + String(s%60).padStart(2,'0');

function startTimer(min, done){
  stopTimer(); let left = min * 60;
  const tb = $('#timerBox'), tm = $('#timer'); tb.classList.remove('hidden', 'warn'); tm.textContent = fmt(left);
  tick = setInterval(() => { left--; tm.textContent = fmt(left); tb.classList.toggle('warn', left <= 60);
    if (left <= 0){ stopTimer(); done(); } }, 1000);
  $('#finishBtn').classList.remove('hidden'); onFinish = done;
}
function stopTimer(){ clearInterval(tick); tick = null; $('#timerBox').classList.add('hidden'); $('#finishBtn').classList.add('hidden'); window.speechSynthesis && speechSynthesis.cancel(); stopRec(); }
$('#finishBtn').onclick = () => { if (confirm('Testni yakunlaysizmi?')) onFinish && onFinish(); };

// ---------- Savollar ----------
function renderQs(qs){
  return qs.map((q,i) => {
    let body;
    if (q.type === 'tfng') body = ['True','False','Not Given'].map(o => `<label><input type="radio" name="q${i}" value="${o}"> ${o}</label>`).join('');
    else if (q.type === 'mcq') body = q.o.map((o,j) => `<label><input type="radio" name="q${i}" value="${j}"> ${String.fromCharCode(65+j)}. ${esc(o)}</label>`).join('');
    else body = '';
    const text = q.type === 'gap' ? esc(q.q).replace('______', `<input type="text" class="gap" name="q${i}" autocomplete="off">`) : esc(q.q);
    return `<div class="q"><span class="n">${i+1}</span>${text}${body}</div>`;
  }).join('');
}
function grade(qs){
  let raw = 0;
  const rows = qs.map((q,i) => {
    const el = document.querySelector(`[name=q${i}]${q.type==='gap'?'':':checked'}`);
    const v = el ? el.value : '';
    const ok = q.type === 'gap' ? q.a.map(norm).includes(norm(v)) : q.type === 'mcq' ? v !== '' && +v === q.a : v === q.a;
    if (ok) raw++;
    const ans = q.type === 'mcq' ? q.o[q.a] : Array.isArray(q.a) ? q.a[0] : q.a;
    const given = q.type === 'mcq' && v !== '' ? q.o[+v] : v;
    return `<tr><td>${i+1}</td><td>${esc(given || '—')}</td><td>${esc(ans)}</td><td class="${ok?'ok':'bad'}">${ok?'✓':'✗'}</td></tr>`;
  });
  return { raw, rows: rows.join('') };
}
function result(name, qs, g){
  const b = band(g.raw, qs.length);
  store.add({ module: name, band: b, raw: g.raw, total: qs.length, date: new Date().toISOString() });
  app.innerHTML = `<div class="card" style="text-align:center"><h2>${name} — natija</h2><div class="band">${b.toFixed(1)}</div><p>Band ball · ${g.raw}/${qs.length} to'g'ri javob</p></div>
  <div class="card"><h3>Javoblar tahlili</h3><table class="t"><tr><th>#</th><th>Sizning javobingiz</th><th>To'g'ri javob</th><th></th></tr>${g.rows}</table>
  <a class="btn" href="#/">Bosh sahifa</a></div>`;
  stopTimer();
}

// ---------- Home ----------
function home(){
  stopTimer();
  const h = store.get();
  const last = {}; h.forEach(r => { if (!(r.module in last)) last[r.module] = r.band; });
  const card = (id, ic, t, s) => `<div class="card mod" onclick="location.hash='#/${id}'"><div class="ic">${ic}</div><h3>${t}</h3><small>${s}</small>${last[t]?`<div class="muted">Oxirgi band: <b>${last[t].toFixed(1)}</b></div>`:''}</div>`;
  app.innerHTML = `<div class="card"><h1>IELTS Mock Test</h1><p class="muted">Haqiqiy imtihon formatiga yaqin mashq: vaqt cheklovi, band ball hisoblash va natijalar tarixi.</p></div>
  <div class="grid">
    ${card('listening','🎧','Listening','10 savol · 10 daqiqa · audio bir marta')}
    ${card('reading','📖','Reading','10 savol · 20 daqiqa')}
    ${card('writing','✍️','Writing','Task 1 + Task 2 · 60 daqiqa')}
    ${card('speaking','🎤','Speaking','3 qism · ovoz yozish')}
  </div>
  <div class="card" style="margin-top:16px"><h3>Natijalar tarixi</h3>${h.length ? `<table class="t"><tr><th>Sana</th><th>Modul</th><th>Band</th></tr>${h.slice(0,10).map(r=>`<tr><td>${new Date(r.date).toLocaleString()}</td><td>${r.module}</td><td><b>${r.band==null?'—':r.band.toFixed(1)}</b></td></tr>`).join('')}</table>` : '<p class="muted">Hali test topshirilmagan.</p>'}</div>`;
}

// ---------- Reading ----------
function reading(){
  const R = T.reading;
  app.innerHTML = `<div class="split"><div class="card passage"><h2>${esc(R.passage.title)}</h2>${R.passage.paragraphs.map(p=>`<p>${esc(p)}</p>`).join('')}</div>
  <div class="card"><h3>Questions 1–${R.questions.length}</h3><p class="muted">TRUE / FALSE / NOT GIVEN, multiple choice va bo'sh joyni to'ldirish (bitta so'z).</p>${renderQs(R.questions)}<br><button class="btn" id="sub">Topshirish</button></div></div>`;
  const done = () => result('Reading', R.questions, grade(R.questions));
  $('#sub').onclick = done; startTimer(R.minutes, done);
}

// ---------- Listening ----------
let played = false;
function listening(){
  const L = T.listening; played = false;
  app.innerHTML = `<div class="card"><h2>${L.title}</h2><p>Audio <b>faqat bir marta</b> eshittiriladi (brauzer ovozi orqali). Naushnik tavsiya etiladi.</p>
  <button class="btn" id="play">▶ Audioni boshlash</button> <button class="btn alt hidden" id="tr">Matnni ko'rsatish</button>
  <div class="bar" style="margin-top:12px"><i id="pb"></i></div><div id="trans" class="muted hidden" style="margin-top:10px"></div></div>
  <div class="card"><h3>Questions 1–${L.questions.length}</h3>${renderQs(L.questions)}<button class="btn" id="sub">Topshirish</button></div>`;
  const done = () => result('Listening', L.questions, grade(L.questions));
  $('#sub').onclick = done; startTimer(L.minutes, done);
  $('#play').onclick = () => {
    if (played) return; played = true; $('#play').disabled = true;
    if (!('speechSynthesis' in window)){ alert("Brauzeringiz audio sintezni qo'llamaydi. Matn ko'rsatiladi."); showTr(); return; }
    const voices = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang));
    let i = 0; const total = L.script.length;
    const next = () => { if (i >= total){ $('#pb').style.width = '100%'; $('#tr').classList.remove('hidden'); return; }
      const [who, txt] = L.script[i]; const u = new SpeechSynthesisUtterance(txt);
      u.lang = 'en-GB'; u.rate = .92; u.pitch = who === 'A' ? 1.2 : .8;
      if (voices.length) u.voice = voices[who === 'A' ? 0 : Math.min(1, voices.length-1)];
      u.onend = () => { i++; $('#pb').style.width = (i/total*100) + '%'; setTimeout(next, 500); };
      speechSynthesis.speak(u); };
    next();
  };
  const showTr = () => { const t = $('#trans'); t.innerHTML = L.script.map(([w,x]) => `<p><b>${w}:</b> ${esc(x)}</p>`).join(''); t.classList.remove('hidden'); };
  $('#tr').onclick = showTr;
}

// ---------- Writing ----------
const wc = s => (s.trim().match(/\S+/g) || []).length;
function writing(){
  const W = T.writing, t1 = W.task1, t2 = W.task2;
  const tb = t1.table;
  app.innerHTML = `<div class="card"><h3>Writing Task 1 <span class="muted">(kamida ${t1.min} so'z · ~${t1.minutes} daq.)</span></h3><p style="white-space:pre-line">${esc(t1.prompt)}</p>
  <table class="t"><tr>${tb.head.map(h=>`<th>${h}</th>`).join('')}</tr>${tb.rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</table>
  <textarea id="w1" rows="10" placeholder="Javobingizni shu yerga yozing…"></textarea><div class="wc" id="c1">0 so'z</div></div>
  <div class="card"><h3>Writing Task 2 <span class="muted">(kamida ${t2.min} so'z · ~${t2.minutes} daq.)</span></h3><p style="white-space:pre-line">${esc(t2.prompt)}</p>
  <textarea id="w2" rows="14" placeholder="Essay…"></textarea><div class="wc" id="c2">0 so'z</div></div>
  <button class="btn" id="sub">Topshirish</button>`;
  [['w1','c1',t1.min],['w2','c2',t2.min]].forEach(([a,b,m]) => $('#'+a).oninput = () => { const n = wc($('#'+a).value); $('#'+b).textContent = n + " so'z (minimum " + m + ")"; $('#'+b).classList.toggle('ok2', n >= m); });
  const done = () => writingResult($('#w1').value, $('#w2').value);
  $('#sub').onclick = done; startTimer(W.minutes, done);
}
// Taxminiy (avtomatik) baholash: uzunlik, so'z xilma-xilligi, bog'lovchilar, paragraflar. Ustoz bahosini almashtirmaydi.
function estimate(text, min, paras){
  const words = (text.toLowerCase().match(/[a-z']+/g) || []), n = words.length;
  if (n < 30) return { n, b: n ? 2 : 0, notes: ["Juda qisqa."] };
  const uniq = new Set(words).size / n;
  const links = ['however','moreover','furthermore','therefore','although','while','whereas','in addition','for example','for instance','on the other hand','in conclusion','as a result','consequently','despite'];
  const lt = text.toLowerCase(), lc = links.filter(l => lt.includes(l)).length;
  const pc = text.split(/\n\s*\n/).filter(x => x.trim()).length;
  const avg = n / Math.max(1, (text.match(/[.!?]+/g) || []).length);
  let b = 4 + Math.min(1.5, n / min * 1.5) + (uniq > .5 ? .75 : uniq > .42 ? .4 : 0) + Math.min(1, lc * .2) + (pc >= paras ? .5 : 0) + (avg >= 12 && avg <= 26 ? .25 : 0);
  if (n < min) b -= Math.min(1, (min - n) / min * 1.5);
  const notes = [];
  if (n < min) notes.push(`So'z soni yetarli emas (${n}/${min}).`);
  if (uniq <= .42) notes.push("Lug'at takrorlanyapti — sinonimlardan foydalaning.");
  if (lc < 3) notes.push("Bog'lovchi so'zlar (however, moreover…) ko'proq ishlating.");
  if (pc < paras) notes.push(`Kamida ${paras} ta paragraf yozing.`);
  return { n, b: Math.max(2, Math.min(8, Math.round(b * 2) / 2)), notes: notes.length ? notes : ["Yaxshi tuzilgan javob."] };
}
function writingResult(a, b){
  const e1 = estimate(a, 150, 2), e2 = estimate(b, 250, 4);
  const overall = Math.round(((e1.b + e2.b * 2) / 3) * 2) / 2;
  store.add({ module: 'Writing', band: overall, date: new Date().toISOString() });
  const blk = (t, e) => `<div class="card"><h3>${t} — taxminiy ${e.b.toFixed(1)}</h3><p>${e.n} so'z</p><ul>${e.notes.map(x=>`<li>${x}</li>`).join('')}</ul></div>`;
  stopTimer();
  app.innerHTML = `<div class="card" style="text-align:center"><h2>Writing — natija</h2><div class="band">${overall.toFixed(1)}</div><p class="muted">Bu avtomatik taxmin. Aniq baho uchun ustozga ko'rsating (Task Response, Coherence, Lexical Resource, Grammar).</p></div>${blk('Task 1', e1)}${blk('Task 2', e2)}<a class="btn" href="#/">Bosh sahifa</a>`;
}

// ---------- Speaking ----------
let rec = null, recStream = null, chunks = [];
function stopRec(){ try { rec && rec.state !== 'inactive' && rec.stop(); } catch(e){} recStream && recStream.getTracks().forEach(t => t.stop()); rec = recStream = null; }
function speaking(){
  const S = T.speaking;
  const part = (title, qs, extra='') => `<div class="card"><h3>${title}</h3>${extra}${qs.map((q,i) => `<p>${i+1}. ${esc(q)}</p>`).join('')}</div>`;
  app.innerHTML = `<div class="card"><h2>Speaking</h2><p>Savollarni o'qing, yozishni boshlang va javob bering. Oxirida o'zingizni eshitib baholang.</p>
  <div class="rec"><button class="btn" id="rs">● Yozishni boshlash</button><button class="btn alt" id="rx" disabled>■ To'xtatish</button><span id="ri" class="muted"></span></div><audio id="au" controls class="hidden"></audio></div>
  ${part('Part 1 — Introduction (4–5 daq.)', S.part1)}
  <div class="card"><h3>Part 2 — Long turn (1 daq. tayyorgarlik + 2 daq. gapirish)</h3><pre class="cue">${esc(S.part2.cue)}\n\nYou should say:\n${S.part2.bullets.map(b=>'• '+esc(b)).join('\n')}</pre><button class="btn alt" id="prep">1 daqiqa tayyorgarlik</button> <span id="pt" class="muted"></span></div>
  ${part('Part 3 — Discussion (4–5 daq.)', S.part3)}
  <div class="card"><h3>O'zingizni baholang (0–9)</h3>${['Fluency & Coherence','Lexical Resource','Grammar','Pronunciation'].map((k,i)=>`<p>${k}: <input type="number" min="0" max="9" step="0.5" id="sc${i}" style="width:70px"></p>`).join('')}<button class="btn" id="sv">Natijani saqlash</button></div>`;
  let pt;
  $('#prep').onclick = () => { let s = 60; clearInterval(pt); pt = setInterval(() => { $('#pt').textContent = fmt(s--); if (s < 0){ clearInterval(pt); $('#pt').textContent = 'Gapiring! (2 daq.)'; } }, 1000); };
  $('#rs').onclick = async () => {
    try { recStream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch(e){ alert("Mikrofonga ruxsat berilmadi."); return; }
    chunks = []; rec = new MediaRecorder(recStream); rec.ondataavailable = e => chunks.push(e.data);
    rec.onstop = () => { const a = $('#au'); a.src = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType })); a.classList.remove('hidden'); };
    rec.start(); $('#rs').disabled = true; $('#rx').disabled = false; $('#ri').innerHTML = '<span class="dot" style="display:inline-block"></span> yozilmoqda…';
  };
  $('#rx').onclick = () => { stopRec(); $('#rs').disabled = false; $('#rx').disabled = true; $('#ri').textContent = 'Yozuv tayyor — pastdan eshiting.'; };
  $('#sv').onclick = () => { const v = [0,1,2,3].map(i => parseFloat($('#sc'+i).value)); if (v.some(isNaN)) return alert("Barcha mezonlarni to'ldiring."); const b = Math.round(v.reduce((a,c)=>a+c,0)/4*2)/2; store.add({ module: 'Speaking', band: b, date: new Date().toISOString() }); location.hash = '#/'; };
}

const routes = { '': home, listening, reading, writing, speaking };
function route(){ stopTimer(); (routes[location.hash.replace(/^#\/?/, '')] || home)(); window.scrollTo(0,0); }
window.addEventListener('hashchange', route); route();
})();
