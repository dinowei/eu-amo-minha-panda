'use strict';
/* POST /api/nutricao/analisar  — foto (JPEG/PNG/WebP, até 5 MB) e/ou texto livre -> itens identificados
   GET  /api/nutricao/buscar?q= — busca na tabela de composição (para adicionar itens à mão)
   GET  /api/nutricao/status
   A chave da NVIDIA nunca sai do servidor. Fotos não são gravadas em lugar nenhum. */
const router = require('express').Router();
const secrets = require('../config/secrets');
const { rateLimit } = require('../middleware/security');
const { carregarArquivo } = require('../lib/taco');
const N = require('../lib/nutricao');
const Rot = require('../../shared/rotulo');
const Perg = require('../../shared/pergunta');
const path = require('node:path');
const { criarCadeia, logArquivo, ErroCadeia } = require('../lib/cadeia');

const taco = carregarArquivo();
const MAX_IMG = 5 * 1024 * 1024;
const REFEICOES = ['cafe', 'almoco', 'lanche', 'jantar', 'extra'];

const limite = rateLimit({ windowMs: 60 * 60 * 1000, max: 30 });

/* confere tipo real pelos primeiros bytes, não só pelo prefixo declarado */
function imagemValida(dataUrl) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!m) return { erro: 'Formato de imagem não aceito (use JPEG, PNG ou WebP).' };
  const bytes = Math.floor(m[2].length * 3 / 4);
  if (bytes > MAX_IMG) return { erro: 'Imagem acima de 5 MB.', status: 413 };
  const h = Buffer.from(m[2].slice(0, 24), 'base64');
  const ok = m[1] === 'jpeg' ? h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff
    : m[1] === 'png' ? h[0] === 0x89 && h.toString('latin1', 1, 4) === 'PNG'
      : h.toString('latin1', 0, 4) === 'RIFF' && h.toString('latin1', 8, 12) === 'WEBP';
  return ok ? { ok: true } : { erro: 'O arquivo não é uma imagem válida.' };
}

const cadeia = criarCadeia({
  provedores: secrets.PROVEDORES,
  log: logArquivo(process.env.NUTRI_LOG === 'off' ? null : path.join(__dirname, '..', 'logs', 'nutri.jsonl'))
});

router.get('/status', (req, res) => res.json({ ia: secrets.NUTRI_CHAIN_FOTO.concat(secrets.NUTRI_CHAIN_TEXTO).some(e => Boolean(secrets.PROVEDORES[e.provedor])) }));   // só sim/não; exige login (requireSession no server.js)

router.get('/buscar', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : '';
  res.json({ resultados: q.trim().length >= 2 ? taco.buscar(q, 8).map(r => r.alimento) : [] });
});

router.post('/analisar', limite, async (req, res) => {
  try {
    const { imagem, texto, refeicao, dica } = req.body || {};
    const temImagem = typeof imagem === 'string' && imagem.length > 0;
    const desc = typeof texto === 'string' ? texto.trim().slice(0, 600) : '';
    if (imagem !== undefined && typeof imagem !== 'string') return res.status(400).json({ error: 'Imagem inválida.' });
    if (!temImagem && !desc) return res.status(400).json({ error: 'Envie uma foto ou descreva o que comeu.' });
    if (temImagem) {
      const v = imagemValida(imagem);
      if (!v.ok) return res.status(v.status || 400).json({ error: v.erro });
    }
    const ref = REFEICOES.includes(refeicao) ? refeicao : '';
    const msg = N.montarMensagem({ texto: desc, refeicao: ref, temImagem, dica: dica === 'rotulo' || dica === 'prato' ? dica : '' });
    const usuario = temImagem ? [{ type: 'text', text: msg }, { type: 'image_url', image_url: { url: imagem } }] : msg;
    const base = [{ role: 'system', content: N.SISTEMA }, { role: 'user', content: usuario }];

    // modelo -> JSON estrito -> tabela -> validador; qualquer falha tenta de novo e depois passa ao próximo modelo
    const interpretar = texto => {
      const obj = N.extrairJSON(texto);
      if (N.modoDe(obj) === 'rotulo') {
        // rótulo: a IA lê a tabela e interpreta o texto; as contas são do código (shared/rotulo.js)
        if (!temImagem) return { erro: 'formato' };
        const l = Rot.lerRotulo(obj.rotulo);
        if (!l.ok) return { erro: l.erro === 'implausivel' ? 'validacao' : 'formato' };
        const bruto = desc && obj.consumo ? obj.consumo : null;       // sem texto do usuário não há consumo a interpretar
        const analise = Rot.analisar(l.rotulo, bruto);
        const consumo = bruto ? Rot.consumoDe(bruto) : null;
        return { valor: { modo: 'rotulo', ...analise, consumo, observacoes: typeof obj.observacoes === 'string' ? obj.observacoes.slice(0, 300) : '' } };
      }
      if (!N.esquemaEstrito(obj)) return { erro: 'formato' };
      const parsed = N.validarResposta(obj);
      if (!parsed) return { erro: 'formato' };
      const itens = N.resolverItens(parsed.itens, taco);
      if (!N.validarSaida(itens).ok) return { erro: 'validacao' };
      return { valor: { modo: 'prato', itens, observacoes: parsed.observacoes } };
    };
    const { valor, modelo } = await cadeia.executar({
      cadeia: temImagem ? secrets.NUTRI_CHAIN_FOTO : secrets.NUTRI_CHAIN_TEXTO,
      mensagens: base, interpretar, tipo: temImagem ? 'foto' : 'texto'
    });
    if (valor.modo === 'rotulo') return res.json({ ...valor, modelo });
    res.json({ modo: 'prato', itens: valor.itens, total: N.somar(valor.itens), observacoes: valor.observacoes, modelo });
  } catch (err) {
    if (err instanceof ErroCadeia) return res.status(err.status).json(err.voltaEmS ? { error: err.message, volta_em_s: err.voltaEmS } : { error: err.message });
    console.error('nutricao error:', err && err.message);   // nunca registra foto, texto ou chave
    res.status(500).json({ error: 'Erro interno.' });
  }
});

/* POST /api/nutricao/pergunta — "Pergunte ao ATLAS". Número = código; o resto = IA com RESUMO agregado.
   Médico/diagnóstico/prescrição: resposta fixa, sem IA. Mesma corrente de modelos e mesmo disjuntor. */
const limitePergunta = rateLimit({ windowMs: 60 * 60 * 1000, max: 40 });
const SISTEMA_PERGUNTA = 'Você é o ATLAS, assistente de treino e alimentação de uma pessoa só. Responda em português do Brasil, em no máximo 5 frases curtas. ' +
  'Use APENAS os números do resumo recebido; nunca invente números nem dados que não estão no resumo. ' +
  'Fale de hábitos de treino, calorias, proteína, água e progressão de carga. NÃO faça diagnóstico, NÃO prescreva remédios, suplementos, doses nem dietas extremas, ' +
  'NÃO sugira cortar água, jejum prolongado ou déficits extremos. Se a pergunta for de saúde/médica, diga para procurar um médico ou nutricionista.';

router.post('/pergunta', limitePergunta, async (req, res) => {
  try {
    const { pergunta, resumo } = req.body || {};
    if (typeof pergunta !== 'string' || pergunta.trim().length < 3) return res.status(400).json({ error: 'Escreva a pergunta.' });
    const p = pergunta.trim().slice(0, Perg.MAX_PERGUNTA);
    if (Perg.bloqueada(p)) return res.json({ resposta: Perg.AVISO_MEDICO, origem: 'regra' });
    const r = Perg.limparResumo(resumo);                       // só números conhecidos; o resto é descartado
    const exata = Perg.responderPorCodigo(p, r);
    if (exata) return res.json({ resposta: exata, origem: 'codigo' });
    const mensagens = [{ role: 'system', content: SISTEMA_PERGUNTA }, { role: 'user', content: 'Resumo da pessoa:\n' + (Perg.resumoParaIA(r) || '(sem dados hoje)') + '\n\nPergunta: ' + p }];
    const interpretar = texto => { const t = typeof texto === 'string' ? texto.trim() : ''; return Perg.respostaSegura(t) ? { valor: t } : { erro: 'validacao' }; };
    const { valor, modelo } = await cadeia.executar({ cadeia: secrets.NUTRI_CHAIN_TEXTO, mensagens, interpretar, tipo: 'pergunta' });
    res.json({ resposta: valor, origem: 'ia', modelo });
  } catch (err) {
    if (err instanceof ErroCadeia) return res.status(err.status).json(err.voltaEmS ? { error: err.message, volta_em_s: err.voltaEmS } : { error: err.message });
    console.error('pergunta error:', err && err.message);
    res.status(500).json({ error: 'Erro interno.' });
  }
});

module.exports = router;
