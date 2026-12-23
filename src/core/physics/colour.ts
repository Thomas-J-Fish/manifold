/* Why things look the colour they do.
 *
 * Light is a list of strengths, one for every ten nanometres of the visible
 * spectrum. A filter multiplies the list by how much of each it lets through,
 * and a surface by how much of each it reflects; whatever is left is what
 * reaches the eye. Only then is it turned into a colour, by the standard
 * observer: how strongly each wavelength excites the three kinds of cone, as
 * measured in 1931 and fitted by Wyman, Sloan and Shirley (2013).
 *
 * So a red book under green light is black here because almost nothing in the
 * list survives, and not because a table says so.
 */

export const WAVELENGTHS = Array.from({ length: 33 }, (_, i) => 390 + i * 10);

export type Tint = 'white' | 'red' | 'green' | 'blue' | 'yellow' | 'cyan' | 'magenta' | 'black';

export const TINTS: { value: Tint; label: string }[] = [
  { value: 'white', label: 'White' },
  { value: 'red', label: 'Red' },
  { value: 'green', label: 'Green' },
  { value: 'blue', label: 'Blue' },
  { value: 'yellow', label: 'Yellow' },
  { value: 'cyan', label: 'Cyan' },
  { value: 'magenta', label: 'Magenta' },
  { value: 'black', label: 'Black' },
];

/** A band of the spectrum with edges about as sharp as a good theatre gel's. */
const band = (nm: number, from: number, to: number): number => 1 / (1 + Math.exp((from - nm) / 6)) / (1 + Math.exp((nm - to) / 6));

/** Share of each wavelength that something of this colour passes, or reflects. */
export function share(tint: Tint, nm: number): number {
  switch (tint) {
    case 'white':
      return 1;
    case 'black':
      return 0.02;
    case 'red':
      return band(nm, 600, 900);
    case 'green':
      return band(nm, 500, 575);
    case 'blue':
      return band(nm, 300, 490);
    case 'yellow':
      return band(nm, 505, 900);
    case 'cyan':
      return band(nm, 300, 575);
    default:
      return Math.min(1, band(nm, 300, 490) + band(nm, 600, 900));
  }
}

const lobe = (nm: number, centre: number, below: number, above: number): number => Math.exp(-0.5 * ((nm - centre) / (nm < centre ? below : above)) ** 2);

/** The 1931 standard observer. */
export function observer(nm: number): [number, number, number] {
  return [
    1.056 * lobe(nm, 599.8, 37.9, 31) + 0.362 * lobe(nm, 442, 16, 26.7) - 0.065 * lobe(nm, 501.1, 20.4, 26.2),
    0.821 * lobe(nm, 568.8, 46.9, 40.5) + 0.286 * lobe(nm, 530.9, 16.3, 31.1),
    1.217 * lobe(nm, 437, 11.8, 36) + 0.681 * lobe(nm, 459, 26, 13.8),
  ];
}

/** Red, green and blue light for a screen, in proportion to their brightness. */
function screenLight(light: number[]): [number, number, number] {
  let [x, y, z] = [0, 0, 0];
  light.forEach((strength, i) => {
    const o = observer(WAVELENGTHS[i]);
    x += strength * o[0];
    y += strength * o[1];
    z += strength * o[2];
  });
  return [3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.204 * y + 1.057 * z];
}

const PLAIN = screenLight(WAVELENGTHS.map(() => 1));
const gamma = (v: number): number => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** What a mixture looks like, as 0 to 1 for each of red, green and blue, with
 * the whole spectrum at full strength counting as white. */
export function appearance(light: number[]): [number, number, number] {
  const linear = screenLight(light).map((v, i) => Math.max(0, v / PLAIN[i]));
  // Purer than a screen can show: keep the colour and give up some brightness.
  const top = Math.max(1, ...linear);
  return linear.map((v) => gamma(v / top)) as [number, number, number];
}

export const css = ([r, g, b]: [number, number, number]): string => `rgb(${Math.round(255 * r)},${Math.round(255 * g)},${Math.round(255 * b)})`;

/** The everyday name of a colour. */
export function nameOf(rgb: [number, number, number]): string {
  const [r, g, b] = rgb;
  const most = Math.max(r, g, b);
  if (most < 0.3) return 'black';
  const on = [r, g, b].map((v) => v > 0.62 * most);
  const key = on.map((v) => (v ? 1 : 0)).join('');
  const names: Record<string, string> = { '111': most < 0.7 ? 'grey' : 'white', '100': 'red', '010': 'green', '001': 'blue', '110': 'yellow', '011': 'cyan', '101': 'magenta' };
  return names[key] ?? 'black';
}

export interface ColourPath {
  source: number[];
  /** After each filter in turn. */
  afterFirst: number[];
  afterSecond: number[];
  reflected: number[];
}

export function lightPath(source: Tint, first: Tint, second: Tint, surface: Tint): ColourPath {
  const from = WAVELENGTHS.map((nm) => share(source, nm));
  const afterFirst = from.map((v, i) => v * share(first, WAVELENGTHS[i]));
  const afterSecond = afterFirst.map((v, i) => v * share(second, WAVELENGTHS[i]));
  return { source: from, afterFirst, afterSecond, reflected: afterSecond.map((v, i) => v * share(surface, WAVELENGTHS[i])) };
}

/** Strength of a mixture near one wavelength. */
export const strengthAt = (light: number[], nm: number): number => light[Math.max(0, Math.min(light.length - 1, Math.round((nm - WAVELENGTHS[0]) / 10)))];

/** One wavelength's own colour, for drawing it. */
export function spectral(nm: number): string {
  // Purer than any screen can show, so the nearest that one can.
  const light = screenLight(WAVELENGTHS.map((w) => Math.max(0, 1 - Math.abs(w - nm) / 10))).map((v) => Math.max(0, v));
  const top = Math.max(...light) || 1;
  return css(light.map((v) => gamma(v / top)) as [number, number, number]);
}
