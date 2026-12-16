// =========================================================
// ✨ Jonli ilova: kartalar ketma-ket suzib chiqadi, bo'lim almashinuvi, prujinali tugmalar,
// to'lqin (ripple), raqamlar sanaladi, suzuvchi kitoblar, konfetti. Faqat CSS/JS — fayl yuklanmaydi.
// Ulash: <script src="motion.js"></script>  → window.KAMotion.init({ root: '#main', hero: '#hero', tabs: '#tabs' })
// =========================================================
(function () {
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const CSS = `
  .mv-rise{animation:mv-rise .55s cubic-bezier(.2,.9,.3,1.15) both}
  @keyframes mv-rise{from{opacity:0;transform:translateY(22px) scale(.97)}to{opacity:1;transform:none}}
  .mv-rv{opacity:0;transform:translateY(26px) scale(.98);transition:opacity .5s ease,transform .6s cubic-bezier(.2,.9,.3,1.2)}
  .mv-rv.mv-in{opacity:1;transform:none}
  .mv-tab-l{animation:mv-tl .38s cubic-bezier(.2,.9,.3,1) both}.mv-tab-r{animation:mv-tr .38s cubic-bezier(.2,.9,.3,1) both}
  @keyframes mv-tl{from{opacity:0;transform:translateX(-34px)}to{opacity:1;transform:none}}
  @keyframes mv-tr{from{opacity:0;transform:translateX(34px)}to{opacity:1;transform:none}}
  .btn,.tile,.card,.banner,.chip,.qz-o,.hub button,.ss-book,button.tag{transition:transform .25s cubic-bezier(.3,1.6,.5,1),box-shadow .25s,filter .2s}
  .btn:active,.tile:active,.banner:active,.chip:active,.qz-o:active,.hub button:active,.ss-book:active{transform:scale(.94)!important}
  .card:active{transform:scale(.985)}
  @media (hover:hover){.btn:hover{transform:translateY(-2px);filter:brightness(1.06)}.tile:hover i{transform:translateY(-4px) rotate(-4deg)}.banner:hover{transform:translateY(-3px)}}
  .mv-rip{position:absolute;border-radius:50%;background:rgba(255,255,255,.45);transform:scale(0);animation:mv-rip .6s ease-out forwards;pointer-events:none}
  @keyframes mv-rip{to{transform:scale(2.6);opacity:0}}
  .tile i{animation:mv-float 3.6s ease-in-out infinite;transition:transform .25s cubic-bezier(.3,1.6,.5,1)}
  .tile:nth-child(2) i{animation-delay:-.45s}.tile:nth-child(3) i{animation-delay:-.9s}.tile:nth-child(4) i{animation-delay:-1.35s}.tile:nth-child(5) i{animation-delay:-1.8s}.tile:nth-child(6) i{animation-delay:-2.25s}.tile:nth-child(7) i{animation-delay:-2.7s}.tile:nth-child(8) i{animation-delay:-3.15s}
  @keyframes mv-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
  .banner .big,.mixc .e,.hwc .e{animation:mv-bob 3s ease-in-out infinite}
  @keyframes mv-bob{0%,100%{translate:0 0;rotate:0deg}50%{translate:0 -6px;rotate:4deg}}
  .banner,.mixc,.hwc,.streak,.lg-head{position:relative;overflow:hidden}
  .banner::after,.mixc::after,.hwc::after,.lg-head::after{content:'';position:absolute;inset:0;background:linear-gradient(110deg,transparent 35%,rgba(255,255,255,.28) 50%,transparent 65%);transform:translateX(-120%);animation:mv-shine 4.8s ease-in-out infinite;pointer-events:none}
  .mixc::after{animation-delay:-1.6s}.hwc::after{animation-delay:-3.2s}
  @keyframes mv-shine{0%,60%{transform:translateX(-120%)}85%,100%{transform:translateX(120%)}}
  .mv-tabs button.on span{animation:mv-hop .55s cubic-bezier(.3,1.8,.5,1)}
  @keyframes mv-hop{0%{transform:scale(1)}35%{transform:translateY(-7px) scale(1.25)}70%{transform:translateY(1px) scale(.95)}100%{transform:none}}
  .mv-bub{position:absolute;bottom:-30px;font-size:var(--s,18px);opacity:0;animation:mv-up var(--d,9s) linear infinite;animation-delay:var(--w,0s);pointer-events:none;z-index:0;filter:drop-shadow(0 2px 4px rgba(0,0,0,.15))}
  @keyframes mv-up{0%{transform:translateY(0) rotate(0);opacity:0}10%{opacity:.75}85%{opacity:.6}100%{transform:translateY(-260px) rotate(var(--r,40deg));opacity:0}}
  .mv-cf{position:fixed;top:-12px;width:9px;height:14px;border-radius:3px;z-index:9999;pointer-events:none;animation:mv-cf var(--d,2.4s) cubic-bezier(.25,.6,.4,1) forwards}
  @keyframes mv-cf{0%{transform:translate(0,0) rotate(0)}100%{transform:translate(var(--x,0),105vh) rotate(var(--r,720deg))}}
  .mv-pop{animation:mv-pop .5s cubic-bezier(.3,1.8,.5,1)}
  @keyframes mv-pop{0%{transform:scale(.6);opacity:0}100%{transform:none;opacity:1}}
  .ktoast{animation:mv-toast .45s cubic-bezier(.3,1.6,.5,1) both}
  @keyframes mv-toast{from{transform:translate(-50%,30px) scale(.8);opacity:0}}
  .sheet.on{animation:mv-sheet .45s cubic-bezier(.2,1.1,.3,1)}
  @keyframes mv-sheet{from{transform:translateY(100%)}to{transform:translateY(0)}}
  .pbar i,.bar i,.qz-bar i{transition:width 1s cubic-bezier(.2,.9,.3,1)!important}
  @media (prefers-reduced-motion:reduce){.mv-rise,.mv-tab-l,.mv-tab-r,.tile i,.banner .big,.mv-bub,.banner::after,.mixc::after,.hwc::after,.lg-head::after{animation:none!important}.mv-rv{opacity:1;transform:none}}`;
  const st = document.createElement('style'); st.textContent = CSS; (document.head || document.documentElement).appendChild(st);

  // 🔢 Raqamlarni 0 dan sanab chiqarish
  const SEEN = new WeakSet();
  function countUp(el, ms = 900) {
    if (SEEN.has(el)) return; SEEN.add(el);
    const m = String(el.textContent).match(/^(\D*)(\d[\d\s]*)(.*)$/s);
    if (!m) return;
    const to = Number(m[2].replace(/\s/g, '')); if (!isFinite(to) || to < 2) return;
    el.dataset.mvc = m[2];
    if (RM) return;
    const t0 = performance.now();
    const step = t => { const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3); el.textContent = m[1] + Math.round(to * e) + m[3]; if (k < 1) requestAnimationFrame(step); else el.dataset.mvc = String(to); };
    requestAnimationFrame(step);
  }
  // 👀 Ko'rinishga kirganda suzib chiqish
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('mv-in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -30px 0px' }) : null;
  function animateChildren(root) {
    if (RM || !root) return;
    const kids = [...root.children].filter(x => x.nodeType === 1 && !x.classList.contains('shimmer'));
    const vh = innerHeight;
    let n = 0;
    kids.forEach(el => {
      const top = el.getBoundingClientRect().top;
      if (top < vh + 40 || !io) { el.classList.remove('mv-rise'); void el.offsetWidth; el.style.animationDelay = Math.min(n++ * 55, 600) + 'ms'; el.classList.add('mv-rise'); }
      else { el.classList.add('mv-rv'); io.observe(el); }
    });
    root.querySelectorAll('.fs b, .ss-stats b, .pod .muted, .lb b').forEach(b => countUp(b));
  }
  // 💧 Tugma bosilganda to'lqin
  document.addEventListener('pointerdown', e => {
    if (RM) return;
    const b = e.target.closest?.('.btn, .tile i, .hub button, .banner, .qz-o, .chip');
    if (!b) return;
    const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height);
    if (getComputedStyle(b).position === 'static') b.style.position = 'relative';
    if (getComputedStyle(b).overflow !== 'hidden') b.style.overflow = 'hidden';
    const s = document.createElement('span'); s.className = 'mv-rip';
    s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
    b.appendChild(s); setTimeout(() => s.remove(), 650);
  }, { passive: true });
  // 🎉 Konfetti
  function confetti(n = 70) {
    if (RM) return;
    const C = ['#f43f5e', '#fbbf24', '#38bdf8', '#a78bfa', '#34d399', '#fb923c', '#f472b6'];
    for (let i = 0; i < n; i++) {
      const p = document.createElement('i'); p.className = 'mv-cf';
      p.style.cssText = `left:${Math.random() * 100}vw;background:${C[i % C.length]};--x:${(Math.random() - .5) * 160}px;--r:${(Math.random() * 2 - 1) * 900}deg;--d:${1.8 + Math.random() * 1.6}s;animation-delay:${Math.random() * .4}s;${Math.random() < .3 ? 'border-radius:50%;width:9px;height:9px;' : ''}`;
      document.body.appendChild(p); setTimeout(() => p.remove(), 4200);
    }
  }
  // 📚 Tepada suzuvchi kitoblar
  function floaters(hero, items = ['📚', '✨', '📖', '⭐', '🔖', '💡', '📕', '🌟']) {
    if (RM || !hero || hero.querySelector('.mv-bub')) return;
    items.forEach((t, i) => {
      const s = document.createElement('span'); s.className = 'mv-bub'; s.textContent = t;
      s.style.cssText = `left:${6 + (i * 89) % 88}%;--s:${14 + (i * 7) % 12}px;--d:${7 + (i * 3) % 6}s;--w:${-i * 1.3}s;--r:${i % 2 ? -50 : 50}deg`;
      hero.appendChild(s);
    });
  }
  let lastTab = null;
  const ORDER = ['home', 'books', 'top', 'groups', 'org'];
  function init({ root = '#main', hero = '#hero', tabs = '#tabs', tabOf = () => null } = {}) {
    const R = document.querySelector(root), H = document.querySelector(hero), T = document.querySelector(tabs);
    if (T) T.classList.add('mv-tabs');
    floaters(H);
    if (!R) return;
    let busy = false;
    new MutationObserver(() => {
      if (busy) return; busy = true;
      requestAnimationFrame(() => {
        busy = false;
        const tb = tabOf();
        if (tb && lastTab && tb !== lastTab && !RM) {
          const dir = ORDER.indexOf(tb) > ORDER.indexOf(lastTab) ? 'mv-tab-r' : 'mv-tab-l';
          R.classList.remove('mv-tab-l', 'mv-tab-r'); void R.offsetWidth; R.classList.add(dir);
        }
        lastTab = tb;
        animateChildren(R);
      });
    }).observe(R, { childList: true });
    // Ichkariga keyin qo'shiladigan ro'yxatlar (javon, reyting, liga)
    new MutationObserver(ms => {
      for (const m of ms) if (m.target !== R && m.target.id && m.addedNodes.length > 1) animateChildren(m.target);
    }).observe(R, { childList: true, subtree: true });
    const F = document.getElementById('float');
    if (F) new MutationObserver(() => F.querySelectorAll('.fs b').forEach(b => countUp(b))).observe(F, { childList: true, subtree: true });
  }
  window.KAMotion = { init, confetti, countUp, animateChildren, floaters };
})();
