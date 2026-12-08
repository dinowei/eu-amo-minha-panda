/* ATLAS — fila offline de análises (IndexedDB).
   Se a análise de IA falhar, a foto já redimensionada fica aqui como "pendente" e o app tenta de novo depois.
   Nunca vai para o servidor sem análise; nada disso entra no backup nem no localStorage. */
(function () {
  'use strict';
  const DB = 'atlas_fila', STORE = 'pendentes', MAX = 20;
  let aberto = null;

  function abrir() {
    if (aberto) return aberto;
    aberto = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) { reject(new Error('sem indexedDB')); return; }
      const rq = indexedDB.open(DB, 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore(STORE, { keyPath: 'id' });
      rq.onsuccess = () => resolve(rq.result);
      rq.onerror = () => reject(rq.error);
    });
    aberto.catch(() => { aberto = null; });
    return aberto;
  }
  const tx = async (modo, fn) => {
    const db = await abrir();
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORE, modo), s = t.objectStore(STORE);
      const r = fn(s);
      t.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined);
      t.onerror = t.onabort = () => reject(t.error);
    });
  };

  window.AtlasFila = {
    async listar() { const l = (await tx('readonly', s => s.getAll())) || []; return l.sort((a, b) => a.criado - b.criado); },
    async adicionar(reg) {
      if ((await this.listar()).length >= MAX) throw new Error('fila cheia');
      const r = Object.assign({ status: 'pendente', tentativas: 0, criado: Date.now() }, reg);
      await tx('readwrite', s => s.put(r)); return r;
    },
    async atualizar(reg) { await tx('readwrite', s => s.put(reg)); },
    async remover(id) { await tx('readwrite', s => s.delete(id)); },
    MAX
  };
})();
