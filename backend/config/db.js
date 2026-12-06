const mongoose = require('mongoose');
const { MONGODB_URI } = require('./secrets');

const connectDB = async () => {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('✅ MongoDB conectado!');
  } catch (err) {
    console.error('❌ Erro MongoDB:', err.message);
    process.exit(1);
  }
};

module.exports = connectDB;
