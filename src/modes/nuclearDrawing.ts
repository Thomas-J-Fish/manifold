/* Pictures for the atoms and nuclei mode. */

import type { Layer } from '../plot/scene';
import { spectral } from '../core/physics/colour';
import { MOST, type ChainRun } from '../core/physics/chain';
import { EMITTED, daughterOf, IONISE, jump, level, nucleusRadius, shells, symbolOf, URANIUM_SERIES, type Atom, type AtomSays, type Nuclide } from '../core/physics/nuclei';
import type { Path } from '../core/physics/rutherford';
import { ABSORBER_BY_ID, absorberAt, SOURCE_BY_KIND, stopsAt, type Bench } from '../core/physics/radiation';
import { arrow, closed, disc, headOn, line, words, type Point } from './drawing';
import { threeFigures } from './circuitUnits';

export const PROTON = '#ef4444';
export const NEUTRON = '#94a3b8';
export const ELECTRON = '#38bdf8';
export const GOLD = '#fbbf24';

const text = (x: number, y: number, what: string, colour: string, size: number, bold = false, align: CanvasTextAlign = 'center'): Layer => ({ type: 'text', x, y, text: what, colour, align, baseline: 'middle', size, bold });
const box = (x0: number, y0: number, x1: number, y1: number, fill: string, stroke = 'rgba(226,232,240,0.7)', width = 1.2): Layer => closed([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], fill, stroke, width);

/** Numbers that look random and are the same every time. */
const scatter = (i: number, k: number): number => {
  const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

/** Protons and neutrons in a heap, mixed up, the first ones in the middle. */
export function nucleus(x: number, y: number, protons: number, neutrons: number, size: number, plain = false): Layer[] {
  const n = protons + neutrons;
  const out: { d: number; layer: Layer }[] = [];
  // Shuffled, the same way every time. In step they would make a spiral.
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => scatter(a, 11) - scatter(b, 11));
  const isProton = new Uint8Array(n);
  for (let i = 0; i < protons; i++) isProton[order[i]] = 1;
  for (let i = 0; i < n; i++) {
    const proton = isProton[i] === 1;
    const r = size * 0.86 * Math.sqrt(i + (n < 4 ? 0.35 : 0));
    const a = i * 2.39996 + 0.6;
    const px = x + r * Math.cos(a);
    const py = y + r * Math.sin(a);
    out.push({ d: r, layer: disc(px, py, size * 0.92, proton ? PROTON : NEUTRON, 'rgba(15,23,42,0.9)', 1) });
    if (!plain && proton) out.push({ d: r - 1e-3, layer: text(px, py, '+', '#ffffff', 11, true) });
  }
  return out.sort((a, b) => b.d - a.d).map((o) => o.layer);
}

/** A nucleus as it is written: the big letters, and the two numbers stacked before them. */
export function written(x: number, y: number, a: string, z: string, symbol: string, colour: string, size = 40): Layer[] {
  // Sizes are in pixels and places are not, so the numbers end where the letters begin.
  const first: Layer = { ...text(x, y, symbol, colour, size, true, 'left') } as Layer;
  const out = [first, text(x - 0.12, y + 0.95, a, '#f8fafc', size * 0.5, true, 'right'), text(x - 0.12, y - 0.95, z, '#f8fafc', size * 0.5, true, 'right')];
  return out;
}

export function atom(a: Atom, says: AtomSays): Layer[] {
  const out: Layer[] = [];
  const rings = shells(a.electrons);
  const n = a.protons + a.neutrons;
  const size = Math.min(0.62, 2.9 / Math.sqrt(n));
  const first = 4.1;
  rings.forEach((count, i) => {
    const r = first + 1.55 * i;
    out.push({ ...disc(0, 0, r, 'rgba(0,0,0,0)', 'rgba(148,163,184,0.65)', 1.2) });
    for (let k = 0; k < count; k++) {
      // In pairs once there are more than four, as they are drawn in books.
      const spot = count > 4 && count <= 8 ? Math.floor(k % 4) * (Math.PI / 2) + (k < 4 ? -0.12 : 0.12) * (4.1 / r) * (count - 4 > k % 4 ? 1 : 0) : (k / count) * 2 * Math.PI;
      const angle = Math.PI / 2 - spot;
      out.push(disc(r * Math.cos(angle), r * Math.sin(angle), 0.3, ELECTRON, '#e0f2fe', 1.2));
    }
  });
  out.push(...nucleus(0, 0, a.protons, a.neutrons, size));
  out.push(...written(13.2, 3, String(says.mass), String(a.protons), says.written, '#f8fafc', 54));
  out.push(text(13.6, 6, 'mass number: protons + neutrons', '#94a3b8', 11.5), text(13.6, 0.2, 'atomic number: protons', '#94a3b8', 11.5));
  out.push(disc(10.6, -4.2, 0.42, PROTON, 'rgba(15,23,42,0.9)', 1), text(11.4, -4.2, 'proton, +1', '#e2e8f0', 12, false, 'left'));
  out.push(disc(10.6, -5.5, 0.42, NEUTRON, 'rgba(15,23,42,0.9)', 1), text(11.4, -5.5, 'neutron, 0', '#e2e8f0', 12, false, 'left'));
  out.push(disc(10.6, -6.8, 0.3, ELECTRON, '#e0f2fe', 1), text(11.4, -6.8, 'electron, −1', '#e2e8f0', 12, false, 'left'));
  return out;
}

// ------------------------------------------------------------------ levels

/** A short burst of waves, going to the right from `x`. */
function burst(x: number, y: number, wave: number, colour: string, t: number): Layer[] {
  const long = 4.2;
  const points = Array.from({ length: 121 }, (_, i): Point => {
    const s = (i / 120) * long;
    return [x - long + s, y + 0.65 * Math.sin((s / wave) * 2 * Math.PI - t * 9) * Math.sin((Math.PI * i) / 120) ** 0.8];
  });
  return [line(points, colour, 2.6), headOn(x + 0.25, y, 1, 0, 0.36, colour)];
}

export const RING = (n: number): number => 0.6 + 1.25 * n;
/** Seconds for one round of lifting and falling back. */
export const ROUND = 6;

export function levels(lower: number, upper: number, t: number): Layer[] {
  const out: Layer[] = [];
  const now = ((t % ROUND) + ROUND) % ROUND;
  const j = jump(lower, upper);
  const colour = j.wavelength < 380 ? '#c084fc' : j.wavelength > 750 ? '#f87171' : spectral(j.wavelength);
  const wave = Math.max(0.28, Math.min(1.6, (j.wavelength / 650) * 0.8));
  const [arrives, leaves] = [2, 4];
  const up = now >= arrives && now < leaves;
  const between = up ? Math.min(1, (now - arrives) / 0.18) : now >= leaves ? 1 - Math.min(1, (now - leaves) / 0.18) : 0;
  const cx = -5;
  for (let n = 1; n <= 6; n++) {
    const lit = n === lower || n === upper;
    out.push(disc(cx, 0, RING(n), 'rgba(0,0,0,0)', lit ? 'rgba(226,232,240,0.85)' : 'rgba(148,163,184,0.3)', lit ? 1.6 : 1));
    out.push(text(cx, RING(n) + 0.02, String(n), lit ? '#e2e8f0' : '#64748b', 10.5));
  }
  out.push(disc(cx, 0, 0.42, PROTON, '#fecaca'), text(cx, 0, '+', '#ffffff', 11, true));
  const r = RING(lower) + between * (RING(upper) - RING(lower));
  const angle = -0.55 + 0.35 * t;
  const [ex, ey] = [cx + r * Math.cos(angle), r * Math.sin(angle)];
  if (now < arrives) out.push(...burst(cx - 12 + (now / arrives) * (12 + (ex - cx) - 0.6), ey * (now / arrives) , wave, colour, t));
  if (now >= leaves) out.push(...burst(ex + 0.6 + (now - leaves) * 6.4, ey, wave, colour, t));
  out.push(disc(ex, ey, 0.42, ELECTRON, '#e0f2fe', 1.6));
  out.push(text(cx, -9.1, now < arrives ? 'radiation arrives' : up ? 'absorbed: the electron is further out' : 'emitted: the electron has fallen back', '#f8fafc', 14, true));

  // ---- the ladder, to scale
  const [x0, x1, low, high] = [6.6, 12.4, -7.6, 7.4];
  const y = (e: number) => low + ((e + IONISE) / IONISE) * (high - low);
  for (let n = 1; n <= 6; n++) {
    const lit = n === lower || n === upper;
    out.push(line([[x0, y(level(n))], [x1, y(level(n))]], lit ? '#f8fafc' : 'rgba(148,163,184,0.45)', lit ? 2.2 : 1.1));
    // The top ones crowd, so only those with room are named.
    if (n < 4 || lit) out.push(text(x1 + 0.25, y(level(n)) + (n === 4 && upper === 4 ? 0.1 : 0), `${n}`, lit ? '#f8fafc' : '#94a3b8', 11, lit, 'left'));
  }
  out.push(line([[x0, y(0)], [x1, y(0)]], 'rgba(148,163,184,0.6)', 1.2, true), text((x0 + x1) / 2, y(0) + 0.7, 'free: ionised', '#94a3b8', 11));
  const mid = (x0 + x1) / 2;
  const [from, to] = up || now < arrives ? [lower, upper] : [upper, lower];
  out.push(arrow(mid, y(level(from)), 0, y(level(to)) - y(level(from)), colour, 2.6, 9));
  out.push(disc(mid + 1.4, y(level(up ? upper : lower)), 0.32, ELECTRON, '#e0f2fe', 1.2));
  out.push(text(mid, low - 0.9, 'energy', '#cbd5e1', 12));
  return out;
}

// ------------------------------------------------------------------ alpha scattering

/** Where something is on its path at a time, or null when it has gone. */
function along(p: Path, t: number): Point | null {
  if (t <= 0 || t >= p.t[p.t.length - 1]) return null;
  let low = 0;
  let high = p.t.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (p.t[mid] <= t) low = mid;
    else high = mid;
  }
  const s = (t - p.t[low]) / (p.t[high] - p.t[low] || 1);
  return [p.x[low] + s * (p.x[high] - p.x[low]), p.y[low] + s * (p.y[high] - p.y[low])];
}

export function pastNucleus(paths: Path[], bright: Path, charge: number, pudding: boolean, t: number, reach: number): Layer[] {
  const out: Layer[] = [];
  const speed = 150;
  const gap = 700;
  if (pudding) out.push(box(-reach * 1.7, -reach * 1.5, reach * 1.7, reach * 1.5, 'rgba(248,113,113,0.16)', 'rgba(0,0,0,0)', 0));
  const draw = (p: Path, colour: string, width: number, size: number, k: number) => {
    out.push({ type: 'polyline', xs: p.x, ys: p.y, colour, width, alpha: width > 2 ? 0.95 : 0.34 });
    for (let i = 0; i < 2; i++) {
      const at = along(p, ((t * speed + k * 97 + i * gap) % (2 * gap)));
      if (at) out.push(disc(at[0], at[1], size, colour, 'rgba(15,23,42,0.9)', 1));
    }
  };
  paths.forEach((p, k) => draw(p, '#fca5a5', 1.4, 4.2, k));
  draw(bright, GOLD, 2.6, 5.4, 0);
  if (!pudding) {
    const mass = Math.round(charge * (charge > 20 ? 2.5 : 2));
    out.push(disc(0, 0, nucleusRadius(mass), PROTON, '#fee2e2', 1.4), text(0, -nucleusRadius(mass) - 13, `nucleus of ${symbolOf(charge)}, +${charge}`, '#fecaca', 12.5));
  } else out.push(text(0, -reach * 1.16, 'positive charge spread evenly through the whole atom, with electrons dotted about', '#fecaca', 12));
  return out;
}

export function foil(angles: Float32Array, rate: number, t: number): Layer[] {
  const out: Layer[] = [];
  const R = 8.6;
  // ---- the screen, all the way round but for a gap to shine in through
  out.push(line(Array.from({ length: 121 }, (_, i): Point => {
    const a = (-172 + (i / 120) * 344) * (Math.PI / 180);
    return [R * Math.cos(a), R * Math.sin(a)];
  }), '#4ade80', 5));
  out.push(text(0, R + 1.1, 'screen that glows where an alpha lands', '#86efac', 12));
  out.push(box(-13.6, -1.1, -11, 1.1, '#475569'), text(-12.3, -2, 'source', '#cbd5e1', 12), text(0.2, -3.6, 'gold foil', '#fde68a', 12));
  out.push(line([[0, -2.8], [0, 2.8]], GOLD, 3.5));
  const now = Math.floor(t * rate);
  const flight = { in: 0.55, out: 0.45 };
  const lasts = 2.4;
  const from = Math.max(0, now - Math.ceil((flight.in + flight.out + lasts) * rate));
  const every = Math.max(1, Math.round(rate / 26));
  for (let i = from; i < now; i++) {
    const wide = Math.abs(angles[i]) > 12;
    if (!wide && i % every) continue;
    const age = t - i / rate;
    const y0 = 0.5 * (scatter(i, 1) - 0.5);
    const a = (angles[i] * Math.PI) / 180;
    const end: Point = [R * Math.cos(a), y0 + R * Math.sin(a)];
    const colour = wide ? '#f87171' : '#fca5a5';
    if (age < flight.in) {
      const s = age / flight.in;
      out.push(disc(-11 + 11 * s, y0, 0.14, colour, colour, 0.5));
    } else if (age < flight.in + flight.out) {
      const s = (age - flight.in) / flight.out;
      out.push(disc(end[0] * s, y0 + (end[1] - y0) * s, wide ? 0.2 : 0.14, colour, colour, 0.5));
      if (wide) out.push({ ...line([[-11, y0], [0, y0], [end[0] * s, y0 + (end[1] - y0) * s]], '#f87171', 1.6), alpha: 0.8 } as Layer);
    } else {
      const left = 1 - (age - flight.in - flight.out) / lasts;
      if (wide && left > 0) out.push({ ...line([[-11, y0], [0, y0], end], '#f87171', 1.6), alpha: 0.7 * left } as Layer);
      const quick = wide ? left : 1 - (age - flight.in - flight.out) / 0.25;
      if (quick > 0) out.push({ ...disc(end[0], end[1], wide ? 0.42 : 0.22, '#ecfccb', '#ecfccb', 0.5), alpha: quick } as Layer);
    }
  }
  return out;
}

// ------------------------------------------------------------------ radiation

export function bench(b: Bench, t: number, count: number, background: boolean): Layer[] {
  const s = SOURCE_BY_KIND.get(b.kind)!;
  const a = ABSORBER_BY_ID.get(b.absorber)!;
  const out: Layer[] = [];
  const [x0, x1] = [3.2, 22];
  const scale = (x1 - x0) / b.distance;
  const at = (cm: number) => x0 + cm * scale;
  // ---- a ruler
  out.push(line([[x0, -4.6], [x1, -4.6]], 'rgba(203,213,225,0.7)', 1.4));
  const step = [0.5, 1, 2, 5, 10, 20].find((v) => b.distance / v <= 10) ?? 20;
  for (let cm = 0; cm <= b.distance + 1e-9; cm += step) out.push(line([[at(cm), -4.6], [at(cm), -4.95]], 'rgba(203,213,225,0.7)', 1.2), text(at(cm), -5.5, `${cm}`, '#94a3b8', 11));
  out.push(text((x0 + x1) / 2, -6.5, 'centimetres from the source', '#94a3b8', 11.5));
  // ---- the source in its holder, and the tube
  out.push(box(-1.2, -2.2, x0, 2.2, '#374151'), box(x0 - 1.5, -0.7, x0, 0.7, s.colour), text(1, 3, s.isotope, '#e2e8f0', 12.5, true), text(1, -3, `${s.name.toLowerCase()} source`, '#94a3b8', 11.5));
  out.push(box(x1, -1.9, x1 + 5.6, 1.9, '#cbd5e1'), line([[x1, -1.8], [x1, 1.8]], '#fde68a', 3), text(x1 + 2.8, 2.8, 'detector', '#cbd5e1', 12));
  out.push(box(x1 + 0.7, -0.95, x1 + 5, 0.95, '#0b1220'), text(x1 + 2.85, 0, String(count), '#4ade80', 15, true));
  // ---- what is in the way
  const slab = absorberAt(b);
  const thick = b.absorber === 'none' ? 0 : b.thickness / 10;
  if (thick) {
    const shown = Math.max(0.16, thick * scale);
    out.push({ ...box(at(slab), -3.6, Math.min(x1 - 0.1, at(slab) + shown), 3.6, a.colour, '#f8fafc', 1.4), alpha: 0.82 } as Layer);
    out.push({ ...text(Math.min(x1 - 2, at(slab) + shown / 2), 4.4, `${threeFigures(b.thickness)} mm of ${a.name.toLowerCase()}`, '#f8fafc', 12.5, true), keepIn: true } as Layer);
  }
  // ---- a few of them, each stopped where the sums stop it
  const each = 16;
  const flight = 1.5;
  for (let i = Math.max(0, Math.floor((t - flight - 0.6) * each)); i <= t * each; i++) {
    const age = t - i / each - 0.03 * scatter(i, 5);
    if (age < 0) continue;
    const y = 1.7 * (scatter(i, 1) * 2 - 1);
    const stop = stopsAt(b, scatter(i, 2));
    const far = Math.min(b.distance, stop);
    const travelled = (age / flight) * b.distance;
    const x = at(Math.min(far, travelled));
    if (travelled < far) {
      if (b.kind === 'gamma') {
        const points = Array.from({ length: 25 }, (_, k): Point => [x - 1.6 + (k / 24) * 1.6, y + 0.26 * Math.sin((k / 24) * 6 * Math.PI)]);
        out.push(line(points.filter((p) => p[0] >= x0), s.colour, 1.8));
      } else {
        out.push(line([[Math.max(x0, x - 1.5), y], [x, y]], s.colour, b.kind === 'alpha' ? 2.6 : 1.2));
        out.push(disc(x, y, b.kind === 'alpha' ? 0.34 : 0.17, s.colour, 'rgba(15,23,42,0.8)', 0.8));
      }
    } else {
      const after = (travelled - far) / b.distance;
      if (after < 0.16) out.push({ ...disc(at(far), y, 0.25 + 1.6 * after, 'rgba(0,0,0,0)', stop === Infinity ? '#fde68a' : s.colour, 2), alpha: 1 - after / 0.16 } as Layer);
    }
  }
  if (background) out.push(text(x1 + 2.8, -2.8, 'and some background', '#94a3b8', 10.5));
  return out;
}

// ------------------------------------------------------------------ decay

export function grid(times: Float64Array, t: number): Layer[] {
  const n = times.length;
  const across = Math.ceil(Math.sqrt(n * 1.15));
  const size = 20 / across;
  const rows = Math.ceil(n / across);
  const whole: Point[] = [];
  const gone: Point[] = [];
  const out: Layer[] = [];
  for (let i = 0; i < n; i++) {
    const p: Point = [((i % across) + 0.5) * size, (rows - Math.floor(i / across) - 0.5) * size];
    (times[i] > t ? whole : gone).push(p);
    const since = t - times[i];
    if (since >= 0 && since < 0.35) out.push({ ...disc(p[0], p[1], size * (0.5 + 1.6 * since), 'rgba(0,0,0,0)', '#fef08a', 2), alpha: 1 - since / 0.35 } as Layer);
  }
  const balls = (points: Point[], fill: string, stroke: string): Layer[] => points.map((p) => ({ ...disc(p[0], p[1], 0.41 * size, fill, stroke, n > 300 ? 0.6 : 1) }) as Layer);
  return [...balls(gone, '#273244', 'rgba(100,116,139,0.6)'), ...balls(whole, GOLD, '#fef3c7'), ...out];
}

// ------------------------------------------------------------------ equations

export function equation(n: Nuclide, hidden: boolean, t: number): Layer[] {
  const out: Layer[] = [];
  const bit = EMITTED[n.decays];
  const child = daughterOf(n);
  // ---- the picture: whole for a second, then the particle leaves
  const gone = Math.max(0, t - 1.2);
  const kick = Math.min(1, gone * 3);
  const size = Math.min(0.42, 2.6 / Math.sqrt(n.a));
  const [cx, cy] = [-4.5, 4.4];
  const back = n.decays === 'alpha' ? gone * 0.12 : 0;
  out.push(...nucleus(cx - back, cy, gone ? child.z : n.z, gone ? child.a - child.z : n.a - n.z, size, true));
  const x = cx + 2.9 + gone * (n.decays === 'alpha' ? 2.2 : 4.4);
  if (gone && x < 15) {
    if (n.decays === 'alpha') out.push(...nucleus(x, cy, 2, 2, Math.max(0.28, size), true));
    else if (n.decays === 'beta') out.push(disc(x, cy, 0.26, ELECTRON, '#e0f2fe', 1.4));
    else if (n.decays === 'neutron') out.push(disc(x, cy, 0.4, NEUTRON, '#f8fafc', 1.4));
    else out.push(line(Array.from({ length: 41 }, (_, k): Point => [x - 2.4 + k * 0.06, cy + 0.35 * Math.sin(k * 0.62)]), '#a3e635', 2.2));
    out.push(text(x, cy + 1.7, bit.name, '#cbd5e1', 12));
  }
  if (n.decays === 'beta' && gone > 0 && gone < 1.4) out.push({ ...disc(cx, cy, 1 + 1.6 * kick, 'rgba(0,0,0,0)', PROTON, 2), alpha: 1 - gone / 1.4 } as Layer);
  if (n.decays === 'beta') out.push(text(0, cy - 3.7, 'a neutron turns into a proton and an electron', '#cbd5e1', 12.5));

  // ---- the same thing in numbers
  const y = -1.9;
  out.push(...written(-8.6, y, String(n.a), String(n.z), symbolOf(n.z), GOLD), arrow(-5.2, y, 2.3, 0, '#cbd5e1', 2.4, 9));
  out.push(...written(-0.6, y, hidden ? '?' : String(child.a), hidden ? '?' : String(child.z), hidden ? '?' : symbolOf(child.z), '#4ade80'), text(3.1, y, '+', '#f8fafc', 30, true));
  out.push(...written(6, y, String(bit.a), n.decays === 'beta' ? '−1' : String(bit.z), bit.symbol, n.decays === 'alpha' ? PROTON : n.decays === 'beta' ? ELECTRON : n.decays === 'gamma' ? '#a3e635' : NEUTRON));
  const shown = (v: number) => (hidden ? '?' : String(v));
  const signed = (v: number) => (v < 0 ? `− ${-v}` : `+ ${v}`);
  out.push(text(-0.5, -5.1, `mass numbers:  ${n.a} = ${shown(child.a)} + ${bit.a}`, '#e2e8f0', 15), text(-0.5, -6.5, `atomic numbers:  ${n.z} = ${shown(child.z)} ${signed(bit.z)}`, '#e2e8f0', 15));
  return out;
}

export function series(step: number): Layer[] {
  const out: Layer[] = [];
  const x = (z: number) => (z - 87) * 1.75;
  const y = (a: number) => (a - 222) * 0.46;
  for (let z = 81; z <= 93; z++) out.push(line([[x(z), y(204)], [x(z), y(240)]], 'rgba(148,163,184,0.12)', 1), text(x(z), y(204) - 0.8, `${z}`, '#94a3b8', 11));
  for (let a = 206; a <= 238; a += 4) out.push(line([[x(81), y(a)], [x(93), y(a)]], 'rgba(148,163,184,0.12)', 1), text(x(81) - 0.4, y(a), `${a}`, '#94a3b8', 11, false, 'right'));
  out.push(text(x(87), y(204) - 1.9, 'atomic number', '#cbd5e1', 12), text(x(81) + 0.4, y(240) + 0.7, 'mass number', '#cbd5e1', 12));
  URANIUM_SERIES.forEach((n, i) => {
    const next = URANIUM_SERIES[i + 1];
    if (next) {
      const done = i < step;
      const [dx, dy] = [x(next.z) - x(n.z), y(next.a) - y(n.a)];
      const long = Math.hypot(dx, dy);
      const trim = 0.62;
      out.push({ ...arrow(x(n.z) + (dx / long) * trim, y(n.a) + (dy / long) * trim, dx * (1 - (2 * trim) / long), dy * (1 - (2 * trim) / long), done ? (n.decays === 'alpha' ? '#f87171' : ELECTRON) : 'rgba(148,163,184,0.35)', done ? 2.4 : 1.4, 8) } as Layer);
    }
    const here = i === step;
    out.push(disc(x(n.z), y(n.a), here ? 0.6 : 0.46, here ? GOLD : i < step ? '#475569' : '#1e293b', here ? '#fef3c7' : 'rgba(148,163,184,0.7)', 1.2), text(x(n.z), y(n.a), symbolOf(n.z), here ? '#1c1917' : '#e2e8f0', 10.5, here));
  });
  out.push(text(x(84.2), y(236), 'alpha', '#f87171', 13, true), text(x(84.2), y(233), 'beta', ELECTRON, 13, true));
  return out;
}

// ------------------------------------------------------------------ chain reactions

export function pile(run: ChainRun, frame: number, rods: number): Layer[] {
  const f = run.frames[Math.min(frame, run.frames.length - 1)];
  const { fuel, radius, width, height } = run;
  const reactor = run.spec.pile === 'reactor';
  const out: Layer[] = [];
  const now = Math.min(frame, run.frames.length - 1) / 30;
  if (reactor) {
    out.push(box(-0.2, -0.2, width + 0.2, height + 0.2, 'rgba(56,189,248,0.12)', '#94a3b8', 3));
    for (const r of run.rods) out.push(box(r - 0.3, height * (1 - rods), r + 0.3, height + 3, '#334155', '#cbd5e1', 1.4));
    for (let i = 0; i < fuel.length; i += 2) out.push(disc(fuel[i], fuel[i + 1], radius, '#a16207', '#fde68a', 1.2));
    out.push(text(width / 2, height + 3.9, 'control rods', '#cbd5e1', 12), text(width / 2, -1.2, 'fuel rods, end on, in water', '#94a3b8', 12));
  } else {
    for (let i = 0; i < f.whole.length; i++) if (f.whole[i]) out.push(disc(fuel[2 * i], fuel[2 * i + 1], radius, GOLD, '#fef3c7', 1));
  }
  for (let k = f.splits - 1; k >= 0; k--) {
    const s = run.splits[k];
    const since = now - s.t;
    if (reactor && since > 0.35) break;
    if (!reactor) {
      // The two halves, flung apart, and there they stay.
      const far = 0.62 * Math.min(1, since * 4);
      for (const side of [1, -1]) out.push(disc(s.x + side * far * Math.cos(s.way), s.y + side * far * Math.sin(s.way), radius * 0.62, side > 0 ? '#7c3aed' : '#0e7490', 'rgba(226,232,240,0.5)', 0.8));
    }
    if (since < 0.35) out.push({ ...disc(s.x, s.y, radius * (1 + 5 * since), 'rgba(253,224,71,0.35)', '#fef08a', 2), alpha: 1 - since / 0.35 } as Layer);
  }
  const xs: number[] = [];
  const ys: number[] = [];
  for (let k = 0; k < f.neutrons.length; k += 4) {
    xs.push(f.neutrons[k]);
    ys.push(f.neutrons[k + 1]);
  }
  if (xs.length) out.push({ type: 'points', xs, ys, colour: '#f8fafc', radius: xs.length > 200 ? 2.2 : 3.2, stroke: '#475569' });
  if (xs.length >= MOST) out.push(words(width / 2, reactor ? height / 2 : -1.8, 'too many neutrons to draw', '#fecaca', 13, true));
  return out;
}
