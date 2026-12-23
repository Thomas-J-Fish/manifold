/* Atoms and nuclei: what they are made of, which of them exist, how they decay,
 * and what an electron takes in or gives out when it changes level. */

import { ELEMENTS } from '../chemistry/elements';

/** Share of each stable (or all but stable) isotope found on Earth, in per cent. */
export const ISOTOPES: Record<number, [number, number][]> = {
  1: [[1, 99.99], [2, 0.01]],
  2: [[4, 100]],
  3: [[6, 7.6], [7, 92.4]],
  4: [[9, 100]],
  5: [[10, 19.9], [11, 80.1]],
  6: [[12, 98.9], [13, 1.1]],
  7: [[14, 99.6], [15, 0.4]],
  8: [[16, 99.76], [17, 0.04], [18, 0.2]],
  9: [[19, 100]],
  10: [[20, 90.5], [21, 0.3], [22, 9.2]],
  11: [[23, 100]],
  12: [[24, 79], [25, 10], [26, 11]],
  13: [[27, 100]],
  14: [[28, 92.2], [29, 4.7], [30, 3.1]],
  15: [[31, 100]],
  16: [[32, 94.99], [33, 0.75], [34, 4.25], [36, 0.01]],
  17: [[35, 75.8], [37, 24.2]],
  18: [[36, 0.33], [38, 0.06], [40, 99.61]],
  19: [[39, 93.3], [40, 0.01], [41, 6.7]],
  20: [[40, 96.94], [42, 0.65], [43, 0.14], [44, 2.09], [48, 0.18]],
};

const RAISED: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻' };
export const raised = (text: string): string => [...text].map((c) => RAISED[c] ?? c).join('');

export const symbolOf = (z: number): string => (z === 0 ? 'n' : (ELEMENTS[z - 1]?.symbol ?? '?'));
export const nameOf = (z: number): string => ELEMENTS[z - 1]?.name ?? 'no element';

export interface Atom {
  protons: number;
  neutrons: number;
  electrons: number;
}

export interface AtomSays {
  element: string;
  symbol: string;
  mass: number;
  charge: number;
  /** `Na⁺`, or just `Na`. */
  written: string;
  /** Per cent of the element that is this isotope; null when none of it lasts. */
  share: number | null;
}

export function describeAtom(a: Atom): AtomSays {
  const charge = a.protons - a.electrons;
  const mass = a.protons + a.neutrons;
  const size = Math.abs(charge);
  return {
    element: nameOf(a.protons),
    symbol: symbolOf(a.protons),
    mass,
    charge,
    written: `${symbolOf(a.protons)}${charge ? raised(`${size > 1 ? size : ''}${charge > 0 ? '+' : '-'}`) : ''}`,
    share: ISOTOPES[a.protons]?.find(([m]) => m === mass)?.[1] ?? null,
  };
}

/** Electrons in each shell, for the first twenty elements: two, eight, eight, two. */
export function shells(electrons: number): number[] {
  const out: number[] = [];
  let left = electrons;
  for (const room of [2, 8, 8, 18]) {
    if (left <= 0) break;
    out.push(Math.min(room, left));
    left -= room;
  }
  return out;
}

/** Radius of a nucleus in femtometres. */
export const nucleusRadius = (mass: number): number => 1.2 * Math.cbrt(mass);

// ------------------------------------------------------------------ levels

/** eV to pull the electron off a hydrogen atom, and the product hc in eV nm. */
export const IONISE = 13.598;
export const HC = 1239.842;

/** Energy of a level of hydrogen, in eV below a free electron. */
export const level = (n: number): number => -IONISE / (n * n);

export function jump(from: number, to: number): { energy: number; wavelength: number; absorbs: boolean; kind: string } {
  const energy = Math.abs(level(to) - level(from));
  const wavelength = HC / energy;
  const kind = wavelength < 10 ? 'X-ray' : wavelength < 380 ? 'ultraviolet' : wavelength < 435 ? 'violet' : wavelength < 485 ? 'blue' : wavelength < 500 ? 'blue-green' : wavelength < 750 ? 'red' : 'infrared';
  return { energy, wavelength, absorbs: to > from, kind };
}

// ------------------------------------------------------------------ decay

export type DecayKind = 'alpha' | 'beta' | 'gamma' | 'neutron';

export interface Nuclide {
  id: string;
  z: number;
  a: number;
  decays: DecayKind;
  halfLife: string;
  /** Where it is met. */
  found: string;
}

export const NUCLIDES: Nuclide[] = [
  { id: 'U-238', z: 92, a: 238, decays: 'alpha', halfLife: '4.5 billion years', found: 'most of the uranium in rocks' },
  { id: 'Ra-226', z: 88, a: 226, decays: 'alpha', halfLife: '1600 years', found: 'the Curies’ glowing salts' },
  { id: 'Rn-222', z: 86, a: 222, decays: 'alpha', halfLife: '3.8 days', found: 'half the background radiation in a British home' },
  { id: 'Am-241', z: 95, a: 241, decays: 'alpha', halfLife: '432 years', found: 'smoke alarms' },
  { id: 'Po-210', z: 84, a: 210, decays: 'alpha', halfLife: '138 days', found: 'traces in tobacco' },
  { id: 'C-14', z: 6, a: 14, decays: 'beta', halfLife: '5700 years', found: 'everything that was ever alive' },
  { id: 'Sr-90', z: 38, a: 90, decays: 'beta', halfLife: '29 years', found: 'school beta sources, and fallout' },
  { id: 'I-131', z: 53, a: 131, decays: 'beta', halfLife: '8.0 days', found: 'treating the thyroid gland' },
  { id: 'Co-60', z: 27, a: 60, decays: 'beta', halfLife: '5.3 years', found: 'school gamma sources, and radiotherapy' },
  { id: 'H-3', z: 1, a: 3, decays: 'beta', halfLife: '12 years', found: 'glowing watch hands' },
  { id: 'Tc-99m', z: 43, a: 99, decays: 'gamma', halfLife: '6 hours', found: 'most medical tracers' },
  { id: 'He-5', z: 2, a: 5, decays: 'neutron', halfLife: '7 × 10⁻²² s', found: 'only in a laboratory, and not for long' },
];

export const NUCLIDE_BY_ID = new Map(NUCLIDES.map((n) => [n.id, n]));

/** What comes out, as mass number, charge and how it is written. */
export const EMITTED: Record<DecayKind, { a: number; z: number; symbol: string; name: string }> = {
  alpha: { a: 4, z: 2, symbol: 'He', name: 'alpha particle' },
  beta: { a: 0, z: -1, symbol: 'e', name: 'beta particle' },
  gamma: { a: 0, z: 0, symbol: 'γ', name: 'gamma ray' },
  neutron: { a: 1, z: 0, symbol: 'n', name: 'neutron' },
};

export const daughterOf = (n: Nuclide): { z: number; a: number } => ({ z: n.z - EMITTED[n.decays].z, a: n.a - EMITTED[n.decays].a });

/** The steps from uranium-238 down to lead-206, which is where it stops. */
export const URANIUM_SERIES: { z: number; a: number; decays: DecayKind | null; halfLife: string }[] = [
  { z: 92, a: 238, decays: 'alpha', halfLife: '4.5 billion years' },
  { z: 90, a: 234, decays: 'beta', halfLife: '24 days' },
  { z: 91, a: 234, decays: 'beta', halfLife: '6.7 hours' },
  { z: 92, a: 234, decays: 'alpha', halfLife: '245 000 years' },
  { z: 90, a: 230, decays: 'alpha', halfLife: '75 000 years' },
  { z: 88, a: 226, decays: 'alpha', halfLife: '1600 years' },
  { z: 86, a: 222, decays: 'alpha', halfLife: '3.8 days' },
  { z: 84, a: 218, decays: 'alpha', halfLife: '3.1 minutes' },
  { z: 82, a: 214, decays: 'beta', halfLife: '27 minutes' },
  { z: 83, a: 214, decays: 'beta', halfLife: '20 minutes' },
  { z: 84, a: 214, decays: 'alpha', halfLife: '0.16 ms' },
  { z: 82, a: 210, decays: 'beta', halfLife: '22 years' },
  { z: 83, a: 210, decays: 'beta', halfLife: '5.0 days' },
  { z: 84, a: 210, decays: 'alpha', halfLife: '138 days' },
  { z: 82, a: 206, decays: null, halfLife: 'stable' },
];

/**
 * The moment at which each of so many nuclei will decay. Nothing about a nucleus
 * says when: each has the same chance in every second, however long it has
 * already lasted, and that alone makes the halves.
 */
export function decayTimes(count: number, halfLife: number, random: () => number): Float64Array {
  return Float64Array.from({ length: count }, () => (-halfLife * Math.log(1 - random())) / Math.LN2);
}

export function stillThere(times: Float64Array, t: number): number {
  let n = 0;
  for (const at of times) if (at > t) n++;
  return n;
}
