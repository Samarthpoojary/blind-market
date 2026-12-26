const test = require('node:test');
const assert = require('node:assert/strict');
const { io: client } = require('socket.io-client');
const appServer = require('../server');

const connect = url => client(url, { transports: ['websocket'], forceNew: true, reconnection: false });
const waitFor = (socket, event, timeoutMs = 5000) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeoutMs);
  socket.once(event, value => { clearTimeout(timer); resolve(value); });
});
const emitAck = (socket, event, payload = {}) => new Promise(resolve => socket.emit(event, payload, resolve));

async function startServer() {
  await new Promise(resolve => appServer.server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${appServer.server.address().port}`;
}

async function stopServer(clients) {
  clients.forEach(socket => socket.disconnect());
  appServer.rooms.clear();
  await new Promise(resolve => {
    appServer.server.close(() => resolve());
    setTimeout(resolve, 500);
  });
}

async function createLobby(count) {
  const url = await startServer();
  const sockets = Array.from({ length: count }, () => connect(url));
  await Promise.all(sockets.map(socket => waitFor(socket, 'connect')));

  sockets[0].emit('create', { name: 'Host', color: 42 });
  const hostState = await waitFor(sockets[0], 'state');
  const code = hostState.code;
  const seats = [];
  for (let i = 1; i < count; i++) {
    sockets[i].emit('join', { name: `Player${i + 1}`, code, color: 15 + i * 20 });
    const joined = await waitFor(sockets[i], 'state');
    seats.push(joined);
  }
  return { url, sockets, code };
}

async function runFullMatch(count) {
  const lobby = await createLobby(count);
  const { sockets, code } = lobby;
  sockets[0].emit('settings', { max: count, secs: 35 });
  const room = [...appServer.rooms.values()].find(r => r.code === code);

  const beforeReady = await emitAck(sockets[0], 'start');
  assert.equal(beforeReady.ok, false);
  assert.match(beforeReady.error, /ready players/);

  for (const socket of sockets) {
    const stateUpdate = waitFor(socket, 'state');
    socket.emit('ready');
    await stateUpdate;
  }
  const initialState = waitFor(sockets[0], 'state');
  const startResult = await emitAck(sockets[0], 'start');
  assert.equal(startResult.ok, true);
  await initialState;
  const endStates = [];
  sockets.forEach(socket => socket.on('state', state => {
    if (state.phase === 'end') endStates.push(state);
  }));

  let guard = 0;
  while (room.phase !== 'end' && guard < 160) {
    if (room.phase === 'action') room.actionEndsAt = Date.now() - 1;
    else if (room.phase === 'bid') room.endsAt = Date.now() - 1;
    else if (room.phase === 'full') room.endsAt = Date.now() - 1;
    else if (room.phase === 'result') room.endsAt = Date.now() - 1;
    await new Promise(resolve => setTimeout(resolve, 300));
    guard++;
  }
  assert.equal(room.phase, 'end');

  await new Promise(resolve => setTimeout(resolve, 300));
  assert.ok(endStates.length > 0, 'real clients received no results state');
  sockets[0].emit('again');
  await waitFor(sockets[0], 'state');
  assert.equal(room.phase, 'lobby');
  await stopServer(sockets);
  return room;
}

for (const count of [3, 7, 12]) {
  test(`real Socket.IO lobby, full match, results and Play again: ${count} players`, async () => {
    await runFullMatch(count);
  });
}

test('real Socket.IO bid button payload increases the live bid total', async () => {
  const url = await startServer();
  const sockets = [connect(url), connect(url), connect(url)];
  await Promise.all(sockets.map(socket => waitFor(socket, 'connect')));
  sockets[0].emit('create', { name: 'Host', color: 42 });
  const hostState = await waitFor(sockets[0], 'state');
  const code = hostState.code;
  for (let i = 1; i < 3; i++) {
    sockets[i].emit('join', { name: `P${i + 1}`, code, color: 100 + i * 20 });
    await waitFor(sockets[i], 'state');
  }
  const room = [...appServer.rooms.values()].find(r => r.code === code);
  sockets[0].emit('settings', { max: 3, secs: 30 });
  for (const socket of sockets) {
    const stateUpdate = waitFor(socket, 'state');
    socket.emit('ready');
    await stateUpdate;
  }
  const startState = waitFor(sockets[0], 'state');
  const startResult = await emitAck(sockets[0], 'start');
  assert.equal(startResult.ok, true);
  await startState;
  const bidStatePromise = new Promise(resolve => {
    const listener = state => {
      if (state.phase === 'bid') {
        sockets[0].off('state', listener);
        resolve(state);
      }
    };
    sockets[0].on('state', listener);
  });
  room.actionEndsAt = Date.now() - 1;
  const liveBidState = await bidStatePromise;
  let bidResult;
  sockets[0].emit('bid', { total: 10, inc: 10, bidVersion: liveBidState.bidVersion }, result => { bidResult = result; });
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(bidResult.ok, true);
  assert.equal(room.high, 10);
  assert.equal(room.leader, room.players[0].id);
  await stopServer(sockets);
});

test('auction result never sends the winning card face to an unallowed player', async () => {
  const url = await startServer();
  const sockets = [connect(url), connect(url), connect(url)];
  await Promise.all(sockets.map(socket => waitFor(socket, 'connect')));
  sockets[0].emit('create', { name: 'Host', color: 42 });
  const hostState = await waitFor(sockets[0], 'state');
  const code = hostState.code;
  for (let i = 1; i < 3; i++) {
    sockets[i].emit('join', { name: `P${i + 1}`, code, color: 100 + i * 20 });
    await waitFor(sockets[i], 'state');
  }
  const room = [...appServer.rooms.values()].find(r => r.code === code);
  room.phase = 'bid';
  room.round = 1;
  room.rounds = 15;
  room.card = { id: 'secret1', title: 'Golden Spoon', category: 'ordinary', points: 40, ditchFee: 50 };
  room.high = 10;
  room.leader = room.players[0].id;
  room.peeker = room.players[1].id;
  room.hijacked = null;
  room.endsAt = Date.now() - 1;
  appServer.resolveAuction(room);
  for (let i = 0; i < sockets.length; i++) {
    const state = await waitFor(sockets[i], 'state');
    if (state.you !== room.players[0].id) assert.equal(state.auctionCardVisible, null);
  }
  await stopServer(sockets);
});

test('same-token takeover and removed-player rejoin blocking', async () => {
  const url = await startServer();
  const host = connect(url);
  await waitFor(host, 'connect');
  host.emit('create', { name: 'Host', color: 42 });
  const hostState = await waitFor(host, 'state');
  const code = hostState.code;
  const room = [...appServer.rooms.values()].find(r => r.code === code);

  const guest = connect(url);
  await waitFor(guest, 'connect');
  const joinedGuestPromise = waitFor(guest, 'joined');
  guest.emit('join', { name: 'Guest', code, color: 170 });
  await waitFor(guest, 'state');
  const joinedGuest = await joinedGuestPromise;

  const takeover = connect(url);
  await waitFor(takeover, 'connect');
  let takeoverResult;
  takeover.emit('rejoin', { code, token: joinedGuest.token }, result => { takeoverResult = result; });
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(takeoverResult, 'ok');
  assert.equal(room.players.find(p => p.name === 'Guest').socketId, takeover.id);

  const guestSeat = room.players.find(p => p.name === 'Guest');
  const hostRemovedState = waitFor(host, 'state');
  host.emit('remove', { playerId: guestSeat.id });
  await hostRemovedState;
  const blocked = connect(url);
  await waitFor(blocked, 'connect');
  let removedResult;
  blocked.emit('rejoin', { code, token: joinedGuest.token }, result => { removedResult = result; });
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(removedResult, 'removed');
  await stopServer([host, guest, takeover, blocked]);
});

test('mid-match rejoin restores the seat', async () => {
  const url = await startServer();
  const sockets = [connect(url), connect(url), connect(url)];
  await Promise.all(sockets.map(socket => waitFor(socket, 'connect')));
  sockets[0].emit('create', { name: 'Host', color: 42 });
  const hostState = await waitFor(sockets[0], 'state');
  const code = hostState.code;
  for (let i = 1; i < 3; i++) {
    sockets[i].emit('join', { name: `P${i + 1}`, code, color: 100 + i * 20 });
    await waitFor(sockets[i], 'state');
  }
  const joined = await waitFor(sockets[1], 'joined').catch(() => null);
  const room = [...appServer.rooms.values()].find(r => r.code === code);
  for (const socket of sockets) {
    const stateUpdate = waitFor(socket, 'state');
    socket.emit('ready');
    await stateUpdate;
  }
  const startState = waitFor(sockets[0], 'state');
  const started = await emitAck(sockets[0], 'start');
  assert.equal(started.ok, true);
  await startState;
  const seat = room.players.find(p => p.name === 'P2');
  const token = seat.token;
  sockets[1].disconnect();
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(room.players.some(p => p.id === seat.id), true);
  const rejoin = connect(url);
  await waitFor(rejoin, 'connect');
  rejoin.emit('rejoin', { code, token });
  const restored = await waitFor(rejoin, 'state');
  assert.equal(restored.you, seat.id);
  await stopServer([...sockets, rejoin]);
});

test('host leaving transfers host to another player', async () => {
  const url = await startServer();
  const sockets = [connect(url), connect(url), connect(url)];
  await Promise.all(sockets.map(socket => waitFor(socket, 'connect')));
  sockets[0].emit('create', { name: 'Host', color: 42 });
  const hostState = await waitFor(sockets[0], 'state');
  const code = hostState.code;
  for (let i = 1; i < 3; i++) {
    sockets[i].emit('join', { name: `P${i + 1}`, code, color: 100 + i * 20 });
    await waitFor(sockets[i], 'state');
  }
  const room = [...appServer.rooms.values()].find(r => r.code === code);
  sockets[0].emit('leave', { explicit: true });
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.notEqual(room.host, room.players.find(p => p.name === 'Host')?.id);
  await stopServer(sockets);
});
