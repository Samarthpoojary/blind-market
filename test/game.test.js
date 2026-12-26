const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildDeck, handSize, scorePlayer, createPlayer, addAction,
  ditchCard, chooseLowestAndOpponent, cardPointValue
} = require('../game');

test('deck is rounds-sized and has the specified category bands', () => {
  for (const rounds of [15, 21, 30, 40]) {
    const deck = buildDeck(rounds);
    assert.equal(deck.length, rounds);
    const counts = Object.groupBy(deck, c => c.category);
    assert.ok(counts.ordinary.length >= Math.floor(rounds * .40));
  }
});

test('hand size follows 3-6 and 7-12 player bands', () => {
  assert.equal(handSize(3), 5);
  assert.equal(handSize(6), 5);
  assert.equal(handSize(7), 3);
  assert.equal(handSize(12), 3);
});

test('third action waits for a discard choice instead of changing the tray immediately', () => {
  const p = createPlayer('A');
  addAction(p, { title: 'a' });
  addAction(p, { title: 'b' });
  addAction(p, { title: 'c' });
  assert.deepEqual(p.actions.map(c => c.title), ['a', 'b']);
  assert.equal(p.pendingDiscard.card.title, 'c');
});

test('double down and mirror flip calculate once', () => {
  const p = createPlayer('A');
  p.cards = [
    { title: 'Ring', points: 60, category: 'ordinary' },
    { title: 'Router', points: -40, category: 'negative' },
    { title: 'Double', points: 0, category: 'special', power: 'double' },
    { title: 'Mirror', points: 0, category: 'special', power: 'mirror' }
  ];
  assert.equal(cardPointValue(p.cards[2], p.cards), 60);
  assert.equal(cardPointValue(p.cards[3], p.cards), 40);
  assert.equal(scorePlayer(p), 130);
});

test('full hand ditch can pay all cash and burns a victim card', () => {
  const p = createPlayer('A');
  p.cash = 20;
  p.cards = [{ id: '1', title: 'Router', points: -40, ditchFee: 200, category: 'negative' }];
  const q = createPlayer('B');
  q.cards = [{ id: '2', title: 'Coin', points: 20, ditchFee: 30, category: 'ordinary' }];
  const result = ditchCard(p, q, '1', () => 0);
  assert.equal(result.ok, true);
  assert.equal(p.cash, 0);
  assert.equal(p.cards.length, 0);
  assert.equal(q.cards.length, 0);
});

test('full hand auto choice is lowest card and random valid opponent', () => {
  const p = createPlayer('A');
  p.cards = [
    { id: 'a', title: 'High', points: 50, category: 'ordinary' },
    { id: 'b', title: 'Low', points: -20, category: 'negative' }
  ];
  const q = createPlayer('B');
  q.cards = [{ id: 'q', title: 'Coin', points: 20, category: 'ordinary' }];
  assert.deepEqual(chooseLowestAndOpponent(p, [q]), { cardId: 'b', opponentId: q.id });
});
