/* The handful of shapes that diagrams are made of, as layers for the plotter.
 * Coordinates are whatever the diagram is measured in. */

import type { Layer } from '../plot/scene';

export const EDGE = 'rgba(226,232,240,0.75)';
export const FAINT = 'rgba(203,213,225,0.9)';

export type Point = [number, number];

export const closed = (points: Point[], fill: string, stroke = EDGE, width = 1.2): Layer => ({
  type: 'polyline',
  xs: points.map((p) => p[0]),
  ys: points.map((p) => p[1]),
  colour: stroke,
  width,
  closed: true,
  fill,
});
export const line = (points: Point[], colour: string, width = 1.5, dashed = false): Layer => ({
  type: 'polyline',
  xs: points.map((p) => p[0]),
  ys: points.map((p) => p[1]),
  colour,
  width,
  ...(dashed ? { style: 'dashed' as const } : {}),
});
export const words = (x: number, y: number, text: string, colour = FAINT, size = 12, bold = false): Layer => ({
  type: 'text',
  x,
  y,
  text,
  colour,
  align: 'center',
  baseline: 'middle',
  size,
  bold,
});
export const disc = (x: number, y: number, r: number, fill: string, stroke = EDGE, width = 1.2): Layer =>
  closed(
    Array.from({ length: 40 }, (_, i) => [x + r * Math.cos((i / 20) * Math.PI), y + r * Math.sin((i / 20) * Math.PI)]),
    fill,
    stroke,
    width,
  );

/** An arrow from here, this far that way, with a filled head. */
export function arrow(x: number, y: number, dx: number, dy: number, colour: string, width = 2.4, head = 9): Layer {
  return { type: 'arrows', arrows: [{ x: x + dx / 2, y: y + dy / 2, dx, dy, speed: 1 }], colour, width, headSize: head };
}

/** A small arrowhead on a field line. */
export function headOn(x: number, y: number, ux: number, uy: number, size: number, colour: string): Layer {
  return closed(
    [
      [x + size * ux, y + size * uy],
      [x - size * ux - 0.75 * size * uy, y - size * uy + 0.75 * size * ux],
      [x - size * ux + 0.75 * size * uy, y - size * uy - 0.75 * size * ux],
    ],
    colour,
    colour,
    0.5,
  );
}
