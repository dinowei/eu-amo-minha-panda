'use strict';
/* Gera o ATLAS_PASSWORD_HASH a partir de uma senha digitada no terminal (sem ecoar). */
const bcrypt = require('bcryptjs');

function ask(prompt) {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) return reject(new Error('Rode este comando num terminal interativo.'));
    process.stdout.write(prompt);
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding('utf8');
    let buf = '';
    const onData = ch => {
      for (const c of ch) {
        if (c === '\r' || c === '\n') { done(); return resolve(buf); }
        if (c === '\u0003') { done(); return reject(new Error('Cancelado.')); }
        if (c === '\u007f' || c === '\b') buf = buf.slice(0, -1);
        else buf += c;
      }
    };
    function done() { stdin.setRawMode(false); stdin.pause(); stdin.removeListener('data', onData); process.stdout.write('\n'); }
    stdin.on('data', onData);
  });
}

(async () => {
  const a = await ask('Nova senha do ATLAS (mín. 10 caracteres): ');
  if (a.length < 10) throw new Error('Use pelo menos 10 caracteres.');
  if (a.length > 72) throw new Error('Máximo de 72 caracteres (limite do bcrypt).');
  const b = await ask('Repita a senha: ');
  if (a !== b) throw new Error('As senhas não conferem.');
  const hash = bcrypt.hashSync(a, 12);
  console.log('\nCopie a linha abaixo para o seu .env:\n');
  console.log('ATLAS_PASSWORD_HASH=' + hash + '\n');
})().catch(e => { console.error('Erro: ' + e.message); process.exit(1); });
