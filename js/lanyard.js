/* ==========================================================================
 * Lanyard — a plain-JS port of React Bits' Lanyard (JS + CSS variant).
 * A card hangs from a woven band: drag, stretch and throw it; click it to flip it over. A gentle breeze keeps it moving.
 * three.js is loaded on demand from a CDN as an ES module (dynamic import works from a classic script, also on file://).
 *
 * Usage: Lanyard.create(container, { frontImage, backImage, strapImage, cardColor, finish, metal, size, strapLength,
 *                                   strapWidth, breeze, onFlip(toBack) })  → Promise<api>
 *   api.flip(toBack)   turn the card to its back or front
 *   api.settle()       snap the card to hang still and straight (keeps the side it shows)
 *   api.freeze(true)   hide the card and stop the simulation (the band stays drawn); freeze(false) resumes
 *   api.cardRect()     the card's rectangle on screen, in px relative to the container
 * Additions to the original: onFlip, flip(), settle(), freeze(), cardRect().
 * ========================================================================== */
(function () {
  'use strict';
  const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';
  let threeLoading = null;

  function factory(THREE) {
    const CARD_SIZES = { portrait: [1.6, 2.25], landscape: [2.25, 1.6] };
    const ANCHORS = { left: 0.27, center: 0.5, right: 0.73 };
    const THICKNESS = 0.018, BEVEL = 0.007, JOINTS = 4, NODE_WEIGHT = 1 / 0.05, MAX_STEP = 1 / 960, ITERATIONS = 2, SAMPLES = 72, FOV = 24;
    const STRAP_WIDTH = 0.36, RING_RADIUS = 0.095, RING_TUBE = 0.0135, EYELET_RADIUS = 0.036, CLAMP_BODY = 0.15, FACE_WIDTH = 1024;
    const FINISHES = {
      glossy: { roughness: 0.42, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, foil: 0, anisotropy: 0 },
      matte: { roughness: 0.85, metalness: 0, clearcoat: 0, clearcoatRoughness: 0.6, foil: 0, anisotropy: 0 },
      holographic: { roughness: 0.3, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, foil: 1, anisotropy: 0 },
      metallic: { roughness: 0.36, metalness: 0.75, clearcoat: 0.5, clearcoatRoughness: 0.18, foil: 0, anisotropy: 0.7 }
    };
    const BAND_COLUMNS = [0, 0.07, 0.93, 1], BAND_BEND = [-0.95, -0.28, 0.28, 0.95], FLIP_SPIN = 9;
    const METALS = { silver: { color: '#d9dce2', roughness: 0.16 }, gold: { color: '#e4b965', roughness: 0.2 }, graphite: { color: '#4d4f55', roughness: 0.28 } };

    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const mix = (a, b, t) => a + (b - a) * t;
    const parseColor = (value, fallback) => {
      try {
        const ctx = document.createElement('canvas').getContext('2d');
        if (!ctx) return fallback;
        ctx.fillStyle = '#000000'; ctx.fillStyle = value;
        const r = ctx.fillStyle;
        if (r.startsWith('#')) { const n = parseInt(r.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }
        const p = r.match(/[\d.]+/g);
        return p && p.length >= 3 ? [p[0] / 255, p[1] / 255, p[2] / 255] : fallback;
      } catch (e) { return fallback; }
    };
    const luminance = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    const toCss = (c, a = 1) => `rgba(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)}, ${a})`;
    const seeded = start => { let s = start >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
    const traceRoundedRect = (path, x, y, w, h, radius) => {
      const r = Math.max(0, Math.min(radius, w / 2, h / 2)), k = r * 0.4477;
      path.moveTo(x + r, y); path.lineTo(x + w - r, y); path.bezierCurveTo(x + w - k, y, x + w, y + k, x + w, y + r);
      path.lineTo(x + w, y + h - r); path.bezierCurveTo(x + w, y + h - k, x + w - k, y + h, x + w - r, y + h);
      path.lineTo(x + r, y + h); path.bezierCurveTo(x + k, y + h, x, y + h - k, x, y + h - r);
      path.lineTo(x, y + r); path.bezierCurveTo(x, y + k, x + k, y, x + r, y);
    };
    const loadImage = (cache, url) => {
      if (!url) return Promise.resolve(null);
      if (cache.has(url)) return cache.get(url);
      const p = new Promise(res => { const im = new Image(); im.crossOrigin = 'anonymous'; im.decoding = 'async'; im.onload = () => res(im); im.onerror = () => res(null); im.src = url; });
      cache.set(url, p); return p;
    };
    const cardLayout = (orientation, cornerRadius) => {
      const [width, height] = CARD_SIZES[orientation] || CARD_SIZES.portrait;
      const radius = mix(0.03, Math.min(width, height) * 0.2, clamp(cornerRadius, 0, 1));
      const slot = { width: 0.34, height: 0.07, y: height / 2 - 0.13 }, ringY = height / 2 - 0.055;
      return { width, height, radius, slot, ringY, hangY: ringY + RING_RADIUS };
    };
    const buildCardGeometry = L => {
      const { width, height, radius, slot } = L;
      const outline = new THREE.Shape();
      traceRoundedRect(outline, -width / 2 + BEVEL, -height / 2 + BEVEL, width - BEVEL * 2, height - BEVEL * 2, Math.max(radius - BEVEL, 0.005));
      const hole = new THREE.Path();
      traceRoundedRect(hole, -slot.width / 2 - BEVEL, slot.y - slot.height / 2 - BEVEL, slot.width + BEVEL * 2, slot.height + BEVEL * 2, slot.height / 2 + BEVEL);
      outline.holes.push(hole);
      const body = new THREE.ExtrudeGeometry(outline, { depth: THICKNESS, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: BEVEL, bevelSegments: 5, curveSegments: 24 });
      body.translate(0, 0, -THICKNESS / 2);
      const face = new THREE.ShapeGeometry(outline, 24), pos = face.getAttribute('position'), uv = face.getAttribute('uv');
      for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + width / 2) / width, (pos.getY(i) + height / 2) / height);
      uv.needsUpdate = true;
      return { body, face };
    };
    const buildClampGeometry = width => {
      const shape = new THREE.Shape(), w = width * 1.16;
      traceRoundedRect(shape, -w / 2 + 0.014, -CLAMP_BODY / 2 + 0.014, w - 0.028, CLAMP_BODY - 0.028, 0.024);
      const g = new THREE.ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.014, bevelSegments: 6, curveSegments: 10 });
      g.translate(0, 0, -0.01); return g;
    };
    const buildBandGeometry = count => {
      const cols = BAND_COLUMNS.length, g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * cols * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * cols * 3), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * cols * 2), 2));
      const index = [];
      for (let i = 0; i < count - 1; i++) for (let c = 0; c < cols - 1; c++) { const a = i * cols + c; index.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1); }
      g.setIndex(index); return g;
    };
    const buildEnvironment = renderer => {
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0.035, 0.035, 0.04);
      const geo = new THREE.PlaneGeometry(1, 1), mats = [];
      const panel = (k, p, sc, rot = 0) => {
        const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k), side: THREE.DoubleSide }); mats.push(m);
        const mesh = new THREE.Mesh(geo, m); mesh.position.set(...p); mesh.scale.set(sc[0], sc[1], 1); mesh.lookAt(0, 0, 0); mesh.rotateZ(rot); scene.add(mesh);
      };
      panel(2.6, [0, 4.5, 8], [9, 4]); panel(6, [-5.5, 0.5, 7], [0.9, 14]); panel(4, [5, -0.5, 8], [0.6, 14]);
      panel(3.5, [0, -1, 9], [24, 0.35], Math.PI / 3); panel(2.5, [1, 2.5, 9], [24, 0.2], Math.PI / 3);
      panel(1.4, [0, 6, -6], [12, 4]); panel(0.5, [0, -7, 1], [16, 6]); panel(0.9, [8, 0, -2], [4, 10]);
      const pmrem = new THREE.PMREMGenerator(renderer), target = pmrem.fromScene(scene, 0.035);
      pmrem.dispose(); geo.dispose(); mats.forEach(m => m.dispose());
      return target;
    };
    const makeCanvasTexture = (canvas, aniso) => { const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t; };
    const normalFromHeight = (size, height, gain) => {
      const data = new Uint8Array(size * size * 4);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const nx = (height(x - 1, y) - height(x + 1, y)) * gain, ny = (height(x, y - 1) - height(x, y + 1)) * gain, l = Math.hypot(nx, ny, 1), i = (y * size + x) * 4;
        data[i] = ((nx / l) * 0.5 + 0.5) * 255; data[i + 1] = ((ny / l) * 0.5 + 0.5) * 255; data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255; data[i + 3] = 255;
      }
      const t = new THREE.DataTexture(data, size, size);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
      return t;
    };
    const buildGrainTexture = () => {
      const size = 128, rnd = seeded(7), field = Float32Array.from({ length: size * size }, () => rnd());
      const h = (x, y) => { let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += field[(((y + j) % size + size) % size) * size + (((x + i) % size + size) % size)]; return (s / 9) * 1.6; };
      const t = normalFromHeight(size, h, 1); t.repeat.set(5, 7); return t;
    };
    const buildWeaveTexture = () => {
      const size = 128, threads = 8, rnd = seeded(19), fiber = Float32Array.from({ length: size * size }, () => rnd());
      const profile = f => Math.sqrt(Math.max(0, 1 - 4 * f * f));
      const h = (x, y) => {
        const px = ((x % size) + size) % size, py = ((y % size) + size) % size, u = (px / size) * threads, v = (py / size) * threads;
        const cu = Math.floor(u), cv = Math.floor(v), fu = u - cu - 0.5, fv = v - cv - 0.5, lift = (cu + cv) % 2 === 0;
        const warp = profile(fu) * (0.55 + 0.45 * Math.cos(fv * Math.PI * (lift ? 1 : 0.6))), weft = profile(fv) * (0.55 + 0.45 * Math.cos(fu * Math.PI * (lift ? 0.6 : 1)));
        return (lift ? Math.max(warp, weft * 0.7) : Math.max(weft, warp * 0.7)) + fiber[py * size + px] * 0.08;
      };
      return normalFromHeight(size, h, 1.6);
    };
    const drawFitted = (ctx, im, w, h, fit) => {
      const sc = (fit === 'contain' ? Math.min : Math.max)(w / im.width, h / im.height), iw = im.width * sc, ih = im.height * sc;
      ctx.drawImage(im, (w - iw) / 2, (h - ih) / 2, iw, ih);
    };
    const paintFace = (canvas, im, color, fit) => {
      const ctx = canvas.getContext('2d'); if (!ctx) return;
      ctx.fillStyle = toCss(color); ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (im) drawFitted(ctx, im, canvas.width, canvas.height, fit);
    };
    const paintStrap = (canvas, im, color) => {
      const across = 192, along = im ? Math.max(64, Math.round((im.width / im.height) * across)) : across * 2;
      canvas.width = across; canvas.height = along;
      const ctx = canvas.getContext('2d'); if (!ctx) return along / across;
      ctx.fillStyle = toCss(color); ctx.fillRect(0, 0, across, along);
      if (im) { ctx.save(); ctx.translate(across, 0); ctx.rotate(Math.PI / 2); ctx.drawImage(im, 0, 0, along, across); ctx.restore(); return along / across; }
      const ink = luminance(color) > 0.5 ? [0, 0, 0] : [1, 1, 1];
      ctx.fillStyle = toCss(ink, 0.05); for (let y = 0; y < along; y += 4) ctx.fillRect(0, y, across, 1);
      ctx.fillStyle = toCss(ink, 0.2); for (let y = 0; y < along; y += 14) { ctx.fillRect(across * 0.075, y, 2, 8); ctx.fillRect(across * 0.925 - 2, y, 2, 8); }
      return along / across;
    };

    /* ---------- physics: a 4-joint band with a rigid card on the end (position-based, sub-stepped) ---------- */
    const createSimulation = () => {
      const vecs = () => Array.from({ length: JOINTS + 1 }, () => new THREE.Vector3());
      return { nodes: vecs(), previous: vecs(), velocities: vecs(), lengths: new Float64Array(JOINTS), impulses: new Float64Array(JOINTS), rest: 1, anchor: new THREE.Vector3(),
        body: { position: new THREE.Vector3(), previous: new THREE.Vector3(), velocity: new THREE.Vector3(), quaternion: new THREE.Quaternion(), previousQuaternion: new THREE.Quaternion(),
          angular: new THREE.Vector3(), mass: 1, inverseInertia: new THREE.Vector3(1, 1, 1), hang: new THREE.Vector3() },
        grab: null, turn: 0, twist: 0, twistRaw: 0, calm: 0 };
    };
    const S = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), d: new THREE.Vector3(), e: new THREE.Vector3(), f: new THREE.Vector3(), g: new THREE.Vector3(), pin: new THREE.Vector3(), q: new THREE.Quaternion(), r: new THREE.Quaternion() };
    const applyInverseInertia = (body, v, out) => {
      S.r.copy(body.quaternion).invert(); out.copy(v).applyQuaternion(S.r);
      out.set(out.x * body.inverseInertia.x, out.y * body.inverseInertia.y, out.z * body.inverseInertia.z);
      return out.applyQuaternion(body.quaternion);
    };
    const rotateBody = (q, w) => {
      const { x: qx, y: qy, z: qz, w: qw } = q;
      q.x += 0.5 * (w.x * qw + w.y * qz - w.z * qy); q.y += 0.5 * (w.y * qw + w.z * qx - w.x * qz);
      q.z += 0.5 * (w.z * qw + w.x * qy - w.y * qx); q.w += 0.5 * (-w.x * qx - w.y * qy - w.z * qz); q.normalize();
    };
    const bodyWeight = (body, r, n) => { const rn = S.c.crossVectors(r, n); return 1 / body.mass + rn.dot(applyInverseInertia(body, rn, S.d)); };
    const pushBody = (body, r, imp) => { body.position.addScaledVector(imp, 1 / body.mass); rotateBody(body.quaternion, applyInverseInertia(body, S.e.crossVectors(r, imp), S.f)); };
    const solveSegment = (sim, i, h, P) => {
      const { nodes, body } = sim, a = nodes[i], wa = i === 0 ? 0 : NODE_WEIGHT, last = i === JOINTS - 1, r = S.g;
      let b = nodes[i + 1];
      if (last) { r.copy(body.hang).applyQuaternion(body.quaternion); b = S.b.copy(body.position).add(r); }
      const delta = S.a.subVectors(b, a), len = delta.length(), stretch = len - sim.rest;
      if (stretch <= 0 || len < 1e-9) return;
      const n = delta.divideScalar(len), wb = last ? bodyWeight(body, r, n) : NODE_WEIGHT, rate = (len - sim.lengths[i]) / h;
      const tension = P.hold * Math.tanh((P.stiffness * stretch) / P.hold) + P.spring * stretch + P.bandDamping * Math.max(0, rate);
      const room = tension * h * h - sim.impulses[i];
      if (room <= 0) return;
      const lambda = Math.min(stretch / (wa + wb), room);
      sim.impulses[i] += lambda;
      if (wa) a.addScaledVector(n, lambda * wa);
      if (last) pushBody(body, r, n.multiplyScalar(-lambda)); else b.addScaledVector(n, -lambda * wb);
    };
    const solvePin = (body, grab, target) => {
      const r = S.g.copy(grab.local).applyQuaternion(body.quaternion), delta = S.a.copy(target).sub(body.position).sub(r), d = delta.length();
      if (d < 1e-9) return;
      const n = delta.divideScalar(d), lambda = d / bodyWeight(body, r, n);
      pushBody(body, r, n.multiplyScalar(lambda));
    };
    const placeHanging = (sim, L, intro) => {
      const { nodes, previous, velocities, body, anchor } = sim;
      nodes[0].copy(anchor);
      for (let i = 1; i <= JOINTS; i++) { nodes[i].copy(nodes[i - 1]); if (intro) nodes[i].x += sim.rest; else nodes[i].y -= sim.rest; }
      body.quaternion.identity();
      if (intro) body.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
      body.hang.set(0, L.hangY, 0);
      body.position.copy(nodes[JOINTS]).sub(S.a.copy(body.hang).applyQuaternion(body.quaternion));
      body.previous.copy(body.position); body.previousQuaternion.copy(body.quaternion);
      body.velocity.set(0, 0, 0); body.angular.set(0, 0, 0);
      for (let i = 0; i <= JOINTS; i++) { previous[i].copy(nodes[i]); velocities[i].set(0, 0, 0); }
      sim.lengths.fill(sim.rest); sim.turn = 0; sim.twist = 0; sim.twistRaw = 0; sim.calm = 0;
    };
    const configureSimulation = (sim, L, length) => {
      sim.rest = length / JOINTS;
      const t = THICKNESS + BEVEL * 2, body = sim.body;
      body.mass = 1;
      body.inverseInertia.set(12 / (L.height * L.height + t * t), 12 / (L.width * L.width + t * t), 12 / (L.width * L.width + L.height * L.height));
      body.hang.set(0, L.hangY, 0);
    };
    const stepSimulation = (sim, dt, P, time) => {
      const steps = Math.max(1, Math.ceil(dt / MAX_STEP - 1e-6)), h = dt / steps, { nodes, previous, velocities, body } = sim;
      const windX = P.breeze * (Math.sin(time * 0.53) * 0.7 + Math.sin(time * 1.31 + 1.7) * 0.3) * 3, windZ = P.breeze * Math.sin(time * 0.37 + 0.6) * 2;
      const grab = sim.grab, pin = S.pin, nodeDrag = Math.exp(-P.nodeDrag * h), linearDrag = Math.exp(-P.linearDrag * h), angularDrag = Math.exp(-P.angularDrag * h);
      for (let s = 0; s < steps; s++) {
        for (let i = 1; i < JOINTS; i++) { const v = velocities[i]; v.y -= P.gravity * h; v.x += windX * h; v.z += windZ * h; previous[i].copy(nodes[i]); nodes[i].addScaledVector(v, h); }
        body.previous.copy(body.position); body.previousQuaternion.copy(body.quaternion);
        const q = body.quaternion;
        if (grab) {
          const turn = S.q.copy(grab.rotation).multiply(S.r.copy(q).invert());
          if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
          const torque = S.a.set(turn.x, turn.y, turn.z).multiplyScalar(2 * P.grip);
          torque.addScaledVector(body.angular, -P.gripDamping);
          body.angular.addScaledVector(applyInverseInertia(body, torque, S.b), h);
        }
        const up = S.a.set(0, 1, 0).applyQuaternion(q), front = S.b.set(-up.x * up.z, -up.y * up.z, 1 - up.z * up.z);
        if (front.lengthSq() > 1e-3) {
          const facing = S.d.set(0, 0, 1).applyQuaternion(q), raw = Math.atan2(S.e.crossVectors(front, facing).dot(up), front.dot(facing));
          let turned = raw - sim.twistRaw;
          if (turned > Math.PI) turned -= Math.PI * 2; else if (turned < -Math.PI) turned += Math.PI * 2;
          sim.twist += turned; sim.twistRaw = raw;
        }
        if (!grab) { const spin = body.angular.dot(up); body.angular.addScaledVector(up, (P.twist * (sim.turn - sim.twist) - P.twistDamping * spin) * h); }
        body.velocity.y -= P.gravity * h; body.velocity.x += windX * 0.35 * h; body.velocity.z += windZ * 0.35 * h;
        body.position.addScaledVector(body.velocity, h);
        rotateBody(body.quaternion, S.f.copy(body.angular).multiplyScalar(h));
        sim.impulses.fill(0);
        if (grab) pin.lerpVectors(grab.from, grab.target, (s + 1) / steps);
        for (let it = 0; it < ITERATIONS; it++) { for (let i = 0; i < JOINTS; i++) solveSegment(sim, i, h, P); if (grab) solvePin(body, grab, pin); }
        for (let i = 1; i < JOINTS; i++) { const v = velocities[i].subVectors(nodes[i], previous[i]).divideScalar(h).multiplyScalar(nodeDrag); v.multiplyScalar(1 / (1 + P.nodeAir * v.length() * h)); }
        body.velocity.subVectors(body.position, body.previous).divideScalar(h);
        const dq = S.q.copy(body.previousQuaternion).invert().premultiply(body.quaternion);
        body.angular.set(dq.x, dq.y, dq.z).multiplyScalar((2 / h) * (dq.w < 0 ? -1 : 1));
        const normal = S.a.set(0, 0, 1).applyQuaternion(body.quaternion), across = body.velocity.dot(normal), along = S.b.copy(body.velocity).addScaledVector(normal, -across);
        along.multiplyScalar(1 / (1 + P.air * along.length() * h));
        body.velocity.copy(along).addScaledVector(normal, across / (1 + P.broadside * Math.abs(across) * h)).multiplyScalar(linearDrag);
        body.angular.multiplyScalar(angularDrag / (1 + P.spinAir * body.angular.length() * h));
        if (body.velocity.lengthSq() > 3600) body.velocity.setLength(60);
        if (body.angular.lengthSq() > 1600) body.angular.setLength(40);
        nodes[JOINTS].copy(body.hang).applyQuaternion(body.quaternion).add(body.position);
        for (let i = 0; i < JOINTS; i++) sim.lengths[i] = nodes[i].distanceTo(nodes[i + 1]);
      }
      if (grab) grab.from.copy(grab.target);
      let energy = body.velocity.lengthSq() + body.angular.lengthSq() * 0.3;
      for (let i = 1; i < JOINTS; i++) energy += velocities[i].lengthSq() * 0.05;
      sim.calm = energy < 2e-4 ? sim.calm + dt : 0;
    };

    /* ---------- the component ---------- */
    return function mount(container, opts) {
      const s = Object.assign({ frontImage: undefined, backImage: undefined, imageFit: 'cover', cardColor: '#ffffff', orientation: 'portrait', finish: 'glossy', cornerRadius: 0.3,
        size: 0.6, anchor: 'center', anchorPx: null, strapPx: 220, eventTarget: null, strapLength: 0.5, strapImage: undefined, strapColor: '#111111', strapWidth: 0.65, metal: 'silver', gravity: 1, damping: 0.5,
        elasticity: 0.5, breeze: 0.5, interactive: true, intro: true, onFlip: null }, opts || {});
      if (s.orientation !== 'landscape') s.orientation = 'portrait';
      if (s.imageFit !== 'contain') s.imageFit = 'cover';

      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.NeutralToneMapping;
      renderer.toneMappingExposure = 1;
      const canvas = renderer.domElement;
      canvas.className = 'lanyard-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      container.appendChild(canvas);

      const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      const scene = new THREE.Scene(), environment = buildEnvironment(renderer);
      scene.environment = environment.texture;
      const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
      const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(-2.5, 4, 6);
      const fill = new THREE.DirectionalLight(0xffffff, 0.35); fill.position.set(3, -1, 4);
      scene.add(key, fill);

      const imageCache = new Map(), images = { front: null, back: null, strap: null };
      const frontCanvas = document.createElement('canvas'), backCanvas = document.createElement('canvas'), strapCanvas = document.createElement('canvas');
      const frontTexture = makeCanvasTexture(frontCanvas, anisotropy), backTexture = makeCanvasTexture(backCanvas, anisotropy), strapTexture = makeCanvasTexture(strapCanvas, anisotropy);
      strapTexture.wrapS = THREE.ClampToEdgeWrapping; strapTexture.wrapT = THREE.RepeatWrapping;
      const grain = buildGrainTexture(), weave = buildWeaveTexture();
      const frontMaterial = new THREE.MeshPhysicalMaterial({ map: frontTexture, normalMap: grain, normalScale: new THREE.Vector2(0.06, 0.06) });
      const backMaterial = new THREE.MeshPhysicalMaterial({ map: backTexture, normalMap: grain, normalScale: new THREE.Vector2(0.06, 0.06) });
      const edgeMaterial = new THREE.MeshPhysicalMaterial(), metalMaterial = new THREE.MeshStandardMaterial({ metalness: 1 });
      const bandMaterial = new THREE.MeshPhysicalMaterial({ map: strapTexture, normalMap: weave, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.68, sheen: 1, sheenRoughness: 0.42,
        sheenColor: new THREE.Color(0.32, 0.32, 0.34), side: THREE.DoubleSide });

      const cardGroup = new THREE.Group();
      const bodyMesh = new THREE.Mesh(undefined, edgeMaterial), frontMesh = new THREE.Mesh(undefined, frontMaterial), backMesh = new THREE.Mesh(undefined, backMaterial);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(RING_RADIUS, RING_TUBE, 18, 72), metalMaterial);
      ring.rotation.y = Math.PI / 2 - 0.7;
      cardGroup.add(bodyMesh, frontMesh, backMesh, ring);
      scene.add(cardGroup);
      const bandGeometry = buildBandGeometry(SAMPLES), band = new THREE.Mesh(bandGeometry, bandMaterial);
      band.frustumCulled = false; scene.add(band);
      const clampGroup = new THREE.Group(), clampMesh = new THREE.Mesh(buildClampGeometry(STRAP_WIDTH), metalMaterial);
      clampMesh.position.y = EYELET_RADIUS + CLAMP_BODY / 2 - 0.004;
      const eyelet = new THREE.Mesh(new THREE.TorusGeometry(EYELET_RADIUS, 0.0105, 14, 40), metalMaterial);
      clampGroup.add(clampMesh, eyelet); scene.add(clampGroup);

      const sim = createSimulation(), controls = [], mouth = new THREE.Vector3(), tuck = new THREE.Vector3();
      const curve = new THREE.CatmullRomCurve3(controls, false, 'centripetal'), view = { width: 1, height: 1 };
      let layout = cardLayout(s.orientation, s.cornerRadius), strapScale = STRAP_WIDTH * clamp(s.strapWidth, 0.4, 2), tileRatio = 2;
      let raf = 0, last = performance.now(), time = 0, visible = true, alive = true, placed = false, hovering = false, press = null, frozen = false;
      const reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

      const paintFaces = () => {
        const color = parseColor(s.cardColor, [1, 1, 1]), w = FACE_WIDTH, h = Math.round((FACE_WIDTH * layout.height) / layout.width);
        frontCanvas.width = backCanvas.width = w; frontCanvas.height = backCanvas.height = h;
        paintFace(frontCanvas, images.front, color, s.imageFit);
        paintFace(backCanvas, images.back || images.front, color, s.imageFit);
        frontTexture.needsUpdate = true; backTexture.needsUpdate = true; start();
      };
      const repaintStrap = () => {
        tileRatio = paintStrap(strapCanvas, images.strap, parseColor(s.strapColor, [0.07, 0.07, 0.07]));
        weave.repeat.set(2, 2 * tileRatio); strapTexture.needsUpdate = true; start();
      };
      const frameView = () => {
        const aspect = view.width / view.height;
        let vh = layout.height / clamp(s.size, 0.15, 0.9);
        const minW = layout.width / 0.72;
        if (vh * aspect < minW) vh = minW / aspect;
        const vw = vh * aspect;
        camera.aspect = aspect;
        camera.position.set(0, 0, vh / 2 / Math.tan((FOV * Math.PI) / 360));
        camera.lookAt(0, 0, 0); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        let anchorX = ((ANCHORS[s.anchor] ?? 0.5) - 0.5) * vw, anchorY = vh / 2 + 0.2;
        let cardTop = vh / 2 - vh * mix(0.12, 0.42, clamp(s.strapLength, 0, 1));
        const a = s.anchorPx && s.anchorPx();                         // addition: hang from a point given in px, with a band of strapPx
        if (a) { anchorX = (a.x / view.width - 0.5) * vw; anchorY = (0.5 - a.y / view.height) * vh; cardTop = anchorY - (s.strapPx || 220) / view.height * vh; }
        const hangTop = cardTop + (layout.hangY - layout.height / 2);
        sim.anchor.set(anchorX, anchorY, 0);
        configureSimulation(sim, layout, anchorY - hangTop);
        sim.nodes[0].copy(sim.anchor); sim.previous[0].copy(sim.anchor);
      };
      const apply = () => {
        frameView();
        if (!placed && view.width > 2 && view.height > 2) { placeHanging(sim, layout, s.intro && !reducedMotion); placed = true; }   // wait for a real size (the host may start hidden)
        const finish = FINISHES[s.finish] || FINISHES.glossy, card = parseColor(s.cardColor, [1, 1, 1]);
        [frontMaterial, backMaterial].forEach(m => { m.roughness = finish.roughness; m.metalness = finish.metalness; m.clearcoat = finish.clearcoat; m.clearcoatRoughness = finish.clearcoatRoughness; m.anisotropy = finish.anisotropy; });
        edgeMaterial.color.setRGB(card[0] * 0.92, card[1] * 0.92, card[2] * 0.92, THREE.SRGBColorSpace);
        edgeMaterial.roughness = Math.min(finish.roughness, 0.35); edgeMaterial.metalness = finish.metalness; edgeMaterial.clearcoat = 1; edgeMaterial.clearcoatRoughness = 0.08;
        const m = METALS[s.metal] || METALS.silver; metalMaterial.color.set(m.color); metalMaterial.roughness = m.roughness;
        canvas.style.touchAction = s.interactive ? 'pan-y' : 'auto';
        start();
      };
      // the card's geometry and images only need building once
      { const g = buildCardGeometry(layout); bodyMesh.geometry = g.body; frontMesh.geometry = g.face; backMesh.geometry = g.face.clone();
        frontMesh.position.z = THICKNESS / 2 + BEVEL + 0.0006; backMesh.rotation.y = Math.PI; backMesh.position.z = -(THICKNESS / 2 + BEVEL + 0.0006);
        ring.position.set(0, layout.ringY, 0);
        clampMesh.geometry.dispose(); clampMesh.geometry = buildClampGeometry(strapScale); }

      const points = Array.from({ length: SAMPLES }, () => new THREE.Vector3()), sides = Array.from({ length: SAMPLES }, () => new THREE.Vector3());
      const bends = BAND_BEND.map(a => [Math.cos(a), Math.sin(a)]);
      const W = { tangent: new THREE.Vector3(), toCamera: new THREE.Vector3(), basis: new THREE.Matrix4(), up: new THREE.Vector3(), across: new THREE.Vector3(), facing: new THREE.Vector3(), end: new THREE.Vector3() };
      const updateBand = () => {
        const hang = sim.nodes[JOINTS], reach = EYELET_RADIUS + CLAMP_BODY + 0.05;
        let guide = JOINTS - 1;
        while (guide > 0 && sim.nodes[guide].distanceTo(hang) < reach * 1.1) guide--;
        const axis = W.up.subVectors(sim.nodes[guide], hang);
        if (axis.lengthSq() < 1e-8) axis.set(0, 1, 0).applyQuaternion(sim.body.quaternion);
        axis.normalize();
        mouth.copy(hang).addScaledVector(axis, reach); tuck.copy(hang).addScaledVector(axis, EYELET_RADIUS + CLAMP_BODY * 0.35);
        controls.length = 0;
        for (let i = 0; i <= guide; i++) controls.push(sim.nodes[i]);
        controls.push(mouth, tuck);
        curve.updateArcLengths();
        for (let i = 0; i < SAMPLES; i++) curve.getPointAt(i / (SAMPLES - 1), points[i]);
        const length = curve.getLength(), held = 1 - mouth.distanceTo(tuck) / Math.max(length, 0.001);
        const position = bandGeometry.getAttribute('position'), normal = bandGeometry.getAttribute('normal'), uv = bandGeometry.getAttribute('uv');
        const cols = BAND_COLUMNS.length, restLength = sim.rest * JOINTS, repeats = restLength / (strapScale * tileRatio);
        const width = strapScale / Math.pow(Math.max(1, length / Math.max(restLength, 0.001)), 0.35);
        const { tangent, toCamera, across, facing } = W;
        for (let i = 0; i < SAMPLES; i++) {
          tangent.subVectors(points[Math.min(SAMPLES - 1, i + 1)], points[Math.max(0, i - 1)]);
          if (tangent.lengthSq() < 1e-12) tangent.set(0, -1, 0);
          tangent.normalize();
          toCamera.subVectors(camera.position, points[i]).normalize();
          const side = sides[i].crossVectors(toCamera, tangent);
          if (side.lengthSq() < 1e-10) side.copy(i > 0 ? sides[i - 1] : S.a.set(1, 0, 0));
          side.normalize();
          if (i > 0 && side.dot(sides[i - 1]) < 0) side.negate();
          const angle = -sim.twist * Math.pow(Math.min(1, i / (SAMPLES - 1) / held), 1.3);
          facing.crossVectors(tangent, side);
          across.copy(side).multiplyScalar(Math.cos(angle)).addScaledVector(facing, Math.sin(angle));
          facing.crossVectors(tangent, across);
          const p = points[i], v = (1 - i / (SAMPLES - 1)) * repeats;
          for (let c = 0; c < cols; c++) {
            const k = i * cols + c, off = (BAND_COLUMNS[c] - 0.5) * width, [bc, bs] = bends[c];
            position.setXYZ(k, p.x + across.x * off, p.y + across.y * off, p.z + across.z * off);
            normal.setXYZ(k, facing.x * bc + across.x * bs, facing.y * bc + across.y * bs, facing.z * bc + across.z * bs);
            uv.setXY(k, BAND_COLUMNS[c], v);
          }
        }
        W.end.copy(across);
        position.needsUpdate = true; normal.needsUpdate = true; uv.needsUpdate = true;
        across.copy(W.end).addScaledVector(axis, -W.end.dot(axis)).normalize();
        facing.crossVectors(across, axis).normalize();
        W.basis.makeBasis(across, axis, facing);
        clampGroup.quaternion.setFromRotationMatrix(W.basis);
        clampGroup.position.copy(hang);
      };
      const render = () => {
        cardGroup.position.copy(sim.body.position); cardGroup.quaternion.copy(sim.body.quaternion);
        updateBand(); renderer.render(scene, camera);
      };
      const physics = () => {
        const gravity = 40 * clamp(s.gravity, 0, 3), weight = Math.max(gravity, 20), springy = clamp(s.elasticity, 0, 1), settle = clamp(s.damping, 0, 1);
        return { gravity, hold: weight * mix(2.2, 5.5, springy), stiffness: weight * 10 * JOINTS, spring: weight * mix(0.1, 0.4, springy) * JOINTS,
          bandDamping: weight * mix(0.3, 0.08, springy) * JOINTS, linearDrag: 0.25 * Math.pow(16, settle), angularDrag: 0.5 * Math.pow(12, settle),
          air: 0.15, broadside: 0.5, spinAir: 0.03, nodeDrag: 2, nodeAir: 0.2, twist: 30, twistDamping: 3, grip: 40, gripDamping: 6,
          breeze: reducedMotion ? 0 : clamp(s.breeze, 0, 1) };
      };
      const tick = now => {
        raf = 0;
        if (!alive) return;
        if (frozen || !placed) { if (placed) render(); return; }
        const dt = Math.min(1 / 30, Math.max(1 / 240, (now - last) / 1000));
        last = now; time += dt;
        const P = physics();
        stepSimulation(sim, dt, P, time);
        const b = sim.body;
        if (!Number.isFinite(b.position.x + b.position.y + b.position.z + b.quaternion.w)) { sim.grab = null; placeHanging(sim, layout, false); }
        render();
        const resting = sim.calm > 1.2 && !sim.grab && P.breeze === 0;
        if (visible && !resting) raf = requestAnimationFrame(tick);
      };
      function start() {
        if (raf || !visible || !alive) return;
        sim.calm = 0; last = performance.now(); raf = requestAnimationFrame(tick);
      }

      const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
      const toPointer = e => {
        const r = canvas.getBoundingClientRect();
        pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        raycaster.setFromCamera(pointer, camera);
      };
      const pickCard = () => { if (frozen) return null; cardGroup.updateMatrixWorld(); const hits = raycaster.intersectObjects([bodyMesh, frontMesh, backMesh], false); return hits[0] || null; };
      const setCursor = v => { const el = s.eventTarget || canvas; if (el.style.cursor !== v) el.style.cursor = v; };
      const flip = point => {
        const b = sim.body, up = S.a.set(0, 1, 0).applyQuaternion(b.quaternion);
        let dir = sim.turn > 0 ? -1 : 1;
        if (sim.turn === 0) { const away = S.c.subVectors(point, camera.position).normalize(); dir = S.b.subVectors(point, b.position).cross(away).dot(up) < 0 ? -1 : 1; }
        sim.turn = sim.turn === 0 ? Math.PI * dir : 0;
        b.angular.addScaledVector(up, FLIP_SPIN * dir);
        if (s.onFlip) s.onFlip(sim.turn !== 0);
      };
      // addition: with eventTarget the canvas lets every pointer through, and the card is picked from events on that element,
      // so the card can hang over other content without blocking it
      const target = s.eventTarget || canvas;
      if (s.eventTarget) canvas.style.pointerEvents = 'none';
      let lastGrab = 0;
      const onPointerDown = e => {
        if (!s.interactive || e.button > 0 || frozen) return;
        toPointer(e);
        const hit = pickCard(); if (!hit) return;
        sim.grab = { local: hit.point.clone().sub(sim.body.position).applyQuaternion(sim.body.quaternion.clone().invert()), rotation: sim.body.quaternion.clone(),
          reach: hit.distance, from: hit.point.clone(), target: hit.point.clone() };
        press = { x: e.clientX, y: e.clientY, time: performance.now(), point: hit.point.clone(), id: e.pointerId };
        lastGrab = performance.now();
        document.documentElement.style.userSelect = 'none'; const sel = window.getSelection && window.getSelection(); if (sel) sel.removeAllRanges();   // no text selection while dragging
        setCursor('grabbing'); e.preventDefault(); e.stopPropagation(); start();
      };
      const onPointerMove = e => {
        if (!s.interactive) return;
        if (sim.grab) {
          toPointer(e);
          if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) press = null;
          raycaster.ray.at(sim.grab.reach, sim.grab.target); start(); return;
        }
        if (e.pointerType === 'touch' || !target.contains(e.target)) { if (hovering) { hovering = false; setCursor(''); } return; }
        toPointer(e);
        hovering = !!pickCard(); setCursor(hovering ? 'grab' : '');
      };
      const onPointerUp = e => {
        if (!sim.grab) return;
        sim.grab = null; lastGrab = performance.now(); document.documentElement.style.userSelect = '';
        if (press && e.type === 'pointerup' && performance.now() - press.time < 450) flip(press.point);
        press = null;
        setCursor(hovering && e.pointerType !== 'touch' ? 'grab' : ''); start();
      };
      const onTouchStart = e => { if (!s.interactive || e.touches.length !== 1) return; toPointer(e.touches[0]); if (pickCard()) e.preventDefault(); };
      const onClick = e => { if (performance.now() - lastGrab < 600) { e.preventDefault(); e.stopPropagation(); } };   // a press on the card is not a click on what lies under it
      target.addEventListener('pointerdown', onPointerDown, true);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
      target.addEventListener('touchstart', onTouchStart, { passive: false, capture: true });
      target.addEventListener('click', onClick, true);

      const resize = () => {
        view.width = Math.max(1, container.clientWidth); view.height = Math.max(1, container.clientHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(view.width, view.height, false);
        apply(); render();
      };
      paintFaces(); repaintStrap();                                // (after the render loop exists)
      Promise.all([loadImage(imageCache, s.frontImage), loadImage(imageCache, s.backImage), loadImage(imageCache, s.strapImage)]).then(([f, b, st]) => {
        if (!alive) return; images.front = f; images.back = b; images.strap = st; paintFaces(); repaintStrap();
      });
      const ro = new ResizeObserver(resize); ro.observe(container);
      const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) start(); }); io.observe(container);
      const onVis = () => { if (!document.hidden) start(); };
      document.addEventListener('visibilitychange', onVis);
      resize();

      return {
        canvas,
        refresh() { resize(); },
        flip(toBack) {
          if ((sim.turn !== 0) === !!toBack) return;
          flip(S.c.copy(sim.body.position).add(S.d.set(0.4, 0, 0)).clone());
          start();
        },
        // hang still and straight, keeping the side it shows (used before swapping in the HTML form)
        settle() {
          const turn = sim.turn;
          placeHanging(sim, layout, false);
          sim.turn = turn; sim.twist = turn; sim.twistRaw = turn ? Math.PI : 0;
          sim.body.quaternion.setFromAxisAngle(S.a.set(0, 1, 0), turn);
          sim.body.previousQuaternion.copy(sim.body.quaternion);
          render();
        },
        freeze(on) {
          frozen = !!on; cardGroup.visible = !frozen;
          if (frozen) { cancelAnimationFrame(raf); raf = 0; render(); } else start();
        },
        cardRect() {
          cardGroup.position.copy(sim.body.position); cardGroup.quaternion.copy(sim.body.quaternion); cardGroup.updateMatrixWorld();
          const xs = [], ys = [];
          [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => {
            const v = new THREE.Vector3(a * layout.width / 2, b * layout.height / 2, 0).applyMatrix4(cardGroup.matrixWorld).project(camera);
            xs.push((v.x + 1) / 2 * view.width); ys.push((1 - v.y) / 2 * view.height);
          });
          const left = Math.min(...xs), top = Math.min(...ys);
          return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
        },
        destroy() {
          alive = false; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', onVis);
          window.removeEventListener('pointermove', onPointerMove); window.removeEventListener('pointerup', onPointerUp); window.removeEventListener('pointercancel', onPointerUp);
          renderer.dispose(); environment.dispose(); if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
        }
      };
    };
  }

  window.Lanyard = {
    create(container, opts) {
      if (!threeLoading) threeLoading = import(THREE_URL).then(factory);
      return threeLoading.then(mount => mount(container, opts));
    }
  };
})();
