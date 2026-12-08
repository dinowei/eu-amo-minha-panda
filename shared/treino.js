'use strict';
/* ATLAS — treino: músculos por exercício, volume semanal, dupla progressão, sugestão de modelo,
   comparação entre sessões e calendário. Módulo puro (window.AtlasTreino / require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AtlasTreino = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const DIA = 86400000;
  const ts = iso => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const addDias = (iso, n) => new Date(ts(iso) + n * DIA).toISOString().slice(0, 10);
  const r1 = n => Math.round(n * 10) / 10;
  const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

  /* ---------- músculos por exercício (principal = 1, secundário = 0,5) ---------- */
  const SPEC = {
    'supino reto': 'peito,triceps:.5,ombros:.5', 'supino inclinado com halteres': 'peito,ombros:.5,triceps:.5', 'supino fechado': 'triceps,peito:.5,ombros:.5',
    'desenvolvimento com halteres': 'ombros,triceps:.5', 'elevacao lateral': 'ombros', 'triceps corda': 'triceps', 'triceps testa': 'triceps', 'triceps frances': 'triceps',
    'mergulho': 'triceps,peito:.5,ombros:.5', 'puxada frontal': 'costas,biceps:.5', 'remada curvada': 'costas,biceps:.5,trapezio:.5', 'remada sentada': 'costas,biceps:.5,trapezio:.5',
    'crucifixo inverso': 'ombros,trapezio:.5', 'face pull': 'ombros,trapezio:.5', 'rosca direta': 'biceps,antebraco:.5', 'rosca martelo': 'biceps,antebraco:.5',
    'rosca inclinada': 'biceps', 'rosca concentrada': 'biceps', 'rosca scott': 'biceps', 'agachamento livre': 'quadriceps,gluteos:.5,posterior:.5', 'leg press': 'quadriceps,gluteos:.5',
    'cadeira extensora': 'quadriceps', 'mesa flexora': 'posterior', 'elevacao pelvica': 'gluteos,posterior:.5', 'panturrilha em pe': 'panturrilha',
    'levantamento terra romeno': 'posterior,gluteos:.5,costas:.5', 'afundo': 'quadriceps,gluteos:.5', 'prancha': 'abdomen'
  };
  const KEYWORDS = [
    [/supino|crucifixo|peck|flexao/, 'peito'], [/remada|puxada|barra fixa|pulldown/, 'costas'], [/desenvolvimento|elevacao lateral|elevacao frontal|ombro/, 'ombros'],
    [/rosca/, 'biceps'], [/triceps|mergulho|paralela/, 'triceps'], [/agachamento|leg press|extensora|afundo|passada|avanco|hack/, 'quadriceps'],
    [/flexora|stiff|terra/, 'posterior'], [/pelvica|gluteo|coice/, 'gluteos'], [/panturrilha|gemeos/, 'panturrilha'], [/abdominal|prancha|abdomen|infra/, 'abdomen'], [/encolhimento|trapezio/, 'trapezio']
  ];
  const parseSpec = s => { const o = {}; for (const p of s.split(',')) { const [m, w] = p.split(':'); o[m] = w ? Number(w) : 1; } return o; };
  function musculosDe(nome) {
    const n = norm(nome);
    if (SPEC[n]) return parseSpec(SPEC[n]);
    for (const [re, m] of KEYWORDS) if (re.test(n)) return { [m]: 1 };
    return {};
  }

  /* séries da semana por músculo: lista = [{ nome, series }] */
  function seriesPorMusculo(lista) {
    const out = {};
    for (const x of Array.isArray(lista) ? lista : []) {
      const n = Number(x && x.series); if (!(n > 0)) continue;
      for (const [m, w] of Object.entries(musculosDe(x.nome))) out[m] = r1((out[m] || 0) + n * w);
    }
    return out;
  }
  /* 0 = nada, 1..4 = pouco → muito (referência: ~10 séries/semana por músculo é um bom volume) */
  const nivelVolume = s => (!(s > 0) ? 0 : s < 4 ? 1 : s < 8 ? 2 : s < 12 ? 3 : 4);

  /* ---------- dupla progressão ---------- */
  function faixaReps(txt) {
    const m = /^\s*(\d{1,3})(?:\s*[–-]\s*(\d{1,3}))?\s*$/.exec(String(txt));
    if (!m) return null;
    const min = Number(m[1]), max = m[2] ? Number(m[2]) : min;
    return min > 0 && max >= min ? { min, max } : null;
  }
  /* sessoes: da mais antiga à mais recente; cada uma { series:[{ carga, reps }] } só com séries feitas.
     Devolve SEMPRE uma sugestão editável: { acao, carga, reps, motivo, carga_manter? }. */
  function sugerirProgressao({ faixa, sessoes, incremento = 2.5 }) {
    if (!faixa || !Array.isArray(sessoes) || !sessoes.length) return null;
    const feitas = s => (s.series || []).filter(z => Number.isFinite(z.reps) && z.reps > 0);
    const ult = sessoes.at(-1), us = feitas(ult);
    if (!us.length) return null;
    const cargaDe = s => Math.max(0, ...feitas(s).map(z => Number(z.carga) || 0));
    const carga = cargaDe(ult), inc = incremento > 0 ? incremento : 2.5;
    const bateu = us.every(z => z.reps >= faixa.max);
    const falhou = s => { const f = feitas(s); return f.length > 0 && f.some(z => z.reps < faixa.min); };
    if (bateu) return { acao: 'aumentar', carga: r1(carga + inc), reps: faixa.min, motivo: `Você fez ${faixa.max} repetições (o máximo da faixa) em todas as séries com ${carga} kg. Sugestão: +${inc} kg e voltar para ${faixa.min} repetições.` };
    const prev = sessoes.length >= 2 ? sessoes.at(-2) : null;
    if (prev && falhou(ult) && falhou(prev) && Math.abs(cargaDe(prev) - carga) < 0.01)
      return { acao: 'reduzir', carga: carga, carga_reduzir: r1(Math.max(0, carga - inc)), reps: faixa.min, motivo: `Ficou abaixo de ${faixa.min} repetições em duas sessões seguidas com ${carga} kg. Sugestão: manter ${carga} kg ou reduzir para ${r1(Math.max(0, carga - inc))} kg.` };
    return { acao: 'manter', carga, reps: Math.min(faixa.max, Math.max(faixa.min, Math.min(...us.map(z => z.reps)) + 1)), motivo: `Continue com ${carga} kg até completar ${faixa.max} repetições em todas as séries.` };
  }

  /* ---------- sugestão de modelo da biblioteca ---------- */
  const BRACO = ['biceps', 'triceps', 'antebraco', 'ombros'], PERNA = ['quadriceps', 'posterior', 'gluteos', 'panturrilha'];
  function sugerirModelo({ objetivo, dias, nivel, musculo }) {
    const d = Math.max(1, Math.min(7, Math.round(Number(dias) || 3)));
    const ini = nivel === 'iniciante', foco = objetivo === 'foco_musculo' ? musculo : null;
    let id, motivo;
    if (foco && BRACO.includes(foco) && d >= 3 && !ini) { id = 'braco'; motivo = 'Seu foco é braço/ombro e você treina 3 dias ou mais: o modelo de braço dá volume extra.'; }
    else if (foco && PERNA.includes(foco) && d >= 3 && !ini) { id = 'perna'; motivo = 'Seu foco é perna e você treina 3 dias ou mais: o dia de perna completo entra como prioridade.'; }
    else if (d <= 2 || (ini && d <= 3)) { id = 'fullbody'; motivo = d <= 2 ? 'Com até 2 dias por semana, o corpo inteiro em cada treino dá a melhor frequência por músculo.' : 'Para quem está começando, treinar o corpo inteiro 3 vezes por semana é simples e eficiente.'; }
    else if (d === 3) { id = 'abc'; motivo = 'Com 3 dias, o ABC separa os grupos e deixa tempo de recuperar.'; }
    else if (d === 4 || ini) { id = 'upperlower'; motivo = ini ? 'Upper/Lower é um bom passo seguinte sem exagerar no volume.' : 'Com 4 dias, o Upper/Lower treina cada grupo 2 vezes por semana.'; }
    else { id = 'ppl'; motivo = 'Com 5 ou mais dias, o Push/Pull/Legs distribui o volume e a recuperação.'; }
    if (objetivo === 'perder' && id === 'ppl') motivo += ' Em déficit calórico, não passe do que você consegue recuperar.';
    return { id, motivo };
  }

  /* ---------- sessão: comparação com a anterior ---------- */
  function comparar(atual, anterior) {
    if (!atual || !anterior) return null;
    const dv = atual.volume_kg - anterior.volume_kg;
    return { duracao_s: atual.duracao_s - anterior.duracao_s, volume_kg: dv, volume_pct: anterior.volume_kg > 0 ? Math.round(dv / anterior.volume_kg * 100) : null, series: atual.series - anterior.series };
  }

  /* ---------- calendário (semana começa na segunda) ---------- */
  function calendarioMes(ano, mes) {
    const primeiro = new Date(Date.UTC(ano, mes - 1, 1));
    const ate = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
    const lead = (primeiro.getUTCDay() + 6) % 7;
    const celulas = [];
    for (let i = 0; i < lead; i++) celulas.push(null);
    for (let d = 1; d <= ate; d++) celulas.push({ iso: `${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`, dia: d });
    while (celulas.length % 7) celulas.push(null);
    const semanas = [];
    for (let i = 0; i < celulas.length; i += 7) semanas.push(celulas.slice(i, i + 7));
    return semanas;
  }
  /* dias planejados do ATLAS (12 semanas): seg, ter, qua, qui e sáb (sexta é opcional, domingo é descanso) */
  function planejadosATLAS(inicioISO) {
    const set = new Set();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(inicioISO || ''))) return set;
    for (let i = 0; i < 84; i++) { const iso = addDias(inicioISO, i), wd = new Date(ts(iso)).getUTCDay(); if ([1, 2, 3, 4, 6].includes(wd)) set.add(iso); }
    return set;
  }

  return { norm, musculosDe, seriesPorMusculo, nivelVolume, faixaReps, sugerirProgressao, sugerirModelo, comparar, calendarioMes, planejadosATLAS, addDias };
});
