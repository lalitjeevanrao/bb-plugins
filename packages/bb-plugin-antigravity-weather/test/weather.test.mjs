import assert from 'node:assert/strict';
import { JSDOM, VirtualConsole } from 'jsdom';
import { CAP, DEFAULTS, EFFECT_IDS, capLimit, cornerDrop, createCap, deposit, isLightBackground, melt, normalizeSettings, parseRgb, particleCount, snowPalette, threadIdFromPath, updateHidden, createSerial } from '../policy.mjs';
import { EFFECTS, FLAKE_MIX, flakeKind, spawnFlake } from '../effects.mjs';
import { autoEffect, climateFor } from '../seasons.mjs';
import { HOST_ATTR, callRpc, mountWeather, normalizeState, visibleComposers } from '../mount.mjs';

const cases = [];
const test = (name, fn) => cases.push([name, fn]);
const settle = (ms = 10) => new Promise(resolve => setTimeout(resolve, ms));
const seeded = (seed = 7) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

// jsdom has no canvas; silence its "not implemented" notice so output stays readable.
const quiet = new VirtualConsole();
const dom = ({ composers = 1, hiddenSecond = false, canvas = null } = {}) => {
  const window = new JSDOM(`<!doctype html><html><body>
  ${Array.from({ length: composers }, (_, i) => `<div class="wrap" ${hiddenSecond && i === 1 ? 'style="display:none"' : ''}>
    <div class="group/promptbox relative w-full rounded-xl"><div contenteditable="true"></div></div>
  </div>`).join('')}
</body></html>`, { virtualConsole: quiet, pretendToBeVisual: true }).window;
  if (canvas) window.HTMLCanvasElement.prototype.getContext = () => canvas;
  return window;
};

/** A stand-in 2D context that records every call and rejects non-finite numbers. */
function fakeCanvas() {
  const calls = [];
  const gradient = { addColorStop: (offset, color) => { if (!Number.isFinite(offset)) throw new Error(`bad stop ${offset}`); calls.push(['stop', color]); } };
  const ctx = new Proxy({}, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === 'createRadialGradient' || key === 'createLinearGradient') return (...args) => { check(key, args); return gradient; };
      return (...args) => { check(key, args); calls.push([key, ...args]); };
    },
    set(target, key, value) {
      if (typeof value === 'string' && /NaN|undefined|Infinity/.test(value)) throw new Error(`bad ${String(key)}: ${value}`);
      target[key] = value;
      return true;
    },
  });
  function check(key, args) {
    for (const arg of args) if (typeof arg === 'number' && !Number.isFinite(arg)) throw new Error(`${String(key)} got ${arg}`);
  }
  return { ctx, calls };
}

const layout = () => true;
const THREAD = '/threads/thr_abc123';
const SNOW = { ...DEFAULTS, effect: 'snow' };
const state = (settings = SNOW, hiddenThreads = []) => ({ settings, hiddenThreads });
const mount = (window, initial = state(), extra = {}) => {
  const server = { state: initial, calls: [] };
  const dispose = mountWeather({
    document: window.document,
    fetchState: async () => server.state,
    setThreadHidden: async (threadId, hidden) => {
      server.calls.push([threadId, hidden]);
      server.state = { ...server.state, hiddenThreads: updateHidden(server.state.hiddenThreads, threadId, hidden) };
      return server.state;
    },
    currentPath: () => THREAD,
    initialState: initial,
    hasLayout: layout,
    reducedMotion: true,
    random: seeded(),
    timeZone: 'Europe/London',
    ...extra,
  });
  dispose.server = server;
  return dispose;
};
const hosts = window => window.document.querySelectorAll(`[${HOST_ATTR}]`);

// ---- policy -------------------------------------------------------------

test('policy: defaults, and junk falls back field by field', () => {
  assert.deepEqual(normalizeSettings(null), { enabled: true, effect: 'auto', intensity: 'normal', glow: true });
  assert.deepEqual(normalizeSettings({ enabled: false, effect: 'hail', intensity: 'storm', glow: 'yes' }), { enabled: false, effect: 'auto', intensity: 'normal', glow: true });
  assert.deepEqual(normalizeSettings({ effect: 'embers', intensity: 'heavy', glow: false }), { enabled: true, effect: 'embers', intensity: 'heavy', glow: false });
});

test('policy: particle count scales with width and intensity, within bounds', () => {
  assert.equal(particleCount(0, 56, 'normal'), 0);
  assert.equal(particleCount(800, 0, 'normal'), 0);
  assert.ok(particleCount(800, 56, 'light') < particleCount(800, 56, 'normal'));
  assert.ok(particleCount(800, 56, 'normal') < particleCount(800, 56, 'heavy'));
  assert.equal(particleCount(10, 56, 'light'), 4, 'a tiny composer still gets a few');
  assert.equal(particleCount(100_000, 56, 'heavy'), 180, 'a huge window stays cheap');
  assert.equal(particleCount(1000, 56, 'unknown'), particleCount(1000, 56, 'normal'));
});

test('policy: flakes spawn inside the sky with sane motion', () => {
  const random = seeded(3);
  for (let i = 0; i < 200; i += 1) {
    const flake = spawnFlake(500, 10, random);
    assert.ok(flake.x >= 0 && flake.x < 500);
    assert.ok(flake.r >= 0.5 && flake.r <= 5);
    assert.ok(flake.vy > 0, 'snow falls down');
    assert.ok(flake.alpha > 0 && flake.alpha <= 1);
  }
});

test('policy: thread ids come from the route, hidden list stays clean and bounded', () => {
  assert.equal(threadIdFromPath('/threads/thr_abc123'), 'thr_abc123');
  assert.equal(threadIdFromPath('/projects/p1/threads/thr_abc123/files?x=1'), 'thr_abc123');
  assert.equal(threadIdFromPath('/'), null);
  assert.equal(threadIdFromPath('/threads/not-a-thread'), null);
  assert.deepEqual(updateHidden(['thr_aaaa', 'junk', 7], 'thr_bbbb', true), ['thr_aaaa', 'thr_bbbb']);
  assert.deepEqual(updateHidden(['thr_aaaa', 'thr_bbbb'], 'thr_aaaa', false), ['thr_bbbb']);
  assert.deepEqual(updateHidden(['thr_aaaa'], 'thr_aaaa', true), ['thr_aaaa'], 'no duplicates');
  assert.deepEqual(updateHidden(null, 'bad id', true), []);
  assert.deepEqual(updateHidden(['thr_aaaa', 'thr_bbbb'], 'thr_cccc', true, 2), ['thr_bbbb', 'thr_cccc'], 'oldest drops past the cap');
  assert.deepEqual(normalizeState({ hiddenThreads: ['thr_aaaa', 'x'] }), { settings: DEFAULTS, hiddenThreads: ['thr_aaaa'] });
});

test('policy: the cap follows the rounded corner and is flat away from it', () => {
  assert.equal(cornerDrop(0, 16), 16, 'the very corner is a full radius lower');
  assert.equal(cornerDrop(16, 16), 0);
  assert.equal(cornerDrop(200, 16), 0);
  assert.ok(cornerDrop(4, 16) > cornerDrop(8, 16));
  assert.equal(cornerDrop(3, 0), 0, 'square corners have no drop');
});

test('policy: snow piles up softly, never past its limit, and tapers into the corners', () => {
  const cap = createCap(300, seeded());
  assert.equal(cap.length, Math.ceil(300 / CAP.cell) + 1);
  const mid = Math.floor(cap.length / 2);
  const before = cap[mid];
  deposit(cap, mid, CAP.deposit, 5);
  assert.ok(cap[mid] > before, 'the landing column grows');
  assert.ok(cap[mid + 1] > 0 && cap[mid - 1] > 0, 'neighbours share the snow');
  for (let i = 0; i < 500; i += 1) deposit(cap, mid, CAP.deposit, 5);
  assert.ok(cap[mid] <= CAP.max + 1e-6, 'capped at CAP.max');
  assert.equal(capLimit(0, cap.length, 5), 0, 'no snow on the outermost corner column');
  assert.equal(capLimit(mid, cap.length, 5), CAP.max);
  assert.equal(deposit(cap, -1), 0, 'out-of-range deposits are ignored');
  assert.equal(deposit(cap, cap.length), 0);
});

test('policy: the cap melts back to its base but not below', () => {
  const cap = new Float32Array([CAP.max, CAP.base, CAP.base / 2]);
  melt(cap, 1000);
  assert.equal(cap[0], CAP.base);
  assert.equal(cap[1], CAP.base);
  assert.equal(cap[2], CAP.base / 2, 'thin columns are left alone');
});

test('policy: palette picks white snow on dark and blue-grey snow on light', () => {
  assert.deepEqual(parseRgb('rgb(34, 29, 36)'), [34, 29, 36, 1]);
  assert.deepEqual(parseRgb('rgba(1 2 3 / 50%)'), [1, 2, 3, 0.5]);
  assert.equal(parseRgb('oklch(0.2 0.1 30)'), null);
  assert.equal(snowPalette('rgb(34, 29, 36)').light, false);
  assert.equal(snowPalette('rgb(255, 255, 255)').light, true);
  assert.equal(snowPalette('rgba(255, 255, 255, 0)').light, false, 'a transparent background falls back to dark');
  assert.equal(snowPalette('garbage').flake, '255, 255, 255');
  assert.equal(isLightBackground('rgb(250, 250, 250)'), true);
  assert.equal(isLightBackground('rgb(20, 20, 20)'), false);
});

// ---- seasons ------------------------------------------------------------

const at = (month, day, hour, year = 2026) => new Date(year, month - 1, day, hour);

test('seasons: time zones map to a climate', () => {
  assert.equal(climateFor('Asia/Kolkata'), 'tropical');
  assert.equal(climateFor('Asia/Singapore'), 'tropical');
  assert.equal(climateFor('Australia/Sydney'), 'south');
  assert.equal(climateFor('America/Argentina/Cordoba'), 'south');
  assert.equal(climateFor('Pacific/Auckland'), 'south');
  assert.equal(climateFor('Europe/London'), 'north');
  assert.equal(climateFor(''), 'north', 'unknown zones count as north');
  assert.equal(climateFor(undefined), 'north');
});

test('seasons: India follows winter, spring, heat, monsoon and autumn', () => {
  const india = (date, want) => assert.equal(autoEffect(date, 'Asia/Kolkata'), want, date.toString());
  india(at(12, 8, 12), 'snow');
  india(at(12, 8, 23), 'aurora');
  india(at(1, 20, 10), 'snow');
  india(at(2, 15, 10), 'blossoms');
  india(at(3, 25, 10), 'blossoms');
  india(at(4, 10, 15), 'embers');
  india(at(5, 30, 23), 'stars');
  india(at(6, 20, 12), 'rain');
  india(at(7, 20, 20), 'fireflies');
  india(at(7, 20, 12), 'rain');
  india(at(10, 1, 12), 'leaves');
  india(at(11, 8, 12), 'embers', 'Diwali 2026');
  india(at(11, 6, 12), 'embers', 'Diwali week starts three days early');
  india(at(11, 11, 12), 'leaves', 'and is over after two days');
  india(at(11, 8, 12, 2040), 'leaves', 'years past the table skip the Diwali week');
});

test('seasons: north and south get four seasons, six months apart', () => {
  const london = date => autoEffect(date, 'Europe/London');
  const sydney = date => autoEffect(date, 'Australia/Sydney');
  assert.equal(london(at(1, 10, 12)), 'snow');
  assert.equal(london(at(1, 10, 23)), 'aurora');
  assert.equal(london(at(4, 10, 12)), 'blossoms');
  assert.equal(london(at(7, 10, 12)), 'fireflies');
  assert.equal(london(at(7, 10, 2)), 'stars');
  assert.equal(london(at(10, 10, 12)), 'leaves');
  assert.equal(london(at(11, 10, 20)), 'embers');
  assert.equal(sydney(at(1, 10, 12)), 'fireflies');
  assert.equal(sydney(at(7, 10, 12)), 'snow');
  assert.equal(sydney(at(10, 10, 12)), 'blossoms');
  assert.equal(autoEffect(at(11, 8, 12), 'Europe/London'), 'leaves', 'the Diwali week is only for zones that keep it');
});

test('seasons: Auto only ever picks a real effect', () => {
  for (const zone of ['Asia/Kolkata', 'Europe/London', 'Australia/Perth', 'Nowhere/Else']) {
    for (let month = 1; month <= 12; month += 1) {
      for (let hour = 0; hour < 24; hour += 1) assert.ok(EFFECT_IDS.includes(autoEffect(at(month, 15, hour), zone)));
    }
  }
});

// ---- effects ------------------------------------------------------------

test('effects: every effect is complete and named', () => {
  assert.deepEqual(Object.keys(EFFECTS).sort(), [...EFFECT_IDS].sort());
  for (const [id, effect] of Object.entries(EFFECTS)) {
    assert.equal(effect.id, id);
    assert.ok(effect.noun && effect.label, `${id} has words for the pill and settings`);
    assert.ok(['fall', 'rise', 'wander', 'still'].includes(effect.motion), id);
    assert.ok(effect.per1000 > 0, id);
    assert.equal(typeof effect.spawn, 'function', id);
    assert.equal(typeof effect.draw, 'function', id);
    assert.match(effect.corner.color(false), /^\d+, \d+, \d+$/, id);
    if (effect.settle === 'rest') assert.ok(effect.toRest && effect.drawRest && effect.restLife > 0, id);
  }
});

const box = { w: 600, band: 120, left: 24, right: 576, surface: () => 120 };

test('effects: particles are born inside the sky', () => {
  for (const effect of Object.values(EFFECTS)) {
    const random = seeded(5);
    for (let i = 0; i < 100; i += 1) {
      const p = effect.spawn(box, random, true);
      assert.ok(p.x >= 0 && p.x <= box.w, `${effect.id} x`);
      if (effect.motion === 'fall') assert.ok(p.vy > 0, `${effect.id} falls down`);
      if (effect.motion === 'rise') assert.ok(p.x >= box.left && p.x <= box.right && p.y <= box.band, `${effect.id} rises from the composer`);
      if (effect.motion !== 'fall') assert.ok(p.y >= 0 && p.y <= box.band, `${effect.id} y`);
    }
  }
});

test('effects: rising and wandering particles end, still ones stay', () => {
  const random = seeded(9);
  for (const id of ['embers', 'fireflies']) {
    const p = EFFECTS[id].spawn(box, random, false);
    let alive = true;
    for (let i = 0; i < 1000 && alive; i += 1) alive = EFFECTS[id].update(p, 0.033, i * 0.033, box, random);
    assert.equal(alive, false, `${id} fades out in time`);
  }
  assert.equal(EFFECTS.stars.update, undefined, 'stars never respawn');
});

test('effects: the snow mix holds tiny dots, big circles and ice crystals', () => {
  assert.equal(FLAKE_MIX.reduce((sum, [, share]) => sum + share, 0).toFixed(6), '1.000000');
  assert.equal(flakeKind(0), 'dot');
  assert.equal(flakeKind(0.6), 'big');
  assert.equal(flakeKind(0.99), 'crystal');
  assert.equal(flakeKind(1.5), 'crystal', 'out-of-range rolls still give a kind');
  const random = seeded(11);
  const seen = { dot: [], big: [], crystal: [] };
  for (let i = 0; i < 600; i += 1) { const flake = spawnFlake(400, 0, random); seen[flake.kind].push(flake); }
  for (const kind of Object.keys(seen)) assert.ok(seen[kind].length > 40, `${kind} shows up`);
  assert.ok(Math.max(...seen.dot.map(f => f.r)) < Math.min(...seen.big.map(f => f.r)), 'dots are smaller than big circles');
  assert.ok(Math.min(...seen.crystal.map(f => f.r)) >= 2.1, 'crystals are large enough to see their arms');
  assert.ok(Math.max(...seen.big.map(f => f.r)) <= 2.3, 'big circles stay at most 4.6 px across');
  assert.ok(Math.max(...seen.crystal.map(f => f.r)) <= 4.5, 'crystals stay at most 9 px across');
  assert.ok(Math.max(...seen.crystal.map(f => f.vy)) < 15, 'crystals drift down slowly');
});

// ---- mount --------------------------------------------------------------

const pill = window => hosts(window)[0]?.querySelector('button');
const sky = window => hosts(window)[0]?.querySelector('[data-part="sky"]');
const hover = (window, on) => window.document.querySelector('[class*="group/promptbox"]').dispatchEvent(new window.Event(on ? 'pointerenter' : 'pointerleave'));

test('mount: one snow layer per visible composer, none for hidden ones', async () => {
  const window = dom({ composers: 2, hiddenSecond: true });
  const dispose = mount(window);
  await settle();
  assert.equal(hosts(window).length, 1);
  const host = hosts(window)[0];
  assert.ok(host.parentElement.matches('[class*="group/promptbox"]'));
  assert.equal(host.style.pointerEvents, 'none', 'snow never blocks clicks on the composer');
  assert.equal(pill(window).textContent, 'Hide snow×');
  dispose();
});

test('mount: the Hide pill shows only while the mouse is over the composer', async () => {
  const window = dom();
  const dispose = mount(window);
  await settle();
  const button = pill(window);
  assert.equal(button.style.opacity, '0', 'invisible at rest');
  assert.equal(button.style.pointerEvents, 'none', 'and not clickable');
  assert.equal(button.getAttribute('tabindex'), '-1', 'and not in the tab order');
  hover(window, true);
  assert.notEqual(button.style.opacity, '0');
  assert.equal(button.style.pointerEvents, 'auto');
  hover(window, false);
  assert.notEqual(button.style.opacity, '0', 'a short grace period lets the mouse reach the pill');
  await settle(520);
  assert.equal(button.style.opacity, '0');
  dispose();
});
test('mount: visibleComposers skips layout-less and nested roots', () => {
  const window = dom({ composers: 2 });
  const doc = window.document;
  assert.equal(visibleComposers(doc, layout).length, 2);
  assert.equal(visibleComposers(doc, () => false).length, 0);
  const inner = doc.createElement('div');
  inner.className = 'group/promptbox';
  doc.querySelector('[class*="group/promptbox"]').append(inner);
  assert.equal(visibleComposers(doc, layout).length, 2, 'a nested promptbox does not get its own scene');
});

test('mount: Hide hides only this thread, saves it, and the pill turns into Show snow', async () => {
  const window = dom();
  const dispose = mount(window);
  await settle();
  hover(window, true);
  pill(window).click();
  assert.equal(sky(window).style.display, 'none', 'snow goes at once, before the server answers');
  assert.equal(pill(window).textContent, 'Show snow✦', 'the pill stays so snow can come back');
  await settle();
  assert.deepEqual(dispose.server.calls, [['thr_abc123', true]]);
  await settle(SCAN_WAIT);
  assert.equal(sky(window).style.display, 'none', 'the next scan keeps it hidden');
  pill(window).click();
  assert.equal(sky(window).style.display, '');
  await settle();
  assert.deepEqual(dispose.server.calls.at(-1), ['thr_abc123', false]);
  assert.deepEqual(dispose.server.state.hiddenThreads, []);
  dispose();
});
const SCAN_WAIT = 900;

test('mount: a thread hidden earlier starts hidden; other threads still snow', async () => {
  const window = dom();
  let path = THREAD;
  const dispose = mount(window, state(DEFAULTS, ['thr_abc123']), { currentPath: () => path });
  await settle();
  assert.equal(sky(window).style.display, 'none');
  path = '/threads/thr_newone1';
  await settle(SCAN_WAIT);
  assert.equal(sky(window).style.display, '', 'a new thread always snows');
  dispose();
});

test('mount: off a thread page, Hide lasts until the route changes and is not saved', async () => {
  const window = dom();
  let path = '/';
  const dispose = mount(window, state(), { currentPath: () => path });
  await settle();
  pill(window).click();
  assert.equal(sky(window).style.display, 'none');
  await settle();
  assert.deepEqual(dispose.server.calls, [], 'nothing saved for Home');
  path = THREAD;
  await settle(SCAN_WAIT);
  assert.equal(sky(window).style.display, '');
  path = '/';
  await settle(SCAN_WAIT);
  assert.equal(sky(window).style.display, '', 'coming back to Home snows again');
  dispose();
});

test('mount: a failed save rolls the thread back to what the server knows', async () => {
  const window = dom();
  const dispose = mount(window, state(), { setThreadHidden: async () => { throw new Error('offline'); } });
  await settle();
  pill(window).click();
  assert.equal(sky(window).style.display, 'none');
  await settle();
  assert.equal(sky(window).style.display, '', 'snow returns because the hide was not saved');
  dispose();
});

test('mount: the global switch off draws nothing; on again brings it back on wake', async () => {
  const window = dom();
  const dispose = mount(window, state({ ...SNOW, enabled: false }));
  await settle();
  assert.equal(hosts(window).length, 0);
  dispose.server.state = state();
  window.document.dispatchEvent(new window.Event('visibilitychange'));
  await settle();
  assert.equal(hosts(window).length, 1, 'returning to the window re-reads state');
  dispose();
});

test('mount: a composer that appears later gets snow on the next scan', async () => {
  const window = dom({ composers: 0 });
  const dispose = mount(window);
  await settle();
  assert.equal(hosts(window).length, 0);
  const root = window.document.createElement('div');
  root.className = 'group/promptbox relative';
  window.document.body.append(root);
  await settle(SCAN_WAIT);
  assert.equal(hosts(window).length, 1);
  root.remove();
  await settle(SCAN_WAIT);
  assert.equal(window.document.querySelectorAll(`[${HOST_ATTR}]`).length, 0);
  dispose();
});

test('mount: disposal removes every node and stops scanning and polling', async () => {
  const window = dom();
  let scans = 0;
  let reads = 0;
  const dispose = mount(window, state(), {
    pollMs: 50,
    hasLayout: () => { scans += 1; return true; },
    fetchState: async () => { reads += 1; return state(); },
  });
  await settle(120);
  assert.equal(hosts(window).length, 1);
  assert.ok(reads >= 2, 'polls while mounted');
  dispose();
  assert.equal(hosts(window).length, 0);
  const [scansAtDispose, readsAtDispose] = [scans, reads];
  await settle(SCAN_WAIT);
  assert.equal(hosts(window).length, 0, 'no scene after disposal');
  assert.equal(scans, scansAtDispose, 'no scan after disposal');
  assert.equal(reads, readsAtDispose, 'no poll after disposal');
});

test('mount: abort signal disposes, and mounting twice keeps one layer', async () => {
  const window = dom();
  const controller = new AbortController();
  mount(window, DEFAULTS, { signal: controller.signal });
  const second = mount(window);
  await settle();
  assert.equal(hosts(window).length, 1);
  second();
  assert.equal(hosts(window).length, 0);
  const third = new AbortController();
  mount(window, DEFAULTS, { signal: third.signal });
  await settle();
  assert.equal(hosts(window).length, 1);
  third.abort();
  assert.equal(hosts(window).length, 0);
});

test('mount: every effect draws, animated and still, with only finite numbers', async () => {
  for (const effect of EFFECT_IDS) {
    for (const reducedMotion of [false, true]) {
      for (const background of ['rgb(34, 29, 36)', 'rgb(255, 255, 255)']) {
        const { ctx, calls } = fakeCanvas();
        const window = dom({ canvas: ctx });
        const root = window.document.querySelector('[class*="group/promptbox"]');
        Object.defineProperty(root, 'offsetWidth', { value: 640 });
        Object.defineProperty(root, 'offsetHeight', { value: 96 });
        root.style.borderTopLeftRadius = '16px';
        root.style.backgroundColor = background;
        const dispose = mount(window, state({ ...SNOW, effect, intensity: 'heavy' }), { reducedMotion });
        await settle(reducedMotion ? 20 : 400);
        const where = `${effect} ${reducedMotion ? 'still' : 'animated'} on ${background}`;
        assert.equal(hosts(window).length, 1, where);
        assert.ok(calls.some(([name]) => ['arc', 'fill', 'stroke'].includes(name)), `${where} drew something`);
        assert.equal(hosts(window)[0].querySelector('button').textContent, `Hide ${EFFECTS[effect].noun}×`, where);
        dispose();
        assert.equal(hosts(window).length, 0, where);
      }
    }
  }
});

test('mount: Auto follows the clock and switches effect when the season turns', async () => {
  const window = dom();
  let date = new Date(2026, 6, 20, 12);
  const dispose = mount(window, state({ ...DEFAULTS, effect: 'auto' }), { timeZone: 'Asia/Kolkata', now: () => date });
  await settle();
  assert.equal(pill(window).textContent, 'Hide rain×', 'monsoon noon');
  date = new Date(2026, 11, 8, 12);
  await settle(SCAN_WAIT);
  assert.equal(pill(window).textContent, 'Hide snow×', 'December noon');
  dispose();
});

test('mount: animated mode runs without a canvas and cleans up', async () => {
  const window = dom();
  const dispose = mount(window, DEFAULTS, { reducedMotion: false });
  await settle(80);
  assert.equal(hosts(window).length, 1);
  dispose();
  assert.equal(hosts(window).length, 0);
});

test('callRpc unwraps the HTTP RPC envelope and posts to this plugin', async () => {
  let url = '';
  let body = '';
  const value = await callRpc('hideInThread', { threadId: 'thr_abc123' }, async (target, init) => {
    url = target; body = init.body;
    assert.equal(init.method, 'POST');
    return { ok: true, json: async () => ({ ok: true, result: { hiddenThreads: ['thr_abc123'] } }) };
  });
  assert.equal(url, '/api/v1/plugins/antigravity-weather/rpc/hideInThread');
  assert.equal(body, '{"threadId":"thr_abc123"}');
  assert.deepEqual(value, { hiddenThreads: ['thr_abc123'] });
  await assert.rejects(callRpc('getState', null, async () => ({ ok: false, status: 500 })), /getState failed: 500/);
});


// ---- review fixes (PR #42) ------------------------------------------------

const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };

test('serial: two concurrent read-change-writes keep both changes', async () => {
  let stored = [];
  const kv = { get: async () => { await settle(5); return stored; }, set: async v => { await settle(5); stored = v; } };
  const save = (id, on) => async () => { const list = await kv.get(); await kv.set(updateHidden(list, id, on)); return stored; };
  const serial = createSerial();
  await Promise.all([serial(save('thr_aaaa1111', true)), serial(save('thr_bbbb2222', true))]);
  assert.deepEqual([...stored].sort(), ['thr_aaaa1111', 'thr_bbbb2222']);
  const failing = serial(async () => { throw new Error('boom'); });
  await assert.rejects(failing, /boom/);
  assert.equal(await serial(async () => 'next'), 'next', 'a failed job does not block the queue');
});

test('mount: a poll that started before Hide cannot bring snow back', async () => {
  const window = dom();
  const reads = [];
  const dispose = mount(window, state(), { fetchState: () => { const d = deferred(); reads.push(d); return d.promise; } });
  await settle();
  hover(window, true);
  pill(window).click();
  await settle();
  assert.equal(sky(window).style.display, 'none');
  for (const read of reads) read.resolve(state()); // old answers: not hidden
  await settle();
  assert.equal(sky(window).style.display, 'none', 'a stale read is dropped');
  dispose();
});

test('mount: a poll that started during a save cannot undo it after the save lands', async () => {
  const window = dom();
  const reads = [];
  const saves = [];
  const dispose = mount(window, state(), {
    fetchState: () => { const d = deferred(); reads.push(d); return d.promise; },
    setThreadHidden: () => { const d = deferred(); saves.push(d); return d.promise; },
  });
  await settle();
  for (const read of reads.splice(0)) read.resolve(state());
  hover(window, true);
  pill(window).click(); // hide; the save is now in flight
  await settle();
  window.document.dispatchEvent(new window.Event('visibilitychange')); // a poll starts during the save
  await settle();
  assert.equal(reads.length, 1, 'a read started while saving');
  saves[0].resolve(state(SNOW, ['thr_abc123']));
  await settle();
  assert.equal(sky(window).style.display, 'none');
  reads[0].resolve(state()); // that read's older answer: not hidden
  await settle();
  assert.equal(sky(window).style.display, 'none', 'a read older than the finished save is dropped');
  dispose();
});

test('mount: keyboard focus in the composer shows the pill, and it stays while focus is on it', async () => {
  const window = dom();
  const dispose = mount(window);
  await settle();
  const doc = window.document;
  const button = pill(window);
  assert.equal(button.getAttribute('tabindex'), '-1');
  doc.querySelector('[contenteditable]').focus();
  assert.equal(button.getAttribute('tabindex'), '0', 'focus in the composer exposes the pill');
  assert.equal(button.getAttribute('aria-hidden'), 'false');
  button.focus();
  assert.equal(button.getAttribute('tabindex'), '0', 'moving focus onto the pill keeps it');
  const outside = doc.createElement('input');
  doc.body.append(outside);
  outside.focus();
  assert.equal(button.getAttribute('tabindex'), '-1', 'leaving the composer hides it again');
  assert.equal(button.getAttribute('aria-hidden'), 'true');
  dispose();
});

test('mount: manual disposal drops its abort listener', async () => {
  const window = dom();
  const listeners = new Set();
  const signal = { aborted: false, addEventListener: (type, fn) => listeners.add(fn), removeEventListener: (type, fn) => listeners.delete(fn) };
  for (let i = 0; i < 2; i += 1) {
    const dispose = mount(window, state(), { signal });
    await settle();
    dispose();
  }
  assert.equal(listeners.size, 0, 'no disposed mount stays reachable from the signal');
});

test('mount: disposal disposes each scene, not just its nodes', async () => {
  const window = dom();
  let disconnects = 0;
  window.ResizeObserver = class { observe() {} disconnect() { disconnects += 1; } };
  const dispose = mount(window);
  await settle();
  assert.equal(hosts(window).length, 1);
  dispose();
  assert.equal(disconnects, 1, 'the scene released its observer');
  delete window.ResizeObserver;
});

test('mount: a confirmed Hide stays when a click in another thread is still saving', async () => {
  const window = dom();
  let path = '/threads/thr_aaa111';
  const saves = [];
  const dispose = mount(window, state(), {
    currentPath: () => path,
    setThreadHidden: (threadId, hidden) => { const d = deferred(); saves.push({ threadId, d }); return d.promise; },
  });
  const wake = async () => { window.document.dispatchEvent(new window.Event('visibilitychange')); await settle(); };
  await settle();
  hover(window, true);
  pill(window).click(); // hide A
  await settle();
  path = '/threads/thr_bbb222';
  await wake();
  assert.equal(sky(window).style.display, '', 'B still shows the effect');
  pill(window).click(); // hide B, queued behind A
  await settle();
  saves[0].d.resolve(state(SNOW, ['thr_aaa111'])); // A confirmed; B still saving
  await settle();
  path = '/threads/thr_aaa111';
  await wake();
  assert.equal(sky(window).style.display, 'none', 'A stays hidden');
  dispose();
});

test('mount: a save that fails after disposal starts no new request', async () => {
  const window = dom();
  let reads = 0;
  const saves = [];
  const dispose = mount(window, state(), {
    fetchState: async () => { reads += 1; return state(); },
    setThreadHidden: () => { const d = deferred(); saves.push(d); return d.promise; },
  });
  await settle();
  hover(window, true);
  pill(window).click();
  await settle();
  const before = reads;
  dispose();
  saves[0].reject(new Error('offline'));
  await settle(30);
  assert.equal(reads, before, 'no read after disposal');
});

test('mount: a composer that loses its layout loses its effect', async () => {
  const window = dom();
  let visible = true;
  const dispose = mount(window, state(), { hasLayout: () => visible });
  await settle();
  assert.equal(hosts(window).length, 1);
  visible = false;
  window.document.dispatchEvent(new window.Event('visibilitychange'));
  await settle();
  assert.equal(hosts(window).length, 0, 'the scene removes its own nodes');
  dispose();
});

test('mount: saves run in click order and an older answer does not undo a newer click', async () => {
  const window = dom();
  const saves = [];
  const dispose = mount(window, state(), { setThreadHidden: (threadId, hidden) => { const d = deferred(); saves.push({ hidden, d }); return d.promise; } });
  await settle();
  hover(window, true);
  pill(window).click(); // hide
  await settle();
  pill(window).click(); // show again before the first save answers
  await settle();
  assert.equal(saves.length, 1, 'the second save waits for the first');
  saves[0].d.resolve(state(SNOW, ['thr_abc123']));
  await settle();
  assert.equal(sky(window).style.display, '', 'the hide answer does not undo the newer Show');
  assert.equal(saves.length, 2);
  assert.equal(saves[1].hidden, false);
  saves[1].d.resolve(state());
  await settle();
  assert.equal(sky(window).style.display, '');
  dispose();
});

test('mount: Heavy fills the sky with Heavy counts at once, and a change repaints a still picture', async () => {
  const { ctx, calls } = fakeCanvas();
  const window = dom({ canvas: ctx });
  const root = window.document.querySelector('[class*="group/promptbox"]');
  Object.defineProperty(root, 'offsetWidth', { value: 640 });
  Object.defineProperty(root, 'offsetHeight', { value: 96 });
  let current = state({ ...SNOW, effect: 'rain', intensity: 'heavy' });
  const dispose = mount(window, current, { fetchState: async () => current });
  await settle();
  const host = hosts(window)[0];
  const heavy = Number(host.dataset.particles);
  current = state({ ...SNOW, effect: 'rain', intensity: 'light' });
  const before = calls.length;
  window.document.dispatchEvent(new window.Event('visibilitychange'));
  await settle();
  const light = Number(host.dataset.particles);
  assert.ok(light > 0 && heavy >= light * 3, `heavy ${heavy} is about 4× light ${light}`);
  assert.ok(calls.length > before, 'the still picture is redrawn for the new intensity');
  dispose();
});

test('mount: a still picture keeps its settled petals, leaves and raindrops', async () => {
  for (const effect of ['blossoms', 'leaves', 'rain']) {
    const { ctx, calls } = fakeCanvas();
    const window = dom({ canvas: ctx });
    const root = window.document.querySelector('[class*="group/promptbox"]');
    Object.defineProperty(root, 'offsetWidth', { value: 640 });
    Object.defineProperty(root, 'offsetHeight', { value: 96 });
    let rested = 0;
    const real = EFFECTS[effect].drawRest;
    EFFECTS[effect].drawRest = (...args) => { rested += 1; return real(...args); };
    const dispose = mount(window, state({ ...SNOW, effect }));
    await settle();
    EFFECTS[effect].drawRest = real;
    assert.ok(rested > 0, `${effect}: settled items are drawn`);
    assert.ok(calls.length > 0);
    dispose();
  }
});

test('mount: a hidden tab neither scans nor polls, and catches up on return', async () => {
  const window = dom({ composers: 0 });
  let reads = 0;
  let visibility = 'visible';
  Object.defineProperty(window.document, 'visibilityState', { get: () => visibility, configurable: true });
  const dispose = mount(window, state(), { pollMs: 50, fetchState: async () => { reads += 1; return state(); } });
  await settle(120);
  assert.ok(reads >= 2, 'polls while visible');
  visibility = 'hidden';
  const root = window.document.createElement('div');
  root.className = 'group/promptbox relative';
  window.document.body.append(root);
  const readsBefore = reads;
  await settle(SCAN_WAIT);
  assert.equal(hosts(window).length, 0, 'no scan while hidden');
  assert.equal(reads, readsBefore, 'no poll while hidden');
  visibility = 'visible';
  window.document.dispatchEvent(new window.Event('visibilitychange'));
  await settle();
  assert.equal(hosts(window).length, 1, 'returning scans at once');
  assert.ok(reads > readsBefore, 'returning re-reads state');
  dispose();
});

const results = [];
for (const [name, fn] of cases) {
  try { await fn(); results.push(`ok   ${name}`); } catch (error) { results.push(`FAIL ${name}\n${error.stack}`); }
}
const failures = results.filter(row => row.startsWith('FAIL'));
console.log(results.join('\n'));
if (failures.length) { console.error(`\n${failures.length} failing`); process.exit(1); }
console.log(`\n${results.length} passing`);
process.exit(0);
