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
  return { render };
});
