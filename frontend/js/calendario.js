/* ATLAS — calendário do mês (no Painel): dias dentro/fora da meta de calorias, dias de treino
   (feitos e planejados) e um resumo do dia ao tocar. Só leitura: nada é gravado aqui. */
(window.AtlasModules = window.AtlasModules || []).push(function calendario(ctx) {
  'use strict';
  const { $, esc, fmt, fmtDate, todayISO, getState, showOv } = ctx;
  const T = window.AtlasTreino;
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  let ano = Number(todayISO().slice(0, 4)), mes = Number(todayISO().slice(5, 7));
  const TOLERANCIA = 0.1;   // "dentro da meta" = dentro de ±10% das calorias

  const diario = () => ctx.mods.diario, perfil = () => ctx.mods.perfil;
  function statusDieta(iso) {
    const d = diario(), p = perfil(); if (!d || !p) return null;
    const t = d.totalDoDia(iso), m = p.metaDoDia(iso);
    if (!(t.kcal > 0) || !m || !(m.calorias > 0)) return null;
    return Math.abs(t.kcal - m.calorias) <= m.calorias * TOLERANCIA ? 'ok' : 'fora';
  }
  const treinosDo = iso => getState().treinos.filter(t => t.date === iso);

  function render() {
    const hoje = todayISO(), s = getState();
    const plan = T.planejadosATLAS(s.program && s.program.start);
    $('calTitulo').textContent = MESES[mes - 1] + ' ' + ano;
    const cab = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map(x => `<div class="cal-h">${x}</div>`).join('');
    const cel = T.calendarioMes(ano, mes).flat().map(c => {
      if (!c) return '<div class="cal-c vazio"></div>';
      const dieta = statusDieta(c.iso), fez = treinosDo(c.iso).length > 0 || !!(s.done && s.done[c.iso]);
      const plano = !fez && plan.has(c.iso) && c.iso >= hoje;
      return `<button type="button" class="cal-c${c.iso === hoje ? ' hoje' : ''}" data-dia="${c.iso}" aria-label="${esc(fmtDate(c.iso))}"><span class="cal-n">${c.dia}</span><span class="cal-pts">${dieta ? `<i class="cal-dot ${dieta}"></i>` : ''}${fez ? '<i class="cal-dot treino"></i>' : ''}${plano ? '<i class="cal-dot plano"></i>' : ''}</span></button>`;
    }).join('');
    $('calGrade').innerHTML = cab + cel;
  }

  function abrirDia(iso) {
    const d = diario(), p = perfil(), s = getState();
    const t = d ? d.totalDoDia(iso) : { kcal: 0, proteina: 0, carbo: 0, gordura: 0 }, m = p ? p.metaDoDia(iso) : null;
    const refs = d ? d.refeicoesDoDia(iso) : [];
    const pesoDia = s.entries.filter(x => x.unit === 'kg' && x.name.toLocaleLowerCase('pt-BR') === 'peso corporal' && x.date === iso).at(-1);
    const agua = d ? d.aguaDoDia(iso) : 0, trs = treinosDo(iso);
    const linha = (k, v) => `<div class="hrow"><div class="l"><div class="t">${esc(k)}</div></div><div class="r"><div class="val">${v}</div></div></div>`;
    $('diaTitle').textContent = fmtDate(iso);
    $('diaCorpo').innerHTML =
      linha('Calorias', `${fmt(Math.round(t.kcal))}${m ? ' / ' + fmt(m.calorias) : ''} kcal`) +
      linha('Proteína', `${fmt(Math.round(t.proteina))}${m ? ' / ' + fmt(m.proteina_g) : ''} g`) +
      linha('Refeições', String(refs.length)) + linha('Água', fmt(agua) + ' ml') +
      linha('Peso', pesoDia ? fmt(pesoDia.value) + ' kg' : '—') +
      (trs.length ? trs.map(x => linha(x.nome, `${x.series} séries · ${fmt(x.volume_kg)} kg`)).join('') : linha('Treino', s.done && s.done[iso] ? 'feito' : '—'));
    showOv('diaOv', true);
  }

  $('calGrade').addEventListener('click', ev => { const b = ev.target.closest('[data-dia]'); if (b) abrirDia(b.dataset.dia); });
  $('calAnt').addEventListener('click', () => { mes--; if (mes < 1) { mes = 12; ano--; } render(); });
  $('calProx').addEventListener('click', () => { mes++; if (mes > 12) { mes = 1; ano++; } render(); });
  $('diaFechar').addEventListener('click', () => showOv('diaOv', false));
  return { render };
});
