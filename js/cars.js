// Maşın modelləri. Ön tərəf +x istiqamətidir, ölçülər metrdir.
import * as THREE from '../vendor/three.module.min.js';

export const CARS = {
  q07: { name: 'Changan Q07', color: 0x12b5a6, css: '#1fd1bf' },
  sport: { name: 'İdman maşını', color: 0xff4b1f, css: '#ff6a3d' },
};
export const otherCar = (id) => (id === 'q07' ? 'sport' : 'q07');

const FONT = '"Arial Narrow", "Roboto Condensed", Arial, sans-serif';

const mat = {
  black: new THREE.MeshStandardMaterial({ color: 0x0c0e11, roughness: 0.6 }),
  tyre: new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9 }),
  rim: new THREE.MeshStandardMaterial({ color: 0xc9d0d6, metalness: 0.85, roughness: 0.25 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0x0b1117, metalness: 0.3, roughness: 0.06, clearcoat: 1 }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xdfe5ea, metalness: 1, roughness: 0.18 }),
  white: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf2f8ff, emissiveIntensity: 1.6 }),
  red: new THREE.MeshStandardMaterial({ color: 0xff1626, emissive: 0xff1020, emissiveIntensity: 1.3 }),
  flame: new THREE.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
};

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function drawPlate(g, w, h, text) {
  g.fillStyle = '#10131a'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#f6f7f4'; g.fillRect(6, 6, w - 12, h - 12);
  const s = 58, x = 12;
  ['#0092bc', '#e4002b', '#00af66'].forEach((c, i) => { g.fillStyle = c; g.fillRect(x, 20 + i * 13, s, 13); });
  g.fillStyle = '#10131a';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `bold 34px ${FONT}`;
  g.fillText('AZ', x + s / 2, h - 34);
  g.fillRect(x + s + 8, 12, 4, h - 24);
  const left = x + s + 18, room = w - left - 16;
  let size = 96;
  do { g.font = `bold ${size}px ${FONT}`; size -= 4; } while (size > 20 && g.measureText(text).width > room);
  g.fillText(text, left + room / 2, h / 2 + 5);
}

function decal(text, w, h, color = '#f4f7f9') {
  const tex = canvasTexture(512, Math.round((512 * h) / w), (g, W, H) => {
    g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = H;
    do { g.font = `bold ${size}px ${FONT}`; size -= 2; } while (size > 8 && g.measureText(text).width > W * 0.96);
    g.fillText(text, W / 2, H / 2 + size * 0.05);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }));
}

// Yan profildən gövdə: sıxılmış həcm; taper yuxarı hissəni daraldır.
function profile(points, width, material, { wheels, bevel = 0.07, taper = 0, belt = 0 } = {}) {
  const s = new THREE.Shape();
  s.moveTo(points[0][0], points[0][1]);
  for (const p of points.slice(1)) p.length === 4 ? s.quadraticCurveTo(...p) : s.lineTo(...p);
  if (wheels) { // alt xətt arxadan önə gedir, təkər tağları kəsilir
    for (const [x, y, r] of wheels) {
      const base = points[0][1], dx = Math.sqrt(Math.max(0.01, r * r - (y - base) ** 2));
      s.lineTo(x - dx, base);
      s.absarc(x, y, r, Math.PI + Math.asin((y - base) / r), -Math.asin((y - base) / r), true);
    }
  }
  s.closePath();
  const depth = width - bevel * 2;
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 4, curveSegments: 14 });
  geo.translate(0, 0, -depth / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 1 - Math.max(0, p.getY(i) - belt) * taper;
    p.setZ(i, p.getZ(i) * k);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, material);
  m.castShadow = true;
  return m;
}

function box(g, material, sx, sy, sz, x, y, z, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material);
  m.position.set(x, y, z);
  m.rotation.z = rz;
  g.add(m);
  return m;
}

function wheel(r, spokes) {
  const steer = new THREE.Group(), spin = new THREE.Group();
  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.27, 28), mat.tyre);
  tyre.rotation.x = Math.PI / 2;
  tyre.castShadow = true;
  spin.add(tyre);
  for (const z of [-0.137, 0.137]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.7, 0.022, 6, 28), mat.rim);
    ring.position.z = z;
    spin.add(ring);
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      const b = box(spin, mat.rim, r * 0.68, 0.055, 0.02, Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36, z);
      b.rotation.z = a;
    }
  }
  steer.add(spin);
  steer.userData.spin = spin;
  return steer;
}

function buildQ07(g, paint) {
  const wheels = [[-1.45, 0.42, 0.5], [1.45, 0.42, 0.5]];
  g.add(profile([
    [2.3, 0.3], [2.4, 0.38], [2.42, 0.84], [2.4, 1.0, 2.2, 1.04], [1.7, 1.13, 1.15, 1.16],
    [-2.05, 1.2], [-2.36, 1.19, -2.38, 1.06], [-2.42, 0.6], [-2.36, 0.3],
  ], 1.92, paint, { wheels, bevel: 0.12 }));
  // Krossoverə xas qara təkər tağları
  for (const [x, y, r] of wheels) for (const z of [-0.95, 0.95]) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(r + 0.02, 0.045, 8, 24, Math.PI * 1.06), mat.black);
    arch.position.set(x, y, z);
    arch.rotation.z = -Math.PI * 0.03;
    g.add(arch);
  }
  // Salon: maili ön şüşə, arxaya enən dam xətti
  g.add(profile([
    [1.4, 1.1], [0.62, 1.68], [0.3, 1.76, -0.2, 1.77], [-1.35, 1.72], [-1.8, 1.66, -2.28, 1.14],
  ], 1.76, mat.glass, { taper: 0.24, belt: 1.12, bevel: 0.05 }));
  // "Üzən" dam: gövdədən qara dirəklərlə ayrılır
  g.add(profile([
    [0.66, 1.69], [0.3, 1.81, -0.2, 1.82], [-1.35, 1.79], [-1.8, 1.75, -2.08, 1.56], [-1.8, 1.65, -1.35, 1.7], [-0.2, 1.75],
  ], 1.8, paint, { taper: 0.24, belt: 1.12, bevel: 0.03 }));
  box(g, mat.black, 0.34, 0.035, 1.4, -2.08, 1.62, 0, 0.12);
  // Qara alt kənarlar
  for (const z of [-0.93, 0.93]) {
    box(g, mat.black, 1.85, 0.16, 0.08, 0, 0.34, z);
    box(g, mat.chrome, 3.2, 0.022, 0.03, -0.35, 1.185, z * 0.93);
    for (const x of [0.35, -0.7]) box(g, mat.chrome, 0.24, 0.025, 0.02, x, 1.0, z * 1.03); // gizli qulplar
    const mirror = box(g, paint, 0.2, 0.14, 0.2, 0.95, 1.29, z * 1.04);
    mirror.castShadow = true;
  }
  // Ön: bütöv LED zolaq, bölünmüş faralar, aşağıda hava girişi
  box(g, mat.black, 0.05, 0.1, 1.66, 2.4, 0.9, 0);
  box(g, mat.white, 0.05, 0.035, 1.6, 2.412, 0.92, 0);
  for (const z of [-0.68, 0.68]) {
    box(g, mat.black, 0.06, 0.2, 0.26, 2.4, 0.68, z);
    box(g, mat.white, 0.07, 0.07, 0.17, 2.405, 0.7, z);
  }
  box(g, mat.black, 0.06, 0.16, 1.1, 2.4, 0.42, 0);
  const front = decal('CHANGAN', 0.72, 0.12);
  front.position.set(2.432, 0.79, 0); front.rotation.y = Math.PI / 2; g.add(front);
  // Arxa: bütöv işıq zolağı və yazılar
  box(g, mat.black, 0.05, 0.13, 1.68, -2.385, 1.02, 0);
  box(g, mat.red, 0.05, 0.055, 1.62, -2.4, 1.02, 0);
  box(g, mat.black, 0.06, 0.2, 1.5, -2.4, 0.4, 0);
  const brand = decal('CHANGAN', 0.7, 0.12);
  brand.position.set(-2.432, 0.88, 0); brand.rotation.y = -Math.PI / 2; g.add(brand);
  const badge = decal('Q07', 0.3, 0.13);
  badge.position.set(-2.432, 0.86, 0.64); badge.rotation.y = -Math.PI / 2; g.add(badge);
  return { wheels, r: 0.42, track: 0.83, spokes: 5, front: [2.45, 0.6], rear: [-2.45, 0.66] };
}

function buildSport(g, paint) {
  const wheels = [[-1.4, 0.36, 0.43], [1.45, 0.36, 0.43]];
  g.add(profile([
    [2.34, 0.18], [2.42, 0.28], [2.38, 0.6, 2.1, 0.7], [1.6, 0.9, 0.9, 0.9],
    [-1.5, 0.94], [-2.2, 0.95], [-2.38, 0.9], [-2.4, 0.5], [-2.3, 0.18],
  ], 1.92, paint, { wheels, bevel: 0.1 }));
  g.add(profile([
    [1.1, 0.85], [0.25, 1.17], [-0.1, 1.24, -0.5, 1.22], [-1.2, 1.14, -1.9, 0.9],
  ], 1.56, mat.glass, { taper: 0.5, belt: 0.8, bevel: 0.05 }));
  g.add(profile([
    [0.3, 1.19], [-0.1, 1.27, -0.5, 1.25], [-1.0, 1.18], [-0.5, 1.19],
  ], 1.5, paint, { taper: 0.5, belt: 0.8, bevel: 0.02 }));
  for (const z of [-0.3, 0.3]) box(g, mat.black, 0.9, 0.012, 0.16, 1.4, 0.872, z, -0.1);
  for (const z of [-0.95, 0.95]) {
    box(g, mat.black, 1.9, 0.09, 0.1, 0, 0.2, z);
    box(g, mat.black, 0.5, 0.2, 0.04, -0.72, 0.62, z * 1.0, 0.2);
    box(g, paint, 0.16, 0.1, 0.18, 0.75, 0.93, z * 0.98);
    box(g, mat.black, 0.08, 0.26, 0.05, -2.05, 1.05, z * 0.68);
    box(g, mat.white, 0.3, 0.035, 0.36, 2.17, 0.665, z * 0.72, -0.4);
    box(g, mat.red, 0.05, 0.06, 0.55, -2.39, 0.76, z * 0.62);
  }
  box(g, paint, 0.42, 0.045, 1.8, -2.08, 1.2, 0, -0.08).castShadow = true;
  box(g, mat.black, 0.06, 0.15, 1.5, 2.38, 0.26, 0);
  box(g, mat.black, 0.06, 0.22, 1.5, -2.38, 0.3, 0);
  for (const z of [-0.22, 0.22]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.12, 16), mat.chrome);
    pipe.rotation.z = Math.PI / 2; pipe.position.set(-2.43, 0.3, z); g.add(pipe);
  }
  return { wheels, r: 0.36, track: 0.84, spokes: 7, front: [2.45, 0.4], rear: [-2.44, 0.55] };
}

export function createCar(id) {
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color: CARS[id].color, metalness: 0.35, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08 });
  const spec = (id === 'q07' ? buildQ07 : buildSport)(g, paint);

  const wheels = [];
  for (const [x, y] of spec.wheels) for (const z of [-spec.track, spec.track]) {
    const w = wheel(spec.r, spec.spokes);
    w.position.set(x, y, z);
    w.userData.front = x > 0;
    g.add(w);
    wheels.push(w);
  }

  const plateMat = new THREE.MeshStandardMaterial({ roughness: 0.45 });
  for (const [[x, y], ry] of [[spec.front, 1], [spec.rear, -1]]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.195), plateMat);
    p.position.set(x, y, 0);
    p.rotation.y = (ry * Math.PI) / 2;
    g.add(p);
  }

  const flames = [-0.45, 0.45].map((z) => {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.5, 12).translate(0, 0.75, 0), mat.flame);
    f.rotation.z = Math.PI / 2;
    f.position.set(-2.4, 0.35, z);
    f.visible = false;
    g.add(f);
    return f;
  });

  return {
    group: g, id,
    setPlate(text) {
      plateMat.map?.dispose();
      plateMat.map = canvasTexture(512, 128, (c, w, h) => drawPlate(c, w, h, text));
      plateMat.needsUpdate = true;
    },
    animate(dt, speed, steer, boosting) {
      for (const w of wheels) {
        w.userData.spin.rotation.z -= (speed / spec.r) * dt;
        if (w.userData.front) w.rotation.y = -steer * 0.5;
      }
      for (const f of flames) { f.visible = boosting; f.scale.y = 0.7 + Math.random() * 0.6; }
    },
  };
}

// Maşının üstündəki ad və nömrə
export function createLabel(name, plate, css) {
  const tex = canvasTexture(512, 150, (g, w, h) => {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.strokeStyle = 'rgba(6,14,20,.85)';
    let size = 74;
    do { g.font = `bold ${size}px ${FONT}`; size -= 3; } while (size > 20 && g.measureText(name).width > w - 24);
    g.lineWidth = 14; g.strokeText(name, w / 2, 46);
    g.fillStyle = css; g.fillText(name, w / 2, 46);
    g.font = `bold 48px ${FONT}`;
    const pw = g.measureText(plate).width + 36;
    g.fillStyle = '#10131a'; g.fillRect((w - pw) / 2 - 4, 90, pw + 8, 58);
    g.fillStyle = '#f6f7f4'; g.fillRect((w - pw) / 2, 94, pw, 50);
    g.fillStyle = '#10131a'; g.fillText(plate, w / 2, 121);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.renderOrder = 10;
  s.center.set(0.5, 0);
  s.userData.dispose = () => { tex.dispose(); s.material.dispose(); };
  return s;
}
