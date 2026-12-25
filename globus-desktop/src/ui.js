const tabs = document.getElementById('tabs');
const address = document.getElementById('address');
const button = name => document.querySelector(`[data-do="${name}"]`);

document.getElementById('bar').addEventListener('click', e => {
  const action = e.target.dataset.do;
  if (action) globus.send(action);
});
address.addEventListener('keydown', e => {
  if (e.key === 'Enter') { globus.send('go', address.value); address.blur(); }
  if (e.key === 'Escape') { address.blur(); globus.send('ready'); }
});
address.addEventListener('focus', () => address.select());

function make(tag, text, onClick) {
  const el = document.createElement(tag);
  el.textContent = text;
  el.addEventListener('click', onClick);
  return el;
}

globus.onState(state => {
  tabs.replaceChildren(...state.tabs.map(t => {
    const el = make('div', '', () => globus.send('select', t.id));
    el.className = 'tab' + (t.id === state.current ? ' on' : '');
    el.title = t.title;
    el.addEventListener('auxclick', e => { if (e.button === 1) globus.send('close', t.id); });
    el.append(make('span', (t.loading ? '⏳ ' : '') + t.title, () => {}),
      make('button', '✕', e => { e.stopPropagation(); globus.send('close', t.id); }));
    return el;
  }), make('button', '＋', () => globus.send('new')));
  if (document.activeElement !== address || state.switched) address.value = state.url;
  button('back').disabled = !state.back;
  button('forward').disabled = !state.forward;
  button('bookmark').textContent = state.bookmarked ? '★' : '☆';
});
globus.onFocusAddress(() => address.focus());
globus.send('ready');
