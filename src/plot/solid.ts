/* Solid things drawn on the flat plotter.
 *
 * The 3D scenes in this app are for shapes you fly round. A machine in a
 * textbook is a different sort of picture: a few boxes and wires seen from one
 * good place, with labels that stay readable and arrows that stay sharp, which
 * is what the 2D plotter does well. So this turns boxes, wires and arrows in
 * space into the plotter's own layers, furthest first.
 *
 * x is to the right, y is away from the reader and z is up. There is no
 * perspective: parallel edges stay parallel, and a length along an axis is the
 * same length wherever it is.
 */

import type { Layer } from './scene';

export type V3 = [number, number, number];

export interface Seen {
  /** Degrees round to the right, and degrees up. */
  yaw: number;
  pitch: number;
}

interface Piece {
  depth: number;
  layers: Layer[];
}

const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** `#rrggbb`, made darker. */
export function shade(colour: string, by: number): string {
  const n = parseInt(colour.slice(1), 16);
  const part = (shift: number) => Math.round(((n >> shift) & 255) * by);
  return `rgb(${part(16)},${part(8)},${part(0)})`;
}

export class Solid {
  private readonly pieces: Piece[] = [];
  private readonly over: Layer[] = [];
  private readonly cosYaw: number;
  private readonly sinYaw: number;
  private readonly cosPitch: number;
  private readonly sinPitch: number;

  constructor(
    seen: Seen,
    /** Where the middle of the model goes on the page. */
    private readonly cx = 0,
    private readonly cy = 0,
  ) {
    const yaw = (seen.yaw * Math.PI) / 180;
    const pitch = (seen.pitch * Math.PI) / 180;
    this.cosYaw = Math.cos(yaw);
    this.sinYaw = Math.sin(yaw);
    this.cosPitch = Math.cos(pitch);
    this.sinPitch = Math.sin(pitch);
  }

  /** Where a point falls on the page. */
  at([x, y, z]: V3): [number, number] {
    const across = x * this.cosYaw + y * this.sinYaw;
    const away = -x * this.sinYaw + y * this.cosYaw;
    return [this.cx + across, this.cy + z * this.cosPitch + away * this.sinPitch];
  }

  /** How far behind the page it is. */
  depth([x, y, z]: V3): number {
    const away = -x * this.sinYaw + y * this.cosYaw;
    return away * this.cosPitch - z * this.sinPitch;
  }

  private put(depth: number, ...layers: Layer[]): void {
    this.pieces.push({ depth, layers });
  }

  /** A flat face. Those turned away from the reader are left out if `oneSided`. */
  face(points: V3[], colour: string, oneSided = true, edge = 'rgba(15,18,26,0.55)', alpha = 1): void {
    const n = cross(minus(points[1], points[0]), minus(points[2], points[0]));
    const size = Math.hypot(...n) || 1;
    const facing = -this.depth([n[0] / size, n[1] / size, n[2] / size]);
    if (oneSided && facing <= 0) return;
    // Lit from over the reader's left shoulder.
    const light = Math.abs((n[0] * -0.35 + n[1] * -0.55 + n[2] * 0.76) / size);
    const flat = points.map((p) => this.at(p));
    this.put(points.reduce((s, p) => s + this.depth(p), 0) / points.length, {
      type: 'polyline',
      xs: flat.map((p) => p[0]),
      ys: flat.map((p) => p[1]),
      colour: edge,
      width: 1,
      closed: true,
      fill: shade(colour, 0.5 + 0.5 * light),
      alpha,
    });
  }

  /** A box from its middle, its half-sizes, and optionally a turn about x. */
  box(middle: V3, half: V3, colour: string, tilt = 0, alpha = 1): void {
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    const corner = (i: number, j: number, k: number): V3 => {
      const y = middle[1] + j * half[1];
      const z = middle[2] + k * half[2];
      return [middle[0] + i * half[0], y * c - z * s, y * s + z * c];
    };
    const faces: [number, number, number][][] = [
      [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]],
      [[1, 1, -1], [-1, 1, -1], [-1, 1, 1], [1, 1, 1]],
      [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]],
      [[-1, 1, -1], [-1, -1, -1], [-1, -1, 1], [-1, 1, 1]],
      [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]],
      [[-1, 1, -1], [1, 1, -1], [1, -1, -1], [-1, -1, -1]],
    ];
    for (const f of faces) this.face(f.map(([i, j, k]) => corner(i, j, k)), colour, true, undefined, alpha);
  }

  /** Part of a tube lying along y, between two angles, with its ends shown. */
  tube(y0: number, y1: number, radius: number, from: number, to: number, colour: string): void {
    const n = Math.max(4, Math.round(((to - from) / (2 * Math.PI)) * 28));
    const inner = radius * 0.62;
    const on = (a: number, r: number, y: number): V3 => [r * Math.cos(a), y, r * Math.sin(a)];
    for (let i = 0; i < n; i++) {
      const a = from + (i / n) * (to - from);
      const b = from + ((i + 1) / n) * (to - from);
      this.face([on(a, radius, y0), on(b, radius, y0), on(b, radius, y1), on(a, radius, y1)].reverse() as V3[], colour, true, 'rgba(0,0,0,0)');
      this.face([on(a, radius, y0), on(b, radius, y0), on(b, inner, y0), on(a, inner, y0)], colour, true, 'rgba(0,0,0,0)');
    }
  }

  /** A wire through these points, cut up so that it can pass behind things. */
  wire(points: V3[], colour: string, width: number, pieces = 6): void {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      for (let k = 0; k < pieces; k++) {
        const p = (s: number): V3 => [a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1]), a[2] + s * (b[2] - a[2])];
        // A hair's overlap, so that no gap shows between one and the next.
        const from = p(Math.max(0, (k - 0.03) / pieces));
        const to = p(Math.min(1, (k + 1.03) / pieces));
        const [x0, y0] = this.at(from);
        const [x1, y1] = this.at(to);
        this.put(this.depth(p((k + 0.5) / pieces)) - 0.02, { type: 'polyline', xs: [x0, x1], ys: [y0, y1], colour, width });
      }
    }
  }

  /** A small arrowhead lying on a wire, on top of it. */
  head(where: V3, way: V3, size: number, colour: string): void {
    const long = Math.hypot(...way) || 1;
    const [x, y] = this.at(where);
    const [x1, y1] = this.at([where[0] + way[0] / long, where[1] + way[1] / long, where[2] + way[2] / long]);
    const run = Math.hypot(x1 - x, y1 - y);
    // End on it would be a smudge.
    if (run < 0.25) return;
    const ux = (x1 - x) / run;
    const uy = (y1 - y) / run;
    this.put(this.depth(where) - 0.3, {
      type: 'polyline',
      xs: [x + size * ux, x - size * ux - size * uy * 0.9, x - size * ux + size * uy * 0.9],
      ys: [y + size * uy, y - size * uy + size * ux * 0.9, y - size * uy - size * ux * 0.9],
      colour,
      width: 0.5,
      closed: true,
      fill: colour,
    });
  }

  /** An arrow from a point, always drawn in front, with a label past its tip. */
  arrow(from: V3, way: V3, colour: string, label = '', width = 3): void {
    const [x0, y0] = this.at(from);
    const [x1, y1] = this.at([from[0] + way[0], from[1] + way[1], from[2] + way[2]]);
    const long = Math.hypot(x1 - x0, y1 - y0);
    if (long < 0.05) return;
    this.over.push({ type: 'arrows', arrows: [{ x: (x0 + x1) / 2, y: (y0 + y1) / 2, dx: x1 - x0, dy: y1 - y0, speed: 1 }], colour, width, headSize: 11 });
    if (label) this.note(x1 + (0.35 * (x1 - x0)) / long, y1 + (0.45 * (y1 - y0)) / long, label, colour, x1 - x0);
  }

  /** Faint arrows for a field, behind whatever is in front of them. */
  faint(from: V3, way: V3, colour: string): void {
    const [x0, y0] = this.at(from);
    const [x1, y1] = this.at([from[0] + way[0], from[1] + way[1], from[2] + way[2]]);
    this.put(this.depth(from), { type: 'arrows', arrows: [{ x: (x0 + x1) / 2, y: (y0 + y1) / 2, dx: x1 - x0, dy: y1 - y0, speed: 1 }], colour, width: 1.3, headSize: 7 });
  }

  /** Words on the page, in front of everything. */
  note(x: number, y: number, text: string, colour: string, lean = 0): void {
    this.over.push({
      type: 'text',
      x,
      y,
      text,
      colour,
      align: lean > 0.4 ? 'left' : lean < -0.4 ? 'right' : 'center',
      baseline: 'middle',
      size: 12,
      background: 'rgba(17,20,27,0.78)',
    });
  }

  /** Layers put in the model at one depth. */
  flat(where: V3, layers: Layer[]): void {
    this.put(this.depth(where), ...layers);
  }

  layers(): Layer[] {
    return [...this.pieces.sort((a, b) => b.depth - a.depth).flatMap((p) => p.layers), ...this.over];
  }
}
