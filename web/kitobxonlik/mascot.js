// =========================================================
// 🐛 «Kitob qurti» — akademiyaning multfilm qahramoni (o'zimizniki, SVG + CSS animatsiya)
// mascot(pose, size) → HTML.  Pozalar: wave, read, think, party, sad, sleep, write, trophy, fire
// Barcha animatsiya davrlari 2.4 s ga bo'linadi — GIF qilib yozilganda uzluksiz aylanadi.
// =========================================================
(function () {
  const CSS = `
  .masc{display:inline-block;line-height:0;flex:none}
  .masc svg{width:100%;height:auto;overflow:visible}
  .masc *{transform-box:fill-box;transform-origin:center}
  .masc .sg{animation:m-wig 1.2s ease-in-out infinite}
  .masc .s1{animation-delay:-.0s}.masc .s2{animation-delay:-.15s}.masc .s3{animation-delay:-.3s}.masc .s4{animation-delay:-.45s}.masc .s5{animation-delay:-.6s}
  .masc .hd{animation:m-bob 2.4s ease-in-out infinite}
  .masc .eye{animation:m-blink 2.4s infinite}
  .masc .ant{transform-origin:50% 100%;animation:m-ant 1.2s ease-in-out infinite}
  .masc .ant2{animation-delay:-.6s}
  .masc .arm{transform-origin:0% 100%;}
  .m-wave .arm{animation:m-wave .6s ease-in-out infinite alternate}
  .m-read .flip{transform-box:view-box;transform-origin:154px 124px;animation:m-flip 2.4s ease-in-out infinite}
  .m-read .eye{animation:m-read 2.4s ease-in-out infinite}
  .m-think .hd{animation:m-tilt 2.4s ease-in-out infinite}
  .m-think .bub{animation:m-float 2.4s ease-in-out infinite}
  .m-think .q{animation:m-pop 1.2s ease-in-out infinite}
  .m-party .all{animation:m-jump .6s cubic-bezier(.3,.7,.4,1) infinite alternate}
  .m-party .cf{animation:m-fall 1.2s linear infinite}
  .m-party .arm,.m-trophy .arm{animation:m-cheer .6s ease-in-out infinite alternate}
  .m-sad .all{animation:m-sway 2.4s ease-in-out infinite}
  .m-sad .tear{animation:m-tear 1.2s ease-in infinite}
  .m-sleep .all{animation:m-breath 2.4s ease-in-out infinite}
  .m-sleep .z{animation:m-z 2.4s ease-out infinite}
  .m-sleep .z2{animation-delay:-.8s}.m-sleep .z3{animation-delay:-1.6s}
  .m-write .pen{transform-box:view-box;animation:m-pen 1.2s ease-in-out infinite}
  .m-write .ln{stroke-dasharray:40;animation:m-ink 2.4s linear infinite}
  .m-trophy .cup{animation:m-shine 1.2s ease-in-out infinite alternate}
  .m-trophy .sp,.m-party .sp{animation:m-twk 1.2s ease-in-out infinite}
  .m-trophy .sp2,.m-party .sp2{animation-delay:-.6s}
  .m-fire .fl{transform-origin:50% 100%;animation:m-flick .6s ease-in-out infinite alternate}
  .m-fire .fl2{animation-delay:-.3s;animation-duration:.4s}
  @keyframes m-wig{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
  @keyframes m-bob{0%,100%{transform:translateY(0) rotate(0)}50%{transform:translateY(-3px) rotate(2deg)}}
  @keyframes m-blink{0%,88%,100%{transform:scaleY(1)}92%{transform:scaleY(.08)}}
  @keyframes m-ant{0%,100%{transform:rotate(-8deg)}50%{transform:rotate(8deg)}}
  @keyframes m-wave{from{transform:rotate(-18deg)}to{transform:rotate(22deg)}}
  @keyframes m-flip{0%,35%{transform:scaleX(1)}65%,100%{transform:scaleX(-1)}}
  @keyframes m-read{0%,100%{transform:translate(-2px,2px)}50%{transform:translate(2px,2px)}}
  @keyframes m-tilt{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(4deg)}}
  @keyframes m-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
  @keyframes m-pop{0%,100%{transform:scale(1)}50%{transform:scale(1.18)}}
  @keyframes m-jump{from{transform:translateY(0)}to{transform:translateY(-14px)}}
  @keyframes m-fall{from{transform:translateY(-30px) rotate(0)}to{transform:translateY(150px) rotate(360deg)}}
  @keyframes m-cheer{from{transform:rotate(-10deg)}to{transform:rotate(14deg)}}
  @keyframes m-sway{0%,100%{transform:rotate(-2deg)}50%{transform:rotate(2deg)}}
  @keyframes m-tear{0%{transform:translateY(0);opacity:0}20%{opacity:1}100%{transform:translateY(26px);opacity:0}}
  @keyframes m-breath{0%,100%{transform:scale(1)}50%{transform:scale(1.03,.98)}}
  @keyframes m-z{0%{transform:translate(0,0) scale(.6);opacity:0}25%{opacity:1}100%{transform:translate(16px,-34px) scale(1.2);opacity:0}}
  @keyframes m-pen{0%,100%{transform:translate(0,0) rotate(0)}25%{transform:translate(8px,2px) rotate(6deg)}50%{transform:translate(16px,0) rotate(0)}75%{transform:translate(8px,3px) rotate(-6deg)}}
  @keyframes m-ink{from{stroke-dashoffset:40}to{stroke-dashoffset:0}}
  @keyframes m-shine{from{filter:brightness(1)}to{filter:brightness(1.25)}}
  @keyframes m-twk{0%,100%{transform:scale(.3);opacity:.2}50%{transform:scale(1);opacity:1}}
  @keyframes m-flick{from{transform:scale(1,1) rotate(-3deg)}to{transform:scale(.9,1.12) rotate(3deg)}}
  @media (prefers-reduced-motion:reduce){.masc *{animation:none!important}}
  .mbanner{display:flex;align-items:center;gap:10px;margin:12px 0 4px}
  .mbub{position:relative;flex:1;background:var(--bg2,#fff);color:var(--text,#1e1b4b);border-radius:18px;padding:11px 14px;box-shadow:var(--shadow,0 4px 18px rgba(30,27,75,.08));font-size:13.5px;line-height:1.45}
  .mbub b{display:block;font-size:15px;margin-bottom:2px}
  .mbub:before{content:'';position:absolute;left:-7px;top:50%;margin-top:-7px;border:7px solid transparent;border-left:0;border-right-color:var(--bg2,#fff)}
  .mempty{text-align:center;padding:10px 0}`;
  const G = '#7ed957', GS = '#4fa83a', GH = '#8ee36a', INK = '#312e81';
  const seg = (i, x, y, r) => `<g class="sg s${i}"><circle cx="${x}" cy="${y}" r="${r}" fill="${G}" stroke="${GS}" stroke-width="3"/><ellipse cx="${x - r * .3}" cy="${y - r * .35}" rx="${r * .38}" ry="${r * .22}" fill="#fff" opacity=".35"/></g>`;
  const arm = (x, y, dx, dy, cls = 'arm') => `<g class="${cls}"><path d="M${x} ${y} q${dx * .6} ${dy * .2} ${dx} ${dy}" stroke="${GS}" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M${x} ${y} q${dx * .6} ${dy * .2} ${dx} ${dy}" stroke="${G}" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="${x + dx}" cy="${y + dy}" r="6" fill="${G}" stroke="${GS}" stroke-width="2.5"/></g>`;
  function face(pose) {
    const closed = pose === 'sleep';
    const eyes = closed
      ? `<path d="M104 72 q6 5 12 0 M130 72 q6 5 12 0" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>`
      : `<g class="eye"><circle cx="${pose === 'think' ? 114 : 111}" cy="${pose === 'think' ? 67 : pose === 'sad' ? 74 : 71}" r="5" fill="#1e1b4b"/><circle cx="${pose === 'think' ? 140 : 137}" cy="${pose === 'think' ? 67 : pose === 'sad' ? 74 : 71}" r="5" fill="#1e1b4b"/><circle cx="${pose === 'think' ? 116 : 113}" cy="${pose === 'think' ? 65 : 69}" r="1.7" fill="#fff"/><circle cx="${pose === 'think' ? 142 : 139}" cy="${pose === 'think' ? 65 : 69}" r="1.7" fill="#fff"/></g>`;
    const mouth = pose === 'party' || pose === 'trophy' ? `<path d="M112 89 Q123 106 134 89 Z" fill="#be123c" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/><path d="M117 96 q6 5 12 0" fill="#fb7185"/>`
      : pose === 'sad' ? `<path d="M115 97 Q123 89 131 97" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>`
      : pose === 'sleep' ? `<ellipse cx="123" cy="93" rx="4" ry="3" fill="${INK}"/>`
      : pose === 'think' ? `<path d="M116 93 q7 -3 14 1" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>`
      : `<path d="M113 89 Q123 99 133 89" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
    const brows = pose === 'sad' ? `<path d="M101 61 l12 -5 M145 61 l-12 -5" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>` : pose === 'think' ? `<path d="M128 53 q8 -4 16 0" stroke="${INK}" stroke-width="2.5" fill="none" stroke-linecap="round"/>` : '';
    return `<g class="hd">
      <g class="ant"><path d="M110 44 Q104 30 100 22" stroke="${GS}" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="100" cy="20" r="5.5" fill="#f472b6" stroke="#db2777" stroke-width="2"/></g>
      <g class="ant ant2"><path d="M136 44 Q142 30 146 22" stroke="${GS}" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="146" cy="20" r="5.5" fill="#f472b6" stroke="#db2777" stroke-width="2"/></g>
      <circle cx="123" cy="74" r="34" fill="${GH}" stroke="${GS}" stroke-width="3"/>
      <ellipse cx="110" cy="56" rx="11" ry="6" fill="#fff" opacity=".35"/>
      <ellipse cx="101" cy="87" rx="6" ry="4" fill="#fb7185" opacity=".55"/><ellipse cx="146" cy="87" rx="6" ry="4" fill="#fb7185" opacity=".55"/>
      ${closed ? '' : `<circle cx="111" cy="71" r="12" fill="#fff"/><circle cx="137" cy="71" r="12" fill="#fff"/>`}
      ${eyes}
      <circle cx="111" cy="71" r="12" fill="none" stroke="${INK}" stroke-width="3.5"/><circle cx="137" cy="71" r="12" fill="none" stroke="${INK}" stroke-width="3.5"/>
      <path d="M122 69 Q124 65 126 69" stroke="${INK}" stroke-width="3" fill="none"/>
      ${brows}${mouth}
      ${pose === 'party' ? `<g><path d="M104 44 L123 18 L142 44 Z" fill="#7c3aed" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/><circle cx="123" cy="17" r="5" fill="#fbbf24"/><path d="M110 36 l26 0" stroke="#fbbf24" stroke-width="3"/></g>` : ''}
    </g>`;
  }
  const BODY = () => seg(1, 28, 140, 14) + seg(2, 52, 138, 16) + seg(3, 76, 134, 17) + seg(4, 98, 124, 18) + seg(5, 112, 108, 18);
  function props(pose) {
    switch (pose) {
      case 'wave': return arm(126, 112, 26, -30);
      case 'read': return `<g transform="translate(0,4)">${arm(118, 116, 20, 6, 'armr')}
        <path d="M154 110 L128 102 L128 136 L154 144 Z" fill="#fff" stroke="#7c3aed" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M154 110 L180 102 L180 136 L154 144 Z" fill="#fff" stroke="#7c3aed" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M133 112 l16 4 M133 119 l16 4 M133 126 l12 3 M160 116 l15 -4 M160 123 l15 -4 M160 130 l11 -3" stroke="#c4b5fd" stroke-width="2" stroke-linecap="round"/>
        <path class="flip" d="M154 110 L177 103.5 L177 135 L154 142 Z" fill="#faf5ff" stroke="#7c3aed" stroke-width="2" stroke-linejoin="round"/>
        ${arm(132, 120, 22, 2, 'arml')}</g>`;
      case 'think': return `<g class="bub"><circle cx="160" cy="52" r="4" fill="#fff" stroke="#c4b5fd" stroke-width="2"/><circle cx="168" cy="40" r="6" fill="#fff" stroke="#c4b5fd" stroke-width="2"/>
        <ellipse cx="180" cy="18" rx="20" ry="16" fill="#fff" stroke="#c4b5fd" stroke-width="2.5"/><text class="q" x="180" y="26" text-anchor="middle" font-family="Georgia,serif" font-weight="900" font-size="24" fill="#7c3aed">?</text></g>
        ${arm(124, 114, 12, -26)}`;
      case 'party': return `${arm(126, 112, 24, -34)}${arm(100, 116, -26, -30, 'arm arm2')}
        ${[[20, '#f43f5e', 0], [48, '#fbbf24', -.3], [150, '#38bdf8', -.6], [176, '#a78bfa', -.9], [88, '#34d399', -.45], [192, '#fb923c', -.15], [6, '#38bdf8', -.75]].map(([x, c, d]) => `<rect class="cf" x="${x}" y="0" width="7" height="11" rx="2" fill="${c}" style="animation-delay:${d}s"/>`).join('')}
        <path class="sp" d="M178 70 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3 Z" fill="#fbbf24"/><path class="sp sp2" d="M30 80 l2.5 6 6 2.5 -6 2.5 -2.5 6 -2.5 -6 -6 -2.5 6 -2.5 Z" fill="#f472b6"/>`;
      case 'sad': return `<path class="tear" d="M102 80 q-4 7 0 10 q4 -3 0 -10 Z" fill="#38bdf8"/>`;
      case 'sleep': return `<text class="z" x="150" y="44" font-family="Inter,Arial" font-weight="900" font-size="18" fill="#7c3aed">Z</text><text class="z z2" x="150" y="44" font-family="Inter,Arial" font-weight="900" font-size="14" fill="#a78bfa">z</text><text class="z z3" x="150" y="44" font-family="Inter,Arial" font-weight="900" font-size="11" fill="#c4b5fd">z</text>`;
      case 'write': return `<g><path d="M132 120 L190 114 L194 146 L136 152 Z" fill="#fff" stroke="#7c3aed" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M140 128 l44 -4 M141 136 l44 -4" stroke="#e9d5ff" stroke-width="2"/>
        <path class="ln" d="M142 134 q5 -6 10 0 t10 0 t10 0 t10 -1" stroke="#7c3aed" stroke-width="2.2" fill="none" stroke-linecap="round"/>
        <g class="pen"><path d="M150 132 L176 96 L184 102 L158 138 Z" fill="#fbbf24" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M150 132 L158 138 L148 141 Z" fill="#fde68a" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M176 96 L184 102 L187 98 L179 92 Z" fill="#f472b6" stroke="${INK}" stroke-width="2"/></g>
        ${arm(124, 116, 26, 12, 'armw')}</g>`;
      case 'trophy': return `${arm(128, 108, 24, -28)}<g class="cup" transform="translate(0,0)">
        <path d="M150 52 h36 v8 q0 22 -18 26 q-18 -4 -18 -26 Z" fill="#fbbf24" stroke="#b45309" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M150 58 q-12 0 -10 10 q2 8 12 8 M186 58 q12 0 10 10 q-2 8 -12 8" stroke="#b45309" stroke-width="3" fill="none"/>
        <rect x="163" y="86" width="10" height="10" fill="#f59e0b" stroke="#b45309" stroke-width="2"/><rect x="155" y="95" width="26" height="8" rx="2" fill="#92400e"/>
        <path d="M158 58 q0 12 6 18" stroke="#fff" stroke-width="3" fill="none" opacity=".6" stroke-linecap="round"/></g>
        <path class="sp" d="M196 44 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3 Z" fill="#fde047"/><path class="sp sp2" d="M146 40 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2 Z" fill="#fde047"/>`;
      case 'fire': return `${arm(126, 114, 20, -14)}<g transform="translate(168,148)"><path class="fl" d="M0 0 q-22 -8 -16 -32 q4 10 10 8 q-6 -22 12 -38 q-2 18 12 26 q8 6 6 18 q-2 18 -24 18 Z" fill="#fb923c" stroke="#ea580c" stroke-width="2.5" stroke-linejoin="round"/><path class="fl fl2" d="M0 -2 q-10 -4 -7 -16 q3 6 7 4 q-2 -10 6 -18 q0 10 6 14 q4 4 2 10 q-2 8 -14 6 Z" fill="#fde047"/></g>`;
      default: return '';
    }
  }
  function svg(pose) {
    const p = props(pose);
    const behind = pose === 'think' || pose === 'sleep' || pose === 'party' ? p : '';
    const front = behind ? '' : p;
    return `<svg viewBox="0 0 210 170" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Kitob qurti"><ellipse cx="100" cy="158" rx="78" ry="6" fill="#1e1b4b" opacity=".1"/><g class="all">${behind}${BODY()}${face(pose)}${front}</g></svg>`;
  }
  window.mascot = (pose = 'wave', size = 120) => `<div class="masc m-${pose}" style="width:${size}px">${svg(pose)}</div>`;
  /** Qahramon + gap pufakchasi */
  window.mascotSay = (pose, title, text, size = 92) => `<div class="mbanner fade">${window.mascot(pose, size)}<div class="mbub">${title ? `<b>${title}</b>` : ''}${text || ''}</div></div>`;
  /** Bo'sh holat: qahramon + matn */
  window.mascotEmpty = (pose, html, size = 130) => `<div class="mempty">${window.mascot(pose, size)}<div class="muted" style="margin-top:6px">${html}</div></div>`;
  const st = document.createElement('style'); st.id = 'masc-css'; st.textContent = CSS; (document.head || document.documentElement).appendChild(st);
})();
