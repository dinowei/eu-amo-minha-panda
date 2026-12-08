/* ATLAS — Acompanhamento (no Painel): peso ao longo do tempo, calorias/macros por dia
   contra a meta, aderência semanal e projeção da meta no ritmo atual. */
(window.AtlasModules = window.AtlasModules || []).push(function acompanha(ctx) {
  'use strict';
  const { $, esc, fmt, fmtDate, fmtShort, todayISO, ts, addDays, getState, save, toast, addEntry } = ctx;
  const A = window.AtlasAcomp;

  const ehPeso = x => x.unit === 'kg' && x.name.toLocaleLowerCase('pt-BR') === 'peso corporal';
  function pesos() {
    const porDia = new Map();
    for (const x of getState().entries.filter(ehPeso).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)) porDia.set(x.date, x);
    return [...porDia.values()].map(x => ({ date: x.date, valor: x.value }));
  }
  const metas = () => (ctx.mods.perfil && ctx.mods.perfil.metasAtuais()) || null;

  /* ---------- peso ---------- */
  function graficoPeso(lista, alvo) {
    if (lista.length < 2) return '<p class="hint small">Registre pelo menos duas pesagens para ver o gráfico.</p>';
    const W = 520, H = 210, L = 40, R = 14, T = 14, B = 26;
    const vals = lista.map(p => p.valor); let min = Math.min(...vals), max = Math.max(...vals);
    if (Number.isFinite(alvo)) { min = Math.min(min, alvo); max = Math.max(max, alvo); }
    if (min === max) { min -= 1; max += 1; }
    const pad = (max - min) * 0.12; min -= pad; max += pad;
    const t0 = ts(lista[0].date), span = ts(lista.at(-1).date) - t0 || 1;
    const x = p => L + (ts(p.date) - t0) / span * (W - L - R), y = v => T + (1 - (v - min) / (max - min)) * (H - T - B);
    let s = `<svg class="big" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico do peso corporal">`;
    for (let i = 0; i <= 3; i++) {
      const v = min + (max - min) * i / 3, yy = y(v);
      s += `<line x1="${L}" x2="${W - R}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" stroke="rgba(255,255,255,.07)"/><text x="${L - 6}" y="${(yy + 3.5).toFixed(1)}" fill="#7c837d" font-size="10" text-anchor="end">${fmt(Math.round(v * 10) / 10)}</text>`;
    }
    if (Number.isFinite(alvo)) {
      const gy = y(alvo);
      s += `<line x1="${L}" x2="${W - R}" y1="${gy.toFixed(1)}" y2="${gy.toFixed(1)}" stroke="#ffd166" stroke-dasharray="5 4" stroke-width="1.4"/><text x="${W - R}" y="${(gy - 5).toFixed(1)}" fill="#ffd166" font-size="10" text-anchor="end">alvo ${fmt(alvo)} kg</text>`;
    }
    const pts = lista.map(p => `${x(p).toFixed(1)},${y(p.valor).toFixed(1)}`).join(' ');
    s += `<polyline points="${pts}" fill="none" stroke="#b6f23a" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
    lista.forEach(p => { s += `<circle cx="${x(p).toFixed(1)}" cy="${y(p.valor).toFixed(1)}" r="3.2" fill="#0d0f0d" stroke="#b6f23a" stroke-width="2"><title>${fmtShort(p.date)} · ${fmt(p.valor)} kg</title></circle>`; });
    s += `<text x="${L}" y="${H - 8}" fill="#7c837d" font-size="10">${fmtShort(lista[0].date)}</text><text x="${W - R}" y="${H - 8}" fill="#7c837d" font-size="10" text-anchor="end">${fmtShort(lista.at(-1).date)}</text></svg>`;
    return s;
  }

  function projecaoHTML(lista) {
    const p = getState().perfil, alvo = p && p.peso_alvo_kg;
    const pr = A.projetar({ pesos: lista, alvo: alvo ?? NaN, hoje: todayISO() });
    const sem = x => `${x > 0 ? '+' : '−'}${fmt(Math.abs(x))} kg/sem`;
    const msgs = {
      sem_alvo: 'Defina um peso-alvo no Perfil para ver a projeção.',
      sem_dados: 'Registre pesagens por pelo menos uma semana para estimar seu ritmo.',
      atingida: `Você está no peso-alvo (${fmt(pr.atual)} kg). Mantenha.`,
      sem_tendencia: `Seu peso está estável (${pr.kgPorSemana !== undefined ? sem(pr.kgPorSemana) : ''}). Sem previsão de chegada ao alvo.`,
      oposta: `Seu peso está indo na direção contrária da meta (${pr.kgPorSemana !== undefined ? sem(pr.kgPorSemana) : ''}).`,
      muito_longe: `No ritmo atual (${pr.kgPorSemana !== undefined ? sem(pr.kgPorSemana) : ''}), a meta fica a mais de 10 anos.`,
      ok: `No ritmo atual (<b>${pr.kgPorSemana !== undefined ? sem(pr.kgPorSemana) : ''}</b>) você chega a ${fmt(alvo)} kg em <b>${fmtDate(pr.data)}</b> (${pr.semanas} semanas).`
    };
    let extra = '';
    const m = metas();
    if (pr.status === 'ok' && m && m.data_estimada && m.semanas_estimadas) {
      const atraso = pr.semanas - m.semanas_estimadas;
      extra = Math.abs(atraso) <= 2 ? '<span class="badge ok">no ritmo planejado</span>'
        : atraso > 0 ? `<span class="badge stale">${atraso} semanas atrás do plano</span>` : `<span class="badge ok">${-atraso} semanas à frente</span>`;
    }
    return `<p class="ac-proj">${msgs[pr.status]} ${extra}</p>`;
  }

  /* ---------- calorias e aderência ---------- */
  function diasKcal(n) {
    const hoje = todayISO(), out = [];
    for (let i = n - 1; i >= 0; i--) {
      const d = addDays(hoje, -i), t = ctx.mods.diario ? ctx.mods.diario.totalDoDia(d) : { kcal: 0, proteina: 0 };
      const mm = ctx.mods.perfil ? ctx.mods.perfil.metaDoDia(d) : null;   // a meta que valia NAQUELE dia
      out.push({ date: d, kcal: t.kcal, proteina: t.proteina, meta: mm ? mm.calorias : null, metaProt: mm ? mm.proteina_g : null });
    }
    return out;
  }
  function graficoKcal(dias, meta) {
    const W = 520, H = 190, L = 40, R = 10, T = 14, B = 24;
    const max = Math.max(meta ? meta * 1.3 : 0, ...dias.map(d => d.kcal), 500);
    const y = v => T + (1 - v / max) * (H - T - B), bw = (W - L - R) / dias.length;
    let s = `<svg class="big" viewBox="0 0 ${W} ${H}" role="img" aria-label="Calorias por dia">`;
    for (let i = 0; i <= 3; i++) { const v = max * i / 3, yy = y(v); s += `<line x1="${L}" x2="${W - R}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" stroke="rgba(255,255,255,.07)"/><text x="${L - 6}" y="${(yy + 3.5).toFixed(1)}" fill="#7c837d" font-size="10" text-anchor="end">${fmt(Math.round(v))}</text>`; }
    dias.forEach((d, i) => {
      if (d.kcal <= 0) return;
      const st = d.meta ? A.aderenciaDia(d.kcal, d.meta) : 'dentro';
      const cor = st === 'dentro' ? '#b6f23a' : st === 'acima' ? '#ffd166' : '#7c837d';
      const x = L + i * bw + bw * 0.18, h = (H - B) - y(d.kcal);
      s += `<rect x="${x.toFixed(1)}" y="${y(d.kcal).toFixed(1)}" width="${(bw * 0.64).toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${cor}"><title>${fmtShort(d.date)} · ${fmt(d.kcal)} kcal</title></rect>`;
    });
    // linha da meta em degraus: cada dia usa a meta vigente naquele dia
    let ult = null;
    dias.forEach((d, i) => {
      if (!d.meta) return;
      const gy = y(d.meta), x1 = L + i * bw, x2 = x1 + bw;
      s += `<line x1="${x1.toFixed(1)}" x2="${x2.toFixed(1)}" y1="${gy.toFixed(1)}" y2="${gy.toFixed(1)}" stroke="#ffd166" stroke-dasharray="5 4" stroke-width="1.4"/>`;
      ult = d.meta;
    });
    if (ult) s += `<text x="${W - R}" y="${(y(ult) - 5).toFixed(1)}" fill="#ffd166" font-size="10" text-anchor="end">meta ${fmt(ult)}</text>`;
    s += `<text x="${L}" y="${H - 7}" fill="#7c837d" font-size="10">${fmtShort(dias[0].date)}</text><text x="${W - R}" y="${H - 7}" fill="#7c837d" font-size="10" text-anchor="end">hoje</text></svg>`;
    return s;
  }
  function aderenciaHTML() {
    const m = metas();
    if (!m) return '<p class="hint small">Configure o <a href="#" class="lnk" data-goto="perfil">Perfil</a> para acompanhar a aderência às metas.</p>';
    const sete = diasKcal(7), r = A.resumoDias(sete, m.calorias);
    const prot = sete.filter(d => d.metaProt && d.proteina >= d.metaProt * 0.9).length;
    const hoje = todayISO(), ini = addDays(hoje, -6);
    const treinos = getState().treinos.filter(t => t.date >= ini && t.date <= hoje).length;
    return `<div class="pf-stats ac-stats">
      <div class="stat"><div class="k">Dentro da meta (7 dias)</div><div class="v">${r.dentro}/7</div><div class="d">${r.pct}% · ±10% das calorias</div></div>
      <div class="stat"><div class="k">Dias registrados</div><div class="v">${r.registrados}/7</div></div>
      <div class="stat"><div class="k">Proteína ≥ 90% da meta</div><div class="v">${prot}/7</div></div>
      <div class="stat"><div class="k">Treinos (7 dias)</div><div class="v">${treinos}</div></div></div>`;
  }

  function render() {
    const lista = pesos(), p = getState().perfil;
    $('acPeso').innerHTML = graficoPeso(lista, p && p.peso_alvo_kg);
    const ult = lista.at(-1);
    $('acPesoAtual').textContent = ult ? `${fmt(ult.valor)} kg · ${fmtDate(ult.date)}` : 'sem registro';
    $('acProj').innerHTML = projecaoHTML(lista);
    const m = metas();
    $('acKcal').innerHTML = graficoKcal(diasKcal(14), m && m.calorias);
    $('acAder').innerHTML = aderenciaHTML();
  }

  $('acPesoBtn').addEventListener('click', () => {
    const v = Number($('acPesoIn').value);
    if (!Number.isFinite(v) || v < 30 || v > 300) { toast('Digite um peso entre 30 e 300 kg.'); return; }
    const hoje = todayISO(), s = getState();
    const ja = s.entries.find(x => ehPeso(x) && x.date === hoje);
    if (ja) { ja.value = v; ja.updatedAt = Date.now(); } else addEntry({ name: 'Peso corporal', category: 'Corpo', unit: 'kg', value: v, date: hoje });
    $('acPesoIn').value = ''; save(); toast('Peso registrado.');
  });
  $('acPesoIn').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); $('acPesoBtn').click(); } });

  return { render };
});
