// Oyunun qaydaları və fizikası. DOM və Three.js yoxdur, ona görə Node-da test olunur.
// Oxlar: x meydançanın uzunluğu, z eni, y yuxarı. Maşının istiqaməti (cos a, sin a).

export const FIELD = { HL: 34, HW: 21, CUT: 8, GW: 6, GH: 5, GD: 5.5, CEIL: 16 };
export const BALL_R = 1.5;
export const CAR = { L: 2.42, W: 0.98, H: 1.6 }; // yarım uzunluq, yarım en, hündürlük
export const WIN_SCORE = 5;
export const STEP = 1 / 60;

const POST_R = 0.18;
const NO_INPUT = { f: 0, b: 0, l: 0, r: 0, h: 0, s: 0 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const newCar = () => ({ x: 0, z: 0, a: 0, vx: 0, vz: 0, w: 0, steer: 0, boost: 100, boosting: false });

export function createWorld() {
  const w = {
    time: 0, phase: 'countdown', timer: 3, score: [0, 0], last: -1,
    cars: [newCar(), newCar()],
    ball: { x: 0, y: BALL_R, z: 0, vx: 0, vy: 0, vz: 0 },
  };
  kickoff(w);
  return w;
}

export function kickoff(w) {
  w.cars.forEach((c, i) => Object.assign(c, newCar(), { x: i ? 18 : -18, a: i ? Math.PI : 0 }));
  Object.assign(w.ball, { x: 0, y: BALL_R, z: 0, vx: 0, vy: 0, vz: 0 });
  w.phase = 'countdown';
  w.timer = 3;
}

export function restart(w) {
  w.score = [0, 0];
  w.last = -1;
  kickoff(w);
}

export function step(w, inputs, dt = STEP) {
  w.time += dt;
  if (w.phase === 'countdown') {
    w.timer -= dt;
    if (w.timer <= 0) { w.phase = 'play'; w.timer = 0; }
    return;
  }
  if (w.phase === 'goal') {
    w.timer -= dt;
    if (w.timer <= 0) {
      if (Math.max(...w.score) >= WIN_SCORE) { w.phase = 'over'; w.timer = 0; }
      else { kickoff(w); return; }
    }
  }

  const [a, b] = w.cars;
  w.cars.forEach((c, i) => driveCar(c, w.phase === 'over' ? NO_INPUT : inputs[i] || NO_INPUT, dt));
  collideCars(a, b);
  w.cars.forEach(carWalls);
  moveBall(w.ball, dt);
  w.cars.forEach((c) => hitBall(c, w.ball));
  ballWalls(w.ball);
  // Top divara sıxılıbsa, maşın geri itələnir ki, içindən keçməsin.
  w.cars.forEach((c) => { blockCar(c, w.ball); carWalls(c); });

  if (w.phase === 'play' && Math.abs(w.ball.x) - BALL_R > FIELD.HL) {
    const side = w.ball.x > 0 ? 0 : 1; // 0-cı oyunçu sağdakı qapıya vurur
    w.score[side]++;
    w.last = side;
    w.phase = 'goal';
    w.timer = 3.2;
  }
}

function driveCar(c, inp, dt) {
  const cos = Math.cos(c.a), sin = Math.sin(c.a);
  let vf = c.vx * cos + c.vz * sin;
  let vl = -c.vx * sin + c.vz * cos;
  const throttle = (inp.f ? 1 : 0) - (inp.b ? 1 : 0);
  c.boosting = !!(inp.s && inp.f && c.boost > 0);
  c.boost = clamp(c.boost + (c.boosting ? -38 : 13) * dt, 0, 100);

  const max = c.boosting ? 33 : 22;
  if (throttle > 0 && vf < max) vf = Math.min(max, vf + (vf < 0 ? 42 : c.boosting ? 32 : 19) * dt);
  else if (throttle < 0 && vf > -12) vf = Math.max(-12, vf - (vf > 0 ? 42 : 16) * dt);
  vf *= Math.exp(-(inp.h ? 1.3 : throttle ? 0.12 : 0.8) * dt);
  if (vf > max) vf *= Math.exp(-1.5 * dt);
  vl *= Math.exp(-(inp.h ? 1.6 : 9) * dt);

  const want = (inp.r ? 1 : 0) - (inp.l ? 1 : 0);
  c.steer += (want - c.steer) * Math.min(1, 12 * dt);
  const grip = clamp(Math.abs(vf) / 7, 0, 1) * (vf < 0 ? -1 : 1);
  const target = c.steer * grip * (inp.h ? 3.7 : 2.6);
  c.w += (target - c.w) * Math.min(1, 10 * dt);
  c.a += c.w * dt;

  c.vx = vf * cos - vl * sin;
  c.vz = vf * sin + vl * cos;
  c.x += c.vx * dt;
  c.z += c.vz * dt;
}

function corners(c) {
  const cos = Math.cos(c.a), sin = Math.sin(c.a);
  return [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, j]) => [
    c.x + i * CAR.L * cos - j * CAR.W * sin,
    c.z + i * CAR.L * sin + j * CAR.W * cos,
  ]);
}

// Maşını (nx,nz) boyunca d qədər itələyir və divara doğru sürəti söndürür.
function pushCar(c, nx, nz, d, bounce = 0.25) {
  c.x += nx * d;
  c.z += nz * d;
  const vn = c.vx * nx + c.vz * nz;
  if (vn < 0) { c.vx -= (1 + bounce) * vn * nx; c.vz -= (1 + bounce) * vn * nz; }
}

function carWalls(c) {
  const { HL, HW, CUT, GW, GD } = FIELD;
  for (let i = 0; i < 4; i++) {
    const [px, pz] = corners(c)[i];
    const sx = Math.sign(px) || 1, sz = Math.sign(pz) || 1;
    const ax = Math.abs(px), az = Math.abs(pz);
    if (az > HW) pushCar(c, 0, -sz, az - HW);
    const cut = (ax + az - (HL + HW - CUT)) * Math.SQRT1_2;
    if (cut > 0) pushCar(c, -sx * Math.SQRT1_2, -sz * Math.SQRT1_2, cut);
    if (ax > HL) {
      if (az < GW) { if (ax > HL + GD) pushCar(c, -sx, 0, ax - HL - GD); }
      else if (ax - HL < az - GW || Math.abs(c.x) < HL - CAR.L) pushCar(c, -sx, 0, ax - HL);
      else pushCar(c, 0, -sz, az - GW);
    }
  }
  // Qapı dirəkləri
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const h = boxContact(c, sx * HL, sz * GW, POST_R);
    if (h) pushCar(c, -h.nx, -h.nz, h.depth);
  }
}

// Maşın qutusu ilə dairənin üfüqi toqquşması; normal maşından dairəyə baxır.
function boxContact(c, x, z, r) {
  const cos = Math.cos(c.a), sin = Math.sin(c.a);
  const dx = x - c.x, dz = z - c.z;
  const lx = dx * cos + dz * sin, lz = -dx * sin + dz * cos;
  const qx = clamp(lx, -CAR.L, CAR.L), qz = clamp(lz, -CAR.W, CAR.W);
  let nx = lx - qx, nz = lz - qz, depth;
  const d = Math.hypot(nx, nz);
  if (d >= r) return null;
  if (d > 1e-6) { nx /= d; nz /= d; depth = r - d; }
  else {
    const ox = CAR.L - Math.abs(lx), oz = CAR.W - Math.abs(lz);
    if (ox < oz) { nx = Math.sign(lx) || 1; nz = 0; depth = ox + r; }
    else { nx = 0; nz = Math.sign(lz) || 1; depth = oz + r; }
  }
  return { nx: nx * cos - nz * sin, nz: nx * sin + nz * cos, depth };
}

function collideCars(a, b) {
  const axes = [a.a, a.a + Math.PI / 2, b.a, b.a + Math.PI / 2];
  let best = Infinity, nx = 0, nz = 0;
  const dx = b.x - a.x, dz = b.z - a.z;
  const reach = (c, x, z) =>
    CAR.L * Math.abs(Math.cos(c.a) * x + Math.sin(c.a) * z) +
    CAR.W * Math.abs(-Math.sin(c.a) * x + Math.cos(c.a) * z);
  for (const t of axes) {
    const x = Math.cos(t), z = Math.sin(t), d = dx * x + dz * z;
    const overlap = reach(a, x, z) + reach(b, x, z) - Math.abs(d);
    if (overlap <= 0) return;
    if (overlap < best) { best = overlap; const s = d < 0 ? -1 : 1; nx = x * s; nz = z * s; }
  }
  a.x -= nx * best / 2; a.z -= nz * best / 2;
  b.x += nx * best / 2; b.z += nz * best / 2;
  const vn = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
  if (vn >= 0) return;
  const j = -vn * 0.75;
  a.vx -= nx * j; a.vz -= nz * j;
  b.vx += nx * j; b.vz += nz * j;
  const spin = clamp((dx * nz - dz * nx) * j * 0.08, -4, 4);
  a.w -= spin; b.w -= spin;
}

function moveBall(b, dt) {
  b.vy -= 22 * dt;
  const onGround = b.y < BALL_R + 0.05;
  const drag = Math.exp(-(onGround ? 0.45 : 0.1) * dt);
  b.vx *= drag; b.vz *= drag;
  const sp = Math.hypot(b.vx, b.vy, b.vz);
  if (sp > 48) { const k = 48 / sp; b.vx *= k; b.vy *= k; b.vz *= k; }
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
}

function bounceBall(b, nx, ny, nz, depth, e) {
  b.x += nx * depth; b.y += ny * depth; b.z += nz * depth;
  const vn = b.vx * nx + b.vy * ny + b.vz * nz;
  if (vn < 0) { const j = (1 + e) * vn; b.vx -= j * nx; b.vy -= j * ny; b.vz -= j * nz; }
}

function hitBall(c, b) {
  const top = b.y - CAR.H;
  // Top maşının damına düşəndə yuxarı sıçrayır.
  if (top > 0) {
    const cos = Math.cos(c.a), sin = Math.sin(c.a), dx = b.x - c.x, dz = b.z - c.z;
    const lx = dx * cos + dz * sin, lz = -dx * sin + dz * cos;
    const ex = lx - clamp(lx, -CAR.L, CAR.L), ez = lz - clamp(lz, -CAR.W, CAR.W);
    const d = Math.hypot(ex, top, ez);
    if (d >= BALL_R) return;
    const wx = (ex * cos - ez * sin) / d, wz = (ex * sin + ez * cos) / d;
    strike(c, b, wx, top / d, wz, BALL_R - d);
    return;
  }
  const h = boxContact(c, b.x, b.z, BALL_R);
  if (h) strike(c, b, h.nx, 0, h.nz, h.depth);
}

function strike(c, b, nx, ny, nz, depth) {
  b.x += nx * depth; b.y += ny * depth; b.z += nz * depth;
  const vn = (b.vx - c.vx) * nx + b.vy * ny + (b.vz - c.vz) * nz;
  if (vn >= 0) return;
  const j = -vn * 1.45; // maşın topdan çox ağırdır
  b.vx += nx * j; b.vy += ny * j; b.vz += nz * j;
  if (-vn > 5) b.vy += Math.min(9, -vn * 0.28);
  c.vx -= nx * j * 0.1; c.vz -= nz * j * 0.1;
}

function blockCar(c, b) {
  if (b.y > CAR.H + 0.3) return;
  const h = boxContact(c, b.x, b.z, BALL_R);
  if (h && h.depth > 1e-4) pushCar(c, -h.nx, -h.nz, h.depth, 0);
}

function ballWalls(b) {
  const { HL, HW, CUT, GW, GH, GD, CEIL } = FIELD, r = BALL_R, e = 0.7;
  if (b.y < r) {
    const slow = Math.abs(b.vy) < 1.2;
    bounceBall(b, 0, 1, 0, r - b.y, slow ? 0 : 0.62);
  }
  if (b.y > CEIL - r) bounceBall(b, 0, -1, 0, b.y - CEIL + r, 0.4);
  const sx = Math.sign(b.x) || 1, sz = Math.sign(b.z) || 1;
  if (Math.abs(b.z) > HW - r) bounceBall(b, 0, 0, -sz, Math.abs(b.z) - HW + r, e);
  const cut = (Math.abs(b.x) + Math.abs(b.z) - (HL + HW - CUT)) * Math.SQRT1_2 + r;
  if (cut > 0 && Math.abs(b.x) < HL) bounceBall(b, -sx * Math.SQRT1_2, 0, -sz * Math.SQRT1_2, cut, e);

  const ax = Math.abs(b.x);
  if (ax + r <= HL) return;
  if (ax > HL) { // qapının içi: tor topu yumşaq saxlayır
    if (Math.abs(b.z) > GW - r) bounceBall(b, 0, 0, -sz, Math.abs(b.z) - GW + r, 0.2);
    if (b.y > GH - r) bounceBall(b, 0, -1, 0, b.y - GH + r, 0.2);
    if (ax > HL + GD - r) bounceBall(b, -sx, 0, 0, ax - HL - GD + r, 0.15);
    return;
  }
  if (Math.abs(b.z) >= GW || b.y >= GH) { bounceBall(b, -sx, 0, 0, ax + r - HL, e); return; }
  // Top qapı ağzındadır: yalnız dirəklərə və üst tirə dəyə bilər.
  const ex = b.x - sx * HL;
  const ez = b.z - sz * GW, dz = Math.hypot(ex, ez);
  if (dz < r && dz > 1e-6) bounceBall(b, ex / dz, 0, ez / dz, r - dz, e);
  const ey = b.y - GH, dy = Math.hypot(ex, ey);
  if (dy < r && dy > 1e-6) bounceBall(b, ex / dy, ey / dy, 0, r - dy, e);
}

const r3 = (v) => Math.round(v * 1000) / 1000;

export function snapshot(w) {
  return {
    t: 's', n: r3(w.time), p: w.phase, r: r3(w.timer), s: [...w.score], l: w.last,
    c: w.cars.map((c) => [r3(c.x), r3(c.z), r3(c.a), r3(c.steer), r3(c.boost), c.boosting ? 1 : 0,
      r3(c.vx * Math.cos(c.a) + c.vz * Math.sin(c.a))]),
    b: [r3(w.ball.x), r3(w.ball.y), r3(w.ball.z)],
  };
}
