/* ATLAS — Corpo: visualizador 3D (model-viewer local), mapa 2D, ficha do músculo e medidas com fita.
   Os números (séries, recordes, variações) saem de código em shared/; nada aqui é estimativa de IA. */
(window.AtlasModules = window.AtlasModules || []).push(function corpo(ctx) {
  'use strict';
  const { $, esc, fmt, fmtShort, todayISO, addDays, daysAgo, getState, save, toast, showOv, ask } = ctx;
  const MU = window.AtlasMusculos, MD = window.AtlasMedidas, HS = window.AtlasHotspots;
  const IDS = MU.MUSCULOS.map(m => m.id);
  const ORBIT = { front: '0deg 80deg auto', back: '180deg 80deg auto' };
  const NIVEIS = ['Sem série', 'Menos de 4 séries', '4 a 7 séries', '8 a 11 séries', '12 ou mais'];
  const v1 = n => String(Math.round(n * 10) / 10).replace('.', ',');

  let aba = '3d', lado2d = 'front', fi = null /* ficha aberta */, mv = null, editando = false, padrao = {}, versao3d = null, carregou3d = false, tentativas = 0;

  /* ---------- volume semanal por músculo ---------- */
  function semana() {
    const desde = addDays(todayISO(), -6), lista = [];
    for (const tr of getState().treinos) if (tr.date >= desde) for (const x of tr.ex || []) lista.push({ nome: x.nome, series: x.series.length });
    return MU.seriesPorMusculo(lista);
  }
  const legenda = () => NIVEIS.map((t, i) => `<span class="cp-lg"><i class="lg n${i}"></i>${esc(t)}</span>`).join('');
  const hotspots = () => HS.combinar(padrao, getState().hotspots, IDS);

  /* ---------- abas ---------- */
  function mostrarAba(a) {
    aba = a;
    document.querySelectorAll('#cpAbas [data-cp]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cp === a)));
    $('cp3d').classList.toggle('hidden', a !== '3d'); $('cp2d').classList.toggle('hidden', a !== '2d'); $('cpMed').classList.toggle('hidden', a !== 'med');
    renderAba();
  }
  $('cpAbas').addEventListener('click', ev => { const b = ev.target.closest('[data-cp]'); if (b) mostrarAba(b.dataset.cp); });
  function renderAba() {
    if (!$('v-corpo').classList.contains('on')) return;
    if (aba === '3d') render3d(); else if (aba === '2d') render2d(); else renderMedidas();
    if (fi) renderFicha();
  }
  new MutationObserver(() => { if ($('v-corpo').classList.contains('on')) renderAba(); else if (editando) alternarEdicao(false); }).observe($('v-corpo'), { attributes: true, attributeFilter: ['class'] });

  /* ---------- mapa 2D (sem estilo inline: a cor vem de classes n0–n4) ---------- */
  const par = (f, x1, x2) => f(x1) + f(x2);
  const R = (x, y, w, h, r) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;
  const E = (x, y, rx, ry) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"/>`;
  const REG = {
    front: [['deltoide_anterior', par(x => E(x, 90, 11, 12), 60, 140)], ['deltoide_lateral', par(x => E(x, 98, 8, 12), 49, 151)], ['peitoral', '<path d="M72 80h56v34a28 20 0 0 1-56 0z"/>'],
      ['biceps', par(x => R(x, 110, 16, 24, 8), 40, 144)], ['braquial', par(x => R(x, 134, 16, 16, 7), 40, 144)], ['braquiorradial', par(x => R(x, 152, 14, 22, 7), 34, 152)],
      ['antebraco_flexores', par(x => R(x, 174, 14, 28, 7), 34, 152)], ['mao_pegada', par(x => E(x, 212, 8, 10), 41, 159)], ['abdomen', R(80, 124, 40, 64, 12)],
      ['obliquos', par(x => R(x, 124, 9, 60, 4), 70, 121)], ['adutores', par(x => R(x, 204, 8, 56, 4), 90, 102)], ['quadriceps', par(x => R(x, 196, 24, 92, 12), 66, 110)]],
    back: [['trapezio', '<path d="M82 66h36l12 22H70z"/>'], ['deltoide_posterior', par(x => E(x, 94, 12, 12), 58, 142)], ['dorsais', '<path d="M72 96h56v62a28 22 0 0 1-56 0z"/>'],
      ['romboides', R(88, 98, 24, 28, 6)], ['lombar', R(88, 146, 24, 26, 6)], ['triceps', par(x => R(x, 106, 16, 44, 8), 40, 144)], ['antebraco_extensores', par(x => R(x, 152, 14, 50, 7), 34, 152)],
      ['gluteos', R(72, 176, 56, 32, 16)], ['posterior_coxa', par(x => R(x, 212, 24, 76, 12), 66, 110)], ['panturrilhas', par(x => R(x, 296, 24, 70, 11), 68, 108)]]
  };
  function render2d() {
    const por = semana();
    const neutro = lado2d === 'front' ? par(x => R(x, 296, 24, 70, 11), 68, 108) : '';
    $('cp2dMapa').innerHTML = '<svg viewBox="0 0 200 380" role="group" aria-label="Mapa muscular, toque num músculo"><circle class="mm-cab" cx="100" cy="36" r="22"/>' +
      (neutro ? `<g class="mm-neutro">${neutro}</g>` : '') +
      REG[lado2d].map(([id, g]) => { const m = MU.musculo(id), n = por[id] || 0;
        return `<g class="mm n${MU.nivelVolume(n)} cp-reg" data-musculo="${id}" role="button" tabindex="0" aria-label="${esc(m.nome)}, ${v1(n)} séries na semana">${g}</g>`; }).join('') + '</svg>';
    $('cpLeg2d').innerHTML = legenda();
    $('cpLado').querySelectorAll('[data-lado]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lado === lado2d)));
  }
  $('cpLado').addEventListener('click', ev => { const b = ev.target.closest('[data-lado]'); if (b) { lado2d = b.dataset.lado; render2d(); } });
  $('cp2dMapa').addEventListener('click', ev => { const g = ev.target.closest('[data-musculo]'); if (g) abrirFicha(g.dataset.musculo); });
  $('cp2dMapa').addEventListener('keydown', ev => { if (ev.key !== 'Enter' && ev.key !== ' ') return; const g = ev.target.closest('[data-musculo]'); if (g) { ev.preventDefault(); abrirFicha(g.dataset.musculo); } });

  /* ---------- 3D ---------- */
  function vazio3d(msg) {
    $('cp3dBox').classList.add('hidden'); $('cp3dBarra').classList.add('hidden'); $('cpEdicao').classList.add('hidden');
    $('cp3dVazio').classList.remove('hidden');
    $('cp3dVazio').innerHTML = msg + '<div class="actions center"><button class="btn secondary small" type="button" data-cp="2d">Ver mapa 2D</button></div>';
  }
  function carregarViewer() {
    return new Promise((ok, falha) => {
      if (customElements.get('model-viewer')) return ok();
      window.ModelViewerElement = Object.assign(window.ModelViewerElement || {}, { meshoptDecoderLocation: '/vendor/meshopt-decoder.js' });   // lido na carga do visualizador; sem CDN
      const s = document.createElement('script'); s.type = 'module'; s.src = '/vendor/model-viewer.min.js';
      s.onload = () => customElements.whenDefined('model-viewer').then(ok); s.onerror = () => falha(new Error('viewer'));
      document.head.appendChild(s);
    });
  }
  async function render3d() {
    $('cpLeg3d').innerHTML = legenda();
    if (mv) { pintarHotspots(); return; }
    if (carregou3d) return;                    // já tentou nesta visita e não há modelo
    carregou3d = true;
    let st = null;
    try { const r = await fetch('/api/modelo3d/status', { credentials: 'same-origin' }); st = r.ok ? await r.json() : null; } catch { /* offline */ }
    if (!st || !st.presente) {
      carregou3d = false;                      // tenta de novo na próxima visita (o modelo pode ter sido adicionado)
      vazio3d(st ? `<b>Nenhum modelo 3D carregado.</b><br>Exporte o corpo do Tripo em <b>GLB</b>, otimize com <code>npm run otimizar-modelo -- arquivo.glb</code> (deixa em poucos MB em <code>backend/data/modelo3d.glb</code>, fora do git) e reabra esta tela. No Render, envie como Secret File <code>modelo3d.glb</code>.<br>Enquanto isso, o mapa 2D já funciona.`
        : '<b>Não consegui consultar o modelo 3D</b> (sem rede?).<br>O mapa 2D funciona offline.');
      return;
    }
    versao3d = st.versao;
    try { const r = await fetch('/config/hotspots.json', { credentials: 'same-origin' }); if (r.ok) padrao = (await r.json()).pontos || {}; } catch { /* sem padrão */ }
    $('cp3dVazio').classList.add('hidden'); $('cp3dBox').classList.remove('hidden'); $('cp3dBarra').classList.remove('hidden');
    $('cp3dBox').innerHTML = '<p class="hint cp-carregando">Carregando o modelo…</p>';
    try { await carregarViewer(); } catch { carregou3d = false; vazio3d('<b>Não consegui carregar o visualizador 3D.</b>'); return; }
    tentativas = 0; criarMV();
  }
  /* o decodificador meshopt (wasm) do visualizador pode não estar pronto na 1ª leitura: tenta de novo sozinho */
  function criarMV() {
    if (mv) { mv.remove(); mv = null; }
    const el = mv = document.createElement('model-viewer');
    const at = { src: '/api/modelo3d?v=' + encodeURIComponent(versao3d), alt: 'Modelo 3D do corpo', 'camera-controls': '', 'touch-action': 'pan-y', 'interaction-prompt': 'none',
      'shadow-intensity': '0.6', 'camera-orbit': ORBIT.front, 'min-field-of-view': '8deg', 'max-field-of-view': '60deg', loading: 'eager' };
    for (const [k, v] of Object.entries(at)) el.setAttribute(k, v);
    el.addEventListener('load', () => { const p = $('cp3dBox').querySelector('.cp-carregando'); if (p) p.remove(); pintarHotspots(); });
    el.addEventListener('error', () => {
      if (mv !== el) return;
      el.remove(); mv = null;
      if (++tentativas < 3) { setTimeout(criarMV, 800); return; }
      carregou3d = false; tentativas = 0; vazio3d('<b>O modelo 3D não abriu.</b><br>Confira se o arquivo é um GLB válido e otimizado.');
    });
    $('cp3dBox').appendChild(el);
    ligarToque();
    pintarHotspots();
  }
  function pintarHotspots() {
    if (!mv) return;
    mv.querySelectorAll('.hs').forEach(n => n.remove());
    const por = semana(), hs = hotspots();
    for (const id of IDS) {
      if (!hs[id]) continue;
      const a = HS.atributos(hs[id]), b = document.createElement('button');
      b.type = 'button'; b.slot = 'hotspot-' + id; b.className = 'hs n' + MU.nivelVolume(por[id] || 0); b.dataset.musculo = id;
      b.dataset.position = a.position; b.dataset.normal = a.normal; b.dataset.visibilityAttribute = 'visible';
      b.setAttribute('aria-label', MU.musculo(id).nome + ', ' + v1(por[id] || 0) + ' séries na semana');
      mv.appendChild(b);
    }
    if (editando) preencherSelect();
  }
  $('cp3dVazio').addEventListener('click', ev => { const b = ev.target.closest('[data-cp]'); if (b) mostrarAba(b.dataset.cp); });
  $('cp3dBarra').addEventListener('click', ev => {
    const b = ev.target.closest('[data-cp3d]'); if (!b || !mv) return;
    const o = b.dataset.cp3d;
    mv.setAttribute('camera-orbit', o === 'reset' ? ORBIT.front : ORBIT[o]);
    mv.setAttribute('field-of-view', 'auto'); mv.setAttribute('camera-target', 'auto auto auto');
    if (mv.jumpCameraToGoal) mv.jumpCameraToGoal();
  });
  /* toque num hotspot = abre a ficha (ou seleciona o músculo no modo edição) */
  $('cp3dBox').addEventListener('click', ev => {
    const h = ev.target.closest('.hs'); if (!h) return;
    if (editando) { $('cpEdMus').value = h.dataset.musculo; return; }
    abrirFicha(h.dataset.musculo);
  });

  /* ---------- editar pontos ---------- */
  function preencherSelect() {
    const hs = hotspots(), sel = $('cpEdMus'), atual = sel.value;
    sel.innerHTML = IDS.map(id => `<option value="${id}">${hs[id] ? '✓ ' : ''}${esc(MU.musculo(id).nome)}</option>`).join('');
    sel.value = atual && IDS.includes(atual) ? atual : (HS.faltando(hs, IDS)[0] || IDS[0]);
  }
  function alternarEdicao(on) {
    editando = on; $('cpEditar').setAttribute('aria-pressed', String(on)); $('cpEditar').textContent = on ? 'Concluir edição' : 'Editar pontos';
    $('cpEdicao').classList.toggle('hidden', !on); $('cp3dBox').classList.toggle('editando', on);
    if (on) preencherSelect();
  }
  $('cpEditar').addEventListener('click', () => alternarEdicao(!editando));
  function ligarToque() {
    let down = null;
    mv.addEventListener('pointerdown', ev => { down = { x: ev.clientX, y: ev.clientY }; });
    mv.addEventListener('pointerup', ev => {
      if (!editando || !down || ev.target.closest('.hs')) return;
      if (Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 6) return;      // foi um arrasto (girar), não um toque
      const hit = mv.positionAndNormalFromPoint(ev.clientX, ev.clientY);
      if (!hit) { toast('Toque sobre o corpo do modelo.'); return; }
      const id = $('cpEdMus').value, novo = HS.sanitizar({ [id]: { p: [hit.position.x, hit.position.y, hit.position.z], n: [hit.normal.x, hit.normal.y, hit.normal.z] } }, IDS);
      if (!novo[id]) { toast('Ponto inválido.'); return; }
      getState().hotspots = { ...getState().hotspots, ...novo }; save();
      const prox = HS.faltando(hotspots(), IDS).find(x => x !== id); if (prox) $('cpEdMus').value = prox;
      toast(`${MU.musculo(id).nome}: ponto salvo.`);
    });
  }
  $('cpEdRemover').addEventListener('click', () => {
    const id = $('cpEdMus').value, s = getState(); if (!s.hotspots[id] && !padrao[id]) { toast('Esse músculo não tem ponto.'); return; }
    const h = { ...s.hotspots }; delete h[id]; s.hotspots = h; if (padrao[id]) { padrao = { ...padrao }; delete padrao[id]; }
    save(); toast('Ponto removido.');
  });
  $('cpEdLimpar').addEventListener('click', async () => {
    if (!(await ask('Restaurar pontos padrão?', 'Seus pontos editados neste aparelho serão apagados.', 'Restaurar'))) return;
    getState().hotspots = {}; padrao = {}; carregou3d = false; save(); toast('Pontos restaurados.');
  });
  $('cpEdExportar').addEventListener('click', async () => {
    const txt = JSON.stringify(hotspots(), null, 2);
    try { await navigator.clipboard.writeText(txt); toast('Pontos copiados. Cole em frontend/config/hotspots.json (em "pontos").'); }
    catch { toast('Não consegui copiar automaticamente.'); }
  });

  /* ---------- gráfico mínimo (classes, sem estilo inline) ---------- */
  function grafico(serie) {
    if (!serie.length) return '';
    const W = 200, H = 52, P = 6, vs = serie.map(p => p.valor), mn = Math.min(...vs), mx = Math.max(...vs), fa = mx - mn || 1;
    const pts = serie.map((p, i) => [serie.length === 1 ? W / 2 : P + i * (W - 2 * P) / (serie.length - 1), H - P - (p.valor - mn) / fa * (H - 2 * P)]);
    return `<svg class="cp-gr" viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolução: de ${v1(vs[0])} a ${v1(vs.at(-1))} cm">` +
      (pts.length > 1 ? `<polyline class="cp-line" points="${pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}"/>` : '') +
      pts.map(p => `<circle class="cp-dot" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.6"/>`).join('') + '</svg>';
  }
  const deltaTxt = r => !r || r.desde_anterior === null ? 'primeiro registro' : (r.desde_anterior > 0 ? '+' : '') + v1(r.desde_anterior) + ' cm desde o anterior';
  function linhaMedida(id) {
    const m = MD.medida(id), r = MD.resumo(getState().entries, id);
    return `<div class="cp-med" data-medida="${id}">
      <div class="cp-med-top"><b>${esc(m.nome)}</b><span>${r ? v1(r.ultimo) + ' cm · ' + esc(fmtShort(r.data)) : 'sem registro'}</span></div>
      <div class="hint small">${esc(m.dica)}${r ? ' · ' + esc(deltaTxt(r)) : ''}</div>
      ${grafico(MD.serie(getState().entries, id))}
      <div class="cp-med-form"><input type="number" inputmode="decimal" min="10" max="250" step="0.1" placeholder="cm" aria-label="${esc(m.nome)} em cm" data-med-in="${id}" /><button class="btn secondary small" type="button" data-med-reg="${id}">Registrar</button></div></div>`;
  }
  function renderMedidas() {
    if (!$('cpMedData').value) $('cpMedData').value = todayISO();
    const emFoco = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.medIn;
    if (emFoco) return;                        // não apaga o que a pessoa está digitando
    const ra = MD.razaoCinturaQuadril(getState().entries);
    $('cpMedLista').innerHTML = MD.MEDIDAS.map(m => linhaMedida(m.id)).join('') + (ra ? `<p class="hint small">Razão cintura/quadril: ${String(ra).replace('.', ',')} (só uma conta; não é diagnóstico).</p>` : '');
  }
  function registrarMedida(id, valor, data) {
    if (data > todayISO()) { toast('A data não pode estar no futuro.'); return false; }
    const pl = MD.planejar(getState().entries, id, valor, data);
    if (pl.acao === 'invalido') { toast(pl.mensagem); return false; }
    if (pl.acao === 'criar') ctx.addEntry({ name: pl.nome, category: 'Corpo', unit: 'cm', value: pl.valor, date: data });
    else if (pl.acao === 'substituir') { pl.alvo.value = pl.valor; pl.alvo.updatedAt = Date.now(); }
    save(); toast(pl.mensagem); return true;
  }
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-med-reg]'); if (!b) return;
    const caixa = b.closest('.cp-med'), inp = caixa && caixa.querySelector('[data-med-in]');
    const data = b.closest('#musBody') ? todayISO() : ($('cpMedData').value || todayISO());
    if (inp && registrarMedida(b.dataset.medReg, inp.value, data)) inp.value = '';
  });
  document.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.dataset && ev.target.dataset.medIn) { ev.preventDefault(); ev.target.closest('.cp-med').querySelector('[data-med-reg]').click(); } });

  /* ---------- ficha do músculo ---------- */
  function abrirFicha(id) {
    if (!MU.musculo(id)) return;
    const p = getState().perfil;
    fi = { id, obj: MU.objetivoDe(p && p.objetivo), modelo: '' };
    renderFicha(); showOv('musOv', true);
  }
  function renderFicha() {
    const m = MU.musculo(fi.id), s = getState(), por = semana(), n = por[m.id] || 0;
    $('musVista').textContent = m.vista === 'front' ? 'Vista frontal' : 'Vista de costas';
    $('musTitle').textContent = m.nome;
    const tr = ctx.mods.treino, modelos = tr && tr.listaModelos ? tr.listaModelos() : [];
    if (!fi.modelo && modelos.length) fi.modelo = modelos[0].id + ':0';
    const lista = MU.exerciciosDe(m.id, fi.obj); fi.lista = lista;
    const perfilObj = s.perfil && s.perfil.objetivo;
    const uv = MU.ultimaVez(s.treinos)[m.id], rec = MU.recordesDoMusculo(m.id, s.treinos).slice(0, 3);
    $('musBody').innerHTML = `
      <p><b>Onde fica:</b> ${esc(m.onde)}</p>
      <p><b>Função:</b> ${esc(m.funcao)}</p>
      <div class="block-title">Exercícios${perfilObj ? ' · seu objetivo: ' + esc(MU.OBJ_NOME[MU.objetivoDe(perfilObj)]) : ''}</div>
      <div class="chips" role="tablist">${MU.OBJ.map(o => `<button class="chip" type="button" role="tab" data-obj="${o}" aria-pressed="${o === fi.obj}">${esc(MU.OBJ_NOME[o])}</button>`).join('')}</div>
      ${modelos.length ? `<div class="field"><label for="musModelo">Adicionar ao modelo</label><select id="musModelo">${modelos.map(md => md.dias.map((d, i) => `<option value="${esc(md.id)}:${i}"${fi.modelo === md.id + ':' + i ? ' selected' : ''}>${esc(md.nome)} · ${esc(d)}</option>`).join('')).join('')}</select></div>` : ''}
      ${lista.map((x, i) => `<div class="cp-ex"><div class="cp-ex-top"><b>${esc(x.nome)}</b><span>${x.series} × ${esc(x.reps)} · descanso ${x.descanso_s}s</span></div>
        <div class="actions"><button class="btn secondary small" type="button" data-add-hoje="${i}">+ Treino de hoje</button><button class="btn ghost small" type="button" data-add-modelo="${i}">+ Modelo</button></div></div>`).join('')}
      <div class="block-title">Dicas de execução</div>
      <ul class="cp-dicas">${m.dicas.map(d => `<li>${esc(d)}</li>`).join('')}</ul>
      <div class="block-title">Seu acompanhamento</div>
      <div class="stats"><div class="stat"><div class="k">Séries na semana</div><div class="v">${v1(n)}</div></div>
        <div class="stat"><div class="k">Última vez</div><div class="v">${uv ? (daysAgo(uv) === 0 ? 'hoje' : 'há ' + daysAgo(uv) + ' d') : '—'}</div></div></div>
      ${rec.length ? rec.map(r => `<div class="ex"><div class="mw0"><div class="n">${esc(r.nome)}</div><div class="rx">${v1(r.carga)} kg × ${r.reps} · 1RM estimado ${v1(r.rm)} kg · ${esc(fmtShort(r.date))}</div></div></div>`).join('') : '<p class="hint">Nenhum recorde registrado para este músculo ainda.</p>'}
      ${MD.doMusculo(m.id).map(d => linhaMedida(d.id)).join('')}`;
  }
  $('musBody').addEventListener('change', ev => { if (ev.target.id === 'musModelo' && fi) fi.modelo = ev.target.value; });
  $('musBody').addEventListener('click', ev => {
    if (!fi) return;
    const o = ev.target.closest('[data-obj]'), h = ev.target.closest('[data-add-hoje]'), md = ev.target.closest('[data-add-modelo]');
    const tr = ctx.mods.treino;
    if (o) { fi.obj = o.dataset.obj; renderFicha(); }
    else if (h && tr) { const r = tr.adicionarAoHoje(fi.lista[Number(h.dataset.addHoje)]); toast(r.msg); }
    else if (md && tr) { const [id, dia] = (fi.modelo || '').split(':'); const r = tr.adicionarAoModelo(id, Number(dia), fi.lista[Number(md.dataset.addModelo)]); toast(r.msg); }
  });
  const fechar = () => { showOv('musOv', false); fi = null; };
  $('musFechar').addEventListener('click', fechar);
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && $('musOv').classList.contains('on')) fechar(); });
  $('musOv').addEventListener('click', ev => { if (ev.target === $('musOv')) fechar(); });

  return { render: renderAba };
});
