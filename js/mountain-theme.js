/* MOUNTAIN THEME — snow falling over the page below the first screen. How much falls follows the weather of the section
   you are in (data-zone on <html>, set by js/main.js): hardly any in the sun, a light fall over the certificates,
   none at sunset. Loaded in cinematic mode only. */
(() => {
  if (!window.HG || HG.reduce) return;
  const { root, perf } = HG, FALL = { night: 0, home: 0, about: 0.3, tech: 0.12, certs: 1, projects: 0.14, contact: 0.1 };
  const cv = document.createElement('canvas');
  cv.id = 'site-snow'; cv.setAttribute('aria-hidden', 'true');
  document.body.appendChild(cv);
  const ctx = cv.getContext('2d');
  let w = 0, h = 0, pts = [], live = 0, raf = 0, rz = 0;
  const flake = () => ({ x: Math.random() * w, y: Math.random() * h, r: 0.4 + Math.pow(Math.random(), 2) * 1.6, v: 0.5 + Math.random() * 1.3, a: 0.15 + Math.random() * 0.4, ph: Math.random() * 6.28, s: 0 });
  function size() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = innerWidth; h = innerHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    pts = Array.from({ length: Math.round(Math.min(w * h, 2.4e6) / 10000 * perf.q) }, flake);
  }
  size();
  addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(size, 220); });
  addEventListener('hg-quality', size);

  function frame() {
    raf = 0;
    const want = FALL[root.dataset.zone] ?? 0.2;
    live += (want - live) * 0.02;                          // the fall thickens and thins slowly
    ctx.clearRect(0, 0, w, h);
    if (live < 0.01 && want === 0) return;                 // nothing to draw: stop until the weather changes
    ctx.strokeStyle = '#e6eef7'; ctx.lineCap = 'round';
    const n = pts.length * live;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], on = i < n ? 1 : 0;
      p.s += (on - p.s) * 0.03;
      if (p.s < 0.02) continue;
      p.y += p.v; p.x += -0.4 * p.v + Math.sin(p.ph + p.y * 0.012) * 0.3;
      if (p.y > h + 8) { p.y = -8; p.x = Math.random() * (w + 200); }
      if (p.x < -10) p.x += w + 20;
      ctx.globalAlpha = p.a * p.s; ctx.lineWidth = p.r;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.v, p.y - p.v * 2.5); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    raf = requestAnimationFrame(frame);
  }
  new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(frame); }).observe(root, { attributes: true, attributeFilter: ['data-zone'] });
  raf = requestAnimationFrame(frame);
})();
