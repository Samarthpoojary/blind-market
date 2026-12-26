/* Blind Market card art. Usage:
   el.innerHTML = BlindCards.render('Golden Spoon');
   el.innerHTML = BlindCards.back();
   Only fixed text from this file goes into the SVG. */
(() => {
  const TYPES = {
    ordinary: { c: '#e8b84a', label: 'Ordinary', mark: '+' },
    negative: { c: '#e4604e', label: 'Negative', mark: '−' },
    special:  { c: '#a78bda', label: 'Special',  mark: '★' },
    action:   { c: '#4fb8a8', label: 'Action',   mark: '⚡' }
  };

  // Icons are drawn on a 100 x 100 grid
  const CARDS = {
    goldenspoon: ['Golden Spoon', 'ordinary', '+40', 'Ditch fee 50',
      '<ellipse cx="50" cy="28" rx="18" ry="23"/><path d="M45 50L43 88q7 8 14 0L55 50"/><path d="M42 20q3-7 9-8"/>'],
    silverwatch: ['Silver Watch', 'ordinary', '+30', 'Ditch fee 40',
      '<circle cx="50" cy="58" r="30"/><circle cx="50" cy="20" r="7"/><path d="M50 27v7M50 42v16l12 8"/>'],
    vintagecoin: ['Vintage Coin', 'ordinary', '+20', 'Ditch fee 30',
      '<circle cx="50" cy="50" r="38"/><circle cx="50" cy="50" r="29" stroke-dasharray="3 6"/><path d="M50 32l5 12 13 1-10 9 3 13-11-7-11 7 3-13-10-9 13-1z"/>'],
    diamondring: ['Diamond Ring', 'ordinary', '+60', 'Ditch fee 75',
      '<circle cx="50" cy="65" r="24"/><path d="M36 26l8-12h12l8 12-14 16zM36 26h28M44 14l6 28 6-28"/>'],
    brokenrouter: ['Broken Router', 'negative', '−40', 'Ditch fee 200',
      '<rect x="14" y="54" width="72" height="28" rx="6"/><path d="M26 54L20 22M74 54l8-14-12-8 8-14M28 68h6M42 68h6M52 54l-6 10 10 6-5 12"/>'],
    spoiledmilk: ['Spoiled Milk', 'negative', '−20', 'Ditch fee 120',
      '<path d="M32 36l8-18h20l8 18v50H32zM32 36h36M40 18V10h20v8"/><path d="M40 56l8 8M48 56l-8 8M54 56l8 8M62 56l-8 8M42 77q8-7 16 0"/>'],
    debtnotice: ['Debt Notice', 'negative', '−60', 'Ditch fee 250',
      '<path d="M24 10h40l14 14v66H24zM64 10v14h14M34 34h24M34 46h32"/><circle cx="51" cy="68" r="14"/><path d="M51 60v10M51 76v1"/>'],
    doubledown: ['Double Down', 'special', '×2', 'Best positive card',
      '<rect x="18" y="24" width="40" height="56" rx="6"/><path d="M42 24v-6h40v56H58M28 62l10-12 10 12M28 48l10-12 10 12"/>'],
    mirrorflip: ['Mirror Flip', 'special', '− → +', 'Worst negative card',
      '<path d="M50 10v80" stroke-dasharray="6 6"/><path d="M40 26L12 74h28zM60 26l28 48H60zM20 62h12M68 62h12M74 56v12"/>'],
    peektoken: ['Peek Token', 'action', 'See 1', "of a rival's cards",
      '<path d="M8 50q42-48 84 0-42 48-84 0z"/><circle cx="50" cy="50" r="13"/><circle cx="50" cy="50" r="3"/>'],
    taxcollector: ['Tax Collector', 'action', '300', 'split from rivals',
      '<path d="M38 28h24l-6 10q28 16 24 38-3 14-30 14T20 76q-4-22 24-38zM40 18l10 10 10-10M50 50v28M58 56q-16-8-16 4t16 8-16 12"/>'],
    blindswap: ['Blind Swap', 'action', 'Swap', '1 card, unseen',
      '<path d="M16 34h62L66 20M84 66H22l12 14M78 34L66 48M22 66l12-14"/>'],
    auctionhijack: ['Auction Hijack', 'action', 'Steal', 'and refund the bid',
      '<path d="M26 40l26-26 18 18-26 26zM52 40l34 34-10 10-34-34M12 88h46M18 78h34"/>'],
    shield: ['Shield', 'action', 'Block', '1 attack or fee',
      '<path d="M50 8l34 13v28q-3 29-34 43-31-14-34-43V21zM34 50l12 12 22-24"/>']
  };

  const ALIASES = { brokenwifirouter: 'brokenrouter', doubledownxhighest: 'doubledown' };
  const key = v => {
    const k = String((v && v.name) || v || '').toLowerCase().replace(/[^a-z]/g, '');
    return ALIASES[k] || k;
  };

  const frame = (colour, label, body) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 280" width="100%" role="img" aria-label="${label}" font-family="system-ui,sans-serif" text-anchor="middle">` +
    `<rect x="2" y="2" width="196" height="276" rx="16" fill="#1f1c14" stroke="${colour}" stroke-width="3"/>` + body + '</svg>';

  const icon = (colour, paths, x, y, s) =>
    `<g transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="${colour}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${paths}</g>`;

  function back() {
    let stripes = '';
    for (let i = 0; i < 6; i++) stripes += `<path d="M${16 + i * 28} 14h28l-4 26q-10 12-20 0z" fill="${i % 2 ? '#2d281b' : '#e8b84a'}"/>`;
    return frame('#e8b84a', 'Hidden card',
      stripes +
      '<text x="100" y="178" font-size="92" font-weight="800" fill="#e8b84a">?</text>' +
      '<text x="100" y="246" font-size="18" font-weight="700" fill="#f4ecd8">Blind Market</text>');
  }

  function render(card) {
    const data = CARDS[key(card)];
    if (!data) return back();
    const [name, type, value, note, paths] = data;
    const t = TYPES[type];
    return frame(t.c, `${name}, ${t.label}, ${value}, ${note}`,
      `<text x="100" y="28" font-size="13" fill="${t.c}">${t.mark} ${t.label}</text>` +
      icon(t.c, paths, 45, 42, 1.1) +
      `<text x="100" y="180" font-size="20" font-weight="700" fill="#f4ecd8">${name}</text>` +
      `<text x="100" y="230" font-size="38" font-weight="800" fill="${t.c}">${value}</text>` +
      `<text x="100" y="258" font-size="14" fill="#c9c0a8">${note}</text>`);
  }

  window.BlindCards = { render, back, names: Object.values(CARDS).map(c => c[0]) };
})();
