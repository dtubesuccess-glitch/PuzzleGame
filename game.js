'use strict';
// ================================================================
//  LUDO KING – Complete Game Engine
//  Supports 2–4 players, canvas board, all standard Ludo rules
// ================================================================

// ── BOARD CONSTANTS ─────────────────────────────────────────────
const CELL   = 36;          // 540/15 px per cell
const SZ     = 540;
const RADIUS = CELL * 0.36; // token radius

// 52-cell main path [row, col] clockwise (Red enters at index 0)
const MAIN_PATH = [
  [13,6],[12,6],[11,6],[10,6],[9,6],
  [8,5],[8,4],[8,3],[8,2],[8,1],[8,0],
  [7,0],
  [6,0],[6,1],[6,2],[6,3],[6,4],[6,5],
  [5,6],[4,6],[3,6],[2,6],[1,6],[0,6],
  [0,7],
  [0,8],[1,8],[2,8],[3,8],[4,8],[5,8],
  [6,9],[6,10],[6,11],[6,12],[6,13],[6,14],
  [7,14],
  [8,14],[8,13],[8,12],[8,11],[8,10],[8,9],
  [9,8],[10,8],[11,8],[12,8],[13,8],[14,8],
  [14,7],
  [14,6]
];

// 6-cell home stretch per player [row,col] toward center
const HOME_STRETCH = [
  [[13,7],[12,7],[11,7],[10,7],[9,7],[8,7]], // Red   (up col 7)
  [[7,1],[7,2],[7,3],[7,4],[7,5],[7,6]],     // Green (right row 7)
  [[1,7],[2,7],[3,7],[4,7],[5,7],[6,7]],     // Yellow(down col 7)
  [[7,13],[7,12],[7,11],[7,10],[7,9],[7,8]]  // Blue  (left row 7)
];

const CENTER = [7,7];
const PLAYER_START  = [0, 13, 26, 39];   // entry step on MAIN_PATH
const HOME_SPAWN = [
  [[10,1],[10,3],[12,1],[12,3]],  // Red   bottom-left quadrant
  [[1,1],[1,3],[3,1],[3,3]],      // Green top-left
  [[1,10],[1,12],[3,10],[3,12]],  // Yellow top-right
  [[10,10],[10,12],[12,10],[12,12]]// Blue  bottom-right
];

// Cells marked safe (no capture) – absolute path indices
const SAFE_STEPS = new Set([0,8,13,21,26,34,39,47]);

// Home quadrant bounding boxes [r1,c1,r2,c2]
const HOME_QUAD = [
  [9,0,14,5],  // Red
  [0,0,5,5],   // Green
  [0,9,5,14],  // Yellow
  [9,9,14,14]  // Blue
];

// Colours
const COLORS  = ['#e53935','#43a047','#f9a825','#1e88e5'];
const LCOLORS = ['rgba(229,57,53,.22)','rgba(67,160,71,.22)','rgba(249,168,37,.22)','rgba(30,136,229,.22)'];
const NAMES_D = ['Red','Green','Yellow','Blue'];
const EMOJIS  = ['🔴','🟢','🟡','🔵'];
const DICE_FACES = ['⚀','⚁','⚂','⚃','⚄','⚅'];

// ── STATE ────────────────────────────────────────────────────────
let G      = {};
let canvas = null;
let ctx    = null;
let tokLayer = null;
let soundOn = true;

// ── STARTUP ──────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  bindSetupUI();
  renderPlayerRows(2);
});

function bindSetupUI() {
  document.querySelectorAll('.count-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.count-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      renderPlayerRows(+btn.dataset.n);
    });
  });
  document.getElementById('start-btn').addEventListener('click', startGame);
  document.getElementById('btn-menu').addEventListener('click', () => showOverlay('overlay-menu'));
  document.getElementById('btn-sound').addEventListener('click', toggleSound);
  document.getElementById('btn-resume').addEventListener('click', () => hideOverlay('overlay-menu'));
  document.getElementById('btn-restart').addEventListener('click', restartGame);
  document.getElementById('btn-exit').addEventListener('click', exitToMenu);
  document.getElementById('btn-play-again').addEventListener('click', restartGame);
  document.getElementById('btn-win-exit').addEventListener('click', exitToMenu);
  document.getElementById('dice-box').addEventListener('click', onDiceClick);
}

function renderPlayerRows(n) {
  const c = document.getElementById('player-rows');
  c.innerHTML = '';
  for (let i = 0; i < n; i++) {
    c.innerHTML += `<div class="player-row">
      <div class="pdot" style="background:${COLORS[i]}"></div>
      <input id="pname${i}" type="text" placeholder="${NAMES_D[i]} Player" maxlength="14"/>
      <span class="pemoji">${EMOJIS[i]}</span>
    </div>`;
  }
}

// ── START GAME ───────────────────────────────────────────────────
function startGame() {
  const n = +document.querySelector('.count-btn.active').dataset.n;
  const names = Array.from({length:n},(_,i)=>document.getElementById('pname'+i)?.value.trim()||NAMES_D[i]);
  const opts = {
    extraTurn: document.getElementById('opt-extra-turn').checked,
    capture:   document.getElementById('opt-capture').checked,
    safe:      document.getElementById('opt-safe').checked,
    sound:     document.getElementById('opt-sound').checked
  };
  soundOn = opts.sound;
  initState(n, names, opts);
  showScreen('screen-game');
  canvas   = document.getElementById('board');
  ctx      = canvas.getContext('2d');
  tokLayer = document.getElementById('token-layer');
  drawBoard();
  updateAll();
}

function initState(n, names, opts) {
  G = {
    n, opts,
    cur: 0,           // current player index
    phase: 'roll',    // 'roll' | 'move'
    dice: 0,
    sixes: 0,
    validMoves: [],
    rankings: [],
    players: Array.from({length:n},(_,i)=>({
      id: i, name: names[i], color: COLORS[i],
      tokens: Array.from({length:4},()=>({dist:-1,done:false})),
      doneCount: 0, rank: 0
    }))
  };
}

// ── GAME LOGIC ───────────────────────────────────────────────────
function onDiceClick() {
  if (G.phase !== 'roll') return;
  rollDice();
}

function rollDice() {
  if (G.phase !== 'roll') return;
  G.dice = Math.floor(Math.random()*6)+1;
  animateDice(G.dice);
  playSound('roll');

  if (G.dice === 6) G.sixes++; else G.sixes = 0;

  // 3 consecutive sixes: forfeit turn
  if (G.sixes >= 3) {
    G.sixes = 0;
    setDiceInfo(`3 sixes! Turn forfeited.`);
    setTimeout(nextTurn, 1200);
    return;
  }

  const moves = getValidMoves(G.cur, G.dice);
  if (moves.length === 0) {
    setDiceInfo(`No valid moves – skip`);
    setTimeout(nextTurn, 1000);
    return;
  }
  if (moves.length === 1) {
    G.phase = 'move';
    G.validMoves = moves;
    highlightTokens(moves);
    autoMoveIfSingle(moves);
  } else {
    G.phase = 'move';
    G.validMoves = moves;
    highlightTokens(moves);
    setMoveHint('Choose a token to move');
  }
}

function autoMoveIfSingle(moves) {
  // Only 1 selectable token on board – but still wait for click unless it's the only option with 1 token
  const onBoard = moves.filter(ti => G.players[G.cur].tokens[ti].dist >= 0);
  if (moves.length === 1) {
    setTimeout(() => doMove(G.cur, moves[0]), 600);
  } else {
    setMoveHint('Choose a token to move');
  }
}

function onTokenClick(pIdx, tIdx) {
  if (G.phase !== 'move') return;
  if (pIdx !== G.cur) return;
  if (!G.validMoves.includes(tIdx)) return;
  doMove(pIdx, tIdx);
}

function doMove(pIdx, tIdx) {
  const p   = G.players[pIdx];
  const tok = p.tokens[tIdx];
  clearHighlights();

  if (tok.dist === -1) {
    // Enter board
    tok.dist = 0;
    playSound('move');
  } else {
    tok.dist += G.dice;
    playSound('move');
  }

  // Check win
  if (tok.dist >= 58) {
    tok.dist = 58;
    tok.done = true;
    p.doneCount++;
    if (p.doneCount === 4 && p.rank === 0) {
      p.rank = G.rankings.length + 1;
      G.rankings.push(pIdx);
    }
    playSound('win');
    updateAll();
    if (checkGameOver()) return;
    afterMove(true);
    return;
  }

  // Capture check
  if (G.opts.capture && tok.dist < 52) {
    const [tr, tc] = getGridPos(pIdx, tok.dist);
    const safe = isSafeCell(pIdx, tok.dist);
    if (!safe || !G.opts.safe) {
      captureAt(pIdx, tr, tc);
    }
  }

  updateAll();
  afterMove(false);
}

function afterMove(tokenFinished) {
  G.phase = 'roll';
  const grantExtra = tokenFinished || (G.opts.extraTurn && G.dice === 6);
  if (grantExtra) {
    setDiceInfo(`${G.players[G.cur].name} rolls again!`);
    if (!tokenFinished) G.sixes = 0;
  } else {
    nextTurn();
  }
}

function nextTurn() {
  G.phase = 'roll';
  G.sixes = 0;
  do {
    G.cur = (G.cur + 1) % G.n;
  } while (G.players[G.cur].doneCount === 4 && G.rankings.length < G.n);
  updateAll();
  setDiceInfo('Tap dice to roll');
  setMoveHint('');
}

function captureAt(byPlayer, row, col) {
  for (let p = 0; p < G.n; p++) {
    if (p === byPlayer) continue;
    for (let t = 0; t < 4; t++) {
      const tok = G.players[p].tokens[t];
      if (tok.done || tok.dist < 0 || tok.dist >= 52) continue;
      const [r,c] = getGridPos(p, tok.dist);
      if (r === row && c === col) {
        tok.dist = -1; // send home
        playSound('capture');
      }
    }
  }
}

function getValidMoves(pIdx, dice) {
  const p = G.players[pIdx];
  const valid = [];
  for (let t = 0; t < 4; t++) {
    const tok = p.tokens[t];
    if (tok.done) continue;
    if (tok.dist === -1) {
      if (dice === 6) valid.push(t);
    } else {
      const nd = tok.dist + dice;
      if (nd <= 58) valid.push(t);
    }
  }
  return valid;
}

function checkGameOver() {
  const active = G.players.filter(p => p.doneCount < 4);
  if (active.length <= 1) {
    // Last player gets last rank
    active.forEach(p => { p.rank = G.rankings.length+1; G.rankings.push(p.id); });
    setTimeout(showWinScreen, 600);
    return true;
  }
  return false;
}

// ── GRID POSITIONS ───────────────────────────────────────────────
function getGridPos(pIdx, dist) {
  if (dist < 0)  return HOME_SPAWN[pIdx][0];
  if (dist >= 58) return CENTER;
  if (dist >= 52) return HOME_STRETCH[pIdx][dist-52];
  return MAIN_PATH[(PLAYER_START[pIdx]+dist) % 52];
}

function isSafeCell(pIdx, dist) {
  if (dist < 0 || dist >= 52) return true;
  const step = (PLAYER_START[pIdx]+dist) % 52;
  return SAFE_STEPS.has(step);
}

// ── CANVAS BOARD DRAWING ─────────────────────────────────────────
function drawBoard() {
  const c = ctx;
  const scale = canvas.clientWidth / SZ;
  c.save();
  c.scale(scale, scale);

  // Background
  c.fillStyle = '#fafafa';
  c.fillRect(0, 0, SZ, SZ);

  // Draw home quadrants
  const quadDefs = [
    {q:HOME_QUAD[0],color:COLORS[0],light:LCOLORS[0]},
    {q:HOME_QUAD[1],color:COLORS[1],light:LCOLORS[1]},
    {q:HOME_QUAD[2],color:COLORS[2],light:LCOLORS[2]},
    {q:HOME_QUAD[3],color:COLORS[3],light:LCOLORS[3]}
  ];
  quadDefs.forEach(({q,color,light}) => {
    const [r1,c1,r2,c2] = q;
    c.fillStyle = color;
    c.fillRect(c1*CELL, r1*CELL, (c2-c1+1)*CELL, (r2-r1+1)*CELL);
    // Inner white box
    const pad = CELL*0.85;
    c.fillStyle = '#fff';
    c.beginPath();
    c.roundRect(c1*CELL+pad*0.5, r1*CELL+pad*0.5, (c2-c1+1)*CELL-pad, (r2-r1+1)*CELL-pad, 12);
    c.fill();
    // Draw 4 token circles inside
    HOME_SPAWN.forEach((spawns,pi) => {
      if (pi !== quadDefs.indexOf({q,color,light})) {/* handled below */}
    });
  });

  // Draw home base circles for each player
  for (let pi = 0; pi < 4; pi++) {
    HOME_SPAWN[pi].forEach(([r,col]) => {
      const cx = col*CELL + CELL/2;
      const cy = r*CELL + CELL/2;
      c.beginPath();
      c.arc(cx, cy, CELL*0.38, 0, Math.PI*2);
      c.fillStyle = COLORS[pi];
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.6)';
      c.lineWidth = 2;
      c.stroke();
    });
  }

  // Draw cross cells (white path)
  drawCrossPath(c);

  // Draw colored home stretches
  for (let pi = 0; pi < 4; pi++) {
    HOME_STRETCH[pi].forEach(([r,col]) => {
      c.fillStyle = LCOLORS[pi];
      c.fillRect(col*CELL, r*CELL, CELL, CELL);
      drawCellBorder(c, r, col);
    });
  }

  // Center star/triangle
  drawCenter(c);

  // Draw safe stars
  if (G.opts && G.opts.safe) {
    SAFE_STEPS.forEach(step => {
      const [r,col] = MAIN_PATH[step];
      drawStar(c, col*CELL+CELL/2, r*CELL+CELL/2, CELL*0.28, '#ffd700');
    });
  }

  // Draw starting arrows
  drawStartArrows(c);

  // Grid lines over path
  drawPathBorders(c);

  c.restore();
}

function drawCrossPath(c) {
  // Row 6,7,8 cols 0-14 and col 6,7,8 rows 0-14
  for (let r = 0; r < 15; r++) {
    for (let col = 0; col < 15; col++) {
      const inH = r>=6 && r<=8;
      const inV = col>=6 && col<=8;
      if (inH || inV) {
        c.fillStyle = '#ffffff';
        c.fillRect(col*CELL, r*CELL, CELL, CELL);
      }
    }
  }
}

function drawPathBorders(c) {
  c.strokeStyle = '#ccc';
  c.lineWidth = 0.5;
  for (let r = 0; r < 15; r++) {
    for (let col = 0; col < 15; col++) {
      const inH = r>=6 && r<=8;
      const inV = col>=6 && col<=8;
      if (inH || inV) {
        c.strokeRect(col*CELL+0.5, r*CELL+0.5, CELL-1, CELL-1);
      }
    }
  }
  // Border
  c.strokeStyle = '#555';
  c.lineWidth = 2;
  c.strokeRect(1,1,SZ-2,SZ-2);
}

function drawCellBorder(c, r, col) {
  c.strokeStyle = 'rgba(0,0,0,.08)';
  c.lineWidth = 0.5;
  c.strokeRect(col*CELL+0.5, r*CELL+0.5, CELL-1, CELL-1);
}

function drawCenter(c) {
  // Draw 4 triangles (one per color) meeting at center
  const cx = 7*CELL + CELL/2, cy = 7*CELL + CELL/2;
  const corners = [
    [6*CELL, 6*CELL],  // top-left → Red
    [9*CELL, 6*CELL],  // top-right → Green
    [9*CELL, 9*CELL],  // bottom-right → Yellow
    [6*CELL, 9*CELL]   // bottom-left → Blue
  ];
  corners.forEach(([x,y],i) => {
    c.beginPath();
    c.moveTo(cx, cy);
    const nx = corners[(i+1)%4];
    c.lineTo(x, y);
    c.lineTo(nx[0], nx[1]);
    c.closePath();
    c.fillStyle = COLORS[i];
    c.fill();
  });
  // White center star
  drawStar(c, cx, cy, CELL*0.45, 'rgba(255,255,255,0.9)');
}

function drawStar(c, cx, cy, r, color) {
  c.save();
  c.translate(cx, cy);
  c.fillStyle = color;
  c.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = (i*4*Math.PI/5) - Math.PI/2;
    const ai = (i*4*Math.PI/5 + 2*Math.PI/5) - Math.PI/2;
    if (i===0) c.moveTo(Math.cos(a)*r, Math.sin(a)*r);
    else c.lineTo(Math.cos(a)*r, Math.sin(a)*r);
    c.lineTo(Math.cos(ai)*(r*0.4), Math.sin(ai)*(r*0.4));
  }
  c.closePath();
  c.fill();
  c.restore();
}

function drawStartArrows(c) {
  // Small arrow on each player's starting cell
  const starts = PLAYER_START.map(s => MAIN_PATH[s]);
  const arrowDirs = [[0,-1],[1,0],[0,1],[-1,0]]; // Red:left,Green:up,Yellow:right,Blue:down
  starts.forEach(([r,col],pi) => {
    const cx = col*CELL+CELL/2, cy = r*CELL+CELL/2;
    c.fillStyle = COLORS[pi];
    c.font = `bold ${CELL*0.5}px Arial`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('▲', cx, cy);
  });
}

// ── TOKEN DOM RENDERING ──────────────────────────────────────────
function renderTokens() {
  if (!tokLayer) return;
  tokLayer.innerHTML = '';
  const scale = canvas.clientWidth / SZ;

  G.players.forEach((p, pi) => {
    // Group tokens by grid position to offset stacked tokens
    const posCount = {};
    p.tokens.forEach((tok,ti) => {
      const key = tok.dist + '_' + pi;
      posCount[key] = (posCount[key]||0) + 1;
    });
    const posSeen = {};

    p.tokens.forEach((tok, ti) => {
      const [r, col] = tok.dist === -1
        ? HOME_SPAWN[pi][ti]
        : getGridPos(pi, tok.dist);

      const key = tok.dist + '_' + pi;
      posSeen[key] = (posSeen[key]||0) + 1;
      const nth = posSeen[key] - 1;

      const offsets = [[0,0],[-5,-5],[5,-5],[0,6]];
      const [ox, oy] = offsets[nth] || [0,0];

      const sz = CELL * scale * 0.72;
      const px = (col*CELL + CELL/2)*scale - sz/2 + ox;
      const py = (r  *CELL + CELL/2)*scale - sz/2 + oy;

      const el = document.createElement('div');
      el.className = 'tok' + (tok.done ? ' done':'');
      el.style.cssText = `left:${px}px;top:${py}px;width:${sz}px;height:${sz}px;background:${p.color};`;
      el.textContent = ti+1;
      if (!tok.done) {
        el.addEventListener('click', () => onTokenClick(pi, ti));
      }
      tokLayer.appendChild(el);
    });
  });
}

function highlightTokens(validToks) {
  const divs = tokLayer.querySelectorAll('.tok');
  // We need to map DOM elements to player/token index
  // Rebuild and mark selectable
  renderTokens();
  // Re-attach selectable class
  let idx = 0;
  G.players.forEach((p,pi) => {
    if (pi !== G.cur) { idx += 4; return; }
    p.tokens.forEach((tok,ti) => {
      const el = tokLayer.children[idx];
      if (el && validToks.includes(ti) && !tok.done) {
        el.classList.add('selectable');
      }
      idx++;
    });
  });
}

function clearHighlights() {
  tokLayer.querySelectorAll('.selectable').forEach(el => el.classList.remove('selectable'));
}

// ── HUD / UI UPDATES ─────────────────────────────────────────────
function updateAll() {
  updateHUD();
  updateScoreBar();
  renderTokens();
  drawBoard();
}

function updateHUD() {
  const p = G.players[G.cur];
  const dot = document.getElementById('turn-dot');
  dot.style.background = p.color;
  dot.style.color = p.color;
  document.getElementById('turn-label').textContent = `${p.name}'s turn`;
  document.getElementById('btn-sound').textContent = soundOn ? '🔊' : '🔇';
}

function updateScoreBar() {
  const bar = document.getElementById('scorebar');
  bar.innerHTML = '';
  G.players.forEach((p,i) => {
    const done = p.tokens.filter(t=>t.done).length;
    const chip = document.createElement('div');
    chip.className = 'schip' + (i===G.cur ? ' active':'');
    chip.style.color = p.color;
    chip.innerHTML = `<div class="scdot" style="background:${p.color}"></div>
      <span>${p.name}</span>
      <span style="font-size:.7rem;color:var(--sub)">●${done}/4</span>`;
    bar.appendChild(chip);
  });
}

function animateDice(val) {
  const box  = document.getElementById('dice-box');
  const face = document.getElementById('dice');
  box.classList.remove('rolling');
  void box.offsetWidth;
  box.classList.add('rolling');
  face.textContent = DICE_FACES[val-1];
  setDiceInfo(`Rolled a ${val}`);
}

function setDiceInfo(t)  { document.getElementById('dice-info').textContent = t; }
function setMoveHint(t)  { document.getElementById('move-hint').textContent = t; }

// ── WIN SCREEN ───────────────────────────────────────────────────
function showWinScreen() {
  const winner = G.players.find(p => p.rank===1);
  document.getElementById('win-title').textContent = `🎉 ${winner.name} Wins!`;
  const badge = document.getElementById('win-badge');
  badge.style.background = winner.color;
  badge.style.boxShadow  = `0 0 20px ${winner.color}`;

  const st = document.getElementById('standings');
  st.innerHTML = '';
  const sorted = [...G.players].sort((a,b)=>(a.rank||99)-(b.rank||99));
  sorted.forEach((p,i) => {
    st.innerHTML += `<div class="srow">
      <span class="srank">${['🥇','🥈','🥉','4️⃣'][i]}</span>
      <div class="sdot" style="background:${p.color}"></div>
      <span>${p.name}</span>
    </div>`;
  });
  showOverlay('overlay-win');
}

// ── SOUND ────────────────────────────────────────────────────────
function playSound(type) {
  if (!soundOn) return;
  try {
    const ctx2 = new (window.AudioContext||window.webkitAudioContext)();
    const osc  = ctx2.createOscillator();
    const gain = ctx2.createGain();
    osc.connect(gain); gain.connect(ctx2.destination);
    const map = {roll:[440,.08], move:[600,.06], capture:[200,.15], win:[880,.3]};
    const [freq,dur] = map[type]||[440,.1];
    osc.frequency.value = freq;
    osc.type = type==='capture'?'sawtooth':'sine';
    gain.gain.setValueAtTime(0.2,ctx2.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001,ctx2.currentTime+dur);
    osc.start(ctx2.currentTime);
    osc.stop(ctx2.currentTime+dur);
  } catch(e){}
}

function toggleSound() {
  soundOn = !soundOn;
  G.opts.sound = soundOn;
  document.getElementById('btn-sound').textContent = soundOn ? '🔊' : '🔇';
}

// ── SCREEN HELPERS ───────────────────────────────────────────────
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

function showOverlay(id) { document.getElementById(id).classList.remove('hidden'); }
function hideOverlay(id) { document.getElementById(id).classList.add('hidden'); }

function restartGame() {
  hideOverlay('overlay-win');
  hideOverlay('overlay-menu');
  const n = G.n, names = G.players.map(p=>p.name), opts = G.opts;
  initState(n, names, opts);
  drawBoard();
  updateAll();
  setDiceInfo('Tap dice to roll');
  setMoveHint('');
}

function exitToMenu() {
  hideOverlay('overlay-win');
  hideOverlay('overlay-menu');
  showScreen('screen-setup');
}
