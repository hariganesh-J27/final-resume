/* ==========================================================================
   Portfolio — behaviour
   Content comes from js/data.js (window.SITE). Libraries: GSAP, ScrollTrigger, Lenis.
   ========================================================================== */
(() => {
  'use strict';

  const D = window.SITE;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const smooth = (v, a, b) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const pad = n => String(n).padStart(2, '0');
  const fmtStat = (v, p, suf) => (p ? String(Math.round(v)).padStart(p, '0') : String(Math.round(v))) + (suf || '');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const root = document.documentElement;
  // The animation libraries could not be loaded (blocked or offline CDN): fall back to minimal mode.
  if (root.dataset.mode === 'cinematic' && !(window.gsap && window.ScrollTrigger)) { root.dataset.mode = 'minimal'; root.dataset.fallback = 'cdn'; }
  const minimal = root.dataset.mode === 'minimal';
  const reduce = minimal || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const NAME = D.name.toUpperCase();
  const css = n => getComputedStyle(root).getPropertyValue(n).trim();
  const C = { acc: css('--h-lime'), accRgb: css('--acc-rgb'), gold: css('--gold'), goldRgb: css('--gold-rgb') };   // the palette, for canvases

  /* Minimal mode uses none of GSAP: this stand-in jumps every tween straight to its end state, so the same code
   * below runs unchanged whether the libraries are there or not. */
  function stillLibraries() {
    const els = t => typeof t === 'string' ? $$(t) : t && t.length !== undefined && !t.nodeType ? [].concat(...Array.from(t, els)) : [t].filter(Boolean);
    const SKIP = new Set(['duration', 'ease', 'delay', 'stagger', 'overwrite', 'clearProps', 'scrollTrigger', 'onStart', 'onUpdate', 'onComplete']);
    const apply = (t, v) => {
      els(t).forEach(el => Object.keys(v).forEach(k => {
        if (SKIP.has(k)) return;
        if (!el.style) el[k] = v[k];
        else if (k === 'opacity') el.style.opacity = v[k];
        else if (!v[k] || k === 'scale' || k === 'scaleX') el.style.transform = '';
      }));
      ['onStart', 'onUpdate', 'onComplete'].forEach(k => v[k] && v[k]());
      return { kill() {} };
    };
    const g = { registerPlugin() {}, killTweensOf() {}, set: apply, to: apply, from: () => ({ kill() {} }), fromTo: (t, a, b) => apply(t, b),
      timeline: o => { const tl = { to: (t, v) => { apply(t, v); return tl; }, from: () => tl, progress: () => tl }; setTimeout(() => o && o.onComplete && o.onComplete()); return tl; },
      ticker: { add() {}, remove() {}, lagSmoothing() {} } };
    const ST = { config() {}, refresh() {}, update() {}, addEventListener() {},
      create: o => { const s = { start: 0, end: 1, progress: 0, isActive: true, kill() {} }; if (o.onEnter) o.onEnter(s); if (o.onToggle) o.onToggle(s); return s; } };
    return [g, ST];
  }
  const [gsap, ScrollTrigger] = minimal ? stillLibraries() : [window.gsap, window.ScrollTrigger];

  /* How much the device can take: Q scales every particle count. It starts from the hardware and is lowered while
   * running if frames take too long (see the render loop). */
  const perf = { q: (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4 || matchMedia('(pointer: coarse)').matches ? 0.55 : 1 };
  const loadScript = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
  // the web fonts load without blocking the page; text is re-measured when they are here
  const webFonts = document.fonts ? new Promise(ok => {
    const link = $('link[href*="fonts.googleapis"]');
    if (!link || (link.sheet && link.media === 'all')) ok(); else { link.addEventListener('load', ok); link.addEventListener('error', ok); }
  }).then(() => Promise.all(['400 100px "Bebas Neue"', '500 30px "JetBrains Mono"', '700 34px "JetBrains Mono"', '500 16px Inter', '600 16px "Space Grotesk"'].map(f => document.fonts.load(f)))).then(() => document.fonts.ready).catch(() => {}) : Promise.resolve();
  const fontsIn = Promise.race([webFonts, new Promise(ok => setTimeout(ok, 4000))]);            // the card is drawn once, so it waits, 4 s at most
  // run fn once, when el is within `margin` of the screen
  const whenNear = (el, fn, margin = '1200px') => { const io = new IntersectionObserver(en => { if (en.some(x => x.isIntersecting)) { io.disconnect(); fn(); } }, { rootMargin: margin }); io.observe(el); };

  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });

  /* ------------------------------------------------------------------ *
   * Fit a single-line element to a target pixel width
   * ------------------------------------------------------------------ */
  function fitText(el, target, min, max) {
    el.style.fontSize = '100px';
    // measure the text itself (a block element would report its container's width)
    const range = document.createRange();
    range.selectNodeContents(el);
    const w = range.getBoundingClientRect().width || 1;
    el.style.fontSize = clamp(100 * target / w, min, max) + 'px';
  }

  /* Technology names always sit next to a small line icon (the kind of thing it is, not the brand's logo). */
  const ICONS = {
    code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.500 5l-3 14"/>', db: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.700 3.100 3 7 3s7-1.300 7-3V6M5 12c0 1.700 3.100 3 7 3s7-1.300 7-3"/>',
    net: '<circle cx="5" cy="6" r="2"/><circle cx="5" cy="18" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="19" cy="18" r="2"/><path d="M6.700 7.200l3.600 3.500M6.700 16.800l3.600-3.500M13.700 10.700l3.600-3.500M13.700 13.300l3.600 3.500"/>',
    chip: '<rect x="7" y="7" width="10" height="10" rx="1.500"/><path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4"/>', cloud: '<path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9.500 4.300 4.300 0 0 1 17.500 18z"/>',
    tree: '<circle cx="12" cy="5" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/><path d="M12 7v4M12 11L6.800 16.200M12 11l5.200 5.200"/>', flow: '<path d="M4 12h3l2.500-7 4.500 14 2.500-7H20"/>',
    cube: '<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/>', loop: '<path d="M20 11a8 8 0 0 0-14.500-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14.500 4l1.500-2M20 20v-5h-5"/>'
  };
  const iconFor = t => /sql|procedure/i.test(t) ? 'db' : /pytorch|cnn|lstm|resnet/i.test(t) ? 'net' : /forest|scikit|structure/i.test(t) ? 'tree' : /esp32|adxl|cuda|edge/i.test(t) ? 'chip'
    : /aws/i.test(t) ? 'cloud' : /docker|gazebo|ros2|webgl/i.test(t) ? 'cube' : /ci\/cd/i.test(t) ? 'loop' : /socket|fastapi/i.test(t) ? 'flow' : 'code';
  const toolList = tools => tools.map(t => `<li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.600" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[iconFor(t)]}</svg>${esc(t)}</li>`).join('');

  /* ------------------------------------------------------------------ *
   * Render static content
   * ------------------------------------------------------------------ */
  function renderStatic() {
    document.title = `${D.name} — ${D.title}`;
    $('#nav-brand').textContent = D.brand || NAME;

    // hero
    $('#intro-eyebrow').textContent = D.intro.hello;
    $('#intro-name').innerHTML = D.intro.heading.map(l => `<span class="nl"><span>${esc(l)}</span></span>`).join(' ');
    $$('.js-resume').forEach(a => { if (!D.resume) { (a.closest('.pill-nav__logo') || a).remove(); return; } a.href = D.resume; a.setAttribute('download', D.resumeName || 'Resume.pdf'); });
    $('#scroll-hint').textContent = D.intro.hint;

    // about
    $('#about-eyebrow').textContent = D.about.eyebrow;
    $('#about-title').textContent = D.about.heading;
    $('#stats').innerHTML = D.about.stats.map(s =>
      `<div class="stat"><b data-v="${s.value}" data-pad="${s.pad}" data-suf="${esc(s.suffix)}">${fmtStat(0, s.pad, s.suffix)}</b><span>${esc(s.label)}</span></div>`).join('');
    $('#ascent-eyebrow').textContent = D.about.story.eyebrow;
    $('#ascent-title').textContent = D.about.story.title;
    $('#alt-camps').innerHTML = storyStops().map((st, i) => `<li><button type="button" data-stop="${i}"><span>${esc(st.name)}</span>${esc(st.short)}</button></li>`).join('');
    // the same story and layers as plain lists: minimal mode shows both, phones show the story as a vertical timeline
    {
      $('#lite-story').innerHTML = storyStops().map(st => st.items.map(it => `<li><span class="t-label">${esc(st.name)}</span><h3>${esc(it.title)}</h3><div class="t-sub">${esc(it.sub)}</div><p>${esc(it.text)}</p><div class="tags">${it.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div></li>`).join('')).join('');
      $('#lite-tech').innerHTML = `<div class="sec-head"><div class="eyebrow">${esc(D.tech.eyebrow)}</div><h2 class="sec-title">${esc(D.tech.heading)}</h2></div><ol>` + D.tech.stages.map((s, i) => `<li><span class="tp-num mono">Layer ${pad(i + 1)} · ${esc(s.layer)}</span><h3>${esc(s.full || s.name)}</h3><p>${esc(s.text)}</p><ul class="tp-tools">${toolList(s.tools)}</ul></li>`).reverse().join('') + '</ol>';
    }

    // tech
    const st = D.tech.stages;
    $('#tech-eyebrow').textContent = D.tech.eyebrow;
    $('#tech-title').innerHTML = esc(D.tech.heading).replace(' &amp; ', '<br>&amp; ');   // two lines beside the mountain

    // certificates: one summit badge per certificate (the issuer's symbol in a round patch), opens the PDF in a new tab
    $('#cert-eyebrow').textContent = D.certs.eyebrow;
    $('#cert-title').textContent = D.certs.heading;
    $('#cert-blurb').textContent = D.certs.blurb;
    // each certificate card shows the certificate itself at the top, then the issuer badge, title and a verified mark.
    // The cards sit on one slowly turning 3D ring (see initSummits).
    const certCard = (c, i, clone) => {
      const [org, date] = String(c.issuer).split(' · ');
      const preview = c.preview
        ? `<img class="sc-cert" src="${esc(c.preview)}" alt="" loading="lazy" draggable="false">`
        : `<div class="sc-paper"><span class="sp-org">${esc(org)}</span><span class="sp-small">Certificate of completion</span><b>${esc(c.title)}</b><span class="sp-small">Hari Ganesh J${date ? ` · ${esc(date)}` : ''}</span></div>`;
      return `
      <a class="summit-card" data-i="${i}" href="${esc(c.file || c.url)}" target="_blank" rel="noopener" ${clone ? 'aria-hidden="true" tabindex="-1"' : `aria-label="${esc(c.title)} — press Enter to tear the stub and view the certificate"`}>
        <div class="sc-photo">${preview}
          <span class="sc-tag mono">Peak ${pad(i + 1)}</span>${date ? `<span class="sc-date mono">${esc(date)}</span>` : ''}
        </div>
        <div class="sc-patch">${c.logo ? `<img src="${esc(c.logo)}" alt="" loading="lazy" draggable="false">` : esc(org.trim().charAt(0))}</div>
        <div class="sc-body">
          <h4>${esc(c.title)}</h4>
          <p>${esc(org)} <span class="sc-verified mono">${c.file ? '✓ Verified' : '◌ Listed'}</span></p>
        </div>
        <div class="sc-stub" aria-hidden="true">
          <span class="sc-tear mono"><svg width="14" height="14" viewBox="0 0 24 24" fill="none"><circle cx="6" cy="6" r="3" stroke="currentColor" stroke-width="2"/><circle cx="6" cy="18" r="3" stroke="currentColor" stroke-width="2"/><path d="M8.6 7.5L20 16M8.6 16.5L20 8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>Pull to tear <b aria-hidden="true">↘</b></span>
          <span class="sc-no mono">Admit one · No. ${String(284610 + i * 7).slice(-6)}</span>
        </div>
      </a>`;
    };
    $('#ring').innerHTML = D.certs.items.map((c, i) => certCard(c, i, false)).join('');   // one of each, no copies
    const prof = $('#cert-profile');
    prof.textContent = D.certs.profileLabel;
    prof.href = D.certs.profileUrl;

    // projects
    $('#proj-eyebrow').textContent = D.projects.eyebrow;
    $('#proj-title').textContent = D.projects.heading || 'Selected Works';
    $('#pq').innerHTML = D.projects.items.map((p, i) => { const k = p.mock || {}; return `
      <article class="pq-card">
        <div class="pq-top"><span class="mono">${pad(i + 1)} · ${esc(p.cat)}</span><span class="pq-badge mono">${esc(k.badge || '')}</span></div>
        <h3>${esc(p.title)}</h3><p>${esc(p.desc)}</p>
        <div class="pq-stat"><b>${esc(k.stat || '')}</b><span class="mono">${esc(k.statLabel || '')}</span></div>
        <div class="pc-tags">${p.tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>
        <a class="pq-link" href="${esc(p.live || p.more || '#')}" target="_blank" rel="noopener">${esc(p.live ? 'Visit project' : p.moreLabel || 'Read more')} <span aria-hidden="true">↗</span></a>
      </article>`; }).join('');
    // contact
    $('#contact-eyebrow').textContent = D.contact.eyebrow;
    $('#contact-title').innerHTML = D.contact.heading.map(l => `<span><em>${esc(l)}</em></span>`).join('');
    $('#contact-blurb').textContent = D.contact.blurb;
    const em = $('#contact-email');
    em.textContent = D.email;
    em.href = `mailto:${D.email}`;
    const ph = $('#contact-phone');
    ph.textContent = D.phone;
    ph.href = `tel:${D.phone.replace(/\s/g, '')}`;
    $('#contact-location').textContent = D.location;

    // footer
    $('#foot-name').innerHTML = `<i aria-hidden="true"></i>${esc(D.name)} · ${esc(D.role || 'AI/ML Engineer')}`;
    $('#foot-blurb').textContent = D.footer.blurb;
    const rb = $('#resume-btn');
    if (D.resume) { rb.href = D.resume; rb.setAttribute('download', D.resumeName || 'Resume.pdf'); }
    else rb.style.display = 'none';
    $('#legal-1').textContent = `© ${new Date().getFullYear()} ${NAME}. All rights reserved.`;
    $('#legal-2').innerHTML = `Built with <i class="heart" aria-label="love">♥</i> by ${esc(NAME)}.`;
    $('#foot-menu').innerHTML = [['Home', '#hero-section'], ['About', '#about'], ['Tech Stack', '#tech-stack'], ['Certificates', '#certificates'], ['Projects', '#projects'], ['Contact', '#contact']]
      .map(([t, h], i) => [`<span class="fm-n mono">${pad(i + 1)}</span>${t}<i class="fm-go" aria-hidden="true">→</i>`, h])
      .map(([l, h]) => `<li><a href="${h}">${l}</a></li>`).join('');
    const SOCIAL_ICON = {
      github: '<path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21"/>',
      linkedin: '<path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6z"/><rect x="2" y="9" width="4" height="12"/><circle cx="4" cy="4" r="2"/>',
      email: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>'
    };
    $('#foot-socials').innerHTML = D.footer.socials.map(s => `<li><a class="fs-ico" href="${esc(s.url)}" ${/^mailto:/.test(s.url) ? '' : 'target="_blank" rel="noopener"'} aria-label="${esc(s.label)}" data-label="${esc(s.label)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SOCIAL_ICON[s.label.toLowerCase()] || SOCIAL_ICON.email}</svg></a></li>`).join('');
    $('#sl-coords').textContent = D.footer.coords || '';
    $('#sl-place').textContent = (D.location || '').split(',').slice(0, 1).concat((D.location || '').split(',').slice(-1)).map(x => x.trim()).filter(Boolean).join(', ');
    if (D.footer.status) $('#sl-status-text').textContent = D.footer.status; else { $('#sl-status').remove(); $('#sl-status-sep').remove(); }
    $('#foot-projects').innerHTML = D.projects.items.map(p => { const date = String(p.cat).split(' · ')[1] || '';
      return `<li><a href="#projects"><b>${esc(p.title)}</b><span class="fp-meta mono">${esc((p.mock || {}).stat || '')}${date ? ` · ${esc(date)}` : ''}</span><i class="fm-go" aria-hidden="true">↗</i></a></li>`; }).join('');
    // the climb in numbers: the About stats, plus the highest summit of the projects chart
    $('#fg-stats').innerHTML = D.about.stats.concat([{ value: 5600, pad: 0, suffix: ' m', label: 'Highest summit' }])
      .map(s => `<li><b>${s.value >= 1000 ? s.value.toLocaleString('en-IN') : pad(s.value)}<em>${esc(s.suffix || '')}</em></b><span class="mono">${esc(s.label)}</span></li>`).join('');
    $('#foot-word').textContent = (D.footerWord || D.name).toUpperCase();
  }

  /* ------------------------------------------------------------------ *
   * Smooth scrolling (Lenis) wired to ScrollTrigger
   * ------------------------------------------------------------------ */
  let lenis = null;
  function initScroll() {
    if (window.Lenis && !reduce) {
      lenis = new Lenis({ lerp: 0.1, smoothWheel: true });
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add(t => lenis.raf(t * 1000));
      gsap.ticker.lagSmoothing(0);
      lenis.stop(); // until the loader finishes
    }
    $$('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
      const id = a.getAttribute('href');
      if (id.length < 2 || !$(id)) return;
      e.preventDefault();
      if (location.hash !== id) history.pushState(null, '', id);
      goTo(id);
    }));
    addEventListener('popstate', () => goTo($(location.hash || '#hero-section') ? location.hash || '#hero-section' : '#hero-section'));
  }
  /* Where you were: kept for this tab, as "section + how far into it" (pixels would be wrong after a resize or a mode
   * switch). It is restored after a refresh, so the opening is only ever played once per visit. */
  const PLACES = ['#hero-section', '#about', '#tech-stack', '#certificates', '#projects', '#contact', '#footer'];
  const store = { get: k => { try { return sessionStorage.getItem(k); } catch (_) { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (_) { /* private mode */ } } };
  const boxOf = el => (el.closest('.pin-spacer') || el).getBoundingClientRect();
  function placeNow() {
    let at = PLACES[0], f = 0;
    PLACES.forEach(p => { const r = $(p).getBoundingClientRect(); if (r.top <= 2) { at = p; f = clamp(-r.top / Math.max(1, r.height)); } });
    return [at, f];
  }
  function savePlace() { store.set('hg-place', JSON.stringify(placeNow())); }
  /* Turning a phone or changing the window's width changes the height of every section above you: note the place whenever
   * scrolling rests, and go back to it once the new layout has settled. (Height-only changes are the address bar: ignored.) */
  function keepPlaceOnResize() {
    let width = innerWidth, idle = 0, settle = 0, last = null;
    addEventListener('scroll', () => { if (settle) return; clearTimeout(idle); idle = setTimeout(() => { if (!settle && innerWidth === width) last = placeNow(); }, 140); }, { passive: true });
    addEventListener('resize', () => {
      if (innerWidth === width && !settle) return;
      width = innerWidth; clearTimeout(idle); clearTimeout(settle);
      settle = setTimeout(() => { ScrollTrigger.refresh(); if (last) restorePlace(last); settle = setTimeout(() => { settle = 0; }, 160); }, 320);
    });
  }
  addEventListener('pagehide', savePlace);
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  const resume = { seen: store.get('hg-seen') === '1', place: null };
  try { resume.place = JSON.parse(store.get('hg-place')); } catch (_) { /* nothing saved */ }
  if (location.hash.length > 1 && $(location.hash) && !resume.place) resume.place = [location.hash, 0];
  function restorePlace(place = resume.place) {
    if (!place || !$(place[0])) return;
    const r = $(place[0]).getBoundingClientRect(), y = Math.round(r.top + scrollY + r.height * place[1]);
    if (lenis) { lenis.resize(); lenis.scrollTo(y, { immediate: true, force: true }); }        // resize: it clamps to the page height it last knew
    else window.scrollTo({ top: y, behavior: 'auto' });
  }

  /* After a refresh or a direct link the page is still settling (fonts, pins, the lanyard): hold the place until it is
   * steady, and let go the moment the visitor scrolls, taps or presses a key. */
  function holdPlace() {
    restorePlace();
    if (!resume.place) return;
    let ro = null;
    const stop = () => { if (ro) ro.disconnect(); ro = null; USER.forEach(t => removeEventListener(t, stop)); };
    const USER = ['wheel', 'touchstart', 'keydown', 'mousedown', 'popstate'];
    USER.forEach(t => addEventListener(t, stop, { passive: true }));
    ro = new ResizeObserver(() => { if (ro) requestAnimationFrame(() => ro && restorePlace()); });
    ro.observe(document.body);
    setTimeout(stop, 12000);
  }

  // go to a section by its "#id"; also used by the expedition tracker
  function goTo(id, instant) {
    const target = $(id);
    if (!target) return;
    const el = target.closest('.pin-spacer') || target;
    if (!lenis || instant) {
      const top = () => id === '#hero-section' ? 0 : el.getBoundingClientRect().top + scrollY;
      if (lenis) lenis.scrollTo(top(), { immediate: true, force: true }); else window.scrollTo({ top: top(), behavior: 'auto' });
      return;
    }
    // if the page is still settling (pins refreshing, the opening collapsing) the target can move mid-scroll — re-aim once it lands
    lenis.scrollTo(el, { duration: 1.5, onComplete: () => {
      if (Math.abs(el.getBoundingClientRect().top) > 4) lenis.scrollTo(el, { duration: 0.6, force: true });
    } });
  }

  /* ------------------------------------------------------------------ *
   * Tiny UI sounds (WebAudio, no files)
   * ------------------------------------------------------------------ */
  let soundOn = true, actx = null, lastHover = null;
  function tick(freq = 640, dur = 0.05, vol = 0.025) {
    if (!soundOn) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime;
      o.type = 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(actx.destination);
      o.start(t); o.stop(t + dur);
    } catch (e) { /* audio blocked — ignore */ }
  }
  function initSound() {
    const btn = $('#sound-toggle');
    btn.addEventListener('click', () => {
      soundOn = !soundOn;
      btn.setAttribute('aria-pressed', String(soundOn));
      btn.title = soundOn ? 'Mute UI sounds' : 'Unmute UI sounds';
      if (soundOn) tick(880);
    });
    document.addEventListener('pointerover', e => {
      const el = e.target.closest('a, button');
      if (el && el !== lastHover) { lastHover = el; tick(520 + Math.random() * 120, 0.035, 0.015); }
      else if (!el) lastHover = null;
    });
    document.addEventListener('click', e => { if (e.target.closest('a, button')) tick(780, 0.07, 0.03); });
  }

  /* ------------------------------------------------------------------ *
   * HERO — ScrollExpand opening (port of React Bits' <ScrollExpand />): a rounded frame with "Hello" over it
   * opens to full screen as you scroll; the scene inside it IS the first page (name, mountain, role),
   * which settles into place as the frame finishes opening.
   * ------------------------------------------------------------------ */
  const hero = {
    el: $('#hero-section'), active: true, p: 0,
    stage: $('.hero-stage'), frame: $('#hero-frame'), media: $('#hero-media'), hello: $('#hero-hello'),
    intro: $('#hero-intro'), hint: $('#scroll-hint'), head: $('.intro-head'), side: $('.intro-side')
  };
  // ScrollExpand settings (same meaning as the React props)
  const EXPAND = { startWidth: 42, startHeight: 58, startRadius: 24, endRadius: 0, mediaZoom: 1.35, scrollDistance: 1.2, holdDistance: 0.35 };

  const dust = { mx: 0, my: 0, tx: 0, ty: 0, px: -999, py: -999 };
  function sizeCanvas(cv, scale = 1) {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5) * scale;         // soft shapes: no one can tell 1.5x from 3x, the GPU can
    const w = cv.clientWidth, h = cv.clientHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }
  // pointer parallax for the mountain layers (eases toward the pointer)
  function heroParallax() {
    dust.mx += (dust.tx - dust.mx) * 0.05; dust.my += (dust.ty - dust.my) * 0.05;
    hero.stage.style.setProperty('--mx', dust.mx.toFixed(3));
    hero.stage.style.setProperty('--my', dust.my.toFixed(3));
    hero.stage.style.setProperty('--sy', hero.done ? clamp(scrollY / innerHeight).toFixed(3) : 0);   // layers part as you climb away
  }
  window.addEventListener('pointermove', e => {
    dust.tx = (e.clientX / innerWidth - 0.5) * 2;
    dust.ty = (e.clientY / innerHeight - 0.5) * 2;
    if (e.pointerType !== 'touch') { dust.px = e.clientX; dust.py = e.clientY; }
  }, { passive: true });

  // ---- Mountain intro: the range itself is a photo (assets/mountain.webp); fog and snow are drawn here
  const mtn = { fog: $('#m-fog') };
  function rng(seed) {
    return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function fogPuffs(ctx, n, R, xr, yr, rr, col, ar) {
    for (let i = 0; i < n; i++) {
      const x = xr[0] + R() * (xr[1] - xr[0]), y = yr[0] + Math.pow(R(), 0.7) * (yr[1] - yr[0]), r = rr[0] + R() * (rr[1] - rr[0]);
      const a = ar[0] + R() * (ar[1] - ar[0]);
      ctx.save(); ctx.translate(x, y); ctx.scale(2.2, 1);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g; ctx.fillRect(-r, -r, r * 2, r * 2); ctx.restore();
    }
  }

  // Cloud bank swallowing the base of the range (drifts slowly via CSS)
  function drawFog() {
    const { ctx, w, h } = sizeCanvas(mtn.fog);
    ctx.clearRect(0, 0, w, h);
    const R = rng(5), m = w < 900;
    fogPuffs(ctx, Math.round(w / 22), R, [0, w], [h * 0.72, h * 1.02], [w * (m ? 0.05 : 0.025), w * (m ? 0.13 : 0.075)], '150,166,194', [0.06, 0.18]);
    fogPuffs(ctx, Math.round(w / 40), R, [0, w], [h * 0.8, h * 1.05], [w * 0.04, w * 0.1], '14,24,44', [0.35, 0.6]);
    fogPuffs(ctx, Math.round(w / 30), R, [0, w], [h * 0.84, h * 1.0], [w * 0.015, w * 0.04], '190,202,222', [0.08, 0.2]);
    const g = ctx.createLinearGradient(0, h * 0.86, 0, h);
    g.addColorStop(0, 'rgba(11,11,12,0)'); g.addColorStop(1, 'rgba(11,11,12,.95)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }

  // Falling snow over the intro (only animated while the intro is on screen)
  const snow = { cv: $('#m-snow'), ctx: null, w: 0, h: 0, pts: [] };
  function initSnow() {
    Object.assign(snow, sizeCanvas(snow.cv));
    snow.pts = Array.from({ length: Math.round(snow.w * snow.h / 6000 * perf.q) }, () => ({ gx: 0, gy: 0,
      x: Math.random() * snow.w, y: Math.random() * snow.h, r: 0.4 + Math.pow(Math.random(), 2) * 1.8,
      v: 0.6 + Math.random() * 1.6, a: 0.2 + Math.random() * 0.6, ph: Math.random() * 6.28
    }));
  }
  function drawSnow() {
    const { ctx, w, h, pts } = snow;
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = '#fff'; ctx.lineCap = 'round';
    for (const p of pts) {
      // flakes near the pointer are brushed aside, then drift back into the fall
      const dx = p.x - dust.px, dy = p.y - dust.py, d2 = dx * dx + dy * dy;
      if (d2 < 16900 && d2 > 1) { const d = Math.sqrt(d2), f = (1 - d / 130) * 0.5; p.gx += dx / d * f; p.gy += dy / d * f * 0.6; }
      p.gx *= 0.94; p.gy *= 0.94;
      p.y += p.v + p.gy; p.x += -0.45 * p.v + Math.sin(p.ph + p.y * 0.012) * 0.3 + p.gx;
      if (p.y > h + 8) { p.y = -8; p.x = Math.random() * (w + 200); }
      if (p.x < -10) p.x += w + 20;
      ctx.globalAlpha = p.a; ctx.lineWidth = p.r;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + 0.45 * p.v * 2.5, p.y - p.v * 2.5); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // ---- Typewriter for the role line (starts when the intro fades in, resets when you scroll back up)
  const type = { tw: null, state: 'idle' };
  function startType() {
    if (type.state !== 'idle') return;
    type.state = 'typing';
    const el = $('#intro-type-text'), text = D.intro.typed, o = { n: 0 };
    if (minimal) { el.textContent = text; type.state = 'done'; return; }
    type.tw = gsap.to(o, {
      n: text.length, duration: Math.max(1.2, text.length * 0.045), ease: 'none', delay: 0.25,
      onUpdate: () => { el.textContent = text.slice(0, Math.round(o.n)); },
      onComplete: () => { type.state = 'done'; }
    });
  }
  function resetType() {
    if (type.state === 'idle') return;
    if (type.tw) type.tw.kill();
    $('#intro-type-text').textContent = '';
    type.state = 'idle';
  }

  function heroRender(p) {
    hero.p = p;
    const c = EXPAND, e = smooth(p, 0, 1);
    // the frame opens from a rounded window to full screen, and the scene inside eases out of its zoom
    const w = c.startWidth + (100 - c.startWidth) * e, hgt = c.startHeight + (100 - c.startHeight) * e;
    const ix = Math.max(0, (100 - w) / 2), iy = Math.max(0, (100 - hgt) / 2), r = c.startRadius + (c.endRadius - c.startRadius) * e;
    hero.frame.style.clipPath = `inset(${iy}% ${ix}% ${iy}% ${ix}% round ${r}px)`;
    hero.media.style.transform = `scale(${c.mediaZoom + (1 - c.mediaZoom) * e})`;
    // "Hello" lifts away, the hint fades as soon as you start
    // "Hello" comes towards you and dissolves, as if the camera passed through it…
    const out = smooth(p, 0.28, 0.72);
    hero.hello.style.opacity = 1 - out;
    hero.hello.style.transform = `translate3d(0, ${-20 * out}px, 0) scale(${1 + 0.55 * out * out})`;
    hero.hello.style.visibility = out >= 1 ? 'hidden' : '';
    const gone = smooth(p, 0, 0.12);
    hero.hint.style.opacity = 1 - gone;
    hero.hint.style.transform = `translate3d(0, ${8 * gone}px, 0)`;
    // the first page's text arrives as the frame reaches full bleed
    const inn = smooth(p, 0.68, 1);
    // …and the first page arrives behind it in order: "Hello, I'm" → HARI → GANESH J → the role → the buttons
    const step = (el, a, b, y) => { const k = smooth(p, a, b); el.style.opacity = k; el.style.transform = k >= 1 ? '' : `translate3d(0, ${(y * (1 - k)).toFixed(1)}px, 0)`; };
    step($('#intro-eyebrow'), 0.5, 0.74, 16);
    hero.lines = hero.lines || $$('#intro-name .nl > span');
    hero.lines.forEach((l, i) => { const k = smooth(p, 0.56 + i * 0.09, 0.84 + i * 0.09); l.style.transform = k >= 1 ? '' : `translate3d(0, ${(105 * (1 - k)).toFixed(1)}%, 0)`; });
    step($('.intro-type'), 0.72, 0.94, 18);
    step($('.intro-cta'), 0.8, 1, 18);
    hero.intro.classList.toggle('is-live', inn > 0.6);
    hero.stage.style.setProperty('--hp', e.toFixed(3));            // the mountains rise into place as it opens
    if (inn > 0.25) startType(); else if (inn < 0.02) resetType();
  }

  // role lines sit just under the two-line name, whatever size the name ends up
  function placeRole() {
    const head = $('.intro-head'), side = $('.intro-side');
    side.style.top = (head.offsetTop + head.offsetHeight + Math.max(14, innerHeight * 0.025)) + 'px';
  }

  let heroVeil = null;
  // Once the frame has fully opened: lock it open and drop the extra scroll length, so the first page becomes an
  // ordinary full-screen section. Whatever is on screen stays put (the scroll position is shifted by the removed length).
  function finishOpening(trigger) {
    if (hero.done) return;
    hero.done = true;
    heroRender(1);
    $('#skip-intro').hidden = true;
    store.set('hg-seen', '1');
    const removed = hero.el.offsetHeight - innerHeight, y = window.scrollY;
    const dest = lenis ? lenis.targetScroll : y;                     // where a running smooth scroll (e.g. a nav link) was heading
    hero.el.classList.add('is-open');
    trigger.kill();
    const target = Math.max(0, y - removed);
    if (lenis) lenis.scrollTo(target, { immediate: true, force: true }); else window.scrollTo(0, target);
    ScrollTrigger.refresh();
    // keep heading to the same place: it moved up by the removed length too
    if (lenis && Math.abs(dest - y) > 4) lenis.scrollTo(Math.max(0, dest - removed), { duration: 1.1, force: true });
  }

  // "Skip intro": open the frame at once instead of by scrolling
  function skipIntro() {
    if (hero.done || hero.skipping) return;
    hero.skipping = true;
    if (hero.loading) hero.loading.progress(1);
    const o = { p: hero.p };
    gsap.to(o, { p: 1, duration: 0.8, ease: 'power2.inOut', onUpdate: () => heroRender(o.p), onComplete: () => {
      finishOpening(hero.expand);
      $('.cta-main').focus({ preventScroll: true });
    } });
  }

  function initHero() {
    $('#skip-intro').addEventListener('click', skipIntro);
    if (minimal) {                                                  // no opening, no canvases: the first page as a still
      hero.done = true; hero.el.classList.add('is-open'); $('#skip-intro').hidden = true;
      heroRender(1); placeRole(); webFonts.then(placeRole);
      return;
    }
    drawFog(); initSnow(); placeRole(); webFonts.then(placeRole);
    // the mountain as a dither veil (js/dither-veil.js): the pointer reveals the real photo, clicks send a reveal wave
    if (window.DitherVeil) heroVeil = DitherVeil.mount($('.hero-mountains .m-photo'), {
      src: location.protocol === 'file:' && window.MOUNTAIN_DATA_URI ? window.MOUNTAIN_DATA_URI : null,
      pixelSize: 2, inkColor: '#0e1a2e', paperColor: '#dfe8f5', contrast: 1.15, brightness: 0.04, revealRadius: 200, softness: 0.6, linger: 1
    });
    if (heroVeil) heroVeil.intro();                                // the mountain dithers in inside the resting frame
    heroRender(0);
    hero.stage.addEventListener('click', e => {
      if (e.target.closest('a, button') || !heroVeil) return;
      heroVeil.burst(e.clientX, e.clientY);
    });
    // the frame opens over scrollDistance screens, then holds at full bleed for holdDistance before the page moves on.
    // It only opens once: when it reaches the first page it stays open, and scrolling back up never returns to "Hello".
    if (resume.seen || (resume.place && resume.place[0] !== '#hero-section')) { hero.done = true; hero.el.classList.add('is-open'); $('#skip-intro').hidden = true; heroRender(1); }   // already seen in this tab, or a deep link: straight in
    const expand = hero.expand = hero.done ? null : ScrollTrigger.create({
      trigger: hero.el, start: 'top top', end: () => '+=' + Math.round(innerHeight * EXPAND.scrollDistance),
      onUpdate: s => {
        if (hero.done || hero.skipping) return;
        heroRender(s.progress);
        if (s.progress >= 0.999) requestAnimationFrame(() => finishOpening(expand));
      },
      invalidateOnRefresh: true
    });
    ScrollTrigger.create({ trigger: hero.el, start: 'top bottom', end: 'bottom top', onToggle: s => { hero.active = s.isActive; } });
  }

  /* ------------------------------------------------------------------ *
   * ABOUT — the story and learning as one climb up a real peak (school trailhead → two ropes → camps → summit)
   * ------------------------------------------------------------------ */
  const SVGNS = 'http://www.w3.org/2000/svg';
  function vnoise(seed, n = 256) {
    const r = rng(seed), v = Array.from({ length: n }, r);
    return x => { const i = Math.floor(x), f = x - i, a = v[((i % n) + n) % n], b = v[(((i + 1) % n) + n) % n]; return a + (b - a) * f * f * (3 - 2 * f); };
  }
  const smoothPath = pts => {                                   // Catmull-Rom → cubic Béziers
    let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      d += `C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)},${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)},${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
    }
    return d;
  };

  // faint topographic contour lines behind the whole section
  function drawTopo(svg = $('#topo'), sec = $('#about'), seed = 17) {
    const w = sec.clientWidth, h = sec.clientHeight;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const R = rng(seed), centers = seed === 17 ? [[w * 0.12, h * 0.12], [w * 0.88, h * 0.5], [w * 0.2, h * 0.86]] : [[w * 0.92, h * 0.2], [w * 0.06, h * 0.9]];
    let out = '';
    centers.forEach(([cx, cy], ci) => {
      const nz = vnoise(40 + ci);
      for (let k = 1; k <= 14; k++) {
        const r0 = k * Math.min(w, 900) * 0.035, pts = [];
        for (let a = 0; a < 64; a++) {
          const t = a / 64 * 6.2832, rr = r0 * (1 + 0.28 * (nz(Math.cos(t) * 2 + k * 0.15 + 10) - 0.5) + 0.12 * (nz(t * 3 + k) - 0.5));
          pts.push([cx + Math.cos(t) * rr * 1.5, cy + Math.sin(t) * rr]);
        }
        pts.push(pts[0], pts[1]);
        out += `<path d="${smoothPath(pts)}"/>`;
      }
    });
    svg.innerHTML = out;
  }

  // the stops of the climb: trailhead (school), the fork (two degrees at once), then one camp per story item
  function storyStops() {
    const edu = D.about.items.filter(it => it.cat === 'edu'), core = D.about.items.filter(it => it.cat === 'core'), S = D.about.story;
    const stops = [];
    if (edu[0]) stops.push({ kind: 'edu', name: S.start, short: edu[0].title, items: [edu[0]] });
    if (edu.length > 1) stops.push({ kind: 'fork', name: S.fork, short: edu.slice(1).map(it => it.title).join(' + '), items: edu.slice(1) });
    core.forEach((it, i) => stops.push({ kind: 'camp', name: S.camps[i] || 'Camp ' + (i + 1), short: it.title, items: [it] }));
    return stops;
  }

  /* The route, in fractions of the photo (x across, y down). The main rope (lime) runs trailhead → VIT → base camp →
   * up the face to the summit; the second rope (blue) runs trailhead → IIT Madras → base camp, in step with the first. */
  const ROUTE = {
    vit:   [[0.30, 0.82], [0.36, 0.785], [0.42, 0.755], [0.48, 0.72], [0.545, 0.685]],
    iitm:  [[0.30, 0.82], [0.37, 0.835], [0.45, 0.81], [0.51, 0.76], [0.545, 0.685]],
    climb: [[0.545, 0.685], [0.505, 0.63], [0.47, 0.565], [0.51, 0.505], [0.58, 0.46], [0.625, 0.405], [0.585, 0.335], [0.535, 0.26], [0.55, 0.18], [0.575, 0.11], [0.592, 0.048]],
    campAt: [0, 2, 5, 7, 10]                               // which climb points are the camps
  };
  const VBW = 1000, VBH = 623.3, P = ([x, y]) => [x * VBW, y * VBH], PEAKX = 0.592;
  const asc = { el: $('#ascent'), svg: $('#ascent-svg'), stops: [], camp: -1, main: null, rope: null, L: 0, Lr: 0, Lbase: 0, stopL: [], st: null };

  function layoutAscent() {
    asc.stops = storyStops();
    const mainPts = ROUTE.vit.concat(ROUTE.climb.slice(1)).map(P), ropePts = ROUTE.iitm.map(P);
    const dMain = smoothPath(mainPts), dRope = smoothPath(ropePts);
    const camps = ROUTE.campAt.map(k => P(ROUTE.climb[k]));
    const anchors = [P(ROUTE.vit[0]), P(ROUTE.vit[2])].concat(camps);              // where each stop sits on the main rope
    const label = (pt, txt, side, cls = '', stop = 0) => `<g class="camp ${cls}" data-stop="${stop}" transform="translate(${pt[0].toFixed(1)},${pt[1].toFixed(1)})">
        <rect class="camp-hit" x="-26" y="-34" width="52" height="46"/><line x1="0" y1="0" x2="0" y2="-24"/><path d="M0,-24 L14,-19 L0,-14Z"/>
        <text x="${side > 0 ? 18 : -18}" y="-13" text-anchor="${side > 0 ? 'start' : 'end'}">${esc(txt.toUpperCase())}</text></g>`;
    // the mountain: stacked contour lines (each one a slice of the surface, filled so it hides the lines behind it)
    const mobile = innerWidth < 900, N = mobile ? 30 : 44, cx = PEAKX * VBW;
    const top = VBH * 0.148, bottom = VBH * 0.98, gap = (bottom - top) / (N - 1);
    const ic = Math.round(N * 0.32), Hm = ic * gap + VBH * 0.1;           // puts the summit where the route ends
    const nzA = vnoise(5), nzB = vnoise(9), sx = i => VBW * 0.16 * (0.75 + 0.9 * i / N);
    const surf = (x, i) => {
      const amp = Hm * Math.exp(-Math.pow((i - ic) / (N * (i < ic ? 0.17 : 0.5)), 2));
      const d = (x - cx) / sx(i), side = Math.exp(-Math.pow((x - cx - sx(i) * 1.7) / (sx(i) * 0.8), 2)) * 0.35;
      const ridge = Math.exp(-d * d) + side;
      return top + i * gap - amp * ridge * (1 + 0.16 * (nzA(x / 55 + i * 0.7) - 0.5)) - 6 * (nzB(x / 18 + i * 3.1) - 0.5) * ridge;
    };
    let lines = '';
    for (let i = 0; i < N; i++) {
      const pts = [];
      for (let x = -40; x <= VBW + 40; x += 6) pts.push(`${x},${surf(x, i).toFixed(1)}`);
      lines += `<path class="ct" style="opacity:${(0.35 + 0.65 * i / N).toFixed(2)}" d="M${pts.join('L')}L${VBW + 40},${VBH + 300}L-40,${VBH + 300}Z"/>`;
    }
    asc.svg.innerHTML = `
      <defs><filter id="trail-glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3"/></filter>
        <linearGradient id="ct-grad" gradientUnits="userSpaceOnUse" x1="0" y1="${(top - Hm * 0.4).toFixed(1)}" x2="0" y2="${bottom.toFixed(1)}">
          <stop offset="0" stop-color="#eef3fa"/><stop offset=".35" stop-color="#9fbbe0"/><stop offset=".7" stop-color="#3a6aa8"/><stop offset="1" stop-color="#14365f"/>
        </linearGradient></defs>
      <g class="ct-lines">${lines}</g>
      <path class="trail-base" d="${dMain}"/>
      <path class="rope-base" d="${dRope}"/>
      <path id="rope-line" class="rope-line" d="${dRope}" pathLength="1"/>
      <path id="trail-glow" class="trail-line" d="${dMain}" filter="url(#trail-glow)" opacity=".75" pathLength="1"/>
      <path id="trail-line" class="trail-line" d="${dMain}" pathLength="1"/>
      <g id="trail-camps">
        ${label(anchors[0], D.about.story.start, -1, 'edu')}
        <text class="rope-tag rope-tag-vit" x="${P(ROUTE.vit[2])[0] - 14}" y="${P(ROUTE.vit[2])[1] - 12}" text-anchor="end">VIT</text>
        <text class="rope-tag rope-tag-iitm" x="${P(ROUTE.iitm[2])[0] + 10}" y="${P(ROUTE.iitm[2])[1] + 26}">IIT MADRAS</text>
        ${camps.map((pt, i) => label(pt, D.about.story.camps[i] || '', i % 2 ? 1 : -1, '', i + 2)).join('')}
      </g>
      <circle id="rope-climber" class="rope-climber" r="5"/>
      <circle id="climber-ring" r="13" class="climber-ring"/>
      <circle id="climber" r="5.5" class="climber"/>`;
    asc.main = $('#trail-line'); asc.rope = $('#rope-line');
    const base = $('.trail-base', asc.svg), rb = $('.rope-base', asc.svg);
    asc.L = base.getTotalLength(); asc.Lr = rb.getTotalLength();
    asc.basePath = base; asc.ropePath = rb;
    // trail length at each stop (nearest sample)
    const samples = [];
    for (let k = 0; k <= 800; k++) { const L = asc.L * k / 800, p = base.getPointAtLength(L); samples.push([L, p.x, p.y]); }
    const nearest = pt => samples.reduce((b, sm) => Math.hypot(sm[1] - pt[0], sm[2] - pt[1]) < Math.hypot(b[1] - pt[0], b[2] - pt[1]) ? sm : b)[0] / asc.L;
    asc.stopL = anchors.slice(0, asc.stops.length).map(nearest);
    asc.stopL[0] = 0; asc.stopL[asc.stopL.length - 1] = 1;
    asc.Lbase = nearest(camps[0]);
    asc.camp = -1;
    ascentRender(asc.st ? asc.st.progress : 0);
  }

  function setCamp(i) {
    if (i === asc.camp) return;
    const first = asc.camp === -1;
    asc.camp = i;
    const stop = asc.stops[i], card = $('#ascent-card');
    const fill = () => {
      const it = stop.items[0];
      if (stop.kind === 'fork') {
        $('#ac-label').textContent = `— ${stop.name} · two ropes, climbed together`;
        $('#ac-title').textContent = stop.items.map(x => x.title).join(' + ');
        $('#ac-sub').textContent = `${(it.sub || '').split(' · ')[0]} · two degrees in parallel`;
        $('#ac-text').innerHTML = stop.items.map((x, k) => `<div class="ac-rope"><i class="rope-key ${k ? 'is-iitm' : 'is-vit'}"></i><div><b>${esc(x.title)}</b><span>${esc(x.text)}</span></div></div>`).join('');
        $('#ac-tags').innerHTML = [...new Set(stop.items.flatMap(x => x.tags))].map(t => `<span class="tag">${esc(t)}</span>`).join('');
      } else {
        $('#ac-label').textContent = `— ${stop.name} · ${it.label}`;
        $('#ac-title').textContent = it.title;
        $('#ac-sub').textContent = it.sub;
        $('#ac-text').innerHTML = `<p>${esc(it.text)}</p>`;
        $('#ac-tags').innerHTML = it.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('');
      }
      $('#alt-camp').textContent = stop.name;
    };
    const here = $(`#trail-camps .camp[data-stop="${i}"]`);
    $$('#trail-camps .camp').forEach(c => c.classList.toggle('is-here', c === here));
    $$('#alt-camps button').forEach((b, k) => { if (k === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    $$('#alt-camps li').forEach((li, k) => { li.classList.toggle('is-on', k === i); li.classList.toggle('is-done', k < i); });
    // flags: trailhead flag is stop 0, camp flags are stops 2+
    $$('#trail-camps .camp').forEach((c, k) => c.classList.toggle('on', (k === 0 ? 0 : k + 1) <= i));
    asc.svg.classList.toggle('at-fork', stop.kind === 'fork');
    if (first) { fill(); return; }
    gsap.killTweensOf(card);
    gsap.to(card, { opacity: 0, y: -10, duration: 0.18, ease: 'power2.in', onComplete: () => {
      fill(); gsap.fromTo(card, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.45, ease: 'power3.out' });
    } });
  }

  function ascentRender(p) {
    if (!asc.L) return;
    const e = clamp(p * 1.06);                                 // reach the summit a little before the pin ends
    asc.main.style.strokeDashoffset = 1 - e; $('#trail-glow').style.strokeDashoffset = 1 - e;
    const pt = asc.basePath.getPointAtLength(asc.L * e);
    ['#climber', '#climber-ring'].forEach(id => { const c = $(id); c.setAttribute('cx', pt.x); c.setAttribute('cy', pt.y); });
    // the second rope keeps pace with the main one until both reach base camp
    const fr = clamp(e / asc.Lbase), rp = asc.ropePath.getPointAtLength(asc.Lr * fr), rc = $('#rope-climber');
    asc.rope.style.strokeDashoffset = 1 - fr;
    rc.setAttribute('cx', rp.x); rc.setAttribute('cy', rp.y); rc.style.opacity = e > 0.002 && fr < 1 ? 1 : 0;
    let i = 0;
    asc.stopL.forEach((L, k) => { if (e >= L - 0.01) i = k; });
    setCamp(i);
    const alts = D.about.story.alts, n = asc.stopL.length - 1;
    let alt = alts[0];
    for (let k = 0; k < n; k++) if (e >= asc.stopL[k]) alt = alts[k] + (alts[k + 1] - alts[k]) * clamp((e - asc.stopL[k]) / (asc.stopL[k + 1] - asc.stopL[k]));
    const shown = Math.round(alt / 10) * 10;
    asc.alt = alt;                                             // the expedition tracker shows the same number
    asc.el.style.setProperty('--climb', e.toFixed(3));         // the sky warms as you gain height
    $('#alt-val').textContent = shown >= 1000 ? shown.toLocaleString('en-IN') : shown;
    $('#alt-fill').style.transform = `scaleY(${clamp((alt - alts[0]) / (alts[n] - alts[0]))})`;
  }

  function layoutAbout() { if (innerWidth >= 900) layoutAscent(); drawTopo(); if (chart.svg) layoutChart(); }

  // jump straight to a milestone of the climb
  function goStop(i) {
    if (!asc.st || !asc.stopL.length) return;
    const p = Math.min(1, (asc.stopL[i] + (i && i < asc.stopL.length - 1 ? 0.012 : 0)) / 1.06), top = asc.st.start + (asc.st.end - asc.st.start) * p;
    lenis ? lenis.scrollTo(top, { duration: 1.1 }) : window.scrollTo({ top, behavior: 'smooth' });
  }

  const wide = matchMedia('(min-width: 900px)');
  function initTimeline() {
    const list = $('#lite-story'), items = $$('li', list);
    const io = new IntersectionObserver(en => en.forEach(x => x.target.classList.toggle('is-on', x.isIntersecting || x.boundingClientRect.top < 0)), { rootMargin: '0px 0px -35% 0px' });
    items.forEach(li => io.observe(li));
    ScrollTrigger.create({ trigger: list, start: 'top 65%', end: 'bottom 65%', onUpdate: s => list.style.setProperty('--tl', s.progress.toFixed(3)) });
  }
  function pinAscent() {
    if (asc.st || !wide.matches) return;
    // the stage stays on screen with position: sticky (like Tech Stack): the browser holds it, so nothing jumps at either end
    asc.el.style.setProperty('--climb-len', `${Math.max(2, asc.stops.length * 0.5) * 100}vh`);
    asc.st = ScrollTrigger.create({
      trigger: asc.el, start: 'top top', end: 'bottom bottom', invalidateOnRefresh: true,
      onUpdate: s => ascentRender(s.progress)
    });
  }
  function initAbout() {
    if (minimal) { drawTopo(); layoutChart(); return; }
    layoutAbout();
    $('#alt-camps').addEventListener('click', e => { const b = e.target.closest('[data-stop]'); if (b) goStop(+b.dataset.stop); });
    asc.svg.addEventListener('click', e => { const c = e.target.closest('.camp'); if (c) goStop(+c.dataset.stop); });
    pinAscent(); initTimeline();
    wide.addEventListener('change', () => { if (wide.matches) pinAscent(); else if (asc.st) { asc.st.kill(true); asc.st = null; } ScrollTrigger.sort(); ScrollTrigger.refresh(); });
    if (wide.matches) gsap.from(['.ascent-head', '.altimeter'], { opacity: 0, y: 30, duration: 0.9, stagger: 0.1, ease: 'power3.out', scrollTrigger: { trigger: asc.el, start: 'top 70%' } });
  }

  /* ------------------------------------------------------------------ *
   * TECH STACK — a real snow peak (photo, sky cut out) divided into altitude bands, one per build stage:
   * Code at the base, up to Telemetry at the summit. Scrolling first raises the peak and draws the band
   * lines bottom-up, then lights each band in turn (lime wash + a light sweep). Hover or click a band name to jump.
   * ------------------------------------------------------------------ */
  const T = D.tech.stages.length;
  const BUILD = 0.14;                                      // share of the scroll spent raising the peak
  const LEVELS = [0, 0.2, 0.38, 0.55, 0.71, 1.2];           // band boundaries as a share of base → summit
  const SP = window.SNOW_PEAK || { aspect: 2.27, peak: [0.52, 0.06], ridge: Array(101).fill(0.5), n: 0, data: '' };
  const PEAK = { x: SP.peak[0], y: SP.peak[1], base: 0.86 };   // summit + where the bands end, as fractions of the frame
  const RIDGE = SP.ridge;                                         // the peak's skyline, 101 samples across
  const bandY = f => PEAK.base - (PEAK.base - PEAK.y) * f;
  const strata = { peak: $('#peak'), stage: $('#tech-stage'), idx: -2, u: 0, build: -1, st: null, groups: [], legend: [], rv: { v: 100 }, on: false };

  /* ---- the peak made of snow: ~11k dots (decoded once). A dot "falls" into place the moment its band is uncovered;
   * dots above the uncovered line stay as a faint ghost of the mountain. The active band's dots glow lime. */
  const snowPeak = { cv: $('#peak-dots'), ctx: null, w: 0, h: 0, dots: null, born: null, seed: null, sprites: null };
  function decodeSnow() {
    const bin = atob(SP.data), n = SP.n, dots = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const o = i * 5;
      dots[i * 3] = (bin.charCodeAt(o) | bin.charCodeAt(o + 1) << 8) / 65535;
      dots[i * 3 + 1] = (bin.charCodeAt(o + 2) | bin.charCodeAt(o + 3) << 8) / 65535;
      dots[i * 3 + 2] = bin.charCodeAt(o + 4);
    }
    snowPeak.dots = dots; snowPeak.born = new Float32Array(n); snowPeak.seed = new Float32Array(n);
    const r = rng(91); for (let i = 0; i < n; i++) snowPeak.seed[i] = r();
  }
  function dotSprite(rgb) {
    const c = document.createElement('canvas'), s = 32; c.width = c.height = s;
    const g = c.getContext('2d'), gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, `rgba(${rgb},1)`); gr.addColorStop(0.45, `rgba(${rgb},.9)`); gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, s, s); return c;
  }
  function sizeSnow() {
    if (!snowPeak.dots && SP.n) decodeSnow();
    const s = sizeCanvas(snowPeak.cv); snowPeak.ctx = s.ctx; snowPeak.w = s.w; snowPeak.h = s.h;
    if (!snowPeak.sprites) snowPeak.sprites = { white: dotSprite('236,242,250'), lime: dotSprite(C.accRgb), gold: dotSprite(C.goldRgb), ghost: dotSprite('140,170,215') };
  }
  function drawSnowPeak(time) {
    const { ctx, w, h, dots } = snowPeak;
    if (!ctx || !dots) return;
    ctx.clearRect(0, 0, w, h);
    const n = SP.n, line = strata.rv.v / 100 - 0.03, act = strata.idx;
    const aTop = act >= 0 ? Math.max(0, bandY(LEVELS[act + 1])) : 2, aBot = act >= 0 ? bandY(LEVELS[act]) : -1;
    const k = w / 1000, S = snowPeak.sprites, hot = act === T - 1 ? S.gold : S.lime;
    // each layer has its own depth: the selected one eases towards you, the others settle back
    const lift = snowPeak.lift = snowPeak.lift || Array(T).fill(0), edge = snowPeak.edge = snowPeak.edge || LEVELS.map(bandY);
    for (let b = 0; b < T; b++) lift[b] += ((b === act ? 1 : 0) - lift[b]) * 0.07;
    // only what can be seen: dots outside the screen are skipped, and slower devices draw fewer, slightly larger ones
    const x0 = (-strata.peak.offsetLeft - 20) / w, x1 = (strata.stage.clientWidth - strata.peak.offsetLeft + 20) / w;
    const keep = perf.q >= 1 ? 1 : clamp(0.3 + perf.q * 0.55, 0.4, 1), grow = 1 / Math.sqrt(keep);
    for (let i = 0; i < n; i++) {
      const x = dots[i * 3], y = dots[i * 3 + 1], b = dots[i * 3 + 2], sd = snowPeak.seed[i];
      if (x < x0 || x > x1 || (i * 0.618034) % 1 > keep) continue;
      const r = (0.5 + b * 0.14) * k * grow;
      if (y < line) {                                    // still hidden: a faint ghost of the mountain
        snowPeak.born[i] = 0;
        if (b > 2 && sd < 0.75) { ctx.globalAlpha = 0.1 + b * 0.014; ctx.drawImage(S.ghost, x * w - r, y * h - r, r * 2, r * 2); }
        continue;
      }
      if (!snowPeak.born[i]) snowPeak.born[i] = time + sd * 0.5;  // just uncovered: let it fall in, staggered
      const age = (time - snowPeak.born[i]) / 1.1;
      if (age < 0) continue;
      const q = Math.min(1, age), fall = (1 - q) * (1 - q);
      let bi = 0; while (bi < T - 1 && y < edge[bi + 1]) bi++;
      const lf = lift[bi], z = 1 + 0.05 * lf;
      const px = (PEAK.x + (x - PEAK.x) * z) * w + Math.sin(sd * 40 + time) * 14 * fall, py = y * h - 7 * k * lf - fall * (60 + sd * 160);
      const rr = r * (1 + 0.22 * lf);
      const tw = 0.82 + 0.18 * Math.sin(time * (1.2 + sd * 2) + sd * 50);
      const inAct = y >= aTop && y <= aBot;
      ctx.globalAlpha = (0.28 + b * 0.075) * q * tw;
      ctx.drawImage(inAct && b > 2 ? hot : S.white, px - rr, py - rr, rr * 2, rr * 2);
    }
    ctx.globalAlpha = 1;
  }

  function layoutStrata() {
    sizeSnow();
    const bands = $('#peak-bands'), leg = $('#peak-legend');
    if (!bands.children.length) {
      // clip the bands to the mountain's skyline (a CSS mask from the image fails when the page is opened as a local file)
      const poly = RIDGE.map((y, k) => `${k}% ${(y * 100 + 0.4).toFixed(2)}%`).join(',');
      bands.style.clipPath = `polygon(${poly},100% 100%,0% 100%)`;
      bands.innerHTML = D.tech.stages.map((st, i) => {
        const top = Math.max(0, bandY(LEVELS[i + 1])), bot = bandY(LEVELS[i]);
        return `<div class="band" data-i="${i}" style="top:${(top * 100).toFixed(2)}%;height:${((bot - top) * 100).toFixed(2)}%"><i class="band-line"></i></div>`;
      }).join('');
      leg.innerHTML = D.tech.stages.map((st, i) => `
        <button class="legend" data-i="${i}" type="button"><i class="leader"></i><span class="lg-layer">L${pad(i + 1)} · ${esc((st.layer || '').toUpperCase())}</span><b class="lg-name">${esc(st.name)}</b></button>`).join('');
      strata.groups = $$('.band', bands);
      strata.legend = $$('.legend', leg);
      [...strata.groups, ...strata.legend].forEach(el => {
        el.addEventListener('click', () => goStage(+el.dataset.i));
        el.addEventListener('pointerenter', () => { strata.groups[+el.dataset.i].classList.add('peek'); strata.legend[+el.dataset.i].classList.add('peek'); });
        el.addEventListener('pointerleave', () => $$('.peek', strata.stage).forEach(n => n.classList.remove('peek')));
      });
    }
    // place each band name level with its band; the leader runs from the right-hand slope to the name
    // offset* ignore the rise-in transform, so the names line up with where the peak comes to rest
    const pk = strata.peak, sr = { width: strata.stage.clientWidth }, mobile = sr.width < 900;
    const pr = { left: pk.offsetLeft, top: pk.offsetTop, width: pk.offsetWidth, height: pk.offsetHeight };
    const legX = sr.width - (mobile ? 16 : Math.max(150, sr.width * 0.12));
    strata.legend.forEach((el, i) => {
      const yf = i === T - 1 ? (PEAK.y + bandY(LEVELS[i])) / 2 + 0.03 : (bandY(LEVELS[i]) + bandY(LEVELS[i + 1])) / 2;
      let k = Math.round(PEAK.x * 100); while (k < 100 && RIDGE[k] < yf) k++;
      const slope = pr.left + pr.width * (k / 100) + 8, y = pr.top + pr.height * yf;
      el.style.top = y + 'px';
      el.style.left = legX + 'px';
      el.style.setProperty('--lead', Math.max(0, legX - slope - 14) + 'px');
    });
    strata.build = -1; strata.idx = -2; strata.reveal = null;
    techRender(strata.u);
  }

  function goStage(k) {
    if (!strata.st) return;
    const top = strata.st.start + (strata.st.end - strata.st.start) * (BUILD + (k + 0.5) * (1 - BUILD) / T);
    lenis ? lenis.scrollTo(top, { duration: 1.2 }) : window.scrollTo({ top, behavior: 'smooth' });
  }

  // how much of the photo is uncovered, as the % from the top where the visible part starts
  const revealTop = k => k >= T - 1 ? -6 : bandY(LEVELS[k + 1]) * 100;
  function setReveal(pct, instant) {
    if (strata.reveal === pct) return;
    strata.reveal = pct;
    gsap.to(strata.rv, { v: pct, duration: instant ? 0 : 1.1, ease: 'power3.inOut', overwrite: true });
  }
  function techRender(p) {
    strata.u = p;
    const b = clamp(p / BUILD);
    if (b !== strata.build) {
      strata.build = b;
      // the foot of the peak fades in, then the Code band (and only that band) rises into view
      strata.peak.style.setProperty('--rise', smooth(b, 0, 0.35).toFixed(3));
      if (p < BUILD) setReveal(+(100 - (100 - revealTop(0)) * smooth(b, 0.15, 1)).toFixed(2), true);
      strata.stage.classList.toggle('strata-built', b >= 1);
    }
    const act = p < BUILD ? -1 : clamp(Math.floor((p - BUILD) / ((1 - BUILD) / T)), 0, T - 1);
    if (act !== strata.idx) setStage(act);
  }
  function setStage(i) {
    strata.idx = i;
    strata.peak.classList.toggle('has-active', i >= 0);
    strata.peak.classList.toggle('at-summit', i === T - 1);
    const shown = Math.max(i, 0);
    strata.legend.forEach((el, k) => el.setAttribute('aria-pressed', String(k === i)));
    [strata.groups, strata.legend].forEach(list => list.forEach((el, k) => {
      el.classList.toggle('is-active', k === i); el.classList.toggle('is-past', i >= 0 && k < i);
      el.classList.toggle('is-shown', k <= shown);                       // bands above the current stage stay hidden
    }));
    if (i >= 0) setReveal(revealTop(i));
    const k = Math.max(i, 0), st = D.tech.stages[k], panel = $('#tech-panel');
    $('#tech-count').textContent = `${pad(k + 1)} / ${pad(T)}`;
    $('#tech-stage-name').textContent = i < 0 ? 'Scroll ↓ — laying the foundations' : `Layer ${pad(k + 1)} / ${st.name}`;
    gsap.killTweensOf(panel);
    if (i < 0) { gsap.to(panel, { opacity: 0, y: 10, duration: 0.25 }); return; }
    tick(220 + k * 90, 0.14, 0.035);
    gsap.to(panel, { opacity: 0, y: 8, duration: 0.15, onComplete: () => {
      $('#tp-num').textContent = `Layer ${pad(k + 1)} · ${st.layer || ''}`;
      $('#tp-name').textContent = st.full || st.name;
      $('#tp-tools').innerHTML = toolList(st.tools);
      gsap.fromTo('#tp-tools li', { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.4, stagger: 0.06, delay: 0.12, ease: 'power2.out' });
      $('#tp-text').textContent = st.text;
      gsap.to(panel, { opacity: 1, y: 0, duration: 0.45, ease: 'power2.out' });
    } });
  }

  function initTech() {
    if (minimal) return;
    strata.st = ScrollTrigger.create({ trigger: '#tech-stack', start: 'top top', end: 'bottom bottom', onUpdate: s => techRender(s.progress) });
    ScrollTrigger.create({ trigger: '#tech-stack', start: 'top bottom', end: 'bottom top', onToggle: s => { strata.on = s.isActive; } });
    layoutStrata();
    gsap.from('.tech-head', { opacity: 0, y: 44, duration: 1, ease: 'power3.out', scrollTrigger: { trigger: '#tech-stack', start: 'top 55%' } });
  }

  /* ------------------------------------------------------------------ *
   * CERTIFICATES — the two looping rows fade up as the section scrolls in
   * ------------------------------------------------------------------ */
  /* Certificate viewer: shows the whole certificate, with a link to the PDF (or the credential page). */
  const certView = { onClose: null, i: 0, zoom: 1, x: 0, y: 0 };
  function fillCertificate(i) {
    const list = D.certs.items, c = list[certView.i = (i + list.length) % list.length];
    const [org, date] = String(c.issuer).split(' · ');
    $('#cv-frame').innerHTML = c.full || c.preview
      ? `<img src="${esc(c.full || c.preview)}" alt="${esc(c.title)} certificate" draggable="false">`
      : `<div class="sc-paper cv-paper"><span class="sp-org">${esc(org)}</span><span class="sp-small">Certificate of completion</span><b>${esc(c.title)}</b><span class="sp-small">Hari Ganesh J${date ? ` · ${esc(date)}` : ''}</span></div>`;
    $('#cv-cap').textContent = `${pad(certView.i + 1)} / ${pad(list.length)} · ${c.title} · ${org}${date ? ' · ' + date : ''}`;
    const pdf = $('#cv-pdf');
    pdf.href = c.file || c.url;
    pdf.querySelector('span').textContent = c.file ? 'Open PDF' : 'View credential';
    zoomCertificate(1);
  }
  // zoom: the + button, a click on the certificate, or the wheel; drag to look around while zoomed
  function zoomCertificate(z, ox = 0, oy = 0) {
    const el = $('#cv-frame').firstElementChild, b = $('#cv-zoom'), f = $('#cv-frame');
    Object.assign(certView, { zoom: z, x: z > 1 ? ox : 0, y: z > 1 ? oy : 0 });
    if (el) el.style.transform = z > 1 ? `translate(${certView.x}px, ${certView.y}px) scale(${z})` : '';
    f.classList.toggle('is-zoomed', z > 1);
    b.textContent = z > 1 ? '－' : '＋'; b.setAttribute('aria-pressed', String(z > 1)); b.setAttribute('aria-label', z > 1 ? 'Zoom out' : 'Zoom in');
  }
  // another certificate, without closing (or tearing anything again)
  function turnCertificate(d) {
    const f = $('#cv-frame');
    gsap.to(f, { opacity: 0, x: -24 * d, duration: 0.16, ease: 'power2.in', onComplete: () => { fillCertificate(certView.i + d); gsap.fromTo(f, { opacity: 0, x: 24 * d }, { opacity: 1, x: 0, duration: 0.3, ease: 'power3.out', clearProps: 'transform' }); } });
  }
  function initViewer() {
    const f = $('#cv-frame'); let g = null;
    $('#cv-prev').addEventListener('click', () => turnCertificate(-1));
    $('#cv-next').addEventListener('click', () => turnCertificate(1));
    $('#cv-zoom').addEventListener('click', () => zoomCertificate(certView.zoom > 1 ? 1 : 2));
    f.addEventListener('pointerdown', e => { if (e.button > 0) return; g = { x: e.clientX, y: e.clientY, ox: certView.x, oy: certView.y }; try { f.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } });
    f.addEventListener('pointermove', e => {
      if (!g || certView.zoom <= 1) return;
      const lx = f.clientWidth * 0.5, ly = f.clientHeight * 0.5;
      certView.x = clamp(g.ox + e.clientX - g.x, -lx, lx); certView.y = clamp(g.oy + e.clientY - g.y, -ly, ly);
      f.firstElementChild.style.transform = `translate(${certView.x}px, ${certView.y}px) scale(${certView.zoom})`;
    });
    f.addEventListener('pointerup', e => {
      if (!g) return;
      const dx = e.clientX - g.x, dy = e.clientY - g.y, still = Math.hypot(dx, dy) < 8, z = certView.zoom; g = null;
      if (still) { const r = f.getBoundingClientRect(); zoomCertificate(z > 1 ? 1 : 2, r.left + r.width / 2 - e.clientX, r.top + r.height / 2 - e.clientY); }
      else if (z <= 1 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) turnCertificate(dx < 0 ? 1 : -1);       // swipe
    });
    f.addEventListener('pointercancel', () => { g = null; });
    f.addEventListener('wheel', e => { e.preventDefault(); zoomCertificate(clamp(certView.zoom * (e.deltaY < 0 ? 1.12 : 0.89), 1, 3), certView.x, certView.y); }, { passive: false });
    document.addEventListener('keydown', e => {
      if ($('#cv').hidden) return;
      if (e.key === 'ArrowRight') turnCertificate(1); else if (e.key === 'ArrowLeft') turnCertificate(-1);
      else keepFocus($('.cv-box'), e);
    });
  }
  // Tab stays inside an open dialog
  function keepFocus(box, e) {
    if (e.key !== 'Tab') return;
    const f = $$('a[href], button:not([disabled]), input, textarea', box).filter(x => x.offsetParent), a = f[0], z = f[f.length - 1];
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && (document.activeElement === z || !box.contains(document.activeElement))) { e.preventDefault(); a.focus(); }
  }
  function showCertificate(i, onClose) {
    if (!D.certs.items[i]) return;
    certView.back = document.activeElement;
    fillCertificate(i);
    certView.onClose = onClose || null;
    const cv = $('#cv');
    gsap.killTweensOf(cv);
    cv.hidden = false;
    gsap.fromTo(cv, { opacity: 0 }, { opacity: 1, duration: 0.3 });
    gsap.fromTo('#cv-full', { opacity: 0, y: 28, scale: 0.96 }, { opacity: 1, y: 0, scale: 1, duration: 0.6, ease: 'power3.out' });
    if (lenis) lenis.stop();
    setTimeout(() => $('#cv-close').focus({ preventScroll: true }), 80);
  }
  function closeCertificate() {
    const cv = $('#cv'); if (cv.hidden) return;
    gsap.to(cv, { opacity: 0, duration: 0.25, onComplete: () => { cv.hidden = true; $('#cv-frame').innerHTML = ''; } });
    if (lenis) lenis.start();
    if (certView.back && certView.back.focus) certView.back.focus({ preventScroll: true });
    const done = certView.onClose; certView.onClose = null;
    if (done) done();
  }

  function initSummits() {
    $('#cv-close').addEventListener('click', closeCertificate);
    $('#cv').addEventListener('click', e => { if (e.target.id === 'cv') closeCertificate(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeCertificate(); });
    initViewer();
    if (minimal) {                                                  // a plain grid of certificates; a click opens each one
      $('#summits').classList.add('is-in');
      $('#ring').addEventListener('click', e => { const card = e.target.closest('.summit-card'); if (card) { e.preventDefault(); showCertificate(+card.dataset.i); } });
      return;
    }
    ScrollTrigger.create({ trigger: '#summits', start: 'top 75%', once: true, onEnter: () => $('#summits').classList.add('is-in') });
    const cards = $$('#ring .summit-card'), n = cards.length, box = $('#cert-ring');
    if (!n) return;
    const ring = { angle: 0, target: null, paused: false, held: false, visible: false, step: 360 / n };
    const narrow = () => box.clientWidth < 600;
    const radius = () => narrow() ? box.clientWidth * 0.62 : Math.max(260, Math.min(520, box.clientWidth * 0.34));
    const front = () => ((Math.round(-ring.angle / ring.step) % n) + n) % n;
    const go = d => { ring.target = (ring.target ?? ring.angle) + d * -ring.step; };
    $('#ring-prev').addEventListener('click', () => go(-1));
    $('#ring-next').addEventListener('click', () => go(1));
    // hovering pauses the ring and settles it on the nearest card, so there is always a front card whose stub can be torn
    box.addEventListener('pointerenter', () => { ring.paused = true; if (ring.target === null) ring.target = Math.round(ring.angle / ring.step) * ring.step; });
    box.addEventListener('pointerleave', () => { ring.paused = false; });
    // phones: swipe the ring to turn it
    let sw = null;
    box.addEventListener('touchstart', e => { sw = e.target.closest('.sc-stub') ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY }; }, { passive: true });
    box.addEventListener('touchend', e => {
      if (!sw) return;
      const dx = e.changedTouches[0].clientX - sw.x, dy = e.changedTouches[0].clientY - sw.y; sw = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.4) { ring.wait = -4000; ring.angle = Math.round(ring.angle / ring.step) * ring.step; ring.target = null; go(dx < 0 ? 1 : -1); }
    }, { passive: true });
    $('#ring-view').addEventListener('click', () => { ring.held = true; showCertificate(front(), () => { ring.held = false; }); });
    ScrollTrigger.create({ trigger: box, start: 'top bottom', end: 'bottom top', onToggle: s => { ring.visible = s.isActive; } });
    let last = -1;
    const render = () => {
      const R = radius();
      cards.forEach((c, i) => {
        const a = (i * ring.step + ring.angle) * Math.PI / 180, z = Math.cos(a);      // z: 1 = facing you, -1 = at the back
        // cards travel round an ellipse and only turn partly toward the centre, so all of them stay readable
        c.style.transform = `translate(-50%, -50%) translate3d(${(Math.sin(a) * R * 1.15).toFixed(1)}px, 0, ${((z - 1) * R * 0.75).toFixed(1)}px) rotateY(${(Math.sin(a) * 32).toFixed(2)}deg)`;
        // on phones only the front card stays visible; the others fade as they turn away
        c.style.opacity = (narrow() ? Math.pow(Math.max(0, z), 6) : 0.3 + 0.7 * Math.max(0, (z + 0.6) / 1.6)).toFixed(3);
        c.style.filter = z > 0.9 ? 'none' : `brightness(${(0.55 + 0.45 * Math.max(0, z)).toFixed(2)})`;
        c.style.zIndex = Math.round(z * 100) + 100;
        c.style.pointerEvents = z > -0.2 ? 'auto' : 'none';            // side cards can be clicked to bring them to the front
        c.classList.toggle('is-front', i === front() && z > 0.6);
      });
      const f = front();
      if (f !== last) { last = f; $('#ring-count').textContent = `${pad(f + 1)} / ${pad(n)}`; }
    };
    gsap.ticker.add((t, dt) => {
      if (!ring.visible) return;
      if (ring.target !== null) {                              // a button press: turn to the next card
        ring.angle += (ring.target - ring.angle) * 0.12;
        if (Math.abs(ring.target - ring.angle) < 0.05) { ring.angle = ring.target; ring.target = null; }
      } else if (!ring.paused && !ring.held && !reduce) {
        if (narrow()) {                                        // phones: rest on each card, then turn to the next
          ring.wait = (ring.wait || 0) + dt;
          if (ring.wait > 3200) { ring.wait = 0; ring.angle = Math.round(ring.angle / ring.step) * ring.step; go(1); }
        } else ring.angle -= Math.min(dt, 50) * 0.006;         // wider screens: slow, continuous turn
      }
      render();
    });
    render();
    initCardTear(ring, cards, i => {                            // turn the ring until card i is at the front
      let t = -i * ring.step;
      while (t - ring.angle > 180) t -= 360;
      while (t - ring.angle < -180) t += 360;
      ring.target = t;
    });
  }

  /* Tear on the card: every certificate card ends in a perforated stub. Grab the front card's stub and pull — the
   * paper bridges along the perforation stretch and snap one by one (farthest from the hinge first), the stub swings
   * free from one end, and when you let go it drops and fades; then the whole certificate opens. Closing it grows the
   * stub back. The tear model follows React Bits' TearTicket. A quick tap on the stub (or Enter on the card) tears
   * it in one go; clicking the certificate picture opens it directly; clicking a side card turns it to the front. */
  function initCardTear(ring, cards, bringToFront) {
    const T = { angle: 16 * Math.PI / 180, stretch: 20, resistance: 0.3, gravity: 2400, retract: 0.17 };   // a short pull is enough on a card
    const NS = 'http://www.w3.org/2000/svg', wrapA = a => Math.atan2(Math.sin(a), Math.cos(a)), F = v => v.toFixed(2);
    const fib = document.createElementNS(NS, 'svg');
    fib.setAttribute('class', 'tear-fibres'); fib.setAttribute('aria-hidden', 'true');
    document.body.appendChild(fib);
    let t = null, suppressUntil = 0;

    function begin(card, x, y) {
      const stub = card.querySelector('.sc-stub'), r = stub.getBoundingClientRect();
      // the stub is lifted off as a row of narrow strips, so it can curl like paper instead of turning like a board
      const ghost = document.createElement('div'), N = r.width < 300 ? 9 : 13, strips = [];
      ghost.className = 'sc-ghost';
      for (let k = 0; k < N; k++) {
        const s = document.createElement('div'), c = stub.cloneNode(true);
        s.className = 'sc-strip'; s.style.cssText = `left:${F(k * r.width / N)}px;width:${F(r.width / N + 0.8)}px`;
        c.style.cssText = `left:${F(-k * r.width / N)}px;width:${F(r.width)}px;height:${F(r.height)}px`;
        s.appendChild(c); ghost.appendChild(s); strips.push(s);
      }
      Object.assign(ghost.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      document.body.appendChild(ghost);
      stub.style.visibility = 'hidden';
      const hingeLeft = (x ?? r.right) > r.left + r.width / 2;           // the stub hinges at the end away from your hand
      const hinge = { x: hingeLeft ? r.left + 10 : r.right - 10, y: r.top };
      ghost.style.transformOrigin = `${F(hinge.x - r.left)}px 0px`;
      fib.innerHTML = '';
      const count = Math.max(8, Math.round(r.width / 22));
      const bridges = Array.from({ length: count }, (_, k) => {
        const bx = r.left + 14 + (r.width - 28) * (k + 0.5) / count, near = document.createElementNS(NS, 'path'), far = document.createElementNS(NS, 'path');
        fib.append(near, far);
        return { x: bx, d: Math.abs(bx - hinge.x), snapped: false, at: 0, span: 0, near, far };
      });
      ring.held = true;
      if (lenis) lenis.stop();
      const p = { x: x ?? r.right - 20, y: y ?? r.top + r.height / 2 };
      t = { card, i: +card.dataset.i, stub, ghost, strips, L: r.width, bend: 0, bendV: 0, hinge, sign: hingeLeft ? 1 : -1, bridges, phase: 'held', theta: 0, thetaV: 0,
        sx: 0, sy: 0, vx: 0, vy: 0, spin: 0, pvx: 0, pvy: 0, pt: performance.now(), t0: performance.now(), fade: 1, age: 0,
        start: p, point: p, grab: p, a0: Math.atan2(p.y - hinge.y, p.x - hinge.x), raf: 0, last: performance.now() };
      t.raf = requestAnimationFrame(step);
    }
    function paint(now) {
      const s = t, ang = s.theta * s.sign, cos = Math.cos(ang), sin = Math.sin(ang);
      s.ghost.style.transform = `translate(${F(s.sx)}px, ${F(s.sy)}px) rotate(${F(ang * 180 / Math.PI)}deg)`;
      s.ghost.style.opacity = F(s.fade);
      s.strips.forEach((st, k) => {                                      // slope grows along the strip row; each strip sits on the curve
        const u = (k + 0.5) / s.strips.length, slope = s.bend * (u - 0.5);
        st.style.transform = `translateY(${F(s.bend * s.L * (u * u - u) / 2)}px) rotate(${F(slope * 57.3)}deg)`;
        st.style.setProperty('--sh', F(Math.min(0.5, Math.abs(slope) * 1.6)));
      });
      let busy = false;
      s.bridges.forEach(b => {
        const dx = b.x - s.hinge.x, ox = b.x, oy = s.hinge.y;
        const tx = s.hinge.x + dx * cos + s.sx, ty = s.hinge.y + dx * sin + s.sy, gx = tx - ox, gy = ty - oy, gap = Math.hypot(gx, gy);
        const live = s.phase !== 'idle' && !reduce;
        if (!b.snapped) {
          if (!live || gap < 0.35) { b.near.style.opacity = b.far.style.opacity = '0'; return; }
          const k = Math.min(1, gap / T.stretch), sag = gap * 0.18, w = F(1.8 - 1.2 * k);
          b.near.setAttribute('d', `M${F(ox - 1.6)},${F(oy)}Q${F(ox - 1.6 + gx / 2)},${F(oy + sag + gy / 2)} ${F(tx - 1.6)},${F(ty)}`);
          b.far.setAttribute('d', `M${F(ox + 1.6)},${F(oy)}Q${F(ox + 1.6 + gx / 2)},${F(oy + sag + gy / 2)} ${F(tx + 1.6)},${F(ty)}`);
          b.near.style.strokeWidth = b.far.style.strokeWidth = w;
          b.near.style.opacity = b.far.style.opacity = '1';
          b.span = gap; return;
        }
        const q = (now - b.at) / 1000 / T.retract;
        if (!live || q >= 1) { b.near.style.opacity = b.far.style.opacity = '0'; return; }
        busy = true;
        const left = (1 - q) * (1 - q), len = (b.span || T.stretch) * 0.5 * left, ux = gap > 0.01 ? gx / gap : 0, uy = gap > 0.01 ? gy / gap : 1;
        b.near.setAttribute('d', `M${F(ox)},${F(oy)}L${F(ox + ux * len)},${F(oy + uy * len)}`);
        b.far.setAttribute('d', `M${F(tx)},${F(ty)}L${F(tx - ux * len)},${F(ty - uy * len)}`);
        b.near.style.strokeWidth = b.far.style.strokeWidth = '0.9';
        b.near.style.opacity = b.far.style.opacity = F(left);
      });
      return busy;
    }
    function snapAll(now) { t.bridges.forEach(b => { if (!b.snapped) { b.snapped = true; b.at = now; } }); }
    function step(now) {
      const s = t; if (!s) return;
      const dt = Math.min(0.034, Math.max(0.001, (now - s.last) / 1000)); s.last = now;
      // the curl: the pulled end leads while the paper still holds, whips as it comes free, flutters as it falls
      const curl = s.phase === 'held' ? s.sign * Math.min(0.55, 0.12 + s.theta * 1.9) : s.phase === 'free' ? Math.max(-0.5, Math.min(0.5, -s.pvy * 0.0005)) + s.sign * 0.14
        : s.phase === 'drop' ? 0.5 * Math.sin(s.age * 16) : 0;
      s.bendV += ((curl - s.bend) * 260 - s.bendV * 17) * dt; s.bend += s.bendV * dt;
      if (s.phase === 'held') {
        const intact = s.bridges.filter(b => !b.snapped).length, hold = intact / s.bridges.length;
        const follow = 0.92 * (1 - T.resistance * hold);              // the paper fights hardest at the start
        const a = Math.atan2(s.point.y - s.hinge.y, s.point.x - s.hinge.x);
        const want = Math.max(0, Math.min(T.angle + 0.1, wrapA(a - s.a0) * s.sign * follow));
        s.theta += (want - s.theta) * (1 - Math.exp(-dt / 0.035));
        const away = Math.max(-2, Math.min(4, (s.point.y - s.start.y) * 0.05)), side = Math.max(-3, Math.min(3, (s.point.x - s.start.x) * 0.05));
        s.sx += (side - s.sx) * (1 - Math.exp(-dt / 0.05)); s.sy += (away - s.sy) * (1 - Math.exp(-dt / 0.05));
        const slack = Math.hypot(s.sx, s.sy);
        let left = 0;
        s.bridges.forEach(b => {
          if (b.snapped) return;
          if (2 * b.d * Math.sin(s.theta / 2) + slack > T.stretch || s.theta >= T.angle) { b.snapped = true; b.at = now; tick(900 + Math.random() * 500, 0.02, 0.012); }
          else left++;
        });
        if (!left) s.phase = 'free';
      } else if (s.phase === 'free') {                                  // it came away: the stub hangs from your hand
        const ang = s.theta * s.sign, cos = Math.cos(ang), sin = Math.sin(ang), gx = s.grab.x - s.hinge.x, gy = s.grab.y - s.hinge.y;
        const wx = s.point.x - s.hinge.x - (gx * cos - gy * sin), wy = s.point.y - s.hinge.y - (gx * sin + gy * cos);
        s.sx += (wx - s.sx) * (1 - Math.exp(-dt / 0.045)); s.sy += (wy - s.sy) * (1 - Math.exp(-dt / 0.045));
        const hang = T.angle * 0.55 + Math.max(-0.3, Math.min(0.3, s.pvx * 0.0009 * s.sign));
        s.theta += (hang - s.theta) * (1 - Math.exp(-dt / 0.12));
      } else if (s.phase === 'drop') {
        s.age += dt; s.vy += T.gravity * dt; s.sx += s.vx * dt; s.sy += s.vy * dt; s.theta += s.spin * dt;
        if (s.age > 0.16) s.fade = Math.max(0, 1 - (s.age - 0.16) / 0.42);
        if (s.fade <= 0) { finish(true); return; }
      } else if (s.phase === 'return') {                                // let go too early: it springs back into place
        s.thetaV += (-300 * s.theta - 24 * s.thetaV) * dt; s.theta += s.thetaV * dt;
        s.sx += -s.sx * (1 - Math.exp(-dt / 0.07)); s.sy += -s.sy * (1 - Math.exp(-dt / 0.07));
        if (Math.abs(s.theta) < 0.001 && Math.abs(s.thetaV) < 0.01 && Math.hypot(s.sx, s.sy) < 0.05) { finish(false); return; }
      }
      paint(now);
      s.raf = requestAnimationFrame(step);
    }
    function drop(vx, vy) {
      const now = performance.now();
      snapAll(now);
      Object.assign(t, { phase: 'drop', vx, vy, spin: Math.max(-6, Math.min(6, vx * 0.004)) + 1.4 * t.sign, age: 0 });
      tick(520, 0.08, 0.03);
    }
    function finish(torn) {
      const s = t; t = null;
      cancelAnimationFrame(s.raf);
      s.ghost.remove(); fib.innerHTML = '';
      if (!torn) { s.stub.style.visibility = ''; ring.held = false; if (lenis) lenis.start(); return; }
      s.card.classList.add('is-torn');
      showCertificate(s.i, () => {                                       // closing the certificate grows the stub back
        s.card.classList.remove('is-torn');
        s.stub.style.visibility = '';
        gsap.fromTo(s.stub, { opacity: 0, y: -12 }, { opacity: 1, y: 0, duration: 0.6, ease: 'power3.out', clearProps: 'opacity,transform' });
        ring.held = false;
      });
    }
    function tearNow(card) {                                            // one-go tear (tap, Enter, reduced motion)
      if (t) return;
      begin(card);
      if (reduce) { snapAll(performance.now()); finish(true); return; }
      t.theta = 0.08;
      drop(120 * t.sign, -320);
    }

    const ringEl = $('#ring');
    cards.forEach(c => c.setAttribute('draggable', 'false'));
    ringEl.addEventListener('pointerdown', e => {
      const stubEl = e.target.closest('.sc-stub'), card = e.target.closest('.summit-card');
      if (!stubEl || !card || !card.classList.contains('is-front') || e.button > 0 || t) return;
      e.preventDefault();
      if (reduce) { tearNow(card); return; }
      begin(card, e.clientX, e.clientY);
      t.id = e.pointerId;
    });
    window.addEventListener('pointermove', e => {
      if (!t || t.id !== e.pointerId) return;
      const now = performance.now(), dt = Math.max(0.004, (now - t.pt) / 1000);
      t.pvx += ((e.clientX - t.point.x) / dt - t.pvx) * 0.35; t.pvy += ((e.clientY - t.point.y) / dt - t.pvy) * 0.35;
      t.pt = now; t.point = { x: e.clientX, y: e.clientY };
    });
    const release = e => {
      if (!t || t.id !== e.pointerId) return;
      t.id = null; suppressUntil = performance.now() + 400;
      const moved = Math.hypot(t.point.x - t.start.x, t.point.y - t.start.y);
      if (t.phase === 'free') {
        const still = performance.now() - t.pt > 80;
        drop(still ? 0 : Math.max(-1600, Math.min(1600, t.pvx)), still ? 0 : Math.max(-1600, Math.min(1200, t.pvy)));
      } else if ((moved < 6 && performance.now() - t.t0 < 450) ||        // a tap: tear it in one go
                 t.bridges.filter(b => b.snapped).length >= t.bridges.length * 0.6) {   // or most of it is already torn
        t.theta = Math.max(t.theta, 0.08); drop(120 * t.sign, -320);
      } else t.phase = 'return';
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);

    ringEl.addEventListener('click', e => {
      const card = e.target.closest('.summit-card'); if (!card) return;
      e.preventDefault();
      if (performance.now() < suppressUntil || e.target.closest('.sc-stub') || t) return;
      if (!card.classList.contains('is-front')) { bringToFront(+card.dataset.i); return; }
      ring.held = true;
      showCertificate(+card.dataset.i, () => { ring.held = false; });
    });
    ringEl.addEventListener('keydown', e => {
      const card = e.target.closest('.summit-card');
      if (!card || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      if (!card.classList.contains('is-front')) { bringToFront(+card.dataset.i); return; }
      tearNow(card);
    });
  }

  /* ------------------------------------------------------------------ *
   * PROJECTS — five summits: case-study cards, each with its own contour peak, that stick and stack as you scroll;
   * the card underneath shrinks back and dims (desktop). On phones they simply fade up one after another.
   * ------------------------------------------------------------------ */
  /* Projects: a rising market chart drawn over Mount Fuji. Tall translucent range bars and small candles climb from
   * left to right through five summits — one per project — whose heights match their altitudes (1,800 → 5,600 m).
   * A glowing trend line joins the summits and ends in an arrow; a light drops from each summit to the base.
   * Each summit has a label (with a blurred backdrop) and a pulsing ring; hovering a summit, its label or its
   * entry in the top-right ticker lights all three; clicking any of them opens that project's details. */
  const ALT = [1800, 2750, 3700, 4650, 5600];               // summit altitudes for projects 01–05 (heights follow these)
  const altOf = i => ALT[i] || 1800 + i * 950;
  const chart = { svg: $('#pc-chart'), sec: $('#projects'), open: -1 };
  function layoutChart() {
    const svg = chart.svg, sec = chart.sec, W = sec.clientWidth, H = sec.clientHeight, list = D.projects.items, n = list.length;
    if (!W || !H || sec.classList.contains('is-quick')) return;
    const mobile = W < 900, head = $('.pm-head'), tape = $('#pc-ticker');
    const headBottom = head.offsetTop + head.offsetHeight, tapeBottom = tape.offsetParent ? tape.offsetTop + tape.offsetHeight : 0;
    const x0 = W * (mobile ? 0.05 : 0.05), x1 = W * (mobile ? 0.95 : 0.95), yBase = H * 0.9;
    const yTop = mobile ? Math.max(H * 0.36, headBottom + 70) : Math.max(H * 0.33, tapeBottom + 100);
    const maxAlt = Math.max(...list.map((_, i) => altOf(i)));
    const vPeak = list.map((_, i) => altOf(i) / maxAlt);                       // 0.32 … 1 — taller summit, higher altitude
    const px = list.map((_, i) => x0 + (x1 - x0) * (0.1 + 0.8 * i / Math.max(1, n - 1)));
    const sig = (x1 - x0) * 0.052, r = rng(29), nz = vnoise(31);
    const trend = x => 0.05 + 0.42 * (x - x0) / (x1 - x0);                    // the market keeps climbing between summits
    const value = x => Math.max(trend(x), ...px.map((p, i) => (vPeak[i] - 0.07) * Math.exp(-Math.pow((x - p) / sig, 2))))
      + 0.045 * (nz(x / 55) - 0.5) + 0.03 * (nz(x / 15 + 40) - 0.5);
    const Y = v => yBase - v * (yBase - yTop);
    const F = v => v.toFixed(1);

    // tall translucent range bars (the "volume" columns of the reference)
    const bars = mobile ? 30 : 64, bstep = (x1 - x0) / bars, bwide = bstep * 0.62;
    let ranges = '';
    for (let k = 0; k < bars; k++) {
      const x = x0 + bstep * (k + 0.5), v = value(x) + (r() - 0.5) * 0.06, half = 0.06 + r() * 0.15;
      const yA = Y(v + half), yB = Math.min(yBase, Y(v - half * 1.2));
      ranges += `<rect class="rb" style="--k:${k}" x="${F(x - bwide / 2)}" y="${F(yA)}" width="${F(bwide)}" height="${F(Math.max(6, yB - yA))}" rx="1.5"/>`;
    }
    // small candles riding the price
    const count = mobile ? 64 : 150, step = (x1 - x0) / count, bw = Math.max(1.6, step * 0.5);
    let prev = value(x0), candles = '';
    for (let k = 0; k < count; k++) {
      const x = x0 + step * (k + 0.5), o = prev, c = value(x) + (r() - 0.5) * 0.05;
      const hi = Math.max(o, c) + r() * 0.025, lo = Math.min(o, c) - r() * 0.025, up = c >= o; prev = c;
      const yo = Y(o), yc = Y(c), top = Math.min(yo, yc), hgt = Math.max(1.4, Math.abs(yo - yc));
      candles += `<g class="cd ${up ? 'up' : 'dn'}" style="--k:${k}"><line x1="${F(x)}" y1="${F(Y(hi))}" x2="${F(x)}" y2="${F(Y(lo))}"/><rect x="${F(x - bw / 2)}" y="${F(top)}" width="${F(bw)}" height="${F(hgt)}" rx=".6"/></g>`;
    }
    // the trend line: start → each summit → an arrow beyond the last one
    const dots = chart.dots = px.map((p, i) => [p, Y(vPeak[i])]);           // each summit dot sits exactly at its altitude on the grid
    const pts = [[x0, Y(trend(x0) + 0.1)], ...dots];
    const last = dots[dots.length - 1], prevDot = dots[dots.length - 2] || pts[0];
    const ang = Math.atan2(last[1] - prevDot[1], last[0] - prevDot[0]) * 0.75;
    const tip = [Math.min(W - 8, last[0] + (mobile ? 22 : 70) * Math.cos(ang)), last[1] + (mobile ? 22 : 70) * Math.sin(ang)];
    pts.push(tip);
    let line = `M${F(pts[0][0])},${F(pts[0][1])}`;
    for (let k = 0; k < pts.length - 1; k++) {                                   // smooth (Catmull-Rom → Bézier)
      const p0 = pts[k - 1] || pts[k], p1 = pts[k], p2 = pts[k + 1], p3 = pts[k + 2] || p2;
      line += `C${F(p1[0] + (p2[0] - p0[0]) / 6)},${F(p1[1] + (p2[1] - p0[1]) / 6)} ${F(p2[0] - (p3[0] - p1[0]) / 6)},${F(p2[1] - (p3[1] - p1[1]) / 6)} ${F(p2[0])},${F(p2[1])}`;
    }
    const ah = mobile ? 9 : 13, a2 = Math.atan2(tip[1] - last[1], tip[0] - last[0]);
    const arrow = `M${F(tip[0] - ah * Math.cos(a2 - 0.5))},${F(tip[1] - ah * Math.sin(a2 - 0.5))}L${F(tip[0])},${F(tip[1])}L${F(tip[0] - ah * Math.cos(a2 + 0.5))},${F(tip[1] - ah * Math.sin(a2 + 0.5))}`;
    // altitude grid
    const grid = [2000, 3000, 4000, 5000].filter(a => a < maxAlt).map(a => {
      const y = F(Y(a / maxAlt));
      return `<line x1="${F(x0)}" x2="${F(x1)}" y1="${y}" y2="${y}"/>${mobile ? '' : `<text x="${F(x0)}" y="${F(+y - 6)}">${a.toLocaleString('en-IN')} M</text>`}`;
    }).join('') + Array.from({ length: mobile ? 6 : 12 }, (_, k) => { const x = F(x0 + (x1 - x0) * (k + 0.5) / (mobile ? 6 : 12)); return `<line class="v" x1="${x}" x2="${x}" y1="${F(yTop - 40)}" y2="${F(yBase)}"/>`; }).join('');
    const R = mobile ? 26 : Math.min(64, (x1 - x0) * 0.042);
    const peaks = dots.map(([x, y], i) => `<g class="pk" data-i="${i}">
        <rect class="pk-hit" x="${F(x - R * 1.4)}" y="${F(y - 20)}" width="${F(R * 2.8)}" height="${F(yBase - y + 20)}"/>
        <line class="pk-drop" x1="${F(x)}" y1="${F(y)}" x2="${F(x)}" y2="${F(yBase)}"/>
        <g class="pk-flag" transform="translate(${F(x)},${F(y)})"><path d="M0 0V-26"/><path class="cloth" d="M0 -26C6 -29 10 -23 17 -26V-16C10 -13 6 -19 0 -16Z"/></g>
        <circle class="pk-halo" cx="${F(x)}" cy="${F(y)}" r="${F(R)}"/>
        <circle class="pk-pulse" cx="${F(x)}" cy="${F(y)}" r="11"/>
        <circle class="pk-ring" cx="${F(x)}" cy="${F(y)}" r="11"/>
        <circle class="pk-dot" cx="${F(x)}" cy="${F(y)}" r="5"/>
      </g>`).join('');

    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = `
      <defs>
        <linearGradient id="pc-bar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5b9be0" stop-opacity="0"/><stop offset=".18" stop-color="#4f8fd6" stop-opacity=".55"/><stop offset=".82" stop-color="#2f6fb8" stop-opacity=".5"/><stop offset="1" stop-color="#2f6fb8" stop-opacity="0"/></linearGradient>
        <linearGradient id="pc-drop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.gold}" stop-opacity=".9"/><stop offset="1" stop-color="${C.gold}" stop-opacity="0"/></linearGradient>
        <radialGradient id="pc-halo"><stop offset="0" stop-color="${C.gold}" stop-opacity=".22"/><stop offset="1" stop-color="${C.gold}" stop-opacity="0"/></radialGradient>
        <filter id="pc-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      </defs>
      <g class="pc-grid">${grid}</g>
      <g class="pc-ranges">${ranges}</g>
      <g class="pc-candles">${candles}</g>
      <g class="pc-trend" filter="url(#pc-glow)"><path class="pc-line" d="${line}" pathLength="1"/><path class="pc-arrow" d="${arrow}"/></g>
      <g class="pc-peaks">${peaks}</g>`;

    // labels: real buttons with a blurred backdrop, kept inside the screen
    const box = $('#pc-labels');
    box.innerHTML = list.map((p, i) => `<button type="button" class="pk-label" data-i="${i}" aria-label="Summit ${pad(i + 1)}, ${esc(p.title)} — open project">
        <span class="pl-num mono">${mobile ? pad(i + 1) : `SUMMIT ${pad(i + 1)} · ${altOf(i).toLocaleString('en-IN')} M`}</span>
        ${mobile ? '' : `<b class="pl-title">${esc(p.title)}</b>`}
        <span class="pl-view mono">[ VIEW → ]</span>
      </button>`).join('');
    $$('.pk-label', box).forEach((el, i) => {
      const w = el.offsetWidth, h = el.offsetHeight, [x, y] = dots[i];
      el.style.left = `${Math.max(12, Math.min(W - w - 12, x - w / 2))}px`;
      el.style.top = `${y - h - (mobile ? 16 : 34)}px`;          // clear of the flag
    });
    $$('.pk, .pk-label', sec).forEach(g => g.classList.toggle('is-open', +g.dataset.i === chart.open));
    if (chart.open >= 0) aimCamera(chart.open);
    linkProjects();
  }

  // hovering or focusing a summit, its label or its ticker entry lights all three; clicking any opens the project
  function hotProject(i) {
    chart.sec.classList.toggle('has-hot', i >= 0);
    $$('[data-i]', chart.sec).forEach(el => { if (el.closest('#pc-panel')) return; el.classList.toggle('is-hot', +el.dataset.i === i); });
  }
  function linkProjects() {
    $$('.pk, .pk-label, .pc-tick', chart.sec).forEach(el => {
      if (el.dataset.linked) return; el.dataset.linked = '1';
      const i = +el.dataset.i;
      el.addEventListener('mouseenter', () => hotProject(i));
      el.addEventListener('mouseleave', () => hotProject(-1));
      el.addEventListener('focus', () => hotProject(i));
      el.addEventListener('blur', () => hotProject(-1));
      el.addEventListener('click', () => openProject(i));
    });
  }

  // the camera: glide towards a summit (or, with -1, back to the whole range)
  function aimCamera(i) {
    const cam = $('#pc-cam'), W = chart.sec.clientWidth, H = chart.sec.clientHeight, on = i >= 0 && chart.dots && !chart.sec.classList.contains('is-quick');
    chart.sec.classList.toggle('is-focused', on);
    if (!on) { cam.style.transform = ''; return; }
    const mob = W < 900, s = mob ? 1.35 : 1.55, [x, y] = chart.dots[i];
    const tx = clamp(W * (mob ? 0.5 : 0.27) - x * s, W - W * s, 0), ty = clamp(H * (mob ? 0.24 : 0.46) - y * s, H - H * s, 0);
    cam.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${s})`;
  }

  // Explore (the summits) or Quick view (a plain grid of every project)
  function setView(v, boot) {                                        // boot: set up quietly, without moving the page
    const quick = v === 'quick', was = chart.sec.classList.contains('is-quick');
    $$('#pv button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
    if (quick === was) return;
    closeProject();
    chart.sec.classList.toggle('is-quick', quick);
    $$('.pq-card').forEach((c, k) => c.classList.toggle('is-last', String(k) === store.get('hg-project')));
    if (quick) gsap.fromTo('.pq-card', { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.5, stagger: 0.06, ease: 'power3.out', clearProps: 'transform,opacity' });
    else layoutChart();
    ScrollTrigger.refresh();
    if (!boot) goTo('#projects', true);
  }

  function openProject(i) {
    const list = D.projects.items, n = list.length;
    i = (i + n) % n; chart.open = i;
    const p = list[i], m = p.mock || {}, [field, date] = String(p.cat).split(' · ');
    $('#pc-summit').textContent = `Summit ${pad(i + 1)} / ${pad(n)} · ${altOf(i).toLocaleString('en-IN')} m`;
    $('#pc-title').textContent = p.title;
    $('#pc-cat').textContent = [field, date].filter(Boolean).join(' · ');
    $('#pc-desc').textContent = p.desc;
    $('#pc-tags').innerHTML = p.tags.map(t => `<span>${esc(t)}</span>`).join('');
    $('#pc-badge').textContent = `● ${m.badge || ''}`;
    $('#pc-name').textContent = m.title || '';
    $('#pc-stat').textContent = m.stat || '';
    $('#pc-stat-label').textContent = m.statLabel || '';
    $('#pc-lines').innerHTML = (m.lines || []).map(l => `<li>${esc(l)}</li>`).join('');
    store.set('hg-project', i);                                    // Quick view marks the project you were looking at
    const open = $('#pc-open');
    open.href = p.live || p.more || '#';
    open.querySelector('span').textContent = p.live ? 'Visit project' : (p.moreLabel || 'Read more');
    $$('.pk, .pk-label, .pc-tick', chart.sec).forEach(g => g.classList.toggle('is-open', +g.dataset.i === i));
    $('#pc-dots').innerHTML = list.map((_, k) => `<i class="${k === i ? 'is-on' : ''}"></i>`).join('') + `<span class="mono">${pad(i + 1)} / ${pad(n)}</span>`;
    const shots = $('#pc-shots');                                  // optional screenshots / clips (shots: [...] in js/data.js)
    shots.hidden = !(p.shots && p.shots.length);
    shots.innerHTML = (p.shots || []).map(s => /\.(mp4|webm)$/i.test(s) ? `<video src="${esc(s)}" controls muted playsinline preload="metadata"></video>` : `<a href="${esc(s)}" target="_blank" rel="noopener"><img src="${esc(s)}" alt="${esc(p.title)} screenshot" loading="lazy"></a>`).join('');
    aimCamera(i);
    $('.pc-card').scrollTop = 0;
    const panel = $('#pc-panel');
    gsap.killTweensOf(panel);
    if (panel.hidden) {
      panel.hidden = false;
      if (lenis) lenis.stop();
      const sheet = innerWidth < 900;                               // a bottom sheet on phones, a glass panel from the right elsewhere
      gsap.fromTo('.pc-card', { opacity: 0, x: sheet ? 0 : 60, y: sheet ? 80 : 0 }, { opacity: 1, x: 0, y: 0, duration: 0.7, delay: 0.12, ease: 'power3.out' });
      gsap.fromTo(panel, { opacity: 0 }, { opacity: 1, duration: 0.3 });
      $('#pc-close').focus({ preventScroll: true });
    } else gsap.fromTo(['.pc-main', '.pc-side'], { opacity: 0, x: 14 }, { opacity: 1, x: 0, duration: 0.4, stagger: 0.05, ease: 'power3.out' });
    tick(360 + i * 60, 0.08, 0.02);
  }
  function closeProject() {
    const panel = $('#pc-panel');
    if (panel.hidden || chart.open < 0) return;
    aimCamera(-1);
    if (lenis) lenis.start();
    gsap.to(panel, { opacity: 0, duration: 0.25, onComplete: () => { panel.hidden = true; } });
    $$('.pk, .pk-label, .pc-tick', chart.sec).forEach(g => g.classList.remove('is-open'));
    const g = $$('.pk-label', chart.sec)[chart.open]; if (g) g.focus({ preventScroll: true });
    chart.open = -1;
  }

  function initProjects() {
    $('#pc-ticker').innerHTML = D.projects.items.map((p, i) => `<button type="button" class="pc-tick" data-i="${i}">${pad(i + 1)} ${esc(p.title.toUpperCase())} <b>${esc((p.mock || {}).stat || '')}</b></button>`).join('');
    layoutChart();
    $('#pc-close').addEventListener('click', closeProject);
    $('#pc-prev').addEventListener('click', () => openProject(chart.open - 1));
    $('#pc-next').addEventListener('click', () => openProject(chart.open + 1));
    $('#pc-panel').addEventListener('click', e => { if (e.target.id === 'pc-panel') closeProject(); });
    document.addEventListener('keydown', e => {
      if ($('#pc-panel').hidden) return;
      if (e.key === 'Escape') closeProject();
      else if (e.key === 'ArrowRight') openProject(chart.open + 1);
      else if (e.key === 'ArrowLeft') openProject(chart.open - 1);
      else keepFocus($('.pc-card'), e);
    });
    // phones: swipe the sheet sideways for the next summit, pull it down to go back to the range
    const card = $('.pc-card'); let sw = null;
    card.addEventListener('touchstart', e => { sw = { x: e.touches[0].clientX, y: e.touches[0].clientY, top: card.scrollTop <= 0 }; }, { passive: true });
    card.addEventListener('touchend', e => {
      if (!sw) return;
      const dx = e.changedTouches[0].clientX - sw.x, dy = e.changedTouches[0].clientY - sw.y, top = sw.top; sw = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) openProject(chart.open + (dx < 0 ? 1 : -1));
      else if (top && dy > 90 && dy > Math.abs(dx) * 1.4) closeProject();
    }, { passive: true });
    $('#pv').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setView(b.dataset.view); });
    if (minimal) setView('quick', true);
    // the chart draws itself in when the section arrives
    ScrollTrigger.create({ trigger: '#projects', start: 'top 65%', once: true, onEnter: () => $('#projects').classList.add('is-in') });
    if (reduce) $('#projects').classList.add('is-in');
    gsap.from(['#proj-eyebrow', '#proj-title'], { opacity: 0, y: 24, duration: 0.9, stagger: 0.08, ease: 'power3.out', scrollTrigger: { trigger: '#projects', start: 'top 70%' } });
  }

  /* ------------------------------------------------------------------ *
   * CONTACT + FOOTER
   * ------------------------------------------------------------------ */
  function initContact() {
    ScrollTrigger.create({ trigger: '#contact', start: 'top 60%', once: true, onEnter: () => $('#contact').classList.add('is-in') });
    if (reduce) $('#contact').classList.add('is-in');
    gsap.from('.contact-title em', {
      yPercent: 110, duration: 1, stagger: 0.12, ease: 'power4.out',
      scrollTrigger: { trigger: '#contact', start: 'top 65%' }
    });
    gsap.from(['.contact-blurb', '.signal', '.reg-stage'], {
      opacity: 0, y: 40, duration: 0.9, stagger: 0.12, ease: 'power3.out', clearProps: 'transform,opacity',   // (a leftover transform would trap the beacon under the card layer)
      scrollTrigger: { trigger: '#contact', start: 'top 60%' }
    });

    const copy = $('#copy-email');
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(D.email); }
      catch (e) {
        const t = document.createElement('textarea'); t.value = D.email; document.body.appendChild(t); t.select();
        try { document.execCommand('copy'); } catch (_) { /* ignore */ } t.remove();
      }
      copy.textContent = 'Copied ✓'; copy.classList.add('is-done');
      setTimeout(() => { copy.textContent = 'Copy email'; copy.classList.remove('is-done'); }, 1800);
    });

    const form = $('#contact-form'), note = $('#form-note');
    $('#log-date').textContent = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date());
    // each field is checked as you leave it, and from then on while you type
    const RULES = {
      name: v => v.length >= 2 ? '' : 'Please enter your name.',
      email: v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? '' : v ? 'That address looks incomplete.' : 'Please enter your email.',
      message: v => v.length >= 10 ? '' : v ? 'A few more words, please.' : 'Please write a short message.'
    };
    const check = el => {
      const msg = RULES[el.name](el.value.trim()), fld = el.closest('.fld');
      fld.classList.toggle('is-bad', !!msg); fld.classList.toggle('is-ok', !msg);
      el.setAttribute('aria-invalid', String(!!msg)); $('.err', fld).textContent = msg;
      return !msg;
    };
    const fields = $$('input, textarea', form);
    fields.forEach(el => {
      el.addEventListener('blur', () => { if (el.value.trim()) { el.dataset.seen = 1; check(el); } });
      el.addEventListener('input', () => { if (el.dataset.seen || !RULES[el.name](el.value.trim())) check(el); });
    });
    const burst = () => { $('#contact').classList.remove('is-signed'); void $('#contact').offsetWidth; $('#contact').classList.add('is-signed'); };   // the beacon sends a ring out
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const bad = fields.filter(el => { el.dataset.seen = 1; return !check(el); });
      if (bad.length) { bad[0].focus(); note.textContent = bad.length > 1 ? 'A few fields need another look.' : 'One field needs another look.'; return; }
      const [name, email, msg] = fields.map(el => el.value.trim()), btn = $('.send-btn', form);
      if (D.contact.endpoint) {                                    // a real delivery: the stamp only comes down once it was accepted
        btn.disabled = true; note.textContent = 'Sending…';
        try {
          const r = await fetch(D.contact.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ name, email, message: msg }) });
          if (!r.ok) throw new Error(r.status);
          form.reset(); $$('.fld', form).forEach(f => f.classList.remove('is-ok')); fields.forEach(el => { delete el.dataset.seen; });
          note.textContent = 'Received — thank you. I will write back soon.';
          form.classList.add('is-logged'); burst(); setTimeout(() => form.classList.remove('is-logged'), 4200);
        } catch (_) { note.innerHTML = `That did not go through. Please email <a href="mailto:${esc(D.email)}">${esc(D.email)}</a>.`; }
        btn.disabled = false;
        return;
      }
      // no endpoint: hand the entry to the visitor's own email app. Nothing has been sent yet, so say exactly that and keep the text.
      window.location.href = `mailto:${D.email}?subject=${encodeURIComponent(`Portfolio message from ${name}`)}&body=${encodeURIComponent(`${msg}\n\n— ${name} (${email})`)}`;
      note.textContent = 'Your draft is opening — press send in your email app to deliver it.';
      burst();
    });
    initRegister();
  }

  /* ------------------------------------------------------------------ *
   * The summit register on a lanyard. A radio mast rises from the summit behind the right column; the register card
   * hangs from its beacon on a woven band (js/lanyard.js). Drag, swing or throw it; tap it and it flips over — then the
   * real form takes its place on the back. ↺ (or Esc) turns it back. Without WebGL the form simply stays as it was.
   * ------------------------------------------------------------------ */
  function initRegister() {
    const sec = $('#contact'), stage = $('#reg-stage'), host = $('#lanyard'), form = $('#contact-form');
    // the mountain stays where it always was, across the whole background; the mast stands on its slope right under the
    // beacon. SKYLINE = the top of the mountain in assets/ice-peak.webp (sky cut out) at 41 points across the photo,
    // as a share of the photo's height — measured from the image's alpha channel.
    const SKYLINE = [0.563, 0.562, 0.569, 0.565, 0.543, 0.522, 0.445, 0.413, 0.383, 0.368, 0.366, 0.366, 0.305, 0.248, 0.211, 0.174, 0.159, 0.133, 0.102, 0.077, 0.083,
      0.073, 0.052, 0.08, 0.131, 0.177, 0.217, 0.258, 0.294, 0.319, 0.313, 0.333, 0.351, 0.364, 0.389, 0.412, 0.457, 0.481, 0.474, 0.45, 0.463];
    const offsetIn = (el, root) => { let x = 0, y = 0; for (let n = el; n && n !== root; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; } return { x, y }; };
    const photo = $('.cp-photo');
    let lan = null;
    const placeMast = () => {
      const st = offsetIn(stage, sec), cx = st.x + stage.offsetWidth / 2, top = st.y;
      const iw = photo.offsetWidth, ih = photo.offsetHeight, f = (cx - photo.offsetLeft) / (iw || 1);
      let ground = sec.offsetHeight;                                     // off the photo: down to the bottom of the section
      if (f >= 0 && f <= 1) { const k = f * (SKYLINE.length - 1), i = Math.min(SKYLINE.length - 2, Math.floor(k)), t = k - i;
        ground = photo.offsetTop + (SKYLINE[i] + (SKYLINE[i + 1] - SKYLINE[i]) * t) * ih + 6; }
      const h = Math.max(60, ground - top), w = 46, mast = $('#reg-mast');
      mast.setAttribute('viewBox', `0 0 ${w} ${h}`); mast.style.height = `${h}px`;
      let lattice = `<path class="rm-rail" d="M${w / 2 - 2},0 L3,${h} M${w / 2 + 2},0 L${w - 3},${h}"/>`;
      for (let y = 34; y < h - 10; y += 34) {                           // cross-braces between the two rails
        const half = y2 => 2 + (w / 2 - 5) * (y2 / h), a = half(y), b = half(Math.min(h, y + 34));
        lattice += `<path class="rm-brace" d="M${w / 2 - a},${y} L${w / 2 + b},${y + 34} M${w / 2 + a},${y} L${w / 2 - b},${y + 34} M${w / 2 - a},${y} L${w / 2 + a},${y}"/>`;
      }
      lattice += `<circle class="rm-light" cx="${w / 2}" cy="${(h * 0.55).toFixed(0)}" r="2.6"/>`;
      mast.innerHTML = lattice;
      if (lan) lan.refresh();                                            // the band hangs from the beacon, wherever the stage is now
    };
    const placePeak = placeMast;
    if (photo.complete) placeMast(); else photo.addEventListener('load', placeMast, { once: true });
    addEventListener('resize', placePeak);
    ScrollTrigger.addEventListener('refresh', placePeak);
    new ResizeObserver(() => placePeak()).observe(stage);                // the stage grows once the lanyard is in
    const plain = () => sec.classList.add('no-lanyard');
    if (minimal || !window.WebGLRenderingContext) { plain(); return; }

    // the card faces, the band print — drawn here so they match the theme
    const LIME = C.gold, INK = '#f4f8fc';
    const face = back => {
      const c = document.createElement('canvas'), W = 1024, H = 1440, g = c.getContext('2d');
      c.width = W; c.height = H;
      const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#16243f'); bg.addColorStop(0.55, '#0e1628'); bg.addColorStop(1, '#090d17');
      g.fillStyle = back ? '#ece3d0' : bg; g.fillRect(0, 0, W, H);
      if (back) {
        g.fillStyle = 'rgba(60,84,112,.22)'; for (let y = 380; y < H - 60; y += 62) g.fillRect(70, y, W - 140, 2);
        g.fillStyle = '#23405e'; g.textAlign = 'center'; g.textBaseline = 'top'; g.font = '400 150px "Bebas Neue", Impact, sans-serif'; g.fillText('SUMMIT REGISTER', W / 2, 190);
        return c.toDataURL('image/png');
      }
      g.strokeStyle = 'rgba(122,167,220,.10)'; g.lineWidth = 2;               // contour lines of a summit
      for (let k = 0; k < 9; k++) { g.beginPath(); for (let x = -20; x <= W + 20; x += 16) { const y = H * 0.62 + k * 48 - 260 * Math.exp(-Math.pow((x - W * 0.62) / 260, 2)) * (1 - k * 0.08) + Math.sin(x / 70 + k) * 10; x < 0 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke(); }
      g.fillStyle = LIME; g.fillRect(84, 150, 6, 64);
      g.font = '500 30px "JetBrains Mono", monospace'; g.fillStyle = LIME; g.textBaseline = 'top';
      g.fillText('[06] BASE STATION', 112, 152);
      g.fillStyle = 'rgba(201,209,220,.55)'; g.fillText('HARI GANESH J · CONTACT', 112, 192);
      {                                                                      // flag badge
        g.beginPath(); g.arc(W / 2, 470, 112, 0, Math.PI * 2); g.fillStyle = `rgba(${C.goldRgb},.08)`; g.fill(); g.lineWidth = 4; g.strokeStyle = `rgba(${C.goldRgb},.6)`; g.stroke();
        g.fillStyle = LIME; g.fillRect(W / 2 - 40, 410, 8, 130); g.beginPath(); g.moveTo(W / 2 - 32, 414); g.lineTo(W / 2 + 56, 414); g.lineTo(W / 2 + 30, 450); g.lineTo(W / 2 + 56, 486); g.lineTo(W / 2 - 32, 486); g.fill();
      }
      g.textAlign = 'center'; g.fillStyle = INK; g.font = '400 230px "Bebas Neue", Impact, sans-serif';
      g.fillText('SUMMIT', W / 2, 640);
      g.fillText('REGISTER', W / 2, 860);
      g.fillStyle = 'rgba(160,180,210,.25)'; g.fillRect(140, 1110, W - 280, 2);
      {
        g.fillStyle = LIME; const pw = 520, ph = 92, px = (W - pw) / 2, py = 1170;
        g.beginPath(); g.roundRect ? g.roundRect(px, py, pw, ph, 46) : g.rect(px, py, pw, ph); g.fill();
        g.fillStyle = '#080f1c'; g.font = '700 34px "JetBrains Mono", monospace'; g.textBaseline = 'middle'; g.fillText('TAP TO SIGN IN  ↻', W / 2, py + ph / 2 + 2);
        g.textBaseline = 'top'; g.fillStyle = 'rgba(201,209,220,.35)';
        for (let i = 0, x = 300; x < W - 300; i++) { const bw = 3 + ((i * 7) % 5) * 2; g.fillRect(x, 1310, bw, 54); x += bw + 6; }   // barcode
      }
      return c.toDataURL('image/png');
    };
    const strap = () => {
      const c = document.createElement('canvas'), W = 1400, H = 96, g = c.getContext('2d');
      c.width = W; c.height = H;
      g.fillStyle = '#0d1526'; g.fillRect(0, 0, W, H);
      g.fillStyle = `rgba(${C.goldRgb},.55)`; g.fillRect(0, 9, W, 3); g.fillRect(0, H - 12, W, 3);
      g.font = '600 34px "JetBrains Mono", monospace'; g.textBaseline = 'middle'; g.fillStyle = C.gold;
      g.fillText('HG.J  ·  SUMMIT REGISTER  ·  BASE STATION  ·  ', 30, H / 2 + 2);
      return c.toDataURL('image/png');
    };

    let swapTimer = 0;
    const narrow = () => innerWidth < 700;
    const openForm = () => {                                     // the card has turned: put the real form on its back
      clearTimeout(swapTimer);
      swapTimer = setTimeout(() => {
        lan.settle();
        const r = lan.cardRect(), st = offsetIn(stage, sec), minW = narrow() ? Math.min(stage.clientWidth - 8, 350) : 350, w = Math.max(r.width, minW);
        form.style.width = `${w}px`; form.style.height = 'auto';           // as tall as the page needs, never cut off
        const h = Math.max(r.height, form.scrollHeight + 2);   // the card's rect is in section px; the form sits in the stage
        Object.assign(form.style, { left: `${r.left + r.width / 2 - w / 2 - st.x}px`, top: `${r.top - st.y}px`, width: `${w}px`, height: `${h}px` });
        lan.freeze(true);
        form.classList.add('is-open'); sec.classList.add('is-signing');
        setTimeout(() => { const f = form.querySelector('input'); if (f) f.focus({ preventScroll: true }); }, 450);
      }, reduce ? 0 : 620);
    };
    const closeForm = () => {
      if (!form.classList.contains('is-open')) return;
      form.classList.remove('is-open'); sec.classList.remove('is-signing');
      setTimeout(() => { lan.freeze(false); lan.flip(false); }, reduce ? 0 : 320);
    };
    $('#cc-back').addEventListener('click', closeForm);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && form.classList.contains('is-open')) closeForm(); });

    let late = false;
    let giveUp = 0;
    whenNear(sec, () => { giveUp = setTimeout(() => { late = true; plain(); }, 9000); return Promise.all([fontsIn, loadScript('js/lanyard.js')]).then(() => Lanyard.create(host, {
      frontImage: face(false), backImage: face(true), strapImage: strap(), cardColor: '#0e1626', finish: 'glossy', metal: 'silver',
      cornerRadius: 0.35, size: Math.min(0.6, (narrow() ? 400 : 480) / Math.max(1, sec.clientHeight)), strapWidth: 0.8, gravity: 1, damping: 0.5, elasticity: 0.5, breeze: 0.4,
      anchorPx: () => { const st = offsetIn(stage, sec); return { x: st.x + stage.offsetWidth / 2, y: st.y }; },   // the beacon
      strapPx: narrow() ? 130 : 150, eventTarget: sec,
      onFlip: toBack => { if (toBack) openForm(); }
    })).then(api => {
      clearTimeout(giveUp);
      if (late) { api.destroy(); return; }
      lan = api;
      sec.classList.add('is-lanyard');
    }).catch(() => { clearTimeout(giveUp); plain(); }); });              // no WebGL or no network: keep the plain form
  }

  function fitFooter() {
    const word = $('#foot-word'), box = $('.foot-giant');
    word.style.letterSpacing = '-0.01em';
    fitText(word, innerWidth * 0.97, 100, innerWidth * 0.4);
    box.style.height = Math.round(parseFloat(word.style.fontSize) * 0.86) + 'px';
  }

  /* ------------------------------------------------------------------ *
   * FOOTER — base camp on glass, a summit log, and the summit itself
   * ------------------------------------------------------------------ */
  function initFooter() {
    // glass panel links: one lime pill glides to the link under the pointer (like the dock)
    $$('.fg-list').forEach(list => {
      const pill = document.createElement('span');
      pill.className = 'fg-glide'; pill.setAttribute('aria-hidden', 'true');
      list.appendChild(pill);
      const to = a => {
        const r = a.getBoundingClientRect(), lr = list.getBoundingClientRect();
        pill.style.transform = `translate(${r.left - lr.left - 10}px, ${r.top - lr.top - 5}px)`;
        pill.style.width = `${r.width + 20}px`; pill.style.height = `${r.height + 10}px`;
        list.classList.add('is-gliding');
        $$('a', list).forEach(x => x.classList.toggle('is-lit', x === a));
      };
      $$('a', list).forEach(a => { a.addEventListener('pointerenter', () => to(a)); a.addEventListener('focus', () => to(a)); });
      const off = () => { list.classList.remove('is-gliding'); $$('a', list).forEach(x => x.classList.remove('is-lit')); };
      list.addEventListener('pointerleave', off);
      list.addEventListener('focusout', e => { if (!list.contains(e.relatedTarget)) off(); });
    });

    // summit log: live local time, and a way back to the top
    const tz = D.footer.timeZone || 'Asia/Kolkata', clock = $('#sl-time');
    const fmt = new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz, timeZoneName: 'short' });
    const tickClock = () => { clock.textContent = fmt.format(new Date()); };
    tickClock(); setInterval(tickClock, 15000);
    $('#sl-top').addEventListener('click', () => { if (lenis) lenis.scrollTo(0, { duration: 2.2 }); else window.scrollTo({ top: 0, behavior: 'auto' }); });

    // faint contour lines across the glass, like a topo map of the summit the beam lands on
    const topo = $('#fg-topo');
    const drawTopo = () => {
      const W = 1000, H = 400; let d = '';
      for (let k = 0; k < 11; k++) {
        let path = '';
        for (let x = -20; x <= W + 20; x += 20) {
          const y = H * 0.18 + k * 30 + 70 * Math.exp(-Math.pow((x - 620) / 190, 2)) * -(1 - k * 0.07) + 14 * Math.sin(x / 90 + k * 0.7);
          path += `${x < 0 ? 'M' : 'L'}${x},${y.toFixed(1)}`;
        }
        d += `<path d="${path}"${k % 4 === 0 ? ' class="major"' : ''}/>`;
      }
      topo.setAttribute('viewBox', `0 0 ${W} ${H}`); topo.innerHTML = d;
    };
    drawTopo();

    // a beam of light lands on the glass panel; it drops in when the panel comes into view
    const laserBox = $('#foot-laser'), glass = $('.foot-glass');
    const sizeLaser = () => { laserBox.style.height = `${glass.offsetTop + glass.offsetHeight + 260}px`; };
    sizeLaser(); addEventListener('resize', sizeLaser);
    if (!minimal) whenNear(glass, () => loadScript('js/laser-flow.js').then(() => {
    const laser = window.LaserFlow && LaserFlow.create(laserBox, { surface: glass, beamPosition: 0.6, color: '#2f6bff', dpr: 1.5, intensity: 1.7, beamWidth: 1.4, flare: 1.4,
      spread: 1.6, spill: 1, fog: 0.25, dust: 1.4, streaks: 1.5, pulse: 1.3, speed: 1.2 });
    if (laser) ScrollTrigger.create({ trigger: glass, start: 'top 85%', once: true, onEnter: () => laser.start() });
    }).catch(() => {}), '900px');

    gsap.from(['.foot-glass', '.summit-log'], { opacity: 0, y: 40, duration: 1, stagger: 0.15, ease: 'power3.out', clearProps: 'transform,opacity',
      scrollTrigger: { trigger: '#footer', start: 'top 80%' } });
  }

  /* ------------------------------------------------------------------ *
   * Loader + intro choreography
   * ------------------------------------------------------------------ */
  function playIntro() {
    if (minimal) { $('#loader').remove(); $('#navbar').style.opacity = 1; holdPlace(); return; }
    const t = hero.loading = gsap.timeline();
    const open = () => { if (lenis) lenis.start(); const l = $('#loader'); if (l) l.remove(); };
    gsap.set('#navbar', { y: -24 });
    t.to('#loader', { opacity: 0, duration: 0.45, ease: 'power2.inOut', onComplete: open })       // you can scroll from here on
     .to('#navbar', { opacity: 1, y: 0, duration: 0.6, ease: 'power3.out', onStart: () => pill && pill.intro() }, '-=0.35');
    if (!hero.done) t.from('#hero-frame', { opacity: 0, scale: 0.94, duration: 0.8, ease: 'power3.out' }, '-=0.6')
     .from('#hero-hello span', { yPercent: 40, opacity: 0, duration: 0.7, ease: 'power3.out' }, '-=0.6')
     .from(['#scroll-hint', '#skip-intro'], { opacity: 0, duration: 0.4 }, '-=0.5');
    if (resume.place) { open(); holdPlace(); addEventListener('load', () => ScrollTrigger.refresh(), { once: true }); }
  }

  /* ------------------------------------------------------------------ *
   * Boot
   * ------------------------------------------------------------------ */
  // Count the stats up the first time they scroll into view
  function initStats() {
    $$('.stat b').forEach(el => {
      const end = +el.dataset.v, p = +el.dataset.pad, suf = el.dataset.suf || '', o = { v: 0 };
      gsap.to(o, {
        v: end, duration: 1.6, ease: 'power2.out',
        scrollTrigger: { trigger: el, start: 'top 88%', once: true },
        onUpdate: () => { el.textContent = fmtStat(o.v, p, suf); }
      });
    });
  }

  // Highlight the nav link for the section currently on screen
  const SPY = [['#hero-section', '#hero-section'], ['#about', '#about'], ['#tech-stack', '#tech-stack'],
               ['#certificates', '#certificates'], ['#projects', '#projects'], ['#contact', '#contact']];
  const navHrefs = $$('#navbar .pill-nav__item').map(a => a.getAttribute('href'));
  const pill = window.PillNav ? PillNav.create($('#navbar'), { hoverEffect: 'glide', indicator: 'dot', bounce: 0.3, stretch: 0.5, collapseAt: 1000, onMenuToggle: on => { root.classList.toggle('menu-open', on); if (lenis) on ? lenis.stop() : lenis.start(); } }) : null;
  let spyFrame = 0, spyCur = '';
  function updateSpy() {
    let cur = '';
    for (const [sel, link] of SPY) {
      const el = $(sel);
      if (!el) continue;
      if ((el.closest('.pin-spacer') || el).getBoundingClientRect().top <= innerHeight * 0.45) cur = link;
    }
    const zone = $('#footer').getBoundingClientRect().top <= innerHeight * 0.45 ? 'night' : { '#about': 'about', '#tech-stack': 'tech', '#certificates': 'certs', '#projects': 'projects', '#contact': 'contact' }[cur] || 'home';
    if (zone !== root.dataset.zone) root.dataset.zone = zone;              // the weather follows; the footer is a calm, clear night
    if (cur === spyCur) return;
    spyCur = cur;
    if (pill) pill.setActive(navHrefs.indexOf(cur));
  }

  renderStatic();
  initScroll();
  initSound();
  initHero();
  initAbout();
  initStats();
  initTech();
  initSummits();
  initProjects();
  initContact();
  fitFooter();
  initFooter();
  keepPlaceOnResize();
  playIntro();

  // minimal mode has no render loop: the nav follows plain scroll events
  if (minimal) { let q = 0; addEventListener('scroll', () => { if (!q) q = requestAnimationFrame(() => { q = 0; updateSpy(); }); }, { passive: true }); updateSpy(); }

  // main render loop (only paints what is on screen; the browser itself stops it in a hidden tab)
  const slow = { n: 0, sum: 0 };
  gsap.ticker.add((time, dtMs) => {
    // too slow for a second and a half? fall back to fewer flakes (never below a third)
    if (dtMs < 200) { slow.n++; slow.sum += dtMs; }
    if (slow.n >= 90) {
      if (slow.sum / slow.n > 24 && perf.q > 0.35) { perf.q *= 0.7; snow.pts.length = Math.round(snow.pts.length * 0.7); dispatchEvent(new CustomEvent('hg-quality', { detail: perf.q })); }
      slow.n = slow.sum = 0;
    }
    if (hero.active) { heroParallax(); if (hero.done || hero.p > 0.02 || time % 0.04 < 0.02) drawSnow(); }
    if (strata.on) drawSnowPeak(time);
    if (++spyFrame % 8 === 0) updateSpy();
    // safety net: a viewport size change that fires no event at all still gets re-measured
    if (spyFrame % 24 === 0 && (innerWidth !== lastW || innerHeight !== lastH)) scheduleRelayout();
  });

  // re-measure once fonts arrive (text widths change)
  const refit = () => {
    fitFooter();
    if (!minimal) layoutStrata();
  };
  webFonts.then(() => { refit(); dispatchEvent(new CustomEvent('hg-fonts')); if (!minimal) layoutAbout(); ScrollTrigger.refresh(); });
  window.addEventListener('load', () => ScrollTrigger.refresh());

  /* Re-layout whenever the viewport size changes, however it changes. The pinned projects section is frozen to
   * pixel sizes by ScrollTrigger, so it must be re-measured after ANY size change — not only after a 'resize'
   * event (DevTools docking, fullscreen and zoom changes don't always fire one). A hidden full-screen probe +
   * ResizeObserver reports the true viewport size; visualViewport and window resize are kept as extra triggers. */
  let rz, lastW = innerWidth, lastH = innerHeight;
  const coarse = matchMedia('(pointer: coarse)');
  function relayout() {
    lastW = innerWidth; lastH = innerHeight;
    placeRole(); refit();
    if (minimal) { drawTopo(); layoutChart(); return; }
    drawFog(); initSnow();
    layoutAbout();
    ScrollTrigger.refresh();
  }
  function scheduleRelayout() {
    clearTimeout(rz);
    rz = setTimeout(() => {
      const dw = Math.abs(innerWidth - lastW), dh = Math.abs(innerHeight - lastH);
      if (!dw && !dh) return;                                   // nothing actually changed
      if (coarse.matches && !dw && dh < 160) return;            // phone address bar sliding in/out — not a real resize
      relayout();
    }, 200);
  }
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:fixed;inset:0;visibility:hidden;pointer-events:none;z-index:-1';
  document.body.appendChild(probe);
  if ('ResizeObserver' in window) new ResizeObserver(scheduleRelayout).observe(probe);
  // sections off screen rest: their CSS animations are paused (css/expedition.css)
  const rest = new IntersectionObserver(en => en.forEach(x => x.target.classList.toggle('is-resting', !x.isIntersecting)), { rootMargin: '80px' });
  $$('#hero-section, #about, #tech-stack, #certificates, #projects, #contact, #footer').forEach(s => rest.observe(s));

  // what js/expedition.js and js/mountain-theme.js need
  window.HG = { D, $, $$, esc, savePlace, boxOf, pill, pad, clamp, root, minimal, reduce, perf, goTo, asc, hero, lenis: () => lenis };
  dispatchEvent(new Event('hg-ready'));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', scheduleRelayout);
  window.addEventListener('resize', scheduleRelayout);
  window.addEventListener('orientationchange', scheduleRelayout);
})();
