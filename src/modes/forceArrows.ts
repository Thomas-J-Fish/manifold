/* Turning a list of forces into arrows someone can read.
 *
 * One scale for the whole run: an arrow twice as long is a force twice as big,
 * on every mass and at every moment, so drag can be watched growing until it
 * matches weight. The scale is a share of the view rather than so many metres
 * to the newton, because metres to the newton makes a lorry's arrows run off
 * the screen and a marble's disappear.
 */

import {
  FORCE_COLOURS,
  FORCE_NAMES,
  resultantOn,
  type BenchForce,
  type ForceKind,
} from '../core/physics/forces';
import type { ForceLayout, Viewport } from '../core/types';
import type { Layer, PlotScene } from '../plot/scene';
import { withAlpha } from '../plot/scene';

type LegendItem = NonNullable<PlotScene['legend']>[number];

const RESULTANT_COLOUR = '#ffffff';

/** A full-length arrow, as a share of the shorter side of the view. */
const FULL = 0.27;

export interface ArrowOptions {
  layout: ForceLayout;
  /** Newtons in a full-length arrow. */
  full: number;
  values: boolean;
  resultant: boolean;
  /** Velocity arrows are being drawn too, in the place nearest the mass. */
  velocities: boolean;
  /** Draw the halves of the pairs that act on fixed things. */
  pairs: boolean;
  /** Only this mass, or every mass when empty. */
  only: string;
  viewport: Viewport;
  /** Radius of a mass as drawn, by id. */
  radiusOf: (id: string) => number;
  /** What a surface, peg or fixed point is called. */
  nameOf: (id: string) => string;
}

/** The next tidy number up, on a ladder of close enough steps that the longest
 * arrow is never less than about two thirds of full length. */
export function tidyFull(largest: number): number {
  if (!(largest > 0)) return 1;
  const decade = 10 ** Math.floor(Math.log10(largest));
  for (const step of [1, 1.5, 2, 3, 4, 5, 6, 8, 10]) {
    if (step * decade >= largest * (1 - 1e-6)) return step * decade;
  }
  return 10 * decade;
}

/** Sizes to a sensible number of places for the scale they are drawn at, so a
 * changing force does not flicker between "9.8 N" and "9.84 N". */
export function newtons(size: number, full: number): string {
  const places = full >= 100 ? 0 : full >= 5 ? 1 : full >= 0.5 ? 2 : 3;
  const rounded = Number(size.toFixed(places));
  if (full >= 1e5) return `${Number((size / 1000).toFixed(full >= 1e6 ? 0 : 1)).toLocaleString('en-GB')} kN`;
  return `${rounded.toLocaleString('en-GB', { maximumFractionDigits: places })} N`;
}

interface Drawn {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  colour: string;
  width: number;
  alpha?: number;
}

function arrow(d: Drawn, head = 8): Layer {
  const dx = d.x1 - d.x0;
  const dy = d.y1 - d.y0;
  return {
    type: 'arrows',
    // The layer draws an arrow about its middle.
    arrows: [{ x: d.x0 + dx / 2, y: d.y0 + dy / 2, dx, dy, speed: 1 }],
    colour: d.colour,
    width: d.width,
    headSize: head,
    alpha: d.alpha,
  };
}

/** Which way it points, to the nearest few degrees: arrows that share a
 * direction have to be set side by side. */
const heading = (fx: number, fy: number): number => (Math.round((Math.atan2(fy, fx) * 180) / Math.PI / 12) + 30) % 30;

/** Is this force pressing its mass up against another one? */
const squeezed = (f: BenchForce, others: BenchForce[]): boolean =>
  others.some((g) => g.kind === 'contact' && f.fx * g.fx + f.fy * g.fy < -0.7 * f.size * g.size);

export function forceLayers(forces: BenchForce[], options: ArrowOptions): Layer[] {
  const { layout, full, values, resultant, only, viewport, radiusOf } = options;
  const side = Math.min(viewport.xMax - viewport.xMin, viewport.yMax - viewport.yMin);
  const metres = (FULL * side) / full; // per newton
  const gap = side * 0.02;
  const layers: Layer[] = [];
  const labels: Layer[] = [];

  const label = (text: string, x: number, y: number, ux: number, uy: number, colour: string, lean = 0) => {
    // Beyond the tip for anything mostly sideways, beside it for anything
    // mostly upright, where a label beyond the tip would sit on the next thing.
    const upright = Math.abs(uy) > 0.8;
    const toRight = upright ? lean >= 0 : ux > 0;
    labels.push({
      type: 'text',
      x: x + (upright ? (toRight ? gap : -gap) : ux * gap * 0.7),
      y: y + (upright ? -uy * gap * 0.6 : uy * gap * 0.7),
      text,
      colour,
      align: toRight ? 'left' : 'right',
      baseline: 'middle',
      size: 11,
      bold: true,
      background: 'rgba(11,13,18,0.72)',
      keepIn: true,
    });
  };
  const named = (f: BenchForce) => `${f.name ?? FORCE_NAMES[f.kind]} ${newtons(f.size, full)}`;

  const bodies = [...new Set(forces.filter((f) => !f.onFixed).map((f) => f.on))].filter((id) => !only || id === only);
  for (const id of bodies) {
    const mine = forces.filter((f) => f.on === id && !f.onFixed);
    const { x, y } = mine[0];
    const edge = radiusOf(id);

    // Where the resultant starts when the forces are drawn end to end.
    let chainX = x;
    let chainY = y;

    if (layout === 'chain') {
      /* End to end, beside the mass rather than on top of it. The order makes no
       * difference to where the last one finishes, which is rather the point of
       * drawing it. */
      const corners: [number, number][] = [[0, 0]];
      for (const f of mine) {
        const [px, py] = corners[corners.length - 1];
        corners.push([px + f.fx * metres, py + f.fy * metres]);
      }
      const left = Math.min(...corners.map((c) => c[0]));
      const right = Math.max(...corners.map((c) => c[0]));
      const low = Math.min(...corners.map((c) => c[1]));
      const high = Math.max(...corners.map((c) => c[1]));
      // On the open side of a slope; on level ground, wherever there is room.
      const facing = mine.find((f) => f.kind === 'normal')?.fx ?? 0;
      const roomy = viewport.xMax - x > x - viewport.xMin ? 1 : -1;
      const way = Math.abs(facing) > 1e-6 * full ? Math.sign(facing) : roomy;
      const clear = edge + side * 0.2;
      chainX = way > 0 ? x + clear - left : x - clear - right;
      chainY = y - (low + high) / 2;
      const middleX = chainX + (left + right) / 2;
      const middleY = chainY + (low + high) / 2;
      mine.forEach((f, i) => {
        const x0 = chainX + corners[i][0];
        const y0 = chainY + corners[i][1];
        const x1 = chainX + corners[i + 1][0];
        const y1 = chainY + corners[i + 1][1];
        layers.push(arrow({ x0, y0, x1, y1, colour: FORCE_COLOURS[f.kind], width: 2.4 }));
        if (values && f.size * metres > gap) {
          // Half way along, on the outside of the figure.
          let nx = -f.fy / f.size;
          let ny = f.fx / f.size;
          const outward = ((x0 + x1) / 2 - middleX) * nx + ((y0 + y1) / 2 - middleY) * ny;
          if (outward < 0) [nx, ny] = [-nx, -ny];
          labels.push({
            type: 'text',
            x: (x0 + x1) / 2 + nx * gap,
            y: (y0 + y1) / 2 + ny * gap,
            text: named(f),
            colour: FORCE_COLOURS[f.kind],
            align: Math.abs(nx) < 0.35 ? 'center' : nx > 0 ? 'left' : 'right',
            baseline: 'middle',
            size: 11,
            bold: true,
            background: 'rgba(11,13,18,0.72)',
            keepIn: true,
          });
        }
      });
      layers.push({
        type: 'points',
        xs: Float64Array.from([chainX]),
        ys: Float64Array.from([chainY]),
        colour: '#e2e8f0',
        radius: 3,
        shape: 'circle',
      });
    } else {
      // The two directions to split along: the page's, or the surface's.
      const pressing = layout === 'slope' ? mine.find((f) => f.kind === 'normal') : undefined;
      const [tx, ty] = pressing ? [pressing.fy / pressing.size, -pressing.fx / pressing.size] : [1, 0];
      const splitting = layout === 'parts' || layout === 'slope';
      const groups = new Map<number, BenchForce[]>();
      for (const f of mine) {
        const key = heading(f.fx, f.fy);
        groups.set(key, [...(groups.get(key) ?? []), f]);
      }
      for (const group of groups.values()) {
        group.forEach((f, i) => {
          const ux = f.fx / f.size;
          const uy = f.fy / f.size;
          const across = (i - (group.length - 1) / 2) * side * 0.045;
          const colour = FORCE_COLOURS[f.kind];

          /* Two masses pressed together leave no room between them. The push of
           * one on the other starts where they touch and points into the one it
           * acts on, and whatever is pushing them along is drawn arriving from
           * behind, where the hand would be. */
          if (f.kind === 'contact' || (f.kind === 'push' && squeezed(f, mine))) {
            const arriving = f.kind === 'push';
            const lift = arriving ? 0 : edge * 0.5;
            const x1 = arriving ? x - ux * edge : x - ux * edge + f.fx * metres - Math.abs(uy) * lift;
            const y1 = arriving ? y - uy * edge : y - uy * edge + f.fy * metres + Math.abs(ux) * lift;
            const x0 = x1 - f.fx * metres;
            const y0 = y1 - f.fy * metres;
            layers.push(arrow({ x0, y0, x1, y1, colour, width: 2.4 }));
            if (values && arriving) {
              // Under the arrow by its head: the tail may be off the edge, and
              // the other half of the squeeze is written just above.
              label(named(f), x1 - ux * gap * 1.4 - Math.abs(uy) * gap, y1 - uy * gap * 1.4 - Math.abs(ux) * gap * 1.5, -ux, -uy, colour);
            } else if (values) label(`${newtons(f.size, full)} on ${options.nameOf(f.on)}`, x1, y1, ux, uy, colour);
            return;
          }

          // Set side by side they would not both start on the edge of a small
          // disc, so they start level with it instead.
          const x0 = x + ux * edge - uy * across;
          const y0 = y + uy * edge + ux * across;
          const x1 = x0 + f.fx * metres;
          const y1 = y0 + f.fy * metres;
          const along = f.fx * tx + f.fy * ty;
          const square = -f.fx * ty + f.fy * tx;
          const slanted = Math.min(Math.abs(along), Math.abs(square)) > 0.02 * f.size;
          if (splitting && slanted) {
            const [ax, ay] = [x0 + along * tx * metres, y0 + along * ty * metres];
            const [sx, sy] = [x0 - square * ty * metres, y0 + square * tx * metres];
            layers.push(
              arrow({ x0, y0, x1: ax, y1: ay, colour, width: 2.4 }),
              arrow({ x0, y0, x1: sx, y1: sy, colour, width: 2.4 }),
              arrow({ x0, y0, x1, y1, colour: withAlpha(colour, 0.45), width: 1.4 }),
              {
                type: 'polyline',
                xs: Float64Array.from([ax, x1, sx]),
                ys: Float64Array.from([ay, y1, sy]),
                colour: withAlpha(colour, 0.35),
                width: 1,
                style: 'dashed',
              },
            );
            if (values) {
              label(newtons(Math.abs(along), full), ax, ay, Math.sign(along) * tx, Math.sign(along) * ty, colour);
              // Half way up the other one, on the side the first is not.
              const away = -Math.sign(along);
              label(
                newtons(Math.abs(square), full),
                (x0 + sx) / 2 + away * tx * gap * 0.4,
                (y0 + sy) / 2 + away * ty * gap * 0.4,
                away * tx,
                away * ty,
                colour,
              );
              label(named(f), x1, y1, ux, uy, withAlpha(colour, 0.8), Math.sign(f.fx) || 1);
            }
          } else {
            layers.push(arrow({ x0, y0, x1, y1, colour, width: 2.4 }));
            // Upright neighbours have a label each side; the across offset is
            // to the left when pointing up, so the sign follows the arrow.
            if (values) label(named(f), x1, y1, ux, uy, colour, -uy * across || 1);
          }
        });
      }
    }

    if (resultant) {
      const r = resultantOn(forces, id);
      if (r.size > 0) {
        // Level with the mass but clear of the other arrows: along its own line
        // when tip to tail, where it closes the figure, and set to one side
        // when the forces are drawn apart.
        const ux = r.fx / r.size;
        const uy = r.fy / r.size;
        const aside = layout === 'chain' ? 0 : Math.max(edge, side * 0.02) + side * (options.velocities ? 0.12 : 0.075);
        // To the left of an upright one, and above a level one.
        const flip = Math.abs(uy) > Math.abs(ux) ? (uy > 0 ? 1 : -1) : ux > 0 ? 1 : -1;
        const x0 = chainX - uy * aside * flip;
        const y0 = chainY + ux * aside * flip;
        const x1 = x0 + r.fx * metres;
        const y1 = y0 + r.fy * metres;
        layers.push(arrow({ x0, y0, x1, y1, colour: RESULTANT_COLOUR, width: 3.6 }, 11));
        if (values) label(`Resultant ${newtons(r.size, full)}`, x1, y1, ux, uy, RESULTANT_COLOUR, -1);
      } else if (values && mine.length > 1) {
        labels.push({
          type: 'text',
          x,
          y: y - edge - side * 0.05 - (layout === 'chain' ? 0 : metres * Math.max(0, ...mine.map((f) => -f.fy))),
          text: 'Resultant 0 N: the forces balance',
          colour: RESULTANT_COLOUR,
          align: 'center',
          baseline: 'middle',
          size: 11,
          bold: true,
          background: 'rgba(11,13,18,0.72)',
          keepIn: true,
        });
      }
    }
  }

  if (options.pairs) {
    for (const f of forces) {
      if (!f.onFixed || (only && f.by !== only)) continue;
      const ux = f.fx / f.size;
      const uy = f.fy / f.size;
      // Set to one side: it lies along the same line as its partner, and often
      // as something else on the mass, and is worth nothing hidden under them.
      const flip = Math.abs(uy) > Math.abs(ux) ? Math.sign(uy) : -Math.sign(ux);
      const x0 = f.x - uy * flip * side * 0.05;
      const y0 = f.y + ux * flip * side * 0.05;
      const x1 = x0 + f.fx * metres;
      const y1 = y0 + f.fy * metres;
      const colour = FORCE_COLOURS[f.kind];
      layers.push(arrow({ x0, y0, x1, y1, colour, width: 2.4, alpha: 0.7 }));
      if (values) label(`${newtons(f.size, full)} on ${options.nameOf(f.on)}`, x1, y1, ux, uy, withAlpha(colour, 0.85), -1);
    }
  }

  return [...layers, ...labels];
}

/** What the colours mean, for the kinds that appear at any time in the run. */
export function forceKey(kinds: Set<ForceKind>, resultant: boolean): LegendItem[] {
  const seen = new Set<string>();
  const items: LegendItem[] = [];
  for (const kind of Object.keys(FORCE_COLOURS) as ForceKind[]) {
    if (!kinds.has(kind) || seen.has(FORCE_NAMES[kind])) continue;
    seen.add(FORCE_NAMES[kind]);
    items.push({ label: FORCE_NAMES[kind], colour: FORCE_COLOURS[kind] });
  }
  if (resultant) items.push({ label: 'Resultant', colour: RESULTANT_COLOUR });
  return items;
}
