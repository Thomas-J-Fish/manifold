/* Regression test for progressive raster rendering.
 *
 * The fractal and bifurcation renderers fill one ImageData buffer a slice at a
 * time and ask the plot to repaint after each slice. The scene renderer keeps a
 * cached offscreen canvas per ImageData — and if that cache also caches the
 * *pixels*, every repaint after the first draws the first slice again. The
 * picture freezes while the progress caption counts up to 100%, which no
 * screenshot and no numerical test can see.
 *
 * The DOM is stubbed rather than emulated: this needs exactly two things from
 * it, and jsdom's canvas is not one of the things it provides.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { drawScene, labelOffset, type PlotScene } from '../src/plot/scene';

interface FakeContext {
  puts: { width: number; height: number; token: number }[];
  [key: string]: unknown;
}

const NOOP = () => undefined;

/** A 2D context that records putImageData and ignores everything else. */
function makeContext(puts: FakeContext['puts']): CanvasRenderingContext2D {
  const context: Record<string, unknown> = {
    putImageData: (data: { width: number; height: number; token: number }) =>
      puts.push({ width: data.width, height: data.height, token: data.token }),
    measureText: () => ({ width: 10 }),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    createLinearGradient: () => ({ addColorStop: NOOP }),
  };
  // Every other 2D-context method the renderer might reach for is a no-op; the
  // test only cares about the one call that reveals the caching behaviour.
  for (const name of [
    'save', 'restore', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'arc', 'arcTo', 'rect',
    'fill', 'stroke', 'clip', 'fillRect', 'strokeRect', 'fillText', 'strokeText', 'setLineDash',
    'drawImage', 'translate', 'rotate', 'scale', 'setTransform',
  ]) {
    context[name] = NOOP;
  }
  return context as unknown as CanvasRenderingContext2D;
}

let puts: FakeContext['puts'];
let originalDocument: unknown;
let originalImageData: unknown;

beforeEach(() => {
  puts = [];
  originalDocument = (globalThis as Record<string, unknown>).document;
  originalImageData = (globalThis as Record<string, unknown>).ImageData;

  (globalThis as Record<string, unknown>).ImageData = class {
    constructor(
      public width: number,
      public height: number,
    ) {}
    token = 0;
  };

  (globalThis as Record<string, unknown>).document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => makeContext(puts) }),
  };
});

afterEach(() => {
  (globalThis as Record<string, unknown>).document = originalDocument;
  (globalThis as Record<string, unknown>).ImageData = originalImageData;
});

describe('raster layers', () => {
  it('re-uploads the pixels on every paint of the same buffer', () => {
    const ImageDataCtor = (globalThis as Record<string, unknown>).ImageData as new (
      w: number,
      h: number,
    ) => { width: number; height: number; token: number };
    const buffer = new ImageDataCtor(64, 48);

    const scene = (): PlotScene => ({
      viewport: { xMin: 0, xMax: 1, yMin: 0, yMax: 1 },
      showGrid: false,
      showMinorGrid: false,
      showAxes: false,
      layers: [
        { type: 'image', image: buffer as unknown as ImageData, x0: 0, y0: 0, x1: 1, y1: 1 },
      ],
    });

    const ctx = makeContext(puts);

    buffer.token = 1;
    drawScene(ctx, scene(), 400, 300);
    expect(puts.length).toBe(1);
    expect(puts[0].token).toBe(1);

    // The renderer fills more of the same buffer and repaints. The second paint
    // must upload the new contents, not replay the cached first frame.
    buffer.token = 2;
    drawScene(ctx, scene(), 400, 300);
    expect(puts.length).toBe(2);
    expect(puts[1].token).toBe(2);

    buffer.token = 3;
    drawScene(ctx, scene(), 400, 300);
    expect(puts[2].token).toBe(3);
  });

  it('reuses one offscreen canvas per buffer rather than allocating each paint', () => {
    let created = 0;
    (globalThis as Record<string, unknown>).document = {
      createElement: () => {
        created++;
        return { width: 0, height: 0, getContext: () => makeContext(puts) };
      },
    };

    const ImageDataCtor = (globalThis as Record<string, unknown>).ImageData as new (
      w: number,
      h: number,
    ) => { width: number; height: number; token: number };
    const buffer = new ImageDataCtor(32, 32);
    const ctx = makeContext(puts);
    const scene: PlotScene = {
      viewport: { xMin: 0, xMax: 1, yMin: 0, yMax: 1 },
      showGrid: false,
      showMinorGrid: false,
      showAxes: false,
      layers: [{ type: 'image', image: buffer as unknown as ImageData, x0: 0, y0: 0, x1: 1, y1: 1 }],
    };

    for (let i = 0; i < 5; i++) drawScene(ctx, { ...scene, layers: [...scene.layers] }, 400, 300);
    // One canvas for the gutter measurement in each paint is unavoidable; what
    // matters is that the raster canvas itself is not re-created five times.
    expect(created).toBeLessThan(5);
  });
});

describe('which side of its marker a label goes', () => {
  const [lo, hi, reach] = [40, 500, 80];

  it('is the side asked for while there is room', () => {
    expect(labelOffset(200, 8, reach, lo, hi)).toBe(8);
    expect(labelOffset(200, -8, reach, lo, hi)).toBe(-8);
  });

  it('is the other side when the label would run off the edge', () => {
    expect(labelOffset(480, 8, reach, lo, hi)).toBe(-8);
    expect(labelOffset(60, -8, reach, lo, hi)).toBe(8);
    // The last place it still fits, and the first it does not.
    expect(labelOffset(hi - reach - 8, 8, reach, lo, hi)).toBe(8);
    expect(labelOffset(hi - reach - 7, 8, reach, lo, hi)).toBe(-8);
  });

  it('is left alone when neither side has room, or the marker has gone', () => {
    expect(labelOffset(70, 8, reach, lo, 120)).toBe(8);
    expect(labelOffset(510, 8, reach, lo, hi)).toBe(8);
  });
});

/* What went where, for the things on a plot that have to line up with others. */
describe('laying a plot out', () => {
  interface Mark {
    text?: string;
    x: number;
    y: number;
  }

  /** Paints a scene and hands back its words and the ends of its lines. */
  function paint(scene: Partial<PlotScene>) {
    const words: Mark[] = [];
    const ends: Mark[] = [];
    const shifts: Mark[] = [];
    const ctx = makeContext([]) as unknown as Record<string, unknown>;
    ctx.measureText = (text: string) => ({ width: text.length * 6 });
    ctx.fillText = (text: string, x: number, y: number) => words.push({ text, x, y });
    ctx.moveTo = (x: number, y: number) => ends.push({ x, y });
    ctx.lineTo = (x: number, y: number) => ends.push({ x, y });
    ctx.translate = (x: number, y: number) => shifts.push({ x, y });
    const tr = drawScene(
      ctx as unknown as CanvasRenderingContext2D,
      {
        viewport: { xMin: 0, xMax: 10, yMin: 0, yMax: 10 },
        layers: [],
        showGrid: false,
        showMinorGrid: false,
        showAxes: false,
        ...scene,
      },
      400,
      200,
    );
    return { words, ends, shifts, tr };
  }

  it('leaves room for the numbers beside the name of the axis, even when there is only one', () => {
    // Three ways of getting the width wrong: one tick, a log scale, a long number.
    for (const [viewport, logY] of [
      [{ xMin: 0, xMax: 1, yMin: 3.9195, yMax: 3.9205 }, false],
      [{ xMin: 0, xMax: 1, yMin: 0.0002, yMax: 0.004 }, true],
      [{ xMin: 0, xMax: 1, yMin: 0, yMax: 32500 }, false],
    ] as const) {
      const { words, shifts, tr } = paint({ viewport, logY, yLabel: 'N' });
      const nameRight = shifts[0].x + 12;
      const numbers = words.filter((w) => w.x === tr.box.left - 8);
      expect(numbers.length).toBeGreaterThan(0);
      for (const n of numbers) expect(n.x - n.text!.length * 6, n.text).toBeGreaterThan(nameRight);
    }
  });

  it('puts the ends of an error bar where the reading could have been', () => {
    const { ends, tr } = paint({
      layers: [{ type: 'errorbars', xs: [5], ys: [4], ex: [2], ey: [1], colour: '#fff' }],
    });
    const has = (x: number, y: number) =>
      ends.some((e) => Math.abs(e.x - tr.px(x)) < 1e-9 && Math.abs(e.y - tr.py(y)) < 1e-9);
    expect([has(5, 5), has(5, 3), has(3, 4), has(7, 4)]).toEqual([true, true, true, true]);
  });

  it('puts the key in the corner it was given, and nowhere when it is hidden', () => {
    const keyAt = (keyPlace: PlotScene['keyPlace']) =>
      paint({ keyPlace, legend: [{ label: 'motor A', colour: '#fff' }] }).words.find((w) => w.text === 'motor A');
    const [tr, bl] = [keyAt('top-right')!, keyAt('bottom-left')!];
    expect(tr.x).toBeGreaterThan(bl.x);
    expect(tr.y).toBeLessThan(bl.y);
    expect(keyAt('hidden')).toBeUndefined();
    expect(keyAt(undefined)).toEqual(tr);
  });

  it('keeps words on the graph from running off its edge', () => {
    const { words, tr } = paint({
      layers: [{ type: 'text', x: 9.9, y: 9.9, text: 'terminal velocity', colour: '#fff', align: 'center', keepIn: true }],
    });
    const { x } = words.find((w) => w.text === 'terminal velocity')!;
    expect(x + (17 * 6) / 2).toBeLessThanOrEqual(tr.box.left + tr.box.width);
  });
});
