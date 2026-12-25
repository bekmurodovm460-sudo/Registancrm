// O'qitish misollari: qolip × qo'shimcha so'zlar. _sinf_, _parallel_, _ism_ — brain.js belgilari.
const T = {
  salom: ['salom', 'assalomu alaykum', 'assalom', 'hayrli kun', 'hayrli tong', 'qalaysan', 'yaxshimisiz', 'salom registan ai'],
  rahmat: ['rahmat', 'katta rahmat', 'raxmat sizga', 'tashakkur', 'zor rahmat', 'boldi rahmat', 'ajoyib', 'barakalla'],
  yordam: ['yordam', 'yordam ber', 'nima qila olasan', 'nimalarni bilasan', 'sen kimsan', 'qanday savol bersam boladi', 'imkoniyatlaring qanday', 'help'],
  oquvchi_soni: ['nechta oquvchi bor', 'oquvchilar soni', 'oquvchilar soni qancha', 'jami oquvchi', 'necha nafar bola oqiydi', 'bizda qancha bola bor', '_sinf_ sinfda nechta bola', '_sinf_ da necha kishi', '_parallel_ nechta oquvchi', '_sinf_ oquvchilar soni'],
  sinf_soni: ['nechta sinf bor', 'sinflar soni', 'sinflar qancha', 'qanaqa sinflar bor', 'barcha sinflar', '_parallel_ nechta sinf bor', 'jami nechta sinf', 'sinflarni sanab ber'],
  sinf_rahbari: ['_sinf_ sinf rahbari kim', '_sinf_ rahbari', '_sinf_ oqituvchisi kim', '_sinf_ ga kim dars beradi', '_sinf_ ustozi', '_sinf_ sinf rahbarining telefon raqami', 'sinf rahbari kim', '_sinf_ kimning sinfi'],
  royxat: ['_sinf_ royxati', '_sinf_ sinf oquvchilari', '_sinf_ da kimlar oqiydi', '_sinf_ bolalarini korsat', '_sinf_ royxatini chiqar', 'sinf royxati kerak', '_sinf_ dagi oquvchilar ismlari', '_sinf_ azolari kimlar'],
  oquvchi_malumoti: ['_ism_', '_ism_ qaysi sinfda', '_ism_ haqida malumot', '_ism_ telefon raqami', '_ism_ necha ball oldi', '_ism_ natijasi', '_ism_ kim', '_ism_ ni topib ber', 'oquvchi qidir _ism_', '_ism_ bali qancha'],
  top: ['top oquvchilar', 'eng yaxshi oquvchilar', 'eng yuqori ball olganlar', '_parallel_ top 3', '_sinf_ da eng zor oquvchi', 'kim birinchi orinda', 'reyting', 'golib oquvchilar', '_parallel_ eng kuchli bolalar', 'eng baland ball kimda'],
  ortacha_ball: ['ortacha ball', 'ortacha natija qancha', '_sinf_ ortacha bali', '_parallel_ ortacha ball', 'ortacha korsatkich', 'orta hisobda necha ball', '_sinf_ ning ortacha natijasi'],
  kuchli_sinf: ['eng kuchli sinf', 'qaysi sinf eng yaxshi', 'sinflar reytingi', 'eng ilgor sinf', '_parallel_ qaysi sinf kuchli', 'eng yaxshi natijali sinf qaysi', 'birinchi orindagi sinf'],
  raqamsiz: ['raqamsiz oquvchilar', 'telefoni yoqlar', 'kimning raqami yoq', '_sinf_ da raqami yoq bolalar', 'telefon raqami kiritilmaganlar', 'nechta oquvchining raqami yoq', 'raqam yigilmagan oquvchilar'],
  kassa: ['kassada qancha pul', 'kassa', 'tushum qancha', 'tolovlar soni', 'qancha chegirma berildi', 'bugungi kassa hisoboti', 'jami tushgan pul', 'kirim qancha', 'nechta tolov bolgan'],
  kidsmock: ['kids mock natijalari', 'kids mock', 'mock imtihonida nechta bola qatnashdi', 'kids mock eng yaxshilari', 'mock natijasi qanday', 'kidsmock oquvchilari soni'],
  arizalar: ['nechta ariza bor', 'bot arizalari', 'botdan nechta odam royxatdan otdi', 'yangi arizalar soni', 'mockga nechta yozildi', 'telegramdan kelgan arizalar', 'royxatdan otganlar soni'],
  nomalum: ['ob havo qanday', 'dollar kursi', 'futbol natijasi', 'sher aytib ber', 'palov qanday pishiriladi', 'musiqa qoy', 'soat necha', 'prezident kim', 'kino tavsiya qil', 'asdfgh qwerty', 'ingliz tiliga tarjima qil', 'mashina narxi', 'uy vazifamni yechib ber', 'hazil ayt']
};
const PRE = ['', 'iltimos ', 'menga ', 'ayting ', 'bizda '];
const POST = ['', ' ?', ' ayt', ' korsat', ' kerak', ' edi'];

const samples = [];
for (const [label, list] of Object.entries(T)) {
  const all = [];
  for (const t of list) for (const a of PRE) for (const b of POST) all.push([a + t + b, label]);
  // Niyatlar teng bo'lishi uchun har biridan bir xil miqdorda
  for (let i = 0; i < 300; i++) all.length && samples.push(all[i % all.length]);
}
module.exports = samples;
