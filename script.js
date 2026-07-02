/* ==========================================================================
   DAYYDL — Frontend Prototype Behavior
   Pure frontend only: no network calls, no download logic.
   ========================================================================== */
(() => {
  'use strict';

  const body = document.body;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------------
     1. TIME-OF-DAY ENGINE
     Determines sunrise / day / sunset / night from the local clock,
     and drives the crossfading sky layers + celestial position.
  ------------------------------------------------------------------ */
  const PERIODS = [
    { key: 'sunrise', start: 5,  end: 7  },
    { key: 'day',     start: 7,  end: 17 },
    { key: 'sunset',  start: 17, end: 19 },
    { key: 'night',   start: 19, end: 29 } // wraps past midnight (29 = 5 + 24)
  ];

  function getAutoTheme(date = new Date()){
    const hours = date.getHours() + date.getMinutes() / 60;
    const h = hours < 5 ? hours + 24 : hours; // normalize so night (19-24,0-5) is contiguous
    for (const p of PERIODS) {
      if (h >= p.start && h < p.end) return p.key;
    }
    return 'night';
  }

  const skyLayers = Array.from(document.querySelectorAll('.sky'));
  function applySky(theme){
    skyLayers.forEach(layer => {
      layer.classList.toggle('is-active', layer.dataset.sky === theme);
    });
  }

  function setBodyTheme(theme){
    body.classList.remove('theme-sunrise', 'theme-day', 'theme-sunset', 'theme-night');
    body.classList.add(`theme-${theme}`);
    applySky(theme);
    updateCelestial(theme);
  }

  /* ------------------------------------------------------------------
     2. MODE CONTROLLER (Auto / Day / Night) with localStorage persistence
     "Day" mode pins the day sky; "Night" pins the night sky.
     "Auto" continuously follows the real clock, including sunrise/sunset.
  ------------------------------------------------------------------ */
  const STORAGE_KEY = 'dayydl-theme-mode';
  const toggleButtons = Array.from(document.querySelectorAll('.theme-toggle__btn'));
  const toggleThumb = document.getElementById('toggleThumb');
  let currentMode = localStorage.getItem(STORAGE_KEY) || 'auto';

  function applyMode(mode, { persist = true } = {}){
    currentMode = mode;
    if (persist) localStorage.setItem(STORAGE_KEY, mode);

    toggleButtons.forEach(btn => {
      const active = btn.dataset.mode === mode;
      btn.setAttribute('aria-pressed', String(active));
    });
    const idx = toggleButtons.findIndex(b => b.dataset.mode === mode);
    if (toggleThumb && idx > -1) {
      toggleThumb.style.transform = `translateX(${idx * 100}%)`;
    }

    if (mode === 'day') setBodyTheme('day');
    else if (mode === 'night') setBodyTheme('night');
    else setBodyTheme(getAutoTheme());
  }

  toggleButtons.forEach(btn => {
    btn.addEventListener('click', () => applyMode(btn.dataset.mode));
  });

  /* Re-evaluate auto theme regularly so sunrise/day/sunset/night switch live */
  function tick(){
    if (currentMode === 'auto') setBodyTheme(getAutoTheme());
  }

  /* ------------------------------------------------------------------
     3. CELESTIAL ARC — moves the sun (sunrise/day/sunset) or
     moon (night) across the sky based on progress through that period.
  ------------------------------------------------------------------ */
  const sunEl = document.getElementById('sunEl');
  const moonEl = document.getElementById('moonEl');

  function periodProgress(theme, date = new Date()){
    const hours = date.getHours() + date.getMinutes() / 60;
    const h = hours < 5 ? hours + 24 : hours;
    const p = PERIODS.find(p => p.key === theme) || PERIODS[1];
    return Math.min(1, Math.max(0, (h - p.start) / (p.end - p.start)));
  }

  function updateCelestial(theme){
    const isNight = theme === 'night';
    sunEl.classList.toggle('is-visible', !isNight);
    moonEl.classList.toggle('is-visible', isNight);

    const el = isNight ? moonEl : sunEl;
    const progress = periodProgress(theme);
    // Arc: travels left(10%) -> right(90%), height dips like a parabola
    const x = 10 + progress * 80;
    const arc = Math.sin(progress * Math.PI); // 0 -> 1 -> 0
    const y = 68 - arc * 50; // higher in the middle of its period
    el.style.setProperty('--pos-x', `${x}%`);
    el.style.setProperty('--pos-y', `${y}%`);
  }

  /* ------------------------------------------------------------------
     4. STARS — twinkling field, hover/click interactivity
  ------------------------------------------------------------------ */
  const starsLayer = document.getElementById('starsLayer');
  const STAR_COUNT = 70;

  function buildStars(){
    const frag = document.createDocumentFragment();
    for (let i = 0; i < STAR_COUNT; i++) {
      const star = document.createElement('div');
      star.className = 'star';
      star.style.left = `${Math.random() * 100}%`;
      star.style.top = `${Math.random() * 62}%`;
      star.style.setProperty('--dur', `${2 + Math.random() * 3}s`);
      star.style.setProperty('--delay', `${Math.random() * 4}s`);
      star.addEventListener('click', (e) => spawnBurst(star, e));
      frag.appendChild(star);
    }
    starsLayer.appendChild(frag);
  }

  function spawnBurst(star, e){
    e.stopPropagation();
    const rect = star.getBoundingClientRect();
    const worldRect = starsLayer.getBoundingClientRect();
    const originX = rect.left - worldRect.left + rect.width / 2;
    const originY = rect.top - worldRect.top + rect.height / 2;

    const particles = 6;
    for (let i = 0; i < particles; i++) {
      const p = document.createElement('div');
      p.className = 'star-burst';
      const angle = (Math.PI * 2 * i) / particles;
      const dist = 18 + Math.random() * 14;
      p.style.left = `${originX}px`;
      p.style.top = `${originY}px`;
      p.style.setProperty('--bx', `${Math.cos(angle) * dist}px`);
      p.style.setProperty('--by', `${Math.sin(angle) * dist}px`);
      starsLayer.appendChild(p);
      setTimeout(() => p.remove(), 650);
    }
  }

  buildStars();

  /* ------------------------------------------------------------------
     5. SHOOTING STARS — random interval, only meaningful at night
  ------------------------------------------------------------------ */
  const shootingLayer = document.getElementById('shootingLayer');

  function spawnShootingStar(){
    if (!body.classList.contains('theme-night')) return scheduleShootingStar();
    const star = document.createElement('div');
    star.className = 'shooting-star';
    star.style.top = `${Math.random() * 35}%`;
    star.style.left = `${20 + Math.random() * 60}%`;
    shootingLayer.appendChild(star);
    star.addEventListener('animationend', () => star.remove());
    scheduleShootingStar();
  }

  function scheduleShootingStar(){
    const delay = 4000 + Math.random() * 9000;
    setTimeout(spawnShootingStar, delay);
  }

  if (!reduceMotion) scheduleShootingStar();

  /* ------------------------------------------------------------------
     6. FIREFLIES — wandering glow points near the ground, night only
  ------------------------------------------------------------------ */
  const firefliesLayer = document.getElementById('firefliesLayer');
  const FIREFLY_COUNT = 14;

  function buildFireflies(){
    const frag = document.createDocumentFragment();
    for (let i = 0; i < FIREFLY_COUNT; i++) {
      const fly = document.createElement('div');
      fly.className = 'firefly';
      fly.style.left = `${Math.random() * 100}%`;
      fly.style.top = `${60 + Math.random() * 35}%`;
      fly.style.setProperty('--dur', `${6 + Math.random() * 6}s`);
      fly.style.setProperty('--delay', `${Math.random() * 5}s`);
      fly.style.setProperty('--dx1', `${(Math.random() - 0.5) * 80}px`);
      fly.style.setProperty('--dy1', `${(Math.random() - 0.5) * 60}px`);
      fly.style.setProperty('--dx2', `${(Math.random() - 0.5) * 80}px`);
      fly.style.setProperty('--dy2', `${(Math.random() - 0.5) * 60}px`);
      fly.style.setProperty('--dx3', `${(Math.random() - 0.5) * 80}px`);
      fly.style.setProperty('--dy3', `${(Math.random() - 0.5) * 60}px`);
      frag.appendChild(fly);
    }
    firefliesLayer.appendChild(frag);
  }
  buildFireflies();

  /* ------------------------------------------------------------------
     7. CLOUDS — procedurally placed, drifting at two parallax depths
  ------------------------------------------------------------------ */
  function buildClouds(layerEl, count, sizeRange, durRange){
    const frag = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const cloud = document.createElement('div');
      cloud.className = 'cloud';
      const w = sizeRange[0] + Math.random() * (sizeRange[1] - sizeRange[0]);
      cloud.style.width = `${w}px`;
      cloud.style.height = `${w * 0.5}px`;
      cloud.style.top = `${5 + Math.random() * 30}%`;
      cloud.style.left = `${Math.random() * 100}%`;
      const dur = durRange[0] + Math.random() * (durRange[1] - durRange[0]);
      cloud.style.animation = `driftCloud ${dur}s linear infinite`;
      cloud.style.animationDelay = `-${Math.random() * dur}s`;
      frag.appendChild(cloud);
    }
    layerEl.appendChild(frag);
  }

  // Inject the drift keyframes once (size varies per layer via translateX distance)
  const styleTag = document.createElement('style');
  styleTag.textContent = `
    @keyframes driftCloud {
      from { transform: translateX(-10vw); }
      to   { transform: translateX(110vw); }
    }
  `;
  document.head.appendChild(styleTag);

  buildClouds(document.getElementById('cloudsFar'), 4, [70, 110], [70, 100]);
  buildClouds(document.getElementById('cloudsNear'), 3, [110, 160], [45, 65]);

  /* ------------------------------------------------------------------
     8. PARALLAX — subtle mouse-driven depth on desktop, scroll-driven
     everywhere. Kept cheap: single rAF, transform-only.
  ------------------------------------------------------------------ */
  const islandsLayer = document.getElementById('islandsLayer');
  const cloudsFar = document.getElementById('cloudsFar');
  const cloudsNear = document.getElementById('cloudsNear');
  const groundLayer = document.getElementById('groundLayer');

  let targetX = 0, targetY = 0, curX = 0, curY = 0;
  let scrollY = 0;

  if (!reduceMotion && matchMedia('(hover: hover)').matches) {
    window.addEventListener('mousemove', (e) => {
      targetX = (e.clientX / window.innerWidth - 0.5) * 2;
      targetY = (e.clientY / window.innerHeight - 0.5) * 2;
    }, { passive: true });
  }

  window.addEventListener('scroll', () => {
    scrollY = window.scrollY;
  }, { passive: true });

  function animateParallax(){
    curX += (targetX - curX) * 0.04;
    curY += (targetY - curY) * 0.04;

    const scrollShift = Math.min(scrollY * 0.15, 80);

    if (islandsLayer) islandsLayer.style.transform = `translate(${curX * 14}px, ${curY * 10 + scrollShift * 0.4}px)`;
    if (cloudsFar) cloudsFar.style.transform = `translate(${curX * 6}px, ${scrollShift * 0.15}px)`;
    if (cloudsNear) cloudsNear.style.transform = `translate(${curX * 12}px, ${scrollShift * 0.25}px)`;
    if (groundLayer) groundLayer.style.transform = `translateY(${scrollShift * 0.1}px)`;

    requestAnimationFrame(animateParallax);
  }
  if (!reduceMotion) requestAnimationFrame(animateParallax);

  /* ------------------------------------------------------------------
     9. NAV — mobile menu toggle
  ------------------------------------------------------------------ */
  const menuBtn = document.getElementById('menuBtn');
  const navlinks = document.getElementById('navlinks');
  menuBtn?.addEventListener('click', () => {
    const open = navlinks.classList.toggle('is-open');
    menuBtn.setAttribute('aria-expanded', String(open));
  });
  navlinks?.querySelectorAll('a').forEach(a => {
    a.addEventListener('click', () => {
      navlinks.classList.remove('is-open');
      menuBtn.setAttribute('aria-expanded', 'false');
    });
  });

  /* ------------------------------------------------------------------
     10. FOOTER YEAR
  ------------------------------------------------------------------ */
  const yearEl = document.getElementById('year');
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  /* ------------------------------------------------------------------
     11. INITIALIZE — runs last, after every function/const above it
     (sunEl, moonEl, stars, clouds, etc.) has been defined.
  ------------------------------------------------------------------ */
  applyMode(currentMode, { persist: false });
  setInterval(tick, 30 * 1000);

})();
