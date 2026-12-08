'use strict';
/* ATLAS — catálogo de músculos (ficha, exercícios por objetivo, volume semanal por músculo).
   Módulo puro (window.AtlasMusculos / require). Conteúdo educativo geral, sem prescrição médica.
   Peso do exercício em cada músculo: 1 = principal, 0,5 = auxiliar. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AtlasMusculos = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  const r1 = n => Math.round(n * 10) / 10;

  /* ---------- exercícios: id → { nome, unit, m: músculos } ---------- */
  const X = (nome, unit, m) => ({ nome, unit, m });
  const EX = {
    supino_reto: X('Supino reto', 'kg', { peitoral: 1, triceps: .5, deltoide_anterior: .5 }),
    supino_inclinado: X('Supino inclinado com halteres', 'kg', { peitoral: 1, deltoide_anterior: .5, triceps: .5 }),
    supino_fechado: X('Supino fechado', 'kg', { triceps: 1, peitoral: .5, deltoide_anterior: .5 }),
    crucifixo: X('Crucifixo com halteres', 'kg', { peitoral: 1, deltoide_anterior: .5 }),
    crossover: X('Crossover na polia', 'kg', { peitoral: 1 }),
    flexao: X('Flexão de braço', 'reps', { peitoral: 1, triceps: .5, deltoide_anterior: .5 }),
    desenvolvimento_barra: X('Desenvolvimento militar com barra', 'kg', { deltoide_anterior: 1, deltoide_lateral: .5, triceps: .5, trapezio: .5 }),
    remada_alta: X('Remada alta', 'kg', { deltoide_lateral: 1, trapezio: 1, biceps: .5 }),
    remada_apoiada: X('Remada apoiada no peito', 'kg', { romboides: 1, dorsais: .5, trapezio: .5, deltoide_posterior: .5 }),
    bom_dia: X('Bom dia (good morning)', 'kg', { lombar: 1, posterior_coxa: 1, gluteos: .5 }),
    barra_supinada: X('Barra fixa supinada', 'reps', { biceps: 1, dorsais: 1, braquial: .5 }),
    rosca_corda: X('Rosca martelo na corda', 'kg', { braquial: 1, braquiorradial: 1, biceps: .5 }),
    flexao_fechada: X('Flexão fechada', 'reps', { triceps: 1, peitoral: .5, deltoide_anterior: .5 }),
    desenvolvimento: X('Desenvolvimento com halteres', 'kg', { deltoide_anterior: 1, deltoide_lateral: .5, triceps: .5 }),
    elevacao_frontal: X('Elevação frontal', 'kg', { deltoide_anterior: 1 }),
    elevacao_lateral: X('Elevação lateral', 'kg', { deltoide_lateral: 1 }),
    crucifixo_inverso: X('Crucifixo inverso', 'kg', { deltoide_posterior: 1, romboides: .5, trapezio: .5 }),
    face_pull: X('Face pull', 'kg', { deltoide_posterior: 1, romboides: .5, trapezio: .5 }),
    encolhimento: X('Encolhimento com halteres', 'kg', { trapezio: 1, antebraco_flexores: .5 }),
    puxada_frontal: X('Puxada frontal', 'kg', { dorsais: 1, biceps: .5 }),
    barra_fixa: X('Barra fixa', 'reps', { dorsais: 1, biceps: .5, braquial: .5 }),
    remada_curvada: X('Remada curvada', 'kg', { dorsais: 1, romboides: .5, trapezio: .5, biceps: .5, lombar: .5 }),
    remada_sentada: X('Remada sentada', 'kg', { dorsais: 1, romboides: .5, trapezio: .5, biceps: .5 }),
    remada_unilateral: X('Remada unilateral', 'kg', { dorsais: 1, romboides: .5, biceps: .5 }),
    retracao_escapular: X('Retração escapular na polia', 'kg', { romboides: 1, trapezio: .5 }),
    hiperextensao: X('Hiperextensão lombar', 'reps', { lombar: 1, gluteos: .5, posterior_coxa: .5 }),
    terra: X('Levantamento terra', 'kg', { posterior_coxa: 1, gluteos: 1, lombar: 1, trapezio: .5, mao_pegada: .5, quadriceps: .5 }),
    terra_romeno: X('Levantamento terra romeno', 'kg', { posterior_coxa: 1, gluteos: .5, lombar: .5 }),
    rosca_direta: X('Rosca direta', 'kg', { biceps: 1, braquial: .5, antebraco_flexores: .5 }),
    rosca_inclinada: X('Rosca inclinada', 'kg', { biceps: 1, braquial: .5 }),
    rosca_concentrada: X('Rosca concentrada', 'kg', { biceps: 1 }),
    rosca_scott: X('Rosca scott', 'kg', { biceps: 1, braquial: .5 }),
    rosca_martelo: X('Rosca martelo', 'kg', { braquial: 1, braquiorradial: 1, biceps: .5 }),
    rosca_inversa: X('Rosca inversa', 'kg', { braquiorradial: 1, antebraco_extensores: 1, braquial: .5 }),
    rosca_punho: X('Rosca de punho', 'kg', { antebraco_flexores: 1 }),
    rosca_punho_inversa: X('Rosca de punho inversa', 'kg', { antebraco_extensores: 1 }),
    suspensao_barra: X('Suspensão na barra', 's', { mao_pegada: 1, antebraco_flexores: .5, dorsais: .5 }),
    caminhada_fazendeiro: X('Caminhada do fazendeiro', 'kg', { mao_pegada: 1, trapezio: .5, antebraco_flexores: .5 }),
    triceps_corda: X('Tríceps corda', 'kg', { triceps: 1 }),
    triceps_testa: X('Tríceps testa', 'kg', { triceps: 1 }),
    triceps_frances: X('Tríceps francês', 'kg', { triceps: 1 }),
    mergulho: X('Mergulho', 'reps', { triceps: 1, peitoral: .5, deltoide_anterior: .5 }),
    prancha: X('Prancha', 's', { abdomen: 1, obliquos: .5 }),
    abdominal: X('Abdominal na máquina', 'kg', { abdomen: 1 }),
    elevacao_pernas: X('Elevação de pernas', 'reps', { abdomen: 1 }),
    prancha_lateral: X('Prancha lateral', 's', { obliquos: 1, abdomen: .5 }),
    lenhador: X('Rotação na polia (lenhador)', 'kg', { obliquos: 1, abdomen: .5 }),
    agachamento: X('Agachamento livre', 'kg', { quadriceps: 1, gluteos: .5, posterior_coxa: .5, adutores: .5 }),
    agachamento_corpo: X('Agachamento com peso do corpo', 'reps', { quadriceps: 1, gluteos: .5 }),
    agachamento_sumo: X('Agachamento sumô', 'kg', { adutores: 1, quadriceps: .5, gluteos: .5 }),
    leg_press: X('Leg press', 'kg', { quadriceps: 1, gluteos: .5 }),
    extensora: X('Cadeira extensora', 'kg', { quadriceps: 1 }),
    afundo: X('Afundo', 'kg', { quadriceps: 1, gluteos: .5 }),
    bulgaro: X('Agachamento búlgaro', 'kg', { quadriceps: 1, gluteos: 1 }),
    mesa_flexora: X('Mesa flexora', 'kg', { posterior_coxa: 1 }),
    stiff: X('Stiff com halteres', 'kg', { posterior_coxa: 1, gluteos: .5, lombar: .5 }),
    pelvica: X('Elevação pélvica', 'kg', { gluteos: 1, posterior_coxa: .5 }),
    abdutora: X('Cadeira abdutora', 'kg', { gluteos: 1 }),
    adutora: X('Cadeira adutora', 'kg', { adutores: 1 }),
    copenhagen: X('Prancha lateral com adução (copenhagen)', 's', { adutores: 1, obliquos: .5 }),
    panturrilha_pe: X('Panturrilha em pé', 'kg', { panturrilhas: 1 }),
    panturrilha_sentado: X('Panturrilha sentado', 'kg', { panturrilhas: 1 }),
    pular_corda: X('Pular corda', 's', { panturrilhas: 1 })
  };
  /* apelidos para nomes antigos/digitados que não batem exatamente */
  const APELIDOS = { 'rosca martelo': 'rosca_martelo', 'barra': 'barra_fixa', 'panturrilha': 'panturrilha_pe', 'stiff': 'stiff', 'abdominal': 'abdominal' };
  const POR_NOME = {};
  for (const [id, x] of Object.entries(EX)) POR_NOME[norm(x.nome)] = id;
  for (const [n, id] of Object.entries(APELIDOS)) POR_NOME[norm(n)] = id;

  /* ---------- músculos ---------- */
  const OBJ = ['forca', 'hipertrofia', 'resistencia'];
  const OBJ_NOME = { forca: 'Força', hipertrofia: 'Hipertrofia', resistencia: 'Resistência' };
  const P = (ex, series, reps, descanso_s) => ({ ex, series, reps: String(reps), descanso_s });
  const M = (id, nome, vista, onde, funcao, forca, hipertrofia, resistencia, dicas) => ({ id, nome, vista, onde, funcao, exercicios: { forca, hipertrofia, resistencia }, dicas });
  const MUSCULOS = [
    M('deltoide_anterior', 'Deltoide anterior', 'front', 'Frente do ombro.', 'Levanta o braço para a frente e ajuda em todo empurrar acima do peito.',
      [P('desenvolvimento_barra', 4, '4–6', 150), P('desenvolvimento', 4, '5–6', 150)], [P('desenvolvimento', 3, '8–12', 90), P('elevacao_frontal', 3, '10–12', 60)], [P('elevacao_frontal', 3, '15–20', 40), P('desenvolvimento', 3, '15–20', 40)],
      ['Já trabalha bastante nos supinos: cuidado para não exagerar no volume.', 'Mantenha as costelas "fechadas"; não arqueie a lombar para subir a carga.']),
    M('deltoide_lateral', 'Deltoide lateral', 'front', 'Lado do ombro (dá a largura).', 'Afasta o braço para o lado (abdução).',
      [P('elevacao_lateral', 4, '6–8', 90), P('remada_alta', 4, '5–6', 120)], [P('elevacao_lateral', 4, '10–15', 60), P('remada_alta', 3, '10–12', 75)], [P('elevacao_lateral', 3, '20–25', 30)],
      ['Suba até a altura do ombro, com o cotovelo levemente dobrado.', 'Carga moderada e sem balançar o tronco rende mais que carga alta com embalo.']),
    M('deltoide_posterior', 'Deltoide posterior', 'back', 'Parte de trás do ombro.', 'Leva o braço para trás e ajuda a manter os ombros alinhados.',
      [P('crucifixo_inverso', 4, '6–8', 90), P('face_pull', 4, '8–10', 90)], [P('crucifixo_inverso', 4, '12–15', 60), P('face_pull', 3, '12–15', 60)], [P('face_pull', 3, '20–25', 30), P('crucifixo_inverso', 3, '20', 30)],
      ['Pense em levar os cotovelos para trás, não as mãos.', 'Pouca carga e boa contração: é um músculo pequeno.']),
    M('peitoral', 'Peitoral', 'front', 'Frente do tórax.', 'Aproxima o braço do corpo e empurra (supino, flexão).',
      [P('supino_reto', 5, '3–5', 180), P('supino_inclinado', 4, '4–6', 150)], [P('supino_reto', 4, '8–10', 90), P('supino_inclinado', 3, '10–12', 90), P('crucifixo', 3, '12–15', 60)], [P('flexao', 3, '15–25', 40), P('crossover', 3, '15–20', 40)],
      ['Escápulas juntas e "apoiadas" no banco durante o supino.', 'No crucifixo, cotovelos levemente flexionados e descida controlada.']),
    M('trapezio', 'Trapézio', 'back', 'Do pescoço ao meio das costas, entre os ombros.', 'Eleva e aproxima as escápulas.',
      [P('encolhimento', 4, '5–6', 120), P('remada_alta', 3, '5–6', 120)], [P('encolhimento', 4, '10–12', 75), P('remada_alta', 3, '10–12', 75)], [P('encolhimento', 3, '20–25', 30)],
      ['Suba os ombros em linha reta, sem girar.', 'Pausa de 1 s no topo.']),
    M('dorsais', 'Dorsais', 'back', 'Lateral e meio das costas (largura).', 'Puxa o braço para baixo e para trás (puxadas e remadas).',
      [P('barra_fixa', 4, '3–6', 180), P('remada_curvada', 4, '4–6', 150)], [P('puxada_frontal', 4, '8–12', 90), P('remada_sentada', 3, '10–12', 90), P('remada_unilateral', 3, '10–12', 75)], [P('puxada_frontal', 3, '15–20', 40), P('remada_sentada', 3, '15–20', 40)],
      ['Comece a puxada abaixando as escápulas, depois dobre os cotovelos.', 'Pense em levar os cotovelos ao bolso.']),
    M('romboides', 'Romboides', 'back', 'Entre as escápulas, sob o trapézio.', 'Aproxima as escápulas e estabiliza a postura.',
      [P('remada_apoiada', 4, '5–6', 120), P('retracao_escapular', 3, '8', 90)], [P('retracao_escapular', 3, '12–15', 60), P('remada_apoiada', 3, '10–12', 75)], [P('retracao_escapular', 3, '20', 30)],
      ['Aperte as escápulas uma contra a outra e segure 1 s.', 'Evite encolher os ombros durante o movimento.']),
    M('lombar', 'Lombar (eretores da espinha)', 'back', 'Parte baixa das costas, ao lado da coluna.', 'Mantém a coluna ereta e estende o tronco.',
      [P('terra', 3, '3–5', 180)], [P('hiperextensao', 3, '10–15', 60), P('bom_dia', 3, '8–10', 90)], [P('hiperextensao', 3, '15–20', 40)],
      ['Coluna neutra: suba até alinhar o tronco, sem hiperestender.', 'Dor aguda na coluna: pare e procure um profissional.']),
    M('biceps', 'Bíceps braquial', 'front', 'Frente do braço.', 'Dobra o cotovelo e gira o antebraço com a palma para cima.',
      [P('rosca_direta', 4, '5–6', 120), P('barra_supinada', 3, '4–6', 150)], [P('rosca_inclinada', 3, '10–12', 60), P('rosca_direta', 3, '8–12', 75), P('rosca_concentrada', 3, '10–12', 45)], [P('rosca_direta', 3, '15–20', 30)],
      ['Cotovelos colados ao corpo, sem balançar.', 'Desça em 2–3 s: a fase negativa também constrói músculo.']),
    M('braquial', 'Braquial', 'front', 'Sob o bíceps, no meio do braço.', 'Dobra o cotovelo em qualquer posição da mão.',
      [P('rosca_martelo', 4, '5–6', 120)], [P('rosca_martelo', 3, '10–12', 60), P('rosca_corda', 3, '10–12', 60)], [P('rosca_martelo', 3, '15–20', 30)],
      ['A rosca martelo (pegada neutra) o recruta bem, junto com o braquiorradial.', 'Controle a descida.']),
    M('braquiorradial', 'Braquiorradial', 'front', 'Lado do antebraço, perto do cotovelo.', 'Dobra o cotovelo, principalmente com pegada neutra ou pronada.',
      [P('rosca_martelo', 4, '5–6', 120)], [P('rosca_inversa', 3, '10–12', 60), P('rosca_martelo', 3, '10–12', 60)], [P('rosca_inversa', 3, '15–20', 30)],
      ['Rosca inversa (palmas para baixo) pede carga bem menor que a rosca direta.', 'Punhos retos, sem deixar a mão cair.']),
    M('triceps', 'Tríceps', 'back', 'Parte de trás do braço (maior parte do volume do braço).', 'Estende o cotovelo (empurrar).',
      [P('supino_fechado', 4, '4–6', 150), P('mergulho', 4, '4–6', 150)], [P('triceps_corda', 3, '10–15', 60), P('triceps_testa', 3, '8–12', 75), P('triceps_frances', 3, '10–12', 60)], [P('triceps_corda', 3, '15–25', 30), P('flexao_fechada', 3, '10–20', 40)],
      ['Cotovelos apontando para a frente, sem abrir.', 'Estenda o braço por completo ao fim de cada repetição.']),
    M('antebraco_flexores', 'Flexores do antebraço', 'front', 'Parte de dentro (palma) do antebraço.', 'Fecham a mão e dobram o punho para a palma.',
      [P('rosca_punho', 3, '8–10', 75)], [P('rosca_punho', 3, '12–15', 45)], [P('rosca_punho', 3, '20–25', 30)],
      ['Apoie o antebraço no banco e mova só o punho.', 'Carga leve; descer devagar protege o punho.']),
    M('antebraco_extensores', 'Extensores do antebraço', 'back', 'Parte de fora (dorso) do antebraço.', 'Abrem a mão e levam o punho para trás.',
      [P('rosca_inversa', 3, '6–8', 90)], [P('rosca_punho_inversa', 3, '12–15', 45), P('rosca_inversa', 3, '10–12', 60)], [P('rosca_punho_inversa', 3, '20–25', 30)],
      ['Rosca inversa e rosca de punho inversa trabalham este grupo, não os flexores.', 'Use carga bem leve.']),
    M('mao_pegada', 'Mão e pegada', 'front', 'Mãos e músculos curtos da palma.', 'Sustentar peso: a pegada limita remadas, terra e puxadas.',
      [P('suspensao_barra', 3, '20–40 s', 90), P('caminhada_fazendeiro', 4, '20–30 s', 90)], [P('suspensao_barra', 3, '30–45 s', 60), P('caminhada_fazendeiro', 3, '30–40 s', 60)], [P('suspensao_barra', 3, '45–60 s', 45)],
      ['Pegada com o polegar em volta da barra.', 'Evite usar munhequeira em todo treino para a pegada evoluir.']),
    M('abdomen', 'Abdômen (reto abdominal)', 'front', 'Frente da barriga.', 'Flexiona o tronco e estabiliza a coluna.',
      [P('abdominal', 4, '6–10', 90), P('elevacao_pernas', 3, '8–12', 90)], [P('abdominal', 3, '10–15', 60), P('elevacao_pernas', 3, '10–15', 60)], [P('prancha', 3, '30–60 s', 30), P('elevacao_pernas', 3, '15–20', 30)],
      ['Expire na subida e mantenha o queixo neutro.', 'A definição visível depende também do percentual de gordura, não só do treino.']),
    M('obliquos', 'Oblíquos', 'front', 'Laterais da cintura.', 'Giram e inclinam o tronco; resistem à rotação.',
      [P('lenhador', 3, '6–8', 90)], [P('lenhador', 3, '10–12', 60), P('prancha_lateral', 3, '30 s', 45)], [P('prancha_lateral', 3, '40–60 s', 30)],
      ['Gire o tronco, não só os braços.', 'Prancha lateral: corpo em linha reta, quadril alto.']),
    M('gluteos', 'Glúteos', 'back', 'Parte de trás do quadril.', 'Estendem o quadril e afastam a perna do corpo.',
      [P('pelvica', 4, '5–6', 150), P('terra', 3, '3–5', 180)], [P('pelvica', 4, '8–12', 75), P('bulgaro', 3, '8–10', 90), P('abdutora', 3, '12–15', 60)], [P('pelvica', 3, '15–20', 40), P('abdutora', 3, '20', 30)],
      ['Na elevação pélvica, pausa de 1 s no topo sem arquear a lombar.', 'Empurre pelos calcanhares.']),
    M('quadriceps', 'Quadríceps', 'front', 'Frente da coxa.', 'Estende o joelho (agachar, subir, chutar).',
      [P('agachamento', 5, '3–5', 180), P('leg_press', 4, '5–6', 150)], [P('leg_press', 4, '10–12', 90), P('extensora', 3, '12–15', 60), P('afundo', 3, '10 por perna', 75)], [P('agachamento_corpo', 3, '20–30', 30), P('extensora', 3, '20', 30)],
      ['Joelhos acompanham a direção dos pés.', 'Desça até onde mantiver a coluna neutra.']),
    M('posterior_coxa', 'Posteriores de coxa', 'back', 'Parte de trás da coxa.', 'Dobram o joelho e estendem o quadril.',
      [P('terra_romeno', 4, '4–6', 150), P('terra', 3, '3–5', 180)], [P('mesa_flexora', 3, '10–12', 60), P('stiff', 3, '8–12', 90), P('terra_romeno', 3, '8–10', 90)], [P('mesa_flexora', 3, '15–20', 30)],
      ['No romeno, quadril para trás e joelhos levemente flexionados.', 'Sinta o alongamento atrás da coxa antes de subir.']),
    M('adutores', 'Adutores', 'front', 'Parte interna da coxa.', 'Aproximam a perna da linha do corpo e estabilizam o quadril.',
      [P('agachamento_sumo', 4, '5–6', 150)], [P('adutora', 3, '12–15', 60), P('agachamento_sumo', 3, '10–12', 90)], [P('copenhagen', 3, '20–30 s', 30), P('adutora', 3, '20', 30)],
      ['Controle a volta da máquina; não deixe o peso "bater".', 'Copenhagen é intenso: comece com apoio no joelho.']),
    M('panturrilhas', 'Panturrilhas', 'back', 'Parte de trás da perna, abaixo do joelho.', 'Elevam o calcanhar (ficar na ponta dos pés, saltar, correr).',
      [P('panturrilha_pe', 4, '6–8', 90)], [P('panturrilha_pe', 4, '12–15', 45), P('panturrilha_sentado', 3, '15–20', 45)], [P('pular_corda', 3, '45–60 s', 30), P('panturrilha_pe', 3, '25', 30)],
      ['Amplitude total: calcanhar bem abaixo do degrau e pausa no topo.', 'Joelho estendido (em pé) trabalha mais o gastrocnêmio; sentado, mais o sóleo.'])
  ];
  const POR_ID = Object.fromEntries(MUSCULOS.map(m => [m.id, m]));

  /* ---------- consultas ---------- */
  const musculo = id => POR_ID[id] || null;
  const exercicio = id => EX[id] ? { id, ...EX[id] } : null;
  const exercicioPorNome = nome => { const id = POR_NOME[norm(nome)]; return id ? exercicio(id) : null; };

  /* objetivo do Perfil → objetivo de treino do catálogo (regra simples e editável aqui) */
  const OBJ_PERFIL = { ganhar: 'hipertrofia', recomposicao: 'hipertrofia', foco_musculo: 'hipertrofia', perder: 'hipertrofia', competicao: 'resistencia', manutencao: 'resistencia' };
  const objetivoDe = perfilObj => OBJ_PERFIL[perfilObj] || 'hipertrofia';

  /* ficha: exercícios do objetivo, já com nome/unidade e músculos que trabalham */
  function exerciciosDe(idMusculo, objetivo) {
    const m = POR_ID[idMusculo]; if (!m || !OBJ.includes(objetivo)) return [];
    return m.exercicios[objetivo].map(p => ({ ...p, ...exercicio(p.ex) }));
  }

  /* palavras-chave para exercícios digitados à mão (fallback, 1 músculo principal) */
  const KEYWORDS = [[/supino|peck|flexao/, 'peitoral'], [/crucifixo inverso|face pull/, 'deltoide_posterior'], [/crucifixo/, 'peitoral'], [/remada|puxada|barra fixa|pulldown/, 'dorsais'],
    [/elevacao lateral/, 'deltoide_lateral'], [/desenvolvimento|elevacao frontal|ombro/, 'deltoide_anterior'], [/martelo/, 'braquial'], [/rosca/, 'biceps'], [/triceps|mergulho|paralela/, 'triceps'],
    [/agachamento|leg press|extensora|afundo|passada|avanco|hack/, 'quadriceps'], [/flexora|stiff|terra/, 'posterior_coxa'], [/pelvica|gluteo|coice|abdutora/, 'gluteos'], [/adutora/, 'adutores'],
    [/panturrilha|gemeos/, 'panturrilhas'], [/obliquo|lateral|lenhador/, 'obliquos'], [/abdominal|prancha|abdomen|infra/, 'abdomen'], [/encolhimento|trapezio/, 'trapezio'], [/lombar|hiperext/, 'lombar'], [/punho|antebraco/, 'antebraco_flexores']];
  function musculosDe(nome) {
    const ex = exercicioPorNome(nome); if (ex) return { ...ex.m };
    const n = norm(nome);
    for (const [re, m] of KEYWORDS) if (re.test(n)) return { [m]: 1 };
    return {};
  }

  /* séries da semana por músculo (mesmo formato de AtlasTreino.seriesPorMusculo, mas por músculo fino) */
  function seriesPorMusculo(lista) {
    const out = {};
    for (const x of Array.isArray(lista) ? lista : []) {
      const n = Number(x && x.series); if (!(n > 0)) continue;
      for (const [m, w] of Object.entries(musculosDe(x.nome))) out[m] = r1((out[m] || 0) + n * w);
    }
    return out;
  }
  /* mesma escala do mapa muscular (~10 séries/semana é bom volume); músculos pequenos usam o mesmo limite */
  const nivelVolume = s => (!(s > 0) ? 0 : s < 4 ? 1 : s < 8 ? 2 : s < 12 ? 3 : 4);

  /* última vez treinado: treinos = [{ date, ex:[{nome, series:[{carga,reps}]}] }] → { data, series } por músculo */
  function ultimaVez(treinos) {
    const out = {};
    for (const t of Array.isArray(treinos) ? treinos : []) {
      for (const x of t.ex || []) {
        for (const [m, w] of Object.entries(musculosDe(x.nome))) if (w >= 1 && (!out[m] || t.date > out[m])) out[m] = t.date;
      }
    }
    return out;
  }
  /* melhor carga (1RM estimado, Epley) por exercício que trabalha o músculo como principal */
  function recordesDoMusculo(idMusculo, treinos) {
    const por = {};
    for (const t of Array.isArray(treinos) ? treinos : []) for (const x of t.ex || []) {
      if ((musculosDe(x.nome)[idMusculo] || 0) < 1 || x.unit !== 'kg') continue;
      for (const z of x.series || []) {
        const c = Number(z.carga), r = Number(z.reps); if (!(c > 0) || !(r > 0)) continue;
        const rm = r <= 1 ? c : c * (1 + Math.min(r, 15) / 30);
        if (!por[x.nome] || rm > por[x.nome].rm) por[x.nome] = { nome: x.nome, carga: c, reps: r, rm: r1(rm), date: t.date };
      }
    }
    return Object.values(por).sort((a, b) => b.rm - a.rm);
  }

  return { OBJ, OBJ_NOME, MUSCULOS, EX, musculo, exercicio, exercicioPorNome, objetivoDe, exerciciosDe, musculosDe, seriesPorMusculo, nivelVolume, ultimaVez, recordesDoMusculo };
});
