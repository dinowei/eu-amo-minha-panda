'use strict';
/* Parte pura do bench de rótulos (testável sem rede): compara a leitura do modelo com os valores
   que VOCÊ conferiu na embalagem. Só os campos presentes em rotulos.json entram na conta. */
const N = require('../backend/lib/nutricao');
const Rot = require('../shared/rotulo');

const CAMPOS = ['kcal', 'proteina', 'carbo', 'acucares', 'gordura', 'fibra', 'sodio'];

/* esperado: { porcao_g?, por_porcao?: {kcal...}, por_100g?: {kcal...} } */
function listaEsperada(esp) {
  const out = [];
  if (esp && Number.isFinite(Number(esp.porcao_g))) out.push(['porcao_g', Number(esp.porcao_g)]);
  for (const grupo of ['por_porcao', 'por_100g'])
    for (const c of CAMPOS) if (esp && esp[grupo] && Number.isFinite(Number(esp[grupo][c]))) out.push([grupo + '.' + c, Number(esp[grupo][c])]);
  return out;
}
const pegar = (o, caminho) => caminho.split('.').reduce((a, k) => (a === null || a === undefined ? a : a[k]), o);

/* texto bruto devolvido pelo modelo -> { json_valido, motivo?, campos: { caminho: {esperado, lido, erro, erro_pct} } } */
function avaliarResposta(textoBruto, esperado) {
  const obj = N.extrairJSON(textoBruto);
  if (!obj || N.modoDe(obj) !== 'rotulo') return { json_valido: false, motivo: obj ? 'modo' : 'json', campos: {} };
  const l = Rot.lerRotulo(obj.rotulo);
  if (!l.ok) return { json_valido: false, motivo: 'formato', campos: {} };
  const lido = l.rotulo, campos = {};
  for (const [caminho, esp] of listaEsperada(esperado)) {
    const v = pegar(lido, caminho);
    if (v === null || v === undefined || !Number.isFinite(Number(v))) { campos[caminho] = { esperado: esp, lido: null, erro: null, erro_pct: null }; continue; }
    const erro = Math.abs(Number(v) - esp);
    campos[caminho] = { esperado: esp, lido: Number(v), erro, erro_pct: esp ? erro / esp * 100 : (erro === 0 ? 0 : 100) };
  }
  return { json_valido: true, campos };
}

/* várias avaliações de um modelo -> taxa de JSON inválido e erro médio por campo */
function resumir(avaliacoes) {
  const n = avaliacoes.length, validas = avaliacoes.filter(a => a.json_valido);
  const porCampo = {};
  for (const a of validas) for (const [c, x] of Object.entries(a.campos)) {
    const p = porCampo[c] = porCampo[c] || { n: 0, lidos: 0, soma_erro: 0, soma_pct: 0 };
    p.n++; if (x.erro !== null) { p.lidos++; p.soma_erro += x.erro; p.soma_pct += x.erro_pct; }
  }
  const campos = {};
  for (const [c, p] of Object.entries(porCampo)) campos[c] = { n: p.n, nao_leu: p.n - p.lidos, erro_medio: p.lidos ? p.soma_erro / p.lidos : null, erro_medio_pct: p.lidos ? p.soma_pct / p.lidos : null };
  return { total: n, json_invalido: n - validas.length, taxa_json_invalido: n ? (n - validas.length) / n : 0, campos };
}

module.exports = { CAMPOS, listaEsperada, avaliarResposta, resumir };
