'use strict';
/* Gera os ícones PNG do app (sem dependências): node scripts/gerar-icones.js
   Mesmo desenho do favicon: fundo escuro, "A" em verde-limão e um ponto branco. */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const FUNDO = [15, 17, 15], LIMAO = [182, 242, 58], BRANCO = [255, 255, 255];
const dist = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};
function pixel(u, v, mascara) {           // u,v em [0,64]; devolve [r,g,b,a]
  const k = mascara ? 0.7 : 1, c = 32;    // maskable: conteúdo menor, dentro da zona segura
  const x = c + (u - c) / k, y = c + (v - c) / k;
  if (!mascara) {                         // cantos arredondados (raio 18)
    const cx = Math.min(Math.max(u, 18), 46), cy = Math.min(Math.max(v, 18), 46);
    if (Math.hypot(u - cx, v - cy) > 18) return [0, 0, 0, 0];
  }
  if (Math.hypot(x - 32, y - 38) <= 4) return [...BRANCO, 255];
  if (Math.min(dist(x, y, 18, 46, 32, 16), dist(x, y, 32, 16, 46, 46)) <= 3) return [...LIMAO, 255];
  return [...FUNDO, 255];
}
function png(n, mascara) {
  const raw = Buffer.alloc((n * 4 + 1) * n), SS = 3;
  for (let j = 0; j < n; j++) {
    raw[j * (n * 4 + 1)] = 0;
    for (let i = 0; i < n; i++) {
      const acc = [0, 0, 0, 0];
      for (let a = 0; a < SS; a++) for (let b = 0; b < SS; b++) {
        const p = pixel((i + (a + 0.5) / SS) * 64 / n, (j + (b + 0.5) / SS) * 64 / n, mascara);
        for (let q = 0; q < 3; q++) acc[q] += p[q] * p[3]; acc[3] += p[3];
      }
      const o = j * (n * 4 + 1) + 1 + i * 4, A = acc[3];
      raw[o] = A ? Math.round(acc[0] / A) : 0; raw[o + 1] = A ? Math.round(acc[1] / A) : 0; raw[o + 2] = A ? Math.round(acc[2] / A) : 0; raw[o + 3] = Math.round(A / (SS * SS));
    }
  }
  const crcT = Array.from({ length: 256 }, (_, n2) => { let c = n2; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = buf => { let c = 0xffffffff; for (const b of buf) c = crcT[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (tipo, dados) => { const t = Buffer.from(tipo), l = Buffer.alloc(4), s = Buffer.alloc(4); l.writeUInt32BE(dados.length); s.writeUInt32BE(crc(Buffer.concat([t, dados]))); return Buffer.concat([l, t, dados, s]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(n, 0); ihdr.writeUInt32BE(n, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
if (require.main === module) {
  const dir = path.join(__dirname, '..', 'frontend', 'icons');
  fs.mkdirSync(dir, { recursive: true });
  for (const [nome, n, m] of [['icon-192.png', 192, false], ['icon-512.png', 512, false], ['maskable-512.png', 512, true], ['apple-touch-180.png', 180, true]]) fs.writeFileSync(path.join(dir, nome), png(n, m));
  console.log('ícones gerados em', dir);
}
module.exports = { png };
