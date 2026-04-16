/* ============================================================
   ĐIỆN BIÊN PHỦ TRÊN KHÔNG — game.js
   ============================================================ */

'use strict';

/* ── Constants ────────────────────────────────────────────── */
const GAME_W = 720;
const GAME_H = 480;
const CANNON_SPEED = 3.8;
const BULLET_SPEED = 9;
const SHOT_COOLDOWN = 260;   // ms
const INVINCIBLE_FRAMES = 90;
const MAX_LIVES = 3;
const WAVE_INTERVAL = 700;   // frames per wave
const BOMB_FALL_INIT = 1.3;   // was 2.0 — bom rơi chậm hơn lúc đầu
const BOMB_FALL_MAX = 5.5;
const BOMB_ACCEL = 0.030; // was 0.045 — tăng tốc nhẹ hơn

/* ── State ────────────────────────────────────────────────── */
let gameState = null;
let animFrame = null;
let keys = {};
let lastShot = 0;
let lastSpawn = 0;
let paused = false;
let volume = 60;
let musicVolume = 50;
let hiScore = 0;
let totalKills = 0;
let totalGames = 0;
let quizActive = false;   // game pauses while quiz is open

/* ── Images ───────────────────────────────────────────────── */
const IMG = {
  bomb: new Image(),
  plane: new Image(),
  cannon: new Image(),
  supply: new Image(),
};
IMG.bomb.src = 'Bom.png';
IMG.plane.src = 'MayBayNemBom.png';
IMG.cannon.src = 'Phao.png';
IMG.supply.src = 'SupplyDrop.png';

/* ── Music ────────────────────────────────────────────────── */
const BGM = new Audio('bgm.mp3');
BGM.loop = true;
BGM.volume = 0.5;

// musicVolume already declared at line 28

/* ── Asset Loading ────────────────────────────────────────── */
let assetsReady = false;
let pendingStartGame = false;

function setLoadingUI(pct, text) {
  const overlay = document.getElementById('loadingOverlay');
  const fill = document.getElementById('loadingBarFill');
  const pctEl = document.getElementById('loadingPct');
  const sub = document.getElementById('loadingSub');
  if (!overlay || !fill || !pctEl || !sub) return;

  const p = Math.max(0, Math.min(100, Math.round(pct)));
  fill.style.width = p + '%';
  pctEl.textContent = p + '%';
  if (text) sub.textContent = text;
}

function showLoadingOverlay(show) {
  const overlay = document.getElementById('loadingOverlay');
  if (!overlay) return;
  overlay.classList.toggle('visible', !!show);
  overlay.setAttribute('aria-busy', show ? 'true' : 'false');
}

function preloadAssets() {
  assetsReady = false;
  pendingStartGame = false;
  showLoadingOverlay(true);
  setLoadingUI(0, 'Đang tải tài nguyên');

  const tasks = [];

  // Images
  const imgEntries = Object.entries(IMG);
  imgEntries.forEach(([key, img]) => {
    tasks.push(new Promise(resolve => {
      const done = () => resolve({ type: 'img', key });
      if (img.complete && img.naturalWidth > 0) return done();
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
    }));
  });

  // Audio
  tasks.push(new Promise(resolve => {
    const done = () => resolve({ type: 'audio', key: 'bgm' });
    if (BGM.readyState >= 3) return done(); // HAVE_FUTURE_DATA
    BGM.addEventListener('canplaythrough', done, { once: true });
    BGM.addEventListener('error', done, { once: true });
    try { BGM.load(); } catch (_) { }
  }));

  // Fonts (Google fonts)
  tasks.push(Promise.resolve().then(() => {
    if (document.fonts && document.fonts.ready) return document.fonts.ready;
    return null;
  }).then(() => ({ type: 'fonts', key: 'google-fonts' })).catch(() => ({ type: 'fonts', key: 'google-fonts' })));

  const total = tasks.length;
  let doneCount = 0;

  const bump = (info) => {
    doneCount++;
    const pct = (doneCount / total) * 100;
    const label =
      info?.type === 'img' ? `Đang tải hình ảnh (${doneCount}/${total})` :
        info?.type === 'audio' ? `Đang tải âm thanh (${doneCount}/${total})` :
          `Đang hoàn tất (${doneCount}/${total})`;
    setLoadingUI(pct, label);
  };

  return Promise.all(tasks.map(p => p.then(info => { bump(info); return info; }))).then(() => {
    assetsReady = true;
    setLoadingUI(100, 'Sẵn sàng chiến đấu');

    // Small delay to let bar reach 100% smoothly
    setTimeout(() => {
      showLoadingOverlay(false);
      if (pendingStartGame) {
        pendingStartGame = false;
        showScreen('game');
      }
    }, 180);
  });
}


function applyMusicVolume() {
  BGM.volume = musicVolume / 100;
}

function playBGM() {
  if (musicVolume === 0) return;
  BGM.currentTime = 0;
  BGM.play().catch(() => { });
}

function stopBGM() {
  BGM.pause();
}

/* ── Quiz Data ────────────────────────────────────────────── */
const QUIZ_DATA = [
  {
    q: 'Tư tưởng Hồ Chí Minh là',
    opts: ['Hệ thống các luận điểm', 'Hệ thống các quan điểm', 'Hệ thống các tư tưởng'],
    ans: 1,
  },
  {
    q: 'Tư tưởng Hồ Chí Minh phản ánh lợi ích của',
    opts: ['Chủ nghĩa Mác-Lênin', 'Giai cấp cầm quyền', 'Người lao động'],
    ans: 2,
  },
  {
    q: 'Tư tưởng Hồ Chí Minh được xem là',
    opts: [
      'Hệ thống các quan điểm cụ thể về cách mạng Việt Nam',
      'Một nhóm các quan điểm cụ thể về cách mạng Việt Nam',
      'Một hệ thống các học thuyết về cách mạng Việt Nam',
    ],
    ans: 0,
  },
  {
    q: 'Phạm vi vận dụng tư tưởng Hồ Chí Minh',
    opts: [
      'Chỉ đối với cách mạng Việt Nam',
      'Đối với các dân tộc đang bị xâm lược và áp bức trên toàn thế giới',
      'Đối với mọi quốc gia, dân tộc',
    ],
    ans: 1,
  },
  {
    q: 'Tư tưởng Hồ Chí Minh hình thành trên cơ sở',
    opts: [
      'Tiếp thu có chọn lọc chủ nghĩa Mác-Lênin',
      'Tiếp thu toàn bộ chủ nghĩa Mác-Lênin',
      'Tiếp thu một bộ phận của chủ nghĩa Mác-Lênin',
    ],
    ans: 0,
  },
  {
    q: 'Đối tượng chủ yếu của tư tưởng Hồ Chí Minh là',
    opts: ['Cách mạng dân chủ thế giới', 'Cách mạng Việt Nam', 'Cách mạng Đông Dương'],
    ans: 1,
  },
  {
    q: 'Nguyên tắc cơ bản trong nghiên cứu tư tưởng Hồ Chí Minh là',
    opts: [
      'Thống nhất giữa lí luận và thực tiễn',
      'Thống nhất giữa tính đảng và tính thực tiễn',
      'Thống nhất giữa tính khoa học và thực tiễn',
    ],
    ans: 0,
  },
  {
    q: 'Quan điểm cơ bản trong nghiên cứu tư tưởng Hồ Chí Minh là',
    opts: ['Quan điểm đồng nhất', 'Quan điểm lịch sử cụ thể', 'Quan điểm cách mạng'],
    ans: 1,
  },
  {
    q: 'Quan điểm nào thuộc nguyên tắc cơ bản trong nghiên cứu tư tưởng Hồ Chí Minh?',
    opts: [
      'Quan điểm toàn diện và hệ thống',
      'Quan điểm khách quan và cụ thể',
      'Quan điểm cách mạng và khoa học',
    ],
    ans: 0,
  },
  {
    q: 'Kinh nghiệm cơ bản trong nghiên cứu tư tưởng Hồ Chí Minh là',
    opts: [
      'Kết hợp nghiên cứu các tác phẩm với thực tiễn chỉ đạo cách mạng của Hồ Chí Minh',
      'Kết hợp nghiên cứu các tác phẩm với thực tiễn cách mạng thế giới',
      'Kết hợp nghiên cứu các tác phẩm với thực tiễn cách mạng Việt Nam',
    ],
    ans: 0,
  },
  {
    q: 'Bối cảnh trong nước dẫn đến hình thành tư tưởng Hồ Chí Minh là',
    opts: [
      'Việt Nam cuối thế kỷ VII, đầu thế kỷ XX',
      'Việt Nam cuối thế kỷ VIII, đầu thế kỷ XX',
      'Việt Nam cuối thế kỷ XIX, đầu thế kỷ XX',
    ],
    ans: 2,
  },
  {
    q: 'Giai đoạn nào dẫn đến hình thành tư tưởng Hồ Chí Minh?',
    opts: [
      'Chủ nghĩa tư bản từ tự do cạnh tranh sang đế quốc',
      'Chủ nghĩa tư bản từ tự do cạnh tranh sang độc quyền nhà nước',
      'Chủ nghĩa tư bản đang ráo riết xâm lược thuộc địa',
    ],
    ans: 1,
  },
  {
    q: 'Giá trị truyền thống nào dẫn đến hình thành tư tưởng Hồ Chí Minh?',
    opts: [
      'Chủ nghĩa yêu nước và ý chí kiên cường trong đấu tranh dựng nước và giữ nước',
      'Lòng yêu nước và ý chí kiên cường trong đấu tranh cách mạng',
      'Tinh thần lạc quan và ý chí kiên cường trong đấu tranh dựng nước và giữ nước',
    ],
    ans: 0,
  },
];

/* ── Audio ────────────────────────────────────────────────── */
let audioCtx = null;

function getAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  return audioCtx;
}

function playSound(type) {
  if (volume === 0) return;
  try {
    const ctx = getAudio();
    const g = ctx.createGain();
    g.gain.value = volume / 250;
    g.connect(ctx.destination);
    const o = ctx.createOscillator();

    switch (type) {
      case 'shoot':
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(900, ctx.currentTime);
        o.frequency.exponentialRampToValueAtTime(180, ctx.currentTime + 0.13);
        g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.13);
        o.stop(ctx.currentTime + 0.15);
        break;

      case 'explode':
        o.type = 'square';
        o.frequency.setValueAtTime(280, ctx.currentTime);
        o.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.35);
        g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
        o.stop(ctx.currentTime + 0.38);
        break;

      case 'hit':
        o.type = 'triangle';
        o.frequency.setValueAtTime(200, ctx.currentTime);
        o.frequency.exponentialRampToValueAtTime(60, ctx.currentTime + 0.25);
        g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
        o.stop(ctx.currentTime + 0.28);
        break;

      case 'wave':
        o.type = 'sine';
        o.frequency.setValueAtTime(440, ctx.currentTime);
        o.frequency.setValueAtTime(550, ctx.currentTime + 0.1);
        o.frequency.setValueAtTime(660, ctx.currentTime + 0.2);
        g.gain.setValueAtTime(g.gain.value * 0.6, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
        o.stop(ctx.currentTime + 0.5);
        break;
    }

    o.connect(g);
    o.start();
  } catch (e) { /* silence audio errors */ }
}

/* ── Starfield ────────────────────────────────────────────── */
const starCanvas = document.getElementById('starCanvas');
const starCtx = starCanvas.getContext('2d');
const STARS = [];

function initStars() {
  STARS.length = 0;
  for (let i = 0; i < 160; i++) {
    STARS.push({
      x: Math.random() * starCanvas.width,
      y: Math.random() * starCanvas.height,
      r: Math.random() * 1.4 + 0.2,
      a: Math.random() * 0.8 + 0.2,
      twinkle: Math.random() * Math.PI * 2,
      speed: 0.003 + Math.random() * 0.005,
    });
  }
}

function drawStars(frame) {
  starCtx.clearRect(0, 0, starCanvas.width, starCanvas.height);
  starCtx.fillStyle = '#05050f';
  starCtx.fillRect(0, 0, starCanvas.width, starCanvas.height);
  STARS.forEach(s => {
    s.twinkle += s.speed;
    const alpha = s.a * (0.6 + 0.4 * Math.sin(s.twinkle));
    starCtx.beginPath();
    starCtx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    starCtx.fillStyle = `rgba(210,210,255,${alpha})`;
    starCtx.fill();
  });
}

function resizeStarCanvas() {
  starCanvas.width = window.innerWidth;
  starCanvas.height = window.innerHeight;
  initStars();
  drawStars(0);
}

window.addEventListener('resize', resizeStarCanvas);
resizeStarCanvas();

/* Star animation (menu) */
let starFrame = 0;
function animStars() {
  if (!gameState) {
    drawStars(starFrame++);
    requestAnimationFrame(animStars);
  }
}
animStars();

/* ── Screen Management ────────────────────────────────────── */
const SCREEN_IDS = ['menuScreen', 'settingsScreen', 'tutorialScreen', 'aboutScreen', 'gameScreen'];

function showScreen(name) {
  if (name === 'game' && !assetsReady) {
    pendingStartGame = true;
    showLoadingOverlay(true);
    setLoadingUI(Math.max(0, parseInt(document.getElementById('loadingPct')?.textContent || '0')), 'Đang tải tài nguyên để bắt đầu');
    return;
  }

  SCREEN_IDS.forEach(id => {
    document.getElementById(id).classList.remove('active');
  });
  document.getElementById(name + 'Screen').classList.add('active');

  if (name === 'game') {
    startGame();
  } else {
    stopGame();
  }
}

/* ── Persistence ──────────────────────────────────────────── */
function loadPersisted() {
  hiScore = parseInt(localStorage.getItem('dbp_hi') || '0');
  volume = parseInt(localStorage.getItem('dbp_vol') || '60');
  musicVolume = parseInt(localStorage.getItem('dbp_mvol') || '50');
  totalKills = parseInt(localStorage.getItem('dbp_kills') || '0');
  totalGames = parseInt(localStorage.getItem('dbp_games') || '0');

  document.getElementById('volumeSlider').value = volume;
  document.getElementById('volumeVal').textContent = volume;
  document.getElementById('musicSlider').value = musicVolume;
  document.getElementById('musicVal').textContent = musicVolume;
  document.getElementById('menuHiScore').textContent = hiScore.toLocaleString();
  document.getElementById('statKills').textContent = totalKills.toLocaleString();
  document.getElementById('statGames').textContent = totalGames.toLocaleString();
  document.getElementById('statHi').textContent = hiScore.toLocaleString();
  applyMusicVolume();

  // Update icons if functions exist (from index.html)
  if (typeof updateVolIcon === 'function') updateVolIcon(volume);
  if (typeof updateMusicIcon === 'function') updateMusicIcon(musicVolume);
}

function savePersisted() {
  localStorage.setItem('dbp_hi', hiScore);
  localStorage.setItem('dbp_vol', volume);
  localStorage.setItem('dbp_mvol', musicVolume);
  localStorage.setItem('dbp_kills', totalKills);
  localStorage.setItem('dbp_games', totalGames);
}

/* ── Settings ─────────────────────────────────────────────── */
function setVolume(v) {
  volume = parseInt(v);
  document.getElementById('volumeVal').textContent = volume;
  savePersisted();
}

function setMusicVolume(v) {
  musicVolume = parseInt(v);
  document.getElementById('musicVal').textContent = musicVolume;
  applyMusicVolume();
  savePersisted();
}

/* ── Game State Factory ───────────────────────────────────── */
function mkState() {
  return {
    cannon: { x: GAME_W / 2, w: 52, h: 70 },
    bullets: [],
    enemies: [],
    bombs: [],
    supplyDrops: [],
    explosions: [],
    particles: [],
    score: 0,
    lives: MAX_LIVES,
    over: false,
    wave: 1,
    frame: 0,
    invincible: 0,
    newRecord: false,
    lastWaveDropped: 0,
  };
}

/* ── Game start / stop ────────────────────────────────────── */
const canvas = document.getElementById('gameCanvas');
const gctx = canvas.getContext('2d');

function startGame() {
  stopGame();
  canvas.width = GAME_W;
  canvas.height = GAME_H;

  gameState = mkState();
  lastShot = 0;
  lastSpawn = 0;
  paused = false;
  quizActive = false;

  updateHUD();
  document.getElementById('gameOverOverlay').classList.remove('visible');
  document.getElementById('victoryOverlay').classList.remove('visible');
  document.getElementById('pauseOverlay').classList.remove('visible');
  document.getElementById('quizOverlay').classList.remove('visible');

  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);

  totalGames++;
  savePersisted();
  document.getElementById('statGames').textContent = totalGames.toLocaleString();

  playBGM();
  animFrame = requestAnimationFrame(gameLoop);
}

function restartGame() {
  startGame();
}

function stopGame() {
  if (animFrame) { cancelAnimationFrame(animFrame); animFrame = null; }
  document.removeEventListener('keydown', onKeyDown);
  document.removeEventListener('keyup', onKeyUp);
  keys = {};
  gameState = null;
  quizActive = false;
  stopBGM();
}

/* ── Input ────────────────────────────────────────────────── */
function onKeyDown(e) {
  keys[e.code] = true;
  if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp'].includes(e.code)) e.preventDefault();

  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (gameState && !gameState.over) togglePause();
  }
}

function onKeyUp(e) { keys[e.code] = false; }

function togglePause() {
  paused = !paused;
  document.getElementById('pauseOverlay').classList.toggle('visible', paused);
  if (!paused) animFrame = requestAnimationFrame(gameLoop);
}

/* ── Spawn helpers ────────────────────────────────────────── */
function spawnEnemy(st) {
  const dir = Math.random() > 0.5 ? 1 : -1;
  const x = dir === 1 ? -150 : GAME_W + 20;
  const y = 30 + Math.random() * 160;
  const speed = 0.7 + st.wave * 0.15 + Math.random() * 0.4; // was 0.9+wave*0.18+rand*0.5

  const hp = (st.wave >= 7 && Math.random() > 0.65) ? 2 : 1; // was wave>=5, rand>0.6

  st.enemies.push({
    x, y, w: 140, h: 56,
    dir, speed, hp,
    bombTimer: 110 + Math.random() * 120 + Math.max(0, (6 - st.wave) * 20), // was 70+rand*100
    flashTimer: 0,
  });
}

function spawnBomb(enemy, st) {
  st.bombs.push({
    x: enemy.x + enemy.w / 2 - 12,
    y: enemy.y + enemy.h,
    w: 24, h: 64,
    vy: BOMB_FALL_INIT + Math.random() * 0.8,
    angle: 0,
  });
}

function addExplosion(x, y, radius, colorA, colorB, st) {
  st.explosions.push({
    x, y,
    r: radius,
    maxR: radius,
    life: 28, maxLife: 28,
    colorA, colorB,
  });
  // Spawn particles
  const count = Math.floor(6 + radius / 4);
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 1 + Math.random() * 3.5;
    st.particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 1,
      life: 20 + Math.random() * 20,
      maxLife: 40,
      r: 1.5 + Math.random() * 2.5,
      color: colorA,
    });
  }
}

/* ── HUD ──────────────────────────────────────────────────── */
function updateHUD() {
  if (!gameState) return;
  document.getElementById('scoreDisplay').textContent = gameState.score.toLocaleString();
  document.getElementById('waveDisplay').textContent = gameState.wave;

  const hearts = '❤'.repeat(gameState.lives) + '♡'.repeat(MAX_LIVES - gameState.lives);
  document.getElementById('livesDisplay').textContent = hearts;
}

/* ── Wave flash ───────────────────────────────────────────── */
function showWaveFlash(wave) {
  const el = document.getElementById('waveFlash');
  document.getElementById('waveText').textContent = `ĐỢT ${wave}`;
  el.classList.add('show');
  playSound('wave');
  setTimeout(() => el.classList.remove('show'), 1800);
}

/* ── Game Over ────────────────────────────────────────────── */
function endGame(st) {
  st.over = true;
  savePersisted();

  if (st.score > hiScore) {
    hiScore = st.score;
    st.newRecord = true;
    savePersisted();
    document.getElementById('menuHiScore').textContent = hiScore.toLocaleString();
    document.getElementById('statHi').textContent = hiScore.toLocaleString();
  }

  document.getElementById('finalScore').textContent = st.score.toLocaleString();
  document.getElementById('hiScoreDisplay').textContent = hiScore.toLocaleString();
  document.getElementById('newRecordMsg').style.display = st.newRecord ? 'block' : 'none';
  document.getElementById('gameOverOverlay').classList.add('visible');
}

/* ── Victory ──────────────────────────────────────────────── */
function spawnVictoryStars() {
  const container = document.getElementById('vicStars');
  container.innerHTML = '';
  for (let i = 0; i < 40; i++) {
    const el = document.createElement('div');
    el.className = 'vic-star-particle';
    el.style.left = Math.random() * 100 + '%';
    el.style.bottom = '0';
    el.style.animationDelay = (Math.random() * 4) + 's';
    el.style.animationDuration = (3 + Math.random() * 4) + 's';
    el.style.width = (2 + Math.random() * 4) + 'px';
    el.style.height = el.style.width;
    container.appendChild(el);
  }
}

function endVictory(st) {
  st.over = true;
  savePersisted();

  if (st.score > hiScore) {
    hiScore = st.score;
    st.newRecord = true;
    savePersisted();
    document.getElementById('menuHiScore').textContent = hiScore.toLocaleString();
    document.getElementById('statHi').textContent = hiScore.toLocaleString();
  }

  document.getElementById('vicScore').textContent = st.score.toLocaleString();
  document.getElementById('vicNewRecord').style.display = st.newRecord ? 'block' : 'none';

  spawnVictoryStars();
  document.getElementById('victoryOverlay').classList.add('visible');
  playSound('wave');
  setTimeout(() => playSound('wave'), 400);
  setTimeout(() => playSound('wave'), 800);
}


/* ── Background: Đồng cỏ chiến trường ────────────────────── */

// Pre-generate static battlefield elements (craters, trees, debris)
const BATTLEFIELD = (() => {
  const craters = [];
  const trees = [];
  const debris = [];
  const rng = (min, max) => min + Math.random() * (max - min);

  for (let i = 0; i < 9; i++) {
    craters.push({ x: rng(20, GAME_W - 20), y: rng(0, 28), rx: rng(8, 22), ry: rng(5, 13) });
  }
  for (let i = 0; i < 14; i++) {
    trees.push({ x: rng(0, GAME_W), h: rng(18, 42), w: rng(8, 16), burnt: Math.random() > 0.55 });
  }
  for (let i = 0; i < 18; i++) {
    debris.push({
      x: rng(0, GAME_W), y: rng(4, 22),
      w: rng(4, 14), h: rng(2, 6),
      angle: rng(-0.8, 0.8),
      type: Math.random() > 0.5 ? 'beam' : 'rubble',
    });
  }
  return { craters, trees, debris };
})();

function drawBackground(frame) {
  /* ── Night sky ── */
  const sky = gctx.createLinearGradient(0, 0, 0, GAME_H - 55);
  sky.addColorStop(0, '#03030c');
  sky.addColorStop(0.5, '#060618');
  sky.addColorStop(1, '#0e1a10');
  gctx.fillStyle = sky;
  gctx.fillRect(0, 0, GAME_W, GAME_H);

  /* ── Stars ── */
  gctx.fillStyle = 'rgba(220,220,255,0.55)';
  for (let i = 0; i < 55; i++) {
    const sx = ((i * 197 + frame * 0.04) % GAME_W);
    const sy = (i * 73 % (GAME_H - 120));
    const size = (i % 4 === 0) ? 1.5 : 1;
    gctx.fillRect(sx, sy, size, size);
  }

  /* ── Moon (dim, half-obscured) ── */
  gctx.save();
  gctx.beginPath();
  gctx.arc(GAME_W - 80, 38, 22, 0, Math.PI * 2);
  gctx.fillStyle = 'rgba(230,220,180,0.12)';
  gctx.fill();
  gctx.beginPath();
  gctx.arc(GAME_W - 72, 34, 18, 0, Math.PI * 2);
  gctx.fillStyle = 'rgba(200,190,150,0.09)';
  gctx.fill();
  gctx.restore();

  /* ── Distant smoke columns (từ trận đánh trước) ── */
  const smokes = [
    { x: 90, baseY: GAME_H - 55 },
    { x: 310, baseY: GAME_H - 55 },
    { x: 560, baseY: GAME_H - 55 },
    { x: 680, baseY: GAME_H - 55 },
  ];
  smokes.forEach((s, si) => {
    for (let i = 0; i < 7; i++) {
      const drift = Math.sin(frame * 0.008 + si * 1.3 + i * 0.4) * 6;
      const gy = s.baseY - i * 18;
      const gr = 10 + i * 3;
      const alpha = (0.14 - i * 0.018) * (0.7 + 0.3 * Math.sin(frame * 0.02 + si));
      gctx.beginPath();
      gctx.arc(s.x + drift, gy, gr, 0, Math.PI * 2);
      gctx.fillStyle = `rgba(60,50,40,${Math.max(0, alpha)})`;
      gctx.fill();
    }
  });

  /* ── Horizon glow (hỏa hoạn xa) ── */
  const hori = gctx.createLinearGradient(0, GAME_H - 90, 0, GAME_H - 55);
  hori.addColorStop(0, 'rgba(180,60,10,0)');
  hori.addColorStop(1, 'rgba(200,70,10,0.18)');
  gctx.fillStyle = hori;
  gctx.fillRect(0, GAME_H - 90, GAME_W, 35);

  /* ── Treeline silhouette ── */
  const groundY = GAME_H - 55;
  BATTLEFIELD.trees.forEach(t => {
    const col = t.burnt ? '#120e08' : '#0f1a0a';
    if (t.burnt) {
      /* cây cháy — chỉ còn thân khẳng khiu */
      gctx.fillStyle = '#0e0b06';
      gctx.fillRect(t.x - 2, groundY - t.h, 4, t.h);
      /* vài cành gãy */
      gctx.strokeStyle = '#15100a';
      gctx.lineWidth = 1;
      gctx.beginPath();
      gctx.moveTo(t.x, groundY - t.h * 0.6);
      gctx.lineTo(t.x + 9, groundY - t.h * 0.7);
      gctx.stroke();
      gctx.beginPath();
      gctx.moveTo(t.x, groundY - t.h * 0.4);
      gctx.lineTo(t.x - 7, groundY - t.h * 0.5);
      gctx.stroke();
    } else {
      /* cây còn lá — hình tam giác mờ */
      gctx.fillStyle = col;
      gctx.beginPath();
      gctx.moveTo(t.x, groundY - t.h);
      gctx.lineTo(t.x + t.w / 2, groundY);
      gctx.lineTo(t.x - t.w / 2, groundY);
      gctx.closePath();
      gctx.fill();
    }
  });

  /* ── Mặt đất — đồng cỏ ── */
  const ground = gctx.createLinearGradient(0, groundY, 0, GAME_H);
  ground.addColorStop(0, '#1a2410');
  ground.addColorStop(0.4, '#141c0c');
  ground.addColorStop(1, '#0e1408');
  gctx.fillStyle = ground;
  gctx.fillRect(0, groundY, GAME_W, GAME_H - groundY);

  /* Grass texture — vài sợi cỏ */
  gctx.strokeStyle = '#243018';
  gctx.lineWidth = 1;
  for (let gx = 5; gx < GAME_W; gx += 14) {
    const sway = Math.sin(frame * 0.015 + gx * 0.05) * 3;
    gctx.beginPath();
    gctx.moveTo(gx, groundY);
    gctx.lineTo(gx + sway, groundY - 7);
    gctx.stroke();
  }

  /* ── Hố bom (craters) ── */
  BATTLEFIELD.craters.forEach(c => {
    const cy = groundY + c.y + 5;
    /* shadow */
    gctx.beginPath();
    gctx.ellipse(c.x, cy + 2, c.rx, c.ry * 0.5, 0, 0, Math.PI * 2);
    gctx.fillStyle = 'rgba(0,0,0,0.45)';
    gctx.fill();
    /* rim */
    gctx.beginPath();
    gctx.ellipse(c.x, cy, c.rx + 3, c.ry + 1, 0, 0, Math.PI * 2);
    gctx.fillStyle = '#1e2a12';
    gctx.fill();
    /* inner dark */
    gctx.beginPath();
    gctx.ellipse(c.x, cy + 1, c.rx - 2, c.ry - 1, 0, 0, Math.PI * 2);
    gctx.fillStyle = '#0a0e06';
    gctx.fill();
  });

  /* ── Mảnh vỡ / vết tích chiến trường ── */
  BATTLEFIELD.debris.forEach(d => {
    const dy = groundY + d.y;
    gctx.save();
    gctx.translate(d.x, dy);
    gctx.rotate(d.angle);
    gctx.fillStyle = d.type === 'beam' ? '#1e1810' : '#181e10';
    gctx.fillRect(-d.w / 2, -d.h / 2, d.w, d.h);
    gctx.restore();
  });
}

/* ── Supply Drop ──────────────────────────────────────────── */
function spawnSupplyDrop(st) {
  st.supplyDrops.push({
    x: 80 + Math.random() * (GAME_W - 160),
    y: -90,
    w: 72,
    h: 90,
    vy: 1.2 + Math.random() * 0.5,
    sway: 0,
    swayAngle: Math.random() * Math.PI * 2,
    landed: false,
    landTimer: 0,
  });
}

/* ── Quiz System ──────────────────────────────────────────── */
let currentQuiz = null;

function openQuiz(drop) {
  quizActive = true;
  const q = QUIZ_DATA[Math.floor(Math.random() * QUIZ_DATA.length)];
  currentQuiz = { ...q, dropRef: drop };

  document.getElementById('quizQuestion').textContent = q.q;
  const btns = document.querySelectorAll('.quiz-opt-btn');
  btns.forEach((btn, i) => {
    btn.textContent = String.fromCharCode(65 + i) + '. ' + q.opts[i];
    btn.className = 'quiz-opt-btn';
    btn.disabled = false;
    btn.onclick = () => answerQuiz(i);
  });

  document.getElementById('quizResult').style.display = 'none';
  document.getElementById('quizContinueBtn').style.display = 'none';
  document.getElementById('quizOverlay').classList.add('visible');
}

function answerQuiz(idx) {
  if (!currentQuiz) return;
  const correct = idx === currentQuiz.ans;
  const btns = document.querySelectorAll('.quiz-opt-btn');

  btns.forEach((btn, i) => {
    btn.disabled = true;
    if (i === currentQuiz.ans) btn.classList.add('correct');
    else if (i === idx && !correct) btn.classList.add('wrong');
  });

  const resultEl = document.getElementById('quizResult');
  resultEl.style.display = 'block';

  if (correct) {
    let healed = false;
    if (gameState) {
      gameState.score += 500;
      if (gameState.lives < MAX_LIVES) {
        gameState.lives++;
        healed = true;
      }
      updateHUD();
    }
    resultEl.className = 'quiz-result correct-result';
    resultEl.innerHTML = healed
      ? '✔ CHÍNH XÁC!<br><span>+ 1 Mạng · + 500 Điểm</span>'
      : '✔ CHÍNH XÁC!<br><span>+ 500 Điểm</span>';
    playSound('wave');
  } else {
    resultEl.className = 'quiz-result wrong-result';
    resultEl.innerHTML = '✘ SAI RỒI<br><span>Đáp án đúng: ' + String.fromCharCode(65 + currentQuiz.ans) + '</span>';
    playSound('hit');
  }

  document.getElementById('quizContinueBtn').style.display = 'block';
}

function closeQuiz() {
  document.getElementById('quizOverlay').classList.remove('visible');
  quizActive = false;
  currentQuiz = null;
  if (gameState && !gameState.over) {
    animFrame = requestAnimationFrame(gameLoop);
  }
}

/* ── Main Game Loop ───────────────────────────────────────── */
function gameLoop(timestamp) {
  if (!gameState || paused || quizActive) return;
  const st = gameState;
  st.frame++;

  /* ── Input processing ── */
  if (!st.over) {
    if (keys['KeyA'] || keys['ArrowLeft']) {
      st.cannon.x = Math.max(28, st.cannon.x - CANNON_SPEED);
    }
    if (keys['KeyD'] || keys['ArrowRight']) {
      st.cannon.x = Math.min(GAME_W - 28, st.cannon.x + CANNON_SPEED);
    }
    if ((keys['Space'] || keys['ArrowUp']) && timestamp - lastShot > SHOT_COOLDOWN) {
      lastShot = timestamp;
      st.bullets.push({
        x: st.cannon.x,
        y: GAME_H - 55 - st.cannon.h - 4,
        w: 5, h: 16,
        vy: -BULLET_SPEED,
      });
      playSound('shoot');
    }
  }

  /* ── Wave logic ── */
  if (st.frame % WAVE_INTERVAL === 0 && !st.over) {
    if (st.wave < 12) {
      st.wave = st.wave + 1;
      showWaveFlash(st.wave);
      updateHUD();
      /* Drop 1 supply crate per wave */
      if (st.wave > st.lastWaveDropped) {
        st.lastWaveDropped = st.wave;
        setTimeout(() => { if (gameState) spawnSupplyDrop(gameState); }, 1200);
      }
    }
  }

  /* ── Victory check: survived all 12 waves ── */
  if (!st.over && st.wave >= 12 && st.frame >= WAVE_INTERVAL * 12) {
    endVictory(st);
    return;
  }

  /* ── Update supply drops ── */
  const groundY = GAME_H - 55;
  st.supplyDrops.forEach(s => {
    if (s.landed) {
      s.landTimer++;
      return;
    }
    s.swayAngle += 0.03;
    s.sway = Math.sin(s.swayAngle) * 1.2;
    s.x += s.sway;
    s.y += s.vy;
    if (s.y + s.h >= groundY) {
      s.y = groundY - s.h;
      s.landed = true;
    }
  });

  /* ── Collision: cannon touches supply drop ── */
  if (!st.over) {
    const cx = st.cannon.x;
    const cy = GAME_H - 55 - st.cannon.h / 2;
    for (let si = st.supplyDrops.length - 1; si >= 0; si--) {
      const s = st.supplyDrops[si];
      if (
        cx + 22 > s.x && cx - 22 < s.x + s.w &&
        cy + 34 > s.y && cy - 34 < s.y + s.h
      ) {
        st.supplyDrops.splice(si, 1);
        openQuiz(s);
        return; /* pause loop — closeQuiz() resumes */
      }
    }
    /* Remove drops that have been on ground too long (15s) */
    st.supplyDrops = st.supplyDrops.filter(s => !(s.landed && s.landTimer > 900));
  }

  /* ── Spawn enemies (tần suất tăng theo đợt) ── */
  const spawnRate = Math.max(38, 240 - st.wave * 16); // was max(35, 210-wave*16)
  if (st.frame - lastSpawn > spawnRate && !st.over) {
    const batch = st.wave >= 10 ? 3 : st.wave >= 7 ? 2 : 1; // was 9/5 → now 10/7
    for (let i = 0; i < batch; i++) spawnEnemy(st);
    lastSpawn = st.frame;
  }

  /* ── Update bullets ── */
  st.bullets = st.bullets.filter(b => {
    b.y += b.vy;
    return b.y > -20;
  });

  /* ── Update enemies ── */
  st.enemies.forEach(e => {
    e.x += e.dir * e.speed;
    e.flashTimer = Math.max(0, e.flashTimer - 1);
    e.bombTimer--;
    if (e.bombTimer <= 0 && !st.over) {
      spawnBomb(e, st);
      e.bombTimer = 90 + Math.random() * 100; // was 65+rand*80
    }
  });
  st.enemies = st.enemies.filter(e => e.x > -220 && e.x < GAME_W + 220);

  /* ── Update bombs ── */
  st.bombs.forEach(b => {
    b.y += b.vy;
    b.vy = Math.min(b.vy + BOMB_ACCEL, BOMB_FALL_MAX);
    b.angle += 0.02;
  });
  st.bombs = st.bombs.filter(b => b.y < GAME_H + 80);

  /* ── Update explosions ── */
  st.explosions = st.explosions.filter(e => --e.life > 0);

  /* ── Update particles ── */
  st.particles.forEach(p => {
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.1;
    p.life--;
  });
  st.particles = st.particles.filter(p => p.life > 0);

  /* ── Collision: bullets vs enemies ── */
  if (!st.over) {
    outer:
    for (let bi = st.bullets.length - 1; bi >= 0; bi--) {
      const b = st.bullets[bi];
      for (let ei = st.enemies.length - 1; ei >= 0; ei--) {
        const e = st.enemies[ei];
        if (b.x > e.x && b.x < e.x + e.w && b.y > e.y && b.y < e.y + e.h) {
          e.hp--;
          e.flashTimer = 8;
          st.bullets.splice(bi, 1);
          if (e.hp <= 0) {
            addExplosion(e.x + e.w / 2, e.y + e.h / 2, 44, '#f0a040', '#ffffa0', st);
            addExplosion(e.x + e.w / 2 + 20, e.y + 10, 22, '#ff6020', '#ffffff', st);
            st.enemies.splice(ei, 1);
            const pts = (100 + st.wave * 15);
            st.score += pts;
            totalKills++;
            savePersisted();
            document.getElementById('statKills').textContent = totalKills.toLocaleString();
            updateHUD();
            playSound('explode');
          } else {
            playSound('hit');
          }
          continue outer;
        }
      }
    }
  }

  /* ── Collision: bombs vs cannon ── */
  if (!st.over && st.invincible <= 0) {
    const cx = st.cannon.x;
    const cy = GAME_H - 55 - st.cannon.h / 2;

    for (let bi = st.bombs.length - 1; bi >= 0; bi--) {
      const b = st.bombs[bi];
      if (
        b.x + b.w > cx - 24 && b.x < cx + 24 &&
        b.y + b.h > cy - 34 && b.y < cy + 20
      ) {
        st.bombs.splice(bi, 1);
        st.lives--;
        st.invincible = INVINCIBLE_FRAMES;
        addExplosion(cx, cy - 10, 32, '#e05050', '#ff8080', st);
        playSound('hit');
        updateHUD();
        if (st.lives <= 0) endGame(st);
        break;
      }
    }
  } else if (st.invincible > 0) {
    st.invincible--;
  }

  /* ══ DRAW ══════════════════════════════════════════════════ */
  gctx.clearRect(0, 0, GAME_W, GAME_H);
  drawBackground(st.frame);

  /* Bullets */
  st.bullets.forEach(b => {
    /* trail */
    const trailGrad = gctx.createLinearGradient(b.x, b.y + b.h, b.x, b.y - 8);
    trailGrad.addColorStop(0, 'rgba(255,200,0,0)');
    trailGrad.addColorStop(1, 'rgba(255,220,80,0.7)');
    gctx.fillStyle = trailGrad;
    gctx.fillRect(b.x - 2, b.y - 8, 5, b.h + 8);

    /* head */
    gctx.fillStyle = '#fff8d0';
    gctx.fillRect(b.x - 2, b.y, 5, 12);
    gctx.fillStyle = '#ffcc00';
    gctx.fillRect(b.x - 1, b.y + 3, 3, 6);
  });

  /* Enemies */
  st.enemies.forEach(e => {
    gctx.save();
    if (e.flashTimer > 0 && e.flashTimer % 3 < 2) {
      gctx.globalAlpha = 0.5;
    }
    if (e.dir === 1) {
      gctx.translate(e.x + e.w, e.y);
      gctx.scale(-1, 1);
      gctx.drawImage(IMG.plane, 0, 0, e.w, e.h);
    } else {
      gctx.drawImage(IMG.plane, e.x, e.y, e.w, e.h);
    }
    gctx.restore();
  });

  /* Bombs */
  st.bombs.forEach(b => {
    gctx.save();
    gctx.translate(b.x + b.w / 2, b.y + b.h / 2);
    gctx.rotate(Math.PI + Math.sin(b.angle) * 0.12);
    gctx.drawImage(IMG.bomb, -b.w / 2, -b.h / 2, b.w, b.h);
    gctx.restore();
  });

  /* Supply drops */
  st.supplyDrops.forEach(s => {
    gctx.save();
    /* Gentle swing when falling */
    if (!s.landed) {
      gctx.translate(s.x + s.w / 2, s.y + s.h / 2);
      gctx.rotate(Math.sin(s.swayAngle * 0.8) * 0.08);
      gctx.drawImage(IMG.supply, -s.w / 2, -s.h / 2, s.w, s.h);
    } else {
      /* Pulsing glow when on ground to attract player */
      const pulse = 0.7 + 0.3 * Math.sin(s.landTimer * 0.1);
      gctx.globalAlpha = pulse;
      gctx.drawImage(IMG.supply, s.x, s.y, s.w, s.h);
      /* "TIẾP CẬN" hint text */
      gctx.globalAlpha = pulse * 0.9;
      gctx.font = 'bold 10px "Share Tech Mono", monospace';
      gctx.fillStyle = '#f0e080';
      gctx.textAlign = 'center';
      gctx.fillText('TIẾP CẬN', s.x + s.w / 2, s.y - 6);
      gctx.textAlign = 'left';
    }
    gctx.restore();
  });

  /* Cannon */
  const cannonY = GAME_H - 55 - st.cannon.h;
  const flash = st.invincible > 0 && st.invincible % 8 < 4;
  if (!st.over || !flash) {
    gctx.save();
    if (flash) gctx.globalAlpha = 0.35;
    gctx.drawImage(IMG.cannon, st.cannon.x - 26, cannonY, st.cannon.w, st.cannon.h);
    gctx.restore();
  }

  /* Muzzle flash */
  if (timestamp - lastShot < 80) {
    gctx.save();
    gctx.globalAlpha = 0.9;
    gctx.beginPath();
    gctx.arc(st.cannon.x, cannonY - 2, 7, 0, Math.PI * 2);
    gctx.fillStyle = '#ffffa0';
    gctx.fill();
    gctx.restore();
  }

  /* Explosions */
  st.explosions.forEach(ex => {
    const t = ex.life / ex.maxLife;
    const r = ex.maxR * (1.3 - t * 0.4);
    gctx.beginPath();
    gctx.arc(ex.x, ex.y, r, 0, Math.PI * 2);
    gctx.fillStyle = ex.colorA + Math.floor(t * 200).toString(16).padStart(2, '0');
    gctx.fill();
    gctx.beginPath();
    gctx.arc(ex.x, ex.y, r * 0.45, 0, Math.PI * 2);
    gctx.fillStyle = ex.colorB + Math.floor(t * 180).toString(16).padStart(2, '0');
    gctx.fill();
  });

  /* Particles */
  st.particles.forEach(p => {
    const t = p.life / p.maxLife;
    gctx.beginPath();
    gctx.arc(p.x, p.y, p.r * t, 0, Math.PI * 2);
    gctx.fillStyle = p.color + Math.floor(t * 200).toString(16).padStart(2, '0');
    gctx.fill();
  });

  /* Wave watermark */
  gctx.fillStyle = 'rgba(180,130,40,0.45)';
  gctx.font = '14px "Share Tech Mono", monospace';
  gctx.textAlign = 'right';
  gctx.fillText('ĐỢT ' + st.wave, GAME_W - 10, GAME_H - 12);
  gctx.textAlign = 'left';

  if (!st.over) {
    animFrame = requestAnimationFrame(gameLoop);
  }
}

/* ── Init ─────────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
  loadPersisted();
  preloadAssets();
});