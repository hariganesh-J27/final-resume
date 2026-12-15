/* ==========================================================================
 * Pill Nav — a plain-JS port of React Bits' PillNav (JS + CSS variant), with a liquid-glass surface.
 * Works on markup already in the page (see #navbar in index.html):
 *   .pill-nav > .pill-nav__logo  (round bubble, the mark spins on hover)
 *             > .pill-nav__bar > .pill-nav__track > ul.pill-nav__list > li.pill-nav__slot > a.pill-nav__item
 *                                                 > .pill-nav__glide, .pill-nav__ink, .pill-nav__dot
 *             > .pill-nav__toggle + .pill-nav__panel  (folded menu on narrow screens)
 * Hovering an item slides a springy pill under it that stretches toward its target (the "glide"); a dot slides to
 * the current section. In Chromium the glass surfaces also refract what is behind them at their rims (an SVG
 * displacement map used in backdrop-filter); other browsers get frosted glass.
 *
 * Usage: const nav = PillNav.create(el, { hoverEffect: 'glide', indicator: 'dot', bounce, stretch, collapseAt });
 *        nav.setActive(index); nav.intro();
 * ========================================================================== */
(function () {
  'use strict';
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const reduce = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- liquid glass: a displacement map that bends the backdrop near the rim of a pill ---------- */
  const chromium = !!(navigator.userAgentData && navigator.userAgentData.brands.some(b => /Chromium/i.test(b.brand)));
  let defs = null, uid = 0;
  function lensMap(w, h, r) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
    const band = Math.min(h * 0.45, 22);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const px = x + 0.5 - w / 2, py = y + 0.5 - h / 2;
      const qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), out = Math.hypot(ox, oy);
      const inside = -(out + Math.min(Math.max(qx, qy), 0) - r);          // distance to the rim, inside the pill
      let dx = 0, dy = 0;
      if (inside > 0 && inside < band) {
        let nx, ny;
        if (qx > 0 && qy > 0) { nx = ox / out; ny = oy / out; } else if (qx > qy) { nx = 1; ny = 0; } else { nx = 0; ny = 1; }
        nx *= Math.sign(px) || 1; ny *= Math.sign(py) || 1;
        const t = 1 - inside / band, m = t * t;
        dx = -nx * m; dy = -ny * m;                                      // sample from further in: the rim magnifies like a lens
      }
      const i = (y * w + x) * 4;
      d[i] = 128 + dx * 127; d[i + 1] = 128 + dy * 127; d[i + 2] = 128; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c.toDataURL();
  }
  function liquid(el) {
    if (!chromium || reduce()) return;
    const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
    if (!w || !h) return;
    if (!defs) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.setAttribute('aria-hidden', 'true');
      svg.style.position = 'absolute';
      svg.innerHTML = '<defs></defs>';
      document.body.appendChild(svg);
      defs = svg.firstChild;
    }
    if (el.dataset.lensSize === `${w}x${h}`) return;
    el.dataset.lensSize = `${w}x${h}`;
    const id = el.dataset.lens || (el.dataset.lens = `pn-lens-${uid++}`);
    let f = defs.querySelector(`#${id}`);
    if (!f) { f = document.createElementNS('http://www.w3.org/2000/svg', 'filter'); f.id = id; defs.appendChild(f); }
    f.setAttribute('color-interpolation-filters', 'sRGB');
    f.innerHTML = `<feImage href="${lensMap(w, h, Math.min(h, w) / 2)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/>
      <feDisplacementMap in="SourceGraphic" in2="map" scale="${Math.round(Math.min(34, h * 0.7))}" xChannelSelector="R" yChannelSelector="G"/>`;
    const bf = `url(#${id}) blur(3px) saturate(1.8) brightness(1.08)`;
    el.style.backdropFilter = bf; el.style.webkitBackdropFilter = bf;
    el.classList.add('is-liquid');
  }

  function create(nav, opts) {
    const o = Object.assign({ hoverEffect: 'glide', indicator: 'dot', bounce: 0.3, stretch: 0.5, collapseAt: 760, onMenuToggle: null }, opts || {});
    const $ = s => nav.querySelector(s), $$ = s => [...nav.querySelectorAll(s)];
    const track = $('.pill-nav__track'), glideEl = $('.pill-nav__glide'), ink = $('.pill-nav__ink'), dot = $('.pill-nav__dot');
    const toggle = $('.pill-nav__toggle'), panel = $('.pill-nav__panel'), mark = $('.pill-nav__mark'), bar = $('.pill-nav__bar');
    const slots = $$('.pill-nav__slot'), items = slots.map(s => s.querySelector('.pill-nav__item')), rows = $$('.pill-nav__row');
    const surfaces = $$('.pill-nav__surface');
    const bounce = clamp(o.bounce, 0, 1), stretch = clamp(o.stretch, 0, 1);
    let active = -1, collapsed = false, open = false;

    const st = { x0: 0, x1: 0, v0: 0, v1: 0, alpha: 0, pop: 1, press: 1, pressV: 0, dotX: 0, dotV: 0, dotA: 0,
      hover: -1, focus: false, sliding: false, pressing: false, waiting: false };
    const rects = [];
    let tw = 0, th = 0, raf = 0, last = 0;

    const measure = () => {
      if (!track || collapsed) return;
      tw = track.offsetWidth; th = track.offsetHeight;
      slots.forEach((s, i) => { rects[i] = { left: s.offsetLeft, width: s.offsetWidth }; });
      surfaces.forEach(liquid);
    };
    const glideIndex = () => {
      if (o.hoverEffect === 'glide' && st.hover >= 0) return st.hover;
      return o.indicator === 'pill' ? active : -1;
    };
    const sync = () => {
      slots.forEach((s, i) => s.toggleAttribute('data-lit', st.hover === i));
      nav.toggleAttribute('data-focus', st.focus && st.hover >= 0);
      nav.toggleAttribute('data-dot-lit', st.hover >= 0 && st.hover === active);
    };
    const render = () => {
      const width = Math.max(0, st.x1 - st.x0), scale = st.press * st.pop, target = rects[glideIndex()];
      const squash = target ? 1 - clamp((width / Math.max(target.width, 1) - 1) * 0.3, 0, 0.14) : 1;
      if (glideEl) {
        glideEl.style.width = `${width}px`;
        glideEl.style.transform = `translate3d(${st.x0}px,0,0) scale(${scale},${scale * squash})`;
        glideEl.style.opacity = `${st.alpha}`;
      }
      if (ink) {
        const half = (width * scale) / 2, center = (st.x0 + st.x1) / 2, inset = (th * (1 - scale * squash)) / 2;
        ink.style.clipPath = `inset(${inset}px ${tw - center - half}px ${inset}px ${center - half}px round ${th / 2}px)`;
        ink.style.opacity = `${st.alpha}`;
      }
      if (dot) {
        const pull = clamp(Math.abs(st.dotV) / 700, 0, 2.2);
        dot.style.transform = `translate3d(${st.dotX}px,0,0) scaleX(${1 + pull})`;
        dot.style.opacity = `${st.dotA}`;
      }
    };
    const tick = now => {
      raf = 0;
      const rm = reduce(), dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const target = rects[glideIndex()], zeta = 1 - 0.55 * bounce, base = 520;
      let busy = false;
      if (target && !st.waiting) {
        const t0 = target.left, t1 = target.left + target.width;
        if (st.alpha < 0.02 && !st.sliding) { st.x0 = t0; st.x1 = t1; st.v0 = 0; st.v1 = 0; st.pop = 0.9; }
        if (rm) { st.x0 = t0; st.x1 = t1; st.v0 = 0; st.v1 = 0; }
        else {
          // the leading edge springs harder than the trailing one, so the pill stretches toward its target
          const dir = Math.sign((t0 + t1) / 2 - (st.x0 + st.x1) / 2), lead = base * (1 + 0.9 * stretch), trail = base * (1 - 0.5 * stretch);
          const k0 = dir < 0 ? lead : dir > 0 ? trail : base, k1 = dir > 0 ? lead : dir < 0 ? trail : base;
          const steps = Math.ceil(dt / (1 / 240)), h = dt / steps;
          for (let i = 0; i < steps; i++) {
            st.v0 += (-k0 * (st.x0 - t0) - 2 * zeta * Math.sqrt(k0) * st.v0) * h; st.x0 += st.v0 * h;
            st.v1 += (-k1 * (st.x1 - t1) - 2 * zeta * Math.sqrt(k1) * st.v1) * h; st.x1 += st.v1 * h;
          }
        }
        st.alpha += (1 - st.alpha) * (rm ? 1 : 1 - Math.exp(-dt / 0.06));
        busy = Math.abs(st.x0 - t0) > 0.05 || Math.abs(st.x1 - t1) > 0.05 || Math.abs(st.v0) > 0.5 || Math.abs(st.v1) > 0.5 || st.alpha < 0.999;
        if (!busy) st.sliding = false;
      } else {
        st.alpha += (0 - st.alpha) * (rm ? 1 : 1 - Math.exp(-dt / 0.07));
        if (st.alpha > 0.002) busy = true; else st.alpha = 0;
      }
      st.pop += (1 - st.pop) * (rm ? 1 : 1 - Math.exp(-dt / 0.09));
      if (Math.abs(1 - st.pop) > 0.001) busy = true;
      const pt = st.pressing ? 0.95 : 1;
      if (rm) { st.press = pt; st.pressV = 0; }
      else { st.pressV += (-700 * (st.press - pt) - 30 * st.pressV) * dt; st.press += st.pressV * dt; }
      if (Math.abs(st.press - pt) > 0.0005 || Math.abs(st.pressV) > 0.01) busy = true;

      const dt2 = o.indicator === 'dot' ? rects[active] : null;
      if (dt2 && !st.waiting) {
        const c = dt2.left + dt2.width / 2;
        if (st.dotA < 0.02) { st.dotX = c; st.dotV = 0; }
        if (rm) { st.dotX = c; st.dotV = 0; }
        else {
          const k = 360, steps = Math.ceil(dt / (1 / 240)), h = dt / steps;
          for (let i = 0; i < steps; i++) { st.dotV += (-k * (st.dotX - c) - 2 * (1 - 0.5 * bounce) * Math.sqrt(k) * st.dotV) * h; st.dotX += st.dotV * h; }
        }
        st.dotA += (1 - st.dotA) * (rm ? 1 : 1 - Math.exp(-dt / 0.1));
        if (Math.abs(st.dotX - c) > 0.05 || Math.abs(st.dotV) > 0.5 || st.dotA < 0.999) busy = true;
      } else {
        st.dotA += (0 - st.dotA) * (rm ? 1 : 1 - Math.exp(-dt / 0.1));
        if (st.dotA > 0.002) busy = true; else st.dotA = 0;
      }
      render();
      if (busy) raf = requestAnimationFrame(tick);
    };
    const wake = () => { if (!raf) { last = 0; raf = requestAnimationFrame(tick); } };

    // hover / focus / press
    slots.forEach((s, i) => {
      s.addEventListener('pointerenter', e => { if (e.pointerType === 'touch') return; st.hover = i; st.focus = false; sync(); wake(); });
      s.addEventListener('pointerdown', e => { if (e.button > 0) return; st.pressing = true; wake(); });
      s.addEventListener('focusin', e => {
        const vis = e.target.matches(':focus-visible'); st.focus = vis; if (vis) st.hover = i; sync(); wake();
      });
      s.addEventListener('focusout', () => { if (!st.focus) return; st.focus = false; st.hover = -1; sync(); wake(); });
    });
    track.addEventListener('pointerleave', () => { if (st.focus) return; st.hover = -1; sync(); wake(); });
    const release = () => { if (!st.pressing) return; st.pressing = false; wake(); };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);

    // the logo mark spins once on hover
    if (mark) nav.querySelector('.pill-nav__logo-link').addEventListener('pointerenter', e => {
      if (e.pointerType === 'touch' || mark.getAnimations().length || reduce()) return;
      mark.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: 900, easing: 'cubic-bezier(0.65, 0, 0.25, 1)' });
    });

    // folded menu on narrow screens
    const clipStart = () => {
      const w = panel.offsetWidth, h = panel.offsetHeight, head = toggle.offsetHeight || 44;
      return `inset(0px 0px ${Math.max(0, h - head)}px ${Math.max(0, w - head)}px round ${head / 2}px)`;
    };
    const setOpen = next => {
      if (next === open || !panel) return;
      open = next;
      nav.toggleAttribute('data-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      rows.forEach(r => { r.tabIndex = open ? 0 : -1; });
      panel.getAnimations().forEach(a => a.cancel());
      if (open) {
        panel.hidden = false; nav.setAttribute('data-panel', '');
        liquid(panel);
        if (!reduce()) {
          panel.animate([{ clipPath: clipStart() }, { clipPath: 'inset(0px 0px 0px 0px round 24px)' }], { duration: 560, easing: EASE_OUT });
          rows.forEach((r, i) => r.parentElement.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }],
            { duration: 420, delay: 90 + i * 40, easing: EASE_OUT, fill: 'backwards' }));
        }
      } else {
        const done = () => { if (!open) { panel.hidden = true; nav.removeAttribute('data-panel'); } };
        if (reduce()) done();
        else {
          const a = panel.animate([{ clipPath: 'inset(0px 0px 0px 0px round 24px)' }, { clipPath: clipStart() }], { duration: 380, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' });
          a.onfinish = () => { a.cancel(); done(); };
        }
      }
      if (o.onMenuToggle) o.onMenuToggle(open);
    };
    if (toggle) toggle.addEventListener('click', () => setOpen(!open));
    rows.forEach(r => r.addEventListener('click', () => setOpen(false)));
    document.addEventListener('pointerdown', e => { if (open && !nav.contains(e.target)) setOpen(false); });
    document.addEventListener('keydown', e => { if (open && e.key === 'Escape') { setOpen(false); toggle.focus(); } });

    const evaluate = () => {
      const next = innerWidth < o.collapseAt;
      if (next !== collapsed) { collapsed = next; nav.toggleAttribute('data-collapsed', collapsed); if (!collapsed) setOpen(false); }
      measure(); render(); wake();
      surfaces.forEach(liquid);
    };
    window.addEventListener('resize', evaluate);
    new ResizeObserver(() => { measure(); render(); wake(); }).observe(track);
    addEventListener('hg-fonts', () => { measure(); wake(); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { measure(); wake(); }).catch(() => {});
    evaluate();

    return {
      setActive(i) {
        if (i === active) return;
        active = i;
        [items, rows].forEach(list => list.forEach((a, k) => { if (k === i) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }));
        sync(); wake();
      },
      // pops the logo in and unrolls the bar (call when the nav first appears)
      intro() {
        if (reduce()) return;
        const pop = (el, delay) => el && el.animate([{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'scale(1)' }],
          { duration: 700, delay, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)', fill: 'backwards' });
        $$('.pill-nav__logo').forEach((el, i) => pop(el, i * 140));
        if (collapsed) { pop(toggle, 120); return; }
        const w = bar.offsetWidth, h = bar.offsetHeight;
        bar.animate([{ clipPath: `inset(0px ${Math.max(0, w - h)}px 0px 0px round ${h / 2}px)` }, { clipPath: `inset(0px 0px 0px 0px round ${h / 2}px)` }],
          { duration: 760, delay: 90, easing: EASE_OUT, fill: 'backwards' });
        slots.forEach((s, i) => s.animate([{ opacity: 0, transform: 'translateX(-10px)' }, { opacity: 1, transform: 'none' }],
          { duration: 560, delay: 200 + i * 50, easing: EASE_OUT, fill: 'backwards' }));
        st.waiting = true; st.x0 = 0; st.x1 = 0;
        setTimeout(() => { st.waiting = false; wake(); }, 420);
      },
      refresh() { measure(); surfaces.forEach(liquid); wake(); }
    };
  }

  window.PillNav = { create };
})();
