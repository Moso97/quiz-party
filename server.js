// Quiz Party — real-time quiz server
// Host creates a quiz -> gets a room PIN + QR code -> players join on phones -> live game.
const express = require('express');
const http = require('http');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const QRCode = require('qrcode');
const { Server } = require('socket.io');

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.use(express.static(path.join(__dirname, 'public')));
const server = http.createServer(app);
const io = new Server(server);

// ---------- helpers ----------
// Pick the address phones can actually reach: skip VirtualBox / VMware / Hyper-V / WSL / Docker / VPN adapters.
const VIRTUAL = /virtual|vbox|vmware|vethernet|hyper-v|wsl|docker|loopback|tailscale|zerotier|hamachi|vpn|tap|tun|bluetooth/i;
function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const i of list || []) {
      if (i.family !== 'IPv4' || i.internal || i.address.startsWith('169.254.')) continue;
      const virtual = VIRTUAL.test(name) || i.address.startsWith('192.168.56.');
      const privateNet = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address);
      out.push({ name, address: i.address, score: (virtual ? 0 : 2) + (privateNet ? 1 : 0) });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}
function lanIP() {
  const best = lanAddresses()[0];
  return best ? best.address : 'localhost';
}
// PUBLIC_URL lets you deploy it online (e.g. https://myquiz.example.com)
const BASE_URL = (process.env.PUBLIC_URL || `http://${lanIP()}:${PORT}`).replace(/\/$/, '');

// If the host page was opened through a public address (e.g. a Cloudflare tunnel),
// put that address in the QR code. Opened as localhost -> use the LAN address.
function joinBase(origin) {
  if (process.env.PUBLIC_URL) return BASE_URL;
  try {
    const u = new URL(String(origin || ''));
    const local = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(u.hostname);
    if ((u.protocol === 'https:' || u.protocol === 'http:') && !local) return u.origin;
  } catch {}
  return BASE_URL;
}

const token = () => crypto.randomBytes(12).toString('hex');
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v, min, max, dflt) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) && n >= min && n <= max ? n : dflt;
};

const AVATAR_RANGES = { c: 12, s: 4, e: 5, m: 4, h: 6 };
function cleanAvatar(a) {
  const out = {};
  for (const [k, n] of Object.entries(AVATAR_RANGES)) out[k] = int(a && a[k], 0, n - 1, Math.floor(Math.random() * n));
  return out;
}

function cleanQuiz(q) {
  if (!q || typeof q !== 'object') return { error: 'Quiz is missing.' };
  const title = str(q.title, 80) || 'Quiz';
  if (!Array.isArray(q.questions) || q.questions.length === 0) return { error: 'Add at least one question.' };
  if (q.questions.length > 50) return { error: 'Maximum 50 questions.' };
  const questions = [];
  for (let i = 0; i < q.questions.length; i++) {
    const x = q.questions[i] || {};
    const text = str(x.text, 240);
    const options = Array.isArray(x.options) ? x.options.slice(0, 4).map(o => str(o, 100)) : [];
    if (!text) return { error: `Question ${i + 1} has no text.` };
    if (options.length !== 4 || options.some(o => !o)) return { error: `Question ${i + 1} needs all 4 answers filled in.` };
    questions.push({ text, options, correct: int(x.correct, 0, 3, 0), time: int(x.time, 5, 120, 20) });
  }
  return { quiz: { title, questions } };
}

// ---------- rooms ----------
const rooms = new Map();
function newCode() {
  let c;
  do c = String(Math.floor(100000 + Math.random() * 900000)); while (rooms.has(c));
  return c;
}

function publicPlayer(p) {
  return { id: p.id, name: p.name, avatar: p.avatar, score: p.score, correct: p.correct, online: p.online };
}
function leaderboard(room) {
  return [...room.players.values()]
    .map(publicPlayer)
    .sort((a, b) => b.correct - a.correct || b.score - a.score || a.name.localeCompare(b.name));
}
function rankOf(room, id) {
  return leaderboard(room).findIndex(p => p.id === id) + 1;
}
const hostRoom = code => `h:${code}`;
const playRoom = code => `p:${code}`;

function sendPlayers(room) {
  const list = leaderboard(room);
  io.to(hostRoom(room.code)).emit('players', list);
  io.to(playRoom(room.code)).emit('players', list.map(p => ({ id: p.id, name: p.name, avatar: p.avatar })));
}

function questionPayload(room, forHost) {
  const q = room.quiz.questions[room.qIndex];
  const p = {
    index: room.qIndex,
    total: room.quiz.questions.length,
    text: q.text,
    options: q.options,
    time: q.time,
    remaining: Math.max(0, room.endsAt - Date.now()),
  };
  if (forHost) p.answered = room.answers.size;
  return p;
}

function revealPayload(room) {
  const q = room.quiz.questions[room.qIndex];
  const counts = [0, 0, 0, 0];
  for (const a of room.answers.values()) counts[a.choice]++;
  return { index: room.qIndex, total: room.quiz.questions.length, text: q.text, options: q.options, correct: q.correct, counts, leaderboard: leaderboard(room) };
}

function playerResult(room, p) {
  const a = room.answers.get(p.id);
  return {
    answered: !!a,
    choice: a ? a.choice : null,
    isCorrect: !!(a && a.correct),
    gained: a ? a.points : 0,
    score: p.score,
    correctTotal: p.correct,
    rank: rankOf(room, p.id),
    players: room.players.size,
    correctOption: room.quiz.questions[room.qIndex].options[room.quiz.questions[room.qIndex].correct],
  };
}

function startQuestion(room, index) {
  clearTimeout(room.timer);
  room.qIndex = index;
  room.phase = 'question';
  room.answers = new Map();
  const q = room.quiz.questions[index];
  room.qStart = Date.now();
  room.endsAt = room.qStart + q.time * 1000;
  io.to(hostRoom(room.code)).emit('question', questionPayload(room, true));
  io.to(playRoom(room.code)).emit('question', questionPayload(room, false));
  room.timer = setTimeout(() => reveal(room), q.time * 1000 + 300);
}

function reveal(room) {
  if (room.phase !== 'question') return;
  clearTimeout(room.timer);
  room.phase = 'reveal';
  io.to(hostRoom(room.code)).emit('reveal', revealPayload(room));
  for (const p of room.players.values()) {
    if (p.socketId) io.to(p.socketId).emit('result', playerResult(room, p));
  }
}

function finish(room) {
  clearTimeout(room.timer);
  room.phase = 'finished';
  const lb = leaderboard(room);
  io.to(hostRoom(room.code)).emit('finished', { leaderboard: lb, title: room.quiz.title });
  for (const p of room.players.values()) {
    if (p.socketId) io.to(p.socketId).emit('finished', { rank: rankOf(room, p.id), players: lb.length, score: p.score, correct: p.correct, total: room.quiz.questions.length, podium: lb.slice(0, 3) });
  }
}

// Send whatever a (re)connecting client needs to catch up.
function syncHost(socket, room) {
  socket.emit('players', leaderboard(room));
  if (room.phase === 'question') socket.emit('question', questionPayload(room, true));
  else if (room.phase === 'reveal') socket.emit('reveal', revealPayload(room));
  else if (room.phase === 'finished') socket.emit('finished', { leaderboard: leaderboard(room), title: room.quiz.title });
}
function syncPlayer(socket, room, p) {
  socket.emit('players', leaderboard(room).map(x => ({ id: x.id, name: x.name, avatar: x.avatar })));
  if (room.phase === 'question') {
    socket.emit('question', questionPayload(room, false));
    if (room.answers.has(p.id)) socket.emit('locked', { choice: room.answers.get(p.id).choice });
  } else if (room.phase === 'reveal') socket.emit('result', playerResult(room, p));
  else if (room.phase === 'finished') {
    const lb = leaderboard(room);
    socket.emit('finished', { rank: rankOf(room, p.id), players: lb.length, score: p.score, correct: p.correct, total: room.quiz.questions.length, podium: lb.slice(0, 3) });
  }
}

// ---------- sockets ----------
io.on('connection', socket => {
  // ---- host ----
  socket.on('host:create', async (data, ack) => {
    if (typeof ack !== 'function') return;
    const { quiz, error } = cleanQuiz(data && data.quiz);
    if (error) return ack({ error });
    const code = newCode();
    const room = { code, hostKey: token(), quiz, players: new Map(), phase: 'lobby', qIndex: -1, answers: new Map(), timer: null, touched: Date.now() };
    rooms.set(code, room);
    socket.join(hostRoom(code));
    socket.data.hostOf = code;
    const joinUrl = `${joinBase(data && data.origin)}/play.html?room=${code}`;
    const qr = await QRCode.toDataURL(joinUrl, { margin: 1, width: 520, color: { dark: '#1b1640', light: '#ffffff' } });
    room.joinUrl = joinUrl; room.qr = qr;
    ack({ code, hostKey: room.hostKey, joinUrl, qr, title: quiz.title, total: quiz.questions.length });
  });

  socket.on('host:resume', (data, ack) => {
    if (typeof ack !== 'function') return;
    const room = rooms.get(str(data && data.code, 10));
    if (!room || room.hostKey !== (data && data.hostKey)) return ack({ error: 'Room not found' });
    socket.join(hostRoom(room.code));
    socket.data.hostOf = room.code;
    ack({ code: room.code, hostKey: room.hostKey, joinUrl: room.joinUrl, qr: room.qr, title: room.quiz.title, total: room.quiz.questions.length, phase: room.phase });
    syncHost(socket, room);
  });

  const hostGuard = data => {
    const room = rooms.get(socket.data.hostOf);
    if (!room || room.hostKey !== (data && data.hostKey)) return null;
    room.touched = Date.now();
    return room;
  };

  socket.on('host:start', data => {
    const room = hostGuard(data);
    if (room && room.phase === 'lobby') startQuestion(room, 0);
  });
  socket.on('host:reveal', data => {
    const room = hostGuard(data);
    if (room) reveal(room);
  });
  socket.on('host:next', data => {
    const room = hostGuard(data);
    if (!room || room.phase !== 'reveal') return;
    if (room.qIndex + 1 < room.quiz.questions.length) startQuestion(room, room.qIndex + 1);
    else finish(room);
  });
  socket.on('host:kick', data => {
    const room = hostGuard(data);
    if (!room) return;
    const p = room.players.get(str(data.playerId, 40));
    if (!p) return;
    room.players.delete(p.id);
    if (p.socketId) io.to(p.socketId).emit('kicked');
    sendPlayers(room);
  });
  socket.on('host:restart', data => {
    const room = hostGuard(data);
    if (!room) return;
    clearTimeout(room.timer);
    room.phase = 'lobby'; room.qIndex = -1; room.answers = new Map();
    for (const p of room.players.values()) { p.score = 0; p.correct = 0; }
    io.to(playRoom(room.code)).emit('lobby');
    io.to(hostRoom(room.code)).emit('lobby');
    sendPlayers(room);
  });

  // ---- players ----
  socket.on('player:check', (data, ack) => {
    if (typeof ack !== 'function') return;
    const room = rooms.get(str(data && data.code, 10));
    ack(room ? { ok: true, title: room.quiz.title } : { error: 'No game with that PIN.' });
  });

  socket.on('player:join', (data, ack) => {
    if (typeof ack !== 'function') return;
    const room = rooms.get(str(data && data.code, 10));
    if (!room) return ack({ error: 'No game with that PIN. Check the code on the big screen.' });
    room.touched = Date.now();

    // rejoin after refresh / lost connection
    const pid = str(data.playerId, 40);
    const existing = pid && room.players.get(pid);
    if (existing && existing.secret === data.secret) {
      existing.socketId = socket.id; existing.online = true;
      socket.join(playRoom(room.code));
      socket.data.room = room.code; socket.data.playerId = existing.id;
      ack({ ok: true, playerId: existing.id, secret: existing.secret, name: existing.name, avatar: existing.avatar, title: room.quiz.title, phase: room.phase });
      syncPlayer(socket, room, existing);
      return sendPlayers(room);
    }

    const name = str(data.name, 16).replace(/\s+/g, ' ');
    if (!name) return ack({ error: 'Pick a nickname.' });
    for (const p of room.players.values()) {
      if (p.name.toLowerCase() === name.toLowerCase()) return ack({ error: 'That nickname is taken — try another.' });
    }
    if (room.players.size >= 200) return ack({ error: 'This room is full.' });
    const p = { id: token(), secret: token(), name, avatar: cleanAvatar(data.avatar), score: 0, correct: 0, socketId: socket.id, online: true };
    room.players.set(p.id, p);
    socket.join(playRoom(room.code));
    socket.data.room = room.code; socket.data.playerId = p.id;
    ack({ ok: true, playerId: p.id, secret: p.secret, name: p.name, avatar: p.avatar, title: room.quiz.title, phase: room.phase });
    syncPlayer(socket, room, p);
    sendPlayers(room);
  });

  socket.on('player:answer', (data, ack) => {
    const room = rooms.get(socket.data.room);
    const p = room && room.players.get(socket.data.playerId);
    const done = r => typeof ack === 'function' && ack(r);
    if (!room || !p) return done({ error: 'Not in a game' });
    if (room.phase !== 'question') return done({ error: 'Too late!' });
    if (room.answers.has(p.id)) return done({ error: 'Already answered' });
    const choice = int(data && data.choice, 0, 3, -1);
    if (choice < 0) return done({ error: 'Bad answer' });
    const q = room.quiz.questions[room.qIndex];
    const now = Date.now();
    if (now > room.endsAt + 250) return done({ error: 'Too late!' });
    const correct = choice === q.correct;
    // correct answers win; faster correct answers earn more points (tie-breaker)
    const left = Math.max(0, room.endsAt - now) / (q.time * 1000);
    const points = correct ? Math.round(500 + 500 * left) : 0;
    room.answers.set(p.id, { choice, correct, points });
    if (correct) { p.correct += 1; p.score += points; }
    done({ ok: true, choice });
    io.to(hostRoom(room.code)).emit('progress', { answered: room.answers.size, total: room.players.size, leaderboard: leaderboard(room) });
    const online = [...room.players.values()].filter(x => x.online).length;
    const qi = room.qIndex;
    if (room.answers.size >= online) setTimeout(() => { if (room.qIndex === qi) reveal(room); }, 600);
  });

  socket.on('disconnect', () => {
    const room = rooms.get(socket.data.room);
    const p = room && room.players.get(socket.data.playerId);
    if (p && p.socketId === socket.id) {
      p.online = false; p.socketId = null;
      sendPlayers(room);
    }
  });
});

// forget rooms nobody has touched for 6 hours
setInterval(() => {
  const cutoff = Date.now() - 6 * 3600 * 1000;
  for (const [code, room] of rooms) if (room.touched < cutoff) { clearTimeout(room.timer); rooms.delete(code); }
}, 10 * 60 * 1000).unref();

server.listen(PORT, () => {
  console.log('\n  🎉 Quiz Party is running!\n');
  console.log(`  Host screen (open on your laptop / projector):  http://localhost:${PORT}`);
  console.log(`  Players join at:                               ${BASE_URL}/play.html`);
  console.log('  Playing over the internet? Run:  cloudflared tunnel --url http://localhost:' + PORT);
  console.log('  then open the https://...trycloudflare.com address it prints on this PC instead of localhost.');
  console.log('\n  Phones must be on Wi-Fi from the same router as this computer (cable or Wi-Fi is fine).');
  const all = lanAddresses();
  if (all.length > 1) {
    console.log('\n  Network adapters found:');
    for (const a of all) console.log(`    ${a.address.padEnd(16)} ${a.name}${a.address === lanIP() ? '   <- used for the QR code' : ''}`);
    console.log('\n  Wrong one? Stop with Ctrl+C and run, e.g.:');
    console.log(`    PowerShell:  $env:PUBLIC_URL="http://YOUR-ADDRESS:${PORT}"; npm start`);
  }
  console.log('');
});
