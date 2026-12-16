// =========================================================
// 🖼 Rasmli savollar: javobi rasm bilan ko'rsatsa bo'ladigan savollar 4 ta rasm-variantga aylanadi.
// Rasmlar ilovada canvas'ga chiziladi (matn emas — AI kengaytmalari o'qiy olmaydi).
// [kalit, nomi, turkum, kalit so'zlar (o'zak)]
// =========================================================
type Pic = [string, string, string, string[]];
export const PICS: Pic[] = [
  // 🐾 hayvonlar
  ['horse', 'Ot', 'animal', ['ot', 'otga', 'otni', 'oti', 'otlar', 'tulpor', 'arg\'umoq', 'toy']], ['dog', 'It', 'animal', ['it', 'itni', 'iti', 'itga', 'kuchuk']],
  ['cat', 'Mushuk', 'animal', ['mushuk']], ['lion', 'Sher', 'animal', ['sher', 'arslon']], ['elephant', 'Fil', 'animal', ['fil', 'fillar', 'filni', 'fili']],
  ['camel', 'Tuya', 'animal', ['tuya', 'karvon']], ['cow', 'Sigir', 'animal', ['sigir', 'buzoq', 'ho\'kiz']], ['sheep', 'Qo\'y', 'animal', ['qo\'y', 'qo\'ylar', 'qo\'zi', 'qo\'chqor']],
  ['wolf', 'Bo\'ri', 'animal', ['bo\'ri', 'bo\'rilar']], ['fox', 'Tulki', 'animal', ['tulki']], ['rooster', 'Xo\'roz', 'animal', ['xo\'roz', 'tovuq']],
  ['dove', 'Kaptar', 'animal', ['kaptar', 'kabutar']], ['eagle', 'Burgut', 'animal', ['burgut', 'lochin', 'qarchig\'ay']], ['fish', 'Baliq', 'animal', ['baliq']],
  ['snake', 'Ilon', 'animal', ['ilon', 'ajdar', 'ajdaho']], ['bear', 'Ayiq', 'animal', ['ayiq']], ['rabbit', 'Quyon', 'animal', ['quyon']], ['goat', 'Echki', 'animal', ['echki', 'taka']],
  ['mouse', 'Sichqon', 'animal', ['sichqon', 'kalamush']], ['tiger', 'Yo\'lbars', 'animal', ['yo\'lbars', 'qoplon', 'qoploni', 'bars']], ['bird', 'Qush', 'animal', ['qush', 'bulbul', 'qaldirg\'och', 'chumchuq']],
  ['owl', 'Boyqush', 'animal', ['boyqush', 'boyo\'g\'li']], ['monkey', 'Maymun', 'animal', ['maymun']], ['bee', 'Ari', 'animal', ['ari', 'asalari']],
  // 🌿 tabiat
  ['sun', 'Quyosh', 'nature', ['quyosh', 'oftob']], ['moon', 'Oy (osmonda)', 'nature', ['hilol', 'to\'lin']], ['star', 'Yulduz', 'nature', ['yulduz', 'yulduzlar']],
  ['mountain', 'Tog\'', 'nature', ['tog\'', 'tog\'lar', 'cho\'qqi']], ['river', 'Daryo', 'nature', ['daryo', 'soy', 'ariq']], ['sea', 'Dengiz', 'nature', ['dengiz', 'okean', 'to\'lqin']],
  ['tree', 'Daraxt', 'nature', ['daraxt', 'chinor', 'tol', 'terak']], ['rose', 'Atirgul', 'nature', ['gul', 'atirgul', 'gullar']], ['tulip', 'Lola', 'nature', ['lola', 'boychechak']],
  ['snow', 'Qor', 'nature', ['qor', 'muz', 'qish']], ['fire', 'Olov', 'nature', ['olov', 'gulxan', 'alanga', 'yong\'in']], ['rock', 'Tosh', 'nature', ['tosh', 'qoya', 'xarsang', 'xarsangtosh']],
  ['rain', 'Yomg\'ir', 'nature', ['yomg\'ir', 'jala']], ['cloud', 'Bulut', 'nature', ['bulut']], ['wind', 'Shamol', 'nature', ['shamol', 'bo\'ron', 'dovul']],
  ['lightning', 'Chaqmoq', 'nature', ['chaqmoq', 'yashin']], ['desert', 'Cho\'l', 'nature', ['cho\'l', 'sahro', 'qum']], ['forest', 'O\'rmon', 'nature', ['o\'rmon', 'archa', 'archali']],
  // 🧰 buyumlar
  ['book', 'Kitob', 'object', ['kitob', 'kitobni', 'kitobi']], ['pencil', 'Qalam', 'object', ['qalam']], ['clock', 'Soat', 'object', ['soat']], ['key', 'Kalit', 'object', ['kalit']],
  ['ring', 'Uzuk', 'object', ['uzuk', 'olmos', 'javohir']], ['crown', 'Toj', 'object', ['toj', 'taxt']], ['coin', 'Oltin tanga', 'object', ['oltin', 'tanga', 'tilla', 'dinor', 'zar']],
  ['money', 'Pul', 'object', ['pul', 'xazina', 'boylik']], ['sword', 'Qilich', 'object', ['qilich', 'shamshir', 'xanjar']], ['bow', 'Kamon', 'object', ['kamon', 'o\'q-yoy', 'yoy']],
  ['shield', 'Qalqon', 'object', ['qalqon', 'sovut']], ['drum', 'Nog\'ora', 'object', ['nog\'ora', 'doira', 'karnay']], ['lute', 'Dutor', 'object', ['dutor', 'rubob', 'tanbur', 'do\'mbira']],
  ['letter', 'Xat', 'object', ['xat', 'maktub', 'noma']], ['lamp', 'Chiroq', 'object', ['chiroq', 'shamchiroq', 'mash\'al']], ['candle', 'Sham', 'object', ['sham']],
  ['ship', 'Kema', 'object', ['kema', 'qayiq', 'kemada']], ['plane', 'Samolyot', 'object', ['samolyot', 'aeroplan']], ['phone', 'Telefon', 'object', ['telefon']],
  ['flag', 'Bayroq', 'object', ['bayroq', 'tug\'']], ['pill', 'Dori', 'object', ['dori', 'malham']], ['axe', 'Bolta', 'object', ['bolta', 'tesha']], ['chain', 'Zanjir', 'object', ['zanjir', 'kishan']],
  ['bell', 'Qo\'ng\'iroq', 'object', ['qo\'ng\'iroq', 'jom']], ['mirror', 'Ko\'zgu', 'object', ['ko\'zgu', 'oyna']], ['train', 'Poyezd', 'object', ['poyezd', 'vagon']], ['car', 'Mashina', 'object', ['mashina', 'avtomobil']],
  ['bicycle', 'Velosiped', 'object', ['velosiped']], ['newspaper', 'Gazeta', 'object', ['gazeta', 'jurnal']], ['scroll', 'Qo\'lyozma', 'object', ['qo\'lyozma', 'farmon', 'yorliq']],
  ['salt', 'Tuz', 'object', ['tuz']], ['poison', 'Zahar', 'object', ['zahar']], ['ghost', 'Arvoh', 'object', ['arvoh', 'jin', 'ajina']], ['tent', 'Chodir', 'object', ['chodir', 'o\'tov', 'o\'tog\'']],
  ['camera', 'Fotoapparat', 'object', ['fotoapparat', 'surat']], ['printer', 'Printer', 'object', ['printer']], ['gift', 'Sovg\'a', 'object', ['sovg\'a', 'tuhfa', 'hadya']],
  // 🍎 taomlar
  ['bread', 'Non', 'food', ['non', 'patir', 'lochira']], ['apple', 'Olma', 'food', ['olma']], ['grapes', 'Uzum', 'food', ['uzum']], ['melon', 'Qovun', 'food', ['qovun']],
  ['watermelon', 'Tarvuz', 'food', ['tarvuz']], ['orange', 'Apelsin', 'food', ['apelsin', 'mandarin']], ['pear', 'Nok', 'food', ['nok']], ['peach', 'Shaftoli', 'food', ['shaftoli', 'o\'rik']],
  ['wheat', 'Bug\'doy', 'food', ['bug\'doy', 'don', 'arpa', 'g\'alla']], ['tea', 'Choy', 'food', ['choy', 'choynak', 'piyola']], ['milk', 'Sut', 'food', ['sut', 'qatiq']],
  ['honey', 'Asal', 'food', ['asal', 'bol']], ['egg', 'Tuxum', 'food', ['tuxum']], ['meat', 'Go\'sht', 'food', ['go\'sht', 'kabob']], ['rice', 'Guruch', 'food', ['guruch', 'osh', 'palov']],
  // 🏛 joylar
  ['castle', 'Saroy', 'place', ['saroy', 'saroyi', 'saroyda', 'saroyga', 'qal\'a', 'qo\'rg\'on', 'qasr']], ['mosque', 'Masjid', 'place', ['masjid', 'madrasa', 'maqbara']],
  ['school', 'Maktab', 'place', ['maktab', 'maktabda', 'maktabga']], ['house', 'Uy', 'place', ['uy', 'uyi', 'uyga', 'uyda', 'hovli', 'kulba']], ['bridge', 'Ko\'prik', 'place', ['ko\'prik']],
  ['hospital', 'Kasalxona', 'place', ['kasalxona', 'shifoxona']], ['village', 'Qishloq', 'place', ['qishloq', 'ovul']], ['city', 'Shahar', 'place', ['shahar', 'shaharga', 'shaharda']],
  ['bank', 'Bank', 'place', ['bank', 'bankda']], ['market', 'Bozor', 'place', ['bozor', 'do\'kon', 'rasta']], ['prison', 'Zindon', 'place', ['zindon', 'qamoq', 'qamoqxona', 'turma']],
  // 🫀 tana
  ['leg', 'Oyoq', 'body', ['oyoq', 'oyog\'i', 'oyog\'ini', 'oyoqlari']], ['hand', 'Qo\'l', 'body', ['qo\'l', 'qo\'li', 'qo\'lini', 'barmoq']], ['eye', 'Ko\'z', 'body', ['ko\'z', 'ko\'zi', 'ko\'zini', 'ko\'zlari']],
  ['heart', 'Yurak', 'body', ['yurak', 'qalb', 'yuragi']], ['tooth', 'Tish', 'body', ['tish']], ['ear', 'Quloq', 'body', ['quloq', 'qulog\'i']], ['nose', 'Burun', 'body', ['burun', 'burni']],
  // 🧑 odamlar
  ['king', 'Podsho', 'person', ['podsho', 'podshoh', 'shoh', 'sulton', 'amir', 'hukmdor', 'xoqon']], ['queen', 'Malika', 'person', ['malika', 'malikasi', 'xonim', 'bekach']],
  ['soldier', 'Askar', 'person', ['askar', 'sarboz', 'navkar', 'jangchi', 'lashkar']], ['farmer', 'Dehqon', 'person', ['dehqon', 'bog\'bon']], ['doctor', 'Tabib', 'person', ['tabib', 'doktor', 'shifokor', 'vrach']],
  ['teacher', 'Muallim', 'person', ['muallim', 'ustoz', 'o\'qituvchi', 'domla', 'mudarris']], ['oldman', 'Chol', 'person', ['chol', 'bobo', 'oqsoqol', 'otaxon']], ['oldwoman', 'Kampir', 'person', ['kampir', 'momo', 'buvi', 'enaga']],
  ['child', 'Bola', 'person', ['bola', 'go\'dak', 'chaqaloq', 'o\'g\'il']], ['girl', 'Qiz', 'person', ['qiz', 'qizi', 'qizcha']], ['cook', 'Oshpaz', 'person', ['oshpaz', 'qassob']],
  ['judge', 'Sudya', 'person', ['sudya', 'qozi', 'advokat']], ['police', 'Militsioner', 'person', ['militsioner', 'politsiyachi', 'mirshab', 'soqchi']], ['scientist', 'Olim', 'person', ['olim', 'alkimyogar', 'munajjim']],
  ['artist', 'Rassom', 'person', ['rassom', 'musavvir']], ['writer', 'Yozuvchi', 'person', ['yozuvchi', 'shoir', 'muallif', 'kotib', 'mirzo']], ['dervish', 'Darvish', 'person', ['darvish', 'qalandar', 'devona']],
  ['merchant', 'Savdogar', 'person', ['savdogar', 'boy', 'baqqol', 'sotuvchi']], ['hunter', 'Ovchi', 'person', ['ovchi', 'mergan']], ['pilot', 'Uchuvchi', 'person', ['uchuvchi', 'aviamexanik', 'mexanik']],
  ['angel', 'Farishta', 'person', ['farishta', 'malak']], ['devil', 'Shayton', 'person', ['shayton', 'iblis', 'dev']],
];

const norm = (s: string) => String(s || '').toLowerCase().replace(/[ʻʼ’‘`´]/g, '\'').replace(/[«»"“”().,!?;:—–-]/g, ' ').replace(/\s+/g, ' ').trim();
const BY_WORD = new Map<string, Pic>();
PICS.forEach(p => p[3].forEach(w => BY_WORD.set(norm(w), p)));

/** Javob matnidan rasm topish: qisqa (≤3 so'z), raqamsiz, so'zlardan biri lug'atda bo'lsa. */
export function picFor(ans: string): Pic | null {
  const a = norm(ans);
  if (!a || /\d/.test(a)) return null;
  const words = a.split(' ');
  if (words.length > 3) return null;
  for (const w of [...words].reverse()) { const p = BY_WORD.get(w); if (p) return p; } // asosiy so'z — oxirida
  return null;
}
const shuffle = <T,>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

/** Urinish savollaridan mosini rasmli savolga aylantirish (variantlar — rasm, nomi esa xatolar ro'yxati uchun). */
export function picturize(qset: any[], share = 0.7) {
  return qset.map(q => {
    const right = q.t === 1 ? q.ans : q.o?.[q.a];
    const p = picFor(right || '');
    if (!p || Math.random() > share) return q;
    const same = shuffle(PICS.filter(x => x[2] === p[2] && x[0] !== p[0]));
    const others = shuffle(PICS.filter(x => x[2] !== p[2]));
    const opts = shuffle([p, ...[...same, ...others].slice(0, 3)]);
    const { t: _t, ans: _a, ...rest } = q;
    return { ...rest, o: opts.map(x => x[1]), pk: opts.map(x => x[0]), a: opts.indexOf(p), src: right };
  });
}
/** CRM uchun: savollar bazasidan nechtasi rasmli bo'la oladi. */
export const picCount = (bank: any[]) => bank.filter(x => picFor(x?.ans || '')).length;
