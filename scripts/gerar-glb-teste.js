'use strict';
/* Gera um GLB de TESTE (boneco de caixas, sem textura) só para ver a tela "Corpo" funcionando.
   Uso: node scripts/gerar-glb-teste.js [saida.glb]   (padrão: backend/data/modelo3d.glb, que fica fora do git) */
const fs = require('fs');
const path = require('path');

function caixa(cx, cy, cz, sx, sy, sz) {   // 24 vértices (normais por face) + 36 índices
  const h = [sx / 2, sy / 2, sz / 2], pos = [], nor = [], idx = [];
  const faces = [[[0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]], [[0, 0, -1], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]],
    [[1, 0, 0], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]]], [[-1, 0, 0], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]]],
    [[0, 1, 0], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]], [[0, -1, 0], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]]];
  faces.forEach(([n, vs], f) => { vs.forEach(v => { pos.push(cx + v[0] * h[0], cy + v[1] * h[1], cz + v[2] * h[2]); nor.push(...n); }); const b = f * 4; idx.push(b, b + 1, b + 2, b, b + 2, b + 3); });
  return { pos, nor, idx };
}
const PARTES = [[0, 1.62, 0, .22, .26, .24], [0, 1.2, 0, .46, .62, .24], [-.34, 1.2, 0, .13, .62, .14], [.34, 1.2, 0, .13, .62, .14], [-.12, .55, 0, .17, .9, .18], [.12, .55, 0, .17, .9, .18]];

function montar() {
  const pos = [], nor = [], idx = [];
  for (const p of PARTES) { const c = caixa(...p), base = pos.length / 3; pos.push(...c.pos); nor.push(...c.nor); idx.push(...c.idx.map(i => i + base)); }
  const posB = Buffer.from(new Float32Array(pos).buffer), norB = Buffer.from(new Float32Array(nor).buffer), idxB = Buffer.from(new Uint16Array(idx).buffer);
  const pad = b => Buffer.concat([b, Buffer.alloc((4 - b.length % 4) % 4)]);
  const bin = Buffer.concat([pad(posB), pad(norB), pad(idxB)]);
  const xs = [0, 1, 2].map(k => pos.filter((_, i) => i % 3 === k));
  const json = {
    asset: { version: '2.0', generator: 'atlas-teste' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.78, 0.7, 0.66, 1], metallicFactor: 0, roughnessFactor: 0.8 } }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: posB.length, target: 34962 }, { buffer: 0, byteOffset: pad(posB).length, byteLength: norB.length, target: 34962 }, { buffer: 0, byteOffset: pad(posB).length + pad(norB).length, byteLength: idxB.length, target: 34963 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: pos.length / 3, type: 'VEC3', min: xs.map(a => Math.min(...a)), max: xs.map(a => Math.max(...a)) }, { bufferView: 1, componentType: 5126, count: nor.length / 3, type: 'VEC3' }, { bufferView: 2, componentType: 5123, count: idx.length, type: 'SCALAR' }]
  };
  let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]);
  const total = 12 + 8 + js.length + 8 + bin.length, out = Buffer.alloc(total);
  out.write('glTF', 0, 'latin1'); out.writeUInt32LE(2, 4); out.writeUInt32LE(total, 8);
  out.writeUInt32LE(js.length, 12); out.write('JSON', 16, 'latin1'); js.copy(out, 20);
  out.writeUInt32LE(bin.length, 20 + js.length); out.write('BIN\0', 24 + js.length, 'latin1'); bin.copy(out, 28 + js.length);
  return out;
}
if (require.main === module) {
  const dest = path.resolve(process.argv[2] || path.join(__dirname, '..', 'backend', 'data', 'modelo3d.glb'));
  fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, montar());
  console.log('GLB de teste salvo em ' + dest + ' (' + fs.statSync(dest).size + ' bytes)');
}
module.exports = { montar };
