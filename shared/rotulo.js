'use strict';
/* ATLAS — rótulo nutricional. Módulo puro (navegador: window.AtlasRotulo; Node: require).
   A IA só LÊ a tabela do rótulo e interpreta o texto do usuário ("4 unidades", "metade da embalagem").
   Toda conta (unidades -> gramas, porções, embalagem, frações, nutrientes) é feita AQUI, por código. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AtlasRotulo = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const CAMPOS = ['kcal', 'proteina', 'carbo', 'acucar', 'gordura', 'fibra', 'sodio'];
  const OBRIGATORIOS = ['kcal', 'proteina', 'carbo', 'gordura'];
  const TOLERANCIA = 0.15;          // kcal x (4P + 4C + 9G)
  const MAX_G = 3000;
  const r1 = n => Math.round(n * 10) / 10;
  const finito = v => { const n = typeof v === 'string' ? Number(v.replace(',', '.')) : v; return typeof n === 'number' && Number.isFinite(n) ? n : null; };

  /* ---------- texto -> número ---------- */
  const PALAVRAS = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
    metade: 0.5, meio: 0.5, meia: 0.5, terco: 1 / 3, quarto: 0.25, 'um terco': 1 / 3, 'um quarto': 0.25, 'dois tercos': 2 / 3, 'tres quartos': 0.75 };
  const sem = t => String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

  function parte(p) {
    if (p in PALAVRAS) return PALAVRAS[p];
    let m = /^(\d+)\s*\/\s*(\d+)$/.exec(p);
    if (m) return Number(m[2]) > 0 ? Number(m[1]) / Number(m[2]) : null;
    m = /^(\d+(?:[.,]\d+)?)$/.exec(p);
    return m ? Number(m[1].replace(',', '.')) : null;
  }
  /* 3 | "1,5" | "1/3" | "metade" | "1 1/2" | "um e meio" | "dois tercos" -> número > 0, ou null */
  function parseValor(v) {
    if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : null;
    if (typeof v !== 'string') return null;
    const t = sem(v);
    if (!t) return null;
    if (t in PALAVRAS) return PALAVRAS[t];
    let soma = 0;
    for (const bloco of t.split(/\s+e\s+/)) {
      if (bloco in PALAVRAS) { soma += PALAVRAS[bloco]; continue; }
      const toks = bloco.split(' ');
      const dir = parte(bloco);
      if (dir !== null) { soma += dir; continue; }
      for (const tk of toks) { const x = parte(tk); if (x === null) return null; soma += x; }
    }
    return soma > 0 && Number.isFinite(soma) ? soma : null;
  }

  const TIPOS = { unidade: 'unidades', unidades: 'unidades', un: 'unidades', gramas: 'gramas', grama: 'gramas', g: 'gramas',
    porcao: 'porcoes', porcoes: 'porcoes', embalagem: 'embalagem', embalagens: 'embalagem', pacote: 'embalagem' };
  /* { tipo, valor } da IA (ou do usuário) -> { tipo, valor:número } | null */
  function consumoDe(c) {
    if (!c || typeof c !== 'object') return null;
    const tipo = TIPOS[sem(c.tipo || '')];
    const valor = parseValor(c.valor);
    return tipo && valor !== null ? { tipo, valor } : null;
  }

  /* ---------- leitura estrita do que a IA devolveu ---------- */
  function bloco(o) {
    if (o === null || o === undefined) return { ok: true, v: null };
    if (typeof o !== 'object' || Array.isArray(o)) return { ok: false };
    const v = {};
    for (const c of CAMPOS) {
      const bruto = c === 'acucar' ? (o.acucares !== undefined ? o.acucares : o.acucar) : o[c];
      if (bruto === undefined || bruto === null) { if (OBRIGATORIOS.includes(c)) return { ok: false }; v[c] = 0; continue; }
      const n = finito(bruto);
      if (n === null || n < 0) return { ok: false };
      v[c] = n;
    }
    return { ok: true, v };
  }

  /* { ok:true, rotulo } ou { ok:false, erro:'formato'|'implausivel' } */
  function lerRotulo(obj) {
    if (!obj || typeof obj !== 'object') return { ok: false, erro: 'formato' };
    if (obj.nome_produto !== undefined && obj.nome_produto !== null && typeof obj.nome_produto !== 'string') return { ok: false, erro: 'formato' };
    const nome = (obj.nome_produto || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 80) || 'Produto do rótulo';
    let porcao_g = null;
    if (obj.porcao_g !== undefined && obj.porcao_g !== null) { porcao_g = finito(obj.porcao_g); if (porcao_g === null || porcao_g <= 0 || porcao_g > MAX_G) return { ok: false, erro: 'formato' }; }
    let medida = null;
    const mc = obj.porcao_medida_caseira;
    if (mc !== undefined && mc !== null) {
      if (typeof mc !== 'object') return { ok: false, erro: 'formato' };
      const q = finito(mc.quantidade);
      if (q === null || q <= 0 || q > 100 || typeof mc.unidade !== 'string' || !mc.unidade.trim()) return { ok: false, erro: 'formato' };
      medida = { quantidade: q, unidade: mc.unidade.trim().slice(0, 30) };
    }
    let porcoes = null;
    if (obj.porcoes_embalagem !== undefined && obj.porcoes_embalagem !== null) { porcoes = finito(obj.porcoes_embalagem); if (porcoes === null || porcoes <= 0 || porcoes > 500) return { ok: false, erro: 'formato' }; }
    const a = bloco(obj.por_porcao), b = bloco(obj.por_100g);
    if (!a.ok || !b.ok || (!a.v && !b.v)) return { ok: false, erro: 'formato' };
    if (b.v && (b.v.kcal > 950 || b.v.proteina > 100 || b.v.carbo > 100 || b.v.gordura > 100 || b.v.sodio > 5000)) return { ok: false, erro: 'implausivel' };
    return { ok: true, rotulo: { nome_produto: nome, porcao_g, medida, porcoes_embalagem: porcoes, por_porcao: a.v, por_100g: b.v } };
  }

  /* preenche o que faltar: por 100 g <-> por porção (proporção direta, exige porcao_g) */
  function completar(r) {
    const o = { ...r, por_porcao: r.por_porcao && { ...r.por_porcao }, por_100g: r.por_100g && { ...r.por_100g } };
    const conv = (src, f) => { const d = {}; for (const c of CAMPOS) d[c] = r1(src[c] * f); return d; };
    if (!o.por_100g && o.por_porcao && o.porcao_g) o.por_100g = conv(o.por_porcao, 100 / o.porcao_g);
    if (!o.por_porcao && o.por_100g && o.porcao_g) o.por_porcao = conv(o.por_100g, o.porcao_g / 100);
    return o;
  }

  /* trava de coerência: devolve lista de avisos (a tela mostra a tabela lida para o usuário corrigir) */
  function conferir(r) {
    const av = [];
    const kcalOk = (b, rotulo) => {
      const calc = 4 * b.proteina + 4 * b.carbo + 9 * b.gordura, dif = Math.abs(b.kcal - calc);
      if (dif > 10 && dif > TOLERANCIA * Math.max(b.kcal, calc)) av.push({ codigo: 'kcal_incoerente', base: rotulo, texto: `As calorias (${r1(b.kcal)}) não batem com 4×proteína + 4×carboidrato + 9×gordura (${r1(calc)}) ${rotulo}. Confira a tabela lida.` });
    };
    if (r.por_porcao) kcalOk(r.por_porcao, 'por porção');
    if (r.por_100g) kcalOk(r.por_100g, 'por 100 g');
    if (r.por_porcao && r.por_100g && r.porcao_g) {
      for (const c of ['kcal', 'proteina', 'carbo', 'gordura']) {
        const esperado = r.por_100g[c] * r.porcao_g / 100, real = r.por_porcao[c];
        const dif = Math.abs(esperado - real);
        if (dif > 1.5 && dif > TOLERANCIA * Math.max(esperado, real)) { av.push({ codigo: 'porcao_100g_incoerente', texto: 'Os valores por porção e por 100 g não são coerentes entre si. Confira a tabela lida.' }); break; }
      }
    }
    return av;
  }

  /* ---------- quantidade consumida ---------- */
  /* consumo: { tipo, valor } já normalizado por consumoDe (ou null = 1 porção).
     { ok:true, gramas, descricao, assumido } ou { ok:false, falta, pergunta } — nunca chuta. */
  function calcularQuantidade(r, consumo) {
    const assumido = !consumo;
    const c = consumo || { tipo: 'porcoes', valor: 1 };
    if (!(c.valor > 0)) return { ok: false, falta: 'quantidade', pergunta: 'Quanto você comeu? Informe unidades, gramas, porções ou a embalagem.' };
    let g, desc;
    if (c.tipo === 'gramas') {
      g = c.valor; desc = `${r1(c.valor)} g`;
    } else if (c.tipo === 'unidades') {
      if (!r.medida || !r.porcao_g) return { ok: false, falta: 'medida_caseira', pergunta: 'Este rótulo não trouxe a medida caseira (ex.: “4 biscoitos = 20 g”). Informe quantas unidades valem uma porção, ou use gramas.' };
      g = c.valor * r.porcao_g / r.medida.quantidade;
      desc = `${r1(c.valor)} ${r.medida.unidade} = ${r1(g)} g`;
    } else if (c.tipo === 'porcoes') {
      if (!r.porcao_g) return { ok: false, falta: 'porcao_g', pergunta: 'Não achei o peso da porção no rótulo. Informe a porção em gramas.' };
      g = c.valor * r.porcao_g;
      desc = `${r1(c.valor)} porç${c.valor === 1 ? 'ão' : 'ões'} = ${r1(g)} g${assumido ? ' (assumi 1 porção)' : ''}`;
    } else if (c.tipo === 'embalagem') {
      if (!r.porcao_g) return { ok: false, falta: 'porcao_g', pergunta: 'Não achei o peso da porção no rótulo. Informe a porção em gramas.' };
      if (!r.porcoes_embalagem) return { ok: false, falta: 'porcoes_embalagem', pergunta: 'Quantas porções tem a embalagem? O rótulo não informou.' };
      g = c.valor * r.porcao_g * r.porcoes_embalagem;
      desc = `${r1(c.valor)} embalagem = ${r1(g)} g`;
    } else {
      return { ok: false, falta: 'quantidade', pergunta: 'Não entendi a quantidade. Informe unidades, gramas, porções ou a embalagem.' };
    }
    if (g > MAX_G) return { ok: false, falta: 'excesso', pergunta: `Deu ${r1(g)} g, acima de ${MAX_G} g. Confira a quantidade.` };
    return { ok: true, gramas: r1(g), descricao: desc, assumido };
  }

  /* nutrientes por 100 g (de qualquer base disponível) */
  function por100g(r) { return completar(r).por_100g; }

  /* tudo de uma vez: usado pela rota e pela tela (mesmo código nos dois lados) */
  function analisar(r, consumoBruto) {
    const rotulo = completar(r);
    const avisos = conferir(r);
    const q = calcularQuantidade(rotulo, consumoBruto === null || consumoBruto === undefined ? null : consumoDe(consumoBruto) || { tipo: '?', valor: 0 });
    const base = rotulo.por_100g;
    let item = null;
    if (q.ok && base) {
      const g = Math.max(1, Math.round(q.gramas));
      item = { nome: rotulo.nome_produto, quantidade_g: g, confianca: 1, fonte: 'rotulo', taco_nome: null, acucar_estimado: false, sem_dados: false, por100g: { ...base } };
    } else if (q.ok && !base) {
      q.ok = false; q.falta = 'porcao_g'; q.pergunta = 'Sem o peso da porção não consigo converter para valores por 100 g. Informe a porção em gramas.';
    }
    return { rotulo, avisos, quantidade: q, item };
  }

  return { CAMPOS, TOLERANCIA, parseValor, consumoDe, lerRotulo, completar, conferir, calcularQuantidade, por100g, analisar };
});
