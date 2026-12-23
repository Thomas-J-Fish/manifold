/* Pressure in a liquid, and what it does to something put in it. SI throughout. */

export const G = 9.8;
export const ATMOSPHERE = 101_000;

export type LiquidId = 'water' | 'sea' | 'oil' | 'syrup' | 'mercury';

export const LIQUIDS: { id: LiquidId; name: string; density: number; colour: string }[] = [
  { id: 'water', name: 'Water', density: 1000, colour: '#38bdf8' },
  { id: 'sea', name: 'Sea water', density: 1025, colour: '#0ea5a4' },
  { id: 'oil', name: 'Cooking oil', density: 920, colour: '#eab308' },
  { id: 'syrup', name: 'Syrup', density: 1400, colour: '#b45309' },
  { id: 'mercury', name: 'Mercury', density: 13_600, colour: '#a3adbd' },
];
export const LIQUID_BY_ID = new Map(LIQUIDS.map((l) => [l.id, l]));

export type SolidId = 'cork' | 'wood' | 'ice' | 'person' | 'plastic' | 'aluminium' | 'steel' | 'gold';

export const SOLIDS: { id: SolidId; name: string; density: number; colour: string }[] = [
  { id: 'cork', name: 'Cork', density: 240, colour: '#c08a57' },
  { id: 'wood', name: 'Wood', density: 650, colour: '#a16c3a' },
  { id: 'ice', name: 'Ice', density: 917, colour: '#dbeafe' },
  { id: 'person', name: 'A person', density: 985, colour: '#f0b99a' },
  { id: 'plastic', name: 'Hard plastic', density: 1200, colour: '#f472b6' },
  { id: 'aluminium', name: 'Aluminium', density: 2700, colour: '#cbd5e1' },
  { id: 'steel', name: 'Steel', density: 7800, colour: '#94a3b8' },
  { id: 'gold', name: 'Gold', density: 19_300, colour: '#fbbf24' },
];
export const SOLID_BY_ID = new Map(SOLIDS.map((s) => [s.id, s]));

/** Pascals from the liquid alone, this far down. */
export const pressureAt = (depth: number, density: number): number => Math.max(0, depth) * density * G;

/** How fast it comes out of a hole this far down, m/s: as fast as if it had fallen from the top. */
export const jetSpeed = (depth: number): number => Math.sqrt(2 * G * Math.max(0, depth));

export interface Block {
  /** Length of each side, m. */
  side: number;
  /** kg/m³, over its whole volume, any hollow included. */
  density: number;
  liquid: number;
  /** Depth of the liquid, m. */
  deep: number;
}

/** Newtons: its weight, and the push of the liquid when its underside is this far down. */
export const weightOf = (b: Block): number => b.side ** 3 * b.density * G;
export const upthrustAt = (b: Block, bottom: number): number => b.side * b.side * (pressureAt(bottom, b.liquid) - pressureAt(bottom - b.side, b.liquid));

/** How far down the underside comes to rest: afloat, or on the floor. */
export const restsAt = (b: Block): number => (b.density < b.liquid ? (b.side * b.density) / b.liquid : b.deep);

/**
 * Whether it has come to rest by this point of its path. Afloat, that takes a whole
 * swing of next to no movement: at the top and bottom of every bob it stops for a
 * moment, which is not the same thing.
 */
export function atRest(b: Block, path: Float64Array, at: number): boolean {
  if (at < 1) return false;
  const rests = restsAt(b);
  for (let i = Math.max(0, at - (b.density < b.liquid ? 80 : 20)); i <= at; i++) if (Math.abs(path[i] - rests) > 0.004) return false;
  return true;
}

/**
 * Lets go of it with its underside this far down, and follows it: that depth at
 * each hundredth of a second. It has to move liquid as well as itself, which
 * makes it slower to start; the drag goes up with the square of its speed, and the
 * ripples it makes carry the bobbing away.
 */
export function release(b: Block, from: number, seconds: number): Float64Array {
  const steps = Math.round(seconds * 100);
  const out = new Float64Array(steps + 1);
  const mass = b.side ** 3 * b.density;
  let depth = from;
  let speed = 0;
  const parts = 20;
  const h = 0.01 / parts;
  for (let i = 0; i <= steps; i++) {
    out[i] = depth;
    for (let k = 0; k < parts; k++) {
      const wet = Math.max(0, Math.min(1, depth / b.side));
      const moved = mass + 0.6 * wet * b.liquid * b.side ** 3;
      const drag = wet * b.liquid * b.side * b.side * speed * (0.55 * Math.abs(speed) + 0.9 * Math.sqrt(b.side));
      speed += ((weightOf(b) - upthrustAt(b, depth) - drag) / moved) * h;
      depth += speed * h;
      if (depth > b.deep) {
        depth = b.deep;
        speed = 0;
      }
    }
  }
  return out;
}
