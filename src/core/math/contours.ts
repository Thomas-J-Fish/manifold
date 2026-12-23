/* Contours of a grid of heights, as whole lines rather than loose pieces.
 *
 * `marchingSquares` in sampling.ts returns segments in no order, which is all a
 * curve needs to be drawn. A field line also needs to know where it has got to,
 * so that arrowheads can be spaced along it, so here the segments are joined up
 * end to end.
 */

export interface Grid {
  values: Float64Array;
  nx: number;
  ny: number;
  x0: number;
  y0: number;
  dx: number;
  dy: number;
}

export interface Line {
  xs: Float64Array;
  ys: Float64Array;
  closed: boolean;
}

/** A grid of `f` over a rectangle, row by row from the bottom. */
export function sampleGrid(
  f: (x: number, y: number) => number,
  view: { xMin: number; xMax: number; yMin: number; yMax: number },
  nx: number,
  ny: number,
): Grid {
  const dx = (view.xMax - view.xMin) / (nx - 1);
  const dy = (view.yMax - view.yMin) / (ny - 1);
  const values = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    const y = view.yMin + j * dy;
    for (let i = 0; i < nx; i++) values[j * nx + i] = f(view.xMin + i * dx, y);
  }
  return { values, nx, ny, x0: view.xMin, y0: view.yMin, dx, dy };
}

/**
 * The lines on which the grid has this height.
 *
 * Every crossing lies on one edge of the grid, and every edge crossed is shared
 * by the two squares either side of it, so numbering crossings by their edge is
 * enough to join the pieces: two pieces that meet have the same number at the
 * end where they meet.
 */
export function contourLines(grid: Grid, level: number): Line[] {
  const { values, nx, ny, x0, y0, dx, dy } = grid;
  const at = (i: number, j: number) => values[j * nx + i] - level;
  // Horizontal edges first, then vertical ones.
  const across = (i: number, j: number) => j * nx + i;
  const up = (i: number, j: number) => nx * ny + j * nx + i;

  const links = new Map<number, number[]>();
  const link = (a: number, b: number) => {
    const from = links.get(a);
    if (from) from.push(b);
    else links.set(a, [b]);
    const to = links.get(b);
    if (to) to.push(a);
    else links.set(b, [a]);
  };

  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = at(i, j);
      const b = at(i + 1, j);
      const c = at(i + 1, j + 1);
      const d = at(i, j + 1);
      if (!Number.isFinite(a + b + c + d)) continue;
      const code = (a > 0 ? 1 : 0) | (b > 0 ? 2 : 0) | (c > 0 ? 4 : 0) | (d > 0 ? 8 : 0);
      if (code === 0 || code === 15) continue;
      const bottom = across(i, j);
      const top = across(i, j + 1);
      const left = up(i, j);
      const right = up(i + 1, j);
      switch (code) {
        case 1:
        case 14:
          link(left, bottom);
          break;
        case 2:
        case 13:
          link(bottom, right);
          break;
        case 3:
        case 12:
          link(left, right);
          break;
        case 4:
        case 11:
          link(right, top);
          break;
        case 6:
        case 9:
          link(bottom, top);
          break;
        case 7:
        case 8:
          link(left, top);
          break;
        default: {
          // A saddle: the middle says which pair of corners is joined.
          const middle = (a + b + c + d) / 4 > 0;
          if ((code === 5) === middle) {
            link(left, top);
            link(bottom, right);
          } else {
            link(left, bottom);
            link(right, top);
          }
        }
      }
    }
  }

  const place = (edge: number): [number, number] => {
    if (edge < nx * ny) {
      const i = edge % nx;
      const j = (edge - i) / nx;
      const a = at(i, j);
      const b = at(i + 1, j);
      return [x0 + (i + a / (a - b)) * dx, y0 + j * dy];
    }
    const e = edge - nx * ny;
    const i = e % nx;
    const j = (e - i) / nx;
    const a = at(i, j);
    const b = at(i, j + 1);
    return [x0 + i * dx, y0 + (j + a / (a - b)) * dy];
  };

  const lines: Line[] = [];
  const seen = new Set<number>();
  const follow = (start: number, closed: boolean) => {
    const path: number[] = [];
    let current: number | undefined = start;
    while (current !== undefined && !seen.has(current)) {
      seen.add(current);
      path.push(current);
      current = links.get(current)?.find((next) => !seen.has(next));
    }
    if (path.length < 2) return;
    const points = path.map(place);
    if (closed) points.push(points[0]);
    lines.push({ xs: Float64Array.from(points, (p) => p[0]), ys: Float64Array.from(points, (p) => p[1]), closed });
  };
  // Lines with ends first, from an end; whatever is left goes round and round.
  for (const [edge, next] of links) if (next.length === 1 && !seen.has(edge)) follow(edge, false);
  for (const edge of links.keys()) if (!seen.has(edge)) follow(edge, true);
  return lines;
}

/** Points spaced evenly along a line, each with the way the line is heading. */
export function alongLine(line: Line, spacing: number): { x: number; y: number; ux: number; uy: number }[] {
  const n = line.xs.length;
  let total = 0;
  for (let i = 1; i < n; i++) total += Math.hypot(line.xs[i] - line.xs[i - 1], line.ys[i] - line.ys[i - 1]);
  const count = Math.round(total / spacing);
  if (count < 1) return [];
  const out: { x: number; y: number; ux: number; uy: number }[] = [];
  let next = total / count / 2;
  let run = 0;
  for (let i = 1; i < n; i++) {
    const dx = line.xs[i] - line.xs[i - 1];
    const dy = line.ys[i] - line.ys[i - 1];
    const step = Math.hypot(dx, dy);
    while (step > 0 && next <= run + step) {
      const s = (next - run) / step;
      out.push({ x: line.xs[i - 1] + s * dx, y: line.ys[i - 1] + s * dy, ux: dx / step, uy: dy / step });
      next += total / count;
    }
    run += step;
  }
  return out;
}
