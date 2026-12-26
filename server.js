const express = require('express');
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { Server } = require('socket.io');
const game = require('./game');

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

const tls = fs.existsSync('cert.pem') && fs.existsSync('key.pem');
const server = tls
  ? https.createServer({ cert: fs.readFileSync('cert.pem'), key: fs.readFileSync('key.pem') }, app)
  : http.createServer(app);
const io = new Server(server);
const rooms = new Map();
const clientLimits = new Map();
const PLAYER_COLOURS = [42, 15, 170, 205, 260, 330, 100, 30, 190, 75, 355, 220];

const cleanText = (value, max) => String(value ?? '').replace(/[<>&"']/g, '').trim().slice(0, max);
const int = (value, min, max, fallback) => Number.isFinite(Number(value)) ? game.clamp(Math.round(Number(value)), min, max) : fallback;
const pick = array => array[Math.floor(Math.random() * array.length)];
const randomCode = () => {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code;
  do code = Array.from({ length: 4 }, () => pick(letters)).join('');
  while (rooms.has(code));
  return code;
};

function availableColour(room, requested) {
  const used = new Set(room.players.filter(p => !p.removed).map(p => p.color));
  if (PLAYER_COLOURS.includes(requested) && !used.has(requested)) return requested;
  return PLAYER_COLOURS.find(colour => !used.has(colour)) ?? PLAYER_COLOURS[room.players.length % PLAYER_COLOURS.length];
}

function limited(socket, action, max, windowMs) {
  const now = Date.now();
  let list = clientLimits.get(socket.id)?.[action] || [];
  list = list.filter(time => now - time < windowMs);
  if (list.length >= max) return false;
  list.push(now);
  const entry = clientLimits.get(socket.id) || {};
  entry[action] = list;
  clientLimits.set(socket.id, entry);
  return true;
}

function publicPlayer(room, player) {
  const count = player.cards.length;
  return {
    id: player.id,
    name: player.name,
    color: player.color,
    bot: player.bot,
    ready: player.ready,
    removed: player.removed,
    off: !player.bot && !player.socketId,
    cash: player.cash,
    count,
    ...(room.phase === 'end' ? { cards: player.cards, score: game.scorePlayer(player) } : {})
  };
}

function push(room) {
  for (const player of room.players) {
    if (!player.socketId || player.bot) continue;
    const me = player;
    const activePeeker = room.players.find(p => p.id === room.peeker && (p.socketId || p.bot));
    const visiblePeekerId = activePeeker?.id || null;
    const visibleCard = room.phase === 'result'
      ? (room.result?.winner === me.id || room.result?.peeker === me.id ? room.result.card : null)
      : null;
    const publicResult = room.result ? {
      round: room.result.round,
      winner: room.result.winner,
      price: room.result.price,
      peeker: room.result.peeker,
      note: room.result.note
    } : null;
    io.to(player.socketId).emit('state', {
      code: room.code,
      phase: room.phase,
      now: Date.now(),
      timerEndsAt: room.endsAt,
      round: room.round,
      rounds: room.rounds,
      max: room.max,
      secs: room.secs,
      host: room.host,
      you: me.id,
      peeker: visiblePeekerId,
      high: room.high,
      leader: room.leader,
      bidVersion: room.bidVersion,
      players: room.players.map(p => publicPlayer(room, p)),
      hand: me.cards,
      actions: me.actions,
      shield: me.shield,
      score: game.scorePlayer(me),
      handLimit: room.handLimit,
      fullSwap: room.fullSwap && room.fullSwap.winner === me.id ? room.fullSwap : null,
      pendingDiscard: me.pendingDiscard ? {
        card: me.pendingDiscard.card,
        choices: me.pendingDiscard.choices,
        endsAt: me.pendingDiscard.endsAt
      } : null,
      auctionCardVisible: visibleCard,
      result: publicResult,
      custom: me.id === room.host ? room.custom : undefined,
      log: room.log
    });
  }
}

function say(room, from, text) {
  for (const player of room.players) {
    if (player.socketId) io.to(player.socketId).emit('chat', { from, text });
  }
}

function emptyCheck(room) {
  if (room.emptyTimer) return;
  room.emptyTimer = setTimeout(() => {
    if (!room.players.some(p => p.socketId && !p.bot)) {
      rooms.delete(room.code);
      room.closed = true;
    }
  }, 60000);
}

function cancelEmptyCheck(room) {
  if (room.emptyTimer) clearTimeout(room.emptyTimer);
  room.emptyTimer = null;
}

function startMatch(room) {
  const seated = room.players.filter(p => p.bot || p.socketId);
  if (seated.length < 3 || seated.some(p => !p.bot && !p.ready)) return false;
  room.players = seated;
  room.phase = 'action';
  room.round = 0;
  room.rounds = seated.length * (seated.length <= 6 ? 5 : 3);
  room.handLimit = game.handSize(seated.length);
  room.deck = [];
  room.peekQueue = [];
  for (let i = 0; i < seated.length; i++) {
    room.peekQueue.push(...game.shuffle(seated.map(p => p.id)));
  }
  room.log = [];
  room.peekerIndex = 0;
  for (const player of room.players) {
    Object.assign(player, { ready: false, cash: 1000, cards: [], actions: [], shield: false, fullAt: null });
  }
  nextRound(room);
  return true;
}

function canStart(room) {
  const seated = room.players.filter(p => p.bot || p.socketId);
  return seated.length >= 3 && seated.every(p => p.bot || p.ready);
}

function nextRound(room) {
  if (room.closed) return;
  if (room.round >= room.rounds) return endMatch(room);

  for (const player of room.players) {
    if (player.cash < 100) player.cash = 100;
  }
  room.round += 1;
  room.phase = 'action';
  room.result = null;
  room.fullSwap = null;
  room.hijacked = null;
  room.hijackUsed = false;
  room.high = 0;
  room.leader = null;
  room.bidVersion = (room.bidVersion || 0) + 1;
  if (!room.deck.length) room.deck = game.buildDeck(room.rounds);

  room.card = room.deck.pop();
  room.peeker = room.peekQueue[(room.round - 1) % room.peekQueue.length];
  room.actionEndsAt = Date.now() + 10000;
  room.endsAt = room.actionEndsAt;
  push(room);
}

function beginBid(room) {
  if (room.phase !== 'action') return;
  room.phase = 'bid';
  room.endsAt = Date.now() + room.secs * 1000;
  push(room);
}

function resolveAuction(room) {
  if (room.phase !== 'bid') return;
  let winner = room.players.find(p => p.id === room.leader);
  let price = room.high;
  let card = room.card;
  let note = '';

  if (!winner) {
    if (room.hijacked) {
      const hijacker = room.players.find(p => p.id === room.hijacked);
      if (hijacker && room.hijackCard) game.addAction(hijacker, room.hijackCard);
    }
    room.log.push({ type: 'unsold', round: room.round, card: card.title });
    room.phase = 'result';
    room.result = { round: room.round, winner: null, price: 0, peeker: room.peeker, card: null, note: 'Unsold. The card was burned.' };
    room.endsAt = Date.now() + 7000;
    push(room);
    return;
  }

  if (room.hijacked) {
    winner = room.players.find(p => p.id === room.hijacked);
    price = 0;
    note = 'Auction Hijack! ';
  }

  winner.cash = Math.max(0, winner.cash - price);
  if (winner.cards.length >= room.handLimit) {
    room.phase = 'full';
    room.fullSwap = { winner: winner.id, card, price };
    room.endsAt = Date.now() + 20000;
    push(room);
    return;
  }

  awardCard(room, winner, card, price, note);
}

function awardCard(room, winner, card, price, note) {
  if (card.category === 'action') {
    game.addAction(winner, card);
  } else {
    winner.cards.push(card);
    if (winner.cards.length === room.handLimit) winner.fullAt = winner.fullAt ?? room.round;
  }
  if (card.power === 'double' || card.power === 'mirror') {
    // The scoring helper applies special cards automatically.
  }
  if (card.action === 'shield') winner.shield = true;

  room.phase = 'result';
  room.result = { round: room.round, winner: winner.id, price, peeker: room.peeker, card, note };
  room.endsAt = Date.now() + 7000;
  push(room);
}

function chooseActionDiscard(player, cardId) {
  if (!player.pendingDiscard) return { ok: false, error: 'No discard choice' };
  const pending = player.pendingDiscard;
  if (!pending.choices.includes(cardId)) return { ok: false, error: 'Invalid discard choice' };
  if (cardId === pending.card.id) {
    // The newest card is discarded.
  } else {
    player.actions = player.actions.filter(card => card.id !== cardId);
    player.actions.push(pending.card);
  }
  player.pendingDiscard = null;
  return { ok: true };
}

function autoDiscardAction(player) {
  if (!player.pendingDiscard) return false;
  const pending = player.pendingDiscard;
  const oldest = player.actions[0];
  if (oldest) {
    player.actions = player.actions.filter(card => card.id !== oldest.id);
    player.actions.push(pending.card);
  } else {
    player.actions.push(pending.card);
  }
  player.pendingDiscard = null;
  return true;
}

function applyFullChoice(room, player, cardId, opponentId) {
  if (room.phase !== 'full' || !room.fullSwap || room.fullSwap.winner !== player.id) return false;
  const opponents = room.players.filter(p => p.id !== player.id);
  const opponent = opponents.find(p => p.id === opponentId && p.cards.length);
  if (!opponent) return false;
  const cardIndex = player.cards.findIndex(c => c.id === cardId);
  if (cardIndex < 0) return false;
  const ditched = player.cards[cardIndex];
  game.ditchCard(player, opponent, cardId);
  room.log.push({ type: 'full-hand-swap', round: room.round, player: player.name, card: ditched.title, opponent: opponent.name });
  awardCard(room, player, room.fullSwap.card, room.fullSwap.price, 'Full hand choice complete. ');
  return true;
}

function applyFullAuto(room) {
  if (room.phase !== 'full' || !room.fullSwap) return;
  const player = room.players.find(p => p.id === room.fullSwap.winner);
  const opponents = room.players.filter(p => p.id !== player.id && p.cards.length);
  if (!opponents.length) {
    const index = player.cards.findIndex(c => c === [...player.cards].sort((a, b) => game.cardPointValue(a, player.cards) - game.cardPointValue(b, player.cards))[0]);
    if (index >= 0) player.cards.splice(index, 1);
    room.log.push({ type: 'full-hand-swap', round: room.round, player: player.name, card: 'none', opponent: 'none' });
  } else {
    const choice = game.chooseLowestAndOpponent(player, opponents);
    if (choice) applyFullChoice(room, player, choice.cardId, choice.opponentId);
  }
  if (room.phase === 'full') awardCard(room, player, room.fullSwap.card, room.fullSwap.price, 'Full hand choice timed out. ');
}

function endMatch(room) {
  room.phase = 'end';
  room.round = room.rounds;
  room.endsAt = 0;
  room.result = null;
  room.players.sort((a, b) =>
    game.scorePlayer(b) - game.scorePlayer(a) ||
    (a.fullAt ?? Infinity) - (b.fullAt ?? Infinity) ||
    b.cash - a.cash
  );
  push(room);
}

function bid(room, player, intendedTotal, bidVersion) {
  if (room.phase !== 'bid' || bidVersion !== room.bidVersion) return { ok: false, error: 'stale bid' };
  const now = Date.now();
  if (now >= room.endsAt) return { ok: false, error: 'bidding closed' };
  const total = Number(intendedTotal);
  if (!Number.isFinite(total)) return { ok: false, error: 'invalid bid' };
  const inc = total - room.high;
  if (![10, 25, 50, 100].includes(inc)) return { ok: false, error: 'invalid bid' };
  if (room.leader === player.id) return { ok: false, error: 'you already lead' };
  if (total <= room.high || total > player.cash) return { ok: false, error: 'not enough cash' };
  room.high = total;
  room.leader = player.id;
  if (room.endsAt - now <= 5000) room.endsAt = now + 5000;
  push(room);
  return { ok: true };
}

function playAction(room, player, actionId, targetId) {
  if (room.phase !== 'action') return false;
  const card = player.actions.find(c => c.id === actionId);
  if (!card) return false;
  if (card.action === 'peek') {
    const valid = room.players.find(p => p.id === targetId && p.id !== player.id && p.cards.length);
    if (!valid) return false;
  }
  if (card.action === 'swap') {
    const mine = player.cards.length;
    const valid = room.players.find(p => p.id === targetId && p.id !== player.id && p.cards.length);
    if (!mine || !valid) return false;
  }
  if (card.action === 'hijack') {
    if (room.hijackUsed) return false;
  }
  player.actions = player.actions.filter(c => c.id !== actionId);

  if (card.action === 'tax') {
    const others = room.players.filter(p => p.id !== player.id);
    const each = others.length ? Math.floor(300 / others.length) : 0;
    others.forEach(p => {
      if (p.shield) {
        p.shield = false;
      } else {
        const paid = Math.min(p.cash, each);
        p.cash -= paid;
        player.cash += paid;
      }
    });
  }
  if (card.action === 'shield') player.shield = true;
  if (card.action === 'hijack') {
    room.hijacked = player.id;
    room.hijackUsed = true;
    room.hijackCard = card;
  }
  if (card.action === 'peek') {
    const target = room.players.find(p => p.id === targetId);
    const cardSeen = pick(target.cards);
    io.to(player.socketId).emit('secret-card', cardSeen);
  }
  if (card.action === 'swap') {
    const target = room.players.find(p => p.id === targetId);
    if (target.shield) {
      target.shield = false;
    } else if (player.cards.length && target.cards.length) {
      const a = Math.floor(Math.random() * player.cards.length);
      const b = Math.floor(Math.random() * target.cards.length);
      [player.cards[a], target.cards[b]] = [target.cards[b], player.cards[a]];
    }
  }
  push(room);
  return true;
}

const matchInterval = setInterval(() => {
  for (const room of rooms.values()) {
    for (const player of room.players) {
      if (player.pendingDiscard && Date.now() >= player.pendingDiscard.endsAt) {
        autoDiscardAction(player);
      }
    }
    if (room.phase === 'action' && Date.now() >= room.actionEndsAt) beginBid(room);
    if (room.phase === 'bid' && Date.now() >= room.endsAt) resolveAuction(room);
    if (room.phase === 'full' && Date.now() >= room.endsAt) applyFullAuto(room);
    if (room.phase === 'result' && Date.now() >= room.endsAt) nextRound(room);

    if (room.phase === 'bid') {
      for (const bot of room.players.filter(p => p.bot)) {
        if (room.leader === bot.id) continue;
        if (Math.random() < 0.12) {
          const inc = pick([10, 25, 50, 100]);
          bid(room, bot, room.high + inc, room.bidVersion);
        }
      }
    }
  }
}, 250);
matchInterval.unref();

io.on('connection', socket => {
  let room = null;
  let player = null;

  const enter = (targetRoom, targetPlayer) => {
    room = targetRoom;
    player = targetPlayer;
    cancelEmptyCheck(room);
    if (player.socketId && player.socketId !== socket.id) {
      io.sockets.sockets.get(player.socketId)?.emit('token-taken');
      io.sockets.sockets.get(player.socketId)?.disconnect(true);
    }
    player.socketId = socket.id;
    player.removed = false;
    socket.join(room.code);
    socket.emit('joined', { code: room.code, token: player.token });
    push(room);
  };

  socket.on('create', (data = {}, ack = () => {}) => {
    if (!limited(socket, 'create', 3, 30000)) return ack('Room creation is temporarily limited.');
    const name = cleanText(data.name, 14);
    if (!name) return ack('Enter a nickname first.');
    const code = randomCode();
    const requestedColour = int(data.color, 0, 360, 42);
    const host = game.createPlayer(name, socket.id, requestedColour, false);
    room = { code, phase: 'lobby', host: host.id, players: [host], max: 12, secs: 35, custom: [], round: 0, rounds: 0, endsAt: 0, log: [] };
    host.color = availableColour(room, requestedColour);
    rooms.set(code, room);
    if (data.demo) {
      ['Vik', 'Zoya', 'Dev', 'Tara'].forEach((botName, i) => {
        room.players.push(game.createPlayer(botName, null, PLAYER_COLOURS[(i + 1) % PLAYER_COLOURS.length], true));
      });
    }
    enter(room, host);
  });

  socket.on('join', (data = {}, ack = () => {}) => {
    if (!limited(socket, 'join', 8, 30000)) return ack('Joining is temporarily limited.');
    const code = cleanText(data.code, 4).toUpperCase();
    const target = rooms.get(code);
    if (!target) return ack('No table with that code.');
    let seat = null;
    if (data.token) seat = target.players.find(p => p.token === data.token && !p.removed);
    if (!seat) {
      if (target.phase !== 'lobby') return ack('That game already started.');
      if (target.players.filter(p => p.socketId || p.bot).length >= target.max) return ack('That table is full.');
      const name = cleanText(data.name, 14);
      if (!name) return ack('Enter a nickname first.');
      seat = game.createPlayer(name, null, availableColour(target, int(data.color, 0, 360, 42)), false);
      target.players.push(seat);
    }
    enter(target, seat);
  });

  socket.on('rejoin', (data = {}, ack = () => {}) => {
    const target = rooms.get(cleanText(data.code, 4).toUpperCase());
    if (!target) return ack('closed');
    const seat = target.players.find(p => p.token === data.token && !p.removed);
    if (!seat) return ack('removed');
    enter(target, seat);
    ack('ok');
  });

  socket.on('settings', data => {
    if (!room || room.host !== player?.id || room.phase !== 'lobby') return;
    room.max = int(data.max, Math.max(3, room.players.length), 12, room.max);
    room.secs = int(data.secs, 30, 90, room.secs);
    if (![30, 35, 45, 60, 90].includes(room.secs)) room.secs = 35;
    push(room);
  });

  socket.on('ready', () => {
    if (!room || room.phase !== 'lobby') return;
    player.ready = !player.ready;
    push(room);
  });

  socket.on('start', (data = {}, ack = () => {}) => {
    if (room?.host === player?.id && room.phase === 'lobby') {
      if (!canStart(room)) {
        const count = room.players.filter(p => p.bot || p.socketId).length;
        const readyCount = room.players.filter(p => p.bot || (p.socketId && p.ready)).length;
        return ack({ ok: false, error: count < 3 ? `Need at least 3 players (${count} seated)` : `Waiting for ready players (${readyCount}/${count})` });
      }
      const started = startMatch(room);
      ack({ ok: started });
    }
  });

  socket.on('bid', (data = {}, ack = () => {}) => {
    if (!room || !player) return;
    const intendedTotal = Number.isFinite(Number(data.total))
      ? Number(data.total)
      : room.high + Number(data.inc || 0);
    const result = bid(room, player, intendedTotal, data.bidVersion);
    ack(result);
  });

  socket.on('peek', (data = {}, ack = () => {}) => {
    if (!room || room.phase !== 'bid' || room.peeker !== player.id || !player.socketId) return ack(null);
    ack(room.card);
  });

  socket.on('action', (data = {}, ack = () => {}) => {
    ack(playAction(room, player, data.actionId, data.targetId));
  });

  socket.on('discard-action', (data = {}, ack = () => {}) => {
    if (!room || !player) return ack({ ok: false, error: 'No table' });
    const result = chooseActionDiscard(player, data.cardId);
    if (result.ok) push(room);
    ack(result);
  });

  socket.on('full-choice', data => {
    if (room) applyFullChoice(room, player, data.cardId, data.targetId);
  });

  socket.on('chat', (data = {}, ack = () => {}) => {
    if (!room || !player) return;
    if (!limited(socket, 'chat', 5, 10000)) return ack('Chat is temporarily limited.');
    const text = cleanText(data.text, 160);
    if (text) say(room, player.name, text);
  });

  socket.on('remove', data => {
    if (!room || room.host !== player?.id) return;
    const removed = room.players.find(p => p.id === data.playerId);
    if (!removed || removed.id === player.id) return;
    removed.removed = true;
    removed.token = null;
    removed.cards = [];
    if (removed.socketId) {
      io.to(removed.socketId).emit('removed');
      io.sockets.sockets.get(removed.socketId)?.disconnect(true);
    }
    if (room.phase === 'lobby') room.players = room.players.filter(p => p.id !== removed.id);
    push(room);
  });

  socket.on('again', () => {
    if (!room || room.host !== player?.id || room.phase !== 'end') return;
    room.phase = 'lobby';
    room.round = 0;
    room.rounds = 0;
    room.result = null;
    room.players = room.players.filter(p => p.bot || p.socketId);
    room.players.forEach(p => Object.assign(p, { ready: false, cash: 1000, cards: [], actions: [], shield: false, fullAt: null }));
    push(room);
  });

  socket.on('leave', (data = {}, ack = () => {}) => {
    if (!room || !player || player.socketId !== socket.id) return ack(false);
    if (room.phase === 'lobby') {
      player.removed = true;
      player.token = null;
      room.players = room.players.filter(p => p.id !== player.id);
    } else if (data.explicit) {
      player.removed = true;
      player.token = null;
      player.cards = [];
      player.actions = [];
      room.players = room.players.filter(p => p.id !== player.id);
    } else {
      player.socketId = null;
    }
    player.ready = false;
    if (room.host === player.id) {
      const next = room.players.find(p => p.socketId && p.id !== player.id);
      if (next) room.host = next.id;
    }
    push(room);
    emptyCheck(room);
    ack(true);
  });

  socket.on('disconnect', () => {
    if (!room || !player || player.socketId !== socket.id) return;
    player.socketId = null;
    if (room.phase === 'lobby') {
      setTimeout(() => {
        if (!player.socketId) {
          player.removed = true;
          player.token = null;
          room.players = room.players.filter(p => p.id !== player.id);
        }
        push(room);
      }, 60000);
    }
    if (room.host === player.id) {
      setTimeout(() => {
        if (room.host === player.id) {
          const next = room.players.find(p => p.socketId);
          if (next) room.host = next.id;
        }
        push(room);
      }, 60000);
    }
    push(room);
    emptyCheck(room);
  });

  socket.on('voice-join', () => {
    if (!room || !player) return;
    for (const p of room.players) {
      if (p.socketId && p.id !== player.id) io.to(p.socketId).emit('voice-new', player.id);
    }
  });

  socket.on('rtc', data => {
    if (!room || !player) return;
    const target = room.players.find(p => p.id === data.to);
    if (target?.socketId) io.to(target.socketId).emit('rtc', { from: player.id, sdp: data.sdp, ice: data.ice });
  });
});

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Blind Market listening on port ${PORT}`);
    for (const network of Object.values(require('os').networkInterfaces()).flat()) {
      if (network?.family === 'IPv4' && !network.internal) {
        console.log(`Phone URL: ${tls ? 'https' : 'http'}://${network.address}:${PORT}`);
      }
    }
  });
}

module.exports = { app, server, io, rooms, startMatch, canStart, beginBid, bid, resolveAuction, playAction, applyFullChoice, applyFullAuto, nextRound, endMatch, chooseActionDiscard, autoDiscardAction };
