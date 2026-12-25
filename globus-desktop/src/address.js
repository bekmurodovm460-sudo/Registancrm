// Manzil satridagi matn: tayyor havola, sayt nomi yoki Google qidiruvi (Android'dagi Address.java bilan bir xil).
const HOST = /^(localhost|(\d{1,3}\.){3}\d{1,3}|([\p{L}\p{N}-]+\.)+\p{L}{2,})(:\d{1,5})?([/?#].*)?$/iu;

function resolve(input) {
  const text = String(input).trim();
  if (!text) return null;
  if (/^https?:\/\//i.test(text)) return text;
  if (!text.includes(' ') && HOST.test(text)) return 'https://' + text;
  return 'https://www.google.com/search?q=' + encodeURIComponent(text);
}

module.exports = { resolve };
