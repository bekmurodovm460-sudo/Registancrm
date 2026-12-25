// Registan AI: noldan yozilgan kichik neyron tarmoq (kutubxonasiz).
// Kirish: so'z va harf uchliklari (hash) -> yashirin qatlam (tanh) -> softmax (niyat).
(function (g) {
  const DIM = 1024, HIDDEN = 48;

  // O'zbekcha matnni bir xil ko'rinishga keltirish (o‘ / o' / oʻ -> o)
  const normalize = s => String(s || '').toLowerCase()
    .replace(/[‘’ʻʼ`´']/g, '')
    .replace(/[^a-z0-9а-яё_]+/g, ' ')
    .trim();

  function hash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0) % DIM;
  }

  // Siyrak vektor: [indeks, qiymat] ro'yxati
  function features(text) {
    const m = new Map();
    const add = k => { const i = hash(k); m.set(i, (m.get(i) || 0) + 1); };
    for (const w of normalize(text).split(' ').filter(Boolean)) {
      add('w:' + w);
      const p = `^${w}$`;
      for (let i = 0; i + 3 <= p.length; i++) add('g:' + p.slice(i, i + 3));
    }
    const norm = Math.hypot(...m.values()) || 1;
    return [...m].map(([i, v]) => [i, v / norm]);
  }

  function forward(net, x) {
    const h = new Float32Array(HIDDEN);
    for (let j = 0; j < HIDDEN; j++) h[j] = net.b1[j];
    for (const [i, v] of x) for (let j = 0; j < HIDDEN; j++) h[j] += net.w1[i * HIDDEN + j] * v;
    for (let j = 0; j < HIDDEN; j++) h[j] = Math.tanh(h[j]);
    const n = net.labels.length, z = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      let s = net.b2[k];
      for (let j = 0; j < HIDDEN; j++) s += net.w2[k * HIDDEN + j] * h[j];
      z[k] = s;
    }
    const max = Math.max(...z);
    let sum = 0;
    for (let k = 0; k < n; k++) { z[k] = Math.exp(z[k] - max); sum += z[k]; }
    for (let k = 0; k < n; k++) z[k] /= sum;
    return { h, p: z };
  }

  // Takrorlanadigan tasodifiy sonlar (har safar bir xil model chiqadi)
  function rng(seed) {
    return () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // samples: [[matn, niyat], ...]
  function train(samples, { epochs = 40, lr = 0.3, seed = 7 } = {}) {
    const rand = rng(seed);
    const labels = [...new Set(samples.map(s => s[1]))];
    const init = (n, a) => Float32Array.from({ length: n }, () => (rand() * 2 - 1) * a);
    const net = {
      labels, w1: init(DIM * HIDDEN, 0.1), b1: new Float32Array(HIDDEN),
      w2: init(labels.length * HIDDEN, 0.2), b2: new Float32Array(labels.length)
    };
    const data = samples.map(([t, l]) => [features(t), labels.indexOf(l)]);
    for (let e = 0; e < epochs; e++) {
      for (let i = data.length - 1; i > 0; i--) { const j = (rand() * (i + 1)) | 0; [data[i], data[j]] = [data[j], data[i]]; }
      const rate = lr / (1 + e * 0.05);
      for (const [x, y] of data) {
        const { h, p } = forward(net, x);
        const dh = new Float32Array(HIDDEN);
        for (let k = 0; k < labels.length; k++) {
          const d = p[k] - (k === y ? 1 : 0);
          for (let j = 0; j < HIDDEN; j++) {
            dh[j] += d * net.w2[k * HIDDEN + j];
            net.w2[k * HIDDEN + j] -= rate * d * h[j];
          }
          net.b2[k] -= rate * d;
        }
        for (let j = 0; j < HIDDEN; j++) dh[j] *= 1 - h[j] * h[j];
        for (const [i, v] of x) for (let j = 0; j < HIDDEN; j++) net.w1[i * HIDDEN + j] -= rate * dh[j] * v;
        for (let j = 0; j < HIDDEN; j++) net.b1[j] -= rate * dh[j];
      }
    }
    return net;
  }

  const round = a => Array.from(a, v => Math.round(v * 1e4) / 1e4);
  const serialize = net => JSON.stringify({ labels: net.labels, w1: round(net.w1), b1: round(net.b1), w2: round(net.w2), b2: round(net.b2) });

  function predict(net, text) {
    const x = features(text);
    if (!x.length) return { label: 'nomalum', score: 0 };
    const { p } = forward(net, x);
    let best = 0;
    for (let k = 1; k < p.length; k++) if (p[k] > p[best]) best = k;
    return { label: net.labels[best], score: p[best] };
  }

  const api = { normalize, features, train, serialize, predict };
  if (typeof module !== 'undefined') module.exports = api; else g.RegistanModel = api;
})(typeof window !== 'undefined' ? window : globalThis);
