// Registan AI chat oynasi. Model brauzerda ishlaydi, savollar tashqariga yuborilmaydi.
(() => {
  let net = null;
  const loadNet = async () => net || (net = await fetch('ai/weights.json').then(r => {
    if (!r.ok) throw new Error(r.status);
    return r.json();
  }));

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = '✨ Registan AI';
  btn.className = 'fixed bottom-5 left-5 z-40 px-4 py-3 rounded-2xl bg-[#F2642A] text-white text-xs font-black shadow-xl';

  const box = document.createElement('div');
  box.className = 'fixed bottom-20 left-3 right-3 sm:right-auto sm:left-5 sm:w-96 z-40 hidden flex-col bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden';
  box.style.height = 'min(70vh, 520px)';
  box.innerHTML = `
    <div class="px-4 py-3 bg-[#5C1608] text-white text-sm font-black">✨ Registan AI</div>
    <div data-log class="flex-1 overflow-y-auto p-3 space-y-2 text-xs"></div>
    <form class="flex gap-2 p-2 border-t border-slate-200">
      <input class="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs" placeholder="Savolingizni yozing…" maxlength="200" autocomplete="off">
      <button class="px-4 rounded-xl bg-slate-900 text-white text-xs font-black">➤</button>
    </form>`;
  const log = box.querySelector('[data-log]'), input = box.querySelector('input');

  function say(text, mine) {
    const d = document.createElement('div');
    d.className = `w-fit max-w-[90%] whitespace-pre-line px-3 py-2 rounded-xl ${mine ? 'ml-auto bg-orange-100 text-slate-900' : 'bg-slate-100 text-slate-800'}`;
    d.textContent = text;
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
  }

  btn.onclick = () => {
    const open = box.classList.toggle('hidden') === false;
    box.classList.toggle('flex', open);
    if (!open) return;
    if (!log.children.length) say('Assalomu alaykum! Men Registan AI’man. “Yordam” deb yozsangiz, nimalarni bilishimni aytaman.');
    input.focus();
  };

  box.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return;
    input.value = '';
    say(q, true);
    // Kirilmagan bo'lsa ma'lumot ko'rsatilmaydi
    if (!window.crm?.role || window.crm.role === 'pending') return say('Avval tizimga kiring.');
    try {
      const model = await loadNet();
      say(window.RegistanBrain.answer(model, q, { ...state, registrations: window.crm.registrations || [] }).text);
    } catch (err) {
      console.error('Registan AI', err);
      say('Modelni yuklab bo‘lmadi. Sahifani yangilang.');
    }
  };

  document.body.append(box, btn);
})();
