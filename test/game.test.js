const test = require('node:test');
const assert = require('node:assert/strict');
const {
  CARD_DEFS, buildDeck, handSize, scorePlayer, createPlayer, addAction, cardCount, cardPointValue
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

test('card definitions no longer contain ditch fees', () => {
  for (const definitions of Object.values(CARD_DEFS)) {
    for (const card of definitions) assert.equal(Object.hasOwn(card, 'ditchFee'), false);
  }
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

test('hand count includes scoring, action, and pending discard cards', () => {
  const p = createPlayer('A');
  p.cards = [{ id: 'score1' }, { id: 'score2' }];
  p.actions = [{ id: 'action1' }];
  assert.equal(cardCount(p), 3);
  p.pendingDiscard = { card: { id: 'action2' } };
  assert.equal(cardCount(p), 4);
});
