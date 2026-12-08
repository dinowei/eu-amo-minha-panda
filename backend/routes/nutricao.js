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

const taco = carregarArquivo();
const MAX_IMG = 5 * 1024 * 1024;
const TIMEOUT_MS = 45000;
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

class ErroIA extends Error { constructor(msg, status) { super(msg); this.status = status; } }

async function chamarModelo(mensagens) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let r;
  try {
    r = await fetch(secrets.NVIDIA_BASE_URL, {
      method: 'POST', signal: ctrl.signal,
      headers: { Authorization: `Bearer ${secrets.NVIDIA_API_KEY}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ model: secrets.NVIDIA_MODEL, messages: mensagens, temperature: 0.2, top_p: 0.9, max_tokens: 1200, stream: false })
    });
  } catch (e) {
    if (e && e.name === 'AbortError') throw new ErroIA('A IA demorou demais. Tente de novo.', 504);
    throw new ErroIA('Não consegui falar com a IA agora.', 502);
  } finally { clearTimeout(timer); }
  if (r.status === 401 || r.status === 403) throw new ErroIA('A IA recusou a chave (NVIDIA_API_KEY). Confira o .env.', 502);
  if (r.status === 429) throw new ErroIA('A IA está ocupada. Tente em instantes.', 503);
  if (!r.ok) throw new ErroIA('A IA falhou ao responder.', 502);
  const corpo = await r.json().catch(() => null);
  return corpo && corpo.choices && corpo.choices[0] && corpo.choices[0].message && corpo.choices[0].message.content;
}

router.get('/status', (req, res) => res.json({ ia: Boolean(secrets.NVIDIA_API_KEY), modelo: secrets.NVIDIA_MODEL, taco: taco.tamanho }));

router.get('/buscar', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : '';
  res.json({ resultados: q.trim().length >= 2 ? taco.buscar(q, 8).map(r => r.alimento) : [] });
});

router.post('/analisar', limite, async (req, res) => {
  try {
    if (!secrets.NVIDIA_API_KEY) return res.status(503).json({ error: 'A IA está desligada: falta NVIDIA_API_KEY no .env.' });
    const { imagem, texto, refeicao } = req.body || {};
    const temImagem = typeof imagem === 'string' && imagem.length > 0;
    const desc = typeof texto === 'string' ? texto.trim().slice(0, 600) : '';
    if (imagem !== undefined && typeof imagem !== 'string') return res.status(400).json({ error: 'Imagem inválida.' });
    if (!temImagem && !desc) return res.status(400).json({ error: 'Envie uma foto ou descreva o que comeu.' });
    if (temImagem) {
      const v = imagemValida(imagem);
      if (!v.ok) return res.status(v.status || 400).json({ error: v.erro });
    }
    const ref = REFEICOES.includes(refeicao) ? refeicao : '';
    const msg = N.montarMensagem({ texto: desc, refeicao: ref, temImagem });
    const usuario = temImagem ? [{ type: 'text', text: msg }, { type: 'image_url', image_url: { url: imagem } }] : msg;
    const base = [{ role: 'system', content: N.SISTEMA }, { role: 'user', content: usuario }];

    // uma tentativa extra se o JSON vier inválido
    let parsed = null;
    for (let i = 0; i < 2 && !parsed; i++) {
      const msgs = i === 0 ? base : [...base, { role: 'user', content: 'Sua resposta não era JSON válido. Responda SOMENTE com o JSON no formato pedido.' }];
      parsed = N.validarResposta(N.extrairJSON(await chamarModelo(msgs)));
    }
    if (!parsed) return res.status(502).json({ error: 'A IA respondeu fora do formato. Tente de novo ou descreva por texto.' });

    const itens = N.resolverItens(parsed.itens, taco);
    res.json({ itens, total: N.somar(itens), observacoes: parsed.observacoes, modelo: secrets.NVIDIA_MODEL });
  } catch (err) {
    if (err instanceof ErroIA) return res.status(err.status).json({ error: err.message });
    console.error('nutricao error:', err && err.message);   // nunca registra foto, texto ou chave
    res.status(500).json({ error: 'Erro interno.' });
  }
});

module.exports = router;
