'use strict';
/* ATLAS — cálculo de metas diárias. Módulo puro: sem DOM, sem fetch, sem relógio implícito.
   Funciona no navegador (window.AtlasMetas) e no Node (require).

   Premissas (aproximações de uso geral, não prescrição clínica):
   - Gasto basal: Mifflin-St Jeor. Gasto total = basal × fator de atividade.
   - 1 kg de variação de peso ≈ 7700 kcal.
   - Ritmo semanal seguro: perda 0,5–1 % do peso; ganho 0,25–0,5 %.
   - Piso calórico: 1500 kcal (homem) / 1200 kcal (mulher). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AtlasMetas = factory();
})(typeof self !== 'undefined' ? self : this, function () {

  const KCAL_POR_KG = 7700;
  const ATIVIDADE = { sedentario: 1.2, leve: 1.375, moderado: 1.55, intenso: 1.725, muito_intenso: 1.9 };
  const OBJETIVOS = ['perder', 'ganhar', 'recomposicao', 'competicao', 'foco_musculo', 'manutencao'];
  const RITMO = { // % do peso por semana
    perder: { min: 0.5, max: 1.0, padrao: 0.75 },
    ganhar: { min: 0.25, max: 0.5, padrao: 0.35 }
  };
  const PISO = { m: 1500, f: 1200 };
  const PROTEINA_G_KG = { perder: 2.0, ganhar: 1.8, recomposicao: 2.0, competicao: 2.0, foco_musculo: 1.9, manutencao: 1.8 };
  const LIMITES = { idade: [18, 90], altura_cm: [120, 230], peso_kg: [30, 300], prazo_semanas: [1, 260] };

  const r0 = n => Math.round(n);
  const r2 = n => Math.round(n * 100) / 100;
  const num = v => (v === '' || v === null || v === undefined ? NaN : Number(v));

  function imc(peso, alturaCm) { const m = alturaCm / 100; return peso / (m * m); }

  function addDias(iso, dias) {
    const d = new Date(iso + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + dias);
    return d.toISOString().slice(0, 10);
  }

  /* Valida e normaliza a entrada. Retorna { dados } ou { erros }. */
  function validar(entrada) {
    const e = entrada && typeof entrada === 'object' ? entrada : {};
    const erros = [];
    const d = {
      sexo: e.sexo, atividade: e.atividade, objetivo: e.objetivo,
      idade: num(e.idade), altura_cm: num(e.altura_cm), peso_kg: num(e.peso_kg),
      peso_alvo_kg: num(e.peso_alvo_kg), prazo_semanas: num(e.prazo_semanas)
    };
    if (d.sexo !== 'm' && d.sexo !== 'f') erros.push({ campo: 'sexo', codigo: 'invalido', texto: 'Informe o sexo (m ou f) para o cálculo do gasto basal.' });
    if (!(d.atividade in ATIVIDADE)) erros.push({ campo: 'atividade', codigo: 'invalido', texto: 'Escolha o nível de atividade.' });
    if (!OBJETIVOS.includes(d.objetivo)) erros.push({ campo: 'objetivo', codigo: 'invalido', texto: 'Escolha o objetivo.' });
    for (const k of ['idade', 'altura_cm', 'peso_kg']) {
      const [lo, hi] = LIMITES[k];
      if (!Number.isFinite(d[k]) || d[k] < lo || d[k] > hi) erros.push({ campo: k, codigo: 'fora_da_faixa', texto: `${k} deve estar entre ${lo} e ${hi}.` });
    }
    if (Number.isFinite(d.peso_alvo_kg)) {
      const [lo, hi] = LIMITES.peso_kg;
      if (d.peso_alvo_kg < lo || d.peso_alvo_kg > hi) erros.push({ campo: 'peso_alvo_kg', codigo: 'fora_da_faixa', texto: `peso_alvo_kg deve estar entre ${lo} e ${hi}.` });
    }
    if (Number.isFinite(d.prazo_semanas)) {
      const [lo, hi] = LIMITES.prazo_semanas;
      if (!Number.isInteger(d.prazo_semanas) || d.prazo_semanas < lo || d.prazo_semanas > hi) erros.push({ campo: 'prazo_semanas', codigo: 'fora_da_faixa', texto: `O prazo deve ser um número inteiro de semanas entre ${lo} e ${hi}.` });
    }
    return erros.length ? { erros } : { dados: d };
  }

  function calcular(entrada, opcoes) {
    const v = validar(entrada);
    if (v.erros) return { ok: false, erros: v.erros };
    const d = v.dados;
    const hoje = (opcoes && opcoes.hoje) || new Date().toISOString().slice(0, 10);
    const avisos = [];
    const erros = [];

    const imcAtual = imc(d.peso_kg, d.altura_cm);
    const temAlvo = Number.isFinite(d.peso_alvo_kg);
    const temPrazo = Number.isFinite(d.prazo_semanas);

    /* direção: perder, ganhar ou manter */
    let direcao;
    if (d.objetivo === 'perder') direcao = 'perder';
    else if (d.objetivo === 'ganhar' || d.objetivo === 'foco_musculo') direcao = 'ganhar';
    else direcao = 'manter';

    if (d.objetivo === 'competicao' && temAlvo && d.peso_alvo_kg !== d.peso_kg) {
      direcao = d.peso_alvo_kg < d.peso_kg ? 'perder' : 'ganhar'; // categoria de peso
    }
    if (temAlvo) {
      if (d.objetivo === 'perder' && d.peso_alvo_kg >= d.peso_kg) erros.push({ campo: 'peso_alvo_kg', codigo: 'objetivo_incoerente', texto: 'Para perder peso, o peso-alvo precisa ser menor que o atual.' });
      if ((d.objetivo === 'ganhar' || d.objetivo === 'foco_musculo') && d.peso_alvo_kg <= d.peso_kg) erros.push({ campo: 'peso_alvo_kg', codigo: 'objetivo_incoerente', texto: 'Para ganhar massa, o peso-alvo precisa ser maior que o atual.' });
      if (d.objetivo === 'recomposicao' || d.objetivo === 'manutencao') avisos.push({ codigo: 'alvo_ignorado', nivel: 'info', texto: 'Nesse objetivo o peso fica estável; o peso-alvo foi ignorado.' });
      const imcAlvo = imc(d.peso_alvo_kg, d.altura_cm);
      if (imcAlvo < 18.5) erros.push({ campo: 'peso_alvo_kg', codigo: 'alvo_abaixo_do_saudavel', texto: 'Esse peso-alvo corresponde a IMC abaixo de 18,5 (abaixo do peso). Escolha um alvo mais alto.' });
    }
    if (direcao === 'perder' && imcAtual < 18.5) erros.push({ campo: 'objetivo', codigo: 'abaixo_do_peso', texto: 'Seu IMC já está abaixo de 18,5; o app não monta plano de perda de peso.' });
    if (erros.length) return { ok: false, erros };

    /* gasto */
    const tmb = 10 * d.peso_kg + 6.25 * d.altura_cm - 5 * d.idade + (d.sexo === 'm' ? 5 : -161);
    const gasto = tmb * ATIVIDADE[d.atividade];

    /* ritmo */
    const diff = temAlvo && d.objetivo !== 'recomposicao' && d.objetivo !== 'manutencao' && direcao !== 'manter' ? Math.abs(d.peso_alvo_kg - d.peso_kg) : null;
    let ritmoPct = 0, semanas = null, prazo = { pedido: temPrazo ? d.prazo_semanas : null, inviavel: false, realista_semanas: null, minimo_semanas: null };

    if (direcao !== 'manter') {
      const lim = RITMO[direcao];
      const maxKgSem = d.peso_kg * lim.max / 100;
      ritmoPct = lim.padrao;
      if (diff !== null) {
        if (temPrazo) {
          const exigidoPct = (diff / d.prazo_semanas) / d.peso_kg * 100;
          if (exigidoPct > lim.max + 1e-9) {
            // NÃO aplica o prazo pedido: usa o ritmo máximo seguro e mostra o prazo realista
            prazo.inviavel = true;
            prazo.minimo_semanas = Math.ceil(diff / maxKgSem - 1e-9);
            ritmoPct = lim.padrao;
            avisos.push({ codigo: 'prazo_inviavel', nivel: 'alto', texto: `Em ${d.prazo_semanas} semanas o ritmo passaria de ${lim.max}% do peso por semana, o limite seguro. Prazo realista: cerca de ${Math.ceil(diff / (d.peso_kg * lim.padrao / 100))} semanas no ritmo recomendado (mínimo ${prazo.minimo_semanas} no ritmo máximo). Escolha um prazo maior.` });
          } else {
            ritmoPct = Math.max(exigidoPct, 0);
            if (exigidoPct < lim.min) avisos.push({ codigo: 'ritmo_lento', nivel: 'info', texto: `Seu prazo pede um ritmo suave (${r2(exigidoPct)}% por semana), abaixo do típico. Funciona, só demora.` });
          }
        }
        const kgSem = d.peso_kg * ritmoPct / 100;
        semanas = prazo.inviavel || !temPrazo ? Math.ceil(diff / kgSem - 1e-9) : d.prazo_semanas;
        if (prazo.inviavel) prazo.realista_semanas = semanas; // semanas no ritmo recomendado
      }
    } else if (temPrazo) {
      avisos.push({ codigo: 'prazo_ignorado', nivel: 'info', texto: 'Sem variação de peso, o prazo não é usado.' });
    }

    let kgSemana = d.peso_kg * ritmoPct / 100;
    let deltaDia = kgSemana * KCAL_POR_KG / 7;
    let calorias = direcao === 'perder' ? gasto - deltaDia : direcao === 'ganhar' ? gasto + deltaDia : gasto;

    /* piso calórico */
    const piso = PISO[d.sexo];
    let pisoAplicado = false;
    if (direcao === 'perder' && calorias < piso) {
      pisoAplicado = true;
      calorias = piso;
      deltaDia = Math.max(0, gasto - piso);
      kgSemana = deltaDia * 7 / KCAL_POR_KG;
      ritmoPct = kgSemana / d.peso_kg * 100;
      if (diff !== null) semanas = kgSemana > 0 ? Math.ceil(diff / kgSemana - 1e-9) : null;
      avisos.push({ codigo: 'piso_calorico', nivel: 'alto', texto: `Para esse perfil, ${piso} kcal é o mínimo do app. O ritmo foi reduzido para o que cabe nesse piso.` });
    }
    calorias = r0(calorias);

    /* macros */
    const h = d.altura_cm / 100;
    const pesoRef = Math.min(d.peso_kg, 30 * h * h);           // proteína por kg não dispara em obesidade
    const proteina = r0(PROTEINA_G_KG[d.objetivo] * pesoRef);
    let gordura = r0(Math.max(0.25 * calorias / 9, 0.6 * pesoRef));
    let carbo = r0((calorias - proteina * 4 - gordura * 9) / 4);
    if (carbo < 0) { carbo = 0; gordura = Math.max(0, r0((calorias - proteina * 4) / 9)); }
    if (carbo < 50) avisos.push({ codigo: 'carbo_baixo', nivel: 'atencao', texto: 'Carboidrato muito baixo nessa meta; pode atrapalhar o rendimento no treino.' });

    /* avisos de saúde */
    if (imcAtual < 18.5) avisos.push({ codigo: 'consulte_profissional', nivel: 'alto', texto: 'Seu IMC está abaixo de 18,5. Procure um médico ou nutricionista antes de seguir qualquer plano.' });
    else if (imcAtual >= 35) avisos.push({ codigo: 'consulte_profissional', nivel: 'alto', texto: 'Seu IMC está em faixa de risco (35 ou mais). Procure um médico e um nutricionista para acompanhar o plano.' });
    else if (imcAtual >= 30) avisos.push({ codigo: 'acompanhamento', nivel: 'atencao', texto: 'Com IMC acima de 30, vale ter acompanhamento de médico ou nutricionista.' });
    if (diff !== null && (diff >= 20 || diff / d.peso_kg >= 0.15)) avisos.push({ codigo: 'meta_grande', nivel: 'alto', texto: 'Meta de mudança grande de peso (20 kg ou mais, ou mais de 15%). Faça com acompanhamento de nutricionista e médico.' });
    if (d.objetivo === 'competicao') avisos.push({ codigo: 'competicao', nivel: 'atencao', texto: 'Preparação para competição: ajustes finos de dieta e peso devem ser feitos com treinador e nutricionista.' });

    return {
      ok: true,
      direcao,
      imc: r2(imcAtual),
      tmb: r0(tmb),
      gasto_total: r0(gasto),
      calorias,
      proteina_g: proteina,
      carbo_g: carbo,
      gordura_g: gordura,
      ritmo_semanal_kg: r2(direcao === 'perder' ? -kgSemana : kgSemana),
      ritmo_pct: r2(ritmoPct),
      semanas_estimadas: semanas,
      data_estimada: semanas !== null ? addDias(hoje, semanas * 7) : null,
      prazo,
      piso_aplicado: pisoAplicado,
      avisos
    };
  }

  return { calcular, validar, imc, ATIVIDADE, OBJETIVOS, RITMO, PISO, KCAL_POR_KG, LIMITES };
});
