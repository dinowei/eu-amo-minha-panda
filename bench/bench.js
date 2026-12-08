'use strict';
/* Bench de modelos de visão: roda as SUAS fotos de teste em cada modelo e mostra o erro médio de gramas.
   1) coloque as fotos em bench/fotos/ (jpg, png ou webp; até 5 MB; fotos NÃO vão para o git)
   2) crie bench/fotos/pesos.json com o peso real do prato em gramas:  { "almoco1.jpg": 420, "lanche.png": 180 }
   3) npm run bench                         -> usa a corrente NUTRI_CHAIN_FOTO do .env
      npm run bench -- --modelos nvidia:nvidia/nemotron-nano-12b-v2-vl,gemini:MODELO
      npm run bench -- --log                -> resumo do log local de uso real (backend/logs/nutri.jsonl)
   O erro compara a SOMA das gramas que o modelo estimou com o peso real do prato. */
const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { parseCadeia, provedoresDoEnv, TIMEOUT_MS } = require('../backend/lib/cadeia');
const N = require('../backend/lib/nutricao');

const DIR = path.join(__dirname, 'fotos');
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };

function resumoLog() {
  const f = path.join(__dirname, '..', 'backend', 'logs', 'nutri.jsonl');
  if (!fs.existsSync(f)) { console.log('Sem log ainda (backend/logs/nutri.jsonl).'); return; }
  const por = {};
  for (const l of fs.readFileSync(f, 'utf8').split('\n').filter(Boolean)) {
    let r; try { r = JSON.parse(l); } catch { continue; }
    const m = por[r.modelo] = por[r.modelo] || { n: 0, ok: 0, ms: [], motivos: {} };
    m.n++; if (r.ok) { m.ok++; m.ms.push(r.ms); } else m.motivos[r.motivo] = (m.motivos[r.motivo] || 0) + 1;
  }
  console.log('\nmodelo'.padEnd(52) + 'chamadas  sucesso  latência média  falhas');
  for (const [k, m] of Object.entries(por)) {
    const lat = m.ms.length ? Math.round(m.ms.reduce((a, b) => a + b, 0) / m.ms.length) + ' ms' : '-';
    console.log(k.padEnd(52) + String(m.n).padEnd(10) + (Math.round(m.ok / m.n * 100) + '%').padEnd(8) + lat.padEnd(16) + JSON.stringify(m.motivos));
  }
}

async function chamar(prov, modelo, dataUrl) {
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const ini = Date.now();
  try {
    const r = await fetch(prov.url, {
      method: 'POST', signal: ctrl.signal,
      headers: { Authorization: `Bearer ${prov.chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: modelo, temperature: 0.2, max_tokens: 1200, stream: false,
        messages: [{ role: 'system', content: N.SISTEMA }, { role: 'user', content: [{ type: 'text', text: N.montarMensagem({ texto: '', refeicao: '', temImagem: true }) }, { type: 'image_url', image_url: { url: dataUrl } }] }]
      })
    });
    if (!r.ok) return { erro: 'http_' + r.status, ms: Date.now() - ini };
    const j = await r.json().catch(() => null);
    const obj = N.extrairJSON(j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content);
    if (!N.esquemaEstrito(obj)) return { erro: 'formato', ms: Date.now() - ini };
    const v = N.validarResposta(obj);
    return { gramas: v.itens.reduce((a, i) => a + i.quantidade_g, 0), itens: v.itens.length, ms: Date.now() - ini };
  } catch (e) { return { erro: e && e.name === 'AbortError' ? 'timeout' : 'rede', ms: Date.now() - ini }; }
  finally { clearTimeout(t); }
}

async function main() {
  if (process.argv.includes('--rotulos')) { require('./rotulos'); return; }   // modo rótulo: outro script
  if (process.argv.includes('--log')) return resumoLog();
  const pesosArq = path.join(DIR, 'pesos.json');
  if (!fs.existsSync(pesosArq)) { console.error('Crie bench/fotos/pesos.json, ex.: { "almoco1.jpg": 420 } (gramas reais do prato).'); process.exit(1); }
  const pesos = JSON.parse(fs.readFileSync(pesosArq, 'utf8'));
  const fotos = Object.keys(pesos).filter(f => MIME[path.extname(f).toLowerCase()] && fs.existsSync(path.join(DIR, f)));
  if (!fotos.length) { console.error('Nenhuma foto de pesos.json encontrada em bench/fotos/.'); process.exit(1); }

  const nvidia = { url: (process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1/chat/completions').trim(), chave: (process.env.NVIDIA_API_KEY || '').trim() };
  const provs = provedoresDoEnv(process.env, nvidia);
  const padrao = 'nvidia:' + (process.env.NVIDIA_MODEL || 'nvidia/nemotron-nano-12b-v2-vl');
  const modelos = parseCadeia(arg('--modelos') || process.env.NUTRI_CHAIN_FOTO || padrao).filter(m => provs[m.provedor] && provs[m.provedor].chave);
  if (!modelos.length) { console.error('Nenhum modelo com chave configurada no .env.'); process.exit(1); }

  console.log(`${fotos.length} foto(s) x ${modelos.length} modelo(s)\n`);
  const saida = [];
  for (const m of modelos) {
    const linhas = [];
    for (const f of fotos) {
      const buf = fs.readFileSync(path.join(DIR, f));
      if (buf.length > 5 * 1024 * 1024) { console.log(`  ${f}: acima de 5 MB, pulada`); continue; }
      const r = await chamar(provs[m.provedor], m.modelo, `data:${MIME[path.extname(f).toLowerCase()]};base64,${buf.toString('base64')}`);
      const real = Number(pesos[f]);
      linhas.push(Object.assign({ foto: f, real }, r, r.gramas !== undefined ? { erro_g: Math.abs(r.gramas - real), erro_pct: Math.abs(r.gramas - real) / real * 100 } : {}));
      const x = linhas[linhas.length - 1];
      console.log(`  ${m.id.padEnd(46)} ${f.padEnd(20)} real ${String(real).padStart(5)} g  ` + (x.erro ? `FALHOU (${x.erro})` : `modelo ${String(x.gramas).padStart(5)} g  erro ${Math.round(x.erro_g)} g (${x.erro_pct.toFixed(0)}%)  ${x.ms} ms`));
    }
    const boas = linhas.filter(l => l.erro_g !== undefined);
    saida.push({ modelo: m.id, fotos: linhas.length, ok: boas.length,
      erro_medio_g: boas.length ? boas.reduce((a, l) => a + l.erro_g, 0) / boas.length : null,
      erro_medio_pct: boas.length ? boas.reduce((a, l) => a + l.erro_pct, 0) / boas.length : null,
      latencia_ms: linhas.length ? linhas.reduce((a, l) => a + l.ms, 0) / linhas.length : null, linhas });
  }
  console.log('\n' + 'modelo'.padEnd(48) + 'ok/fotos  erro médio (g)  erro médio (%)  latência');
  for (const s of saida) console.log(s.modelo.padEnd(48) + `${s.ok}/${s.fotos}`.padEnd(10) + (s.erro_medio_g === null ? '-' : s.erro_medio_g.toFixed(0)).padEnd(15) + (s.erro_medio_pct === null ? '-' : s.erro_medio_pct.toFixed(0) + '%').padEnd(16) + Math.round(s.latencia_ms || 0) + ' ms');
  const dir = path.join(__dirname, 'resultados'); fs.mkdirSync(dir, { recursive: true });
  const arq = path.join(dir, new Date().toISOString().replace(/[:.]/g, '-') + '.json');
  fs.writeFileSync(arq, JSON.stringify(saida, null, 2));
  console.log('\nResultado salvo em ' + path.relative(process.cwd(), arq) + ' (fora do git).');
}
main().catch(e => { console.error('Erro:', e && e.message); process.exit(1); });
