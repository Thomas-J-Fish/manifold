/* Going round something under its gravity and nothing else.
 *
 * Kilometres, seconds and kilograms for real bodies. A path is worked out from the
 * force at each place, not from the equation of an ellipse, so a body sent off at
 * the wrong speed does whatever it would do.
 */

export interface Centre {
  id: 'earth' | 'sun';
  name: string;
  /** GM, km³/s². */
  pull: number;
  /** km. */
  radius: number;
  colour: string;
  /** Things that really go round it, and how far out. */
  known: { name: string; at: number }[];
}

export const AU = 149_597_871;

export const CENTRES: Centre[] = [
  {
    id: 'earth',
    name: 'the Earth',
    pull: 398_600,
    radius: 6371,
    colour: '#2563eb',
    known: [
      { name: 'the International Space Station', at: 6790 },
      { name: 'a navigation satellite', at: 26_560 },
      { name: 'a television satellite', at: 42_164 },
      { name: 'the Moon', at: 384_400 },
    ],
  },
  {
    id: 'sun',
    name: 'the Sun',
    pull: 1.327_124e11,
    radius: 695_700,
    colour: '#f59e0b',
    known: [
      { name: 'Mercury', at: 0.387 * AU },
      { name: 'Venus', at: 0.723 * AU },
      { name: 'the Earth', at: AU },
      { name: 'Mars', at: 1.524 * AU },
      { name: 'Jupiter', at: 5.203 * AU },
      { name: 'Saturn', at: 9.58 * AU },
      { name: 'Uranus', at: 19.2 * AU },
      { name: 'Neptune', at: 30.05 * AU },
    ],
  },
];

export const CENTRE_BY_ID = new Map(CENTRES.map((c) => [c.id, c]));

/** km/s for a circle this far from the middle, and seconds to go round it. */
export const circular = (c: Centre, r: number): number => Math.sqrt(c.pull / r);
export const period = (c: Centre, r: number): number => 2 * Math.PI * Math.sqrt(r ** 3 / c.pull);

export interface Orbit {
  /** In units of the starting distance. */
  x: Float64Array;
  y: Float64Array;
  /** In units of the speed of a circle at the starting distance. */
  vx: Float64Array;
  vy: Float64Array;
  /** Periods of that circle between one point and the next. */
  dt: number;
  end: 'round' | 'crash' | 'away';
}

const EACH = 400;

/**
 * Starts at the top going left to right, at so many times the speed a circle
 * would need, and follows it for so many of that circle's periods. The pull is
 * scaled so that the circle takes one unit of time.
 */
export function followOrbit(speed: number, periods: number, surface: number): Orbit {
  const n = Math.max(2, Math.round(periods * EACH) + 1);
  const out: Orbit = { x: new Float64Array(n), y: new Float64Array(n), vx: new Float64Array(n), vy: new Float64Array(n), dt: 1 / EACH, end: speed >= Math.SQRT2 ? 'away' : 'round' };
  const pull = 4 * Math.PI * Math.PI;
  let [x, y, vx, vy] = [0, 1, 2 * Math.PI * speed, 0];
  let stopped = false;
  const bend = (px: number, py: number): number => -pull / Math.hypot(px, py) ** 3;
  for (let i = 0; i < n; i++) {
    out.x[i] = x;
    out.y[i] = y;
    out.vx[i] = vx / (2 * Math.PI);
    out.vy[i] = vy / (2 * Math.PI);
    if (stopped) continue;
    let left = 1 / EACH;
    while (left > 1e-12) {
      const r = Math.hypot(x, y);
      if (r <= surface) {
        stopped = true;
        vx = 0;
        vy = 0;
        out.end = 'crash';
        break;
      }
      // Finer where it is fast, which is close in.
      const h = Math.min(left, 0.002 * r ** 1.5);
      let k = bend(x, y);
      vx += (k * x * h) / 2;
      vy += (k * y * h) / 2;
      x += vx * h;
      y += vy * h;
      k = bend(x, y);
      vx += (k * x * h) / 2;
      vy += (k * y * h) / 2;
      left -= h;
    }
  }
  return out;
}
