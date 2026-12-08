'use strict';
/* Bench de LEITURA DE RÓTULO: compara o que cada modelo leu com o que você conferiu na embalagem.
   1) fotos de rótulos em bench/rotulos/ (jpg, png ou webp, até 5 MB; NÃO vão para o git)
   2) bench/rotulos/rotulos.json com os valores reais, só os campos que você quiser conferir:
      { "biscoito.jpg": { "porcao_g": 30, "por_porcao": { "kcal": 140, "proteina": 2, "carbo": 20, "gordura": 5 }, "por_100g": { "kcal": 467 } } }
   3) npm run bench -- --rotulos            (usa NUTRI_CHAIN_FOTO)   ou   --modelos prov:modelo,prov2:modelo2
   Mostra, por modelo: taxa de JSON inválido e o erro médio por campo. */
const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { parseCadeia, provedoresDoEnv, TIMEOUT_MS } = require('../backend/lib/cadeia');
const N = require('../backend/lib/nutricao');
const L = require('./rotulo-lib');

const DIR = path.join(__dirname, 'rotulos');
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };

async function chamar(prov, modelo, dataUrl) {
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), TIMEOUT_MS), ini = Date.now();
  try {
    const r = await fetch(prov.url, {
      method: 'POST', signal: ctrl.signal,
      headers: { Authorization: `Bearer ${prov.chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: modelo, temperature: 0.2, max_tokens: 1200, stream: false,
        messages: [{ role: 'system', content: N.SISTEMA }, { role: 'user', content: [{ type: 'text', text: N.montarMensagem({ texto: '', refeicao: '', temImagem: true, dica: 'rotulo' }) }, { type: 'image_url', image_url: { url: dataUrl } }] }] })
    });
    if (!r.ok) return { erro: 'http_' + r.status, ms: Date.now() - ini };
    const j = await r.json().catch(() => null);
    return { texto: j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content, ms: Date.now() - ini };
  } catch (e) { return { erro: e && e.name === 'AbortError' ? 'timeout' : 'rede', ms: Date.now() - ini }; }
  finally { clearTimeout(t); }
}

async function main() {
  const arq = path.join(DIR, 'rotulos.json');
  if (!fs.existsSync(arq)) { console.error('Crie bench/rotulos/rotulos.json (veja o cabeçalho de bench/rotulos.js).'); process.exit(1); }
  const reais = JSON.parse(fs.readFileSync(arq, 'utf8'));
  const fotos = Object.keys(reais).filter(f => MIME[path.extname(f).toLowerCase()] && fs.existsSync(path.join(DIR, f)));
  if (!fotos.length) { console.error('Nenhuma foto de rotulos.json encontrada em bench/rotulos/.'); process.exit(1); }
  const nvidia = { url: (process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1/chat/completions').trim(), chave: (process.env.NVIDIA_API_KEY || '').trim() };
  const provs = provedoresDoEnv(process.env, nvidia);
  const padrao = 'nvidia:' + (process.env.NVIDIA_MODEL || 'nvidia/nemotron-nano-12b-v2-vl');
  const modelos = parseCadeia(arg('--modelos') || process.env.NUTRI_CHAIN_FOTO || padrao).filter(m => provs[m.provedor] && provs[m.provedor].chave);
  if (!modelos.length) { console.error('Nenhum modelo com chave configurada no .env.'); process.exit(1); }

  console.log(`${fotos.length} rótulo(s) x ${modelos.length} modelo(s)\n`);
  const saida = [];
  for (const m of modelos) {
    const avs = [];
    for (const f of fotos) {
      const buf = fs.readFileSync(path.join(DIR, f));
      if (buf.length > 5 * 1024 * 1024) { console.log(`  ${f}: acima de 5 MB, pulada`); continue; }
      const r = await chamar(provs[m.provedor], m.modelo, `data:${MIME[path.extname(f).toLowerCase()]};base64,${buf.toString('base64')}`);
      const av = r.erro ? { json_valido: false, motivo: r.erro, campos: {} } : L.avaliarResposta(r.texto, reais[f]);
      avs.push(Object.assign({ foto: f, ms: r.ms }, av));
      console.log(`  ${m.id.padEnd(46)} ${f.padEnd(20)} ` + (av.json_valido ? 'JSON ok' : `FALHOU (${av.motivo})`));
    }
    saida.push({ modelo: m.id, ...L.resumir(avs), avaliacoes: avs });
  }
  for (const s of saida) {
    console.log(`\n${s.modelo} — JSON inválido: ${s.json_invalido}/${s.total} (${(s.taxa_json_invalido * 100).toFixed(0)}%)`);
    for (const [c, x] of Object.entries(s.campos)) console.log('  ' + c.padEnd(20) + (x.erro_medio === null ? 'não leu' : `erro médio ${x.erro_medio.toFixed(1)} (${x.erro_medio_pct.toFixed(0)}%)`) + (x.nao_leu ? `  · não leu em ${x.nao_leu}/${x.n}` : ''));
  }
  const dir = path.join(__dirname, 'resultados'); fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, 'rotulos-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json');
  fs.writeFileSync(out, JSON.stringify(saida, null, 2));
  console.log('\nResultado salvo em ' + path.relative(process.cwd(), out) + ' (fora do git).');
}
main().catch(e => { console.error('Erro:', e && e.message); process.exit(1); });
