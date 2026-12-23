/* Pictures for the heating mode: boxes of particles, the bench, walls, and
 * bodies in the light of a lamp or the Sun. */

import type { Layer } from '../plot/scene';
import type { BoxFrame } from '../core/physics/boxRun';
import type { Balance, Condition, Heating, WallRun } from '../core/physics/heating';
import { CELLS, WALL_BY_ID } from '../core/physics/heating';
import { arrow, closed, disc, line, words, type Point } from './drawing';
import { threeFigures } from './circuitUnits';

export const SLOW_TO_FAST = ['#60a5fa', '#22d3ee', '#4ade80', '#facc15', '#fb923c', '#f87171'];
export const HOT = '#f97316';
export const COLD = '#38bdf8';
export const MOVING = '#fb923c';
export const APART = '#a78bfa';

const text = (x: number, y: number, what: string, colour: string, size = 12, bold = false, align: CanvasTextAlign = 'center'): Layer => ({
  type: 'text',
  x,
  y,
  text: what,
  colour,
  align,
  baseline: 'middle',
  size,
  bold,
});
const block = (x0: number, y0: number, x1: number, y1: number, fill: string, stroke = 'rgba(226,232,240,0.7)', width = 1.2): Layer =>
  closed([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], fill, stroke, width);

/** Blue for cold through to red for hot, with these as the ends. */
export function warmth(celsius: number, cold: number, hot: number): string {
  const s = Math.max(0, Math.min(1, (celsius - cold) / (hot - cold || 1)));
  const stops: [number, number, number][] = [[37, 99, 235], [103, 178, 222], [250, 204, 120], [249, 115, 22], [220, 38, 38]];
  const at = s * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(at));
  const [a, b] = [stops[i], stops[i + 1]];
  return `rgb(${a.map((v, k) => Math.round(v + (at - i) * (b[k] - v))).join(',')})`;
}

/**
 * The particles of a box, coloured by how fast each is going. The scale is fixed
 * rather than fitted to the moment, so that warming them changes the colours.
 */
export function particles(frame: BoxFrame, x: number, y: number, size: number, top = Infinity): Layer[] {
  const bands: { xs: number[]; ys: number[] }[] = SLOW_TO_FAST.map(() => ({ xs: [], ys: [] }));
  for (let i = 0; i < frame.x.length; i++) {
    // Out of the top of the picture, with the lid somewhere above them.
    if (frame.y[i] > top) continue;
    const energy = (frame.vx[i] ** 2 + frame.vy[i] ** 2) / 2;
    const k = Math.min(SLOW_TO_FAST.length - 1, Math.floor(Math.sqrt(energy / 2.6) * SLOW_TO_FAST.length));
    bands[k].xs.push(x + frame.x[i] * size);
    bands[k].ys.push(y + frame.y[i] * size);
  }
  // Drawn as true circles, so that touching is touching at any size of window.
  return bands.flatMap((b, k) => b.xs.map((px, i) => disc(px, b.ys[i], 0.46 * size, SLOW_TO_FAST[k], 'rgba(15,23,42,0.85)', 0.8)));
}

/** An open-topped box, or one with a lid resting on it. */
export function container(x: number, y: number, width: number, height: number, lid: number | null): Layer[] {
  const wall = 'rgba(226,232,240,0.85)';
  const out: Layer[] = [block(x, y, x + width, y + height, 'rgba(148,163,184,0.06)', 'rgba(0,0,0,0)', 0), line([[x, y + height], [x, y], [x + width, y], [x + width, y + height]], wall, 2.4)];
  if (lid === null) out.push(line([[x, y + height], [x + width, y + height]], wall, 2.4));
  else if (lid < height) {
    const top = y + lid;
    out.push(block(x + 0.1, top, x + width - 0.1, top + 0.9, '#475569'), block(x + width / 2 - 0.35, top + 0.9, x + width / 2 + 0.35, top + 2.4, '#475569'));
  }
  return out;
}

/** The hot or cold plate under a box: `power` from -1 to 1. */
export function plate(x: number, y: number, width: number, power: number): Layer[] {
  const strength = Math.min(1, Math.abs(power));
  const colour = power > 0 ? `rgba(249,115,22,${0.25 + 0.75 * strength})` : power < 0 ? `rgba(56,189,248,${0.25 + 0.75 * strength})` : '#334155';
  const out: Layer[] = [block(x, y - 1.5, x + width, y - 0.25, colour)];
  out.push(text(x + width / 2, y - 2.6, power > 0 ? 'heater' : power < 0 ? 'cooler' : 'heater off', power > 0 ? '#fdba74' : power < 0 ? '#7dd3fc' : '#94a3b8'));
  return out;
}

/** A colour key: slow at one end and fast at the other. */
export function speedKey(x: number, y: number, size = 1): Layer[] {
  return [
    text(x - 0.9 * size, y, 'slow', '#94a3b8', 11, false, 'right'),
    ...SLOW_TO_FAST.map((c, i) => disc(x + i * 1.05 * size, y, 0.42 * size, c, 'rgba(15,23,42,0.85)', 0.8)),
    text(x + (SLOW_TO_FAST.length * 1.05 - 0.15) * size, y, 'fast', '#94a3b8', 11, false, 'left'),
  ];
}

/** Where the heat has gone: two bars of the same length, one of what the particles
 * have and one of what they started with and have been given. */
export function stores(x: number, y: number, tall: number, most: number, now: { moving: number; apart: number; began: number; supplied: number }): Layer[] {
  const h = (v: number) => (tall * Math.max(0, v)) / most;
  const w = 2.6;
  const x2 = x + w + 1.7;
  const out: Layer[] = [
    line([[x - 0.6, y], [x2 + w + 0.6, y]], 'rgba(226,232,240,0.7)', 1.4),
    block(x, y, x + w, y + h(now.moving), MOVING),
    block(x, y + h(now.moving), x + w, y + h(now.moving + now.apart), APART),
    block(x2, y, x2 + w, y + h(Math.min(now.began, now.began + now.supplied)), '#64748b'),
  ];
  if (now.supplied > 0) out.push(block(x2, y + h(now.began), x2 + w, y + h(now.began + now.supplied), '#ef4444'));
  out.push(
    text(x + w / 2, y - 1.1, 'internal', '#cbd5e1', 11),
    text(x + w / 2, y - 2.3, 'energy', '#cbd5e1', 11),
    text(x2 + w / 2, y - 1.1, now.supplied >= 0 ? 'start' : 'what is', '#cbd5e1', 11),
    text(x2 + w / 2, y - 2.3, now.supplied >= 0 ? '+ heat' : 'left', '#cbd5e1', 11),
  );
  return out;
}

// ------------------------------------------------------------------ the bench

/** A number on a small display. */
function meter(x: number, y: number, w: number, name: string, value: string): Layer[] {
  if (!name) return [block(x, y + 1.6, x + w, y + 5.8, '#0b1220', '#94a3b8', 1.4), text(x + w / 2, y + 3.7, value, '#4ade80', 12, true)];
  return [
    block(x, y, x + w, y + 6.4, '#1f2937'),
    block(x + 0.7, y + 2.5, x + w - 0.7, y + 5.7, '#0b1220', 'rgba(148,163,184,0.4)', 1),
    text(x + w / 2, y + 4.1, value, '#4ade80', 13, true),
    text(x + w / 2, y + 1.2, name, '#94a3b8', 10.5),
  ];
}

/** Numbers that look random and are the same every time. */
const scatter = (i: number, k: number): number => {
  const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

export function bench(run: Heating, now: Condition & { supplied: number; losing: number; power: number }, t: number, low: number, high: number, small = false): Layer[] {
  const { substance: s, setup } = run;
  const out: Layer[] = [];
  const poured = s.form === 'poured';
  // A bigger mass is a bigger block, by the cube root, within reason.
  const grow = Math.max(0.72, Math.min(1.25, Math.cbrt(setup.mass / (poured ? 0.5 : 1)) * Math.cbrt(poured ? 1 : 2700 / s.density) ** 0.5));
  const w = 17 * grow;
  const h = (poured ? 17 : 19) * grow;
  const cx = 21;
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const base = 5;
  out.push(line([[1, base - 0.2], [41, base - 0.2]], 'rgba(148,163,184,0.7)', 2));

  // ---- what it is wrapped in
  if (setup.lagging !== 'none') {
    const wrap = setup.lagging === 'foam' ? 2.2 : 3.2;
    out.push(block(x0 - wrap, base, x1 + wrap, base + h + (poured ? 0 : wrap), setup.lagging === 'foam' ? 'rgba(241,245,249,0.22)' : 'rgba(241,245,249,0.38)', 'rgba(241,245,249,0.5)'));
    if (!small) out.push(text(cx, base - 1.5, setup.lagging === 'foam' ? 'foam jacket' : 'perfect insulation: nothing gets out', '#94a3b8', 11));
  }

  const glow = now.power > 0 ? HOT : now.power < 0 ? COLD : '#64748b';
  const heaterX = x0 + 0.3 * w;
  const thermoX = x0 + 0.72 * w;
  if (!poured) {
    out.push(block(x0, base, x1, base + h, s.colour));
    // Warmth laid over the metal's own colour.
    out.push({ ...block(x0, base, x1, base + h, warmth(now.temperature, low, high)), alpha: 0.35 } as Layer);
    for (const x of [heaterX, thermoX]) out.push(block(x - 1.15, base + 0.18 * h, x + 1.15, base + h, 'rgba(15,23,42,0.75)', 'rgba(15,23,42,0.9)'));
    out.push(text(cx, base + 1.5, `${threeFigures(setup.mass)} kg of ${s.name.toLowerCase()}`, '#0f172a', 12, true));
  } else {
    // ---- a beaker, how full it is, and what of
    const left = 1 - now.boiled;
    const top = base + 0.8 + 0.72 * h * left;
    out.push(block(x0, base, x1, base + h, 'rgba(148,163,184,0.08)', 'rgba(0,0,0,0)', 0));
    if (left > 0.004) {
      const sublimes = s.melts === s.boils;
      const solid = 1 - now.melted;
      if (!sublimes && now.melted > 0) {
        out.push({ ...block(x0 + 0.4, base + 0.4, x1 - 0.4, top, s.colour, 'rgba(0,0,0,0)', 0), alpha: 0.55 } as Layer);
        out.push({ ...block(x0 + 0.4, base + 0.4, x1 - 0.4, top, warmth(now.temperature, low, high), 'rgba(0,0,0,0)', 0), alpha: 0.18 } as Layer);
      }
      // Lumps of what is still solid, all shrinking together.
      const share = sublimes ? left : solid;
      if (share > 0.004) {
        const across = 5;
        const size = ((w - 1.2) / across) * 0.98 * Math.sqrt(Math.min(1, share));
        for (let i = 0; i < 20; i++) {
          const gx = x0 + 0.6 + ((i % across) + 0.5) * ((w - 1.2) / across);
          const gy = base + 0.9 + (Math.floor(i / across) + 0.5) * ((0.72 * h) / 4);
          const turn = scatter(i, 1) * 0.5 - 0.25;
          const floats = sublimes || now.melted === 0 ? 0 : 0.4 * Math.sin(t / 25 + i);
          out.push(
            closed(
              [0, 1, 2, 3].map((k): Point => {
                const a = turn + (k + 0.5) * (Math.PI / 2);
                return [gx + 0.7 * size * Math.cos(a), gy + floats + 0.6 * size * Math.sin(a)];
              }),
              s.id === 'water' ? 'rgba(224,242,254,0.88)' : s.colour,
              'rgba(255,255,255,0.9)',
              1,
            ),
          );
        }
      }
      if (now.boiled > 0 && now.boiled < 1 && now.power > 0) {
        for (let i = 0; i < 16; i++) {
          const rise = (scatter(i, 2) + t * 0.018 * (0.7 + 0.6 * scatter(i, 3))) % 1;
          if (!sublimes) out.push(disc(x0 + 1 + scatter(i, 4) * (w - 2), base + 1 + rise * (top - base - 1.4), 0.18 + 0.35 * rise, 'rgba(224,242,254,0.35)', 'rgba(224,242,254,0.8)', 1));
          out.push({ ...disc(x0 + 1 + scatter(i, 5) * (w - 2), top + 1 + ((rise + 0.4) % 1) * 11, 0.7 + 0.9 * ((rise + 0.4) % 1), '#e2e8f0', 'rgba(0,0,0,0)', 0), alpha: 0.4 * (1 - ((rise + 0.4) % 1)) } as Layer);
        }
      }
    }
    out.push(line([[x0 - 0.8, base + h + 0.5], [x0, base + h], [x0, base], [x1, base], [x1, base + h], [x1 + 0.8, base + h + 0.5]], '#e2e8f0', 2.4));
    // Its weight on the bench is what a balance would read.
    out.push(text(cx, base - (setup.lagging === 'none' || small ? 1.6 : 2.9), `${threeFigures(setup.mass)} kg of ${s.name.toLowerCase()}`, '#e2e8f0', 12, true));
  }

  // ---- the heater, its leads and its meter
  const rodTop = base + h + 5;
  const rodLow = base + (poured ? 0.14 : 0.22) * h;
  out.push(line([[heaterX - 0.4, rodTop], [heaterX - 0.4, rodTop + 3], [6.5, rodTop + 3], [6.5, small ? 29.4 : 30]], '#ef4444', 1.8), line([[heaterX + 0.4, rodTop], [heaterX + 0.4, rodTop + 4], [4.5, rodTop + 4], [4.5, small ? 29.4 : 30]], '#94a3b8', 1.8));
  out.push(block(heaterX - 0.8, base + 0.62 * h, heaterX + 0.8, rodTop, '#94a3b8'), block(heaterX - 0.8, rodLow, heaterX + 0.8, base + 0.62 * h, glow));
  out.push(...meter(0.5, 23.6, small ? 11 : 10, small ? '' : 'joulemeter', energyText(now.supplied)));
  out.push(text(small ? 6 : 5.5, small ? 23.4 : 22.2, now.power < 0 ? `cools, ${threeFigures(-now.power)} W` : `${threeFigures(now.power)} W`, now.power < 0 ? '#7dd3fc' : '#fdba74', 12));

  // ---- the thermometer
  const bulb = base + (poured ? 0.16 : 0.26) * h;
  const top = base + h + 12;
  const share = Math.max(0.03, Math.min(1, (now.temperature - low) / (high - low)));
  out.push(block(thermoX - 0.55, bulb, thermoX + 0.55, top, 'rgba(241,245,249,0.9)', '#cbd5e1'));
  out.push(block(thermoX - 0.22, bulb, thermoX + 0.22, bulb + 0.6 + share * (top - bulb - 1.2), '#dc2626', '#dc2626', 0.5), disc(thermoX, bulb, 0.75, '#dc2626', '#fecaca'));
  out.push(...meter(thermoX + 1.6, top - 6.4, small ? 11 : 9.4, small ? '' : 'thermometer', `${now.temperature.toFixed(1)} °C`));

  // ---- what gets away
  if (setup.lagging !== 'perfect' && Math.abs(now.losing) > 0.02) {
    const wrap = setup.lagging === 'foam' ? 2.2 : 0;
    const size = Math.min(1, Math.abs(now.losing) / Math.max(5, setup.power * 0.6));
    const outward = Math.sign(now.losing);
    for (const side of [-1, 1]) {
      for (const f of [0.25, 0.65]) {
        const from = side < 0 ? x0 - wrap - 0.4 : x1 + wrap + 0.4;
        const long = 1.6 + 2.6 * size;
        out.push({ ...arrow(outward > 0 ? from : from + side * long, base + f * h, side * outward * long, 0, HOT, 1.5 + 4 * size, 8), alpha: 0.35 + 0.65 * size } as Layer);
      }
    }
  }
  return out;
}

/** Joules as a joulemeter shows them. */
export function energyText(joules: number): string {
  const size = Math.abs(joules);
  if (size >= 1e6) return `${(joules / 1e6).toFixed(3)} MJ`;
  if (size >= 1e5) return `${(joules / 1e3).toFixed(0)} kJ`;
  if (size >= 1e3) return `${(joules / 1e3).toFixed(1)} kJ`;
  return `${joules.toFixed(0)} J`;
}

// ------------------------------------------------------------------ walls

/** One room, its wall and the air outside, and the heat going through. */
export function room(run: WallRun, k: number, y: number, name: string, cold: number, hot: number, tall: number): Layer[] {
  const wall = WALL_BY_ID.get(run.setup.material)!;
  const out: Layer[] = [];
  const x0 = 13;
  // Ten centimetres is three squares, and a pane of glass is still wide enough to see.
  const wide = Math.max(0.5, run.setup.thickness * 30);
  const x1 = x0 + wide;
  const end = 38;
  const indoors = run.indoors[k];
  const { outdoors } = run.setup;
  out.push(block(0, y, x0, y + tall, warmth(indoors, cold, hot), 'rgba(0,0,0,0)', 0), block(x1, y, end, y + tall, warmth(outdoors, cold, hot), 'rgba(0,0,0,0)', 0));
  // ---- the wall, coloured by how hot it is at each depth
  for (let i = 0; i < CELLS; i++) out.push(block(x0 + (i / CELLS) * wide, y, x0 + ((i + 1.04) / CELLS) * wide, y + tall, warmth(run.through[k * CELLS + i], cold, hot), 'rgba(0,0,0,0)', 0));
  if (run.setup.material === 'brick' && wide > 1.4) {
    const row = tall / 6;
    for (let r = 1; r < 6; r++) out.push(line([[x0, y + r * row], [x1, y + r * row]], 'rgba(15,23,42,0.45)', 1.2));
    for (let r = 0; r < 6; r++) {
      const joints = Math.max(1, Math.round(wide / 3));
      for (let j = 0; j < joints; j++) {
        const x = x0 + ((j + (r % 2 ? 0.5 : 1)) / joints) * wide;
        if (x < x1 - 0.1) out.push(line([[x, y + r * row], [x, y + (r + 1) * row]], 'rgba(15,23,42,0.45)', 1.2));
      }
    }
  }
  out.push(block(x0, y, x1, y + tall, 'rgba(0,0,0,0)', wall.colour, 2.6));
  // ---- lumps of heat, each the same amount, crossing as often as they really do
  const each = 90_000;
  const lanes = 6;
  const behind = 13 + wide + 10;
  for (let lane = 0; lane < lanes; lane++) {
    const gone = run.passed[k] / each / lanes + lane * 0.618;
    const gap = 6.5;
    for (let j = 0; j * gap < behind; j++) {
      const x = 2 + ((((gone * gap + j * gap) % behind) + behind) % behind);
      if (x < end - 0.6) out.push(disc(x, y + ((lane + 0.5) / lanes) * tall, 0.36, '#fef3c7', HOT, 1.4));
    }
  }
  const label = (x: number, at: number, what: string, size = 12, bold = false): Layer => ({ ...words(x, at, what, '#f8fafc', size, bold), background: 'rgba(17,20,27,0.66)' }) as Layer;
  out.push(label(5.2, y + tall - 1.3, `indoors ${indoors.toFixed(1)} °C`, 13, true), label(end - 5, y + tall - 1.3, `outdoors ${outdoors.toFixed(0)} °C`, 13, true));
  out.push({ ...text((x0 + x1) / 2, y + tall + 1.1, `Wall ${name}: ${threeFigures(run.setup.thickness * 100)} cm of ${wall.name.toLowerCase()}`, '#e2e8f0', 12.5, true), keepIn: true } as Layer);
  return out;
}

// ------------------------------------------------------------------ radiation

/** A wavy arrow, with so many watts in it. */
function ray(from: Point, to: Point, watts: number, most: number, colour: string, t: number, wave: number): Layer[] {
  const share = Math.max(0, Math.min(1, watts / most));
  if (share < 0.004) return [];
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const long = Math.hypot(dx, dy);
  const [ux, uy] = [dx / long, dy / long];
  const tip = 1.1;
  const n = Math.max(12, Math.round(long * 8));
  const width = 1.2 + 9 * share;
  const points = Array.from({ length: n + 1 }, (_, i): Point => {
    const s = (i / n) * (long - tip);
    const off = 0.32 * Math.sin((2 * Math.PI * (s / wave)) - t * 4) * Math.min(1, s, long - tip - s);
    return [from[0] + ux * s - uy * off, from[1] + uy * s + ux * off];
  });
  const h = 0.45 + 1.1 * Math.sqrt(share);
  return [
    line(points, colour, width),
    closed([[to[0], to[1]], [to[0] - ux * tip * 1.3 - uy * h, to[1] - uy * tip * 1.3 + ux * h], [to[0] - ux * tip * 1.3 + uy * h, to[1] - uy * tip * 1.3 - ux * h]], colour, colour, 0.5),
  ];
}

export const LIGHT = '#fde047';
export const INFRARED = '#fb7185';

export function litPlate(run: Balance, celsius: number, now: { absorbed: number; emitted: number }, t: number): Layer[] {
  const { setup } = run;
  const out: Layer[] = [];
  const most = Math.max(1200, setup.light);
  // ---- lamp
  if (setup.light > 0) out.push(disc(-12.4, 0, 1.5, '#fef08a', '#fde047', 2), text(-12.4, -2.5, 'lamp', '#cbd5e1'));
  const taken = (setup.absorbs * setup.light);
  for (const y of [-1.7, 0, 1.7]) out.push(...ray([-10.4, y * 0.55], [-1.3, y], setup.light / 3, most, LIGHT, t, 0.9));
  // ---- what bounces off
  for (const y of [-1, 1]) out.push(...ray([-1.4, y * 3], [-8, y * 4.2], (setup.light - taken) / 2, most, '#fef9c3', t, 0.9));
  // ---- its own radiation, from both faces
  for (const y of [-4.6, -1.6, 1.6, 4.6]) out.push(...ray([1, y], [8.6, y * 1.25], now.emitted / 4, most, INFRARED, t, 2.2));
  for (const y of [-1, 1]) out.push(...ray([-1.2, y * 4.9], [-7.6, y * 6.6], now.emitted / 4, most, INFRARED, t, 2.2));
  const shade = Math.round(235 - 215 * setup.absorbs);
  out.push(block(-0.95, -5.6, 0.95, 5.6, `rgb(${shade},${shade},${Math.min(255, shade + 6)})`, '#f1f5f9', 1.6));
  out.push(block(-0.95, 5.9, 0.95, 6.3, warmth(celsius, -20, 160), 'rgba(0,0,0,0)', 0));
  out.push(text(0, 7.2, `${celsius.toFixed(1)} °C`, '#f8fafc', 16, true));
  out.push(text(-10.6, 2.6, 'light', LIGHT), text(-10.4, 4.6, 'reflected', '#fef9c3'), text(7.4, 7.2, 'its own infrared', '#fda4af'));
  out.push(text(0, -7.9, verdict(now), '#e2e8f0', 13, true));
  return out;
}

/** Which way things are going, in the words of the specification. */
export function verdict(now: { absorbed: number; emitted: number }): string {
  const off = (now.absorbed - now.emitted) / Math.max(1, now.absorbed, now.emitted);
  if (Math.abs(off) < 0.004) return 'absorbs as fast as it emits: steady';
  return off > 0 ? 'absorbs faster than it emits: warming' : 'emits faster than it absorbs: cooling';
}

export function planet(run: Balance, celsius: number, now: { absorbed: number; emitted: number }, glow: number, t: number): Layer[] {
  const { setup } = run;
  const out: Layer[] = [];
  const most = 420;
  const arriving = setup.light / 4;
  const caught = setup.air * glow;
  // ---- the ground, curved, and the air over it
  const curve = (h: number): Point[] => Array.from({ length: 41 }, (_, i): Point => [-14 + 0.7 * i, h - (0.011 * (i - 20) ** 2) / 2]);
  out.push(closed([...curve(3.2), [14, -7.5], [-14, -7.5]], `rgba(125,211,252,${(0.05 + 0.2 * setup.air).toFixed(3)})`, 'rgba(125,211,252,0.45)', 1.2));
  out.push(closed([...curve(-3.4), [14, -7.5], [-14, -7.5]], '#1d4ed8', '#93c5fd', 1.6));
  out.push({ ...closed([...curve(-3.4), [14, -7.5], [-14, -7.5]], warmth(celsius, -40, 50), 'rgba(0,0,0,0)', 0), alpha: 0.4 } as Layer);
  out.push(...ray([-11.5, 8.6], [-8.6, -3.7], now.absorbed, most, LIGHT, t, 0.9));
  out.push(...ray([-7.6, 1.2], [-4.6, 8.4], arriving - now.absorbed, most, '#fef9c3', t, 0.9));
  out.push(...ray([1.6, -3.3], [1.6, 1.1], glow, most, INFRARED, t, 2.2));
  out.push(...ray([4.6, 1.6], [4.6, 8.4], now.emitted, most, INFRARED, t, 2.2));
  out.push(...ray([8.2, 1.2], [8.2, -3.5], caught / 2, most, INFRARED, t, 2.2));
  const tag = (x: number, y: number, watts: number, what: string, colour: string): Layer => ({ ...words(x, y, `${watts.toFixed(0)} ${what}`, colour, 12), background: 'rgba(17,20,27,0.72)', keepIn: true }) as Layer;
  out.push(
    tag(-5.6, -1.6, now.absorbed, 'absorbed', LIGHT),
    tag(-2.7, 4.6, arriving - now.absorbed, 'reflected', '#fef9c3'),
    tag(-1.4, 0.6, glow, 'from the ground', '#fda4af'),
    tag(8, 5.2, now.emitted, 'out to space', '#fda4af'),
    tag(11.4, -1.2, caught / 2, 'back down', '#fda4af'),
  );
  out.push(text(0, -5.6, `${celsius.toFixed(1)} °C`, '#f8fafc', 18, true), text(0, -6.9, verdict(now), '#e2e8f0', 13, true), text(-12.8, -2.6, 'air', '#7dd3fc', 12));
  return out;
}
