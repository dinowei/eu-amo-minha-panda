'use strict';
/* Otimiza o GLB do corpo (exportado do Tripo etc.) para poucos MB:
   malha com meshopt, texturas em WebP redimensionadas, remoção do que não é usado.
   Uso:  npm run otimizar-modelo -- caminho/modelo.glb [--saida backend/data/modelo3d.glb] [--textura 1024]
   Usa o gltf-transform via npx (não vira dependência do app; baixa na 1ª vez). */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

function args(argv) {
  const o = { entrada: null, saida: path.join(__dirname, '..', 'backend', 'data', 'modelo3d.glb'), textura: 1024 };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--saida') o.saida = argv[++i];
    else if (argv[i] === '--textura') o.textura = Number(argv[++i]);
    else if (!o.entrada && !argv[i].startsWith('--')) o.entrada = argv[i];
  }
  return o;
}
const mb = n => (n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB').replace('.', ',');

function main() {
  const o = args(process.argv.slice(2));
  if (!o.entrada || !/\.glb$/i.test(o.entrada) || !fs.existsSync(o.entrada)) { console.error('Informe um arquivo .glb existente.\n  npm run otimizar-modelo -- caminho/modelo.glb'); process.exit(1); }
  if (!Number.isFinite(o.textura) || o.textura < 128 || o.textura > 4096) { console.error('--textura deve ficar entre 128 e 4096.'); process.exit(1); }
  const antes = fs.statSync(o.entrada).size;
  fs.mkdirSync(path.dirname(path.resolve(o.saida)), { recursive: true });
  const tmp = path.resolve(o.saida) + '.tmp.glb';
  console.log(`Otimizando ${o.entrada} (${mb(antes)})… a 1ª vez baixa o gltf-transform.`);
  const q = s => '"' + String(s).replace(/"/g, '') + '"';   // sem shell:true com array (aviso de segurança do Node); caminhos entre aspas
  const cmd = ['npx --yes @gltf-transform/cli optimize', q(o.entrada), q(tmp), '--compress meshopt --texture-compress webp --texture-size', String(o.textura)].join(' ');
  const r = spawnSync(cmd, { stdio: 'inherit', shell: true });
  if (r.status !== 0 || !fs.existsSync(tmp)) { console.error('Falhou ao otimizar. Confira se o arquivo é um GLB válido.'); try { fs.unlinkSync(tmp); } catch {} process.exit(1); }
  fs.renameSync(tmp, path.resolve(o.saida));
  const depois = fs.statSync(o.saida).size;
  console.log(`\nAntes:  ${mb(antes)}\nDepois: ${mb(depois)}  (${Math.round((1 - depois / antes) * 100)}% menor)\nSalvo em ${o.saida}`);
  if (depois > 8 * 1048576) console.log('Ainda passa de 8 MB: tente --textura 512 ou simplifique a malha no Tripo.');
}
if (require.main === module) main();
module.exports = { args };
