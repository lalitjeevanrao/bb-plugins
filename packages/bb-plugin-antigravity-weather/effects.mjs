// The eight effects. Each one says how its particles are born, move and look;
// mount.mjs owns the canvas, the frame loop, landing and the snow cap.
//
// motion: 'fall'   drops from the sky and lands on the composer's top edge
//         'rise'   starts on the top edge and floats up
//         'wander' drifts about just above the composer, then fades
//         'still'  stays put and twinkles
// settle: 'cap'    landing builds the snow cap
//         'rest'   landing leaves the particle lying on the edge for a while

const TAU = Math.PI * 2;
const pick = (list, random) => list[Math.floor(random() * list.length) % list.length];
const between = (random, min, max) => min + random() * (max - min);
const ease = (age, life, edge = 0.25) => Math.max(0, Math.min(1, age / (life * edge), (life - age) / (life * edge)));

/** Share of each snowflake kind: mostly tiny dots, some big soft circles, some ice crystals. */
export const FLAKE_MIX = [['dot', 0.55], ['big', 0.25], ['crystal', 0.2]];

/** Pick a flake kind from the mix with one uniform draw. */
export function flakeKind(roll) {
  let total = 0;
  for (const [kind, share] of FLAKE_MIX) { total += share; if (roll < total) return kind; }
  return FLAKE_MIX[FLAKE_MIX.length - 1][0];
}

/** A fresh snowflake somewhere in [0, width) at height y. */
export function spawnFlake(width, y, random = Math.random) {
  const kind = flakeKind(random());
  const r = kind === 'dot' ? 0.5 + random() * 0.8 : kind === 'big' ? 1.6 + random() * 1.2 : 2.6 + random() * 2.4;
  return {
    kind,
    x: random() * width,
    y,
    r,
    vy: kind === 'crystal' ? 8 + random() * 6 : 9 + r * 6 + random() * 6, // px/s; crystals float down slowly
    sway: 6 + random() * 10,
    freq: 0.4 + random() * 0.8,
    phase: random() * TAU,
    angle: random() * Math.PI / 3,
    spin: (random() - 0.5) * 0.8,
    alpha: kind === 'big' ? 0.35 + random() * 0.35 : 0.5 + random() * 0.45,
  };
}

function softDot(ctx, x, y, r, rgb, alpha) {
  const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
  glow.addColorStop(0, `rgba(${rgb}, ${alpha})`);
  glow.addColorStop(0.55, `rgba(${rgb}, ${alpha * 0.7})`);
  glow.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function dot(ctx, x, y, r, rgb, alpha) {
  ctx.fillStyle = `rgba(${rgb}, ${alpha})`;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

/** Six arms, each with a pair of side branches. */
function crystal(ctx, { x, y, r, angle }, rgb, alpha) {
  ctx.strokeStyle = `rgba(${rgb}, ${alpha})`;
  ctx.lineWidth = Math.max(0.6, r * 0.16);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let arm = 0; arm < 6; arm += 1) {
    const a = angle + arm * Math.PI / 3;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    ctx.moveTo(x, y);
    ctx.lineTo(x + cos * r, y + sin * r);
    const bx = x + cos * r * 0.55;
    const by = y + sin * r * 0.55;
    for (const side of [-1, 1]) {
      const b = a + side * Math.PI / 4;
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(b) * r * 0.32, by + Math.sin(b) * r * 0.32);
    }
  }
  ctx.stroke();
}

/** A petal: a rounded teardrop with a small notch, squashed by its flip to look 3D. */
function petal(ctx, { x, y, size, angle, flip, color }, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(flip)));
  ctx.fillStyle = `rgba(${color}, ${alpha})`;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.bezierCurveTo(size * 0.9, -size * 0.7, size * 0.7, size * 0.6, 0, size);
  ctx.bezierCurveTo(-size * 0.7, size * 0.6, -size * 0.9, -size * 0.7, -size * 0.18, -size * 0.82);
  ctx.lineTo(0, -size * 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** A leaf: a pointed oval with a midrib. */
function leaf(ctx, { x, y, size, angle, flip, color }, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(0.3 + 0.7 * Math.abs(Math.cos(flip)), 1);
  ctx.fillStyle = `rgba(${color}, ${alpha})`;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.quadraticCurveTo(size * 0.75, 0, 0, size);
  ctx.quadraticCurveTo(-size * 0.75, 0, 0, -size);
  ctx.fill();
  ctx.strokeStyle = `rgba(80, 40, 10, ${alpha * 0.45})`;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(0, size * 1.25);
  ctx.stroke();
  ctx.restore();
}

const BLOSSOM_COLORS = ['255, 183, 197', '255, 209, 220', '249, 168, 212', '253, 224, 232'];
const LEAF_COLORS = ['234, 88, 12', '220, 38, 38', '217, 119, 6', '180, 83, 9', '202, 138, 4'];

export const EFFECTS = {
  snow: {
    id: 'snow',
    noun: 'snow',
    label: 'Snow',
    per1000: 56,
    motion: 'fall',
    settle: 'cap',
    corner: { color: light => (light ? '148, 163, 184' : '226, 232, 240'), strength: 0.1, speckle: true },
    spawn: (sky, random) => spawnFlake(sky.w, 0, random),
    update(p, dt) { if (p.kind === 'crystal') p.angle += p.spin * dt; return true; },
    draw(ctx, p, light, alpha) {
      const rgb = light ? '148, 163, 184' : '255, 255, 255';
      if (p.kind === 'crystal') crystal(ctx, p, rgb, alpha);
      else if (p.kind === 'big') softDot(ctx, p.x, p.y, p.r, rgb, alpha);
      else dot(ctx, p.x, p.y, p.r, rgb, alpha);
    },
  },

  rain: {
    id: 'rain',
    noun: 'rain',
    label: 'Rain on glass',
    per1000: 60,
    motion: 'fall',
    settle: 'rest',
    restLife: 7,
    corner: { color: light => (light ? '100, 116, 139' : '147, 197, 253'), strength: 0.08, speckle: true },
    spawn: (sky, random) => ({
      x: random() * sky.w, y: 0, r: 1, vy: between(random, 380, 520), vx: -40, sway: 0, freq: 0, phase: 0,
      len: between(random, 8, 16), alpha: between(random, 0.25, 0.5),
    }),
    draw(ctx, p, light, alpha) {
      ctx.strokeStyle = `rgba(${light ? '100, 116, 139' : '186, 206, 230'}, ${alpha})`;
      ctx.lineWidth = 1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.03, p.y - p.len);
      ctx.stroke();
    },
    // A bead of water left on the edge: a clear drop with a bright highlight.
    toRest: (p, y, random) => (random() < 0.35 ? { x: p.x, y: y - 1.2, size: between(random, 1, 2.2) } : null),
    drawRest(ctx, r, light, alpha) {
      dot(ctx, r.x, r.y, r.size, light ? '148, 163, 184' : '186, 206, 230', alpha * 0.45);
      dot(ctx, r.x - r.size * 0.35, r.y - r.size * 0.35, r.size * 0.35, '255, 255, 255', alpha * 0.8);
    },
  },

  blossoms: {
    id: 'blossoms',
    noun: 'blossoms',
    label: 'Cherry blossoms',
    per1000: 22,
    motion: 'fall',
    settle: 'rest',
    restLife: 18,
    corner: { color: () => '251, 182, 206', strength: 0.08, speckle: false },
    spawn: (sky, random) => ({
      x: random() * sky.w, y: 0, r: 3, vy: between(random, 14, 24), sway: between(random, 14, 24), freq: between(random, 0.2, 0.5),
      phase: random() * TAU, size: between(random, 2.8, 5), angle: random() * TAU, spin: between(random, -1.2, 1.2),
      flip: random() * TAU, flipRate: between(random, 1.5, 3.5), color: pick(BLOSSOM_COLORS, random), alpha: between(random, 0.7, 0.95),
    }),
    update(p, dt) { p.angle += p.spin * dt; p.flip += p.flipRate * dt; return true; },
    draw: (ctx, p, light, alpha) => petal(ctx, p, alpha),
    toRest: (p, y, random) => ({ x: p.x, y: y - 1, size: p.size * 0.9, angle: Math.PI / 2 + between(random, -0.5, 0.5), flip: 0.4, color: p.color }),
    drawRest: (ctx, r, light, alpha) => petal(ctx, r, alpha * 0.9),
  },

  leaves: {
    id: 'leaves',
    noun: 'leaves',
    label: 'Autumn leaves',
    per1000: 16,
    motion: 'fall',
    settle: 'rest',
    restLife: 25,
    corner: { color: () => '217, 119, 6', strength: 0.08, speckle: false },
    spawn: (sky, random) => ({
      x: random() * sky.w, y: 0, r: 5, vy: between(random, 18, 30), sway: between(random, 16, 30), freq: between(random, 0.15, 0.4),
      phase: random() * TAU, size: between(random, 4, 7), angle: random() * TAU, spin: between(random, -2, 2),
      flip: random() * TAU, flipRate: between(random, 1, 3), color: pick(LEAF_COLORS, random), alpha: between(random, 0.75, 0.95),
    }),
    update(p, dt) { p.angle += p.spin * dt; p.flip += p.flipRate * dt; return true; },
    draw: (ctx, p, light, alpha) => leaf(ctx, p, alpha),
    toRest: (p, y, random) => ({ x: p.x, y: y - 1.5, size: p.size * 0.85, angle: Math.PI / 2 + between(random, -0.4, 0.4), flip: 0, color: p.color }),
    drawRest: (ctx, r, light, alpha) => leaf(ctx, r, alpha * 0.9),
  },

  fireflies: {
    id: 'fireflies',
    noun: 'fireflies',
    label: 'Fireflies',
    per1000: 14,
    motion: 'wander',
    corner: { color: light => (light ? '101, 163, 13' : '190, 242, 100'), strength: 0.07, speckle: false },
    spawn: (sky, random) => ({
      x: between(random, sky.left, sky.right), y: between(random, sky.band * 0.35, sky.band - 6), r: between(random, 1.2, 2),
      vx: between(random, -12, 12), vy: between(random, -6, 6), age: 0, life: between(random, 6, 14),
      pulse: between(random, 0.6, 1.4), phase: random() * TAU,
    }),
    update(p, dt, t, sky, random) {
      p.age += dt;
      p.vx += between(random, -30, 30) * dt;
      p.vy += between(random, -20, 20) * dt;
      p.vx = Math.max(-16, Math.min(16, p.vx));
      p.vy = Math.max(-8, Math.min(8, p.vy));
      p.x += p.vx * dt;
      p.y = Math.max(sky.band * 0.2, Math.min(sky.band - 4, p.y + p.vy * dt));
      return p.age < p.life && p.x > 0 && p.x < sky.w;
    },
    draw(ctx, p, light, alpha, t) {
      const glow = (0.35 + 0.65 * Math.max(0, Math.sin(t * p.pulse * TAU + p.phase))) * ease(p.age, p.life) * alpha;
      softDot(ctx, p.x, p.y, p.r * 4, light ? '132, 204, 22' : '190, 242, 100', glow * (light ? 0.35 : 0.45));
      dot(ctx, p.x, p.y, p.r * 0.7, light ? '101, 163, 13' : '236, 252, 203', glow);
    },
  },

  embers: {
    id: 'embers',
    noun: 'embers',
    label: 'Embers',
    per1000: 20,
    motion: 'rise',
    corner: { color: () => '251, 146, 60', strength: 0.09, speckle: false },
    spawn(sky, random, initial) {
      const x = between(random, sky.left + 4, sky.right - 4);
      const life = between(random, 3, 6);
      return { x, y: sky.surface(x) - 1, r: between(random, 0.8, 1.9), vy: between(random, 18, 40), sway: between(random, 4, 10),
        freq: between(random, 0.5, 1.2), phase: random() * TAU, age: initial ? random() * life : 0, life };
    },
    update(p, dt, t) {
      p.age += dt;
      p.y -= p.vy * dt;
      p.x += Math.cos(t * p.freq * TAU + p.phase) * p.sway * dt;
      return p.age < p.life && p.y > 0;
    },
    draw(ctx, p, light, alpha) {
      const k = p.age / p.life;
      const g = Math.round(200 - 110 * k);
      const fade = ease(p.age, p.life, 0.2) * alpha;
      softDot(ctx, p.x, p.y, p.r * 3.2, `255, ${g}, 40`, fade * 0.35);
      dot(ctx, p.x, p.y, p.r * 0.8, `255, ${Math.min(255, g + 40)}, 120`, fade);
    },
  },

  stars: {
    id: 'stars',
    noun: 'stars',
    label: 'Starfield',
    per1000: 40,
    motion: 'still',
    corner: { color: light => (light ? '99, 102, 241' : '165, 180, 252'), strength: 0.06, speckle: false },
    spawn: (sky, random) => ({
      x: random() * sky.w, y: between(random, 2, sky.band - 4), r: between(random, 0.4, 1.3),
      twinkle: between(random, 0.15, 0.6), phase: random() * TAU, alpha: between(random, 0.4, 0.95),
    }),
    draw(ctx, p, light, alpha, t) {
      const a = p.alpha * (0.55 + 0.45 * Math.sin(t * p.twinkle * TAU + p.phase)) * alpha;
      dot(ctx, p.x, p.y, p.r, light ? '71, 85, 105' : '241, 245, 249', a);
    },
    // Now and then a shooting star crosses the sky.
    init: () => ({ meteor: null, wait: 4 }),
    backdrop(ctx, state, sky, light, t, dt, random) {
      if (!state.meteor) {
        state.wait -= dt;
        if (state.wait <= 0) state.meteor = { x: between(random, sky.w * 0.3, sky.w), y: between(random, 4, sky.band * 0.4), age: 0, life: 0.9 };
        return;
      }
      const m = state.meteor;
      m.age += dt;
      if (m.age > m.life) { state.meteor = null; state.wait = between(random, 6, 14); return; }
      const k = m.age / m.life;
      const hx = m.x - k * 160;
      const hy = m.y + k * 60;
      const trail = ctx.createLinearGradient(hx, hy, hx + 50, hy - 19);
      const rgb = light ? '71, 85, 105' : '255, 255, 255';
      trail.addColorStop(0, `rgba(${rgb}, ${0.8 * (1 - k)})`);
      trail.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.strokeStyle = trail;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(hx + 50, hy - 19);
      ctx.stroke();
    },
  },

  aurora: {
    id: 'aurora',
    noun: 'aurora',
    label: 'Aurora',
    per1000: 14,
    motion: 'still',
    corner: { color: light => (light ? '16, 185, 129' : '52, 211, 153'), strength: 0.08, speckle: false },
    spawn: (sky, random) => ({
      x: random() * sky.w, y: between(random, 2, sky.band * 0.7), r: between(random, 0.4, 1),
      twinkle: between(random, 0.15, 0.5), phase: random() * TAU, alpha: between(random, 0.3, 0.8),
    }),
    draw(ctx, p, light, alpha, t) {
      const a = p.alpha * (0.55 + 0.45 * Math.sin(t * p.twinkle * TAU + p.phase)) * alpha;
      dot(ctx, p.x, p.y, p.r, light ? '71, 85, 105' : '241, 245, 249', a);
    },
    init: (sky, random) => ({ seed: random() * 100 }),
    // Three curtains of light that ripple slowly, each one path with one gradient.
    backdrop(ctx, state, sky, light, t) {
      // Kept faint so chat text under the sky stays easy to read.
      const ribbons = [['52, 211, 153', 0.5, 0.2, 26], ['45, 212, 191', 0.38, 0.16, 20], ['167, 139, 250', 0.46, 0.12, 18]];
      ctx.save();
      ctx.globalCompositeOperation = light ? 'source-over' : 'lighter';
      for (let i = 0; i < ribbons.length; i += 1) {
        const [rgb, base, strength, height] = ribbons[i];
        const top = x => sky.band * base
          + Math.sin(x * 0.012 + t * 0.35 + state.seed + i * 2) * 10
          + Math.sin(x * 0.031 - t * 0.6 + i) * 4;
        // Curtains fade in softly at the top and are brightest near their lower hem.
        const glow = ctx.createLinearGradient(0, sky.band * base - 16, 0, sky.band * base + height + 12);
        const a = strength * (light ? 0.6 : 1) * (0.75 + 0.25 * Math.sin(t * 0.5 + i));
        glow.addColorStop(0, `rgba(${rgb}, 0)`);
        glow.addColorStop(0.6, `rgba(${rgb}, ${a})`);
        glow.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.moveTo(0, top(0));
        for (let x = 8; x <= sky.w; x += 8) ctx.lineTo(x, top(x));
        for (let x = sky.w; x >= 0; x -= 8) ctx.lineTo(x, top(x) + height + Math.sin(x * 0.02 + t * 0.4 + i) * 6);
        ctx.closePath();
        ctx.fill();
      }
      // Fade the curtains out at both ends instead of cutting them off at the canvas edge.
      ctx.globalCompositeOperation = 'destination-in';
      const ends = ctx.createLinearGradient(0, 0, sky.w, 0);
      ends.addColorStop(0, 'rgba(0, 0, 0, 0)');
      ends.addColorStop(0.15, 'rgba(0, 0, 0, 1)');
      ends.addColorStop(0.85, 'rgba(0, 0, 0, 1)');
      ends.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = ends;
      ctx.fillRect(0, 0, sky.w, sky.band);
      ctx.restore();
    },
  },
};
