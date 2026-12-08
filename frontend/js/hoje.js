/* ATLAS — aba "Hoje": o que importa agora numa tela só (calorias, proteína, água, peso, treino). */
(window.AtlasModules = window.AtlasModules || []).push(function hoje(ctx) {
  'use strict';
  const { $, esc, fmt, fmtDate, todayISO, getState, save, toast, addEntry, go } = ctx;
  const diario = () => ctx.mods.diario, perfil = () => ctx.mods.perfil;
  const ehPeso = x => x.unit === 'kg' && x.name.toLocaleLowerCase('pt-BR') === 'peso corporal';

  function barra(titulo, v, meta, un) {
    const pct = meta > 0 ? Math.min(100, Math.round(v / meta * 100)) : 0, sobra = meta - v;
    const txt = meta > 0 ? (sobra >= 0 ? `faltam ${fmt(Math.round(sobra))} ${un}` : `passou ${fmt(Math.round(-sobra))} ${un}`) : 'sem meta';
    return `<div class="mc hj-mc"><div class="mc-top"><span>${esc(titulo)}</span><b>${fmt(Math.round(v))}${meta > 0 ? ' / ' + fmt(Math.round(meta)) : ''} ${esc(un)}</b><em>${esc(txt)}</em></div><div class="bar thin${sobra < 0 ? ' over' : ''}"><i data-w="${pct}"></i></div></div>`;
  }
  function larguras(el) { el.querySelectorAll('[data-w]').forEach(i => { i.style.width = Math.max(0, Math.min(100, Number(i.dataset.w) || 0)) + '%'; }); }

  function render() {
    const d = diario(), p = perfil(), hoje = todayISO(), s = getState();
    if (!d || !p) return;
    const h = new Date().getHours();
    $('hjData').textContent = fmtDate(hoje);
    $('hjSaud').textContent = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
    const t = d.totalDoDia(hoje), m = p.metaDoDia(hoje);
    $('hjDieta').innerHTML = m ? barra('Calorias', t.kcal, m.calorias, 'kcal') + barra('Proteína', t.proteina, m.proteina_g, 'g')
      : `<p class="hint">Defina objetivo e metas no <a href="#perfil" data-goto="perfil">Perfil</a> para ver o que falta hoje.</p>` + barra('Calorias', t.kcal, 0, 'kcal');
    larguras($('hjDieta'));
    const ag = d.aguaDoDia(hoje), am = d.aguaMeta();
    $('hjAgua').innerHTML = barra('Água', ag, am, 'ml'); larguras($('hjAgua'));
    const reg = p.ultimoPeso ? p.ultimoPeso() : null, ult = reg ? reg.value : null;
    $('hjPesoAtual').textContent = ult ? String(Math.round(ult * 10) / 10).replace('.', ',') + ' kg' : 'sem registro';
    const feitos = s.treinos.filter(x => x.date === hoje), feitoAtlas = !!(s.done && s.done[hoje]);
    $('hjTreino').innerHTML = s.ativo ? `<p>Treino em andamento: <b>${esc(s.ativo.nome)}</b></p>`
      : feitos.length ? feitos.map(x => `<p>✓ <b>${esc(x.nome)}</b> · ${x.series} séries · ${fmt(x.volume_kg)} kg</p>`).join('')
      : feitoAtlas ? '<p>✓ Treino de hoje feito.</p>' : '<p>Nenhum treino hoje ainda.</p>';
    $('hjIrTreino').textContent = s.ativo ? 'Continuar treino' : 'Abrir treino';
  }

  $('hjReg').addEventListener('click', () => { go('diario'); $('dgRegistrar').click(); });
  $('hjRep').addEventListener('click', () => { go('diario'); $('dgRegistrar').click(); const b = document.querySelector('#rgMenu [data-rg="repetir"]'); if (b) b.click(); });
  $('hjIrTreino').addEventListener('click', () => { go('treino'); if (getState().ativo) $('trContinuar').click(); });
  document.querySelectorAll('[data-agua]').forEach(b => b.addEventListener('click', () => { diario().somarAgua(Number(b.dataset.agua)); toast('Água registrada.'); }));
  $('hjPesoBtn').addEventListener('click', () => {
    const v = Number($('hjPesoIn').value);
    if (!Number.isFinite(v) || v < 30 || v > 300) { toast('Digite um peso entre 30 e 300 kg.'); return; }
    const hoje = todayISO(), s = getState(), ja = s.entries.find(x => ehPeso(x) && x.date === hoje);
    if (ja) { ja.value = v; ja.updatedAt = Date.now(); } else addEntry({ name: 'Peso corporal', category: 'Corpo', unit: 'kg', value: v, date: hoje });
    $('hjPesoIn').value = ''; save(); toast('Peso registrado.');
  });
  $('hjPesoIn').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); $('hjPesoBtn').click(); } });
  /* ---------- Pergunte ao ATLAS ---------- */
  const P = window.AtlasPergunta;
  function resumo() {
    const s = getState(), d = diario(), p = perfil(), hoje = todayISO(), r = { objetivo: s.perfil && s.perfil.objetivo };
    const t = d.totalDoDia(hoje), m = p.metaDoDia(hoje), desde = ctx.addDays(hoje, -6);
    Object.assign(r, { kcal_hoje: t.kcal, proteina_hoje: t.proteina, carbo_hoje: t.carbo, gordura_hoje: t.gordura, agua_hoje_ml: d.aguaDoDia(hoje), agua_meta_ml: d.aguaMeta() });
    if (m) Object.assign(r, { meta_kcal: m.calorias, meta_proteina: m.proteina_g, meta_carbo: m.carbo_g, meta_gordura: m.gordura_g });
    const pesos = s.entries.filter(ehPeso).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
    if (pesos.length) { r.peso_kg = pesos.at(-1).value; const ref = pesos.filter(x => x.date <= desde).at(-1); if (ref) r.peso_delta_7d = pesos.at(-1).value - ref.value; }
    const trs = s.treinos.filter(x => x.date >= desde);
    Object.assign(r, { treinos_7d: trs.length, series_7d: trs.reduce((n, x) => n + x.series, 0), volume_7d_kg: trs.reduce((n, x) => n + x.volume_kg, 0) });
    let ok = 0; for (let i = 0; i < 7; i++) { const dia = ctx.addDays(hoje, -i), md = p.metaDoDia(dia), td = d.totalDoDia(dia); if (md && td.kcal > 0 && Math.abs(td.kcal - md.calorias) <= md.calorias * 0.1) ok++; }
    r.dias_na_meta_7d = ok;
    return P.limparResumo(r);
  }
  let perguntando = false;
  async function perguntar(txt) {
    txt = String(txt || '').trim(); if (txt.length < 3 || perguntando) return;
    const out = $('pgResp'), r = resumo();
    if (P.bloqueada(txt)) { out.textContent = P.AVISO_MEDICO; return; }
    const exata = P.responderPorCodigo(txt, r);                    // número: responde aqui, sem rede nem IA
    if (exata) { out.textContent = exata; return; }
    perguntando = true; $('pgBtn').disabled = true; out.textContent = 'Pensando…';
    try {
      const resp = await fetch('/api/nutricao/pergunta', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pergunta: txt, resumo: r }) });
      if (resp.status === 401) { location.replace('/login.html'); return; }
      const j = await resp.json().catch(() => ({}));
      out.textContent = resp.ok && j.resposta ? String(j.resposta).slice(0, 1200) : (j.error || 'Não consegui responder agora.');
    } catch { out.textContent = 'Sem conexão com o servidor. Tente de novo depois.'; }
    finally { perguntando = false; $('pgBtn').disabled = false; }
  }
  $('pgBtn').addEventListener('click', () => perguntar($('pgIn').value));
  $('pgIn').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); perguntar($('pgIn').value); } });
  $('pgChips').addEventListener('click', ev => { const b = ev.target.closest('[data-q]'); if (b) { $('pgIn').value = b.dataset.q; perguntar(b.dataset.q); } });

  return { render };
});
