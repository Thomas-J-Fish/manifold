/* Pictures for the moments, pressure and orbits mode. */

import type { Layer } from '../plot/scene';
import type { Block } from '../core/physics/fluids';
import { G as FIELD, jetSpeed, pressureAt, upthrustAt, weightOf } from '../core/physics/fluids';
import type { Centre, Orbit } from '../core/physics/orbit';
import { gearRadius, type Beam, type LeverKind } from '../core/physics/turning';
import { arrow, closed, disc, headOn, line, words, type Point } from './drawing';
import { threeFigures } from './circuitUnits';

export const RED = '#f87171';
export const GREEN = '#34d399';
export const AMBER = '#fbbf24';
export const BLUE = '#38bdf8';
const RIM = 'rgba(226,232,240,0.75)';

const rect = (x0: number, y0: number, x1: number, y1: number, fill: string, stroke = RIM, width = 1.2): Layer => closed([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], fill, stroke, width);
const tag = (x: number, y: number, what: string, colour: string, size = 12.5, bold = true): Layer => ({ ...words(x, y, what, colour, size, bold), background: 'rgba(17,20,27,0.7)', keepIn: true }) as Layer;

/** A distance, marked off between two places. */
function span(x0: number, x1: number, y: number, what: string, colour: string, k: number): Layer[] {
  const way = Math.sign(x1 - x0);
  if (Math.abs(x1 - x0) < 2.5 * k) return [];
  return [line([[x0, y], [x1, y]], colour, 1.4), headOn(x1 - way * 0.7 * k, y, way, 0, 0.7 * k, colour), headOn(x0 + way * 0.7 * k, y, -way, 0, 0.7 * k, colour), tag((x0 + x1) / 2, y - (Math.abs(x1 - x0) < 14 * k ? 3 * k : 0), what, colour, 12)];
}

// ------------------------------------------------------------------ the beam

export function beam(b: Beam, degrees: number): Layer[] {
  const out: Layer[] = [];
  const a = (degrees * Math.PI) / 180;
  // Clockwise is right side down.
  const on = (at: number, up = 0): Point => [at * Math.cos(a) + up * Math.sin(a), -at * Math.sin(a) + up * Math.cos(a)];
  out.push(line([[-62, -34], [62, -34]], 'rgba(148,163,184,0.7)', 2), closed([[0, -1.2], [-4, -34], [4, -34]], '#475569'));
  const [l, r] = [b.middle - b.half, b.middle + b.half];
  out.push(closed([on(l, -1.2), on(r, -1.2), on(r, 1.2), on(l, 1.2)], '#d6a867', '#fde68a', 1.4));
  for (let cm = Math.ceil(l / 10) * 10; cm <= r; cm += 10) out.push(line([on(cm, 1.2), on(cm, 0.2)], '#7c2d12', 1.2));
  out.push(disc(0, 0, 1, '#e2e8f0'));
  b.loads.forEach((h, i) => {
    if (!(h.force > 0)) return;
    const [x, y] = on(h.at, -1.2);
    const size = 3 * Math.cbrt(h.force);
    const colour = h.at < 0 ? BLUE : AMBER;
    const top = y - 5 - (i === 2 ? 9 : 0);
    out.push(line([[x, y], [x, top]], '#e2e8f0', 1.4), rect(x - size / 2, top - size, x + size / 2, top, '#64748b', '#e2e8f0'));
    out.push(arrow(x, top - size, 0, -(3 + 1.1 * h.force), colour, 3, 10), tag(x + (h.at < 0 ? -1 : 1) * (size / 2 + 6), top - size / 2, `${threeFigures(h.force)} N`, colour));
    const height = 6 + (i === 2 ? 5 : 0);
    if (h.at !== 0) out.push(...span(0, h.at * Math.cos(a), height, `${threeFigures(Math.abs(h.at))} cm`, colour, 1));
  });
  if (b.weight > 0) {
    const [x, y] = on(b.middle);
    out.push(disc(x, y, 0.9, '#f87171'), arrow(x, y, 0, -(3 + 1.1 * b.weight), RED, 3, 10), tag(x + 9, y - 8, `beam ${threeFigures(b.weight)} N`, RED));
  }
  // ---- which way each side turns it
  const curl = (from: number, to: number, r0: number, colour: string) => {
    const at = (d: number): Point => [r0 * Math.cos((d * Math.PI) / 180), 13 + 0.55 * r0 * Math.sin((d * Math.PI) / 180)];
    const points = Array.from({ length: 25 }, (_, i) => at(from + (i / 24) * (to - from)));
    const [p, q] = [points[23], points[24]];
    const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return [line(points, colour, 2.6), headOn(q[0], q[1], (q[0] - p[0]) / long, (q[1] - p[1]) / long, 1.3, colour)];
  };
  out.push(...curl(75, 160, 17, BLUE), tag(-20, 25, 'anticlockwise', BLUE), ...curl(105, 20, 17, AMBER), tag(20, 25, 'clockwise', AMBER));
  return out;
}

// ------------------------------------------------------------------ levers

export function lever(kind: LeverKind, load: number, loadAt: number, effort: number, effortAt: number, t: number): Layer[] {
  const out: Layer[] = [];
  // Never so far that the end of a crowbar goes into the ground.
  const most = kind === 'crowbar' ? Math.min(0.19, 0.1 + 8 / effortAt) : 0.19;
  const lift = most * ((1 - Math.cos((2 * Math.PI * t) / 6)) / 2);
  // A crowbar goes down on the side that is pushed; the others go up.
  const turn = kind === 'crowbar' ? lift : -lift;
  const pivot: Point = [0, kind === 'crowbar' ? 10 : kind === 'barrow' ? 14 : 30];
  const tilt = kind === 'crowbar' ? 0.1 : kind === 'barrow' ? 0.04 : 0.32;
  const on = (d: number, up = 0, a = -turn + tilt): Point => {
    return [pivot[0] + d * Math.cos(a) - up * Math.sin(a), pivot[1] + d * Math.sin(a) + up * Math.cos(a)];
  };
  const long = Math.max(loadAt, effortAt) + 6;
  const length = (f: number) => Math.max(9, Math.min(62, 9 + 53 * Math.sqrt(f / Math.max(load, effort))));
  out.push(line([[-100, 0], [178, 0]], 'rgba(148,163,184,0.7)', 2));
  const [ex, ey] = on(kind === 'crowbar' ? effortAt : effortAt);
  const [lx, ly] = on(kind === 'crowbar' ? -loadAt : loadAt);
  if (kind === 'crowbar') {
    out.push(closed([[0, 9], [-7, 0], [7, 0]], '#475569'), closed([on(-loadAt - 5, -1.6), on(effortAt + 5, -1.6), on(effortAt + 5, 1.6), on(-loadAt - 5, 1.6)], '#94a3b8', '#e2e8f0'));
    const shelf = on(-loadAt, 1.6, tilt)[1];
    out.push(rect(lx - 34, 0, lx - 9, shelf, '#44403c'), rect(lx - 32, ly + 1.6, lx + 6, ly + 32, '#78716c', '#e7e5e4'), tag(lx - 13, ly + 17, 'load', '#f5f5f4', 13));
  } else if (kind === 'barrow') {
    out.push(disc(0, 14, 13.5, '#334155', '#e2e8f0', 2.4), disc(0, 14, 2, '#e2e8f0'));
    out.push(closed([on(0, -1.6), on(long, -1.6), on(long, 1.6), on(0, 1.6)], '#a16207', '#fde68a'));
    out.push(closed([on(loadAt - 24, 2), on(loadAt + 20, 2), on(loadAt + 30, 28), on(loadAt - 34, 28)], '#4d7c0f', '#d9f99d'), tag(...on(loadAt - 2, 15), 'load', '#f7fee7', 13));
  } else {
    out.push(closed([on(-10, -1.4), on(long, -0.5), on(long, 0.5), on(-10, 1.4)], '#a16207', '#fde68a'), disc(pivot[0], pivot[1], 3.6, '#f0b99a', '#fecaca'));
    out.push(line([[lx, ly], [lx, ly - 18]], '#e2e8f0', 1.3), closed([[lx - 7, ly - 24], [lx, ly - 18], [lx + 7, ly - 24], [lx, ly - 30]], '#0ea5e9', '#e0f2fe'));
  }
  out.push(disc(...pivot, 1.6, '#f8fafc'), tag(pivot[0], kind === 'rod' ? pivot[1] - 9 : -7, 'pivot', '#e2e8f0', 12.5));
  // ---- the two forces, to the same scale
  const down = arrow(lx, kind === 'rod' ? ly - 18 : ly + (kind === 'crowbar' ? 0 : 2), 0, -length(load) * (kind === 'rod' ? 1 : 0.8), RED, 4, 12);
  out.push(down, tag(lx + (kind === 'crowbar' ? -24 : 24), ly - (kind === 'rod' ? 30 : kind === 'crowbar' ? 34 : 12), `${threeFigures(load)} N`, RED, 14));
  const push = length(effort);
  if (kind === 'crowbar') out.push(arrow(ex, ey + push + 3, 0, -push, GREEN, 4, 12), tag(ex, ey + push + 10, `effort ${threeFigures(effort)} N`, GREEN, 14));
  else out.push(arrow(ex, ey + 2, 0, push, GREEN, 4, 12), tag(ex + (kind === 'rod' ? -14 : 0), ey + push + 10, `effort ${threeFigures(effort)} N`, GREEN, 14));
  // ---- the two distances
  const low = -20;
  out.push(...span(0, kind === 'crowbar' ? -loadAt : loadAt, low, `${threeFigures(loadAt)} cm`, RED, 2.4), ...span(0, effortAt, kind === 'crowbar' ? low : low - 15, `${threeFigures(effortAt)} cm`, GREEN, 2.4));
  return out;
}

// ------------------------------------------------------------------ gears

function wheel(x: number, y: number, teeth: number, angle: number, colour: string): Layer[] {
  const r = gearRadius(teeth);
  const tall = 0.13;
  const points: Point[] = [];
  const pitch = (2 * Math.PI) / teeth;
  for (let k = 0; k < teeth; k++) {
    const a = angle + k * pitch;
    // A flat top, sloping sides, and a gap as wide as the tooth.
    for (const [f, h] of [[-0.31, -1], [-0.15, 1], [0.15, 1], [0.31, -1]]) points.push([x + (r + h * tall) * Math.cos(a + f * pitch), y + (r + h * tall) * Math.sin(a + f * pitch)]);
  }
  const out = [closed(points, colour, 'rgba(241,245,249,0.85)', 1.2), disc(x, y, Math.min(0.32, r * 0.3), '#0f172a', '#f1f5f9', 1.4)];
  // A spot of paint, to count turns by.
  out.push(disc(x + (r - 0.4) * Math.cos(angle), y + (r - 0.4) * Math.sin(angle), 0.13, '#fef08a', '#713f12', 1));
  return out;
}

export function gearing(teeth: number[], speeds: number[], given: number[], t: number): Layer[] {
  const out: Layer[] = [];
  const colours = ['#0369a1', '#475569', '#b45309'];
  const sizes = teeth.map(gearRadius);
  const wide = 2 * sizes.reduce((a, b) => a + b, 0);
  const k = 1;
  let x = -wide / 2 + sizes[0];
  let angle = -2 * Math.PI * speeds[0] * t;
  teeth.forEach((n, i) => {
    if (i) {
      x += sizes[i - 1] + sizes[i];
      angle = Math.PI - (angle * teeth[i - 1] + Math.PI) / n;
    }
    const r = sizes[i];
    out.push(...wheel(x, 0, n, angle, teeth.length === 2 && i === 1 ? colours[2] : colours[i]));
    // ---- which way it goes
    const way = Math.sign(-speeds[i]) || 0;
    if (way) {
      const at = (a: number): Point => [x + (r + 0.42) * k * Math.cos(a), (r + 0.42) * Math.sin(a)];
      const arc = Array.from({ length: 21 }, (_, j) => at(Math.PI / 2 - way * 0.55 + way * (j / 20) * 1.1));
      const [p, q] = [arc[19], arc[20]];
      const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
      out.push(line(arc, AMBER, 2.4), headOn(q[0], q[1], (q[0] - p[0]) / long, (q[1] - p[1]) / long, 0.16, AMBER));
    }
    out.push(tag(x, -r - 0.55, `${n} teeth`, '#e2e8f0', 13), tag(x, -r - 1.05, `${threeFigures(Math.abs(speeds[i]))} turns/s`, AMBER, 12), tag(x, -r - 1.5, `${threeFigures(given[i])} N m`, GREEN, 12));
  });
  return out;
}

// ------------------------------------------------------------------ a tank

export function tank(depth: number, density: number, colour: string, field: number, holes: boolean, t: number, reading: string): Layer[] {
  const out: Layer[] = [];
  const [w, h] = [1.7, 2];
  const most = pressureAt(h, density) * (field / FIELD);
  const size = (d: number) => 0.42 * ((pressureAt(d, density) * (field / FIELD)) / most);
  out.push({ ...rect(0, 0, w, h, colour, 'rgba(0,0,0,0)', 0), alpha: 0.42 } as Layer);
  out.push(line([[0, h + 0.18], [0, 0], [w, 0], [w, h + 0.18]], '#e2e8f0', 3), line([[0, h], [w, h]], '#e0f2fe', 1.6));
  out.push(rect(0.1, -1, 0.3, -0.03, '#57534e'), rect(w - 0.3, -1, w - 0.1, -0.03, '#57534e'), line([[-0.6, -1], [5.2, -1]], 'rgba(148,163,184,0.7)', 2));
  // ---- how hard it pushes on the side, at every quarter of a metre
  for (let d = 0.25; d <= h; d += 0.25) out.push(arrow(0, h - d, -size(d), 0, AMBER, 2.4, 8));
  for (let d = 0; d <= h; d += 0.5) out.push(line([[w - 0.08, h - d], [w, h - d]], '#e2e8f0', 1.4), words(w - 0.2, h - d + (d === 0 ? -0.07 : d === h ? 0.07 : 0), `${d}`, '#e2e8f0', 10.5));
  out.push(words(w - 0.44, h + 0.13, 'metres down', '#cbd5e1', 10.5));
  // ---- the gauge, pushed on from every side alike
  const [gx, gy] = [0.72, h - depth];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 2 * Math.PI;
    const far = 0.1 + size(depth) * 0.62;
    if (gy + far * Math.sin(a) < 0 || size(depth) < 0.01) continue;
    out.push(arrow(gx + far * Math.cos(a), gy + far * Math.sin(a), -(far - 0.09) * Math.cos(a), -(far - 0.09) * Math.sin(a), '#f8fafc', 2, 7));
  }
  out.push(disc(gx, gy, 0.075, '#0f172a', '#f8fafc', 2), tag(gx, gy + 0.17 + size(depth) * 0.62, reading, '#4ade80', 13.5));
  // ---- jets, each falling as anything thrown sideways falls
  if (holes) {
    for (const d of [0.5, 1, 1.5]) {
      const speed = jetSpeed(d);
      const fall = Math.sqrt((2 * (h - d + 1)) / FIELD);
      const at = (s: number): Point => [w + speed * s, h - d - (FIELD * s * s) / 2];
      out.push({ ...line(Array.from({ length: 41 }, (_, i) => at((i / 40) * fall)), colour, 4), alpha: 0.5 } as Layer);
      for (let i = 0; i < 9; i++) out.push(disc(...at((((t * 0.35 + i / 9) % 1) + 0) * fall), 0.032, '#e0f2fe', '#e0f2fe', 0.5));
      out.push(tag(w + 0.55, h - d + 0.13, `${threeFigures(speed * Math.sqrt(field / FIELD))} m/s`, '#e0f2fe', 11, false));
    }
  }
  return out;
}

// ------------------------------------------------------------------ floating

export function floating(b: Block, bottom: number, colour: string, liquid: string, hollow: number): Layer[] {
  const out: Layer[] = [];
  const deep = b.deep * 100;
  const side = b.side * 100;
  const base = -bottom * 100;
  out.push({ ...rect(-62, -deep, 62, 0, liquid, 'rgba(0,0,0,0)', 0), alpha: 0.38 } as Layer, line([[-62, 9], [-62, -deep], [62, -deep], [62, 9]], '#e2e8f0', 3), line([[-62, 0], [62, 0]], '#e0f2fe', 1.6));
  out.push(rect(-side / 2, base, side / 2, base + side, colour, '#f8fafc', 1.8));
  if (hollow > 0) {
    // As much of it empty as it says, from the middle outwards.
    const inner = side * Math.cbrt(hollow);
    out.push(rect(-inner / 2, base + (side - inner) / 2, inner / 2, base + (side + inner) / 2, '#0b1220', 'rgba(226,232,240,0.5)', 1));
  }
  // ---- the liquid's push on every face that is wet
  const most = pressureAt(b.deep, b.liquid);
  const push = (d: number) => 20 * (pressureAt(d, b.liquid) / most);
  const under = bottom;
  const over = bottom - b.side;
  for (const f of [-0.33, 0, 0.33]) {
    if (push(under) > 0.8) out.push(arrow(f * side, base - push(under), 0, push(under), '#e0f2fe', 1.8, 7));
    if (over > 0 && push(over) > 0.8) out.push(arrow(f * side, base + side + push(over), 0, -push(over), '#e0f2fe', 1.8, 7));
  }
  for (const f of [0.2, 0.5, 0.8]) {
    const d = under - f * b.side;
    if (d <= 0 || push(d) < 0.8) continue;
    for (const s of [-1, 1]) out.push(arrow(s * (side / 2 + push(d)), base + f * side, -s * push(d), 0, 'rgba(224,242,254,0.55)', 1.5, 6));
  }
  // ---- the two forces, to one scale, side by side beyond the block
  const [w, u] = [weightOf(b), upthrustAt(b, bottom)];
  const biggest = Math.max(w, b.side ** 3 * b.liquid * FIELD);
  const mid = Math.max(-deep + 46, base + side / 2);
  const x = side / 2 + 30;
  out.push(arrow(-x, mid, 0, (-42 * w) / biggest, RED, 4.5, 13), tag(-x, mid + 5, `weight ${threeFigures(w)} N`, RED, 13));
  if (u > 0.005 * biggest) out.push(arrow(x, mid, 0, (42 * u) / biggest, GREEN, 4.5, 13));
  out.push(tag(x, mid - 5, `upthrust ${threeFigures(u)} N`, GREEN, 13));
  return out;
}

// ------------------------------------------------------------------ orbits

export function orbiting(c: Centre, path: Orbit, laps: number, surface: number, name: string): Layer[] {
  const out: Layer[] = [];
  const n = path.x.length;
  let far = 1;
  for (let i = 0; i < n; i++) far = Math.max(far, Math.hypot(path.x[i], path.y[i]));
  const k = 1 / Math.min(6, Math.max(1.12, far * 1.08));
  const at = Math.min(n - 1, Math.round(laps / path.dt));
  const place = (i: number): Point => [k * path.x[i], k * path.y[i]];
  const size = Math.max(0.022, k * surface);
  // ---- the circle it would need, and the way it goes
  out.push({ ...line(Array.from({ length: 121 }, (_, i): Point => [k * Math.cos((i / 60) * Math.PI), k * Math.sin((i / 60) * Math.PI)]), 'rgba(148,163,184,0.55)', 1.2, true) } as Layer);
  const trail: Point[] = [];
  for (let i = 0; i <= at; i += 2) trail.push(place(i));
  trail.push(place(at));
  out.push(line(trail, BLUE, 2.2), disc(0, 0, size, c.colour, '#f8fafc', 1.4), words(0, -size - 0.07, c.name.replace(/^the /, ''), '#e2e8f0', 13, true));
  const [x, y] = place(at);
  const r = Math.hypot(path.x[at], path.y[at]);
  const speed = Math.hypot(path.vx[at], path.vy[at]);
  out.push(disc(x, y, 0.03, '#f8fafc', BLUE, 2));
  if (speed > 0) {
    // Gravity points at the middle, always; it is stronger closer in.
    const pull = Math.max(0.07, Math.min(0.6, 0.3 / (r * r)));
    out.push(arrow(x, y, (-path.x[at] / r) * pull, (-path.y[at] / r) * pull, RED, 3.4, 11), arrow(x, y, path.vx[at] * 0.34, path.vy[at] * 0.34, GREEN, 3.4, 11));
  }
  // The name goes behind it and outwards, out of the way of both arrows and of the thing itself.
  const half = 0.016 * name.length;
  const back: Point = [path.x[at] / r - (speed > 0 ? path.vx[at] / speed : 0), path.y[at] / r - (speed > 0 ? path.vy[at] / speed : 0)];
  const long = Math.max(1e-9, Math.hypot(...back));
  const clear = 1.46 - half;
  // At the edge of the picture there is no room beside it, so there it moves up or down instead.
  const beside = x + (back[0] / long) * (half + 0.08);
  const tagX = Math.max(-clear, Math.min(clear, beside));
  out.push(tag(tagX, y + (back[1] / long) * 0.11 + Math.sign(back[1]) * Math.min(0.09, Math.abs(beside - tagX)), name, '#e2e8f0', 12.5));
  out.push(words(-1.16, -1.08, 'gravity', RED, 13, true), words(-1.16, -1.18, 'velocity', GREEN, 13, true));
  return out;
}
