'use strict';
/* Converte um CSV da tabela TACO (exportado do XLSX oficial da NEPA/Unicamp) em backend/data/taco.json.
   Uso: npm run importar-taco -- caminho/para/taco.csv
   Aceita separador ; ou , e cabeçalhos como "Descrição dos alimentos", "Energia (kcal)", "Proteína (g)",
   "Lipídeos (g)", "Carboidrato (g)", "Fibra Alimentar (g)", "Sódio (mg)". "Tr" (traço) e "NA" viram 0. */
const fs = require('fs');
const path = require('path');
const { strip } = require('../lib/taco');

function linhas(texto) {
  const sep = (texto.split('\n')[0].match(/;/g) || []).length >= (texto.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = []; let cur = [], campo = '', aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) { if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') aspas = false; else campo += c; }
    else if (c === '"') aspas = true;
    else if (c === sep) { cur.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && texto[i + 1] === '\n') i++; cur.push(campo); campo = ''; if (cur.some(x => x.trim())) rows.push(cur); cur = []; }
    else campo += c;
  }
  if (campo || cur.length) { cur.push(campo); rows.push(cur); }
  return rows;
}

const num = v => {
  const s = String(v ?? '').trim().replace(',', '.');
  if (!s || /^(tr|na|\*|-)$/i.test(s)) return 0;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

function converter(texto) {
  const rows = linhas(texto.replace(/^﻿/, ''));
  if (rows.length < 2) throw new Error('CSV vazio.');
  const cab = rows[0].map(h => strip(h));
  const col = (...nomes) => cab.findIndex(h => nomes.some(n => h.includes(n)));
  const idx = {
    nome: col('descricao', 'alimento'), kcal: col('energia', 'kcal'), proteina: col('proteina'),
    gordura: col('lipideo', 'gordura'), carbo: col('carboidrato'), fibra: col('fibra'), sodio: col('sodio')
  };
  for (const k of ['nome', 'kcal', 'proteina', 'gordura', 'carbo']) if (idx[k] < 0) throw new Error('Coluna não encontrada: ' + k);
  const out = [];
  for (const r of rows.slice(1)) {
    const nome = (r[idx.nome] || '').trim();
    if (!nome || !(num(r[idx.kcal]) > 0 || num(r[idx.carbo]) > 0 || num(r[idx.proteina]) > 0 || num(r[idx.gordura]) > 0)) continue;
    out.push({
      nome, kcal: Math.round(num(r[idx.kcal])), proteina: num(r[idx.proteina]), carbo: num(r[idx.carbo]), gordura: num(r[idx.gordura]),
      fibra: idx.fibra >= 0 ? num(r[idx.fibra]) : 0, sodio: idx.sodio >= 0 ? num(r[idx.sodio]) : 0
    });
  }
  return out;
}

if (require.main === module) {
  const arq = process.argv[2];
  if (!arq) { console.error('Uso: npm run importar-taco -- arquivo.csv'); process.exit(1); }
  const lista = converter(fs.readFileSync(arq, 'utf8'));
  const destino = path.join(__dirname, '..', 'data', 'taco.json');
  fs.writeFileSync(destino, JSON.stringify(lista, null, 1));
  console.log(`${lista.length} alimentos gravados em ${destino}`);
}

module.exports = { converter };
