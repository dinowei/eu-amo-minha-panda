require('dotenv').config();
const crypto   = require('crypto');
const mongoose = require('mongoose');
const User     = require('./models/User');

// Só roda em desenvolvimento e contra um MongoDB local: o seed apaga todos os usuários.
const uri = process.env.MONGODB_URI || '';
const isLocal = /^mongodb:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\//.test(uri);
if (process.env.NODE_ENV !== 'development' || !isLocal) {
  console.error('❌ Seed recusado: exige NODE_ENV=development e MONGODB_URI apontando para localhost.');
  process.exit(1);
}

async function seed() {
  await mongoose.connect(uri);
  console.log('Conectado ao MongoDB local...');

  // senhas vêm do ambiente ou são geradas na hora (nunca ficam no código)
  const pass = process.env.SEED_PASSWORD || crypto.randomBytes(9).toString('base64url');

  await User.deleteMany({});
  await User.create([
    { name: 'Você',  email: 'voce@email.com',  password: pass },
    { name: 'Panda', email: 'panda@email.com', password: pass }
  ]);

  console.log('✅ Usuários de desenvolvimento criados: voce@email.com e panda@email.com');
  if (!process.env.SEED_PASSWORD) console.log('   Senha gerada (mostrada só agora): ' + pass);
  process.exit(0);
}

seed().catch(err => { console.error(err.message); process.exit(1); });
