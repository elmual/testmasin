// İşə salmaq: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, step, restart, FIELD, BALL_R, WIN_SCORE, CAR } from '../js/physics.js';

const playing = () => { const w = createWorld(); w.phase = 'play'; w.timer = 0; return w; };
const none = [{}, {}];

test('qol yalnız top xətti tam keçəndə sayılır', () => {
  const w = playing();
  w.ball.x = FIELD.HL + BALL_R - 0.05;
  step(w, none);
  assert.deepEqual(w.score, [0, 0]);
  w.ball.x = FIELD.HL + BALL_R + 0.1;
  step(w, none);
  assert.deepEqual(w.score, [1, 0]);
  for (let i = 0; i < 60; i++) step(w, none);
  assert.deepEqual(w.score, [1, 0], 'bir qol bir dəfə sayılır');
});

test('sol qapıya qol ikinci oyunçuya yazılır', () => {
  const w = playing();
  w.ball.x = -FIELD.HL - BALL_R - 0.1;
  step(w, none);
  assert.deepEqual(w.score, [0, 1]);
});

test('düz sürən maşın topu qapıya vurur', () => {
  const w = playing();
  w.cars[1].z = 15;
  for (let i = 0; i < 600 && w.phase === 'play'; i++) step(w, [{ f: 1 }, {}]);
  assert.equal(w.score[0], 1);
});

test('5 qolda oyun bitir, sonra yenidən başlayır', () => {
  const w = playing();
  for (let g = 0; g < WIN_SCORE; g++) {
    while (w.phase !== 'play') step(w, none);
    w.ball.x = FIELD.HL + BALL_R + 0.1;
    step(w, none);
  }
  for (let i = 0; i < 400; i++) step(w, none);
  assert.equal(w.phase, 'over');
  assert.deepEqual(w.score, [5, 0]);
  restart(w);
  assert.equal(w.phase, 'countdown');
  assert.deepEqual(w.score, [0, 0]);
});

// Topu qovan sadə sürücü: topun arxasına keçir, sonra rəqib qapıya doğru vurur.
function chaser(w, i, mem) {
  const c = w.cars[i], b = w.ball, g = i ? -FIELD.HL : FIELD.HL;
  const d = Math.hypot(g - b.x, b.z) || 1, ux = (g - b.x) / d, uz = -b.z / d;
  const behind = (b.x - c.x) * ux + (b.z - c.z) * uz > 1.5;
  const tx = behind ? b.x - ux : b.x - ux * 7, tz = behind ? b.z - uz : b.z - uz * 7 + (c.z > b.z ? 4 : -4);
  let e = Math.atan2(tz - c.z, tx - c.x) - c.a;
  e = Math.atan2(Math.sin(e), Math.cos(e));
  mem.slow = Math.hypot(c.vx, c.vz) < 1.5 ? mem.slow + 1 : 0;
  if (mem.slow > 40) { mem.back = 45; mem.slow = 0; }
  if (mem.back-- > 0) return { b: 1, l: e > 0, r: e < 0 };
  return { f: 1, l: e < -0.08, r: e > 0.08, h: Math.abs(e) > 1.6 };
}

test('adi oyunda qollar vurulur və top uzun müddət ilişmir', () => {
  const w = playing(), mem = [{ slow: 0, back: 0 }, { slow: 0, back: 0 }];
  let goals = 0, was = 'play', still = 0, worst = 0;
  for (let i = 0; i < 60 * 60 * 20; i++) {
    if (w.phase === 'over') restart(w);
    step(w, [chaser(w, 0, mem[0]), chaser(w, 1, mem[1])]);
    if (w.phase === 'goal' && was !== 'goal') goals++;
    was = w.phase;
    still = w.phase === 'play' && Math.hypot(w.ball.vx, w.ball.vz) < 0.5 ? still + 1 : 0;
    worst = Math.max(worst, still);
  }
  console.log(`20 dəqiqədə ${goals} qol, topun ən uzun dayanması ${(worst / 60).toFixed(1)} s`);
  assert.ok(goals >= 20);
  assert.ok(worst < 60 * 15);
});

test('təsadüfi sürüşdə heç nə meydançadan çıxmır', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const w = playing();
  let inputs = none;
  for (let i = 0; i < 60 * 60 * 20; i++) {
    if (i % 25 === 0) inputs = [0, 1].map(() => ({ f: rnd() < 0.8, b: rnd() < 0.15, l: rnd() < 0.35, r: rnd() < 0.35, h: rnd() < 0.1, s: rnd() < 0.4 }));
    if (w.phase === 'over') restart(w);
    step(w, inputs);
    const inGoal = Math.abs(w.ball.x) > FIELD.HL;
    assert.ok(Number.isFinite(w.ball.x + w.ball.y + w.ball.z));
    assert.ok(Math.abs(w.ball.z) <= FIELD.HW && w.ball.y > 0 && w.ball.y < FIELD.CEIL);
    assert.ok(Math.abs(w.ball.x) <= FIELD.HL + FIELD.GD);
    if (inGoal) assert.ok(Math.abs(w.ball.z) <= FIELD.GW && w.ball.y <= FIELD.GH);
    for (const c of w.cars) {
      assert.ok(Math.abs(c.z) < FIELD.HW && Math.abs(c.x) < FIELD.HL + FIELD.GD, `maşın ${c.x},${c.z}`);
      if (Math.abs(c.x) > FIELD.HL + 0.5) assert.ok(Math.abs(c.z) < FIELD.GW + CAR.W);
    }
  }
});
