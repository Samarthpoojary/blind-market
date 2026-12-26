const test = require('node:test');
const assert = require('node:assert/strict');
const { io: client } = require('socket.io-client');
const appServer = require('../server');

const connect = url => client(url, { transports: ['websocket'], forceNew: true, reconnection: false });
const onceState = socket => new Promise(resolve => socket.once('state', resolve));

test('Socket lobby supports three players and peeker bidding', async () => {
  await new Promise(resolve => appServer.server.listen(0, '127.0.0.1', resolve));
  const address = appServer.server.address();
  const url = `http://127.0.0.1:${address.port}`;
  const clients = [connect(url), connect(url), connect(url)];

  try {
    await Promise.all(clients.map(socket => new Promise(resolve => socket.once('connect', resolve))));
    clients[0].emit('create', { name: 'Host', color: 42 });
    const hostState = await onceState(clients[0]);
    const code = hostState.code;

    for (const [index, socket] of clients.slice(1).entries()) {
      socket.emit('join', { name: `P${index + 2}`, code, color: 100 + index * 20 });
      await onceState(socket);
    }

    await new Promise(resolve => setTimeout(resolve, 30));
    clients[0].emit('settings', { max: 3, secs: 30 });
    const liveStates = Promise.all(clients.map(socket => new Promise(resolve => {
      const listener = state => {
        if (state.phase === 'bid') {
          socket.off('state', listener);
          resolve(state);
        }
      };
      socket.on('state', listener);
    })));
    clients[0].emit('start');
    await new Promise(resolve => setTimeout(resolve, 30));
    const room = [...appServer.rooms.values()][0];
    room.actionEndsAt = Date.now() - 1;
    const states = await Promise.race([
      liveStates,
      new Promise(resolve => setTimeout(() => resolve([]), 5000))
    ]);
    const active = states.find(s => s && (s.phase === 'bid' || s.phase === 'action'));
    assert.ok(active, 'match did not broadcast a live state');
    assert.equal(active.rounds, 15);

    const peekerState = states.find(s => s.you === s.peeker) || active;
    const peekerSocket = clients.find((socket, index) => peekerState.you === states[index].you);
    assert.ok(peekerSocket);
    const bidAck = await new Promise(resolve => peekerSocket.emit('bid', { total: 10, bidVersion: peekerState.bidVersion }, resolve));
    assert.equal(bidAck.ok, true);

    for (const socket of clients) {
      const state = await onceState(socket);
      assert.equal(state.hand.length <= 5, true);
      assert.equal(Object.hasOwn(state, 'auctionCardVisible'), true);
    }
  } finally {
    clients.forEach(socket => socket.disconnect());
    await new Promise(resolve => appServer.server.close(resolve));
  }
});
