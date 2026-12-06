// Rotas do Projeto ATLAS: análise de refeições por foto/texto (NVIDIA Nemotron VL) e sincronização do diário.
const router = require('express').Router();
const crypto = require('crypto');
const mongoose = require('mongoose');
const { KEYS, lookup } = require('../lib/foods');

const NVIDIA_URL = process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1/chat/completions';
const MODELS = (process.env.NVIDIA_VISION_MODELS || 'nvidia/nemotron-nano-12b-v2-vl,nvidia/llama-3.1-nemotron-nano-vl-8b-v1')
  .split(',').map(s => s.trim()).filter(Boolean);

/* ---------- acesso: código pessoal ---------- */
function safeEqual(a, b){
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function requireCode(req, res, next){
  const code = process.env.ATLAS_ACCESS_CODE;
  if(!code) return res.status(503).json({ error: 'ATLAS_ACCESS_CODE não configurado no servidor.' });
  if(!safeEqual(req.get('x-atlas-key'), code)) return res.status(401).json({ error: 'Código de acesso inválido.' });
  next();
}

/* ---------- limite simples de uso (memória) ---------- */
const hits = new Map();
function rateLimit(max, windowMs){
  return (req, res, next) => {
    const now = Date.now(), k = req.path + '|' + (req.ip || '');
    const arr = (hits.get(k) || []).filter(t => now - t < windowMs);
    if(arr.length >= max) return res.status(429).json({ error: 'Muitas análises em pouco tempo. Tente de novo em alguns minutos.' });
    arr.push(now); hits.set(k, arr); next();
  };
}

/* ---------- status ---------- */
router.get('/status', requireCode, (req, res) => {
  res.json({ ok: true, ai: Boolean(process.env.NVIDIA_API_KEY), models: MODELS, sync: mongoose.connection.readyState === 1 });
});

/* ---------- nutrição ---------- */
const SYSTEM = `/no_think
Você é um nutricionista que analisa refeições brasileiras. Identifique cada alimento separadamente e estime a quantidade em gramas (ou ml para bebidas) pelo tamanho no prato, talheres e recipientes como referência.
Responda SOMENTE com um JSON válido, sem texto antes ou depois, neste formato:
{"itens":[{"nome":"arroz branco","ref":"arroz_branco_cozido","gramas":150,"confianca":0.8,"por100g":{"kcal":128,"proteina":2.5,"carbo":28,"gordura":0.2,"fibra":1.6}}],"observacoes":"texto curto"}
Regras:
- "ref": escolha a chave mais parecida desta lista, ou null se nenhuma servir: ${KEYS.join(', ')}.
- "por100g": sua melhor estimativa por 100 g do alimento como está (pronto). Sempre preencha.
- Inclua óleo/molho visível como item separado quando for relevante (ex.: fritura, salada com azeite).
- "confianca" de 0 a 1. Se a imagem não for comida, devolva "itens":[] e explique em "observacoes".
- Nomes em português do Brasil, curtos.`;

function extractJSON(text){
  if(!text) return null;
  const clean = String(text).replace(/<think>[\s\S]*?<\/think>/g, '').replace(/```(?:json)?/gi, '');
  const start = clean.indexOf('{'), end = clean.lastIndexOf('}');
  if(start < 0 || end <= start) return null;
  try { return JSON.parse(clean.slice(start, end + 1)); } catch { return null; }
}
const num = (v, max) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0; };
const r1 = n => Math.round(n * 10) / 10;

function normalize(raw){
  const itens = (Array.isArray(raw && raw.itens) ? raw.itens : []).slice(0, 20).map(it => {
    const gramas = num(it.gramas, 3000);
    const table = lookup(it.ref);
    const p = table || {
      kcal: num(it.por100g && it.por100g.kcal, 950), proteina: num(it.por100g && it.por100g.proteina, 100),
      carbo: num(it.por100g && it.por100g.carbo, 100), gordura: num(it.por100g && it.por100g.gordura, 100), fibra: num(it.por100g && it.por100g.fibra, 60)
    };
    const f = gramas / 100;
    return {
      nome: String(it.nome || (table && table.nome) || 'Alimento').slice(0, 60),
      ref: table ? it.ref : null, fonte: table ? 'tabela' : 'ia', gramas: Math.round(gramas),
      confianca: Math.max(0, Math.min(1, Number(it.confianca) || 0.5)),
      por100g: { kcal: r1(p.kcal), proteina: r1(p.proteina), carbo: r1(p.carbo), gordura: r1(p.gordura), fibra: r1(p.fibra) },
      kcal: Math.round(p.kcal * f), proteina: r1(p.proteina * f), carbo: r1(p.carbo * f), gordura: r1(p.gordura * f), fibra: r1(p.fibra * f)
    };
  }).filter(it => it.gramas > 0);
  const total = itens.reduce((t, i) => ({ kcal: t.kcal + i.kcal, proteina: r1(t.proteina + i.proteina), carbo: r1(t.carbo + i.carbo), gordura: r1(t.gordura + i.gordura), fibra: r1(t.fibra + i.fibra) }),
    { kcal: 0, proteina: 0, carbo: 0, gordura: 0, fibra: 0 });
  return { itens, total, observacoes: String((raw && raw.observacoes) || '').slice(0, 400) };
}

async function callModel(model, content){
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 55000);
  try {
    const r = await fetch(NVIDIA_URL, {
      method: 'POST', signal: ctrl.signal,
      headers: { 'Authorization': `Bearer ${process.env.NVIDIA_API_KEY}`, 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ model, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content }], temperature: 0.2, top_p: 0.9, max_tokens: 1500, stream: false })
    });
    const body = await r.json().catch(() => ({}));
    if(!r.ok) throw Object.assign(new Error((body && (body.detail || body.error && (body.error.message || body.error))) || `HTTP ${r.status}`), { status: r.status });
    return body.choices && body.choices[0] && body.choices[0].message && body.choices[0].message.content;
  } finally { clearTimeout(timer); }
}

router.post('/nutrition/analyze', requireCode, rateLimit(40, 60 * 60 * 1000), async (req, res) => {
  if(!process.env.NVIDIA_API_KEY) return res.status(503).json({ error: 'A IA ainda não está configurada: falta NVIDIA_API_KEY no servidor.' });
  const { image, text, meal } = req.body || {};
  const hasImage = typeof image === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(image);
  const desc = typeof text === 'string' ? text.trim().slice(0, 600) : '';
  if(!hasImage && !desc) return res.status(400).json({ error: 'Envie uma foto ou uma descrição da refeição.' });
  if(hasImage && image.length > 6_000_000) return res.status(413).json({ error: 'Imagem grande demais.' });

  const prompt = [
    hasImage ? 'Analise a refeição da foto.' : 'Analise a refeição descrita (não há foto).',
    meal ? `Refeição: ${String(meal).slice(0, 40)}.` : '',
    desc ? `Informação do usuário (use para corrigir a identificação e as quantidades): "${desc}"` : ''
  ].filter(Boolean).join(' ');
  const content = hasImage ? [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: image } }] : prompt;

  let lastErr;
  for(const model of MODELS){
    try {
      const out = await callModel(model, content);
      const parsed = extractJSON(out);
      if(!parsed) { lastErr = new Error('A IA respondeu fora do formato.'); continue; }
      return res.json({ ...normalize(parsed), model });
    } catch(err) {
      lastErr = err;
      if(err.status === 401 || err.status === 403) break; // chave inválida: não adianta trocar de modelo
    }
  }
  console.error('ATLAS nutrition error:', lastErr && lastErr.message);
  const status = lastErr && (lastErr.status === 401 || lastErr.status === 403) ? 502 : 502;
  res.status(status).json({ error: lastErr && lastErr.name === 'AbortError' ? 'A IA demorou demais para responder. Tente de novo.' : `Não consegui analisar agora (${(lastErr && lastErr.message) || 'erro'}).` });
});

/* ---------- sincronização do diário ---------- */
const AtlasState = mongoose.models.AtlasState || mongoose.model('AtlasState', new mongoose.Schema({
  key: { type: String, unique: true, required: true },
  data: { type: mongoose.Schema.Types.Mixed, default: {} },
  updatedAt: { type: Number, default: 0 }
}, { minimize: false }));

router.get('/sync', requireCode, async (req, res) => {
  try {
    const doc = await AtlasState.findOne({ key: 'default' }).lean();
    res.json({ data: doc ? doc.data : null, updatedAt: doc ? doc.updatedAt : 0 });
  } catch(err) { res.status(500).json({ error: 'Falha ao ler do banco.' }); }
});

router.put('/sync', requireCode, async (req, res) => {
  const data = req.body && req.body.data;
  if(!data || typeof data !== 'object' || !Array.isArray(data.entries)) return res.status(400).json({ error: 'Formato inválido.' });
  try {
    const updatedAt = Date.now();
    await AtlasState.updateOne({ key: 'default' }, { $set: { data, updatedAt } }, { upsert: true });
    res.json({ ok: true, updatedAt });
  } catch(err) { res.status(500).json({ error: 'Falha ao salvar no banco.' }); }
});

module.exports = router;
