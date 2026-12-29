import { createWorld, step, restart, snapshot, STEP } from './physics.js';
import { createScene } from './scene.js';
import { CARS, otherCar } from './cars.js';
import * as net from './net.js';

const $ = (id) => document.getElementById(id);
const KEYS = ['f', 'b', 'l', 'r', 'h', 's'];
const PHASES = ['countdown', 'play', 'goal', 'over'];

const cleanName = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 16);
const cleanPlate = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 10);

// Otaq kodunun ilk hərfi qoşulan oyunçuya hansı maşının qaldığını bildirir.
const room = (new URLSearchParams(location.hash.slice(1)).get('room') || '').replace(/[^a-z0-9]/g, '').slice(0, 20);
const isGuest = room.length > 1;
addEventListener('hashchange', () => location.reload());

let scene;
try { scene = createScene($('view')); }
catch (e) {
  console.error(e);
  $('error').textContent = 'Bu brauzerdə 3D qrafika (WebGL) işləmir. Başqa brauzerlə və ya aparat sürətləndirməsini açaraq yoxla.';
}

let session = null, peerLink = null; // session: net.host/net.join nəticəsi
let world = null, me = null, players = null, mySide = 0;
let guestInput = {}, guestSeq = 0;
const input = Object.fromEntries(KEYS.map((k) => [k, 0]));

// ---------- Ekranlar ----------
const show = (s) => { document.body.dataset.screen = s; };
const myCar = () => (isGuest ? (room[0] === 's' ? 'sport' : 'q07') : new FormData($('form')).get('car'));
const preview = () => scene?.setGarage(myCar(), cleanPlate($('plate').value) || '10-AA-777');

try {
  $('name').value = cleanName(localStorage.getItem('mf-name'));
  $('plate').value = cleanPlate(localStorage.getItem('mf-plate'));
} catch { /* yaddaş bağlıdır */ }

if (isGuest) {
  $('carPick').hidden = true;
  $('go').textContent = 'Oyuna qoşul';
  $('intro').textContent = `Dostun səni oyuna çağırır. Sənin maşının: ${CARS[myCar()].name}.`;
}
$('form').addEventListener('input', preview);
preview();

$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = cleanName($('name').value), plate = cleanPlate($('plate').value);
  $('error').textContent = !name ? 'Oyunçu adını yaz.' : !plate ? 'Maşının nömrəsini yaz.' : '';
  if (!name || !plate) return;
  try { localStorage.setItem('mf-name', name); localStorage.setItem('mf-plate', plate); } catch { /* yaddaş bağlıdır */ }
  me = { name, plate, car: myCar() };
  isGuest ? joinRoom() : openRoom();
});

// Düymə HTML-də bağlıdır: oyun yüklənməmiş forma göndərilməsin.
$('go').disabled = !scene;

function backToSetup(message = '') {
  const s = session;
  session = peerLink = world = players = null;
  s?.destroy();
  $('error').textContent = message;
  big('');
  show('setup');
  preview();
}
$('cancel').onclick = $('leave').onclick = () => backToSetup();
addEventListener('pagehide', () => { peerLink?.close(); session?.destroy(); });

$('copy').onclick = async () => {
  $('link').select();
  try { await navigator.clipboard.writeText($('link').value); }
  catch { document.execCommand('copy'); }
  $('copy').textContent = 'Kopyalandı';
  setTimeout(() => { $('copy').textContent = 'Linki kopyala'; }, 1800);
};

// ---------- Şəbəkə ----------
function openRoom() {
  const code = net.randomCode(otherCar(me.car)[0]);
  mySide = 0;
  $('share').hidden = true;
  $('waitTitle').textContent = 'Otaq hazırlanır…';
  show('wait');
  const mine = session = net.host(code, {
    onReady() {
      if (session !== mine || peerLink) return;
      $('link').value = `${location.origin}${location.pathname}#room=${code}`;
      $('waitTitle').textContent = 'Rəqib gözlənilir';
      $('share').hidden = false;
    },
    onJoin(l, m) {
      if (session !== mine) return;
      peerLink = l;
      guestInput = {}; guestSeq = 0;
      players = [me, { name: cleanName(m.name) || 'Rəqib', plate: cleanPlate(m.plate) || '00-XX-000', car: otherCar(me.car) }];
      l.send({ t: 'welcome', players });
      world = createWorld();
      startMatch();
    },
    onMessage(m) {
      if (m.t === 'i' && m.q > guestSeq) {
        guestSeq = m.q;
        guestInput = Object.fromEntries(KEYS.map((k) => [k, m[k] ? 1 : 0]));
      } else if (m.t === 'again') playAgain();
    },
    onClose() {
      if (session !== mine) return;
      peerLink = world = null;
      big('');
      $('waitTitle').textContent = 'Rəqib oyundan çıxdı';
      show('wait');
      preview();
    },
    onError(type) { if (session === mine) backToSetup(net.errorText(type)); },
  });
}

function joinRoom() {
  mySide = 1;
  $('share').hidden = true;
  $('waitTitle').textContent = 'Oyuna qoşulur…';
  show('wait');
  let full = false;
  const mine = session = net.join(room, {
    onOpen(l) {
      if (session !== mine) return;
      peerLink = l;
      l.send({ t: 'hello', name: me.name, plate: me.plate });
    },
    onMessage(m) {
      if (session !== mine) return;
      if (m.t === 'full') full = true;
      else if (m.t === 'welcome' && Array.isArray(m.players) && m.players.length === 2) {
        const car = m.players[0]?.car === 'sport' ? 'sport' : 'q07';
        players = m.players.map((p, i) => ({ name: cleanName(p?.name) || 'Oyunçu', plate: cleanPlate(p?.plate), car: i ? otherCar(car) : car }));
        startMatch();
      } else if (m.t === 's' && players && validSnap(m)) pushSnap(m);
    },
    onClose() { if (session === mine) backToSetup(full ? net.errorText('full') : 'Rəqiblə bağlantı kəsildi. Yenidən qoşulmağa cəhd edə bilərsən.'); },
    onError(type) { if (session === mine) backToSetup(net.errorText(type)); },
  });
}

const nums = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
const validSnap = (m) => Number.isFinite(m.n) && Number.isFinite(m.r) && PHASES.includes(m.p) &&
  nums(m.s, 2) && nums(m.b, 3) && Array.isArray(m.c) && m.c.length === 2 && m.c.every((c) => nums(c, 7));

function playAgain() {
  if (world) { if (world.phase === 'over') restart(world); }
  else peerLink?.send({ t: 'again' });
}
$('again').onclick = playAgain;

// ---------- Matç ----------
let snaps = [], offset = null, seenPhase = '', seenTimer = -1;

function startMatch() {
  snaps = []; offset = null; seenPhase = ''; seenTimer = -1;
  scene.startMatch(players);
  players.forEach((p, i) => {
    const t = $('team' + i);
    t.querySelector('b').textContent = p.name + (i === mySide ? ' (sən)' : '');
    t.querySelector('small').textContent = p.plate;
    t.style.setProperty('--c', CARS[p.car].css);
  });
  document.activeElement?.blur();
  show('match');
}

function pushSnap(s) {
  if (snaps.length && s.n <= snaps[snaps.length - 1].n) return; // gecikmiş paket
  const o = performance.now() / 1000 - s.n;
  offset = offset === null || o < offset ? o : offset + (o - offset) * 0.02;
  snaps.push(s);
  if (snaps.length > 90) snaps.shift();
}

function currentView() {
  if (!snaps.length) return null;
  const t = performance.now() / 1000 - offset - (world ? 0.03 : 0.1);
  while (snaps.length > 2 && snaps[1].n <= t) snaps.shift();
  const [a, b] = snaps;
  if (!b) return a;
  const k = Math.max(0, Math.min(1, (t - a.n) / (b.n - a.n)));
  // Mərkəzə qayıdış sıçrayışdır, hamarlanmır.
  if (a.p !== b.p && b.p === 'countdown') return k < 1 ? a : b;
  const mix = (x, y) => x.map((v, i) => v + (y[i] - v) * k);
  return { ...(k < 1 ? a : b), b: mix(a.b, b.b), c: a.c.map((c, i) => mix(c, b.c[i])) };
}

function big(text, sub = '', side = -1) {
  const el = $('big');
  el.classList.remove('show', 'goal');
  if (!text) return;
  el.querySelector('strong').textContent = text;
  el.querySelector('span').textContent = sub;
  if (side >= 0) { el.style.setProperty('--c', CARS[players[side].car].css); void el.offsetWidth; el.classList.add('goal'); }
  el.classList.add('show');
}

function updateHud(v) {
  $('s0').textContent = v.s[0];
  $('s1').textContent = v.s[1];
  $('boost').querySelector('i').style.transform = `scaleX(${v.c[mySide][4] / 100})`;
  const sec = v.p === 'countdown' ? Math.max(1, Math.ceil(v.r)) : 0;
  if (v.p === seenPhase && sec === seenTimer) return;
  const changed = v.p !== seenPhase, was = seenPhase;
  seenPhase = v.p; seenTimer = sec;
  if (v.p === 'countdown') { big(String(sec)); if (document.body.dataset.screen === 'over') show('match'); }
  else if (!changed) return;
  else if (v.p === 'play') {
    big('Başla!');
    setTimeout(() => { if (seenPhase === 'play') big(''); }, 700);
  } else if (v.p === 'goal' && players[v.l]) {
    big('QOL!', `${players[v.l].name} hesabı ${v.s[0]}:${v.s[1]} etdi`, v.l);
    if (was) scene.celebrate(v.l);
  } else if (v.p === 'over') {
    big('');
    const w = v.s[0] > v.s[1] ? 0 : 1;
    $('winner').textContent = w === mySide ? 'Qalib sənsən!' : `${players[w].name} qalib gəldi`;
    $('final').textContent = `${players[0].name} ${v.s[0]}:${v.s[1]} ${players[1].name}`;
    show('over');
  }
}

// ---------- İdarə ----------
const MAP = {
  KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l',
  KeyD: 'r', ArrowRight: 'r', Space: 'h', ShiftLeft: 's', ShiftRight: 's',
};
let seq = 0;
const sendInput = () => { if (!world && players) peerLink?.sendLive({ t: 'i', q: ++seq, ...input }); };
function setKey(k, on) {
  if (input[k] === on) return;
  input[k] = on;
  sendInput();
}
const inMatch = () => document.body.dataset.screen === 'match';
addEventListener('keydown', (e) => {
  const k = MAP[e.code];
  if (!k || !inMatch()) return;
  e.preventDefault();
  setKey(k, 1);
});
addEventListener('keyup', (e) => { const k = MAP[e.code]; if (k) setKey(k, 0); });
const releaseAll = () => {
  KEYS.forEach((k) => setKey(k, 0));
  document.querySelectorAll('#touch .on').forEach((b) => b.classList.remove('on'));
};
addEventListener('blur', releaseAll);
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
for (const b of document.querySelectorAll('#touch button')) {
  const set = (on) => (e) => { e.preventDefault(); b.classList.toggle('on', !!on); setKey(b.dataset.k, on); };
  b.addEventListener('pointerdown', set(1));
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, set(0));
  b.addEventListener('contextmenu', (e) => e.preventDefault());
}

// ---------- Dövrlər ----------
// Saat Worker-dədir: host başqa tabda olanda da oyun rəqib üçün donmur.
const clock = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 1000 / 60)'], { type: 'text/javascript' })));
let lastTick = performance.now(), acc = 0, ticks = 0;
clock.onmessage = () => {
  const now = performance.now();
  acc = Math.min(0.25, acc + (now - lastTick) / 1000);
  lastTick = now;
  ticks++;
  if (!peerLink || !players) { acc = 0; return; }
  if (!world) { if (ticks % 3 === 0) sendInput(); return; }
  let moved = false;
  while (acc >= STEP) {
    step(world, [input, guestInput]);
    pushSnap(snapshot(world));
    acc -= STEP;
    moved = true;
  }
  if (moved && ticks % 2 === 0) peerLink.sendLive(snapshot(world));
};

let lastFrame = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  const screen = document.body.dataset.screen;
  const v = screen === 'match' || screen === 'over' ? currentView() : null;
  if (v) updateHud(v);
  scene.render(v, dt);
}
if (scene) requestAnimationFrame(frame);
