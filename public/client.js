const socket = io();
const $ = id => document.getElementById(id);

let state = null;
let muted = false;
let selectedColour = 42;
let selectedCard = null;
let selectedTarget = null;
let toastTimer = null;
let micStream = null;
let audioContext = null;
const peers = new Map();
const meters = new Map();
const talking = new Set();

const COLOURS = [42, 15, 170, 205, 260, 330, 100, 30, 190, 75, 355, 220];

function buildColourPalette() {
  const palette = $('colourPalette');
  COLOURS.forEach((hue, index) => {
    const button = el('button', 'colour-swatch');
    button.type = 'button';
    button.style.setProperty('--swatch', hue);
    button.setAttribute('aria-label', `Player colour ${index + 1}`);
    if (hue === selectedColour) button.classList.add('selected');
    button.onclick = () => {
      selectedColour = hue;
      palette.querySelectorAll('.colour-swatch').forEach(swatch => swatch.classList.remove('selected'));
      button.classList.add('selected');
      toast(`Colour ${index + 1} selected`);
    };
    palette.appendChild(button);
  });
}
buildColourPalette();

function text(el, value) { el.textContent = value ?? ''; return el; }
function el(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}
function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

function toast(message) {
  text($('toast'), message);
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3200);
}

function saveSeat(code, token) {
  try { localStorage.setItem('blind-market-seat', JSON.stringify({ code, token })); } catch {}
}
function readSeat() {
  try { return JSON.parse(localStorage.getItem('blind-market-seat') || 'null'); } catch { return null; }
}
function clearSeat() {
  try { localStorage.removeItem('blind-market-seat'); } catch {}
}

function beep(frequency = 600, duration = 0.08, type = 'sine') {
  if (muted) return;
  audioContext ??= new (window.AudioContext || window.webkitAudioContext)();
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.08, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
  oscillator.connect(gain).connect(audioContext.destination);
  oscillator.start();
  oscillator.stop(audioContext.currentTime + duration);
}

function cardArtwork(card) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 80 80');
  svg.setAttribute('aria-hidden', 'true');
  const add = (tag, attrs) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
    svg.appendChild(node);
  };
  if (card.category === 'negative') {
    add('path', { d: 'M20 20h40v38H20zM26 26h28M28 52l24-24M52 52L28 28' });
  } else if (card.category === 'special') {
    add('path', { d: 'M40 12l8 20 20 8-20 8-8 20-8-20-20-8 20-8z' });
  } else if (card.category === 'action') {
    add('circle', { cx: '40', cy: '40', r: '24' });
    add('path', { d: 'M40 25v30M25 40h30' });
  } else {
    add('circle', { cx: '40', cy: '40', r: '24' });
    add('circle', { cx: '40', cy: '40', r: '10' });
  }
  return svg;
}

function cardFace(card, selectable = false) {
  const node = el('button', `playing-card ${card.category}`);
  node.type = 'button';
  node.disabled = !selectable;
  node.innerHTML = window.BlindCards ? window.BlindCards.render(card.title) : '';
  return node;
}

function hiddenCardFace() {
  const node = el('button', 'playing-card ordinary');
  node.type = 'button';
  node.disabled = true;
  node.innerHTML = window.BlindCards ? window.BlindCards.back() : '';
  return node;
}

function playerById(id) {
  return state?.players?.find(player => player.id === id);
}

function renderSeats() {
  const host = $('seats');
  clear(host);
  if (!state) return;
  state.players.forEach(player => {
    const seat = el('div', `seat${player.id === state.leader ? ' leader' : ''}${player.off ? ' off' : ''}${talking.has(player.id) ? ' speaking' : ''}`);
    seat.style.setProperty('--seat', `hsl(${player.color} 55% 52%)`);
    const token = el('div', 'seat-token', player.name.slice(0, 1).toUpperCase());
    seat.appendChild(token);
    const name = el('span', 'seat-name', player.name + (player.id === state.host ? ' *' : ''));
    seat.appendChild(name);
    seat.appendChild(el('span', 'seat-cash', state.phase === 'lobby' ? (player.ready ? 'ready' : 'not ready') : `${player.cash}c`));
    host.appendChild(seat);
  });
}

function renderLobby() {
  const area = $('tableArea');
  clear(area);
  const lobby = el('div', 'lobby');
  const card = el('div', 'lobby-card');
  card.appendChild(el('h3', '', `Table ${state.code}`));
  const invite = el('button', 'secondary', 'Copy invite link');
  invite.onclick = async () => {
    const url = `${location.origin}/?room=${state.code}`;
    try { await navigator.clipboard.writeText(url); toast('Invite copied'); } catch { toast(url); }
  };
  card.appendChild(invite);
  lobby.appendChild(card);

  const players = el('div', 'lobby-card');
  players.appendChild(el('h3', '', 'Players'));
  state.players.forEach(player => {
    const row = el('div', 'player-row');
    row.style.setProperty('--dot', `hsl(${player.color} 55% 52%)`);
    row.appendChild(el('div', 'player-dot', player.name.slice(0, 1).toUpperCase()));
    row.appendChild(el('div', '', player.name));
    row.appendChild(el('span', player.ready ? 'ready' : 'not-ready', player.ready ? 'Ready' : 'Not ready'));
    if (state.host === state.you && player.id !== state.you) {
      const remove = el('button', 'secondary', 'Remove');
      remove.onclick = () => {
        if (confirm(`Remove ${player.name} from the table?`)) {
          socket.emit('remove', { playerId: player.id });
          toast(`${player.name} was removed`);
        }
      };
      row.appendChild(remove);
    }
    players.appendChild(row);
  });
  lobby.appendChild(players);

  const controls = el('div', 'lobby-card');
  if (state.host === state.you) {
    const settings = el('div', 'settings');
    const maxLabel = el('label', '', 'Player limit');
    const max = el('select');
    [3, 4, 5, 6, 7, 8, 9, 10, 11, 12].forEach(n => {
      const option = document.createElement('option');
      option.value = n;
      option.textContent = n;
      if (n === state.max) option.selected = true;
      max.appendChild(option);
    });
    maxLabel.appendChild(max);
    settings.appendChild(maxLabel);

    const timerLabel = el('label', '', 'Bid timer');
    const timer = el('select');
    [35, 30, 45, 60, 90].forEach(n => {
      const option = document.createElement('option');
      option.value = n;
      option.textContent = `${n}s`;
      if (n === state.secs) option.selected = true;
      timer.appendChild(option);
    });
    timerLabel.appendChild(timer);
    settings.appendChild(timerLabel);
    max.onchange = () => {
      socket.emit('settings', { max: Number(max.value) });
      toast(`Player limit set to ${max.value}`);
    };
    timer.onchange = () => {
      socket.emit('settings', { secs: Number(timer.value) });
      toast(`Bid timer set to ${timer.value} seconds`);
    };
    controls.appendChild(settings);

    const start = el('button', 'primary', 'Start match');
    const seated = state.players.filter(p => p.bot || !p.off).length;
    const readyCount = state.players.filter(p => p.bot || (!p.off && p.ready)).length;
    const allReady = seated >= 3 && readyCount === seated;
    start.disabled = !allReady;
    start.onclick = () => {
      if (seated < 3) {
        toast(`Start unavailable: ${seated}/3 players seated`);
        return;
      }
      if (!allReady) {
        toast(`Waiting for ready players (${readyCount}/${seated})`);
        return;
      }
      socket.emit('start', {}, result => {
        if (result?.ok) toast('Match starting');
        else toast(result?.error || 'Match could not start');
      });
    };
    controls.appendChild(start);
    controls.appendChild(el('p', 'readiness-note', `${readyCount}/${seated} players ready`));
  } else {
    controls.appendChild(el('p', '', 'The host is setting the table.'));
  }
  const myPlayer = state.players.find(player => player.id === state.you);
  const ready = el('button', 'secondary', myPlayer?.ready ? 'Cancel ready' : 'Ready up');
  ready.onclick = () => {
    socket.emit('ready');
    toast(myPlayer?.ready ? 'You are no longer ready' : 'You are ready');
  };
  controls.appendChild(ready);
  lobby.appendChild(controls);
  area.appendChild(lobby);
}

function renderHeader() {
  const header = $('matchHeader');
  clear(header);
  const left = el('div');
  left.appendChild(el('h2', '', state.phase === 'lobby' ? `Table ${state.code}` : `Round ${state.round}/${state.rounds}`));
  left.appendChild(el('small', '', state.phase === 'lobby' ? 'Waiting room' : state.phase === 'bid' ? 'Bid is live' : state.phase === 'action' ? 'Play action cards' : state.phase === 'full' ? 'Choose a ditch card' : 'Lot resolved'));
  const right = el('div', 'timer');
  const secs = state.timerEndsAt ? Math.max(0, Math.ceil((state.timerEndsAt - Date.now()) / 1000)) : 0;
  right.appendChild(document.createTextNode(`${secs}s`));
  right.appendChild(el('span', '', 'left'));
  header.appendChild(left);
  header.appendChild(right);
  if (state.phase === 'lobby') return;
  const me = playerById(state.you);
  const leader = playerById(state.leader);
  const banner = el('div', 'banner');
  banner.appendChild(el('div', '', ''));
  const leaderName = el('strong', '', leader ? leader.name : 'No bid yet');
  banner.firstChild.appendChild(el('small', '', 'Leader'));
  banner.firstChild.appendChild(leaderName);
  banner.appendChild(el('div', 'bid-total', `${state.high}c`));
  $('tableArea').prepend(banner);
}

function renderAuction() {
  const area = $('tableArea');
  clear(area);
  const me = playerById(state.you);
  if (state.pendingDiscard) {
    const discard = el('div', 'lobby-card');
    discard.appendChild(el('h3', '', 'Choose one action to discard'));
    const seconds = Math.max(0, Math.ceil((state.pendingDiscard.endsAt - Date.now()) / 1000));
    discard.appendChild(el('p', '', `Auto-discard after ${seconds}s`));
    state.actions.concat([state.pendingDiscard.card]).forEach(card => {
      const button = el('button', 'action-chip');
      button.appendChild(el('strong', '', card.title));
      button.onclick = () => socket.emit('discard-action', { cardId: card.id }, result => {
        if (result?.ok) toast(`${card.title} discarded`);
        else toast(result?.error || 'Discard not accepted');
      });
      discard.appendChild(button);
    });
    area.appendChild(discard);
  }
  const banner = el('div', 'banner');
  const left = el('div');
  left.appendChild(el('small', '', 'Leader'));
  left.appendChild(el('strong', '', playerById(state.leader)?.name || 'No bid yet'));
  banner.appendChild(left);
  banner.appendChild(el('div', 'bid-total', `${state.high}c`));
  area.appendChild(banner);

  if (state.phase === 'bid') {
    const mystery = el('div', 'auction-card');
    if (!state.auctionCardVisible) {
      const node = hiddenCardFace();
      mystery.appendChild(node);
      if (state.peeker === state.you) {
        const peek = el('button', 'peek-button', 'Reveal my peek');
        peek.onclick = () => socket.emit('peek', {}, cardSeen => {
          if (cardSeen) showReveal(cardSeen, 'Your private peek');
        });
        mystery.appendChild(peek);
      }
    } else {
      mystery.appendChild(cardFace(state.auctionCardVisible));
    }
    area.appendChild(mystery);

    const bidGrid = el('div', 'bid-grid');
    [10, 25, 50, 100].forEach(amount => {
      const button = el('button', '', `+${amount}`);
      button.disabled = state.leader === state.you || state.high + amount > me.cash;
      button.onclick = () => {
        beep(520, .05);
        const bidVersion = state.bidVersion;
        const total = state.high + amount;
        socket.emit('bid', { total, inc: amount, bidVersion }, result => {
          if (result?.ok) toast(`Bid ${total} coins`);
          else toast(result?.error || 'Bid not accepted');
        });
      };
      bidGrid.appendChild(button);
    });
    area.appendChild(bidGrid);
  }

  if (state.phase === 'action') {
    const copy = el('div', 'lobby-card');
    copy.appendChild(el('h3', '', 'Action window'));
    copy.appendChild(el('p', '', 'Use a card before bidding begins.'));
    area.appendChild(copy);
  }

  if (state.phase === 'full' && state.fullSwap) {
    const copy = el('div', 'lobby-card');
    copy.appendChild(el('h3', '', 'Your hand is full'));
    copy.appendChild(el('p', '', 'Pick one card to ditch, then choose an opponent.'));
    area.appendChild(copy);
  }

  if (state.phase === 'result') {
    const copy = el('div', 'lobby-card');
    copy.appendChild(el('h3', '', state.result?.winner ? `Sold for ${state.result.price}c` : 'Unsold'));
    copy.appendChild(el('p', '', state.result?.winner ? `${playerById(state.result.winner)?.name} won the lot` : 'The card was burned'));
    area.appendChild(copy);
  }

  renderActions(area);
  renderHand(area);
}

function renderActions(area) {
  if (!state.actions?.length) return;
  const section = el('div', 'hand-section');
  section.appendChild(el('h3', '', 'Action tray'));
  const tray = el('div', 'action-tray');
  state.actions.forEach(card => {
    const button = el('button', 'action-chip');
    button.appendChild(el('strong', '', card.title));
    button.appendChild(el('small', '', card.action === 'peek' || card.action === 'swap' ? 'Choose target' : 'Use once'));
    button.onclick = () => {
      if (card.action === 'peek' || card.action === 'swap') {
        const target = state.players.find(p => p.id !== state.you && p.count > 0);
        if (!target) return toast('No valid target');
        socket.emit('action', { actionId: card.id, targetId: target.id }, ok => toast(ok ? `${card.title} used` : 'That action could not be used'));
      } else {
        socket.emit('action', { actionId: card.id }, ok => toast(ok ? `${card.title} used` : 'That action could not be used'));
      }
    };
    tray.appendChild(button);
  });
  section.appendChild(tray);
  area.appendChild(section);
}

function renderHand(area) {
  const me = playerById(state.you);
  const section = el('div', 'hand-section');
  const head = el('div', 'hand-section-head');
  head.appendChild(el('h3', '', 'Your hand'));
  head.appendChild(el('span', '', `${state.hand.length}/${state.handLimit} · ${state.score} pts · ${me?.cash ?? 0}c`));
  section.appendChild(head);
  const hand = el('div', 'hand');
  state.hand.forEach(card => {
    const face = cardFace(card, state.phase === 'full' && state.fullSwap?.winner === state.you);
    if (card.id === selectedCard) face.classList.add('selected');
    face.onclick = () => {
      selectedCard = card.id;
      render();
    };
    hand.appendChild(face);
  });
  section.appendChild(hand);

  if (state.phase === 'full' && state.fullSwap?.winner === state.you) {
    const targets = el('div', 'bid-grid');
    state.players.filter(p => p.id !== state.you && p.count > 0).forEach(player => {
      const button = el('button', '', player.name);
      if (selectedTarget === player.id) button.classList.add('selected');
      button.onclick = () => {
        selectedTarget = player.id;
        render();
      };
      targets.appendChild(button);
    });
    section.appendChild(targets);
    const confirm = el('button', 'primary', 'Confirm ditch');
    confirm.disabled = !selectedCard || !selectedTarget;
    confirm.onclick = () => socket.emit('full-choice', { cardId: selectedCard, targetId: selectedTarget });
    section.appendChild(confirm);
  }
  area.appendChild(section);
}

function renderResults() {
  const area = $('tableArea');
  clear(area);
  const title = el('h1', '', `${state.players[0]?.name} wins`);
  area.appendChild(title);
  state.players.forEach((player, index) => {
    const card = el('div', 'lobby-card');
    card.appendChild(el('h3', '', `${index + 1}. ${player.name} · ${player.score ?? 0} pts · ${player.cash}c`));
    const hand = el('div', 'hand');
    (player.cards || []).forEach(scoringCard => hand.appendChild(cardFace(scoringCard)));
    card.appendChild(hand);
    area.appendChild(card);
  });
  if (state.host === state.you) {
    const again = el('button', 'primary', 'Play again');
    again.onclick = () => socket.emit('again');
    area.appendChild(again);
  }
}

function render() {
  if (!state) return;
  $('homeScreen').hidden = true;
  $('gameScreen').hidden = false;
  $('leaveButton').hidden = false;
  $('chatPanel').hidden = true;
  $('bottomBar').hidden = false;
  renderSeats();
  if (state.phase === 'lobby') {
    clear($('matchHeader'));
    renderLobby();
  } else if (state.phase === 'end') {
    clear($('matchHeader'));
    renderResults();
  } else {
    clear($('tableArea'));
    renderHeader();
    renderAuction();
  }
}

function showReveal(card, heading) {
  const overlay = $('revealOverlay');
  clear(overlay);
  overlay.appendChild(el('h2', '', heading));
  const face = cardFace(card);
  overlay.appendChild(face);
  overlay.appendChild(el('p', '', 'Tap to close'));
  overlay.hidden = false;
  beep(card.points < 0 ? 110 : 700, .3, card.points < 0 ? 'sawtooth' : 'triangle');
}

socket.on('state', nextState => {
  const oldRound = state?.round;
  state = nextState;
  if (oldRound !== state.round) {
    selectedCard = null;
    selectedTarget = null;
  }
  render();
  if (state.timerEndsAt) {
    clearInterval(render.timerLoop);
    render.timerLoop = setInterval(() => {
      if (!state) return;
      const timer = document.querySelector('.timer');
      if (timer) {
        const secs = Math.max(0, Math.ceil((state.timerEndsAt - Date.now()) / 1000));
        timer.childNodes[0].textContent = `${secs}s`;
      }
    }, 250);
  }
});

socket.on('joined', data => saveSeat(data.code, data.token));
socket.on('chat', message => {
  const line = el('div', '', `${message.from}: ${message.text}`);
  $('chatLog').appendChild(line);
  $('chatLog').scrollTop = $('chatLog').scrollHeight;
});
socket.on('secret-card', card => showReveal(card, 'Private peek'));
socket.on('removed', () => {
  clearSeat();
  toast('The host removed you from this table.');
  setTimeout(() => location.href = '/', 900);
});
socket.on('token-taken', () => toast('A newer tab took this seat.'));

socket.on('connect', () => {
  const seat = readSeat();
  if (seat?.code && seat?.token) {
    socket.emit('rejoin', seat, result => {
      if (result === 'closed') {
        clearSeat();
        toast('This table has closed.');
      } else if (result === 'removed') {
        clearSeat();
        toast('You can no longer rejoin this table.');
      }
    });
  }
});

$('createButton').onclick = () => {
  const name = $('nameInput').value.trim();
  if (!name) return toast('Enter a name first');
  toast('Creating room');
  socket.emit('create', { name, color: selectedColour });
};
$('joinButton').onclick = () => {
  const name = $('nameInput').value.trim();
  const code = $('codeInput').value.trim();
  if (!name || code.length !== 4) return toast('Enter a name and 4-letter code');
  toast('Joining table');
  socket.emit('join', { name, code, color: selectedColour }, error => { if (error) toast(error); });
};
$('botButton').onclick = () => {
  const name = $('nameInput').value.trim() || 'You';
  socket.emit('create', { name, color: selectedColour, demo: true });
};

$('leaveButton').onclick = () => {
  if (confirm('Leave this table?')) {
    socket.emit('leave', { explicit: true }, () => {
      clearSeat();
      location.href = '/';
    });
  }
};
$('chatButton').onclick = () => { $('chatPanel').hidden = !$('chatPanel').hidden; };
$('chatClose').onclick = () => { $('chatPanel').hidden = true; };
$('chatForm').onsubmit = event => {
  event.preventDefault();
  const textValue = $('chatInput').value.trim();
  if (!textValue) return;
  socket.emit('chat', { text: textValue }, error => { if (error) toast(error); });
  $('chatInput').value = '';
};

$('rulesButton').onclick = () => $('rulesDialog').showModal();
$('howButton').onclick = () => $('rulesDialog').showModal();
$('rulesClose').onclick = () => $('rulesDialog').close();
$('revealOverlay').onclick = () => { $('revealOverlay').hidden = true; };

$('soundButton').onclick = () => {
  muted = !muted;
  $('soundButton').setAttribute('aria-label', muted ? 'Turn sound on' : 'Turn sound off');
  $('soundIcon').querySelectorAll('path').forEach(path => path.style.opacity = muted ? '.35' : '1');
  if (!muted) beep();
};

window.addEventListener('beforeunload', event => {
  if (readSeat()) {
    socket.emit('leave');
    event.preventDefault();
    event.returnValue = '';
  }
});

// Voice requires HTTPS and asks for the microphone only after this button is pressed.
async function createPeer(id) {
  if (peers.has(id)) return peers.get(id);
  const peer = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
  peers.set(id, peer);
  if (micStream) micStream.getTracks().forEach(track => peer.addTrack(track, micStream));
  peer.onicecandidate = event => {
    if (event.candidate) socket.emit('rtc', { to: id, ice: event.candidate });
  };
  peer.ontrack = event => {
    const audio = document.createElement('audio');
    audio.autoplay = true;
    audio.srcObject = event.streams[0];
    $('audioPeers').appendChild(audio);
  };
  return peer;
}

$('micButton').onclick = async () => {
  if (micStream) {
    const track = micStream.getAudioTracks()[0];
    track.enabled = !track.enabled;
    $('micButton').textContent = track.enabled ? 'Mute' : 'Unmute';
    return;
  }
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true } });
    $('micButton').textContent = 'Mute';
    socket.emit('voice-join');
    audioContext ??= new (window.AudioContext || window.webkitAudioContext)();
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 256;
    audioContext.createMediaStreamSource(micStream).connect(analyser);
    meters.set(state?.you, analyser);
  } catch {
    toast('Microphone blocked. Use HTTPS and allow access.');
  }
};

socket.on('voice-new', async id => {
  if (!micStream) return;
  const peer = await createPeer(id);
  const offer = await peer.createOffer();
  await peer.setLocalDescription(offer);
  socket.emit('rtc', { to: id, sdp: peer.localDescription });
});

socket.on('rtc', async message => {
  if (!micStream) return;
  const peer = await createPeer(message.from);
  try {
    if (message.sdp) {
      await peer.setRemoteDescription(message.sdp);
      if (message.sdp.type === 'offer') {
        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);
        socket.emit('rtc', { to: message.from, sdp: peer.localDescription });
      }
    } else if (message.ice) {
      await peer.addIceCandidate(message.ice);
    }
  } catch {}
});

setInterval(() => {
  for (const [id, analyser] of meters) {
    const values = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(values);
    const level = values.reduce((sum, value) => sum + value, 0) / values.length;
    if (level > 18) talking.add(id);
    else talking.delete(id);
  }
  if (state?.phase !== 'lobby') renderSeats();
}, 180);

const params = new URLSearchParams(location.search);
if (params.get('room')) $('codeInput').value = params.get('room').slice(0, 4).toUpperCase();
