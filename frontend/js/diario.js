/* ATLAS — Diário alimentar: foto ou texto -> IA identifica -> VOCÊ confirma -> soma no dia.
   A IA só identifica os alimentos; os números vêm da tabela nutricional no servidor. */
(window.AtlasModules = window.AtlasModules || []).push(function diario(ctx) {
  'use strict';
  const { $, esc, fmt, fmtDate, todayISO, addDays, getState, save, toast, ask, showOv, uid, SEC } = ctx;

  const TIPOS = { cafe: 'Café da manhã', almoco: 'Almoço', lanche: 'Lanche', jantar: 'Jantar', extra: 'Extra' };
  const ORDEM = Object.keys(TIPOS);
  const CAMPOS = ['kcal', 'proteina', 'carbo', 'gordura', 'fibra', 'acucar', 'sodio'];
  const ROT = { kcal: 'kcal', proteina: 'Proteína', carbo: 'Carboidrato', gordura: 'Gordura', fibra: 'Fibra', acucar: 'Açúcar', sodio: 'Sódio' };
  const UN = { kcal: '', proteina: ' g', carbo: ' g', gordura: ' g', fibra: ' g', acucar: ' g', sodio: ' mg' };
  const r1 = n => Math.round(n * 10) / 10;
  const RF = window.AtlasRefeicoes;
  const agoraHHMM = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

  let dia = todayISO();
  let edit = null;          // refeição em confirmação: { id, tipo, itens, texto, foto }
  let ocupado = false;

  /* ---------- contas (mesmo arredondamento do servidor) ---------- */
  function nutriDe(it) {
    const f = it.quantidade_g / 100, o = {};
    for (const c of CAMPOS) o[c] = c === 'kcal' || c === 'sodio' ? Math.round((it.por100g[c] || 0) * f) : r1((it.por100g[c] || 0) * f);
    return o;
  }
  function somar(itens) {
    const t = {};
    for (const c of CAMPOS) { const s = itens.reduce((a, i) => a + nutriDe(i)[c], 0); t[c] = c === 'kcal' || c === 'sodio' ? Math.round(s) : r1(s); }
    return t;
  }
  const refeicoesDoDia = d => getState().refeicoes.filter(m => m.date === d);
  const totalDoDia = d => somar(refeicoesDoDia(d).flatMap(m => m.itens));
  const metas = () => (ctx.mods.perfil && ctx.mods.perfil.metasAtuais()) || null;

  function tipoPorHora() {
    const h = new Date().getHours();
    return h < 10 ? 'cafe' : h < 15 ? 'almoco' : h < 18 ? 'lanche' : 'jantar';
  }
  function rotuloDia(d) {
    const hoje = todayISO();
    if (d === hoje) return 'Hoje';
    if (d === addDays(hoje, -1)) return 'Ontem';
    return 'Dia';
  }

  /* ---------- Meus alimentos: atalho local, antes de qualquer IA ---------- */
  const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const meus = () => getState().alimentos || [];
  function itemDeMeu(a, g) {
    return { nome: a.nome, quantidade_g: g || a.g_padrao, confianca: 1, fonte: a.fonte, taco_nome: null, acucar_estimado: false, sem_dados: false, por100g: Object.assign({}, a.por100g) };
  }
  /* o texto inteiro é "[quantidade] nome de um atalho"? Então não precisa de IA. */
  function acharMeu(texto) {
    const m = /^(?:(\d+(?:[.,]\d+)?)\s*(?:g|gr|gramas?|ml)?\s+)?(?:de\s+)?(.+)$/.exec(norm(texto).replace(/(\d)(g|ml)\b/, '$1 $2'));
    if (!m || m[2].length < 3) return null;
    const alvo = m[2], lista = meus();
    const exato = lista.filter(a => norm(a.nome) === alvo);
    const cand = exato.length ? exato : lista.filter(a => norm(a.nome).includes(alvo));
    if (cand.length !== 1) return null;
    const g = m[1] ? Math.min(3000, Math.max(1, Math.round(Number(m[1].replace(',', '.'))))) : null;
    return itemDeMeu(cand[0], g);
  }
  /* "comi 4 <produto>": atalho de rótulo com medida caseira/porção resolve local, sem IA (conta no shared/rotulo.js) */
  const PARADA = new Set(['comi', 'comeu', 'tomei', 'bebi', 'de', 'do', 'da', 'dos', 'das', 'o', 'a', 'os', 'as', 'ao', 'no', 'na']);
  const UNID = { unidade: 'unidades', unidades: 'unidades', un: 'unidades', porcao: 'porcoes', porcoes: 'porcoes', embalagem: 'embalagem', embalagens: 'embalagem',
    pacote: 'embalagem', pacotes: 'embalagem', g: 'gramas', gr: 'gramas', grama: 'gramas', gramas: 'gramas', ml: 'gramas' };
  function acharMeuRotulo(texto) {
    const t = ' ' + norm(texto).replace(/(\d)\s*(g|gr|ml)\b/g, '$1 $2') + ' ';
    for (const a of meus().filter(x => x.porcao_g).sort((x, y) => y.nome.length - x.nome.length)) {
      const n = norm(a.nome); if (!n || !t.includes(' ' + n + ' ')) continue;
      const palavras = t.replace(' ' + n + ' ', ' ').trim().split(' ').filter(w => w && !PARADA.has(w));
      const med = a.medida ? norm(a.medida.unidade) : '';
      const iu = palavras.findIndex(w => UNID[w] || (med && (w === med || w + 's' === med || w === med + 's')));
      let tipo = null;
      if (iu >= 0) { tipo = UNID[palavras[iu]] || 'unidades'; palavras.splice(iu, 1); }
      else tipo = a.medida ? 'unidades' : null;
      const valor = palavras.join(' ');
      if (!tipo || !valor) return null;
      const r = window.AtlasRotulo.analisar({ nome_produto: a.nome, porcao_g: a.porcao_g, medida: a.medida, porcoes_embalagem: a.porcoes_embalagem, por_porcao: null, por_100g: a.por100g }, { tipo, valor });
      return r.item ? { item: r.item, descricao: r.quantidade.descricao } : null;
    }
    return null;
  }
  function salvarAtalhoRotulo(it) {
    const s = getState(), info = it._atalho, a = meus().find(x => norm(x.nome) === norm(it.nome));
    const dados = { porcao_g: info.porcao_g, medida: info.medida, porcoes_embalagem: info.porcoes_embalagem };
    if (a) Object.assign(a, dados, { fonte: 'rotulo', por100g: Object.assign({}, it.por100g), atualizado: Date.now() });
    else if (s.alimentos.length < SEC.LIMITS.alimentos) s.alimentos.push(Object.assign({ id: uid(), nome: it.nome, g_padrao: it.quantidade_g, por100g: Object.assign({}, it.por100g), fonte: 'rotulo', usos: 0, atualizado: Date.now() }, dados));
  }

  function lembrarAlimentos(itens) {
    const s = getState(), agora = Date.now();
    for (const it of itens) {
      if (it.sem_dados || !(it.quantidade_g >= 1)) continue;
      const a = meus().find(x => norm(x.nome) === norm(it.nome));
      if (a) { a.g_padrao = it.quantidade_g; a.por100g = Object.assign({}, it.por100g); a.usos++; a.atualizado = agora; }
      else if (s.alimentos.length < SEC.LIMITS.alimentos) s.alimentos.push({ id: uid(), nome: it.nome, g_padrao: it.quantidade_g, por100g: Object.assign({}, it.por100g), fonte: it.fonte === 'manual' ? 'manual' : it.fonte, usos: 1, atualizado: agora });
    }
  }
  function renderMeus() {
    const l = meus().slice().sort((a, b) => b.usos - a.usos || b.atualizado - a.atualizado);
    $('dgMeus').innerHTML = l.length ? l.map(a => `<span class="chip meu"><button type="button" class="chip-btn" data-meu="${esc(a.id)}">${esc(a.nome)} · ${fmt(a.g_padrao)} g</button><button type="button" class="x" data-meu-rm="${esc(a.id)}" aria-label="Remover ${esc(a.nome)} dos atalhos">×</button></span>`).join('')
      : '<p class="hint small">Ainda vazio. Confirme uma refeição e os itens aparecem aqui.</p>';
  }
  $('dgMeus').addEventListener('click', ev => {
    const add = ev.target.closest('[data-meu]'), rm = ev.target.closest('[data-meu-rm]');
    const s = getState();
    if (rm) { s.alimentos = s.alimentos.filter(a => a.id !== rm.dataset.meuRm); save(); return; }
    if (!add) return;
    const a = meus().find(x => x.id === add.dataset.meu); if (!a) return;
    if (edit) { edit.itens.push(itemDeMeu(a)); itensSheet(); return; }
    abrirSheet({ id: null, date: dia, tipo: $('dgTipo').value, itens: [itemDeMeu(a)], texto: '', foto: null }, 'Meu alimento', 'Confirme antes de salvar');
  });

  /* ---------- tela do dia ---------- */
  function barra(rotulo, atual, meta, un) {
    const pct = meta > 0 ? Math.min(100, Math.round(atual / meta * 100)) : 0;
    const acima = meta > 0 && atual > meta * 1.05;
    return `<div class="mc"><div class="mc-top"><span>${rotulo}</span><b>${fmt(atual)}${meta ? ' / ' + fmt(meta) : ''}${un}</b><em>${meta ? pct + '%' : ''}</em></div>
      <div class="bar thin${acima ? ' over' : ''}"><i data-w="${pct}"></i></div></div>`;
  }

  function renderTotais() {
    const t = totalDoDia(dia), m = metas();
    const sem = !m ? `<p class="hint small">Sem metas ainda. <a href="#" class="lnk" data-goto="perfil">Configure seu perfil</a> para ver o progresso.</p>` : '';
    const restante = m ? m.calorias - t.kcal : null;
    $('dgTotais').innerHTML = `
      <div class="kcal"><b>${fmt(t.kcal)}</b><span>${m ? `de ${fmt(m.calorias)} kcal` : 'kcal no dia'}</span></div>
      ${m ? `<p class="hint">${restante >= 0 ? `Faltam ${fmt(restante)} kcal para a meta.` : `${fmt(-restante)} kcal acima da meta.`}</p>` : ''}
      <div class="macros">
        ${barra('Proteína', t.proteina, m && m.proteina_g, ' g')}
        ${barra('Carboidrato', t.carbo, m && m.carbo_g, ' g')}
        ${barra('Gordura', t.gordura, m && m.gordura_g, ' g')}
      </div>
      <div class="dia-extra"><span>Fibra <b>${fmt(t.fibra)} g</b></span><span>Açúcar <b>${fmt(t.acucar)} g</b></span><span>Sódio <b>${fmt(t.sodio)} mg</b></span></div>
      ${sem}`;
    $('dgTotais').querySelectorAll('[data-w]').forEach(i => { i.style.width = Math.max(0, Math.min(100, Number(i.dataset.w) || 0)) + '%'; });
  }

  function renderLista() {
    const ms = refeicoesDoDia(dia).sort((a, b) => ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo) || a.createdAt - b.createdAt);
    $('dgLista').innerHTML = ms.length ? ms.map(m => {
      const t = somar(m.itens);
      const est = m.itens.some(i => i.fonte === 'estimado' || i.sem_dados);
      return `<div class="meal" data-meal="${esc(m.id)}"><div class="meal-b">
          <div class="meal-t"><b>${TIPOS[m.tipo]}</b>${m.hora ? ` <span class="muted">${esc(m.hora)}</span>` : ''}${est ? '<span class="badge stale">estimado</span>' : ''}</div>
          <div class="meal-i">${m.itens.map(i => `${esc(i.nome)} (${fmt(i.quantidade_g)} g)`).join(' · ')}</div>
          <div class="meal-m">P ${fmt(t.proteina)} g · C ${fmt(t.carbo)} g · G ${fmt(t.gordura)} g</div>
        </div>
        <div class="meal-k"><b>${fmt(t.kcal)}</b><span>kcal</span>
          <div class="acts"><button class="btn secondary small" data-meal-edit="${esc(m.id)}" type="button">Editar</button><button class="btn danger small" data-meal-del="${esc(m.id)}" type="button">Excluir</button></div></div></div>`;
    }).join('') : '<div class="empty">Nenhuma refeição neste dia. Toque em + Registrar.</div>';
  }

  function renderDia() {
    $('dgEyebrow').textContent = rotuloDia(dia);
    $('dgData').textContent = fmtDate(dia);
    $('dgNext').disabled = dia >= todayISO();
    renderTotais(); renderLista(); renderMeus(); renderFila(); renderAgua();
    const st = ctx.iaStatus;
    $('dgIaInfo').textContent = st && st.ia === false
      ? 'A IA está desligada (falta NVIDIA_API_KEY no .env). Você ainda pode registrar à mão.'
      : 'A IA só identifica o que há no prato. Você confere tudo antes de salvar.';
  }

  /* ---------- confirmação ---------- */
  function totalSheet() {
    const t = somar(edit.itens);
    impactoSheet();
    $('mlTotais').innerHTML = `<div class="kcal"><b>${fmt(t.kcal)}</b><span>kcal nesta refeição</span></div>
      <div class="dia-extra"><span>Proteína <b>${fmt(t.proteina)} g</b></span><span>Carboidrato <b>${fmt(t.carbo)} g</b></span><span>Gordura <b>${fmt(t.gordura)} g</b></span><span>Fibra <b>${fmt(t.fibra)} g</b></span><span>Açúcar <b>${fmt(t.acucar)} g</b></span><span>Sódio <b>${fmt(t.sodio)} mg</b></span></div>`;
  }
  function impactoSheet() {
    const dataRef = edit.date || dia;
    const outras = refeicoesDoDia(dataRef).filter(m => m.id !== edit.id).flatMap(m => m.itens);
    const r = RF.impacto(somar(outras), somar(edit.itens), metas());
    const el = $('mlImpacto');
    el.classList.toggle('passou', Boolean(r.passou));
    el.textContent = r.temMetas ? r.texto : 'Configure o perfil para ver o impacto nas metas do dia.';
  }
  function itensSheet() {
    $('mlItens').innerHTML = edit.itens.length ? edit.itens.map((it, i) => {
      const n = nutriDe(it);
      const selo = it.fonte === 'taco' ? '<span class="badge ok">tabela</span>' : it.fonte === 'rotulo' ? '<span class="badge ok">rótulo</span>' : it.fonte === 'manual' ? '<span class="badge">à mão</span>' : '<span class="badge stale">estimado</span>';
      const duv = it.confianca < 0.5 ? '<span class="badge stale">confira</span>' : '';
      const sem = it.sem_dados ? '<div class="ml-sem">Sem dados nutricionais: as calorias estão zeradas. Remova ou preencha à mão.</div>' : '';
      const bx = RF.baixa(it) ? ' baixa' : '';
      const esc3 = [0.5, 1, 2].map(f => `<button type="button" class="esc${RF.escalar(it, f) === it.quantidade_g ? ' on' : ''}" data-esc="${i}:${f}" aria-label="${f === 0.5 ? 'Metade' : f === 1 ? 'Porção original' : 'Dobro'} de ${esc(it.nome)}">${f === 0.5 ? '½' : f + '×'}</button>`).join('');
      return `<div class="ml-item${bx}"><div class="ml-nome"><b>${esc(it.nome)}</b> ${selo} ${duv}
          <div class="ml-sub">${it.taco_nome ? esc(it.taco_nome) + ' · ' : ''}<span data-kcal="${i}">${fmt(n.kcal)}</span> kcal</div>${sem}<div class="ml-esc" role="group" aria-label="Porção rápida">${esc3}</div></div>
        <label class="ml-g"><input type="number" inputmode="decimal" min="1" max="3000" step="1" value="${it.quantidade_g}" data-g="${i}" aria-label="Gramas de ${esc(it.nome)}" /><span>g</span></label>
        <button class="icon-btn sm" type="button" data-rm="${i}" aria-label="Remover ${esc(it.nome)}"><svg><use href="#i-close"/></svg></button></div>`;
    }).join('') : '<div class="empty">Nenhum item. Busque abaixo ou adicione à mão.</div>';
    totalSheet();
  }
  function abrirSheet(e, titulo, eyebrow) {
    showOv('regOv', false);
    e.itens = RF.ordenarPorConfianca(e.itens.map(it => Object.assign(it, { base_g: it.base_g || it.quantidade_g })));
    edit = e;
    $('mlTitle').textContent = titulo; $('mlEyebrow').textContent = eyebrow;
    $('mlTipo').value = e.tipo; $('mlHora').value = e.hora || agoraHHMM();
    const foto = $('mlFoto');
    if (e.foto) { foto.src = e.foto; foto.classList.remove('hidden'); } else { foto.removeAttribute('src'); foto.classList.add('hidden'); }
    const av = $('mlAviso');
    av.textContent = e.aviso || ''; av.classList.toggle('hidden', !e.aviso);
    $('mlBusca').value = ''; $('mlResultados').innerHTML = '';
    itensSheet(); showOv('mealOv', true);
  }
  function fecharSheet() { showOv('mealOv', false); edit = null; $('mlFoto').removeAttribute('src'); }

  $('mlItens').addEventListener('input', ev => {
    const inp = ev.target.closest('[data-g]'); if (!inp || !edit) return;
    const i = Number(inp.dataset.g), v = Number(inp.value);
    if (!Number.isFinite(v) || v < 1) return;
    edit.itens[i].quantidade_g = Math.min(3000, Math.round(v));
    const el = $('mlItens').querySelector(`[data-kcal="${i}"]`); if (el) el.textContent = fmt(nutriDe(edit.itens[i]).kcal);
    totalSheet();
  });
  $('mlItens').addEventListener('click', ev => {
    const b = ev.target.closest('[data-rm]'); if (!b || !edit) return;
    edit.itens.splice(Number(b.dataset.rm), 1); itensSheet();
  });
  $('mlTipo').addEventListener('change', () => { if (edit) edit.tipo = $('mlTipo').value; });
  $('mlHora').addEventListener('change', () => { if (edit) edit.hora = RF.horaValida($('mlHora').value); });
  $('mlItens').addEventListener('click', ev => {
    const b = ev.target.closest('[data-esc]'); if (!b || !edit) return;
    const [i, f] = b.dataset.esc.split(':'), it = edit.itens[Number(i)]; if (!it) return;
    it.quantidade_g = RF.escalar(it, Number(f)); itensSheet();
  });

  async function buscar() {
    const q = $('mlBusca').value.trim(); if (q.length < 2) return;
    edit.locais = meus().filter(a => norm(a.nome).includes(norm(q))).slice(0, 6);
    const locais = edit.locais.map((a, i) => `<button type="button" class="chip" data-meu-add="${i}">★ ${esc(a.nome)} <span class="muted">${fmt(a.g_padrao)} g</span></button>`).join('');
    try {
      const r = await fetch('/api/nutricao/buscar?q=' + encodeURIComponent(q), { credentials: 'same-origin' });
      if (r.status === 401) { location.replace('/login.html'); return; }
      const j = await r.json();
      edit.achados = j.resultados || [];
      $('mlResultados').innerHTML = locais + (edit.achados.length
        ? edit.achados.map((a, i) => `<button type="button" class="chip" data-add="${i}">${esc(a.nome)} <span class="muted">${fmt(a.kcal)} kcal/100 g</span></button>`).join('')
        : (locais ? '' : '<p class="hint small">Nada encontrado na tabela. Use “Adicionar à mão”.</p>'));
    } catch { $('mlResultados').innerHTML = locais; if (!locais) toast('Não consegui buscar agora.'); }
  }
  $('mlBuscar').addEventListener('click', buscar);
  $('mlBusca').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); buscar(); } });
  $('mlResultados').addEventListener('click', ev => {
    const l = ev.target.closest('[data-meu-add]');
    if (l && edit) { const a = (edit.locais || [])[Number(l.dataset.meuAdd)]; if (a) { edit.itens.push(itemDeMeu(a)); $('mlResultados').innerHTML = ''; $('mlBusca').value = ''; itensSheet(); } return; }
    const b = ev.target.closest('[data-add]'); if (!b || !edit) return;
    const a = edit.achados[Number(b.dataset.add)]; if (!a) return;
    edit.itens.push({ nome: a.nome, quantidade_g: 100, confianca: 1, fonte: 'taco', taco_nome: null, acucar_estimado: true, sem_dados: false,
      por100g: { kcal: a.kcal || 0, proteina: a.proteina || 0, carbo: a.carbo || 0, gordura: a.gordura || 0, fibra: a.fibra || 0, acucar: 0, sodio: a.sodio || 0 } });
    $('mlResultados').innerHTML = ''; $('mlBusca').value = ''; itensSheet();
  });

  /* item à mão: totais informados viram valores por 100 g */
  function abrirManual() {
    ['mnNome', 'mnG', 'mnKcal', 'mnP', 'mnC', 'mnGo'].forEach(id => { $(id).value = ''; });
    showOv('manualOv', true); setTimeout(() => $('mnNome').focus(), 100);
  }
  $('dgManual').addEventListener('click', () => {
    showOv('regOv', false);
    if (!edit) { edit = { id: null, tipo: $('dgTipo').value, itens: [], texto: '', foto: null, aberto: false }; abrirSheet(edit, 'Refeição à mão', 'Novo'); }
    abrirManual();
  });
  $('mnNao').addEventListener('click', () => showOv('manualOv', false));
  $('mnSim').addEventListener('click', () => {
    const nome = $('mnNome').value.trim(), g = Number($('mnG').value), kcal = Number($('mnKcal').value);
    if (!nome || !(g >= 1) || !(kcal >= 0) || $('mnKcal').value === '') { toast('Preencha nome, quantidade e calorias.'); return; }
    const f = 100 / g, n = id => Math.max(0, Number($(id).value) || 0) * f;
    edit.itens.push({ nome: nome.slice(0, 80), quantidade_g: Math.min(3000, Math.round(g)), confianca: 1, fonte: 'manual', taco_nome: null, acucar_estimado: false, sem_dados: false,
      por100g: { kcal: Math.min(950, kcal * f), proteina: Math.min(100, n('mnP')), carbo: Math.min(100, n('mnC')), gordura: Math.min(100, n('mnGo')), fibra: 0, acucar: 0, sodio: 0 } });
    showOv('manualOv', false); itensSheet();
  });

  $('mlSalvar').addEventListener('click', () => {
    if (!edit || !edit.itens.length) { toast('Adicione pelo menos um item.'); return; }
    const s = getState();
    const m = SEC.sanitizeRefeicoes([{ id: edit.id || uid(), date: edit.date || dia, tipo: edit.tipo, hora: RF.horaValida($('mlHora').value), itens: edit.itens, texto: edit.texto, createdAt: edit.createdAt || Date.now() }])[0];
    if (!m) { toast('Refeição inválida.'); return; }
    const i = s.refeicoes.findIndex(x => x.id === m.id);
    if (i >= 0) s.refeicoes[i] = m; else s.refeicoes.push(m);
    edit.itens.filter(i => i._atalho).forEach(salvarAtalhoRotulo);
    lembrarAlimentos(m.itens);
    if (edit.pendenteId) filaRemover(edit.pendenteId);
    fecharSheet(); save(); toast('Refeição salva.');
  });
  $('mlCancelar').addEventListener('click', fecharSheet);
  $('mlFechar').addEventListener('click', fecharSheet);
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape') return;
    if ($('comboOv').classList.contains('on')) showOv('comboOv', false);
    else if ($('manualOv').classList.contains('on')) showOv('manualOv', false);
    else if ($('rotOv').classList.contains('on')) fecharRotulo();
    else if ($('mealOv').classList.contains('on')) fecharSheet();
    else if ($('regOv').classList.contains('on')) showOv('regOv', false);
  });

  /* ---------- editar / excluir ---------- */
  $('dgLista').addEventListener('click', ev => {
    const ed = ev.target.closest('[data-meal-edit]'), del = ev.target.closest('[data-meal-del]');
    const s = getState();
    if (ed) {
      const m = s.refeicoes.find(x => x.id === ed.dataset.mealEdit); if (!m) return;
      abrirSheet({ id: m.id, date: m.date, tipo: m.tipo, hora: m.hora, itens: JSON.parse(JSON.stringify(m.itens)), texto: m.texto, createdAt: m.createdAt, foto: null }, 'Editar refeição', TIPOS[m.tipo]);
    } else if (del) {
      const m = s.refeicoes.find(x => x.id === del.dataset.mealDel); if (!m) return;
      ask('Excluir refeição?', 'Você poderá desfazer logo em seguida.', 'Excluir').then(ok => {
        if (!ok) return;
        s.refeicoes = s.refeicoes.filter(x => x.id !== m.id); save();
        toast('Refeição excluída.', () => { s.refeicoes.push(m); save(); toast('Restaurada.'); });
      });
    }
  });

  /* ---------- análise por IA ---------- */
  function lerImagem(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const k = Math.min(1, 1024 / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        let q = 0.82, out = c.toDataURL('image/jpeg', q);
        while (out.length > 4_500_000 && q > 0.4) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
        resolve(out);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('imagem')); };
      img.src = url;
    });
  }

  /* ---------- fila offline (IndexedDB) ---------- */
  const fila = window.AtlasFila;
  let filaCache = [];
  async function filaRecarregar() { try { filaCache = fila ? await fila.listar() : []; } catch { filaCache = []; } renderFila(); }
  function filaRemover(id) { if (fila) fila.remover(id).then(filaRecarregar).catch(() => {}); }
  function renderFila() {
    $('dgFilaBox').classList.toggle('hidden', !filaCache.length);
    const fora = iaVolta > Date.now();
    $('dgFilaInfo').textContent = fora ? msgIaIndisponivel() : '';
    $('dgFilaInfo').classList.toggle('hidden', !fora);
    $('dgFila').innerHTML = filaCache.map(p => `<div class="fila-it">${p.imagem ? `<img alt="" src="${esc(p.imagem)}" />` : ''}
      <div class="fi-b"><b>${esc(TIPOS[p.tipo] || 'Refeição')}</b> · ${esc(fmtDate(p.date))}<br><span class="muted">${p.status === 'pronto' ? 'Análise pronta: revise e confirme.' : p.texto ? esc(p.texto.slice(0, 60)) : 'Foto aguardando análise.'}</span></div>
      <div class="acts">${p.status === 'pronto' ? `<button class="btn small" type="button" data-f-rev="${esc(p.id)}">Revisar</button>` : `<button class="btn secondary small" type="button" data-f-tent="${esc(p.id)}">Tentar agora</button>`}
        <button class="btn danger small" type="button" data-f-del="${esc(p.id)}">Descartar</button></div></div>`).join('');
  }
  /* disjuntor aberto no servidor: mostra por quanto tempo e volta sozinho a tentar quando passar */
  let iaVolta = 0, iaTimer = null;
  const hhmm = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  function marcarIaIndisponivel(segundos) {
    iaVolta = Date.now() + segundos * 1000;
    clearTimeout(iaTimer);
    iaTimer = setTimeout(() => { iaVolta = 0; renderFila(); toast('A IA voltou. Tentando as pendentes.'); tentarPendentes(true); }, Math.min(segundos * 1000 + 500, 2147483000));
    renderFila();
  }
  const msgIaIndisponivel = () => `IA indisponível por mais ${Math.max(1, Math.ceil((iaVolta - Date.now()) / 60000))} min; volta por volta das ${hhmm(iaVolta)}.`;
  async function enfileirar(imagem, texto) {
    if (!fila) return false;
    try { await fila.adicionar({ id: uid(), imagem: imagem || null, texto, tipo: $('dgTipo').value, date: dia, dica: modoReg === 'rotulo' ? 'rotulo' : 'prato' }); await filaRecarregar(); return true; }
    catch { return false; }
  }

  /* chama a análise; devolve { itens, aviso } ou { falhaTemporaria } ou { erro } */
  async function chamarAnalise(imagem, texto, tipo, dica) {
    let r;
    try {
      r = await fetch('/api/nutricao/analisar', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imagem: imagem || undefined, texto: texto || undefined, refeicao: tipo, dica: imagem ? dica : undefined })
      });
    } catch { return { falhaTemporaria: 'Sem conexão com o servidor.' }; }
    if (r.status === 401) { location.replace('/login.html'); return { erro: '' }; }
    const j = await r.json().catch(() => ({}));
    if (r.status >= 500) return { falhaTemporaria: j.error || 'A IA não respondeu agora.', voltaEmS: Number(j.volta_em_s) > 0 ? Number(j.volta_em_s) : 0 };
    if (!r.ok) return { erro: j.error || 'Não consegui analisar agora.' };
    if (j.modo === 'rotulo') return { modo: 'rotulo', dados: j };
    const itens = (j.itens || []).map(i => ({ nome: i.nome, quantidade_g: i.quantidade_g, confianca: i.confianca, fonte: i.fonte, taco_nome: i.taco_nome, acucar_estimado: i.acucar_estimado, sem_dados: i.sem_dados, por100g: i.por100g }));
    const aviso = !itens.length ? (j.observacoes || 'A IA não identificou alimentos. Adicione abaixo.') : (j.observacoes || '');
    return { itens: SEC.sanitizeRefeicoes([{ id: 'x', date: dia, tipo: 'extra', itens }])[0]?.itens || [], aviso };
  }

  async function analisar(imagem) {
    if (ocupado) return;
    const texto = $('dgTexto').value.trim();
    if (!imagem && !texto) { toast('Tire uma foto ou descreva o que comeu.'); return; }
    // 1) atalho local: se o texto é um dos "Meus alimentos", nem chama a IA
    if (!imagem) {
      const rt = acharMeuRotulo(texto);
      if (rt) {
        $('dgTexto').value = '';
        abrirSheet({ id: null, date: dia, tipo: $('dgTipo').value, itens: [rt.item], texto, foto: null, aviso: `Vindo de “Meus alimentos” (sem IA): ${rt.descricao}.` }, 'Do seu atalho:', 'Confirme antes de salvar');
        return;
      }
      const meu = acharMeu(texto);
      if (meu) {
        $('dgTexto').value = '';
        abrirSheet({ id: null, date: dia, tipo: $('dgTipo').value, itens: [meu], texto, foto: null, aviso: 'Vindo de “Meus alimentos” (sem IA).' }, 'Do seu atalho:', 'Confirme antes de salvar');
        return;
      }
    }
    ocupado = true; document.body.classList.add('busy');
    $('dgIaInfo').textContent = 'Analisando… isso leva alguns segundos.';
    try {
      const res = await chamarAnalise(imagem, texto, $('dgTipo').value, modoReg === 'rotulo' ? 'rotulo' : 'prato');
      if (res.erro !== undefined) { if (res.erro) toast(res.erro); return; }
      if (res.falhaTemporaria) {
        if (res.voltaEmS) marcarIaIndisponivel(res.voltaEmS);
        const guardou = await enfileirar(imagem, texto);
        toast(guardou ? res.falhaTemporaria + ' Guardei como pendente neste aparelho; tento de novo depois.' : res.falhaTemporaria);
        if (guardou) { $('dgTexto').value = ''; limparFoto(); showOv('regOv', false); }
        return;
      }
      if (res.modo === 'rotulo') abrirRotulo(res.dados, imagem, texto, null, dia, $('dgTipo').value);
      else abrirSheet({ id: null, date: dia, tipo: $('dgTipo').value, itens: res.itens, texto, foto: imagem || null, aviso: res.aviso }, 'A IA entendeu:', 'Confirme antes de salvar');
      $('dgTexto').value = ''; limparFoto();
    } finally { ocupado = false; document.body.classList.remove('busy'); renderDia(); }
  }

  /* tenta de novo as pendentes (uma por vez). Resultado vira "pronto": só entra no diário depois de você confirmar. */
  let tentando = false, ultimaTentativa = 0;
  async function tentarPendentes(forcar) {
    if (tentando || !fila || (!forcar && Date.now() - ultimaTentativa < 60000)) return;
    if (iaVolta > Date.now()) { if (forcar) toast(msgIaIndisponivel()); return; }
    tentando = true; ultimaTentativa = Date.now();
    try {
      for (const p of filaCache.filter(x => x.status === 'pendente')) {
        const res = await chamarAnalise(p.imagem, p.texto, p.tipo, p.dica);
        if (res.falhaTemporaria) { if (res.voltaEmS) { marcarIaIndisponivel(res.voltaEmS); if (forcar) toast(msgIaIndisponivel()); } else if (forcar) toast(res.falhaTemporaria); break; }
        p.tentativas++;
        if (res.erro !== undefined) { if (p.tentativas >= 3) await fila.remover(p.id); else await fila.atualizar(p); continue; }
        p.status = 'pronto'; p.resultado = res.modo === 'rotulo' ? { modo: 'rotulo', dados: res.dados } : { itens: res.itens, aviso: res.aviso };
        await fila.atualizar(p); toast('Uma análise pendente ficou pronta. Revise no Diário.');
      }
    } catch { /* fila indisponível: ignora */ }
    finally { tentando = false; await filaRecarregar(); }
  }
  $('dgFila').addEventListener('click', ev => {
    const rev = ev.target.closest('[data-f-rev]'), tent = ev.target.closest('[data-f-tent]'), del = ev.target.closest('[data-f-del]');
    if (tent) { tentarPendentes(true); return; }
    if (del) { filaRemover(del.dataset.fDel); return; }
    if (rev) {
      const p = filaCache.find(x => x.id === rev.dataset.fRev); if (!p || !p.resultado) return;
      if (p.resultado.modo === 'rotulo') { abrirRotulo(p.resultado.dados, p.imagem, p.texto || '', p.id, p.date, p.tipo); return; }
      abrirSheet({ id: null, date: p.date, tipo: p.tipo, itens: p.resultado.itens, texto: p.texto || '', foto: p.imagem, aviso: p.resultado.aviso, pendenteId: p.id }, 'A IA entendeu:', 'Confirme antes de salvar');
    }
  });
  window.addEventListener('online', () => tentarPendentes(true));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tentarPendentes(false); });
  filaRecarregar().then(() => tentarPendentes(false));

  let fotoAtual = null;
  function limparFoto() { fotoAtual = null; $('dgFotoPrev').removeAttribute('src'); $('dgFotoBox').classList.add('hidden'); }
  $('dgFotoX').addEventListener('click', limparFoto);

  /* ---------- editor do rótulo nutricional ---------- */
  const Rot = window.AtlasRotulo;
  let rot = null;   // { foto, texto, pendenteId, data, tipo }
  const num = id => { const v = $(id).value.trim().replace(',', '.'); if (v === '') return null; const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : null; };
  const setNum = (id, v) => { $(id).value = v === null || v === undefined ? '' : String(Math.round(v * 10) / 10); };
  const pos = id => { const n = num(id); return n > 0 ? n : null; };

  function abrirRotulo(d, foto, texto, pendenteId, data, tipo) {
    showOv('regOv', false);
    rot = { foto, texto, pendenteId, data, tipo };
    const r = d.rotulo;
    $('rtNome').value = r.nome_produto; setNum('rtPorcaoG', r.porcao_g); setNum('rtPorcoesEmb', r.porcoes_embalagem);
    setNum('rtMedQ', r.medida && r.medida.quantidade); $('rtMedU').value = r.medida ? r.medida.unidade : '';
    for (const c of Rot.CAMPOS) { setNum('rtP_' + c, r.por_porcao && r.por_porcao[c]); setNum('rtC_' + c, r.por_100g && r.por_100g[c]); }
    $('rtTipo').value = d.consumo ? d.consumo.tipo : 'porcoes';
    $('rtValor').value = d.consumo ? String(Math.round(d.consumo.valor * 1000) / 1000) : '';
    const f = $('rtFoto'); if (foto) { f.src = foto; f.classList.remove('hidden'); } else { f.removeAttribute('src'); f.classList.add('hidden'); }
    recalcRotulo(); showOv('rotOv', true);
  }
  function fecharRotulo() { showOv('rotOv', false); $('rtFoto').removeAttribute('src'); rot = null; }
  function lerCampos() {
    const col = k => {
      const obrig = ['kcal', 'proteina', 'carbo', 'gordura'].every(c => num('rt' + k + '_' + c) !== null);
      if (!obrig) return null;
      const v = {}; for (const c of Rot.CAMPOS) v[c] = num('rt' + k + '_' + c) ?? 0; return v;
    };
    const q = pos('rtMedQ'), u = $('rtMedU').value.trim().slice(0, 30);
    return { nome_produto: $('rtNome').value.trim().slice(0, 80) || 'Produto do rótulo', porcao_g: pos('rtPorcaoG'), medida: q && u ? { quantidade: q, unidade: u } : null,
      porcoes_embalagem: pos('rtPorcoesEmb'), por_porcao: col('P'), por_100g: col('C') };
  }
  const consumoAtual = () => { const v = $('rtValor').value.trim(); return v ? { tipo: $('rtTipo').value, valor: v } : null; };
  function recalcRotulo() {
    const r = lerCampos(), a = Rot.analisar(r, consumoAtual());
    const q = a.quantidade;
    $('rtQtd').innerHTML = q.ok ? esc(q.descricao) : `<span class="rt-pergunta">${esc(q.pergunta)}</span>`;
    $('rtAvisos').textContent = a.avisos.map(x => x.texto).join(' ');
    $('rtAvisos').classList.toggle('hidden', !a.avisos.length);
    if (a.item) {
      const t = somar([a.item]);
      $('rtResultado').innerHTML = `<div class="kcal"><b>${fmt(t.kcal)}</b><span>kcal em ${fmt(a.item.quantidade_g)} g</span></div>
        <div class="dia-extra"><span>Proteína <b>${fmt(t.proteina)} g</b></span><span>Carboidrato <b>${fmt(t.carbo)} g</b></span><span>Gordura <b>${fmt(t.gordura)} g</b></span><span>Açúcar <b>${fmt(t.acucar)} g</b></span><span>Fibra <b>${fmt(t.fibra)} g</b></span><span>Sódio <b>${fmt(t.sodio)} mg</b></span></div>`;
    } else $('rtResultado').innerHTML = '';
    $('rtUsar').disabled = !a.item;
    return a;
  }
  /* editar uma coluna refaz a outra (proporção direta pelo peso da porção) */
  function derivar(origem) {
    const g = pos('rtPorcaoG'); if (!g) return;
    const de = origem === 'P' ? 'P' : 'C', para = origem === 'P' ? 'C' : 'P', f = origem === 'P' ? 100 / g : g / 100;
    for (const c of Rot.CAMPOS) { const v = num('rt' + de + '_' + c); if (v !== null) setNum('rt' + para + '_' + c, v * f); }
  }
  $('rotOv').addEventListener('input', ev => {
    if (!rot) return;
    const t = ev.target;
    if (t.dataset && t.dataset.col) derivar(t.dataset.col === 'p' ? 'P' : 'C');
    else if (t.id === 'rtPorcaoG') derivar(num('rtC_kcal') !== null ? 'C' : 'P');
    recalcRotulo();
  });
  $('rtTipo').addEventListener('change', recalcRotulo);
  $('rtUsar').addEventListener('click', () => {
    if (!rot) return;
    const r = lerCampos(), a = Rot.analisar(r, consumoAtual());
    if (!a.item) { toast(a.quantidade.pergunta || 'Falta algum dado.'); return; }
    const item = Object.assign({}, a.item, { _atalho: { porcao_g: r.porcao_g, medida: r.medida, porcoes_embalagem: r.porcoes_embalagem } });
    const c = rot;
    fecharRotulo();
    abrirSheet({ id: null, date: c.data || dia, tipo: c.tipo || $('dgTipo').value, itens: [item], texto: c.texto, foto: c.foto, pendenteId: c.pendenteId, aviso: a.quantidade.descricao }, 'Rótulo lido:', 'Confirme antes de salvar');
  });
  $('rtCancelar').addEventListener('click', fecharRotulo);
  $('rtFechar').addEventListener('click', fecharRotulo);

  async function aoEscolherFoto(ev) {
    const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
    if (!/^image\//.test(f.type)) { toast('Escolha uma imagem.'); return; }
    try {
      fotoAtual = await lerImagem(f);
      $('dgFotoPrev').src = fotoAtual; $('dgFotoBox').classList.remove('hidden');
      $('dgTexto').focus();
    } catch { toast('Não consegui ler essa imagem (tente JPEG, PNG ou WebP).'); }
  }
  $('dgFoto').addEventListener('change', aoEscolherFoto);
  $('dgGaleria').addEventListener('change', aoEscolherFoto);
  $('dgAnalisar').addEventListener('click', () => analisar(fotoAtual));
  $('dgTexto').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); analisar(fotoAtual); } });

  $('dgPrev').addEventListener('click', () => { dia = addDays(dia, -1); renderDia(); });
  $('dgNext').addEventListener('click', () => { if (dia < todayISO()) { dia = addDays(dia, 1); renderDia(); } });

  /* ---------- + Registrar: menu e painéis ---------- */
  let modoReg = 'prato';
  const PAINEIS = ['rgMenu', 'rgCompose', 'rgMeusPane', 'rgCombosPane', 'rgRepetirPane'];
  function painel(id, titulo) {
    PAINEIS.forEach(p => $(p).classList.toggle('hidden', p !== id));
    $('rgTitle').textContent = titulo || 'O que você comeu?';
  }
  function abrirRegistrar() { limparFoto(); painel('rgMenu'); showOv('regOv', true); }
  $('dgRegistrar').addEventListener('click', abrirRegistrar);
  $('rgFechar').addEventListener('click', () => showOv('regOv', false));
  $('regOv').addEventListener('click', ev => { if (ev.target.closest('[data-rg-voltar]')) painel('rgMenu'); });

  const COMPOSE = {
    prato: { titulo: 'Foto do prato', rotulo: 'Observação (opcional)', ph: 'Ex.: só comi metade · arroz integral', foto: true },
    rotulo: { titulo: 'Foto do rótulo', rotulo: 'Quanto você comeu? (opcional)', ph: 'Ex.: comi 4 · o pacote todo · metade', foto: true },
    texto: { titulo: 'Texto livre', rotulo: 'O que você comeu?', ph: 'Ex.: 3 pães de queijo grandes e um café', foto: false }
  };
  function abrirCompose(modo) {
    modoReg = modo; const c = COMPOSE[modo];
    limparFoto(); $('dgTexto').value = '';
    $('dgTextoLabel').textContent = c.rotulo; $('dgTexto').placeholder = c.ph;
    $('rgFotoAcoes').classList.toggle('hidden', !c.foto);
    painel('rgCompose', c.titulo);
    setTimeout(() => $('dgTexto').focus(), 100);
  }

  function chipsMeus() {
    const q = norm($('rgMeusBusca').value);
    const l = meus().filter(a => !q || norm(a.nome).includes(q)).sort((a, b) => b.usos - a.usos || b.atualizado - a.atualizado).slice(0, 40);
    $('rgMeusLista').innerHTML = l.length ? l.map(a => `<button type="button" class="rg-it" data-rg-meu="${esc(a.id)}"><b>${esc(a.nome)}</b><span>${fmt(a.g_padrao)} g · ${fmt(nutriDe(itemDeMeu(a)).kcal)} kcal</span></button>`).join('')
      : '<div class="empty">Nenhum atalho ainda. Confirme uma refeição e eles aparecem aqui.</div>';
  }
  $('rgMeusBusca').addEventListener('input', chipsMeus);

  const refeicaoKcal = m => somar(m.itens).kcal;
  function listaCombos() {
    const l = getState().combos;
    $('rgCombosLista').innerHTML = l.length ? l.map(c => `<div class="rg-it"><div><b>${esc(c.nome)}</b><span>${c.itens.length} ite${c.itens.length === 1 ? 'm' : 'ns'} · ${fmt(somar(c.itens).kcal)} kcal</span></div>
        <div class="acts"><button class="btn small" type="button" data-rg-combo="${esc(c.id)}">Registrar</button><button class="btn danger small" type="button" data-rg-combo-del="${esc(c.id)}">Excluir</button></div></div>`).join('')
      : '<div class="empty">Nenhuma refeição salva. Na confirmação de uma refeição, use “Salvar como combo”.</div>';
  }
  let repDia = addDays(todayISO(), -1);
  function listaRepetir() {
    $('rgRepEy').textContent = repDia === addDays(todayISO(), -1) ? 'Ontem' : 'Dia'; $('rgRepData').textContent = fmtDate(repDia);
    $('rgRepNext').disabled = repDia >= todayISO();
    const ms = refeicoesDoDia(repDia).sort((a, b) => ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo));
    $('rgRepLista').innerHTML = ms.length ? ms.map(m => `<div class="rg-it"><div><b>${TIPOS[m.tipo]}</b><span>${m.itens.map(i => esc(i.nome)).join(' · ')} · ${fmt(refeicaoKcal(m))} kcal</span></div>
        <button class="btn small" type="button" data-rg-rep="${esc(m.id)}">Copiar</button></div>`).join('')
      : '<div class="empty">Nenhuma refeição neste dia.</div>';
  }
  $('rgRepPrev').addEventListener('click', () => { repDia = addDays(repDia, -1); listaRepetir(); });
  $('rgRepNext').addEventListener('click', () => { if (repDia < todayISO()) { repDia = addDays(repDia, 1); listaRepetir(); } });

  $('rgMenu').addEventListener('click', ev => {
    const b = ev.target.closest('[data-rg]'); if (!b) return;
    const k = b.dataset.rg;
    if (k === 'prato' || k === 'rotulo' || k === 'texto') abrirCompose(k);
    else if (k === 'meus') { $('rgMeusBusca').value = ''; chipsMeus(); painel('rgMeusPane', 'Meus alimentos'); }
    else if (k === 'combos') { listaCombos(); painel('rgCombosPane', 'Refeições salvas'); }
    else if (k === 'repetir') { listaRepetir(); painel('rgRepetirPane', 'Repetir refeição'); }
  });
  $('rgMeusLista').addEventListener('click', ev => {
    const b = ev.target.closest('[data-rg-meu]'); if (!b) return;
    const a = meus().find(x => x.id === b.dataset.rgMeu); if (!a) return;
    abrirSheet({ id: null, date: dia, tipo: $('dgTipo').value, itens: [itemDeMeu(a)], texto: '', foto: null }, 'Meu alimento', 'Confirme antes de salvar');
  });
  $('rgCombosLista').addEventListener('click', ev => {
    const r = ev.target.closest('[data-rg-combo]'), d = ev.target.closest('[data-rg-combo-del]');
    const s = getState();
    if (r) {
      const c = s.combos.find(x => x.id === r.dataset.rgCombo); if (!c) return;
      abrirSheet(RF.rascunhoDe(c, { data: dia, tipo: c.tipo || tipoPorHora() }), c.nome, 'Combo · confirme antes de salvar');
    } else if (d) {
      const c = s.combos.find(x => x.id === d.dataset.rgComboDel); if (!c) return;
      s.combos = s.combos.filter(x => x.id !== c.id); save(); listaCombos(); toast('Combo excluído.', () => { s.combos.push(c); save(); listaCombos(); });
    }
  });
  $('rgRepLista').addEventListener('click', ev => {
    const b = ev.target.closest('[data-rg-rep]'); if (!b) return;
    const m = getState().refeicoes.find(x => x.id === b.dataset.rgRep); if (!m) return;
    abrirSheet(RF.rascunhoDe(m, { data: dia }), 'Repetir refeição', `Copiada de ${fmtDate(m.date)} · confirme antes de salvar`);
  });

  /* salvar como combo */
  $('mlCombo').addEventListener('click', () => {
    if (!edit || !edit.itens.length) { toast('Adicione itens primeiro.'); return; }
    $('cbNome').value = ''; showOv('comboOv', true); setTimeout(() => $('cbNome').focus(), 100);
  });
  $('cbNao').addEventListener('click', () => showOv('comboOv', false));
  $('cbSim').addEventListener('click', () => {
    const c = RF.comboDe({ tipo: edit.tipo, itens: edit.itens }, $('cbNome').value, uid());
    if (!c) { toast('Dê um nome ao combo.'); return; }
    const s = getState();
    const [ok] = SEC.sanitizeCombos([c]);
    if (!ok) { toast('Combo inválido.'); return; }
    const i = s.combos.findIndex(x => x.nome.toLowerCase() === ok.nome.toLowerCase());
    if (i >= 0) s.combos[i] = Object.assign(ok, { id: s.combos[i].id }); else if (s.combos.length < SEC.LIMITS.combos) s.combos.push(ok); else { toast('Limite de combos atingido.'); return; }
    ctx.saveQuiet(); showOv('comboOv', false); toast(`Combo “${ok.nome}” salvo.`);
  });

  /* ---------- água ---------- */
  const aguaDoDia = d => Number(getState().agua[d]) || 0;
  const aguaMeta = () => (ctx.mods.perfil && ctx.mods.perfil.aguaMeta()) || 2000;
  function somarAgua(ml, d = todayISO()) { const s = getState(); s.agua = RF.somarAgua(s.agua, d, ml); save(); }
  function renderAgua() {
    const v = aguaDoDia(dia), meta = aguaMeta(), pct = Math.min(100, Math.round(v / meta * 100));
    $('dgAgua').innerHTML = `<div class="mc"><div class="mc-top"><span>${rotuloDia(dia)}</span><b>${fmt(v)} / ${fmt(meta)} ml</b><em>${pct}%</em></div><div class="bar thin"><i data-w="${pct}"></i></div></div>`;
    $('dgAgua').querySelectorAll('[data-w]').forEach(i => { i.style.width = Math.max(0, Math.min(100, Number(i.dataset.w) || 0)) + '%'; });
  }
  $('dgAguaBox').addEventListener('click', ev => {
    const b = ev.target.closest('[data-agua]');
    if (b) { somarAgua(Number(b.dataset.agua), dia); return; }
    if (ev.target.closest('#dgAguaAdd')) {
      const v = Number($('dgAguaLivre').value);
      if (!(v >= 1 && v <= 5000)) { toast('Informe de 1 a 5000 ml.'); return; }
      $('dgAguaLivre').value = ''; somarAgua(v, dia);
    }
  });

  /* estado da IA (uma vez) */
  fetch('/api/nutricao/status', { credentials: 'same-origin' }).then(r => r.ok ? r.json() : null).then(j => { ctx.iaStatus = j; renderDia(); }).catch(() => {});
  $('dgTipo').value = tipoPorHora();

  return {
    totalDoDia, refeicoesDoDia, somar, aguaDoDia, aguaMeta, somarAgua,
    render() { renderDia(); }
  };
});
