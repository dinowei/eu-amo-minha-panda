'use strict';
/* ATLAS — pontos (hotspots) dos músculos no modelo 3D. Módulo puro (window.AtlasHotspots / require).
   Formato: { "<id do músculo>": { p: [x, y, z], n: [x, y, z] } }  (p = posição no modelo, n = normal da superfície). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AtlasHotspots = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const BAD = new Set(['__proto__', 'constructor', 'prototype']);
  const r4 = n => Math.round(n * 10000) / 10000;
  const vec = v => {
    if (!Array.isArray(v) || v.length !== 3) return null;
    const o = v.map(Number);
    return o.every(n => Number.isFinite(n) && Math.abs(n) <= 1000) ? o.map(r4) : null;
  };
  /* só ids de músculo válidos, vetores finitos, normal normalizada (descarta normal nula) */
  function sanitizar(raw, idsValidos) {
    const ok = new Set(idsValidos), out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [id, h] of Object.entries(raw)) {
      if (BAD.has(id) || !ok.has(id) || !h || typeof h !== 'object') continue;
      const p = vec(h.p), n = vec(h.n); if (!p || !n) continue;
      const len = Math.hypot(...n); if (len < 1e-6) continue;
      out[id] = { p, n: n.map(c => r4(c / len)) };
    }
    return out;
  }
  /* o que o usuário salvou vence o padrão do arquivo de configuração */
  const combinar = (padrao, meu, ids) => ({ ...sanitizar(padrao, ids), ...sanitizar(meu, ids) });
  /* atributos do <model-viewer>: data-position / data-normal (metros) */
  const atributos = h => ({ position: h.p.map(c => c + 'm').join(' '), normal: h.n.join(' ') });
  const faltando = (hs, ids) => ids.filter(id => !hs[id]);
  return { sanitizar, combinar, atributos, faltando };
});
