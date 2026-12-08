import { CAP, capLimit, cornerDrop, createCap, deposit, isLightBackground, melt, normalizeSettings, particleCount, snowPalette, threadIdFromPath, updateHidden } from './policy.mjs';
import { EFFECTS } from './effects.mjs';
import { autoEffect, localTimeZone } from './seasons.mjs';

export const ROOT_SELECTOR = '[class*="group/promptbox"]';
export const HOST_ATTR = 'data-antigravity-weather';
const RPC_BASE = '/api/v1/plugins/antigravity-weather/rpc/';
const BAND = 120; // px of sky above the composer
const PAD = 24; // px the sky reaches past each side
const SCAN_MS = 800;
const SETTINGS_POLL_MS = 30_000;
const FRAME_MS = 33; // ~30 fps is plenty and kind to batteries
const HOVER_LEAVE_MS = 450; // grace period so the mouse can travel up to the pill
const REST_MAX = 40; // petals, leaves and drops lying on the edge at once

/** POST to this plugin's RPC endpoint and unwrap the `{ result }` envelope. */
export async function callRpc(method, input = null, fetchImpl = globalThis.fetch) {
  if (!fetchImpl) return null;
  const response = await fetchImpl(RPC_BASE + method, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) });
  if (!response.ok) throw new Error(`${method} failed: ${response.status}`);
  const payload = await response.json();
  return payload?.result ?? payload;
}

/** Accept a partial or malformed `{ settings, hiddenThreads }` from the server. */
export function normalizeState(value) {
  const source = value && typeof value === 'object' ? value : {};
  return { settings: normalizeSettings(source.settings), hiddenThreads: updateHidden(source.hiddenThreads, '', false) };
}

/** Rendered composers only: a CSS-hidden duplicate (desktop/compact) gets no effect. */
export function visibleComposers(doc, hasLayout = element => element.offsetParent !== null) {
  const view = doc.defaultView;
  const hidden = node => {
    if (node.hasAttribute?.('hidden') || node.getAttribute?.('aria-hidden') === 'true') return true;
    const style = view?.getComputedStyle?.(node);
    return style?.display === 'none' || style?.visibility === 'hidden';
  };
  return Array.from(doc.querySelectorAll(ROOT_SELECTOR)).filter(root => {
    if (root.parentElement?.closest(ROOT_SELECTOR)) return false; // never nest scenes
    for (let node = root; node; node = node.parentElement) if (hidden(node)) return false;
    return hasLayout(root);
  });
}

const make = (doc, tag, style, attrs = {}) => {
  const node = doc.createElement(tag);
  node.setAttribute('style', style);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
};

function createScene(root, env) {
  const { doc, random, onToggle } = env;
  const view = doc.defaultView;
  const dpr = () => Math.min(2, view?.devicePixelRatio || 1);

  const host = make(doc, 'div', 'position:absolute;inset:0;pointer-events:none;border-radius:inherit;z-index:1;', { [HOST_ATTR]: '' });
  const cornerWrap = make(doc, 'div', 'position:absolute;inset:0;border-radius:inherit;overflow:hidden;');
  const cornerCanvas = make(doc, 'canvas', 'position:absolute;left:0;top:0;', { 'aria-hidden': 'true' });
  const sky = make(doc, 'canvas', `position:absolute;left:-${PAD}px;top:-${BAND}px;`, { 'aria-hidden': 'true', 'data-part': 'sky' });
  // The pill only shows while the mouse is over the composer (or the pill has keyboard focus).
  const button = make(doc, 'button',
    'position:absolute;right:0;bottom:calc(100% + 8px);pointer-events:none;display:inline-flex;align-items:center;gap:6px;'
    + 'padding:4px 10px;border-radius:999px;font-family:inherit;font-size:12px;font-weight:500;line-height:1.2;cursor:pointer;'
    + 'opacity:0;transform:translateY(3px);transition:opacity .18s ease, transform .18s ease;'
    + 'border:1px solid var(--border, rgba(127,127,127,.3));color:var(--foreground, currentColor);'
    + 'background:color-mix(in srgb, var(--background, #111) 88%, transparent);backdrop-filter:blur(6px);',
    { type: 'button', tabindex: '-1' });
  const label = make(doc, 'span', '');
  const icon = make(doc, 'span', 'font-size:13px;line-height:1;opacity:.75;', { 'aria-hidden': 'true' });
  button.append(label, icon);
  cornerWrap.append(cornerCanvas);
  host.append(cornerWrap, sky, button);
  root.append(host);

  const skyCtx = sky.getContext?.('2d') ?? null;
  const cornerCtx = cornerCanvas.getContext?.('2d') ?? null;

  let hidden = false;
  let hovering = false;
  let focused = false;
  let leaveTimer = null;
  let width = 0;
  let height = 0;
  let radius = 0;
  let background = '';
  let light = false;
  let intensity = '';
  let glowOn = null;
  let effect = EFFECTS.snow;
  let effectState = null;
  let cap = new Float32Array(1);
  /** @type {any[]} */
  let particles = [];
  /** @type {any[]} */
  let rests = [];

  const skyWidth = () => width + PAD * 2;
  const skyHeight = () => BAND + Math.ceil(radius) + 4;
  const radiusCells = () => radius / CAP.cell;
  const surface = x => BAND + cornerDrop(Math.min(x - PAD, PAD + width - x), radius);
  const skyInfo = () => ({ w: skyWidth(), band: BAND, left: PAD, right: PAD + width, surface });

  const paintButton = () => {
    const show = hovering || focused;
    button.style.opacity = show ? '0.9' : '0';
    button.style.transform = show ? 'translateY(0)' : 'translateY(3px)';
    button.style.pointerEvents = show ? 'auto' : 'none';
    button.setAttribute('tabindex', show ? '0' : '-1');
    button.setAttribute('aria-hidden', show ? 'false' : 'true');
  };
  const setLabel = () => {
    label.textContent = `${hidden ? 'Show' : 'Hide'} ${effect.noun}`;
    icon.textContent = hidden ? '✦' : '×';
    button.title = `${hidden ? 'Show' : 'Hide'} ${effect.noun} in this thread`;
  };
  const onEnter = () => { clearTimeout(leaveTimer); hovering = true; paintButton(); };
  const onLeave = () => { clearTimeout(leaveTimer); leaveTimer = setTimeout(() => { hovering = false; paintButton(); }, HOVER_LEAVE_MS); };
  // Keyboard users: focus anywhere in the composer (the pill included) shows the pill.
  // A move inside the composer fires focusout then focusin, so it ends shown.
  const onFocusIn = () => { focused = true; paintButton(); };
  const onFocusOut = () => { focused = false; paintButton(); };
  const onClick = event => { event.preventDefault(); event.stopPropagation(); onToggle(!hidden); };
  button.addEventListener('click', onClick);
  root.addEventListener('focusin', onFocusIn);
  root.addEventListener('focusout', onFocusOut);
  root.addEventListener('pointerenter', onEnter);
  root.addEventListener('pointerleave', onLeave);
  setLabel();
  paintButton();

  /** A soft glow in the corners, dusted with speckles for frost and rain. */
  const drawCorners = () => {
    cornerWrap.style.display = glowOn && !hidden ? '' : 'none';
    if (!cornerCtx || !glowOn || width <= 0 || height <= 0) return;
    const scale = dpr();
    cornerCanvas.width = Math.round(width * scale);
    cornerCanvas.height = Math.round(height * scale);
    cornerCanvas.style.width = `${width}px`;
    cornerCanvas.style.height = `${height}px`;
    cornerCtx.setTransform(scale, 0, 0, scale, 0, 0);
    cornerCtx.clearRect(0, 0, width, height);
    const { color, strength, speckle } = effect.corner;
    const rgb = color(light);
    const reach = Math.max(18, Math.min(width, height) * 0.32);
    // Uneven corners look natural; the top-right and bottom-left get the most.
    const corners = [[0, 0, 1, 1, 0.55], [width, 0, -1, 1, 1], [0, height, 1, -1, 1], [width, height, -1, -1, 0.45]];
    for (const [cx, cy, sx, sy, weight] of corners) {
      const glow = cornerCtx.createRadialGradient(cx, cy, 0, cx, cy, reach * 1.4);
      glow.addColorStop(0, `rgba(${rgb}, ${strength * weight})`);
      glow.addColorStop(1, `rgba(${rgb}, 0)`);
      cornerCtx.fillStyle = glow;
      cornerCtx.fillRect(0, 0, width, height);
      if (!speckle) continue;
      const dots = Math.round(260 * weight);
      for (let i = 0; i < dots; i += 1) {
        const distance = -Math.log(1 - random() * 0.98) * reach * 0.45;
        const angle = random() * Math.PI / 2;
        const x = cx + sx * Math.cos(angle) * distance;
        const y = cy + sy * Math.sin(angle) * distance;
        const fade = Math.max(0, 1 - distance / (reach * 2.2));
        cornerCtx.fillStyle = `rgba(${rgb}, ${(0.12 + random() * 0.5) * fade * (light ? 0.8 : 1)})`;
        cornerCtx.beginPath();
        cornerCtx.arc(x, y, 0.3 + random() * 0.9, 0, Math.PI * 2);
        cornerCtx.fill();
      }
    }
  };

  /** A new particle. `initial` scatters it mid-flight so the first frame is not empty. */
  const spawn = initial => {
    const info = skyInfo();
    const p = effect.spawn(info, random, initial);
    if (effect.motion === 'fall') p.y = initial ? random() * BAND : -random() * 24;
    if (initial && p.life) {
      p.age = random() * p.life * 0.8;
      if (effect.motion === 'rise') p.y -= p.vy * p.age;
    }
    return p;
  };

  const fillParticles = reset => {
    if (reset) particles = [];
    const want = particleCount(skyWidth(), effect.per1000, intensity);
    while (particles.length > want) particles.pop();
    while (particles.length < want) particles.push(spawn(true));
    host.dataset.particles = String(particles.length);
  };

  /** Re-read size, corner radius and theme, apply settings; rebuild only what changed. */
  const layout = (settings, effectId) => {
    const nextWidth = root.offsetWidth || root.getBoundingClientRect?.().width || 0;
    const nextHeight = root.offsetHeight || root.getBoundingClientRect?.().height || 0;
    const style = view?.getComputedStyle?.(root);
    const nextRadius = Math.min(parseFloat(style?.borderTopLeftRadius ?? '') || 0, nextHeight / 2 || 0);
    const nextBackground = style?.backgroundColor ?? '';
    const nextEffect = EFFECTS[effectId] ?? EFFECTS.snow;
    const widthChanged = nextWidth !== width;
    const sizeChanged = widthChanged || nextHeight !== height || nextRadius !== radius;
    const themeChanged = nextBackground !== background;
    const effectChanged = nextEffect !== effect;
    width = nextWidth; height = nextHeight; radius = nextRadius; background = nextBackground;
    if (themeChanged) light = isLightBackground(background);
    if (effectChanged) {
      effect = nextEffect;
      effectState = effect.init?.(skyInfo(), random) ?? null;
      rests = [];
      cap = createCap(width, random);
      setLabel();
    }
    if (sizeChanged) {
      const scale = dpr();
      sky.width = Math.round(skyWidth() * scale);
      sky.height = Math.round(skyHeight() * scale);
      sky.style.width = `${skyWidth()}px`;
      sky.style.height = `${skyHeight()}px`;
      skyCtx?.setTransform(scale, 0, 0, scale, 0, 0);
      if (widthChanged) { cap = createCap(width, random); rests = rests.filter(r => r.x <= PAD + width); }
    }
    // Set intensity first: fillParticles counts with it.
    const intensityChanged = intensity !== settings.intensity;
    intensity = settings.intensity;
    if (effectChanged || (sizeChanged && effect.motion !== 'fall')) fillParticles(true);
    else if (sizeChanged || intensityChanged) fillParticles(false);
    if (sizeChanged || themeChanged || effectChanged || glowOn !== settings.glow) { glowOn = settings.glow; drawCorners(); }
    return sizeChanged || themeChanged || effectChanged || intensityChanged;
  };

  const land = (p, y) => {
    if (effect.settle === 'cap') {
      const i = Math.round((p.x - PAD) / CAP.cell);
      if (capLimit(i, cap.length, radiusCells()) > 0.5) deposit(cap, i, CAP.deposit * (p.r / 1.2), radiusCells());
    } else if (effect.settle === 'rest') {
      const rest = effect.toRest?.(p, y, random);
      if (rest) {
        rests.push({ ...rest, age: 0, life: effect.restLife ?? 10 });
        if (rests.length > REST_MAX) rests.shift();
      }
    }
  };

  const step = (dt, t) => {
    const info = skyInfo();
    const sw = info.w;
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      if (effect.motion === 'fall') {
        p.y += p.vy * dt;
        p.x += Math.cos(t * p.freq * Math.PI * 2 + p.phase) * p.sway * dt * 0.8 + (p.vx ?? 0) * dt;
        effect.update?.(p, dt, t, info, random);
        if (p.x < 0) p.x += sw;
        if (p.x >= sw) p.x -= sw;
        if (p.x >= PAD && p.x <= PAD + width) {
          const y = effect.settle === 'cap' ? surface(p.x) - (cap[Math.round((p.x - PAD) / CAP.cell)] ?? 0) : surface(p.x);
          if (p.y + p.r < y) continue;
          land(p, y);
        } else if (p.y < BAND + 6) continue;
        particles[i] = spawn(false);
      } else if (effect.update && !effect.update(p, dt, t, info, random)) {
        particles[i] = spawn(false);
      }
    }
    if (rests.length) {
      for (const rest of rests) rest.age += dt;
      rests = rests.filter(rest => rest.age < rest.life);
    }
    if (effect.settle === 'cap') melt(cap, dt);
  };

  const drawCap = () => {
    if (!skyCtx || cap.length < 2 || width <= 0) return;
    const points = [];
    for (let i = 0; i < cap.length; i += 1) {
      const x = Math.min(PAD + i * CAP.cell, PAD + width);
      const base = surface(x) + 0.5; // sits on the 1px border
      points.push([x, base, base - cap[i]]);
    }
    const palette = snowPalette(background);
    skyCtx.beginPath();
    skyCtx.moveTo(points[0][0], points[0][2]);
    for (let i = 1; i < points.length; i += 1) {
      const [x0, , y0] = points[i - 1];
      const [x1, , y1] = points[i];
      skyCtx.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
    }
    for (let i = points.length - 1; i >= 0; i -= 1) skyCtx.lineTo(points[i][0], points[i][1] + 1);
    skyCtx.closePath();
    skyCtx.shadowColor = light ? 'rgba(100, 116, 139, 0.35)' : 'rgba(255, 255, 255, 0.25)';
    skyCtx.shadowBlur = 3;
    skyCtx.fillStyle = palette.cap;
    skyCtx.fill();
    skyCtx.shadowBlur = 0;
    skyCtx.strokeStyle = palette.capEdge;
    skyCtx.lineWidth = 0.6;
    skyCtx.stroke();
  };

  const draw = (t = 0, dt = 0) => {
    if (!skyCtx || width <= 0) return;
    skyCtx.clearRect(0, 0, skyWidth(), skyHeight());
    if (effect.backdrop) effect.backdrop(skyCtx, effectState, skyInfo(), light, t, dt, random);
    for (const p of particles) {
      let alpha = 1;
      if (effect.motion === 'fall') {
        const fadeIn = Math.min(1, Math.max(0, p.y / 28));
        const fadeOut = p.x >= PAD && p.x <= PAD + width ? 1 : Math.min(1, Math.max(0, (BAND + 6 - p.y) / 30));
        alpha = (p.alpha ?? 1) * fadeIn * fadeOut;
        if (alpha <= 0.01) continue;
      }
      effect.draw(skyCtx, p, light, alpha, t);
    }
    for (const rest of rests) {
      // Still pictures keep their rests forever (life Infinity), so they stay fully drawn.
      const alpha = Number.isFinite(rest.life) ? Math.min(1, rest.age / 0.3, (rest.life - rest.age) / (rest.life * 0.3)) : 1;
      if (alpha > 0.01) effect.drawRest?.(skyCtx, rest, light, alpha);
    }
    if (effect.settle === 'cap') drawCap();
  };

  /** A still picture for reduced motion: particles mid-flight and whatever has settled. */
  const settle = () => {
    if (effect.settle === 'cap') {
      for (let i = 0; i < cap.length; i += 1) cap[i] = Math.max(cap[i], capLimit(i, cap.length, radiusCells()) * (0.45 + random() * 0.25));
    } else if (effect.settle === 'rest' && rests.length === 0 && width > 0) {
      for (let i = 0; i < 10; i += 1) {
        const x = PAD + radius + random() * Math.max(1, width - radius * 2);
        const rest = effect.toRest?.({ ...spawn(true), x }, surface(x), () => random() * 0.3);
        if (rest) rests.push({ ...rest, age: 1, life: Infinity });
      }
    }
    draw(0, 0);
  };

  const observer = typeof view?.ResizeObserver === 'function' ? new view.ResizeObserver(() => env.relayout(scene)) : null;
  observer?.observe(root);

  const scene = {
    root,
    host,
    button,
    layout,
    step,
    draw,
    settle,
    get effectId() { return effect.id; },
    get hidden() { return hidden; },
    /** Hidden keeps the scene (and its pill) but stops drawing the effect. */
    setHidden(next) {
      if (next === hidden) return;
      hidden = next;
      sky.style.display = hidden ? 'none' : '';
      cornerWrap.style.display = glowOn && !hidden ? '' : 'none';
      setLabel();
    },
    dispose() {
      observer?.disconnect();
      clearTimeout(leaveTimer);
      button.removeEventListener('click', onClick);
      root.removeEventListener('focusin', onFocusIn);
      root.removeEventListener('focusout', onFocusOut);
      root.removeEventListener('pointerenter', onEnter);
      root.removeEventListener('pointerleave', onLeave);
      host.remove();
    },
  };
  return scene;
}

let activeDispose = null;

/**
 * A weather effect above every rendered BB composer. Hide works per thread: the thread id
 * is saved on the server, so new threads always show it. Off a thread page (Home),
 * Hide lasts until the route changes. Returns a disposer that removes every
 * node, listener, observer and timer it created; a second mount replaces the first.
 * @param {{
 *   signal?: AbortSignal,
 *   document?: Document,
 *   fetchState?: () => Promise<unknown>,
 *   setThreadHidden?: (threadId: string, hidden: boolean) => Promise<unknown>,
 *   currentPath?: () => string,
 *   initialState?: unknown,
 *   hasLayout?: (element: Element) => boolean,
 *   reducedMotion?: boolean,
 *   random?: () => number,
 *   now?: () => Date,
 *   timeZone?: string,
 *   pollMs?: number,
 * }} [options]
 * @returns {() => void}
 */
export function mountWeather({
  signal,
  document: doc = globalThis.document,
  fetchState = () => callRpc('getState'),
  setThreadHidden = (threadId, hidden) => callRpc(hidden ? 'hideInThread' : 'showInThread', { threadId }),
  currentPath,
  initialState = null,
  hasLayout,
  reducedMotion,
  random = Math.random,
  now = () => new Date(),
  timeZone = localTimeZone(),
  pollMs = SETTINGS_POLL_MS,
} = {}) {
  activeDispose?.();
  const view = doc.defaultView;
  const pathOf = currentPath ?? (() => view?.location?.pathname ?? '');
  const motionQuery = reducedMotion === undefined ? view?.matchMedia?.('(prefers-reduced-motion: reduce)') : null;
  const stillOnly = () => reducedMotion ?? Boolean(motionQuery?.matches);
  const raf = view?.requestAnimationFrame?.bind(view) ?? (cb => setTimeout(() => cb(Date.now()), 16));
  const cancelRaf = view?.cancelAnimationFrame?.bind(view) ?? clearTimeout;

  let { settings, hiddenThreads } = normalizeState(initialState);
  let hiddenSet = new Set(hiddenThreads);
  /** Page hidden by a click off any thread; forgotten once the route changes. */
  let pageHidden = null;
  /** Local choices the server has not confirmed yet, so a stale poll cannot undo a click. */
  const pending = new Map();
  /** Bumped on every click; an answer from before the latest click is stale. */
  let version = 0;
  /** Bumped on every click and every finished save; a read from an older epoch is stale. */
  let epoch = 0;
  let saving = 0;
  let writes = Promise.resolve();
  let disposed = false;
  let frame = null;
  let last = 0;
  /** @type {Map<Element, ReturnType<typeof createScene>>} */
  const scenes = new Map();

  /** The effect to show now: the one picked in settings, or Auto's pick for this moment. */
  const currentEffect = () => (settings.effect === 'auto' ? autoEffect(now(), timeZone) : settings.effect);

  const isHidden = () => {
    const path = pathOf();
    const threadId = threadIdFromPath(path);
    if (!threadId) return pageHidden === path;
    return pending.has(threadId) ? pending.get(threadId).hide : hiddenSet.has(threadId);
  };

  const env = {
    doc,
    random,
    onToggle: hide => {
      const path = pathOf();
      const threadId = threadIdFromPath(path);
      if (!threadId) {
        pageHidden = hide ? path : null;
        scan();
        return;
      }
      const mine = ++version;
      epoch += 1;
      pending.set(threadId, { hide, version: mine });
      scan();
      // Saves run one at a time, in click order, so the server ends on the last click.
      saving += 1;
      const done = ok => value => {
        saving -= 1;
        epoch += 1;
        // The server confirmed this thread's choice: keep it even if a click elsewhere came later.
        if (ok) { if (hide) hiddenSet.add(threadId); else hiddenSet.delete(threadId); }
        if (pending.get(threadId)?.version === mine) pending.delete(threadId);
        if (mine !== version) { scan(); return; } // a newer click owns the rest
        if (ok && value) applyState(value); else if (!ok) refresh(); else scan();
      };
      writes = writes.then(() => setThreadHidden(threadId, hide)).then(done(true), done(false));
    },
    relayout: scene => { if (!disposed && scene.layout(settings, currentEffect()) && stillOnly() && !scene.hidden) scene.settle(); },
  };

  const clearScenes = () => {
    for (const scene of scenes.values()) scene.dispose();
    scenes.clear();
    if (frame !== null) { cancelRaf(frame); frame = null; }
  };
  const anyVisible = () => { for (const scene of scenes.values()) if (!scene.hidden) return true; return false; };

  const tick = time => {
    frame = null;
    if (disposed || !anyVisible() || stillOnly()) return;
    if (time - last >= FRAME_MS) {
      const dt = Math.min(0.1, last ? (time - last) / 1000 : FRAME_MS / 1000);
      last = time;
      for (const scene of scenes.values()) if (!scene.hidden) { scene.step(dt, time / 1000); scene.draw(time / 1000, dt); }
    }
    frame = raf(tick);
  };

  const scan = () => {
    if (disposed) return;
    if (!settings.enabled) { clearScenes(); return; }
    const path = pathOf();
    if (pageHidden !== null && pageHidden !== path) pageHidden = null;
    const hide = isHidden();
    const effectId = currentEffect();
    const roots = new Set(visibleComposers(doc, hasLayout));
    for (const [root, scene] of scenes) if (!roots.has(root) || !root.isConnected) { scene.dispose(); scenes.delete(root); }
    for (const root of roots) {
      let scene = scenes.get(root);
      const fresh = !scene;
      if (!scene) { scene = createScene(root, env); scenes.set(root, scene); }
      const wasHidden = scene.hidden;
      scene.setHidden(hide);
      const changed = scene.layout(settings, effectId);
      if (!hide && stillOnly() && (fresh || changed || wasHidden)) scene.settle();
    }
    if (frame !== null && !anyVisible()) { cancelRaf(frame); frame = null; }
    if (frame === null && anyVisible() && !stillOnly()) { last = 0; frame = raf(tick); }
  };

  const applyState = value => {
    if (disposed || !value) return;
    ({ settings, hiddenThreads } = normalizeState(value));
    hiddenSet = new Set(hiddenThreads);
    scan();
  };
  const refresh = () => {
    if (disposed) return;
    const asked = epoch;
    Promise.resolve().then(fetchState).then(value => {
      // Drop a read that a click or a finished save overtook, or that may predate a save in flight.
      if (asked === epoch && saving === 0) applyState(value);
    }, () => {});
  };
  const awake = () => doc.visibilityState !== 'hidden';
  // Hidden tabs neither scan nor poll; coming back re-reads state and rescans at once.
  const onWake = () => { if (awake()) { scan(); refresh(); } };
  const onMotionChange = () => { clearScenes(); scan(); };

  const scanTimer = setInterval(() => { if (awake()) scan(); }, SCAN_MS);
  const stateTimer = setInterval(() => { if (awake()) refresh(); }, pollMs);
  doc.addEventListener('visibilitychange', onWake);
  view?.addEventListener?.('focus', onWake);
  motionQuery?.addEventListener?.('change', onMotionChange);
  scan();
  refresh();

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    clearInterval(scanTimer);
    clearInterval(stateTimer);
    doc.removeEventListener('visibilitychange', onWake);
    view?.removeEventListener?.('focus', onWake);
    motionQuery?.removeEventListener?.('change', onMotionChange);
    clearScenes();
    for (const stray of doc.querySelectorAll(`[${HOST_ATTR}]`)) stray.remove();
    if (activeDispose === dispose) activeDispose = null;
    signal?.removeEventListener('abort', dispose);
  };
  activeDispose = dispose;

  if (signal) {
    if (signal.aborted) dispose();
    else signal.addEventListener('abort', dispose, { once: true });
  }
  return dispose;
}
