'use strict';
/* Modelo 3D do corpo (GLB). Fica FORA do git e só é entregue a quem entrou (esta rota vem depois do requireSession).
   Onde procurar: MODELO_3D_FILE (se definida, só ela), senão backend/data/modelo3d.glb, /etc/secrets/modelo3d.glb (Secret Files do Render). */
const express = require('express');
const fs = require('fs');
const path = require('path');
const router = express.Router();

const MAX_MB = 25;                       // trava de sanidade: o modelo otimizado tem poucos MB
const candidatos = () => (process.env.MODELO_3D_FILE ? [process.env.MODELO_3D_FILE] : [path.join(__dirname, '..', 'data', 'modelo3d.glb'), '/etc/secrets/modelo3d.glb']);   // variável definida = só ela

/* acha o arquivo e confere o cabeçalho "glTF" (não serve qualquer coisa que alguém copie para lá) */
function localizar() {
  for (const f of candidatos()) {
    try {
      const st = fs.statSync(f); if (!st.isFile() || st.size < 20 || st.size > MAX_MB * 1048576) continue;
      const fd = fs.openSync(f, 'r'), b = Buffer.alloc(4); fs.readSync(fd, b, 0, 4, 0); fs.closeSync(fd);
      if (b.toString('latin1') === 'glTF') return { arquivo: f, tamanho: st.size, mtime: st.mtimeMs };
    } catch { /* tenta o próximo */ }
  }
  return null;
}

router.get('/status', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const m = localizar();
  res.json(m ? { presente: true, tamanho_mb: Math.round(m.tamanho / 1048576 * 10) / 10, versao: Math.round(m.mtime) } : { presente: false });
});

router.get('/', (req, res) => {
  const m = localizar();
  if (!m) return res.status(404).json({ error: 'Modelo 3D não carregado.' });
  res.set({ 'Content-Type': 'model/gltf-binary', 'Cache-Control': 'private, no-cache', 'Content-Disposition': 'inline; filename="corpo.glb"' });
  res.sendFile(m.arquivo, { dotfiles: 'allow', cacheControl: false }, err => { if (err && !res.headersSent) res.status(500).json({ error: 'Erro ao ler o modelo.' }); });
});

module.exports = router;
