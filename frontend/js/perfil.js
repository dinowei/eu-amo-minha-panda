/* ATLAS — tela Perfil: formulário, metas calculadas (shared/metas.js) e salvamento.
   Módulo registrado em window.AtlasModules; o atlas.js o inicializa com o contexto. */
(window.AtlasModules = window.AtlasModules || []).push(function perfil(ctx) {
  'use strict';
  const { $, esc, fmt, fmtDate, todayISO, getState, save, toast } = ctx;
  const M = window.AtlasMetas, O = window.AtlasObjetivos;

  const OBJ_TXT = { perder: 'Perder peso', ganhar: 'Ganhar massa', recomposicao: 'Recomposição', competicao: 'Competição', foco_musculo: 'Foco em músculo', manutencao: 'Manutenção' };
  $('pfMusculo').innerHTML = Object.entries(O.MUSCULOS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
  const F = ['pfSexo', 'pfIdade', 'pfAltura', 'pfPeso', 'pfAtiv', 'pfObj', 'pfAlvo', 'pfPrazo', 'pfAgua', 'pfTreinos', 'pfMusculo', 'pfDataComp', 'pfManual', 'pfM_kcal', 'pfM_p', 'pfM_c', 'pfM_g'];

  function ler() {
    return {
      sexo: $('pfSexo').value, idade: $('pfIdade').value, altura_cm: $('pfAltura').value, peso_kg: $('pfPeso').value,
      atividade: $('pfAtiv').value, objetivo: $('pfObj').value, peso_alvo_kg: $('pfAlvo').value, prazo_semanas: $('pfPrazo').value,
      agua_meta_ml: $('pfAgua').value, treinos_semana: $('pfTreinos').value,
      musculo_foco: $('pfMusculo').value, data_competicao: $('pfDataComp').value
    };
  }
  const lerManual = () => O.lerOverride({ calorias: $('pfM_kcal').value, proteina_g: $('pfM_p').value, carbo_g: $('pfM_c').value, gordura_g: $('pfM_g').value });
  function preencher(p) {
    $('pfSexo').value = p.sexo; $('pfIdade').value = p.idade; $('pfAltura').value = p.altura_cm; $('pfPeso').value = p.peso_kg;
    $('pfAtiv').value = p.atividade; $('pfObj').value = p.objetivo;
    $('pfAlvo').value = p.peso_alvo_kg ?? ''; $('pfPrazo').value = p.prazo_semanas ?? '';
    $('pfAgua').value = p.agua_meta_ml ?? ''; $('pfTreinos').value = p.treinos_semana ?? '';
    $('pfMusculo').value = p.musculo_foco || 'peito'; $('pfDataComp').value = p.data_competicao || '';
    const ov = p.override;
    $('pfManual').checked = Boolean(ov);
    if (ov) { $('pfM_kcal').value = ov.calorias; $('pfM_p').value = ov.proteina_g; $('pfM_c').value = ov.carbo_g; $('pfM_g').value = ov.gordura_g; }
  }

  /* último peso registrado (indicador "Peso corporal" em kg) */
  function ultimoPeso() {
    let best = null;
    for (const e of getState().entries) {
      if (e.unit === 'kg' && e.name.toLocaleLowerCase('pt-BR') === 'peso corporal' && (!best || e.date >= best.date)) best = e;
    }
    return best;
  }

  /* metas vigentes: a ÚLTIMA meta salva no histórico (não recalcula sozinha quando o peso muda) */
  const hist = () => getState().metasHist || [];
  const metaDoDia = d => O.metaVigente(hist(), d);
  function metasAtuais() {
    const m = metaDoDia(todayISO());
    if (m) return m;
    const p = getState().perfil; if (!p) return null;
    const r = M.calcular(p, { hoje: todayISO() });
    return r.ok ? r : null;
  }
  const dataHist = () => (getState().perfil && getState().perfil.atualizado) || todayISO();
  /* instalações antigas: perfil salvo sem histórico -> cria a primeira entrada (sem perder nada) */
  function migrarHistorico() {
    const s = getState(), p = s.perfil;
    if (!p || s.metasHist.length) return;
    const r = M.calcular(p, { hoje: todayISO() }); if (!r.ok) return;
    const base = p.override || { calorias: r.calorias, proteina_g: r.proteina_g, carbo_g: r.carbo_g, gordura_g: r.gordura_g };
    s.metasHist = O.registrarMeta([], { ...base, objetivo: p.objetivo, origem: p.override ? 'manual' : 'auto', peso_kg: p.peso_kg }, dataHist());
    ctx.saveQuiet();
  }

  function barra(rotulo, g, kcalPorG, total, cls) {
    const pct = total > 0 ? Math.round(g * kcalPorG / total * 100) : 0;
    return `<div class="mc"><div class="mc-top"><span>${rotulo}</span><b>${fmt(g)} g</b><em>${pct}%</em></div><div class="bar thin"><i data-w="${pct}"></i></div></div>`;
  }

  function avisoHTML(a) {
    const cls = a.nivel === 'alto' ? 'warn-hi' : a.nivel === 'atencao' ? 'warn-md' : 'warn-lo';
    return `<li class="${cls}">${esc(a.texto)}</li>`;
  }

  function mostrar(r) {
    const out = $('pfSaida');
    if (!r.ok) {
      out.innerHTML = `<ul class="warns">${r.erros.map(e => `<li class="warn-hi">${esc(e.texto)}</li>`).join('')}</ul>`;
      return;
    }
    const ritmo = r.ritmo_semanal_kg === 0 ? 'manter o peso'
      : `${r.ritmo_semanal_kg > 0 ? '+' : '−'}${fmt(Math.abs(r.ritmo_semanal_kg))} kg/semana (${fmt(r.ritmo_pct)}%)`;
    const alvo = r.semanas_estimadas !== null
      ? `<div class="stat"><div class="k">Meta estimada</div><div class="v">${fmtDate(r.data_estimada)}</div><div class="d">${r.semanas_estimadas} semanas</div></div>` : '';
    const inviavel = r.prazo.inviavel
      ? `<div class="notice"><b>Prazo de ${r.prazo.pedido} semanas não aplicado.</b> Seria rápido demais para ser seguro. Os números abaixo usam o ritmo recomendado (${r.prazo.realista_semanas} semanas; no máximo seguro, ${r.prazo.minimo_semanas}).
         <div class="actions"><button class="btn small" type="button" data-pf-prazo="${r.prazo.realista_semanas}">Usar ${r.prazo.realista_semanas} semanas</button><button class="btn ghost small" type="button" data-pf-prazo="${r.prazo.minimo_semanas}">Usar ${r.prazo.minimo_semanas} (limite)</button></div></div>` : '';
    out.innerHTML = `
      ${inviavel}
      <div class="kcal"><b>${fmt(r.calorias)}</b><span>kcal por dia</span></div>
      <div class="macros">
        ${barra('Proteína', r.proteina_g, 4, r.calorias)}
        ${barra('Carboidrato', r.carbo_g, 4, r.calorias)}
        ${barra('Gordura', r.gordura_g, 9, r.calorias)}
      </div>
      <div class="pf-stats">
        <div class="stat"><div class="k">Ritmo</div><div class="v v-sm">${ritmo}</div></div>
        <div class="stat"><div class="k">Gasto total</div><div class="v">${fmt(r.gasto_total)}</div><div class="d">basal ${fmt(r.tmb)} kcal</div></div>
        <div class="stat"><div class="k">IMC</div><div class="v">${fmt(r.imc)}</div></div>
        ${alvo}
      </div>
      ${r.avisos.filter(a => a.codigo !== 'prazo_inviavel').length ? `<ul class="warns">${r.avisos.filter(a => a.codigo !== 'prazo_inviavel').map(avisoHTML).join('')}</ul>` : ''}
      <p class="hint small">Estimativa de uso geral (Mifflin-St Jeor), não substitui nutricionista nem médico.</p>`;
    out.querySelectorAll('[data-w]').forEach(i => { i.style.width = Math.max(0, Math.min(100, Number(i.dataset.w) || 0)) + '%'; });
  }

  function recalcular() {
    const e = ler();
    const vazio = ['idade', 'altura_cm', 'peso_kg'].some(k => e[k] === '');
    if (vazio) { $('pfSaida').innerHTML = '<p class="hint">Preencha idade, altura e peso para ver as metas.</p>'; return; }
    const r = M.calcular(e, { hoje: todayISO() });
    mostrar(r);
    manualUI(r);
    visibilidade();
  }
  /* campos que dependem do objetivo; bloco manual com avisos de faixa segura */
  function visibilidade() {
    $('pfMusculoBox').classList.toggle('hidden', $('pfObj').value !== 'foco_musculo');
    $('pfCompBox').classList.toggle('hidden', $('pfObj').value !== 'competicao');
    $('pfManualBox').classList.toggle('hidden', !$('pfManual').checked);
  }
  function manualUI(r) {
    const on = $('pfManual').checked, av = $('pfManualAv');
    if (!on || !r.ok) { av.innerHTML = ''; return; }
    const ov = lerManual();
    if (!ov) { av.innerHTML = '<li class="warn-md">Preencha calorias (500 ou mais) e os três macros.</li>'; return; }
    const w = O.avisosDaMeta(ov, { sexo: $('pfSexo').value, peso_kg: Number($('pfPeso').value) }, r.gasto_total);
    av.innerHTML = w.length ? w.map(avisoHTML).join('') : '<li class="warn-lo">Dentro das faixas seguras.</li>';
  }
  function compHTML() {
    const p = getState().perfil; if (!p || p.objetivo !== 'competicao' || !p.data_competicao) return '';
    const c = O.competicao(p.data_competicao, todayISO()); if (!c) return '';
    if (c.passou) return `<div class="pf-banner pf-comp">A data da competição (${esc(fmtDate(p.data_competicao))}) já passou. Atualize o objetivo no perfil.</div>`;
    return `<div class="pf-banner pf-comp"><b>${c.dias === 0 ? 'É hoje!' : `Faltam ${c.dias} dia${c.dias === 1 ? '' : 's'}`}</b> para a competição (${esc(fmtDate(p.data_competicao))}).<br>
      Fase: <b>${esc(c.fase.nome)}</b>. ${esc(c.fase.texto)}<br><span class="hint small">${esc(c.aviso)}</span></div>`;
  }
  function recalcHTML() {
    const p = getState().perfil, w = ultimoPeso(); if (!p || !w) return '';
    const r = O.sugerirRecalculo(p.peso_ref_kg || p.peso_kg, w.value);
    return r.sugerir ? `<div class="pf-banner">Seu peso mudou ${fmt(Math.abs(r.variacao_pct))}% desde o último cálculo (${fmt(p.peso_ref_kg || p.peso_kg)} → ${fmt(w.value)} kg). Vale recalcular as metas: confira o formulário (já está com o peso novo) e toque em <b>Salvar perfil</b>.</div>` : '';
  }
  function histHTML() {
    const l = hist().slice().reverse().slice(0, 8);
    if (!l.length) return '';
    return `<div class="pf-hist"><div class="eyebrow ink">Histórico de metas</div><ul>${l.map(h => `<li><span>${esc(fmtDate(h.desde))} · ${h.origem === 'manual' ? 'manual' : 'calculada'}</span><b>${fmt(h.calorias)} kcal · P ${fmt(h.proteina_g)} · C ${fmt(h.carbo_g)} · G ${fmt(h.gordura_g)}</b></li>`).join('')}</ul></div>`;
  }
  function extras() {
    $('pfRecalc').innerHTML = recalcHTML();
    $('pfComp').innerHTML = compHTML();
    $('pfHist').innerHTML = histHTML();
  }

  function salvar(ev) {
    ev.preventDefault();
    const e = ler();
    const r = M.calcular(e, { hoje: todayISO() });
    if (!r.ok) { mostrar(r); toast('Corrija os campos destacados.'); return; }
    const ov = $('pfManual').checked ? lerManual() : null;
    if ($('pfManual').checked && !ov) { toast('Preencha as metas manuais (calorias e macros).'); return; }
    const perfil = ctx.SEC.sanitizePerfil({ ...e, override: ov, peso_ref_kg: e.peso_kg, atualizado: todayISO() });
    if (!perfil) { toast('Dados inválidos.'); return; }
    const s = getState();
    s.perfil = perfil;
    // o peso informado vira (ou atualiza) a medição de hoje em "Peso corporal"
    const w = ultimoPeso();
    if (!w || w.value !== perfil.peso_kg) {
      ctx.addEntry({ name: 'Peso corporal', category: 'Corpo', unit: 'kg', value: perfil.peso_kg, date: todayISO(), notes: 'Do perfil' });
    }
    const base = ov || { calorias: r.calorias, proteina_g: r.proteina_g, carbo_g: r.carbo_g, gordura_g: r.gordura_g };
    s.metasHist = O.registrarMeta(s.metasHist, { ...base, objetivo: perfil.objetivo, origem: ov ? 'manual' : 'auto', peso_kg: perfil.peso_kg }, todayISO());
    save();
    toast('Perfil salvo. A nova meta vale a partir de hoje.');
  }

  $('perfilForm').addEventListener('submit', salvar);
  F.forEach(id => $(id).addEventListener('input', recalcular));
  $('pfLimpar').addEventListener('click', () => { $('perfilForm').reset(); recalcular(); });
  $('pfObj').addEventListener('change', visibilidade);
  $('pfManual').addEventListener('change', () => {
    if ($('pfManual').checked && !lerManual()) {          // primeira vez: começa com os números calculados
      const r = M.calcular(ler(), { hoje: todayISO() });
      if (r.ok) { $('pfM_kcal').value = r.calorias; $('pfM_p').value = r.proteina_g; $('pfM_c').value = r.carbo_g; $('pfM_g').value = r.gordura_g; }
    }
    recalcular();
  });
  $('pfSaida').addEventListener('click', ev => {
    const b = ev.target.closest('[data-pf-prazo]'); if (!b) return;
    $('pfPrazo').value = b.dataset.pfPrazo; recalcular();
  });

  let preenchidoCom = '';
  return {
    metasAtuais,
    metaDoDia,
    recalculoSugerido: () => recalcHTML() !== '',
    competicaoInfo: () => { const p = getState().perfil; return p && p.objetivo === 'competicao' && p.data_competicao ? O.competicao(p.data_competicao, todayISO()) : null; },
    ultimoPeso,
    aguaMeta: () => (getState().perfil && getState().perfil.agua_meta_ml) || 2000,
    treinosMeta: () => (getState().perfil && getState().perfil.treinos_semana) || 3,
    render() {
      const p = getState().perfil, w = ultimoPeso();
      const chave = JSON.stringify([p, w && w.value]);
      if (p && chave !== preenchidoCom) { preenchidoCom = chave; preencher({ ...p, peso_kg: w ? w.value : p.peso_kg }); }
      else if (!p && w && !$('pfPeso').value) $('pfPeso').value = w.value;
      migrarHistorico();
      recalcular();
      extras();
    }
  };
});
