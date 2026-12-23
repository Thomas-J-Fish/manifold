/* A filament lamp.
 *
 * A bulb is a tungsten wire hot enough to glow, and hot tungsten resists about
 * fourteen times as much as cold. That is the whole story of its curved
 * current–voltage graph, so the temperature is what is modelled here and the
 * curve is a consequence of it rather than something drawn to look right.
 *
 *   Resistance   R = R_hot (T/T_hot)^1.215
 *   Balance      C dT/dt = V²/R − radiated − conducted
 *
 * The power law is fitted to the published resistivity of tungsten, and is
 * within about 2% of it all the way from 300 K to 3000 K. The second line says
 * that whatever electrical power is not lost again warms the filament. It is
 * lost in two ways. Most is radiated, as T⁵ rather than T⁴ because tungsten
 * gets better at radiating roughly in proportion to its temperature. The rest,
 * 12% in an ordinary 100 W lamp, is conducted away through the gas and the
 * supports. The two are scaled so that the lamp sits at its working temperature
 * exactly when it is given its rated power.
 *
 * Nothing in that was fitted to a lamp's current–voltage graph. Once settled it
 * makes the current go as V^0.58, and the figures quoted for real lamps are
 * 0.55 to 0.6.
 *
 * Every lamp is given the same share of conduction and the same warm-up time.
 * Real ones differ, small ones most of all.
 */

/** Working temperature of a filament, in kelvin. */
export const FILAMENT_WORKING = 2700;
/** Where tungsten melts, in kelvin: a lamp driven past this has burnt out. */
export const FILAMENT_MELTS = 3695;
/** Seconds to reach working temperature at the rated power if nothing were
 * lost. A real lamp of a few watts takes about this long. */
const WARM_UP = 0.1;
const EXPONENT = 1.215;
const ROOM = 298;
const CONDUCTED = 0.12;

export interface Filament {
  /** Resistance at its working temperature, in ohms. */
  hot: number;
  /** Power at its working temperature, in watts. */
  rated: number;
}

export function filamentResistance(f: Filament, kelvin: number): number {
  return Math.max(1e-9, f.hot * Math.pow(Math.max(1, kelvin) / FILAMENT_WORKING, EXPONENT));
}

/** Light and infrared given off, as a share of what it gives off at its working
 * temperature: how brightly it glows. */
export function filamentGlow(kelvin: number, surroundings: number): number {
  return (kelvin ** 5 - surroundings ** 5) / (FILAMENT_WORKING ** 5 - surroundings ** 5);
}

/** Watts lost at this temperature, by radiation and conduction together. */
export function filamentLoses(f: Filament, kelvin: number, surroundings: number): number {
  const conducted = (kelvin - surroundings) / (FILAMENT_WORKING - surroundings);
  return f.rated * ((1 - CONDUCTED) * filamentGlow(kelvin, surroundings) + CONDUCTED * conducted);
}

/** The voltage printed on the glass: what gives it its rated power. */
export const filamentVoltage = (f: Filament): number => Math.sqrt(f.rated * f.hot);

/**
 * The temperature after `h` seconds with `voltage` across the lamp, having
 * started from `before`. An infinite `h` gives the temperature it settles at.
 *
 * One implicit step, solved exactly: what is gained, less what is lost at the
 * *new* temperature, is what warmed it. Written this way round it cannot
 * overshoot however long the step is, so a lamp left on for an hour can be
 * stepped a second at a time even though it warms up in a tenth of one. Every
 * term rises with temperature, so there is exactly one answer and a bracket
 * always closes on it.
 */
export function filamentTemperature(
  f: Filament,
  voltage: number,
  before: number,
  h: number,
  surroundings: number,
): number {
  const gain = Number.isFinite(h) ? heatCapacity(f) / Math.max(1e-15, h) : 0;
  const v2 = voltage * voltage;
  const excess = (t: number) => gain * (t - before) + filamentLoses(f, t, surroundings) - v2 / filamentResistance(f, t);

  let low = Math.min(before, surroundings);
  let high = Math.max(before, surroundings, FILAMENT_WORKING);
  if (excess(low) >= 0) return low;
  while (excess(high) < 0) high *= 1.5;

  // Newton, kept inside the bracket.
  let t = Math.min(high, Math.max(low, before));
  for (let i = 0; i < 80; i++) {
    const e = excess(t);
    if (e < 0) low = t;
    else high = t;
    const next = t - e / slope(f, voltage, t, gain, surroundings);
    const inside = next > low && next < high ? next : 0.5 * (low + high);
    if (Math.abs(inside - t) <= 1e-13 * t) return inside;
    t = inside;
  }
  return t;
}

/** How fast the current grows with voltage, allowing for the filament getting
 * hotter as it does: what Newton's method needs, in siemens. */
export function filamentSlope(f: Filament, voltage: number, kelvin: number, h: number, surroundings: number): number {
  const r = filamentResistance(f, kelvin);
  const gain = Number.isFinite(h) ? heatCapacity(f) / Math.max(1e-15, h) : 0;
  const rate = (2 * voltage) / r / slope(f, voltage, kelvin, gain, surroundings);
  return 1 / r - ((voltage * EXPONENT) / (r * kelvin)) * rate;
}

const heatCapacity = (f: Filament): number => (f.rated * WARM_UP) / (FILAMENT_WORKING - ROOM);

function slope(f: Filament, voltage: number, t: number, gain: number, surroundings: number): number {
  const radiating = ((1 - CONDUCTED) * 5 * t ** 4) / (FILAMENT_WORKING ** 5 - surroundings ** 5);
  const conducting = CONDUCTED / (FILAMENT_WORKING - surroundings);
  return gain + f.rated * (radiating + conducting) + (EXPONENT * voltage * voltage) / (filamentResistance(f, t) * t);
}
