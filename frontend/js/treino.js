/* ATLAS — Treinos: biblioteca de modelos (editáveis) e modo "treino em andamento"
   (cronômetro geral, descanso, série a série, 1RM, PRs e resumo no fim). */
(window.AtlasModules = window.AtlasModules || []).push(function treino(ctx) {
  'use strict';
  const { $, esc, fmt, fmtShort, todayISO, getState, save, saveQuiet, toast, ask, showOv, uid, SEC } = ctx;

  /* ---------- biblioteca ---------- */
  const e = (nome, series, reps, descanso_s, unit = 'kg') => ({ nome, series, reps: String(reps), descanso_s, unit });
  const PADRAO = {
    abc: { nome: 'ABC', dias: [
      { nome: 'A · Peito, ombro e tríceps', exercicios: [e('Supino reto', 4, '8–10', 90), e('Supino inclinado com halteres', 3, 10, 90), e('Desenvolvimento com halteres', 3, 10, 90), e('Elevação lateral', 3, '12–15', 60), e('Tríceps corda', 3, 12, 60), e('Tríceps testa', 3, 10, 60)] },
      { nome: 'B · Costas e bíceps', exercicios: [e('Puxada frontal', 4, 10, 90), e('Remada curvada', 3, 10, 90), e('Remada sentada', 3, 10, 75), e('Crucifixo inverso', 3, 12, 60), e('Rosca direta', 3, 10, 60), e('Rosca martelo', 3, 12, 60)] },
      { nome: 'C · Pernas', exercicios: [e('Agachamento livre', 4, 8, 120), e('Leg press', 4, 10, 120), e('Cadeira extensora', 3, 12, 75), e('Mesa flexora', 3, 12, 75), e('Elevação pélvica', 3, 10, 90), e('Panturrilha em pé', 4, 15, 45)] }
    ] },
    ppl: { nome: 'Push / Pull / Legs', dias: [
      { nome: 'Push · Empurrar', exercicios: [e('Supino reto', 4, '6–8', 120), e('Supino inclinado com halteres', 3, 10, 90), e('Desenvolvimento com halteres', 3, 10, 90), e('Elevação lateral', 4, 15, 60), e('Tríceps corda', 3, 12, 60), e('Tríceps testa', 3, 10, 60)] },
      { nome: 'Pull · Puxar', exercicios: [e('Puxada frontal', 4, 10, 90), e('Remada curvada', 4, 8, 90), e('Remada sentada', 3, 10, 75), e('Face pull', 3, 15, 60), e('Rosca direta', 3, 10, 60), e('Rosca martelo', 3, 12, 60)] },
      { nome: 'Legs · Pernas', exercicios: [e('Agachamento livre', 4, 8, 120), e('Leg press', 3, 10, 120), e('Levantamento terra romeno', 3, 10, 90), e('Cadeira extensora', 3, 12, 75), e('Mesa flexora', 3, 12, 75), e('Panturrilha em pé', 4, 15, 45)] }
    ] },
    upperlower: { nome: 'Upper / Lower', dias: [
      { nome: 'Upper · Parte de cima', exercicios: [e('Supino reto', 4, 8, 90), e('Remada curvada', 4, 8, 90), e('Desenvolvimento com halteres', 3, 10, 90), e('Puxada frontal', 3, 10, 90), e('Rosca direta', 3, 12, 60), e('Tríceps corda', 3, 12, 60)] },
      { nome: 'Lower · Parte de baixo', exercicios: [e('Agachamento livre', 4, 8, 120), e('Levantamento terra romeno', 3, 10, 90), e('Leg press', 3, 12, 90), e('Elevação pélvica', 3, 10, 90), e('Mesa flexora', 3, 12, 75), e('Panturrilha em pé', 4, 15, 45)] }
    ] },
    fullbody: { nome: 'Full Body', dias: [
      { nome: 'Corpo inteiro', exercicios: [e('Agachamento livre', 3, 8, 120), e('Supino reto', 3, 8, 90), e('Remada curvada', 3, 8, 90), e('Desenvolvimento com halteres', 3, 10, 75), e('Levantamento terra romeno', 3, 10, 90), e('Prancha', 3, '30–45 s', 45, 's')] }
    ] },
    perna: { nome: 'Dia de Perna', dias: [
      { nome: 'Perna completa', exercicios: [e('Agachamento livre', 5, 6, 150), e('Leg press', 4, 10, 120), e('Levantamento terra romeno', 4, 8, 120), e('Cadeira extensora', 3, 12, 75), e('Mesa flexora', 3, 12, 75), e('Afundo', 3, '10 por perna', 75), e('Panturrilha em pé', 5, 15, 45)] }
    ] },
    braco: { nome: 'Foco em Braço', dias: [
      { nome: 'Braço A · Volume', exercicios: [e('Rosca direta', 4, 10, 75), e('Rosca inclinada', 3, 12, 60), e('Rosca martelo', 3, 12, 60), e('Tríceps corda', 4, 12, 60), e('Tríceps francês', 3, 12, 60), e('Rosca concentrada', 3, 12, 45)] },
      { nome: 'Braço B · Força', exercicios: [e('Rosca direta', 4, 6, 120), e('Rosca scott', 3, 8, 90), e('Tríceps testa', 4, 8, 90), e('Supino fechado', 3, 8, 90), e('Mergulho', 3, 'máx', 90, 'reps'), e('Rosca martelo', 3, 10, 60)] }
    ] }
  };

  const modelos = () => {
    const custom = getState().modelos || {}, out = {};
    for (const [id, m] of Object.entries(PADRAO)) out[id] = { ...(custom[id] || m), editado: !!custom[id] };
    return out;
  };
  const clone = o => JSON.parse(JSON.stringify(o));

  /* ---------- contas ---------- */
  const tipoDe = u => (u === 'kg' ? 'carga' : u === 's' ? 'tempo' : 'reps');
  const rm = (carga, reps) => (reps <= 1 ? carga : carga * (1 + Math.min(reps, 15) / 30));  // Epley, como no Painel
  const alvoReps = txt => { const m = /\d+/.exec(String(txt)); return m ? Number(m[0]) : null; };
  const key = (nome, unit) => `${nome.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR')}||${unit}`;
  const mmss = s => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const hms = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600); return h ? `${h}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : mmss(s); };

  function historico(nome, unit) {
    return getState().entries.filter(x => key(x.name, x.unit) === key(nome, unit)).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  }
  function melhorAnterior(nome, unit) {
    let best = 0;
    for (const x of historico(nome, unit)) {
      const v = unit === 'kg' ? rm(x.value, Number(x.reps) || 1) : x.value;
      if (v > best) best = v;
    }
    return best;
  }

  /* ---------- tela Treino ---------- */
  function renderTela() {
    const s = getState(), a = s.ativo;
    $('trAtivo').classList.toggle('hidden', !a);
    if (a) {
      $('trAtivoNome').textContent = a.nome;
      const feitas = a.exercicios.reduce((n, x) => n + x.series.filter(z => z.ok).length, 0);
      $('trAtivoInfo').textContent = `${hms((Date.now() - a.inicio) / 1000)} · ${feitas} série(s) feitas`;
    }
    const ms = modelos();
    const atlas = ctx.atlasSessoes();
    const bloco = (titulo, sub, botoes, extra = '') => `<div class="md-card"><div class="md-head"><div><b>${esc(titulo)}</b><span>${esc(sub)}</span></div>${extra}</div><div class="md-dias">${botoes}</div></div>`;
    $('trModelos').innerHTML =
      bloco('ATLAS · 12 semanas', 'Ciclo base do seu plano (semana atual)', atlas.map((d, i) => `<button class="btn secondary small" type="button" data-atlas="${i}">${esc(d.nome)}</button>`).join('')) +
      Object.entries(ms).map(([id, m]) => bloco(m.nome, `${m.dias.length} ${m.dias.length > 1 ? 'dias' : 'dia'}${m.editado ? ' · editado' : ''}`,
        m.dias.map((d, i) => `<span class="md-dia"><button class="btn secondary small" type="button" data-ini="${id}:${i}">${esc(d.nome)}</button><button class="icon-btn sm" type="button" data-edit="${id}:${i}" aria-label="Editar ${esc(d.nome)}"><svg><use href="#i-gear"/></svg></button></span>`).join(''))).join('');
    const ts = s.treinos.slice().sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt).slice(0, 8);
    $('trHistorico').innerHTML = ts.length ? ts.map(t => `<div class="hrow"><div class="l"><div class="t">${esc(t.nome)}</div><div class="s">${fmtShort(t.date)} · ${hms(t.duracao_s)} · ${t.series} séries${t.prs.length ? ' · ' + t.prs.length + ' recorde(s)' : ''}</div></div><div class="r"><div class="val">${fmt(t.volume_kg)} kg</div></div></div>`).join('')
      : '<div class="empty">Nenhum treino concluído ainda.</div>';
  }

  $('trModelos').addEventListener('click', ev => {
    const i = ev.target.closest('[data-ini]'), ed = ev.target.closest('[data-edit]'), at = ev.target.closest('[data-atlas]');
    if (at) { const d = ctx.atlasSessoes()[Number(at.dataset.atlas)]; iniciar(d, 'atlas:' + at.dataset.atlas, todayISO(), 'atlas'); }
    else if (i) { const [id, n] = i.dataset.ini.split(':'); const d = modelos()[id].dias[Number(n)]; iniciar(d, id, todayISO(), 'modelo'); }
    else if (ed) { const [id, n] = ed.dataset.edit.split(':'); abrirEditor(id, Number(n)); }
  });
  $('trContinuar').addEventListener('click', () => abrirTreino());

  /* ---------- editor de modelo ---------- */
  let ed = null;   // { id, dia, exercicios }
  function abrirEditor(id, dia) {
    const m = modelos()[id];
    ed = { id, dia, exercicios: clone(m.dias[dia].exercicios) };
    $('mdModelo').textContent = m.nome; $('mdTitle').textContent = m.dias[dia].nome;
    listaEditor(); showOv('modeloOv', true);
  }
  function listaEditor() {
    $('mdLista').innerHTML = ed.exercicios.map((x, i) => `<div class="md-ex">
      <input data-f="nome" data-i="${i}" value="${esc(x.nome)}" maxlength="60" aria-label="Exercício" />
      <input data-f="series" data-i="${i}" type="number" min="1" max="12" value="${x.series}" aria-label="Séries" />
      <input data-f="reps" data-i="${i}" value="${esc(x.reps)}" maxlength="14" aria-label="Repetições" />
      <input data-f="descanso_s" data-i="${i}" type="number" min="0" max="600" step="15" value="${x.descanso_s}" aria-label="Descanso (s)" />
      <select data-f="unit" data-i="${i}" aria-label="Tipo"><option value="kg"${x.unit === 'kg' ? ' selected' : ''}>carga</option><option value="reps"${x.unit === 'reps' ? ' selected' : ''}>reps</option><option value="s"${x.unit === 's' ? ' selected' : ''}>tempo</option></select>
      <button class="icon-btn sm" type="button" data-rm="${i}" aria-label="Remover"><svg><use href="#i-close"/></svg></button></div>`).join('')
      + '<div class="md-leg"><span>Exercício</span><span>Séries</span><span>Reps</span><span>Desc. (s)</span><span>Tipo</span><span></span></div>';
  }
  $('mdLista').addEventListener('input', ev => {
    const f = ev.target.dataset.f; if (!f || !ed) return;
    const x = ed.exercicios[Number(ev.target.dataset.i)];
    x[f] = (f === 'series' || f === 'descanso_s') ? Number(ev.target.value) : ev.target.value;
  });
  $('mdLista').addEventListener('click', ev => { const b = ev.target.closest('[data-rm]'); if (b && ed) { ed.exercicios.splice(Number(b.dataset.rm), 1); listaEditor(); } });
  $('mdAdd').addEventListener('click', () => { if (ed && ed.exercicios.length < 20) { ed.exercicios.push(e('Novo exercício', 3, 10, 60)); listaEditor(); } });
  $('mdFechar').addEventListener('click', () => { showOv('modeloOv', false); ed = null; });
  $('mdSalvar').addEventListener('click', () => {
    if (!ed) return;
    const m = clone(modelos()[ed.id]); delete m.editado;
    m.dias[ed.dia].exercicios = ed.exercicios;
    const limpo = SEC.sanitizeModelos({ [ed.id]: m })[ed.id];
    if (!limpo || limpo.dias.length !== m.dias.length || limpo.dias[ed.dia].exercicios.length === 0) { toast('Mantenha ao menos um exercício com nome.'); return; }
    getState().modelos = { ...getState().modelos, [ed.id]: limpo };
    showOv('modeloOv', false); ed = null; save(); toast('Modelo salvo.');
  });
  $('mdRestaurar').addEventListener('click', async () => {
    if (!ed || !(await ask('Restaurar padrão?', 'Suas edições deste modelo serão perdidas.', 'Restaurar'))) return;
    const m = { ...getState().modelos }; delete m[ed.id]; getState().modelos = m;
    showOv('modeloOv', false); ed = null; save(); toast('Modelo restaurado.');
  });

  /* ---------- treino em andamento ---------- */
  async function iniciar(dia, modeloId, data, origem) {
    const s = getState();
    if (s.ativo && !(await ask('Já há um treino em andamento', 'Começar outro descarta o atual.', 'Começar outro'))) return;
    const exercicios = dia.exercicios.map(x => {
      const h = x.unit === 'kg' ? historico(x.nome, 'kg').at(-1) : null;   // sugere a última carga usada
      const alvo = alvoReps(x.reps);
      return { nome: x.nome, unit: x.unit, reps: x.reps, descanso_s: x.descanso_s,
        series: Array.from({ length: x.series }, () => ({ carga: h ? h.value : null, reps: alvo, ok: false })) };
    });
    const ativo = SEC.sanitizeAtivo({ modeloId, nome: dia.nome, data, inicio: Date.now(), descanso_fim: 0, origem, exercicios });
    if (!ativo) { toast('Não consegui montar o treino.'); return; }
    s.ativo = ativo; save(); abrirTreino();
  }

  let relogio = null, avisouFim = false;

  function abrirTreino() {
    const a = getState().ativo; if (!a) return;
    $('wkNome').textContent = a.nome;
    renderTreino(); showOv('workOv', true);
    clearInterval(relogio); relogio = setInterval(tique, 500); tique();
  }
  function minimizar() { showOv('workOv', false); clearInterval(relogio); relogio = null; renderTela(); }

  function renderTreino() {
    const a = getState().ativo; if (!a) return;
    $('wkLista').innerHTML = a.exercicios.map((x, xi) => {
      const t = tipoDe(x.unit), ant = historico(x.nome, x.unit).at(-1);
      const dica = ant ? `último: ${fmt(ant.value)} ${x.unit === 'kg' ? 'kg' : x.unit === 's' ? 's' : 'reps'}${ant.reps && x.unit === 'kg' ? ' × ' + ant.reps : ''} · ${fmtShort(ant.date)}` : 'sem histórico';
      return `<div class="wk-ex"><div class="wk-exh"><b>${esc(x.nome)}</b><span>${x.series.length} × ${esc(x.reps)} · descanso ${x.descanso_s}s · ${esc(dica)}</span></div>
        ${x.series.map((z, si) => `<div class="wk-set${z.ok ? ' ok' : ''}">
          <span class="n">${si + 1}</span>
          ${t === 'carga' ? `<label><input type="number" inputmode="decimal" min="0" max="1000" step="0.5" value="${z.carga ?? ''}" data-x="${xi}" data-s="${si}" data-f="carga" aria-label="Carga em kg" /><em>kg</em></label>` : ''}
          <label><input type="number" inputmode="numeric" min="0" max="1000" step="1" value="${z.reps ?? ''}" data-x="${xi}" data-s="${si}" data-f="reps" aria-label="${t === 'tempo' ? 'Segundos' : 'Repetições'}" /><em>${t === 'tempo' ? 's' : 'reps'}</em></label>
          <button class="chk${z.ok ? ' on' : ''}" type="button" data-ok="${xi}:${si}" aria-pressed="${z.ok}" aria-label="Série ${si + 1} concluída"><svg><use href="#i-check"/></svg></button></div>`).join('')}
        <div class="wk-act"><button class="btn ghost small" type="button" data-addset="${xi}">+ Série</button>${x.series.length > 1 ? `<button class="btn ghost small" type="button" data-rmset="${xi}">− Série</button>` : ''}</div></div>`;
    }).join('');
  }

  $('wkLista').addEventListener('input', ev => {
    const a = getState().ativo, f = ev.target.dataset.f; if (!a || !f) return;
    const z = a.exercicios[Number(ev.target.dataset.x)].series[Number(ev.target.dataset.s)];
    const v = ev.target.value === '' ? null : Number(ev.target.value);
    z[f] = Number.isFinite(v) && v >= 0 ? v : null;
    saveQuiet();
  });
  $('wkLista').addEventListener('click', ev => {
    const a = getState().ativo; if (!a) return;
    const ok = ev.target.closest('[data-ok]'), add = ev.target.closest('[data-addset]'), rmv = ev.target.closest('[data-rmset]');
    if (ok) {
      const [xi, si] = ok.dataset.ok.split(':').map(Number), x = a.exercicios[xi], z = x.series[si];
      z.ok = !z.ok;
      if (z.ok) {
        const prox = x.series[si + 1];                       // repete carga e reps na próxima série
        if (prox && !prox.ok) { if (prox.carga === null) prox.carga = z.carga; if (prox.reps === null) prox.reps = z.reps; }
        a.descanso_fim = x.descanso_s > 0 ? Date.now() + x.descanso_s * 1000 : 0; avisouFim = false;
      } else a.descanso_fim = 0;
      saveQuiet(); renderTreino(); tique();
    } else if (add) {
      const x = a.exercicios[Number(add.dataset.addset)], u = x.series.at(-1) || {};
      if (x.series.length < 20) x.series.push({ carga: u.carga ?? null, reps: u.reps ?? null, ok: false });
      saveQuiet(); renderTreino();
    } else if (rmv) {
      const x = a.exercicios[Number(rmv.dataset.rmset)]; if (x.series.length > 1) x.series.pop();
      saveQuiet(); renderTreino();
    }
  });

  /* cronômetro geral e descanso (por carimbo de tempo: sobrevive a recarregar a página) */
  function tique() {
    const a = getState().ativo; if (!a) return;
    $('wkTempo').textContent = hms((Date.now() - a.inicio) / 1000);
    const resta = a.descanso_fim ? Math.ceil((a.descanso_fim - Date.now()) / 1000) : 0;
    $('wkRest').classList.toggle('hidden', !(a.descanso_fim && resta > -3));
    if (a.descanso_fim) {
      $('wkRestT').textContent = resta > 0 ? mmss(resta) : 'Vai!';
      $('wkRest').classList.toggle('fim', resta <= 0);
      if (resta <= 0 && !avisouFim) { avisouFim = true; alertar(); }
      if (resta <= -3) { a.descanso_fim = 0; saveQuiet(); }
    }
  }
  function alertar() {
    try { if (navigator.vibrate) navigator.vibrate([180, 80, 180]); } catch { /* sem vibração */ }
    try {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
      const c = new A(), o = c.createOscillator(), g = c.createGain();
      o.frequency.value = 880; g.gain.value = 0.08; o.connect(g); g.connect(c.destination);
      o.start(); o.stop(c.currentTime + 0.25); setTimeout(() => c.close(), 400);
    } catch { /* áudio bloqueado */ }
  }
  $('wkMais').addEventListener('click', () => { const a = getState().ativo; if (!a) return; a.descanso_fim = Math.max(Date.now(), a.descanso_fim) + 15000; avisouFim = false; saveQuiet(); tique(); });
  $('wkPular').addEventListener('click', () => { const a = getState().ativo; if (!a) return; a.descanso_fim = 0; saveQuiet(); tique(); });
  $('wkMinimizar').addEventListener('click', minimizar);

  $('wkDescartar').addEventListener('click', async () => {
    if (!(await ask('Descartar treino?', 'As séries marcadas neste treino não serão salvas.', 'Descartar'))) return;
    getState().ativo = null; clearInterval(relogio); showOv('workOv', false); save(); toast('Treino descartado.');
  });

  $('wkFinalizar').addEventListener('click', async () => {
    const s = getState(), a = s.ativo; if (!a) return;
    const feitas = a.exercicios.reduce((n, x) => n + x.series.filter(z => z.ok).length, 0);
    if (!feitas) { toast('Marque ao menos uma série como concluída (ou descarte o treino).'); return; }
    const pend = a.exercicios.reduce((n, x) => n + x.series.filter(z => !z.ok).length, 0);
    if (pend && !(await ask('Finalizar treino?', `${pend} série(s) não marcadas serão ignoradas.`, 'Finalizar'))) return;
    finalizar(a);
  });

  function finalizar(a) {
    const s = getState(), fim = Date.now(), prs = [];
    let series = 0, volume = 0;
    const linhas = [];
    for (const x of a.exercicios) {
      const ok = x.series.filter(z => z.ok && (z.reps || 0) > 0);
      if (!ok.length) continue;
      series += ok.length;
      const t = tipoDe(x.unit);
      if (t === 'carga') volume += ok.reduce((n, z) => n + (z.carga || 0) * (z.reps || 0), 0);
      // melhor série: maior 1RM estimado (carga) ou maior valor (reps/tempo)
      const melhor = ok.reduce((b, z) => {
        const v = t === 'carga' ? rm(z.carga || 0, z.reps) : z.reps;
        return v > b.v ? { z, v } : b;
      }, { z: ok[0], v: -1 });
      const anterior = melhorAnterior(x.nome, x.unit);
      const pr = anterior > 0 && melhor.v > anterior + 1e-9;
      if (pr) prs.push(x.nome);
      linhas.push({ nome: x.nome, t, n: ok.length, melhor: melhor.z, rm: t === 'carga' ? melhor.v : null, pr });
      // alimenta o Painel: uma medição por exercício (carga da melhor série; reps/tempo)
      ctx.addEntry({
        name: x.nome, category: x.unit === 's' ? 'Mobilidade' : 'Força', unit: x.unit,
        value: t === 'carga' ? (melhor.z.carga || 0) : melhor.z.reps, sets: ok.length, reps: t === 'carga' ? melhor.z.reps : '',
        date: a.data, notes: 'Treino: ' + a.nome
      });
    }
    const duracao = Math.round((fim - a.inicio) / 1000);
    s.treinos.push({ id: uid(), date: a.data, nome: a.nome, duracao_s: duracao, series, volume_kg: Math.round(volume), prs, createdAt: fim });
    if (a.origem === 'atlas') s.done[a.data] = { v: true, t: fim };
    s.ativo = null; clearInterval(relogio); relogio = null;
    showOv('workOv', false); save();

    $('rsTitle').textContent = prs.length ? 'Recorde batido!' : 'Bom trabalho!';
    $('rsCorpo').innerHTML = `<div class="pf-stats">
        <div class="stat"><div class="k">Duração</div><div class="v">${hms(duracao)}</div></div>
        <div class="stat"><div class="k">Séries</div><div class="v">${series}</div></div>
        <div class="stat"><div class="k">Volume</div><div class="v">${fmt(Math.round(volume))} kg</div></div>
        <div class="stat"><div class="k">Recordes</div><div class="v">${prs.length}</div></div></div>
      ${prs.length ? `<div class="block-title">Recordes (1RM estimado)</div>${linhas.filter(l => l.pr).map(l => `<div class="ex"><div class="mw0"><div class="n">${esc(l.nome)}</div><div class="rx">${l.rm ? `~${fmt(Math.round(l.rm * 10) / 10)} kg` : `${fmt(l.melhor.reps)}`}</div></div></div>`).join('')}` : ''}
      <div class="block-title">Resumo</div>
      ${linhas.map(l => `<div class="ex"><div class="mw0"><div class="n">${esc(l.nome)}</div><div class="rx">${l.n} série(s)${l.t === 'carga' ? ' · melhor ' + fmt(l.melhor.carga || 0) + ' kg × ' + fmt(l.melhor.reps) : ' · melhor ' + fmt(l.melhor.reps)}</div></div></div>`).join('')}`;
    showOv('resumoOv', true);
  }
  $('rsFechar').addEventListener('click', () => showOv('resumoOv', false));
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape') return;
    if ($('resumoOv').classList.contains('on')) showOv('resumoOv', false);
    else if ($('modeloOv').classList.contains('on')) { showOv('modeloOv', false); ed = null; }
  });

  /* treino em andamento sobrevive a recarregar a página */
  if (getState().ativo) setTimeout(abrirTreino, 0);

  return {
    iniciarAtlas(kind, data) {
      const d = ctx.atlasSessoes()[kind === 'forcaB' ? 1 : 0];
      if (!d || !d.exercicios.length) { toast('Sem exercícios para essa sessão.'); return; }
      iniciar(d, 'atlas:' + (kind === 'forcaB' ? 1 : 0), data || todayISO(), 'atlas');
    },
    render() { renderTela(); }
  };
});
