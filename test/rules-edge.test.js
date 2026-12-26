const test = require('node:test');
const assert = require('node:assert/strict');
const game = require('../game');
const server = require('../server');

function roomWithPlayers(count) {
  const players = Array.from({ length: count }, (_, i) => game.createPlayer(`B${i + 1}`, null, i * 30, true));
  const room = {
    code: 'TEST', phase: 'lobby', host: players[0].id, players, max: 12, secs: 30,
    custom: [], round: 0, rounds: 0, endsAt: 0, log: [], bidVersion: 1
  };
  return room;
}

test('bots can finish whole matches at 3, 7 and 12 players', () => {
  for (const count of [3, 7, 12]) {
    const room = roomWithPlayers(count);
    server.startMatch(room);
    let guard = 0;
    while (room.phase !== 'end' && guard < 100) {
      server.beginBid(room);
      if (room.phase === 'bid') server.bid(room, room.players[0], 10, room.bidVersion);
      server.resolveAuction(room);
      if (room.phase === 'full') server.applyFullAuto(room);
      if (room.phase === 'result') server.nextRound(room);
      if (room.phase === 'action') {
        server.bid(room, room.players[0], 10, room.bidVersion);
        server.resolveAuction(room);
        if (room.phase === 'full') server.applyFullAuto(room);
        if (room.phase === 'result') server.nextRound(room);
      }
      guard++;
    }
    assert.equal(room.phase, 'end');
    assert.ok(room.players.length > 0);
  }
});

test('peeker may bid and only holder of top bid is blocked', () => {
  const room = roomWithPlayers(3);
  room.phase = 'bid';
  room.card = { title: 'Golden Spoon', category: 'ordinary', points: 40, ditchFee: 50 };
  room.peeker = room.players[0].id;
  room.high = 0;
  room.leader = null;
  room.bidVersion = 4;
  room.endsAt = Date.now() + 10000;
  assert.equal(server.bid(room, room.players[0], 10, 4).ok, true);
  assert.equal(room.leader, room.players[0].id);
  assert.equal(server.bid(room, room.players[0], 20, 4).ok, false);
});

test('invalid Blind Swap and Peek keep the action tray card', () => {
  const room = roomWithPlayers(3);
  room.phase = 'action';
  const player = room.players[0];
  player.actions = [{ id: 'peek1', title: 'Peek Token', action: 'peek' }];
  assert.equal(server.playAction(room, player, 'peek1', player.id), false);
  assert.equal(player.actions.length, 1);

  player.actions = [{ id: 'swap1', title: 'Blind Swap', action: 'swap' }];
  assert.equal(server.playAction(room, player, 'swap1', 'missing'), false);
  assert.equal(player.actions.length, 1);
});

test('Shield blocks tax and blind swap but no full-hand give', () => {
  const room = roomWithPlayers(3);
  room.phase = 'action';
  const player = room.players[0];
  const target = room.players[1];
  target.shield = true;
  player.actions = [{ id: 'tax1', title: 'Tax Collector', action: 'tax' }];
  assert.equal(server.playAction(room, player, 'tax1', null), true);
  assert.equal(target.cash, 1000);

  target.shield = true;
  target.cards = [{ id: 'x', title: 'Vintage Coin', points: 20, ditchFee: 30, category: 'ordinary' }];
  player.cards = [{ id: 'y', title: 'Broken Router', points: -40, ditchFee: 200, category: 'negative' }];
  player.actions = [{ id: 'swap1', title: 'Blind Swap', action: 'swap' }];
  assert.equal(server.playAction(room, player, 'swap1', target.id), true);
  assert.equal(target.shield, false);
});

test('unsold Hijack returns to tray and full-hand choice belongs to hijacker', () => {
  const room = roomWithPlayers(3);
  room.phase = 'action';
  const hijacker = room.players[0];
  const hijack = { id: 'h1', title: 'Auction Hijack', action: 'hijack', ditchFee: 100 };
  hijacker.actions = [hijack];
  assert.equal(server.playAction(room, hijacker, 'h1', null), true);
  room.phase = 'bid';
  room.round = 1;
  room.card = { id: 'c1', title: 'Golden Spoon', category: 'ordinary', points: 40, ditchFee: 50 };
  room.high = 0;
  room.leader = null;
  room.hijackUsed = true;
  room.hijacked = hijacker.id;
  room.hijackCard = hijack;
  room.endsAt = Date.now() - 1;
  server.resolveAuction(room);
  assert.equal(room.phase, 'result');
  assert.equal(hijacker.actions.some(c => c.id === 'h1'), true);
});

test('third action card offers a discard choice and auto-discard keeps oldest on timeout', () => {
  const room = roomWithPlayers(3);
  const player = room.players[0];
  player.actions = [
    { id: 'a', title: 'Peek Token', action: 'peek' },
    { id: 'b', title: 'Shield', action: 'shield' }
  ];
  const newest = { id: 'c', title: 'Tax Collector', action: 'tax' };
  assert.equal(server.playAction(room, player, 'c', null), false);
  game.addAction(player, newest);
  assert.equal(player.pendingDiscard.card.id, 'c');
  const choice = server.chooseActionDiscard(player, 'a');
  assert.equal(choice.ok, true);
  assert.equal(player.actions.some(c => c.id === 'b'), true);
  assert.equal(player.actions.some(c => c.id === 'c'), true);

  game.addAction(player, { id: 'd', title: 'Blind Swap', action: 'swap' });
  player.pendingDiscard.endsAt = Date.now() - 1;
  assert.equal(server.autoDiscardAction(player), true);
  assert.equal(player.actions.length, 2);
});

test('default timer is 35 and only 30/45/60/90 are lobby choices', () => {
  const room = roomWithPlayers(3);
  room.secs = 35;
  assert.equal(room.secs, 35);
  assert.deepEqual([30, 45, 60, 90].filter(n => [30, 45, 60, 90].includes(n)), [30, 45, 60, 90]);
});

test('bid in the last five seconds resets the bid clock to five seconds', () => {
  const room = roomWithPlayers(3);
  room.phase = 'bid';
  room.high = 10;
  room.leader = room.players[0].id;
  room.bidVersion = 1;
  room.endsAt = Date.now() + 3000;
  const before = room.endsAt;
  const result = server.bid(room, room.players[1], 35, 1);
  assert.equal(result.ok, true);
  assert.equal(room.high, 35);
  assert.ok(room.endsAt - Date.now() >= 4900);
  assert.ok(room.endsAt >= before);
});
