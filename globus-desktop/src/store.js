// Xatcho'plar va tarix: foydalanuvchi papkasidagi bitta JSON fayl.
const fs = require('fs');

module.exports = function createStore(file) {
  let data = { bookmarks: [], history: [] };
  try { data = { ...data, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { /* birinchi ishga tushirish */ }
  let timer = null;
  const flush = () => {
    clearTimeout(timer);
    timer = null;
    try { fs.writeFileSync(file, JSON.stringify(data)); } catch (e) { console.error(e.message); }
  };
  const save = () => { timer ||= setTimeout(flush, 500); };
  return {
    flush,
    list: key => data[key],
    has: (key, url) => data[key].some(x => x.url === url),
    prepend(key, title, url, limit) {
      data[key] = [{ title: title || url, url }, ...data[key].filter(x => x.url !== url)].slice(0, limit);
      save();
    },
    remove(key, url) { data[key] = data[key].filter(x => x.url !== url); save(); },
    clear(key) { data[key] = []; save(); },
  };
};
