// Meydança, işıq, ümumi kamera və qol effekti.
import * as THREE from '../vendor/three.module.min.js';
import { FIELD, BALL_R } from './physics.js';
import { CARS, createCar, createLabel } from './cars.js';

const { HL, HW, CUT, GW, GH, GD } = FIELD;

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.background = skyTexture();
  scene.fog = new THREE.Fog(0x9cc4d8, 110, 260);
  scene.environment = environment(renderer);
  scene.environmentIntensity = 0.55;
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 400);

  scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x3c5a34, 0.9));
  const sun = new THREE.DirectionalLight(0xffe9c8, 2.6);
  sun.position.set(-34, 46, 26);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 36, bottom: -36, near: 5, far: 130 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);

  buildPitch(scene);
  buildWalls(scene);
  buildStands(scene);

  const goalMats = [-1, 1].map((s) => buildGoal(scene, s));
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 40, 28),
    new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.45 }));
  ball.castShadow = true;
  scene.add(ball);

  const cars = { q07: createCar('q07'), sport: createCar('sport') };
  for (const c of Object.values(cars)) { c.setPlate(''); scene.add(c.group); }

  const confetti = buildConfetti(scene);
  let mode = 'garage', garageCar = 'q07', order = ['q07', 'sport'], labels = [];
  let time = 0, first = true;
  const lastBall = new THREE.Vector3(), delta = new THREE.Vector3(), axis = new THREE.Vector3(), q = new THREE.Quaternion();
  const look = new THREE.Vector3(), want = new THREE.Vector3();
  let dist = 60;

  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();

  function garageFrame() {
    for (const c of Object.values(cars)) c.group.visible = c.id === garageCar;
    const car = cars[garageCar];
    car.group.position.set(0, 0, 0);
    car.group.rotation.y = time * 0.3; // ön və arxa nömrə növbə ilə görünür
    car.animate(0, 0, 0.5, false);
    ball.position.set(-4.2, BALL_R, -3.6);
    const a = 0.75, wide = camera.aspect > 1;
    const d = wide ? 11.5 : 15;
    camera.position.set(Math.cos(a) * d, 2.9, Math.sin(a) * d);
    camera.lookAt(0, 0.7, 0);
    // Panel solda (telefonda aşağıda) durur, maşın boş qalan hissəyə çəkilir.
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (wide) camera.setViewOffset(w, h, -w * 0.19, 0, w, h);
    else camera.setViewOffset(w, h, 0, h * 0.33, w, h);
  }

  function matchFrame(v, dt) {
    if (camera.view?.enabled) camera.clearViewOffset(); // seçim ekranının sürüşdürülmüş kadrı
    v.c.forEach(([x, z, a, steer, , boosting, speed], i) => {
      const car = cars[order[i]];
      car.group.visible = true;
      car.group.position.set(x, 0, z);
      car.group.rotation.y = -a;
      car.animate(dt, speed, steer, !!boosting);
    });
    ball.position.set(...v.b);
    delta.subVectors(ball.position, lastBall);
    if (delta.length() < 4) {
      axis.set(delta.z, 0, -delta.x);
      const len = axis.length();
      if (len > 1e-5) ball.quaternion.premultiply(q.setFromAxisAngle(axis.divideScalar(len), len / BALL_R));
    }
    lastBall.copy(ball.position);
    frameCamera(v, dt);
    labels.forEach((l, i) => {
      const s = camera.position.distanceTo(cars[order[i]].group.position) * 0.115;
      l.scale.set(s, s * (150 / 512), 1);
      l.position.set(v.c[i][0], 2.4, v.c[i][1]);
    });
  }

  // Hər iki maşın və top kadra sığan ən yaxın məsafəni tapır.
  function frameCamera(v, dt) {
    const pts = [...v.c.map(([x, z]) => [x, 0.8, z]), v.b];
    const mid = (k) => (Math.min(...pts.map((p) => p[k])) + Math.max(...pts.map((p) => p[k]))) / 2;
    want.set(mid(0), 0.5, mid(2));
    const el = 0.72, c = Math.cos(el), s = Math.sin(el);
    const ty = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), tx = ty * camera.aspect;
    const fit = (from, pad) => Math.max(30, ...pts.flatMap(([x, y, z]) => {
      const dx = Math.abs(x - from.x) + 4 * pad, dy = y - from.y, dz = z - from.z;
      const near = dy * s + dz * c, up = Math.abs(dy * c - dz * s) + 3 * pad;
      return [dx / (tx * 0.92) + near, up / (ty * 0.72) + near];
    }));
    const need = fit(want, 1);
    const k = first ? 1 : 1 - Math.exp(-3.2 * dt);
    look.lerp(want, k);
    dist += (need - dist) * (first ? 1 : 1 - Math.exp(-(need > dist ? 5 : 1.6) * dt));
    first = false;
    dist = Math.max(dist, fit(look, 0.8)); // kamera gecikəndə də heç kim kadrdan çıxmır
    camera.position.set(look.x, look.y + s * dist, look.z + c * dist);
    camera.lookAt(look);
  }

  return {
    setGarage(id, plate) {
      mode = 'garage';
      garageCar = id;
      cars[id].setPlate(plate);
      labels.forEach((l) => { scene.remove(l); l.userData.dispose(); });
      labels = [];
    },
    // players: [{name, plate, car}] — 0-cı oyunçu solda durur
    startMatch(players) {
      mode = 'match';
      first = true;
      labels.forEach((l) => { scene.remove(l); l.userData.dispose(); });
      order = players.map((p) => p.car);
      labels = players.map((p) => {
        cars[p.car].setPlate(p.plate);
        const l = createLabel(p.name, p.plate, CARS[p.car].css);
        scene.add(l);
        return l;
      });
      goalMats.forEach((m, i) => m.forEach((x) => x.color.set(CARS[order[i]].color)));
    },
    celebrate(side) { confetti.burst(side ? -HL : HL, CARS[order[side]].color); },
    render(view, dt) {
      time += dt;
      if (mode === 'match' && view) matchFrame(view, dt); else garageFrame();
      confetti.update(dt);
      renderer.render(scene, camera);
    },
  };
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function skyTexture() {
  return canvasTex(8, 512, (g) => {
    const s = g.createLinearGradient(0, 0, 0, 512);
    s.addColorStop(0, '#2f7fae'); s.addColorStop(0.55, '#9cc4d8'); s.addColorStop(1, '#f3d9b4');
    g.fillStyle = s; g.fillRect(0, 0, 8, 512);
  });
}

// Boyada parıltı üçün sadə işıq mühiti
function environment(renderer) {
  const s = new THREE.Scene();
  s.background = new THREE.Color(0x7fa6bd);
  const add = (color, sx, sy, sz, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshBasicMaterial({ color }));
    m.position.set(x, y, z);
    s.add(m);
  };
  add(0x2c4a2a, 60, 1, 60, 0, -6, 0);
  add(new THREE.Color(6, 6, 6), 26, 0.5, 5, 0, 14, -7);
  add(new THREE.Color(5, 4.6, 4), 26, 0.5, 5, 0, 14, 8);
  add(new THREE.Color(2.5, 2.2, 1.8), 1, 8, 24, -22, 6, 0);
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromScene(s, 0.03).texture;
  pm.dispose();
  return env;
}

function buildPitch(scene) {
  const S = 20, W = (HL + GD) * 2, H = HW * 2;
  const tex = canvasTex(W * S, H * S, (g) => {
    const n = 14, cw = (HL * 2 * S) / n, x0 = GD * S;
    g.fillStyle = '#2f7a35'; g.fillRect(0, 0, W * S, H * S);
    for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? '#37893c' : '#2f7a35'; g.fillRect(x0 + i * cw, 0, cw + 1, H * S); }
    for (let i = 0; i < 26000; i++) {
      g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,.07)' : 'rgba(220,255,170,.06)';
      g.fillRect(Math.random() * W * S, Math.random() * H * S, 2, 5);
    }
    g.translate((W / 2) * S, (H / 2) * S);
    g.scale(S, S);
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.fillStyle = g.strokeStyle; g.lineWidth = 0.22;
    g.beginPath(); g.moveTo(0, -HW); g.lineTo(0, HW); g.stroke();
    g.beginPath(); g.arc(0, 0, 6.5, 0, 7); g.stroke();
    g.beginPath(); g.arc(0, 0, 0.4, 0, 7); g.fill();
    for (const s of [-1, 1]) {
      g.strokeRect(s > 0 ? HL - 9 : -HL, -10.5, 9, 21);
      g.beginPath(); g.moveTo(s * HL, -HW + CUT); g.lineTo(s * HL, HW - CUT); g.stroke();
    }
  });
  tex.anisotropy = 8;
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
  pitch.rotation.x = -Math.PI / 2;
  pitch.receiveShadow = true;
  scene.add(pitch);
  const around = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x46606b, roughness: 1 }));
  around.rotation.x = -Math.PI / 2;
  around.position.y = -0.05;
  around.receiveShadow = true;
  scene.add(around);
}

function buildWalls(scene) {
  const X = HL - CUT, Z = HW - CUT;
  const segs = [
    [-X, -HW, X, -HW], [-X, HW, X, HW],
    ...[-1, 1].flatMap((s) => [
      [s * X, -HW, s * HL, -Z], [s * X, HW, s * HL, Z],
      [s * HL, -Z, s * HL, -GW - 0.2], [s * HL, GW + 0.2, s * HL, Z],
    ]),
  ];
  const board = new THREE.MeshStandardMaterial({ color: 0xf1f4f2, roughness: 0.5 });
  const rail = new THREE.MeshStandardMaterial({ color: 0x17313d, roughness: 0.5 });
  const glass = new THREE.MeshBasicMaterial({ color: 0xdff4ff, transparent: true, opacity: 0.09, depthWrite: false, side: THREE.DoubleSide });
  for (const [x1, z1, x2, z2] of segs) {
    const len = Math.hypot(x2 - x1, z2 - z1), a = -Math.atan2(z2 - z1, x2 - x1);
    const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2, n = Math.hypot(mx, mz);
    const put = (m, y) => { m.position.set(mx + (mx / n) * 0.15, y, mz + (mz / n) * 0.15); m.rotation.y = a; scene.add(m); };
    const b = new THREE.Mesh(new THREE.BoxGeometry(len + 0.2, 1, 0.25), board);
    b.castShadow = b.receiveShadow = true;
    put(b, 0.5);
    put(new THREE.Mesh(new THREE.BoxGeometry(len + 0.2, 0.12, 0.32), rail), 1.04);
    if (z1 + z2 <= 0) put(new THREE.Mesh(new THREE.PlaneGeometry(len, 3), glass), 2.6);
  }
}

function buildGoal(scene, side) {
  const g = new THREE.Group();
  const frame = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 });
  const floor = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, transparent: true, opacity: 0.35 });
  const bar = (x1, y1, z1, x2, y2, z2, r) => {
    const a = new THREE.Vector3(x1, y1, z1), b = new THREE.Vector3(x2, y2, z2);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 14), frame);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    m.castShadow = true;
    g.add(m);
  };
  for (const z of [-GW, GW]) {
    bar(0, 0, z, 0, GH, z, 0.2);
    bar(0, GH, z, GD, GH, z, 0.08);
    bar(GD, 0, z, GD, GH, z, 0.08);
  }
  bar(0, GH, -GW - 0.2, 0, GH, GW + 0.2, 0.2);
  bar(GD, GH, -GW, GD, GH, GW, 0.08);

  const net = canvasTex(64, 64, (c) => {
    c.strokeStyle = '#fff'; c.lineWidth = 5; c.strokeRect(0, 0, 64, 64);
  });
  net.wrapS = net.wrapT = THREE.RepeatWrapping;
  const panel = (w, h, x, y, z, rx, ry) => {
    const t = net.clone();
    t.repeat.set(w * 2, h * 2);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    g.add(m);
  };
  panel(GW * 2, GH, GD, GH / 2, 0, 0, Math.PI / 2);
  panel(GD, GH, GD / 2, GH / 2, -GW, 0, 0);
  panel(GD, GH, GD / 2, GH / 2, GW, 0, 0);
  panel(GD, GW * 2, GD / 2, GH, 0, Math.PI / 2, 0);
  const f = new THREE.Mesh(new THREE.PlaneGeometry(GD, GW * 2), floor);
  f.rotation.x = -Math.PI / 2;
  f.position.set(GD / 2, 0.02, 0);
  f.receiveShadow = true;
  g.add(f);
  g.position.x = side * HL;
  g.scale.x = side;
  // Güzgülənmiş qrupda üzlərin istiqaməti Three.js tərəfindən avtomatik düzəlir.
  scene.add(g);
  return [frame, floor];
}

function buildStands(scene) {
  const concrete = new THREE.MeshStandardMaterial({ color: 0x8fa3ab, roughness: 0.95 });
  const spots = [];
  const rows = 9;
  const stand = (len, x, z, ry) => {
    const g = new THREE.Group();
    for (let r = 0; r < rows; r++) {
      const h = 0.9 + r * 0.75;
      const b = new THREE.Mesh(new THREE.BoxGeometry(len, h, 1.3), concrete);
      b.position.set(0, h / 2, -r * 1.3);
      g.add(b);
    }
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    g.updateMatrixWorld();
    scene.add(g);
    for (let r = 0; r < rows; r++) for (let i = 0; i < len / 0.8 - 1; i++) {
      if (Math.random() < 0.16) continue;
      spots.push(new THREE.Vector3(-len / 2 + 0.8 + i * 0.8, 1.3 + r * 0.75, -r * 1.3).applyMatrix4(g.matrixWorld));
    }
  };
  stand(72, 0, -HW - 5, 0);
  stand(40, -HL - GD - 5, 0, Math.PI / 2);
  stand(40, HL + GD + 5, 0, -Math.PI / 2);
  const crowd = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.24, 0.45, 2, 6),
    new THREE.MeshStandardMaterial({ roughness: 0.9 }), spots.length);
  const palette = [0x12b5a6, 0xff4b1f, 0xf2f0e6, 0x1f3f54, 0xf4c542, 0xd9e4e8, 0x7a2f3b].map((c) => new THREE.Color(c));
  const m = new THREE.Matrix4();
  spots.forEach((p, i) => {
    crowd.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z));
    crowd.setColorAt(i, palette[(Math.random() * palette.length) | 0]);
  });
  scene.add(crowd);
}

// Klassik top: 12 qara ləkə ikosaedrin təpələrindədir
function ballTexture() {
  const W = 1024, H = 512, phi = (1 + Math.sqrt(5)) / 2;
  const v = [];
  for (const a of [-1, 1]) for (const b of [-phi, phi]) v.push([0, a, b], [a, b, 0], [b, 0, a]);
  const n = v.map((p) => p.map((x) => x / Math.hypot(1, phi)));
  return canvasTex(W, H, (g) => {
    const img = g.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const t = (y / H) * Math.PI, p = (x / W) * Math.PI * 2;
      const d = [Math.sin(t) * Math.cos(p), Math.cos(t), Math.sin(t) * Math.sin(p)];
      const s = n.map((q) => q[0] * d[0] + q[1] * d[1] + q[2] * d[2]).sort((a, b) => b - a);
      const seam = s[0] - s[1] < 0.018;
      const c = s[0] > 0.93 ? 24 : seam ? 120 : 246;
      const i = (y * W + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = c; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
}

function buildConfetti(scene) {
  const N = 260;
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.42, 0.26), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), N);
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);
  const bits = Array.from({ length: N }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler() }));
  const o = new THREE.Object3D();
  let life = 0;
  return {
    burst(x, color) {
      life = 4;
      mesh.visible = true;
      const colors = [new THREE.Color(color), new THREE.Color(0xffffff), new THREE.Color(0xffd23f)];
      bits.forEach((b, i) => {
        b.p.set(x, 2, (Math.random() - 0.5) * GW * 2);
        b.v.set(-Math.sign(x) * (3 + Math.random() * 16), 9 + Math.random() * 15, (Math.random() - 0.5) * 20);
        b.r.set(Math.random() * 6, Math.random() * 6, 0);
        mesh.setColorAt(i, colors[i % 3]);
      });
      mesh.instanceColor.needsUpdate = true;
    },
    update(dt) {
      if (life <= 0) return;
      life -= dt;
      mesh.visible = life > 0;
      bits.forEach((b, i) => {
        b.v.y -= 14 * dt;
        b.v.multiplyScalar(Math.exp(-1.1 * dt));
        b.p.addScaledVector(b.v, dt);
        if (b.p.y < 0.05) { b.p.y = 0.05; b.v.set(0, 0, 0); } else { b.r.x += 7 * dt; b.r.y += 5 * dt; }
        o.position.copy(b.p); o.rotation.copy(b.r); o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
