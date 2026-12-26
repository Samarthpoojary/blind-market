const crypto = require('crypto');

const CARD_DEFS = {
  ordinary: [
    { title: 'Golden Spoon', points: 40, ditchFee: 50, emoji: 'spoon' },
    { title: 'Silver Watch', points: 30, ditchFee: 40, emoji: 'watch' },
    { title: 'Vintage Coin', points: 20, ditchFee: 30, emoji: 'coin' },
    { title: 'Diamond Ring', points: 60, ditchFee: 75, emoji: 'ring' }
  ],
  negative: [
    { title: 'Broken Router', points: -40, ditchFee: 200, emoji: 'router' },
    { title: 'Spoiled Milk', points: -20, ditchFee: 120, emoji: 'milk' },
    { title: 'Debt Notice', points: -60, ditchFee: 250, emoji: 'debt' }
  ],
  special: [
    { title: 'Double Down', points: 0, ditchFee: 100, emoji: 'double', power: 'double' },
    { title: 'Mirror Flip', points: 0, ditchFee: 100, emoji: 'mirror', power: 'mirror' }
  ],
  action: [
    { title: 'Peek Token', ditchFee: 100, emoji: 'peek', action: 'peek' },
    { title: 'Tax Collector', ditchFee: 100, emoji: 'tax', action: 'tax' },
    { title: 'Blind Swap', ditchFee: 100, emoji: 'swap', action: 'swap' },
    { title: 'Auction Hijack', ditchFee: 100, emoji: 'hijack', action: 'hijack' },
    { title: 'Shield', ditchFee: 100, emoji: 'shield', action: 'shield' }
  ]
};

const uid = () => crypto.randomBytes(12).toString('hex');
const token = () => crypto.randomBytes(24).toString('hex');
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

function shuffle(input, random = Math.random) {
  const out = [...input];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function makeCard(def, category) {
  return {
    id: uid(),
    category,
    title: def.title,
    points: def.points ?? 0,
    ditchFee: def.ditchFee,
    emoji: def.emoji,
    power: def.power,
    action: def.action
  };
}

function buildDeck(roundCount, random = Math.random) {
  const ordinaryCount = Math.floor(roundCount * 0.40);
  const negativeCount = Math.floor(roundCount * 0.25);
  const specialCount = Math.floor(roundCount * 0.15);
  const actionCount = Math.floor(roundCount * 0.20);
  const cards = [];
  for (let i = 0; i < ordinaryCount; i++) cards.push(makeCard(CARD_DEFS.ordinary[i % CARD_DEFS.ordinary.length], 'ordinary'));
  for (let i = 0; i < negativeCount; i++) cards.push(makeCard(CARD_DEFS.negative[i % CARD_DEFS.negative.length], 'negative'));
  for (let i = 0; i < specialCount; i++) cards.push(makeCard(CARD_DEFS.special[i % CARD_DEFS.special.length], 'special'));
  for (let i = 0; i < actionCount; i++) cards.push(makeCard(CARD_DEFS.action[i % CARD_DEFS.action.length], 'action'));
  while (cards.length < roundCount) cards.push(makeCard(CARD_DEFS.ordinary[cards.length % CARD_DEFS.ordinary.length], 'ordinary'));
  return shuffle(cards, random).slice(0, roundCount);
}

function handSize(playerCount) {
  return playerCount >= 3 && playerCount <= 6 ? 5 : 3;
}

function cardPointValue(card, hand) {
  let points = card.points;
  if (card.power === 'double') {
    const positive = hand.filter(c => c.category !== 'negative' && c.points > 0).map(c => c.points);
    if (positive.length) points = Math.max(...positive);
  }
  if (card.power === 'mirror') {
    const negative = hand.filter(c => c.category === 'negative' && c.points < 0).map(c => c.points);
    if (negative.length) points = Math.abs(Math.min(...negative));
  }
  return points;
}

function scorePlayer(player) {
  let total = 0;
  for (const card of player.cards) total += cardPointValue(card, player.cards);
  total += Math.floor(player.cash / 100);
  return total;
}

function createPlayer(name, socketId = null, color = 0, bot = false) {
  return { id: uid(), token: token(), name: String(name).slice(0, 14), socketId, color, bot, cash: 1000, cards: [], actions: [], shield: false, fullAt: null, removed: false };
}

function addAction(player, card) {
  if (player.actions.length < 2) {
    player.actions.push(card);
    return { pending: false };
  }
  player.pendingDiscard = {
    card,
    choices: [...player.actions.map(c => c.id), card.id],
    endsAt: Date.now() + 10000
  };
  return { pending: true };
}

function ditchCard(player, opponent, cardId, random = Math.random) {
  const cardIndex = player.cards.findIndex(card => card.id === cardId);
  if (cardIndex < 0) return { ok: false };
  const card = player.cards[cardIndex];
  let fee = card.ditchFee;
  if (player.shield) {
    player.shield = false;
    fee = 0;
  }
  player.cash = Math.max(0, player.cash - (fee === 0 ? 0 : fee));
  player.cards.splice(cardIndex, 1);

  if (opponent && opponent.cards.length) {
    const victimIndex = Math.floor(random() * opponent.cards.length);
    opponent.cards.splice(victimIndex, 1);
  } else {
    player.cards.splice(cardIndex, 1);
  }
  return { ok: true, fee };
}

function chooseLowestAndOpponent(player, opponentCandidates) {
  if (!player.cards.length) return null;
  const lowest = [...player.cards].sort((a, b) => cardPointValue(a, player.cards) - cardPointValue(b, player.cards))[0];
  const opponent = opponentCandidates.find(p => p.cards.length);
  return opponent ? { cardId: lowest.id, opponentId: opponent.id } : { cardId: lowest.id, opponentId: null };
}

module.exports = {
  CARD_DEFS, uid, token, clamp, shuffle, buildDeck, handSize, cardPointValue, scorePlayer,
  createPlayer, addAction, ditchCard, chooseLowestAndOpponent
};
