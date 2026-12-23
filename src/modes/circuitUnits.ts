/* Writing down what a meter says. */

/** Everything a value needs to be written: its unit, and whether that unit
 * takes a k or an m in front. Nobody says 2.4 kilo-degrees. */
export interface Unit {
  unit: string;
  plain?: boolean;
}

/** A short, readable value string: 4.7 kΩ rather than 4700 Ω. */
export function engineering(value: number, unit: string): string {
  if (!Number.isFinite(value)) return `— ${unit}`;
  const abs = Math.abs(value);
  if (abs === 0) return `0 ${unit}`;
  const prefixes: [number, string][] = [
    [1e9, 'G'],
    [1e6, 'M'],
    [1e3, 'k'],
    [1, ''],
    [1e-3, 'm'],
    [1e-6, 'µ'],
    [1e-9, 'n'],
    [1e-12, 'p'],
  ];
  for (const [scale, prefix] of prefixes) {
    if (abs >= scale) {
      const scaled = value / scale;
      const text = Math.abs(scaled) >= 100 ? scaled.toFixed(0) : Math.abs(scaled) >= 10 ? scaled.toFixed(1) : scaled.toFixed(2);
      return `${text.replace(/\.0+$/, '')} ${prefix}${unit}`;
    }
  }
  return `${value.toExponential(1)} ${unit}`;
}

/** Three figures, and no more zeros than they need. */
export const threeFigures = (value: number): string =>
  Number.isFinite(value) ? Number(value.toPrecision(3)).toString().replace('-', '−') : '—';

/**
 * A column of readings, all to the same number of decimal places: as many as
 * the largest needs for three figures (but never more than three places), less
 * any noughts they all end in. That is how a meter left on one range gives them,
 * and how a table should be filled in.
 */
export function columnOfFigures(values: number[]): string[] {
  const real = values.filter(Number.isFinite);
  const largest = Math.max(0, ...real.map(Math.abs));
  let places = largest > 0 ? Math.min(3, Math.max(0, 2 - Math.floor(Math.log10(largest)))) : 0;
  const ends = (p: number) => real.every((v) => v.toFixed(p).endsWith('0'));
  while (places > 0 && ends(places)) places--;
  return values.map((v) => {
    if (!Number.isFinite(v)) return '—';
    const text = v.toFixed(places);
    return Number(text) === 0 ? text.replace('-', '') : text.replace('-', '−');
  });
}

export function written(value: number, u: Unit): string {
  if (!Number.isFinite(value)) return '—';
  // The last digits of a solve that came out at nothing.
  if (Math.abs(value) < 1e-11) return `0 ${u.unit}`.trim();
  if (!u.plain) {
    // Nobody reads 0.5 A off a meter as 500 mA.
    const text = Math.abs(value) >= 0.1 && Math.abs(value) < 1 ? `${threeFigures(value)} ${u.unit}` : engineering(value, u.unit);
    return text.replace('-', '−').trim();
  }
  const text = Math.abs(value) >= 1000 ? Math.round(value).toLocaleString('en-GB') : threeFigures(value);
  return `${text} ${u.unit}`;
}

/**
 * The unit for an axis whose largest value is this, and what to multiply by to
 * get there. Amps stay amps down to a tenth of one: a graph of a lamp's current
 * is easier read as 0.4 A than as 400 mA, and a graph of an LED's is not.
 */
export function axisUnit(largest: number, u: Unit): { unit: string; times: number } {
  if (u.plain || u.unit === '' || !(largest > 0)) return { unit: u.unit, times: 1 };
  if (largest >= 2e6) return { unit: `M${u.unit}`, times: 1e-6 };
  if (largest >= 2e3) return { unit: `k${u.unit}`, times: 1e-3 };
  if (largest >= 0.1) return { unit: u.unit, times: 1 };
  if (largest >= 1e-4) return { unit: `m${u.unit}`, times: 1e3 };
  if (largest >= 1e-7) return { unit: `µ${u.unit}`, times: 1e6 };
  return { unit: `n${u.unit}`, times: 1e9 };
}
