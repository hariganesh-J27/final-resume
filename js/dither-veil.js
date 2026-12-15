/* ==========================================================================
 * Dither Veil — a plain-WebGL port of React Bits' <DitherVeil /> (reactbits.dev/animations/dither-veil),
 * adapted for the hero mountain: the photo is shown as a two-tone Floyd–Steinberg dither, and the pointer
 * "wipes" the real photo back in along a soft trail that lingers and fades. A click sends out a reveal
 * shockwave. Unlike the original it keeps the image's transparency (the cut-out sky stays see-through)
 * and needs no React or ogl.
 *
 * Usage: const veil = DitherVeil.mount(imgElement, options)  →  { intro(), burst(clientX, clientY) } or null
 * ========================================================================== */
(function () {
  'use strict';

  const FLOYD = [[1, 0, 7 / 16], [-1, 1, 3 / 16], [0, 1, 5 / 16], [1, 1, 1 / 16]];
  const MASK_SCALE = 0.5, MAX_BURSTS = 4, BURST_SECONDS = 1.2, HOLD = 1.6, INTRO_MS = 1300;

  const hexToRgb = hex => {
    let h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h.replace(/./g, c => c + c);
    const n = parseInt(h.slice(0, 6), 16);
    return Number.isNaN(n) ? [0, 0, 0] : [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  };

  // error diffusion on the CPU, once per size: luminance → 2 levels, serpentine scan
  function diffuse(pixels, cols, rows, grade) {
    const values = new Float32Array(cols * rows);
    for (let i = 0; i < cols * rows; i++) {
      values[i] = grade((0.2126 * pixels[i * 4] + 0.7152 * pixels[i * 4 + 1] + 0.0722 * pixels[i * 4 + 2]) / 255);
    }
    const out = new Uint8Array(cols * rows * 4);
    for (let y = 0; y < rows; y++) {
      const dir = y & 1 ? -1 : 1;
      for (let i = 0; i < cols; i++) {
        const x = dir > 0 ? i : cols - 1 - i, p = y * cols + x, old = values[p], q = old >= 0.5 ? 1 : 0, err = old - q;
        out[p * 4] = out[p * 4 + 1] = out[p * 4 + 2] = q * 255; out[p * 4 + 3] = 255;
        for (let k = 0; k < FLOYD.length; k++) {
          const nx = x + FLOYD[k][0] * dir, ny = y + FLOYD[k][1];
          if (nx >= 0 && nx < cols && ny < rows) values[ny * cols + nx] += err * FLOYD[k][2];
        }
      }
    }
    return out;
  }

  const VERT = `#version 300 es
in vec2 position;
out vec2 vUv;
void main() { vUv = position * 0.5 + 0.5; gl_Position = vec4(position, 0.0, 1.0); }`;

  // the reveal mask: a soft brush stroke from the last pointer position to the current one, fading over time
  const MASK_FRAG = `#version 300 es
precision highp float;
uniform sampler2D tPrev;
uniform vec2 uSize, uFrom, uTo;
uniform float uRadius, uSoftness, uStrength, uFade, uHold;
in vec2 vUv;
out vec4 fragColor;
float strokeDistance(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  float h = clamp(dot(p - a, ab) / max(dot(ab, ab), 0.0001), 0.0, 1.0);
  return length(p - a - ab * h);
}
void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uSize;
  float trail = max(texture(tPrev, vUv).r - uFade, 0.0);
  float band = max(uRadius * uSoftness, 1.0) * uHold;
  trail = max(trail, clamp((uRadius - strokeDistance(p, uFrom, uTo)) / band, 0.0, 1.0) * uStrength);
  fragColor = vec4(trail, 0.0, 0.0, 1.0);
}`;

  const VIEW_FRAG = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D tImage, tMask, tDiffused;
uniform vec2 uResolution, uSize;
uniform float uCell, uDiffused, uContrast, uBrightness, uIntro, uHold, uBurstWidth;
uniform vec3 uInk, uPaper;
uniform vec4 uBursts[4];
in vec2 vUv;
out vec4 fragColor;
float bayer(vec2 cell) {
  ivec2 p = ivec2(mod(cell, 8.0));
  int v = p.x ^ p.y;
  int m = ((v & 1) << 5) | ((p.y & 1) << 4) | ((v & 2) << 2) | ((p.y & 2) << 1) | ((v & 4) >> 1) | ((p.y & 4) >> 2);
  return (float(m) + 0.5) / 64.0;
}
float grade(float c) { return pow(clamp((c - 0.5) * uContrast + 0.5 + uBrightness, 0.0, 1.0), 1.6); }
float shockwave(vec2 p) {
  float value = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 b = uBursts[i];
    if (b.w <= 0.0) continue;
    float offset = distance(p, b.xy) - b.z;
    float edge = offset > 0.0 ? offset / (uBurstWidth * 0.35) : -offset / uBurstWidth;
    value = max(value, clamp(1.0 - edge, 0.0, 1.0) * b.w);
  }
  return value;
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y);
  vec2 cell = floor(px / uCell);
  vec2 center = (cell + 0.5) * uCell;
  vec2 cellUv = vec2(center.x / uResolution.x, 1.0 - center.y / uResolution.y);

  vec4 cellSrc = texture(tImage, cellUv);
  float level = uDiffused > 0.5
    ? texelFetch(tDiffused, ivec2(cell), 0).r
    : step(bayer(cell), grade(dot(cellSrc.rgb, vec3(0.2126, 0.7152, 0.0722))));
  vec3 dithered = mix(uInk, uPaper, level);
  vec4 photo = texture(tImage, vUv);

  vec2 point = vec2(cellUv.x, 1.0 - cellUv.y) * uSize;
  float shown = max(clamp(texture(tMask, cellUv).r * uHold, 0.0, 1.0), shockwave(point));
  float reveal = step(bayer(cell.yx), shown);                       // dithered edge between veil and photo
  vec3 color = mix(dithered, photo.rgb, reveal);
  float alpha = mix(cellSrc.a, photo.a, reveal);

  vec2 aspect = vec2(uResolution.x / uResolution.y, 1.0);
  float spread = length((cellUv - vec2(0.55, 0.3)) * aspect) / length(aspect * 0.75);
  alpha *= step(spread * 0.72 + bayer(cell + vec2(3.0, 5.0)) * 0.28, uIntro * 1.001);   // dithered radial intro
  fragColor = vec4(color * alpha, alpha);
}`;

  function mount(img, opts) {
    const o = Object.assign({
      pixelSize: 2, inkColor: '#0e1a2e', paperColor: '#dfe8f5', contrast: 1.15, brightness: 0,
      revealRadius: 200, softness: 0.6, linger: 1, src: null
    }, opts || {});
    const canvas = document.createElement('canvas');
    canvas.className = img.className + ' m-dither';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = img.getAttribute('style') || '';
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return null;                                          // no WebGL2: keep the plain photo

    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn('DitherVeil:', gl.getShaderInfoLog(s)); return null; } return s; };
    const prog = frag => {
      const p = gl.createProgram(), v = sh(gl.VERTEX_SHADER, VERT), f = sh(gl.FRAGMENT_SHADER, frag);
      if (!v || !f) return null;
      gl.attachShader(p, v); gl.attachShader(p, f); gl.bindAttribLocation(p, 0, 'position'); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn('DitherVeil:', gl.getProgramInfoLog(p)); return null; }
      const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i), name = info.name.replace('[0]', ''); u[name] = gl.getUniformLocation(p, info.name); }
      return { p, u };
    };
    const maskP = prog(MASK_FRAG), viewP = prog(VIEW_FRAG);
    if (!maskP || !viewP) return null;

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const tex = (filter) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === gl.LINEAR_MIPMAP_LINEAR ? gl.LINEAR : filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
    const imageTex = tex(gl.LINEAR_MIPMAP_LINEAR), diffTex = tex(gl.NEAREST);
    let masks = [], mw = 0, mh = 0;
    const makeMask = (w, h) => {
      const t = tex(gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      return { t, fb };
    };

    const sampler = document.createElement('canvas'), sctx = sampler.getContext('2d', { willReadFrequently: true });
    let image = null, diffKey = '', diffOk = 0, w = 1, h = 1, dpr = 1, raf = 0, last = performance.now();
    let introStart = 0, introWanted = false, trailUntil = 0, presence = 0, visible = true;
    const pointer = { x: 0, y: 0, inside: false, fresh: true }, brush = { x: 0, y: 0, px: 0, py: 0 }, bursts = [];

    const layout = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = Math.max(1, canvas.clientWidth); h = Math.max(1, canvas.clientHeight);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      const nw = Math.max(2, Math.round(w * MASK_SCALE)), nh = Math.max(2, Math.round(h * MASK_SCALE));
      if (nw !== mw || nh !== mh) {
        masks.forEach(m => { gl.deleteFramebuffer(m.fb); gl.deleteTexture(m.t); });
        masks = [makeMask(nw, nh), makeMask(nw, nh)]; mw = nw; mh = nh;
      }
      diffKey = '';
    };
    const updateDiffusion = cell => {
      const cols = Math.ceil(canvas.width / cell), rows = Math.ceil(canvas.height / cell), key = cols + 'x' + rows;
      if (!image || key === diffKey) return;
      diffKey = key;
      try {
        sampler.width = cols; sampler.height = rows;
        sctx.fillStyle = '#000'; sctx.fillRect(0, 0, cols, rows);
        sctx.imageSmoothingQuality = 'high';
        sctx.drawImage(image, 0, 0, cols, rows);
        const grade = v => Math.pow(Math.min(1, Math.max(0, (v - 0.5) * o.contrast + 0.5 + o.brightness)), 1.6);
        const data = diffuse(sctx.getImageData(0, 0, cols, rows).data, cols, rows, grade);
        gl.bindTexture(gl.TEXTURE_2D, diffTex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
        diffOk = 1;
      } catch (e) { diffOk = 0; }                                   // canvas blocked from reading the image: use ordered dither
    };

    const frame = now => {
      raf = 0;
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
      if (canvas.width !== Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 1.5))) layout();
      presence += ((pointer.inside ? 1 : 0) - presence) * (1 - Math.exp(-dt / 0.16));
      if (pointer.fresh) { brush.x = brush.px = pointer.x; brush.y = brush.py = pointer.y; pointer.fresh = false; }
      else { const f = 1 - Math.exp(-dt / 0.035); brush.x += (pointer.x - brush.x) * f; brush.y += (pointer.y - brush.y) * f; }
      for (let i = bursts.length - 1; i >= 0; i--) if ((now - bursts[i].start) / 1000 >= BURST_SECONDS) bursts.splice(i, 1);
      const burstW = Math.max(60, o.revealRadius * 0.9), bdata = new Float32Array(MAX_BURSTS * 4);
      bursts.forEach((b, i) => {
        const k = (now - b.start) / 1000 / BURST_SECONDS, reach = Math.hypot(Math.max(b.x, w - b.x), Math.max(b.y, h - b.y)) + burstW;
        bdata.set([b.x, b.y, reach * Math.sin(k * Math.PI / 2), 1 - k * k * k], i * 4);
      });
      if (presence > 0.002) trailUntil = now + o.linger * 1000 + 150;

      // 1) advance the reveal mask (ping-pong)
      gl.bindVertexArray(vao);
      gl.disable(gl.BLEND);
      gl.useProgram(maskP.p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, masks[1].fb); gl.viewport(0, 0, mw, mh);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, masks[0].t); gl.uniform1i(maskP.u.tPrev, 0);
      gl.uniform2f(maskP.u.uSize, w, h); gl.uniform2f(maskP.u.uFrom, brush.px, brush.py); gl.uniform2f(maskP.u.uTo, brush.x, brush.y);
      gl.uniform1f(maskP.u.uRadius, o.revealRadius * (0.45 + 0.55 * presence)); gl.uniform1f(maskP.u.uSoftness, o.softness);
      gl.uniform1f(maskP.u.uStrength, presence); gl.uniform1f(maskP.u.uFade, Math.max(o.linger > 0 ? dt / o.linger : 1, 1.5 / 255));
      gl.uniform1f(maskP.u.uHold, HOLD);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      masks.reverse(); brush.px = brush.x; brush.py = brush.y;

      // 2) draw the veil
      const cell = Math.max(1, Math.round(o.pixelSize * dpr));
      updateDiffusion(cell);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(viewP.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, imageTex); gl.uniform1i(viewP.u.tImage, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, masks[0].t); gl.uniform1i(viewP.u.tMask, 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, diffTex); gl.uniform1i(viewP.u.tDiffused, 2);
      gl.uniform2f(viewP.u.uResolution, canvas.width, canvas.height); gl.uniform2f(viewP.u.uSize, w, h);
      gl.uniform1f(viewP.u.uCell, cell); gl.uniform1f(viewP.u.uDiffused, diffOk);
      gl.uniform1f(viewP.u.uContrast, o.contrast); gl.uniform1f(viewP.u.uBrightness, o.brightness);
      gl.uniform3fv(viewP.u.uInk, hexToRgb(o.inkColor)); gl.uniform3fv(viewP.u.uPaper, hexToRgb(o.paperColor));
      gl.uniform1f(viewP.u.uHold, HOLD); gl.uniform1f(viewP.u.uBurstWidth, burstW);
      gl.uniform4fv(viewP.u.uBursts, bdata);
      const intro = image && introStart ? Math.min(1, (now - introStart) / INTRO_MS) : 0;
      gl.uniform1f(viewP.u.uIntro, 1 - Math.pow(1 - intro, 2));
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      const busy = pointer.inside || presence > 0.002 || bursts.length || now < trailUntil || (introStart && intro < 1);
      if (busy && visible) raf = requestAnimationFrame(frame);
    };
    const wake = () => { if (raf || !visible) return; last = performance.now(); raf = requestAnimationFrame(frame); };

    const source = new Image();
    source.decoding = 'async';
    source.onload = () => {
      try {
        gl.bindTexture(gl.TEXTURE_2D, imageTex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        gl.generateMipmap(gl.TEXTURE_2D);
      } catch (e) { canvas.remove(); return; }                      // image blocked for WebGL: keep the plain photo
      image = source;
      img.after(canvas);
      img.style.visibility = 'hidden';                              // the veil takes over from the plain photo
      layout();
      if (introWanted) { introStart = performance.now(); }
      wake();
    };
    source.src = o.src || img.currentSrc || img.src;

    // the stage above the mountain catches the pointer, so listen on the window and map into the canvas
    window.addEventListener('pointermove', e => {
      const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      const inside = canvas.isConnected && x >= 0 && y >= 0 && x <= r.width && y <= r.height && r.bottom > 0 && r.top < innerHeight;
      pointer.x = x; pointer.y = y;
      if (inside && !pointer.inside) pointer.fresh = true;
      pointer.inside = inside;
      if (inside) wake();
    }, { passive: true });
    document.addEventListener('pointerleave', () => { pointer.inside = false; wake(); });
    new IntersectionObserver(([en]) => { visible = en.isIntersecting; wake(); }).observe(img);
    new ResizeObserver(() => { if (image) { layout(); wake(); } }).observe(img);

    return {
      intro() { if (introStart || introWanted && !image) return; introWanted = true; if (image) { introStart = performance.now(); wake(); } },
      burst(clientX, clientY) {
        const r = canvas.getBoundingClientRect();
        bursts.push({ x: clientX - r.left, y: clientY - r.top, start: performance.now() });
        if (bursts.length > MAX_BURSTS) bursts.shift();
        wake();
      }
    };
  }

  window.DitherVeil = { mount };
})();
