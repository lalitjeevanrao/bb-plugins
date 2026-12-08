// Pure, DOM-free rules for the snow scene. mount.mjs draws; this file decides.

export const EFFECT_IDS = /** @type {const} */ (['snow', 'rain', 'blossoms', 'fireflies', 'aurora', 'stars', 'leaves', 'embers']);
export const EFFECT_CHOICES = /** @type {const} */ (['auto', ...EFFECT_IDS]);
export const INTENSITIES = /** @type {const} */ (['light', 'normal', 'heavy']);
export const DEFAULTS = { enabled: true, effect: 'auto', intensity: 'normal', glow: true };
export const HIDDEN_THREADS_MAX = 500;
const THREAD_ID = /^thr_[a-z0-9]{4,40}$/i;

/** The thread a BB route shows, or null on Home and other pages. */
export function threadIdFromPath(pathname) {
  const match = /\/threads\/([^/?#]+)/.exec(String(pathname ?? ''));
  return match && THREAD_ID.test(match[1]) ? match[1] : null;
}

/** Add or remove one thread in the hidden list; newest last, oldest dropped past the cap. */
export function updateHidden(list, threadId, hidden, max = HIDDEN_THREADS_MAX) {
  const next = (Array.isArray(list) ? list : []).filter(id => typeof id === 'string' && THREAD_ID.test(id) && id !== threadId);
  if (hidden && THREAD_ID.test(threadId)) next.push(threadId);
  return next.slice(-max);
}

/** Snow cap geometry, in CSS pixels. */
export const CAP = { cell: 3, base: 2, max: 8, melt: 0.15, deposit: 0.9 };

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Accept partial or malformed settings without leaving a field undefined. */
export function normalizeSettings(value) {
  const source = value && typeof value === 'object' ? value : {};
  return {
    enabled: typeof source.enabled === 'boolean' ? source.enabled : DEFAULTS.enabled,
    effect: EFFECT_CHOICES.includes(source.effect) ? source.effect : DEFAULTS.effect,
    intensity: INTENSITIES.includes(source.intensity) ? source.intensity : DEFAULTS.intensity,
    glow: typeof source.glow === 'boolean' ? source.glow : DEFAULTS.glow,
  };
}

const INTENSITY_SCALE = { light: 0.5, normal: 1, heavy: 2 };

/** Particles for a scene `width` px wide. Bounded so a wide window stays cheap. */
export function particleCount(width, perThousand, intensity) {
  if (!(width > 0) || !(perThousand > 0)) return 0;
  const scale = INTENSITY_SCALE[intensity] ?? 1;
  return Math.round(clamp((width / 1000) * perThousand * scale, 4, 180));
}

/** Vertical drop of a rounded top edge `dx` px in from a corner of radius `radius`. */
export function cornerDrop(dx, radius) {
  if (!(radius > 0) || dx >= radius) return 0;
  const d = clamp(dx, 0, radius);
  return radius - Math.sqrt(radius * radius - (radius - d) ** 2);
}

/** Snow cap heights, one column per CAP.cell px, starting thin and a little uneven. */
export function createCap(width, random = Math.random) {
  const n = Math.max(1, Math.ceil(width / CAP.cell) + 1);
  const cap = new Float32Array(n);
  for (let i = 0; i < n; i += 1) cap[i] = CAP.base * (0.6 + random() * 0.8);
  return cap;
}

/** How much snow a column can hold: none at the very corners, full away from them. */
export function capLimit(i, n, radiusCells) {
  const edge = Math.min(i, n - 1 - i);
  if (radiusCells <= 0) return CAP.max;
  const t = clamp(edge / radiusCells, 0, 1);
  return CAP.max * t * t * (3 - 2 * t); // smoothstep taper into the corners
}

/**
 * Settle one flake on the cap at column `i`. Snow spreads to its neighbours so
 * the cap grows as soft drifts rather than spikes. Returns the new height.
 */
export function deposit(cap, i, amount = CAP.deposit, radiusCells = 0) {
  const n = cap.length;
  if (i < 0 || i >= n) return 0;
  const spread = [[0, 0.5], [-1, 0.2], [1, 0.2], [-2, 0.05], [2, 0.05]];
  for (const [offset, share] of spread) {
    const j = i + offset;
    if (j < 0 || j >= n) continue;
    cap[j] = Math.min(capLimit(j, n, radiusCells), cap[j] + amount * share);
  }
  return cap[i];
}

/** Melt the cap slowly towards its thin base so it never freezes solid. */
export function melt(cap, seconds) {
  const loss = CAP.melt * seconds;
  for (let i = 0; i < cap.length; i += 1) if (cap[i] > CAP.base) cap[i] = Math.max(CAP.base, cap[i] - loss);
}

/** Parse `rgb(…)`/`rgba(…)` into [r, g, b, a], or null. */
export function parseRgb(value) {
  const match = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)/i.exec(String(value ?? ''));
  if (!match) return null;
  const alpha = match[4] === undefined ? 1 : match[4].endsWith('%') ? parseFloat(match[4]) / 100 : parseFloat(match[4]);
  return [Number(match[1]), Number(match[2]), Number(match[3]), alpha];
}

/** Relative luminance (0 dark … 1 light) of an sRGB triple. */
export function luminance([r, g, b]) {
  const lin = c => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** True when the composer's background is a light colour. A transparent one counts as dark. */
export function isLightBackground(background) {
  const rgb = parseRgb(background);
  return rgb && rgb[3] > 0 ? luminance(rgb) > 0.45 : false;
}

/**
 * Colours that read on the composer's background: white snow on a dark theme,
 * cool blue-grey snow with a soft edge on a light one.
 */
export function snowPalette(background) {
  return isLightBackground(background)
    ? { light: true, flake: '148, 163, 184', cap: 'rgba(241, 245, 249, 0.98)', capEdge: 'rgba(100, 116, 139, 0.45)', frost: '148, 163, 184' }
    : { light: false, flake: '255, 255, 255', cap: 'rgba(244, 247, 251, 0.96)', capEdge: 'rgba(255, 255, 255, 0.35)', frost: '226, 232, 240' };
}

/**
 * Run async jobs one at a time, in call order. A failed job does not stop the next one.
 * @returns {<T>(job: () => Promise<T>) => Promise<T>}
 */
export function createSerial() {
  let queue = Promise.resolve();
  return job => {
    const run = queue.then(job);
    queue = run.catch(() => undefined);
    return run;
  };
}
