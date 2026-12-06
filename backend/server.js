require('dotenv').config();
const express    = require('express');
const http       = require('http');
const { Server } = require('socket.io');
const cors       = require('cors');
const secrets    = require('./config/secrets');   // valida segredos na subida
const connectDB  = require('./config/db');
const { securityHeaders, corsOriginCheck, parseChatMessage, createStore } = require('./middleware/security');

const app    = express();
const server = http.createServer(app);
const corsOptions = {
  origin: corsOriginCheck(secrets.CORS_ORIGINS),
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
};
app.set('trust proxy', 1);       // atrás do proxy do Render: req.ip correto
app.disable('x-powered-by');

// ── Socket.io ──────────────────────────────────────────────
const io = new Server(server, {
  cors: corsOptions
});

// ── Middlewares ────────────────────────────────────────────
app.use(cors(corsOptions));
app.use(securityHeaders);
app.use(express.json({ limit: '20kb' }));
app.use('/uploads', express.static('uploads')); // fotos salvas

// ── Banco de dados ─────────────────────────────────────────
connectDB();

// ── Rotas ──────────────────────────────────────────────────
app.use('/api/auth',     require('./routes/auth'));
app.use('/api/messages', require('./routes/messages'));
app.use('/api/photos',   require('./routes/photos'));

app.get('/', (req, res) => res.json({ status: 'Panda API online 🐼' }));

// ── Socket.io: Chat em tempo real ──────────────────────────
const jwt = require('jsonwebtoken');
const chatStore = createStore();

io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error('Sem token'));
  try {
    socket.user = jwt.verify(token, secrets.JWT_SECRET, { algorithms: ['HS256'] });
    next();
  } catch {
    next(new Error('Token inválido'));
  }
});

io.on('connection', (socket) => {
  console.log(`🟢 Conectado: ${socket.user.name}`);

  // Entrar na sala privada (sempre a mesma para os 2 usuários)
  socket.join('panda-room');

  socket.on('send_message', async (data) => {
    // máx. 20 mensagens por minuto por conexão; conteúdo sempre string de 1–2000 caracteres
    if (chatStore.hit(socket.id, 60 * 1000).length > 20) return;
    const content = parseChatMessage(data);
    if (!content) return;
    try {
    const Message = require('./models/Message');
    const msg = await Message.create({
      sender:  socket.user.id,
      content,
      read:    false
    });

    // Popula o sender para enviar nome junto
    await msg.populate('sender', 'name');

    io.to('panda-room').emit('receive_message', {
      _id:       msg._id,
      content:   msg.content,
      sender:    { _id: msg.sender._id, name: msg.sender.name },
      createdAt: msg.createdAt,
      read:      msg.read
    });
    } catch (err) { console.error('send_message error:', err.message); }
  });

  socket.on('typing', (isTyping) => {
    socket.to('panda-room').emit('user_typing', {
      name: socket.user.name,
      isTyping: isTyping === true
    });
  });

  socket.on('disconnect', () => {
    console.log(`🔴 Desconectado: ${socket.user.name}`);
  });
});

// ── Start ──────────────────────────────────────────────────
const PORT = secrets.PORT;
server.listen(PORT, () => console.log(`🐼 Servidor rodando na porta ${PORT}`));
