/* ==========================================================================
   THE EXPEDITION — what ties the page together as one climb:
   the altitude tracker, the compact nav, the Cinematic / Minimal switch, keyboard steps through the nav.
   Uses window.HG from js/main.js. Nothing here runs unless the page scrolls or the visitor acts.
   ========================================================================== */
(() => {
  'use strict';
  if (!window.HG) return;
  const { $, $$, esc, clamp, root, minimal, reduce, goTo, boxOf, asc, hero, savePlace } = HG;

  // every section's height on the mountain; between two sections the altitude follows the scroll
  const STOPS = [['#hero-section', 'Home', 0], ['#about', 'About me', 1500], ['#tech-stack', 'Tech Stack', 3000],
    ['#certificates', 'Certificates', 4500], ['#projects', 'Projects', 6500], ['#contact', 'Contact', 8848]]
    .map(([id, name, alt]) => ({ id, name, alt, el: $(id) })), TOP = 8848;
  const fmt = v => Math.round(v).toLocaleString('en-IN');

  /* ---------- tracker: a small ridge line with one checkpoint per section ---------- */
  const box = $('#xp'), W = 44, H = 260, XS = [8, 17, 11, 24, 19, 32];
  const pts = STOPS.map((s, i) => [XS[i], H - 12 - (H - 24) * s.alt / TOP]);
  const line = pts.map(p => p.join(' ')).join('L');
  box.innerHTML = `<div class="xp-now mono" aria-hidden="true"><b class="alt-now">0</b> m</div>
    <div class="xp-map"><svg viewBox="0 0 ${W} ${H}" aria-hidden="true">
      <path class="xp-ridge" d="M${line}L${W} ${H}L0 ${H}Z"/><path class="xp-base" d="M${line}"/><path class="xp-route" id="xp-route" d="M${line}" pathLength="1"/><circle class="xp-me" id="xp-me" r="4"/></svg>
      <ol>${STOPS.map((s, i) => `<li style="left:${(pts[i][0] / W * 100).toFixed(1)}%;top:${(pts[i][1] / H * 100).toFixed(2)}%"><a href="${s.id}" data-k="${i}"><span class="xp-tip"><b>${esc(s.name)}</b><em class="mono">${fmt(s.alt)} m</em></span></a></li>`).join('')}</ol></div>`;
  const links = $$('a', box), route = $('#xp-route'), me = $('#xp-me'), bar = $('#xp-bar'), nums = $$('.alt-now'), nav = $('#navbar');
  links.forEach(a => a.addEventListener('click', e => { e.preventDefault(); if (location.hash !== a.hash) history.pushState(null, '', a.hash); goTo(a.hash); }));
  // share of the route's length at each checkpoint, so the marker sits exactly on the line
  const seg = pts.map((p, i) => i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), len = seg.reduce((a, b) => a + b, 0);
  const at = seg.map((_, i) => seg.slice(0, i + 1).reduce((a, b) => a + b, 0) / len);

  function altitude() {
    const tops = STOPS.map(s => boxOf(s.el).top);
    let k = 0; tops.forEach((t, i) => { if (t <= 2) k = i; });
    if (k === STOPS.length - 1 || scrollY + innerHeight >= root.scrollHeight - 2) return TOP;
    // during the pinned climb in About, show the very number its own altimeter shows
    if (k === 1 && asc.st && asc.alt) return scrollY < asc.st.start ? 1500 : scrollY <= asc.st.end ? asc.alt : 3000;
    const t = clamp(-tops[k] / Math.max(1, tops[k + 1] - tops[k]));
    return STOPS[k].alt + (STOPS[k + 1].alt - STOPS[k].alt) * t;
  }
  let shown = 0, raf = 0, active = -1;
  function paint() {
    let k = 0; STOPS.forEach((s, i) => { if (shown >= s.alt - 1) k = i; });
    const n = Math.min(k + 1, STOPS.length - 1), t = n === k ? 0 : clamp((shown - STOPS[k].alt) / (STOPS[n].alt - STOPS[k].alt)), p = at[k] + (at[n] - at[k]) * t;
    route.style.strokeDashoffset = 1 - p;
    me.setAttribute('cx', pts[k][0] + (pts[n][0] - pts[k][0]) * t); me.setAttribute('cy', pts[k][1] + (pts[n][1] - pts[k][1]) * t);
    bar.style.transform = `scaleX(${(shown / TOP).toFixed(4)})`;
    const label = fmt(Math.round(shown / 10) * 10 > TOP - 5 ? TOP : Math.round(shown / 10) * 10);
    nums.forEach(b => { if (b.textContent !== label) b.textContent = label; });
    box.classList.toggle('is-summit', shown > TOP - 6);
    if (k !== active) { active = k; links.forEach((a, i) => { a.classList.toggle('is-done', i <= k); if (i === k) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); }); }
  }
  function climb() {
    raf = 0;
    const d = altitude() - shown;
    shown = reduce || Math.abs(d) < 4 ? shown + d : shown + d * 0.16;
    paint();
    if (Math.abs(d) >= 4 && !reduce) raf = requestAnimationFrame(climb);
  }
  let compact = false;
  function onScroll() {
    if (!raf) raf = requestAnimationFrame(climb);
    const want = compact ? scrollY > 60 : scrollY > innerHeight * 0.4;       // two thresholds, so it never flickers on the edge
    if (want !== compact && (hero.done || !want)) { compact = want; nav.classList.toggle('is-compact', compact); }
  }
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  shown = altitude(); paint(); onScroll();

  /* ---------- keyboard: arrows step through the nav links ---------- */
  const items = $$('.pill-nav__item', nav), rows = $$('.pill-nav__row', nav);
  nav.addEventListener('keydown', e => {
    const list = items.includes(document.activeElement) ? items : rows.includes(document.activeElement) ? rows : null;
    if (!list) return;
    const i = list.indexOf(document.activeElement), k = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: list.length - 1 }[e.key];
    if (k === undefined) return;
    e.preventDefault(); list[(k + list.length) % list.length].focus();
  });

  /* ---------- Cinematic / Minimal. The page is rebuilt in the other mode and comes back to the same place. ---------- */
  const next = minimal ? 'cinematic' : 'minimal', label = minimal ? 'Cinematic mode' : 'Minimal mode';
  $$('.js-mode').forEach(b => {
    b.setAttribute('aria-pressed', String(minimal));
    b.title = minimal ? 'Switch to cinematic mode: full animations' : 'Switch to minimal mode: less motion, everything at once';
    if (!b.querySelector('.js-mode-name')) b.setAttribute('aria-label', b.title);
    b.addEventListener('click', () => {
      try { localStorage.setItem('hg-mode', next); } catch (_) { /* private mode: the choice lasts for this load only */ }
      savePlace();
      try { sessionStorage.setItem('hg-seen', '1'); } catch (_) { /* ignore */ }
      document.body.classList.add('is-switching');
      setTimeout(() => { history.replaceState(null, '', location.pathname + location.search); location.reload(); }, 160);
    });
  });
  $$('.js-mode-name').forEach(s => { s.textContent = label; });
  // the system's reduced-motion setting changed while the page was open, and no explicit choice was made
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => { let own = null; try { own = localStorage.getItem('hg-mode'); } catch (_) { /* ignore */ } if (!own) { savePlace(); location.reload(); } });
})();
