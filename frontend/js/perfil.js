/* ATLAS — tela Perfil: formulário, metas calculadas (shared/metas.js) e salvamento.
   Módulo registrado em window.AtlasModules; o atlas.js o inicializa com o contexto. */
(window.AtlasModules = window.AtlasModules || []).push(function perfil(ctx) {
  'use strict';
  const { $, esc, fmt, fmtDate, todayISO, getState, save, toast } = ctx;
  const M = window.AtlasMetas;

  const OBJ_TXT = { perder: 'Perder peso', ganhar: 'Ganhar massa', recomposicao: 'Recomposição', competicao: 'Competição', foco_musculo: 'Foco em músculo' };
  const F = ['pfSexo', 'pfIdade', 'pfAltura', 'pfPeso', 'pfAtiv', 'pfObj', 'pfAlvo', 'pfPrazo', 'pfAgua', 'pfTreinos'];

  function ler() {
    return {
      sexo: $('pfSexo').value, idade: $('pfIdade').value, altura_cm: $('pfAltura').value, peso_kg: $('pfPeso').value,
      atividade: $('pfAtiv').value, objetivo: $('pfObj').value, peso_alvo_kg: $('pfAlvo').value, prazo_semanas: $('pfPrazo').value,
      agua_meta_ml: $('pfAgua').value, treinos_semana: $('pfTreinos').value
    };
  }
  function preencher(p) {
    $('pfSexo').value = p.sexo; $('pfIdade').value = p.idade; $('pfAltura').value = p.altura_cm; $('pfPeso').value = p.peso_kg;
    $('pfAtiv').value = p.atividade; $('pfObj').value = p.objetivo;
    $('pfAlvo').value = p.peso_alvo_kg ?? ''; $('pfPrazo').value = p.prazo_semanas ?? '';
    $('pfAgua').value = p.agua_meta_ml ?? ''; $('pfTreinos').value = p.treinos_semana ?? '';
  }

  /* último peso registrado (indicador "Peso corporal" em kg) */
  function ultimoPeso() {
    let best = null;
    for (const e of getState().entries) {
      if (e.unit === 'kg' && e.name.toLocaleLowerCase('pt-BR') === 'peso corporal' && (!best || e.date >= best.date)) best = e;
    }
    return best;
  }

  /* metas vigentes (usadas pelo Diário e pelo Painel): perfil salvo com o peso mais recente */
  function metasAtuais() {
    const p = getState().perfil; if (!p) return null;
    const w = ultimoPeso();
    const r = M.calcular({ ...p, peso_kg: w ? w.value : p.peso_kg }, { hoje: todayISO() });
    return r.ok ? r : null;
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
    mostrar(M.calcular(e, { hoje: todayISO() }));
  }

  function salvar(ev) {
    ev.preventDefault();
    const e = ler();
    const r = M.calcular(e, { hoje: todayISO() });
    if (!r.ok) { mostrar(r); toast('Corrija os campos destacados.'); return; }
    const perfil = ctx.SEC.sanitizePerfil({ ...e, atualizado: todayISO() });
    if (!perfil) { toast('Dados inválidos.'); return; }
    const s = getState();
    s.perfil = perfil;
    // o peso informado vira (ou atualiza) a medição de hoje em "Peso corporal"
    const w = ultimoPeso();
    if (!w || w.value !== perfil.peso_kg) {
      ctx.addEntry({ name: 'Peso corporal', category: 'Corpo', unit: 'kg', value: perfil.peso_kg, date: todayISO(), notes: 'Do perfil' });
    }
    save();
    toast('Perfil salvo.');
  }

  $('perfilForm').addEventListener('submit', salvar);
  F.forEach(id => $(id).addEventListener('input', recalcular));
  $('pfLimpar').addEventListener('click', () => { $('perfilForm').reset(); recalcular(); });
  $('pfSaida').addEventListener('click', ev => {
    const b = ev.target.closest('[data-pf-prazo]'); if (!b) return;
    $('pfPrazo').value = b.dataset.pfPrazo; recalcular();
  });

  let preenchidoCom = '';
  return {
    metasAtuais,
    ultimoPeso,
    aguaMeta: () => (getState().perfil && getState().perfil.agua_meta_ml) || 2000,
    treinosMeta: () => (getState().perfil && getState().perfil.treinos_semana) || 3,
    render() {
      const p = getState().perfil, w = ultimoPeso();
      const chave = JSON.stringify([p, w && w.value]);
      if (p && chave !== preenchidoCom) { preenchidoCom = chave; preencher({ ...p, peso_kg: w ? w.value : p.peso_kg }); }
      else if (!p && w && !$('pfPeso').value) $('pfPeso').value = w.value;
      recalcular();
    }
  };
});
