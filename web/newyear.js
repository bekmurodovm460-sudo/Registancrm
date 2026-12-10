// =========================================================
// 🎄 Yangi yil bezagi — 1-dekabrdan 15-yanvargacha avtomatik.
//   Headerdagi ❄️ tugmasi bilan o'chirish/yoqish (localStorage 'nyTheme': 'on' | 'off').
//   Faqat ko'rinish: tugmalar va ma'lumotlarga tegmaydi.
// =========================================================
const KEY = 'nyTheme';
const get = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const set = v => { try { localStorage.setItem(KEY, v); } catch { /* */ } };
const inSeason = (d = new Date()) => (d.getMonth() === 11) || (d.getMonth() === 0 && d.getDate() <= 15);
const isOn = () => { const v = get(); return v ? v === 'on' : inSeason(); };
const reduce = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const CSS = `
body.ny{background:#eef6fb !important;background-image:radial-gradient(circle at 12% 18%,rgba(255,255,255,.9) 0 1.5px,transparent 2px),radial-gradient(circle at 72% 64%,rgba(255,255,255,.9) 0 1.5px,transparent 2px),radial-gradient(circle at 38% 82%,rgba(186,230,253,.8) 0 1px,transparent 1.5px) !important;background-size:180px 180px,240px 240px,130px 130px !important}
body.ny header.sticky{background:linear-gradient(115deg,#052e2b 0%,#0b3d2e 30%,#7f1d1d 72%,#b91c1c 100%) !important;border-bottom:2px solid #fbbf24 !important;position:sticky;overflow:visible}
body.ny header.sticky::before{content:'';position:absolute;inset:0;pointer-events:none;background-image:radial-gradient(circle,rgba(255,255,255,.55) 0 1px,transparent 1.5px);background-size:46px 46px;opacity:.35}
body.ny header.sticky>*{position:relative}
.ny-garland{position:absolute;left:0;right:0;bottom:-9px;height:14px;pointer-events:none;display:flex;justify-content:space-around;z-index:31}
.ny-garland::before{content:'';position:absolute;left:0;right:0;top:0;height:6px;border-bottom:2px solid #14532d;border-radius:0 0 50% 50%/0 0 100% 100%}
.ny-garland i{width:8px;height:11px;border-radius:50% 50% 45% 45%;margin-top:3px;box-shadow:0 0 8px currentColor;animation:nyblink 1.6s infinite ease-in-out;background:currentColor}
.ny-garland i:nth-child(4n+1){color:#ef4444}.ny-garland i:nth-child(4n+2){color:#fbbf24;animation-delay:.4s}.ny-garland i:nth-child(4n+3){color:#22c55e;animation-delay:.8s}.ny-garland i:nth-child(4n){color:#38bdf8;animation-delay:1.2s}
@keyframes nyblink{0%,100%{opacity:1;filter:brightness(1.2)}50%{opacity:.35;filter:brightness(.7)}}
.ny-hat{position:absolute;left:-9px;top:-17px;width:40px;transform:rotate(-22deg);pointer-events:none;filter:drop-shadow(0 2px 2px rgba(0,0,0,.35))}
body.ny .nav-btn.bg-\\[\\#F2642A\\]{background:linear-gradient(135deg,#dc2626,#b45309) !important;box-shadow:0 0 0 2px #fbbf24,0 4px 14px rgba(220,38,38,.45) !important}
body.ny .nav-btn.bg-\\[\\#F2642A\\]::after{content:' ⭐'}
body.ny .crm-nav.is-active{background:linear-gradient(135deg,#dc2626,#b45309) !important;box-shadow:0 0 0 2px #fde68a,0 6px 16px -6px rgba(220,38,38,.7) !important}
body.ny .crm-nav.is-active::after{content:'⭐';margin-left:auto}
body.ny .crm-side-title::after{content:' ❄';color:#7dd3fc}
.ny-pill{font-size:11px;font-weight:900;padding:6px 10px;border-radius:12px;background:rgba(251,191,36,.18);border:1px solid rgba(251,191,36,.55);color:#fef3c7;white-space:nowrap}
.ny-tg{font-size:13px;font-weight:900;padding:5px 9px;border-radius:12px;background:rgba(255,255,255,.15);border:1px solid rgba(255,255,255,.3);color:#fff;cursor:pointer}
#ny-snow{position:fixed;inset:0;pointer-events:none;z-index:25}
#ny-santa{position:fixed;right:16px;bottom:16px;z-index:40;font-size:30px;cursor:pointer;filter:drop-shadow(0 4px 6px rgba(0,0,0,.25));transition:transform .2s;user-select:none}
#ny-santa:hover{transform:scale(1.15) rotate(-8deg)}
@media (max-width:640px){#ny-santa{font-size:24px;right:10px;bottom:10px}.ny-hat{width:32px;left:-7px;top:-14px}}
@media print{#ny-snow,#ny-santa,.ny-garland,.ny-hat{display:none !important}}
`;
const HAT = `<svg class="ny-hat" viewBox="0 0 64 48" xmlns="http://www.w3.org/2000/svg"><path d="M8 38 C14 18 30 4 52 6 C46 14 46 26 50 36 Z" fill="#dc2626"/><path d="M30 8 C40 4 50 4 56 8 C54 12 52 16 52 20" fill="#b91c1c" opacity=".55"/><rect x="4" y="34" width="50" height="11" rx="5.5" fill="#fff"/><circle cx="56" cy="8" r="6" fill="#fff"/></svg>`;

// ❄️ 6 nurli qor parchasi (yon shoxchalari bilan)
function flake(ctx, x, y, R, a, o) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.lineCap = 'round';
  for (const [col, w, al] of [['rgba(255,255,255,1)', Math.max(2.2, R / 4.5), o], ['#60a5fa', Math.max(1, R / 9), o * .9]]) {
    ctx.globalAlpha = al; ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const c = Math.cos(i * Math.PI / 3), s = Math.sin(i * Math.PI / 3), b = R * .55, k = R * .28;
      ctx.moveTo(0, 0); ctx.lineTo(c * R, s * R);
      for (const sg of [1, -1]) { const aa = i * Math.PI / 3 + sg * Math.PI / 4; ctx.moveTo(c * b, s * b); ctx.lineTo(c * b + Math.cos(aa) * k, s * b + Math.sin(aa) * k); }
    }
    ctx.stroke();
  }
  ctx.restore(); ctx.globalAlpha = 1;
}
let snow = null;
function startSnow() {
  if (snow || reduce()) return;
  const cv = document.createElement('canvas'); cv.id = 'ny-snow'; document.body.appendChild(cv);
  const ctx = cv.getContext('2d'); let W = 0, H = 0, raf = 0, last = 0;
  const N = () => (innerWidth < 640 ? 25 : 60);
  const mk = top => ({ x: Math.random() * W, y: top ? -10 : Math.random() * H, r: 1 + Math.random() * 2.6, s: .35 + Math.random() * .9, w: Math.random() * Math.PI * 2, o: .45 + Math.random() * .5, f: Math.random() < .45, sz: 7 + Math.random() * 11, a: Math.random() * Math.PI, va: (Math.random() - .5) * .03 });
  const resize = () => { const d = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; cv.style.width = W + 'px'; cv.style.height = H + 'px'; ctx.setTransform(d, 0, 0, d, 0, 0); };
  resize(); let P = Array.from({ length: N() }, () => mk(false));
  const tick = t => {
    raf = requestAnimationFrame(tick);
    if (document.hidden || t - last < 33) return; last = t;
    ctx.clearRect(0, 0, W, H);
    if (P.length !== N()) P = Array.from({ length: N() }, () => mk(false));
    for (const p of P) {
      p.y += p.s; p.w += .02; p.x += Math.sin(p.w) * .45;
      if (p.y > H + 20) Object.assign(p, mk(true));
      if (p.f) { p.a += p.va; flake(ctx, p.x, p.y, p.sz, p.a, p.o); continue; }
      ctx.globalAlpha = p.o; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = p.o * .5; ctx.fillStyle = '#7dd3fc'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * .45, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  };
  raf = requestAnimationFrame(tick);
  addEventListener('resize', resize);
  snow = { stop() { cancelAnimationFrame(raf); removeEventListener('resize', resize); cv.remove(); snow = null; } };
}

function burst(x, y) {
  if (reduce()) return;
  const cv = document.createElement('canvas'); cv.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:96'; cv.width = innerWidth; cv.height = innerHeight; document.body.appendChild(cv);
  const ctx = cv.getContext('2d'), C = ['#fff', '#dc2626', '#fbbf24', '#16a34a', '#7dd3fc'];
  const P = Array.from({ length: 70 }, () => { const a = Math.random() * Math.PI * 2, v = 3 + Math.random() * 6; return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4, r: 2 + Math.random() * 3, c: C[Math.floor(Math.random() * C.length)] }; });
  let n = 0; const step = () => { ctx.clearRect(0, 0, cv.width, cv.height); for (const p of P) { p.vy += .22; p.x += p.vx; p.y += p.vy; ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); } if (++n < 80) requestAnimationFrame(step); else cv.remove(); };
  step();
}

function countdown() {
  const now = new Date(), y = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
  if (now.getMonth() === 0) return '🎉 Yangi yil muborak!';
  const days = Math.ceil((new Date(y, 0, 1) - now) / 864e5);
  return `🎄 ${y}-yilgacha ${days} kun`;
}

function decorate() {
  const head = document.querySelector('header.sticky');
  if (head && !head.querySelector('.ny-garland')) head.insertAdjacentHTML('beforeend', `<div class="ny-garland">${'<i></i>'.repeat(innerWidth < 640 ? 14 : 34)}</div>`);
  const logo = head?.querySelector('.w-12.h-12');
  if (logo && !logo.querySelector('.ny-hat')) { logo.style.position = 'relative'; logo.insertAdjacentHTML('beforeend', HAT); }
  const pill = document.getElementById('ny-pill'); if (pill) pill.textContent = countdown();
  else document.getElementById('cloud-status-badge')?.insertAdjacentHTML('beforebegin', `<span id="ny-pill" class="ny-pill">${countdown()}</span>`);
  if (!document.getElementById('ny-santa')) {
    document.body.insertAdjacentHTML('beforeend', '<div id="ny-santa" title="Yangi yil muborak! 🎄">🎅</div>');
    document.getElementById('ny-santa').onclick = e => burst(e.clientX, e.clientY);
  }
  startSnow();
}
function undecorate() {
  document.querySelectorAll('.ny-garland,.ny-hat,#ny-pill,#ny-santa').forEach(e => e.remove());
  snow?.stop();
}
function apply() {
  const on = isOn();
  document.body.classList.toggle('ny', on);
  on ? decorate() : undecorate();
  const tg = document.getElementById('ny-tg');
  if (tg) { tg.textContent = on ? '❄️' : '🎄'; tg.title = on ? 'Yangi yil bezagini o‘chirish' : 'Yangi yil bezagini yoqish'; }
}
function init() {
  if (!document.getElementById('ny-css')) { const st = document.createElement('style'); st.id = 'ny-css'; st.textContent = CSS; document.head.appendChild(st); }
  const badge = document.getElementById('cloud-status-badge');
  if (badge && !document.getElementById('ny-tg')) {
    badge.insertAdjacentHTML('beforebegin', '<button id="ny-tg" class="ny-tg"></button>');
    document.getElementById('ny-tg').onclick = () => { set(isOn() ? 'off' : 'on'); apply(); };
  }
  apply();
}
window.crmNewYear = { isOn, burst };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
