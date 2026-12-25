// Registan AI modelini noldan o'qitish:  node ai/train.js
const fs = require('fs');
const path = require('path');
const M = require('../web/ai/model.js');
const samples = require('./data.js');
const tests = require('./test-questions.js');

const t0 = Date.now();
const net = M.train(samples);
const out = path.join(__dirname, '../web/ai/weights.json');
fs.writeFileSync(out, M.serialize(net));

const saved = JSON.parse(fs.readFileSync(out, 'utf8'));
const wrong = tests.map(([q, want]) => [q, want, M.predict(saved, q)]).filter(([, want, r]) => (r.score < 0.5 ? 'nomalum' : r.label) !== want);
console.log(`misollar: ${samples.length}, niyatlar: ${net.labels.length}, vaqt: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
console.log(`hajm: ${(fs.statSync(out).size / 1024).toFixed(0)} KB`);
console.log(`sinov: ${tests.length - wrong.length}/${tests.length}`);
for (const [q, want, r] of wrong) console.log(`  xato: "${q}" kutilgan=${want} chiqdi=${r.label} (${r.score.toFixed(2)})`);
