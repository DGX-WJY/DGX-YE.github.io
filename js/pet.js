(function () {
  'use strict';

  const pet = document.querySelector('[data-pixel-pet]');
  if (!pet) return;

  const reduceMotion = typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const petSessionKey = 'yehack-pixel-pet-session';
  const petMemoryKey = 'yehack-pixel-pet-memory';
  const explosionSrc = '/assets/pet/explosion.gif';
  const textSelector = 'p,h1,h2,h3,h4,a,button,label,li,span,strong,time';
  const textCacheTtl = 1000;

  let savedState = {};
  let petMemory = { phase: 'doubling', explosions: 0, meowLength: 1, fontSize: 2, cooldownUntil: 0 };
  try {
    savedState = JSON.parse(sessionStorage.getItem(petSessionKey) || '{}');
    const storedMemory = JSON.parse(localStorage.getItem(petMemoryKey) || '{}');
    if (storedMemory && typeof storedMemory === 'object') petMemory = { ...petMemory, ...storedMemory };
  } catch (error) {
    console.warn('[Pixel pet] Could not restore pet state.', error);
    savedState = {};
    petMemory = { phase: 'doubling', explosions: 0, meowLength: 1, fontSize: 2, cooldownUntil: 0 };
  }
  if (!savedState || typeof savedState !== 'object') savedState = {};
  if (!['doubling', 'sizing', 'cooldown'].includes(petMemory.phase)) {
    petMemory.phase = petMemory.meowLength > 128 ? 'sizing' : 'doubling';
  }
  if (!Number.isSafeInteger(petMemory.explosions) || petMemory.explosions < 0) petMemory.explosions = 0;
  if (!Number.isSafeInteger(petMemory.meowLength) || petMemory.meowLength < 1) petMemory.meowLength = 1;
  petMemory.meowLength = Math.min(petMemory.meowLength, 128);
  if (!Number.isFinite(petMemory.fontSize)) petMemory.fontSize = 2;
  petMemory.fontSize = Math.min(64, Math.max(2, petMemory.fontSize));
  if (!Number.isFinite(petMemory.cooldownUntil)) petMemory.cooldownUntil = 0;
  if (petMemory.phase === 'cooldown' && petMemory.cooldownUntil <= Date.now()) {
    petMemory = { phase: 'doubling', explosions: 0, meowLength: 1, fontSize: 2, cooldownUntil: 0 };
  } else if (petMemory.phase === 'sizing' || petMemory.phase === 'cooldown') {
    petMemory.fontSize = Math.max(2, petMemory.fontSize);
  }

  const counter = document.createElement('span');
  counter.className = 'pixel-pet-counter';
  counter.setAttribute('aria-hidden', 'true');
  counter.textContent = String(Number.isSafeInteger(savedState.collisionCount) && savedState.collisionCount > 0
    ? savedState.collisionCount : 0);
  const meowBubble = document.createElement('span');
  meowBubble.className = 'pixel-pet-meow';
  meowBubble.setAttribute('aria-hidden', 'true');
  const meowTrack = document.createElement('span');
  meowTrack.className = 'pixel-pet-meow-track';
  const meowText = document.createElement('span');
  meowText.className = 'pixel-pet-meow-text';
  const meowTextRepeat = document.createElement('span');
  meowTextRepeat.className = 'pixel-pet-meow-text';
  meowTextRepeat.setAttribute('aria-hidden', 'true');
  meowTrack.append(meowText, meowTextRepeat);
  meowBubble.append(meowTrack);

  const explosionImage = document.createElement('img');
  explosionImage.className = 'pixel-pet-explosion-image';
  explosionImage.alt = '';
  explosionImage.setAttribute('aria-hidden', 'true');
  let explosionRequested = false;
  explosionImage.addEventListener('error', () => {
    if (explosionRequested) console.warn('[Pixel pet] Could not load the explosion effect image.');
  });

  pet.append(meowBubble);
  pet.append(explosionImage);
  pet.append(counter);
  pet.setAttribute('aria-label', `像素小宠物；鼠标碰撞 ${counter.textContent} 次；点击让它弹飞`);

  const impact = document.createElement('span');
  impact.className = 'pixel-pet-impact';
  impact.setAttribute('aria-hidden', 'true');
  document.body.append(impact);

  const petBounds = pet.getBoundingClientRect();
  let petWidth = petBounds.width || 80;
  let petHeight = petBounds.height || 32;
  const maxX = Math.max(0, window.innerWidth - petWidth);
  const maxY = Math.max(0, window.innerHeight - petHeight);
  const state = {
    x: Number.isFinite(savedState.x) ? Math.min(maxX, Math.max(0, savedState.x)) : 12,
    y: Number.isFinite(savedState.y) ? Math.min(maxY, Math.max(0, savedState.y))
      : (window.innerWidth <= 700 ? 108 : 34),
    vx: Number.isFinite(savedState.vx) ? savedState.vx : 1.4,
    vy: Number.isFinite(savedState.vy) ? savedState.vy : 0,
    lastFrame: 0,
    grounded: Boolean(savedState.grounded),
    cornerAnchor: ['top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(savedState.cornerAnchor)
      ? savedState.cornerAnchor : null,
  };
  let pointer = null;
  let pointerCollisionArmed = true;
  let collisionCount = Number(counter.textContent);
  let squeezeCount = Number.isSafeInteger(savedState.squeezeCount) && savedState.squeezeCount > 0
    ? savedState.squeezeCount : 0;
  let edgeSince = Number.isFinite(savedState.edgeSince) ? savedState.edgeSince : null;
  let meowUntil = Number.isFinite(savedState.meowUntil) ? savedState.meowUntil : 0;
  let explosionUntil = Number.isFinite(savedState.explosionUntil) ? savedState.explosionUntil : 0;
  let isExploding = explosionUntil > Date.now();
  let lastEdgeImpact = 0;
  let lastFlickerTarget = null;
  let flickerTimer = 0;
  let impactTimer = 0;
  let milestoneTimer = 0;
  let meowTimer = 0;
  let framePending = false;
  let rafId = 0;
  let running = false;
  let textTargets = [];
  let textTargetsAt = 0;
  let textTargetsDirty = true;

  function ensureExplosionImage() {
    if (explosionRequested) return;
    explosionRequested = true;
    explosionImage.src = explosionSrc;
  }

  function scheduleFrame() {
    if (reduceMotion || framePending || !running || document.hidden) return;
    framePending = true;
    rafId = window.requestAnimationFrame((now) => {
      rafId = 0;
      framePending = false;
      if (!running || document.hidden) return;
      frame(now);
    });
  }

  function stopFrame() {
    running = false;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    framePending = false;
    state.lastFrame = 0;
  }

  function persistPetState() {
    try {
      sessionStorage.setItem(petSessionKey, JSON.stringify({
        x: state.x,
        y: state.y,
        vx: state.vx,
        vy: state.vy,
        grounded: state.grounded,
        cornerAnchor: state.cornerAnchor,
        collisionCount,
        squeezeCount,
        edgeSince,
        meowUntil,
        explosionUntil,
      }));
    } catch (error) {
      console.warn('[Pixel pet] Could not save pet session state.', error);
    }
  }

  function renderMeow() {
    const text = petMemory.phase === 'doubling'
      ? '喵'.repeat(petMemory.meowLength) : '魂归来兮';
    meowText.textContent = text;
    meowTextRepeat.textContent = text;
    const fontSize = petMemory.phase === 'sizing' || petMemory.phase === 'cooldown'
      ? petMemory.fontSize : 14;
    meowBubble.style.setProperty('--meow-font-size', `${fontSize}px`);
    meowBubble.classList.toggle('is-overflowing', meowBubble.scrollWidth > meowBubble.clientWidth);
    meowBubble.classList.remove('is-visible');
    void meowBubble.offsetWidth;
    meowBubble.classList.add('is-visible');
    window.clearTimeout(meowTimer);
    const remaining = Math.max(0, meowUntil - Date.now());
    meowTimer = window.setTimeout(() => meowBubble.classList.remove('is-visible'), remaining);
  }

  function finishExplosion() {
    state.x = Math.max(0, (window.innerWidth - petWidth) / 2);
    state.y = Math.max(0, (window.innerHeight - petHeight) / 2);
    state.vx = Math.random() < .5 ? -2.4 : 2.4;
    state.vy = -5.5;
    state.grounded = false;
    state.cornerAnchor = null;
    explosionUntil = 0;
    pet.classList.remove('is-exploding');
    explosionImage.style.opacity = '';
    explosionImage.style.transform = '';
    pet.classList.add('is-respawning');
    isExploding = false;
    persistPetState();
    window.setTimeout(() => pet.classList.remove('is-respawning'), 460);
    if (reduceMotion) {
      pet.style.left = `${state.x}px`;
      pet.style.top = `${state.y}px`;
      return;
    }
    if (!document.hidden) {
      running = true;
      state.lastFrame = 0;
      scheduleFrame();
    }
  }

  if (meowUntil > Date.now()) renderMeow();
  if (isExploding) {
    isExploding = false;
    explosionUntil = 0;
  }

  function refreshTextTargets() {
    const next = [];
    for (const element of document.querySelectorAll(textSelector)) {
      if (element.closest('.pixel-pet')) continue;
      if (!element.textContent.trim() || !element.getClientRects().length) continue;
      next.push(element);
    }
    textTargets = next;
    textTargetsAt = performance.now();
    textTargetsDirty = false;
  }

  function getTextTargets(now) {
    if (textTargetsDirty || now - textTargetsAt > textCacheTtl) refreshTextTargets();
    return textTargets;
  }

  function flashTextNearPointer() {
    if (!pointer) return;
    const directTarget = document.elementsFromPoint(pointer.x, pointer.y)
      .map((element) => element.closest(textSelector))
      .find((element) => element && !element.closest('.pixel-pet') &&
        element.getClientRects().length && element.textContent.trim());
    let target = directTarget;
    if (!target) {
      let nearestDistance = 140;
      for (const element of getTextTargets(performance.now())) {
        if (!element.isConnected) {
          textTargetsDirty = true;
          continue;
        }
        if (!element.textContent.trim() || !element.getClientRects().length) continue;
        const rect = element.getBoundingClientRect();
        const dx = Math.max(rect.left - pointer.x, 0, pointer.x - rect.right);
        const dy = Math.max(rect.top - pointer.y, 0, pointer.y - rect.bottom);
        const distance = Math.hypot(dx, dy);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          target = element;
        }
      }
    }
    if (!target) return;
    if (lastFlickerTarget) lastFlickerTarget.classList.remove('pixel-text-flicker');
    window.clearTimeout(flickerTimer);
    lastFlickerTarget = target;
    target.classList.remove('pixel-text-flicker');
    void target.offsetWidth;
    target.classList.add('pixel-text-flicker');
    flickerTimer = window.setTimeout(() => {
      target.classList.remove('pixel-text-flicker');
      if (lastFlickerTarget === target) lastFlickerTarget = null;
    }, 900);
  }

  function launchCursorMarker(originX, originY) {
    if (!pointer) return;
    const dx = pointer.x - originX;
    const dy = pointer.y - originY;
    const length = Math.hypot(dx, dy) || 1;
    impact.style.left = `${pointer.x}px`;
    impact.style.top = `${pointer.y}px`;
    impact.style.setProperty('--pet-kick-x', `${(dx / length) * 34}px`);
    impact.style.setProperty('--pet-kick-y', `${(dy / length) * 34}px`);
    impact.classList.remove('is-active');
    void impact.offsetWidth;
    impact.classList.add('is-active');
    window.clearTimeout(impactTimer);
    impactTimer = window.setTimeout(() => impact.classList.remove('is-active'), 550);
  }

  function handleEdgeImpact(originX, originY) {
    const now = performance.now();
    if (now - lastEdgeImpact < 260) return;
    lastEdgeImpact = now;
    launchCursorMarker(originX, originY);
  }

  function updateCollisionCounter(nextCount) {
    if (nextCount === collisionCount) return;
    collisionCount = nextCount;
    counter.textContent = String(collisionCount);
    pet.setAttribute('aria-label', `像素小宠物；鼠标碰撞 ${collisionCount} 次；点击让它弹飞`);
    counter.classList.remove('is-pop');
    void counter.offsetWidth;
    counter.classList.add('is-pop');
    if (collisionCount === 0) {
      window.clearTimeout(milestoneTimer);
      counter.classList.remove('is-milestone', 'color-one', 'color-two', 'color-three');
      return;
    }
    if (collisionCount % 10 === 0) {
      const colors = ['color-one', 'color-two', 'color-three'];
      window.clearTimeout(milestoneTimer);
      counter.classList.remove('is-milestone', ...colors);
      counter.classList.add(colors[(collisionCount / 10 - 1) % colors.length], 'is-milestone');
      void counter.offsetWidth;
      milestoneTimer = window.setTimeout(() => counter.classList.remove('is-milestone'), 760);
    }
  }

  function advanceMeowCycle(now) {
    if (petMemory.phase === 'cooldown') {
      if (now < petMemory.cooldownUntil) return;
      petMemory = { phase: 'doubling', explosions: 0, meowLength: 1, fontSize: 2, cooldownUntil: 0 };
    }

    petMemory.explosions += 1;
    if (petMemory.phase === 'doubling') {
      const nextLength = petMemory.meowLength * 2;
      if (nextLength > 128) {
        petMemory.phase = 'sizing';
        petMemory.explosions = 0;
        petMemory.meowLength = 1;
        petMemory.fontSize = 2;
        return;
      }
      petMemory.meowLength = nextLength;
      return;
    }

    petMemory.fontSize = Math.min(64, petMemory.fontSize + 2);
    if (petMemory.fontSize === 64) {
      petMemory.phase = 'cooldown';
      petMemory.explosions = 0;
      petMemory.cooldownUntil = now + 5000;
    }
  }

  function explodePet() {
    if (isExploding) return;
    isExploding = true;
    state.grounded = false;
    squeezeCount = 0;
    state.cornerAnchor = null;
    edgeSince = null;
    const now = Date.now();
    advanceMeowCycle(now);
    meowUntil = now + 4000;
    explosionUntil = now + 900;
    pet.classList.add('is-exploding');
    ensureExplosionImage();
    explosionImage.style.opacity = '1';
    explosionImage.style.transform = 'translate(-50%, -50%) scale(1)';
    updateCollisionCounter(0);
    renderMeow();
    try {
      localStorage.setItem(petMemoryKey, JSON.stringify(petMemory));
    } catch (error) {
      console.warn('[Pixel pet] Could not save explosion progress.', error);
    }
    persistPetState();

    window.setTimeout(finishExplosion, explosionUntil - Date.now());
  }

  function launchPet(directionX, directionY, strength) {
    const length = Math.hypot(directionX, directionY) || 1;
    state.vx = (directionX / length) * strength;
    state.vy = (directionY / length) * strength - 2;
    state.grounded = false;
    state.cornerAnchor = null;
    squeezeCount = 0;
    edgeSince = null;
  }

  function frame(now) {
    if (!running || document.hidden || isExploding || reduceMotion) return;
    const scale = state.lastFrame ? Math.min(2, (now - state.lastFrame) / 16.67) : 1;
    state.lastFrame = now;
    const maxXNow = Math.max(0, window.innerWidth - petWidth);
    const maxYNow = Math.max(0, window.innerHeight - petHeight);
    const cornerDistance = Math.max(petWidth, petHeight) * 1.25;
    let touchedEdge = false;
    const edgeCollisions = [];
    let inCorner = false;
    if (state.cornerAnchor) {
      const isRight = state.cornerAnchor.endsWith('right');
      const isBottom = state.cornerAnchor.startsWith('bottom');
      const minX = isRight ? Math.max(0, maxXNow - cornerDistance) : 0;
      const maxCornerX = isRight ? maxXNow : Math.min(maxXNow, cornerDistance);
      const minY = isBottom ? Math.max(0, maxYNow - cornerDistance) : 0;
      const maxCornerY = isBottom ? maxYNow : Math.min(maxYNow, cornerDistance);
      state.grounded = false;
      state.vy += .32 * scale;
      state.x += state.vx * scale;
      state.y += state.vy * scale;

      if (state.x < minX) {
        state.x = minX;
        state.vx = Math.max(Math.abs(state.vx) * .78, 4.5);
        touchedEdge = true;
      } else if (state.x > maxCornerX) {
        state.x = maxCornerX;
        state.vx = -Math.max(Math.abs(state.vx) * .78, 4.5);
        touchedEdge = true;
      }
      if (state.y < minY) {
        state.y = minY;
        state.vy = Math.max(Math.abs(state.vy) * .72, 4.5);
        touchedEdge = true;
      } else if (state.y > maxCornerY) {
        state.y = maxCornerY;
        state.vy = -Math.max(Math.abs(state.vy) * .68, 4.5);
        touchedEdge = true;
      }
      if (touchedEdge) {
        squeezeCount += 1;
        handleEdgeImpact(state.x + petWidth / 2, state.y + petHeight / 2);
        if (squeezeCount >= 30) explodePet();
      }
      inCorner = true;
    } else {
      if (!state.grounded) state.vy += .32 * scale;
      state.x += state.vx * scale;
      if (!state.grounded) state.y += state.vy * scale;

      if (state.x < 0) {
        touchedEdge = true;
        edgeCollisions.push('left');
        state.x = 0;
        const atCorner = state.y <= cornerDistance || state.y >= maxYNow - cornerDistance;
        state.vx = Math.max(Math.abs(state.vx) * .78, atCorner ? 6 : 0);
        handleEdgeImpact(state.x + petWidth / 2, state.y + petHeight / 2);
      } else if (state.x > maxXNow) {
        touchedEdge = true;
        edgeCollisions.push('right');
        state.x = maxXNow;
        const atCorner = state.y <= cornerDistance || state.y >= maxYNow - cornerDistance;
        state.vx = -Math.max(Math.abs(state.vx) * .78, atCorner ? 6 : 0);
        handleEdgeImpact(state.x + petWidth / 2, state.y + petHeight / 2);
      }
      if (state.y < 0) {
        touchedEdge = true;
        edgeCollisions.push('top');
        state.y = 0;
        state.vy = Math.abs(state.vy) * .72;
        state.grounded = false;
        handleEdgeImpact(state.x + petWidth / 2, state.y + petHeight / 2);
      } else if (state.y > maxYNow) {
        touchedEdge = true;
        edgeCollisions.push('bottom');
        state.y = maxYNow;
        const pressedAgainstSide = state.x <= cornerDistance || state.x >= maxXNow - cornerDistance;
        if (pressedAgainstSide) {
          state.vy = -Math.max(Math.abs(state.vy) * .68, 3.2);
          state.grounded = false;
        } else if (Math.abs(state.vy) > 1.2) {
          state.vy = -Math.abs(state.vy) * .68;
          state.grounded = false;
        } else {
          state.vy = 0;
          state.grounded = true;
          state.vx *= .94;
        }
        handleEdgeImpact(state.x + petWidth / 2, state.y + petHeight / 2);
      }

      const withinCornerZone = (state.x <= cornerDistance || state.x >= maxXNow - cornerDistance) &&
        (state.y <= cornerDistance || state.y >= maxYNow - cornerDistance);
      for (const edge of edgeCollisions) {
        const nearHorizontalCorner = state.y <= cornerDistance || state.y >= maxYNow - cornerDistance;
        const nearVerticalCorner = state.x <= cornerDistance || state.x >= maxXNow - cornerDistance;
        const collisionAtCorner = edge === 'left' || edge === 'right'
          ? nearHorizontalCorner : nearVerticalCorner;
        if (collisionAtCorner) {
          inCorner = true;
          squeezeCount += 1;
          const isRight = state.x >= maxXNow / 2;
          const isBottom = state.y >= maxYNow / 2;
          state.cornerAnchor = `${isBottom ? 'bottom' : 'top'}-${isRight ? 'right' : 'left'}`;
          state.grounded = false;
          edgeSince = null;
          if (squeezeCount >= 30) {
            explodePet();
            break;
          }
        }
      }
      const isAtEdge = state.x <= 1 || state.x >= maxXNow - 1 || state.y <= 1 || state.y >= maxYNow - 1;
      if (isAtEdge) {
        if (edgeSince === null) edgeSince = Date.now();
        if (Date.now() - edgeSince >= 10000) {
          const inwardX = maxXNow / 2 - state.x;
          const inwardY = maxYNow / 2 - state.y;
          launchPet(inwardX, inwardY || -1, 7);
          edgeSince = null;
        }
      } else {
        edgeSince = null;
      }
      if (!withinCornerZone && !state.grounded) squeezeCount = 0;
    }

    state.vx *= Math.pow(.992, scale);
    pet.style.left = `${state.x}px`;
    pet.style.top = `${state.y}px`;
    const meowOnSide = state.y < 30;
    const meowAbove = !meowOnSide && state.y > maxYNow - 72;
    counter.classList.toggle('is-below', meowOnSide);
    counter.classList.toggle('is-side-left', meowAbove && state.x > window.innerWidth / 2);
    counter.classList.toggle('is-side-right', meowAbove && state.x <= window.innerWidth / 2);
    pet.classList.toggle('is-counter-below', meowOnSide);
    pet.classList.toggle('is-meow-side', meowOnSide);
    pet.classList.toggle('is-meow-side-left', meowOnSide && state.x > window.innerWidth / 2);
    pet.classList.toggle('is-meow-side-right', meowOnSide && state.x <= window.innerWidth / 2);
    pet.classList.toggle('is-meow-left', state.x > window.innerWidth / 2);
    pet.classList.toggle('is-meow-above', meowAbove);
    if (touchedEdge) updateCollisionCounter(0);
    if (isExploding) return;
    if (pointer) {
      const withinHitbox = pointer.x >= state.x && pointer.x <= state.x + petWidth &&
        pointer.y >= state.y && pointer.y <= state.y + petHeight;
      if (withinHitbox && pointerCollisionArmed) {
        pointerCollisionArmed = false;
        const centerX = state.x + petWidth / 2;
        const centerY = state.y + petHeight / 2;
        const awayX = centerX - pointer.x || (state.vx < 0 ? 1 : -1);
        const awayY = centerY - pointer.y || -1;
        launchPet(awayX, awayY, 7);
        launchCursorMarker(centerX, centerY);
        flashTextNearPointer();
        if (!touchedEdge) updateCollisionCounter(collisionCount + 1);
      } else if (!withinHitbox) {
        pointerCollisionArmed = true;
      }
    }
    if (touchedEdge || inCorner) persistPetState();
    scheduleFrame();
  }

  if (!reduceMotion) {
    document.addEventListener('pointermove', (event) => {
      pointer = { x: event.clientX, y: event.clientY };
    }, { passive: true });
  }
  pet.addEventListener('click', () => {
    if (isExploding) return;
    if (reduceMotion) {
      explodePet();
      return;
    }
    launchPet((Math.random() - .5) * 8, -1, 9);
  });
  window.addEventListener('pagehide', () => {
    persistPetState();
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    framePending = false;
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      persistPetState();
      stopFrame();
      return;
    }
    if (reduceMotion) return;
    running = true;
    state.lastFrame = 0;
    scheduleFrame();
  });
  window.addEventListener('resize', () => {
    const bounds = pet.getBoundingClientRect();
    petWidth = bounds.width || petWidth;
    petHeight = bounds.height || petHeight;
    state.x = Math.min(state.x, Math.max(0, window.innerWidth - petWidth));
    const maxYNow = Math.max(0, window.innerHeight - petHeight);
    state.y = Math.min(state.y, maxYNow);
    if (state.grounded && state.y < maxYNow - 1) state.grounded = false;
    if (state.y >= maxYNow - 1 && state.vy >= 0) {
      state.y = maxYNow;
      state.vy = 0;
      state.grounded = true;
    }
    textTargetsDirty = true;
    persistPetState();
    if (reduceMotion) {
      pet.style.left = `${state.x}px`;
      pet.style.top = `${state.y}px`;
    }
  });

  pet.style.left = `${state.x}px`;
  pet.style.top = `${state.y}px`;
  if (reduceMotion) {
    running = false;
  } else {
    running = !document.hidden;
    state.lastFrame = 0;
    scheduleFrame();
  }
})();
