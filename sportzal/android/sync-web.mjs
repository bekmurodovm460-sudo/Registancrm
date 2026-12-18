// web/sport/app → www (Capacitor webDir). Service worker APK ichida kerak emas.
import fs from 'node:fs';
import path from 'node:path';
const src = path.resolve('../../web/sport/app'), dst = path.resolve('www');
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true });
fs.rmSync(path.join(dst, 'sw.js'), { force: true });
const html = path.join(dst, 'index.html');
fs.writeFileSync(html, fs.readFileSync(html, 'utf8').replace(/<link rel="manifest"[^>]*>/, ''));
console.log('www tayyor:', fs.readdirSync(dst).join(', '));
