// =========================================================
// 🎬 Harakatlanuvchi sahnalar (o'zimiz chizgan, SVG + CSS)
// Odamcha yashil «bulut» ustida turadi, atrofida mavzuga oid narsalar jonlanadi.
//   scene(name, size)  → HTML.  Sahnalar: phone, library, family, lesson, game, audio, win
//   sceneHero(name, title, text, extraHtml) → sarlavha bloki (sahna + matn)
//   featCards([[icon, title, text], ...])    → kartochkalar ketma-ket «suzib» chiqadi
// Harakatni kamaytirish sozlamasi yoqilgan bo'lsa animatsiya o'chadi.
// =========================================================
(function () {
  const CSS = `
  .scn{display:inline-block;line-height:0;flex:none}
  .scn svg{width:100%;height:auto;overflow:visible}
  .scn *{transform-box:fill-box;transform-origin:center}
  .scn .blob{animation:s-blob 6s ease-in-out infinite}
  .scn .who{animation:s-bob 2.4s ease-in-out infinite}
  .scn .arm{transform-origin:15% 10%;animation:s-wave .7s ease-in-out infinite alternate}
  .scn .arm2{transform-origin:85% 10%;animation:s-wave2 1.2s ease-in-out infinite alternate}
  .scn .eye{animation:s-blink 3.6s infinite}
  .scn .fl{animation:s-float 2.4s ease-in-out infinite}
  .scn .fl2{animation-delay:-.8s}.scn .fl3{animation-delay:-1.6s}
  .scn .pop{animation:s-pop 2.4s ease-in-out infinite}
  .scn .pop2{animation-delay:-.8s}.scn .pop3{animation-delay:-1.6s}
  .scn .spin{animation:s-spin 4s linear infinite}
  .scn .pulse{animation:s-pulse 1.2s ease-in-out infinite}
  .scn .hop{animation:s-hop 1.2s cubic-bezier(.3,.7,.4,1) infinite alternate}
  .scn .heart{animation:s-heart 2.4s ease-out infinite;opacity:0}
  .scn .h2{animation-delay:-.8s}.scn .h3{animation-delay:-1.6s}
  .scn .wave{animation:s-eq .6s ease-in-out infinite alternate;transform-origin:50% 100%}
  .scn .w2{animation-delay:-.2s}.scn .w3{animation-delay:-.4s}.scn .w4{animation-delay:-.1s}
  .scn .sp{animation:s-twk 1.2s ease-in-out infinite}.scn .sp2{animation-delay:-.6s}
  .scn .page{transform-origin:0% 50%;animation:s-page 2.4s ease-in-out infinite}
  @keyframes s-blob{0%,100%{transform:scale(1,1)}50%{transform:scale(1.04,.96)}}
  @keyframes s-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
  @keyframes s-wave{from{transform:rotate(-14deg)}to{transform:rotate(18deg)}}
  @keyframes s-wave2{from{transform:rotate(6deg)}to{transform:rotate(-8deg)}}
  @keyframes s-blink{0%,90%,100%{transform:scaleY(1)}94%{transform:scaleY(.1)}}
  @keyframes s-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-7px)}}
  @keyframes s-pop{0%,15%{transform:scale(0);opacity:0}30%,80%{transform:scale(1);opacity:1}100%{transform:scale(.6);opacity:0}}
  @keyframes s-spin{to{transform:rotate(360deg)}}
  @keyframes s-pulse{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.35);opacity:.55}}
  @keyframes s-hop{from{transform:translateY(0) rotate(-4deg)}to{transform:translateY(-16px) rotate(6deg)}}
  @keyframes s-heart{0%{transform:translateY(0) scale(.4);opacity:0}20%{opacity:1}100%{transform:translateY(-46px) scale(1.1);opacity:0}}
  @keyframes s-eq{from{transform:scaleY(.35)}to{transform:scaleY(1)}}
  @keyframes s-twk{0%,100%{transform:scale(.3);opacity:.2}50%{transform:scale(1);opacity:1}}
  @keyframes s-page{0%,30%{transform:scaleX(1)}60%,100%{transform:scaleX(-1)}}
  .shero{display:flex;align-items:center;gap:12px;padding:14px;border-radius:22px;margin-bottom:12px;position:relative;overflow:hidden;
    background:linear-gradient(135deg,rgba(16,185,129,.16),rgba(124,58,237,.14));border:1px solid rgba(16,185,129,.25)}
  .shero .sx{flex:1;min-width:0}
  .shero .sx b{display:block;font-size:17px;font-weight:900;line-height:1.25;margin-bottom:4px}
  .shero .sx span{font-size:13px;opacity:.85;line-height:1.4;display:block}
  .fcards{display:flex;flex-direction:column;gap:10px;margin:4px 0 12px}
  .fcard{display:flex;gap:12px;align-items:center;padding:12px 14px;border-radius:18px;background:var(--card,var(--bg2,#fff));
    border:2px solid rgba(16,185,129,.45);box-shadow:0 8px 20px rgba(15,23,42,.08);
    opacity:0;transform:translateX(26px)}
  .fcards.go .fcard{animation:s-in .6s cubic-bezier(.2,.8,.3,1) forwards}
  .fcard .fi{width:46px;height:46px;border-radius:14px;display:grid;place-items:center;font-size:24px;flex:none;
    background:linear-gradient(135deg,#d1fae5,#ede9fe);animation:s-float 2.4s ease-in-out infinite}
  .fcard b{display:block;font-size:14.5px;margin-bottom:2px}
  .fcard span{font-size:12.5px;opacity:.75;line-height:1.35;display:block}
  @keyframes s-in{to{opacity:1;transform:none}}
  .sslide{position:relative;margin:0 -16px 6px}
  .sslide .trk{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;padding:0 16px;gap:12px}
  .sslide .trk::-webkit-scrollbar{display:none}
  .sslide .sl{flex:0 0 100%;scroll-snap-align:center;min-width:0}
  .sslide .sl .shero{margin-bottom:8px}
  .sslide .dots{display:flex;justify-content:center;gap:6px;margin-top:2px}
  .sslide .dots i{width:7px;height:7px;border-radius:9px;background:currentColor;opacity:.25;transition:.3s}
  .sslide .dots i.on{width:20px;opacity:.9;background:#10b981}
  @media (prefers-reduced-motion: reduce){.scn *,.fcard,.fcard .fi{animation:none!important;opacity:1!important;transform:none!important}}`;
  if (!document.getElementById('scn-css')) { const st = document.createElement('style'); st.id = 'scn-css'; st.textContent = CSS; document.head.appendChild(st); }

  const SKIN = '#f6c9a0', INK = '#1e1b4b';
  // Yashil bulut-platforma (rasmdagidek)
  const blob = (cx = 120, cy = 176, w = 82) => `<g class="blob"><ellipse cx="${cx}" cy="${cy + 6}" rx="${w}" ry="13" fill="#000" opacity=".08"/>
    <path d="M${cx - w} ${cy} q8 -26 36 -20 q10 -22 40 -14 q24 -16 46 4 q30 -6 34 24 q4 14 -14 18 h-128 q-20 -2 -14 -12z" fill="#34d399"/>
    <path d="M${cx - w + 10} ${cy - 4} q10 -18 30 -14 q12 -16 34 -8" stroke="#a7f3d0" stroke-width="5" fill="none" stroke-linecap="round" opacity=".8"/></g>`;
  // Odamcha: x — markaz, y — oyoq ostidagi chiziq
  function person(x, y, o = {}) {
    const sh = o.shirt || '#8b5cf6', hair = o.hair || '#3b2314', pants = o.pants || '#1e3a8a', s = o.s || 1;
    const armR = o.armR || `<g class="arm"><path d="M${x + 14} ${y - 62} q16 -6 22 -24" stroke="${sh}" stroke-width="9" fill="none" stroke-linecap="round"/><circle cx="${x + 36}" cy="${y - 88}" r="5.5" fill="${SKIN}"/></g>`;
    const armL = o.armL || `<g class="arm2"><path d="M${x - 14} ${y - 62} q-12 10 -10 26" stroke="${sh}" stroke-width="9" fill="none" stroke-linecap="round"/><circle cx="${x - 24}" cy="${y - 34}" r="5.5" fill="${SKIN}"/></g>`;
    return `<g transform="translate(${x * (1 - s)} ${y * (1 - s)}) scale(${s})"><g class="who">
      <rect x="${x - 12}" y="${y - 34}" width="10" height="34" rx="5" fill="${pants}"/><rect x="${x + 2}" y="${y - 34}" width="10" height="34" rx="5" fill="${pants}"/>
      <ellipse cx="${x - 8}" cy="${y}" rx="9" ry="4.5" fill="${INK}"/><ellipse cx="${x + 8}" cy="${y}" rx="9" ry="4.5" fill="${INK}"/>
      ${armL}
      <path d="M${x - 17} ${y - 30} q-2 -30 6 -38 q11 -7 22 0 q8 8 6 38z" fill="${sh}"/>
      <rect x="${x - 4}" y="${y - 76}" width="8" height="8" fill="${SKIN}"/>
      <circle cx="${x}" cy="${y - 88}" r="15" fill="${SKIN}"/>
      <path d="M${x - 16} ${y - 88} q0 -20 18 -19 q16 1 14 18 q-6 -9 -16 -8 q-9 0 -16 9z" fill="${hair}"/>
      ${o.hairLong ? `<path d="M${x - 16} ${y - 90} q-4 20 2 28 l4 -16z M${x + 16} ${y - 90} q4 20 -2 28 l-4 -16z" fill="${hair}"/>` : ''}
      <g class="eye"><circle cx="${x - 5}" cy="${y - 87}" r="2" fill="${INK}"/><circle cx="${x + 6}" cy="${y - 87}" r="2" fill="${INK}"/></g>
      <path d="M${x - 4} ${y - 80} q4 4 9 0" stroke="${INK}" stroke-width="2" fill="none" stroke-linecap="round"/>
      <circle cx="${x - 9}" cy="${y - 82}" r="2.6" fill="#fb7185" opacity=".5"/><circle cx="${x + 10}" cy="${y - 82}" r="2.6" fill="#fb7185" opacity=".5"/>
      ${armR}${o.extra || ''}</g></g>`;
  }
  const book = (x, y, c, w = 34) => `<rect x="${x}" y="${y}" width="${w}" height="9" rx="2" fill="${c}"/><rect x="${x + 3}" y="${y + 2}" width="${w - 6}" height="2" fill="#fff" opacity=".6"/>`;
  const bubble = (x, y, w, h, inner, cls) => `<g class="${cls}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="#fff" stroke="#e2e8f0" stroke-width="1.5"/><path d="M${x + 12} ${y + h} l4 8 l6 -8z" fill="#fff"/>${inner}</g>`;
  const spark = (x, y, c, cls = '') => `<path class="sp ${cls}" d="M${x} ${y - 7} L${x + 2} ${y - 2} L${x + 7} ${y} L${x + 2} ${y + 2} L${x} ${y + 7} L${x - 2} ${y + 2} L${x - 7} ${y} L${x - 2} ${y - 2}Z" fill="${c}"/>`;

  const S = {
    // 📱 Telefonli odamcha — xabar pufakchalari chiqib turadi
    phone: () => blob() + person(120, 166, {
      shirt: '#ec4899', armR: `<g class="arm2"><path d="M134 104 q14 4 12 -16" stroke="#ec4899" stroke-width="9" fill="none" stroke-linecap="round"/><rect x="138" y="70" width="16" height="26" rx="3" fill="${INK}"/><rect x="140" y="73" width="12" height="18" rx="1.5" fill="#67e8f9" class="pulse"/></g>` }) +
      bubble(150, 26, 50, 24, `<rect x="157" y="34" width="34" height="4" rx="2" fill="#a78bfa"/><rect x="157" y="41" width="22" height="4" rx="2" fill="#cbd5e1"/>`, 'pop') +
      bubble(30, 40, 44, 22, `<text x="52" y="56" font-size="13" text-anchor="middle">📚</text>`, 'pop pop2') +
      bubble(176, 70, 40, 22, `<text x="196" y="86" font-size="13" text-anchor="middle">🔔</text>`, 'pop pop3') + spark(70, 22, '#fbbf24') + spark(214, 130, '#a78bfa', 'sp2'),
    // 🏛 Kutubxona — kitob ko'targan odamcha, soat (muddat) va javon
    library: () => blob() + `<g class="fl"><rect x="22" y="66" width="56" height="74" rx="6" fill="#fde68a"/><rect x="22" y="100" width="56" height="4" fill="#f59e0b"/>
      <rect x="28" y="74" width="8" height="24" rx="2" fill="#ef4444"/><rect x="38" y="78" width="8" height="20" rx="2" fill="#3b82f6"/><rect x="48" y="72" width="7" height="26" rx="2" fill="#10b981"/><rect x="58" y="80" width="12" height="18" rx="2" fill="#8b5cf6" transform="rotate(-12 64 89)"/>
      <rect x="28" y="108" width="10" height="28" rx="2" fill="#f97316"/><rect x="40" y="112" width="8" height="24" rx="2" fill="#0ea5e9"/><rect x="50" y="110" width="9" height="26" rx="2" fill="#ec4899"/></g>` +
      person(130, 166, { shirt: '#0d9488', hairLong: true, hair: '#1f2937', armR: `<g class="arm2"><path d="M144 104 q10 4 14 -6" stroke="#0d9488" stroke-width="9" fill="none" stroke-linecap="round"/></g>`,
        armL: `<g class="arm2"><path d="M116 104 q-6 6 0 -8" stroke="#0d9488" stroke-width="9" fill="none" stroke-linecap="round"/></g>`,
        extra: `<g class="fl">${book(110, 112, '#ef4444', 40)}${book(113, 103, '#3b82f6', 36)}${book(111, 94, '#f59e0b', 38)}</g>` }) +
      `<g class="fl fl2"><circle cx="196" cy="54" r="20" fill="#fff" stroke="#10b981" stroke-width="4"/><g class="spin" style="transform-origin:196px 54px;transform-box:view-box"><line x1="196" y1="54" x2="196" y2="40" stroke="${INK}" stroke-width="3" stroke-linecap="round"/></g><line x1="196" y1="54" x2="206" y2="58" stroke="${INK}" stroke-width="3" stroke-linecap="round"/></g>` + spark(170, 22, '#fbbf24') + spark(222, 100, '#34d399', 'sp2'),
    // 👨‍👩‍👧 Oila «1+3» — uchtasi birga, yuraklar uchadi
    family: () => blob(120, 176, 96) + person(78, 166, { shirt: '#3b82f6', s: .95 }) + person(170, 166, { shirt: '#f43f5e', hairLong: true, hair: '#7c2d12', s: .95, armR: `<g class="arm2"><path d="M184 104 q10 8 2 26" stroke="#f43f5e" stroke-width="9" fill="none" stroke-linecap="round"/></g>` }) +
      person(124, 168, { shirt: '#f59e0b', s: .68, extra: `<g class="hop">${book(112, 74, '#10b981', 26)}</g>` }) +
      ['', 'h2', 'h3'].map((c, i) => `<path class="heart ${c}" d="M${100 + i * 24} 48 c-6 -8 -16 0 -8 8 l8 8 l8 -8 c8 -8 -2 -16 -8 -8z" fill="${['#f43f5e', '#ec4899', '#fb7185'][i]}"/>`).join('') + spark(36, 40, '#fbbf24') + spark(210, 36, '#a78bfa', 'sp2'),
    // 🎥 Jonli dars — noutbuk, «JONLI» belgisi, ovoz to'lqinlari
    lesson: () => blob() + person(88, 166, { shirt: '#7c3aed', armR: `<g class="arm"><path d="M102 104 q16 -6 22 -24" stroke="#7c3aed" stroke-width="9" fill="none" stroke-linecap="round"/><circle cx="124" cy="80" r="5.5" fill="${SKIN}"/></g>` }) +
      `<g class="fl"><rect x="134" y="54" width="86" height="58" rx="8" fill="${INK}"/><rect x="140" y="60" width="74" height="46" rx="4" fill="#c7d2fe"/>
        <circle cx="166" cy="80" r="9" fill="${SKIN}"/><path d="M152 104 q14 -18 28 0z" fill="#8b5cf6"/><rect x="186" y="70" width="22" height="16" rx="3" fill="#fff"/><rect x="186" y="90" width="22" height="10" rx="3" fill="#fff" opacity=".7"/>
        <rect x="126" y="112" width="102" height="7" rx="3.5" fill="#64748b"/></g>
      <g class="fl fl2"><rect x="148" y="24" width="56" height="20" rx="10" fill="#ef4444"/><circle cx="160" cy="34" r="4" fill="#fff" class="pulse"/><text x="183" y="38.5" font-size="11" font-weight="800" fill="#fff" text-anchor="middle" font-family="sans-serif">JONLI</text></g>` +
      [0, 1, 2, 3].map(i => `<rect class="wave w${i + 1}" x="${30 + i * 9}" y="${44 - [10, 18, 6, 14][i]}" width="5" height="${[10, 18, 6, 14][i] * 2}" rx="2.5" fill="#34d399"/>`).join(''),
    // 🎮 O'yinlar — sakrayotgan ot (shahmat), aylanayotgan zar, xursand odamcha
    game: () => blob() + person(96, 166, { shirt: '#f97316', armL: `<g class="arm"><path d="M82 104 q-16 -6 -20 -26" stroke="#f97316" stroke-width="9" fill="none" stroke-linecap="round"/><circle cx="62" cy="76" r="5.5" fill="${SKIN}"/></g>` }) +
      `<g class="hop"><path d="M166 132 h40 v-8 h-6 q2 -20 -6 -34 q-8 -14 -22 -14 l-6 -6 l-4 10 q-12 8 -12 22 q0 6 6 6 q8 -2 12 -8 q2 10 -8 24 h-8z" fill="${INK}" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><circle cx="176" cy="88" r="2.4" fill="#fff"/></g>
      <g class="fl fl2"><g class="spin" style="transform-origin:200px 44px;transform-box:view-box"><rect x="186" y="30" width="28" height="28" rx="6" fill="#fff" stroke="#e11d48" stroke-width="3"/><circle cx="193" cy="37" r="2.6" fill="#e11d48"/><circle cx="200" cy="44" r="2.6" fill="#e11d48"/><circle cx="207" cy="51" r="2.6" fill="#e11d48"/></g></g>
      <g class="fl fl3"><circle cx="40" cy="44" r="16" fill="#fde68a"/><text x="40" y="50" font-size="16" text-anchor="middle">🧠</text></g>` + spark(140, 30, '#fbbf24') + spark(30, 120, '#a78bfa', 'sp2'),
    // 🎧 Audio — quloqchinli odamcha va ekvalayzer
    audio: () => blob() + person(104, 166, { shirt: '#0ea5e9',
      armR: `<g class="arm2"><path d="M118 104 q12 2 10 -14" stroke="#0ea5e9" stroke-width="9" fill="none" stroke-linecap="round"/><rect x="120" y="76" width="18" height="12" rx="3" fill="#a78bfa"/></g>` }) +
      `<g class="who"><path d="M86 80 q18 -32 36 0" stroke="${INK}" stroke-width="5" fill="none"/><rect x="81" y="76" width="9" height="16" rx="4" fill="#7c3aed"/><rect x="118" y="76" width="9" height="16" rx="4" fill="#7c3aed"/></g>` +
      [0, 1, 2, 3, 4].map(i => `<rect class="wave w${(i % 4) + 1}" x="${156 + i * 12}" y="${70 - [14, 26, 18, 30, 12][i]}" width="7" height="${[14, 26, 18, 30, 12][i] * 2}" rx="3.5" fill="${['#34d399', '#8b5cf6', '#ec4899', '#f59e0b', '#0ea5e9'][i]}"/>`).join('') +
      `<g class="fl fl2"><text x="44" y="56" font-size="22">🎵</text></g><g class="fl fl3"><text x="200" y="128" font-size="18">🎶</text></g>`,
    // 🏆 G'alaba — kubok ko'targan odamcha, konfetti
    win: () => blob() + person(120, 166, { shirt: '#10b981',
      armR: `<g class="arm"><path d="M134 104 q14 -12 12 -30" stroke="#10b981" stroke-width="9" fill="none" stroke-linecap="round"/></g>`,
      armL: `<g class="arm"><path d="M106 104 q-14 -12 -12 -30" stroke="#10b981" stroke-width="9" fill="none" stroke-linecap="round"/></g>`,
      extra: `<g class="fl"><path d="M100 36 h40 v10 q0 22 -20 24 q-20 -2 -20 -24z" fill="#fbbf24"/><rect x="114" y="68" width="12" height="8" fill="#f59e0b"/><rect x="106" y="74" width="28" height="6" rx="2" fill="#b45309"/><path d="M100 40 q-12 0 -10 10 q2 8 12 8 M140 40 q12 0 10 10 q-2 8 -12 8" stroke="#fbbf24" stroke-width="4" fill="none"/></g>` }) +
      ['#f43f5e', '#3b82f6', '#fbbf24', '#10b981', '#a78bfa', '#ec4899'].map((c, i) => `<rect class="fl fl${(i % 3) + 1}" x="${30 + i * 34}" y="${20 + (i % 2) * 26}" width="7" height="11" rx="2" fill="${c}" transform="rotate(${i * 30} ${33 + i * 34} ${25 + (i % 2) * 26})"/>`).join('') + spark(40, 100, '#fbbf24') + spark(204, 96, '#fbbf24', 'sp2')
  };

  window.scene = (name = 'phone', size = 140) => `<div class="scn" style="width:${size}px" aria-hidden="true"><svg viewBox="0 0 240 200" xmlns="http://www.w3.org/2000/svg">${(S[name] || S.phone)()}</svg></div>`;
  window.sceneHero = (name, title, text, extra = '', size = 128) => `<div class="shero">${window.scene(name, size)}<div class="sx"><b>${title}</b><span>${text || ''}</span>${extra}</div></div>`;
  window.featCards = (items, go = true) => `<div class="fcards${go ? ' go' : ''}">${items.map(([i, t, x], n) => `<div class="fcard" style="animation-delay:${(n * .12).toFixed(2)}s"><div class="fi" style="animation-delay:-${(n * .5).toFixed(1)}s">${i}</div><div><b>${t}</b><span>${x}</span></div></div>`).join('')}</div>`;
  // Varaqlanadigan slaydlar: [{scene, title, text, cards:[[i,t,x]], btn}]
  window.sceneSlides = (id, slides) => `<div class="sslide" id="${id}"><div class="trk">${slides.map(x => `<div class="sl">${window.sceneHero(x.scene, x.title, x.text, x.btn || '')}${window.featCards(x.cards, false)}</div>`).join('')}</div><div class="dots">${slides.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div></div>`;
  window.sceneSlidesInit = (id, every = 7000) => {
    const box = document.getElementById(id); if (!box) return;
    const trk = box.querySelector('.trk'), sl = [...trk.children], dots = [...box.querySelectorAll('.dots i')];
    let cur = -1, user = 0;
    const show = i => {
      if (i === cur) return; cur = i;
      dots.forEach((d, k) => d.classList.toggle('on', k === i));
      const fc = sl[i].querySelector('.fcards'); fc.classList.remove('go'); void fc.offsetWidth; fc.classList.add('go');
    };
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && e.intersectionRatio > .6) show(sl.indexOf(e.target)); }), { root: trk, threshold: [.6] });
    sl.forEach(x => io.observe(x));
    show(0);
    ['touchstart', 'pointerdown', 'wheel'].forEach(ev => trk.addEventListener(ev, () => { user = Date.now(); }, { passive: true }));
    const t = setInterval(() => {
      if (!document.body.contains(box)) return clearInterval(t);
      if (document.hidden || Date.now() - user < 12000 || box.getBoundingClientRect().bottom < 0) return;
      trk.scrollTo({ left: sl[(cur + 1) % sl.length].offsetLeft - 16, behavior: 'smooth' });
    }, every);
  };
})();
