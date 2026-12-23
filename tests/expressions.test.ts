import { describe, expect, it } from 'vitest';
import { defaultAxes, makeExpression, makeParameter, makeProject, makeTab } from '../src/core/defaults';
import { usesClock } from '../src/core/embed';
import {
  areaUnit,
  errorSizes,
  labelText,
  quantity,
  rangeOf,
  sequenceOf,
  spoken,
  typeset,
  usesPrevious,
} from '../src/core/expressions';
import { EvalScope } from '../src/core/math/scope';
import { extremeLines, linearFit } from '../src/core/math/fitting';
import { deserialiseProject, serialiseProject } from '../src/core/serialize';
import type { ExpressionItem, ExpressionKind } from '../src/core/types';
import { areaUnderPoints, buildGraphScene, unboundSymbols } from '../src/modes/graphing';
import { fitColumn } from '../src/modes/fitting';
import { axesOf, onAxis } from '../src/plot/axes';

const item = (kind: ExpressionKind, source: string, rest: Partial<ExpressionItem> = {}): ExpressionItem => ({
  ...makeExpression(source, kind),
  ...rest,
});
const view = { xMin: -10, xMax: 10, yMin: -10, yMax: 10, width: 800, height: 600 };
const build = (expressions: ExpressionItem[], values: Record<string, number> = {}) =>
  buildGraphScene({ expressions, scope: new EvalScope(values), view, detailed: true });

/* ------------------------------------------------------------------ sequences
 *
 * Checked against the formulas for a term and for a sum, which are what these
 * are going to be used to teach. */
describe('sequences', () => {
  const run = (source: string, rest: Partial<ExpressionItem> = {}) =>
    sequenceOf(item('sequence', source, rest), new EvalScope());

  it('gives each term of an arithmetic sequence from its place', () => {
    const { ns, values, error } = run('3n + 2', { tMin: 1, tMax: 6 });
    expect(error).toBeNull();
    expect(ns).toEqual([1, 2, 3, 4, 5, 6]);
    expect(values).toEqual([5, 8, 11, 14, 17, 20]);
  });

  it('totals an arithmetic series to n(2a + (n − 1)d)/2 at every step', () => {
    const { values } = run('3n + 2', { tMin: 1, tMax: 40, runningTotal: true });
    values.forEach((total, i) => {
      const n = i + 1;
      expect(total).toBeCloseTo((n * (2 * 5 + (n - 1) * 3)) / 2, 9);
    });
  });

  it('totals a geometric series to a(1 − rⁿ)/(1 − r), and on towards a/(1 − r)', () => {
    const { values } = run('12*0.75^(n-1)', { tMin: 1, tMax: 80, runningTotal: true });
    values.forEach((total, i) => expect(total).toBeCloseTo((12 * (1 - 0.75 ** (i + 1))) / 0.25, 9));
    expect(values[79]).toBeCloseTo(48, 7);
  });

  it('works out a recursive rule from the first term: u → 2u + 1 from 1 is 2ⁿ − 1', () => {
    const { values, error } = run('2u + 1', { source2: '1', tMin: 1, tMax: 12 });
    expect(error).toBeNull();
    values.forEach((v, i) => expect(v).toBe(2 ** (i + 1) - 1));
  });

  it('reads n in a recursive rule as the place of the term it works from', () => {
    // uₙ₊₁ = uₙ + n from u₁ = 1 gives 1, 2, 4, 7, 11: one more than the triangle numbers.
    expect(run('u + n', { source2: '1', tMin: 1, tMax: 5 }).values).toEqual([1, 2, 4, 7, 11]);
  });

  it('finds a root by iteration, as numerical methods does', () => {
    const { values } = run('cos(u)', { source2: '1', tMin: 0, tMax: 90 });
    const root = values[values.length - 1];
    expect(Math.cos(root)).toBeCloseTo(root, 10);
  });

  it('keeps its last term when the steps do not add up exactly', () => {
    expect(run('n', { tMin: 0, tMax: 1, step: 0.1 }).ns).toHaveLength(11);
  });

  it('says what is wrong rather than drawing nothing', () => {
    expect(run('2u + 1', { source2: '' }).error).toMatch(/first term/);
    expect(run('n', { step: 0 }).error).toMatch(/more than zero/);
    expect(run('n', { tMin: 5, tMax: 1 }).error).toMatch(/after the first/);
  });

  it('stops at a sensible number of points and admits it', () => {
    const { ns, cut } = run('n', { tMin: 1, tMax: 1e9 });
    expect(ns.length).toBeLessThanOrEqual(2000);
    expect(cut).toBe(true);
  });

  it('tells the two kinds of rule apart by the variable, not the letter', () => {
    expect(usesPrevious('2u + 1')).toBe(true);
    expect(usesPrevious('uv + n')).toBe(false);
  });
});

describe('where a curve starts and stops', () => {
  const curveOf = (rest: Partial<ExpressionItem>, values = {}) => {
    const { layers, errors } = build([item('function', 'x^2', rest)], values);
    expect(errors).toEqual([]);
    const curve = layers.find((l) => l.type === 'curve');
    if (curve?.type !== 'curve') return null;
    const first = curve.segments[0];
    const last = curve.segments[curve.segments.length - 1];
    return { from: first.xs[0], to: last.xs[last.length - 1] };
  };

  it('is exactly where it was asked to, not at the nearest sample', () => {
    const { from, to } = curveOf({ from: '0.123', to: '2.987' })!;
    expect(from).toBeCloseTo(0.123, 12);
    expect(to).toBeCloseTo(2.987, 12);
  });

  it('moves with a slider', () => {
    expect(curveOf({ from: 'a', to: '2a' }, { a: 1.5 })).toEqual({ from: 1.5, to: 3 });
  });

  it('is the edge of the window when it is left blank', () => {
    expect(curveOf({ from: '1' })!.to).toBeCloseTo(10, 9);
  });

  it('draws nothing when the curve is all out of sight, and still names it in the key', () => {
    const { layers, legend } = build([item('function', 'x', { from: '20', to: '30', label: 'later' })]);
    expect(layers).toEqual([]);
    expect(legend.map((l) => l.label)).toEqual(['later']);
  });

  it('finds no roots past the end', () => {
    const roots = (rest: Partial<ExpressionItem>) =>
      build([item('function', 'x^2 - 4', { showFeatures: true, ...rest })]).layers.filter(
        (l) => l.type === 'marker' && l.y === 0,
      ).length;
    expect(roots({})).toBe(2);
    expect(roots({ from: '0' })).toBe(1);
  });

  it('has no area where there is no curve', () => {
    const { notes } = build([
      item('function', '3', { from: '0', to: '4', showIntegral: true, integralFrom: -5, integralTo: 100 }),
    ]);
    expect(notes[0].text).toContain('from 0 to 4 = 12');
  });

  it('reports an end that means nothing', () => {
    expect(rangeOf(item('function', 'x', { from: '2 +' }), new EvalScope()).error).toMatch(/start of this curve/);
  });
});

describe('labels', () => {
  const scope = new EvalScope({ a: 2.0408, m: 4184 });

  it('fills in values to three significant figures, or as many as asked for', () => {
    expect(labelText('a = {a}', scope)).toBe('a = 2.04');
    expect(labelText('{a:1} and {a^2:5}', scope)).toBe('2 and 4.1649');
    expect(labelText('{m} J', scope)).toBe('4180 J');
    expect(labelText('{-a}', scope)).toBe('−2.04');
  });

  it('uses the functions the tab has defined', () => {
    const withF = new EvalScope({ a: 3 });
    withF.defineFunction('f(x) = x^2');
    expect(labelText('f = {f(a)}', withF)).toBe('f = 9');
  });

  it('leaves a part it cannot read as it was typed', () => {
    expect(labelText('{a +} m', scope)).toBe('{a +} m');
    expect(labelText('{} m', scope)).toBe('{} m');
  });

  it('never says minus nothing', () => {
    expect(spoken(-0)).toBe('0');
    expect(spoken(NaN)).toBe('—');
  });

  it('sets powers and indices as they are written by hand', () => {
    expect(typeset('m/s^2')).toBe('m/s²');
    expect(typeset('m s^-1')).toBe('m s⁻¹');
    expect(typeset('kg m^-3 and v_1')).toBe('kg m⁻³ and v₁');
    // Not half of a longer power, which would change what it says.
    expect(typeset('x^2.5')).toBe('x^2.5');
    expect(typeset('x^10')).toBe('x¹⁰');
  });

  it('goes on the graph where its two formulas say', () => {
    const { layers, legend } = build([item('label', 'a', { source2: '2a', label: '{a} s', dot: true })], { a: 3 });
    expect(layers).toMatchObject([{ type: 'marker', x: 3, y: 6, label: '3 s' }]);
    expect(legend).toEqual([]);
  });
});

describe('names for the axes', () => {
  it('come apart into a quantity and its unit however the exam board writes them', () => {
    expect(quantity('speed (m/s)')).toEqual({ name: 'speed', unit: 'm/s' });
    expect(quantity('speed / m s^-1')).toEqual({ name: 'speed', unit: 'm s⁻¹' });
    expect(quantity('Time in s')).toEqual({ name: 'Time', unit: 's' });
    expect(quantity('concentration')).toEqual({ name: 'concentration', unit: '' });
    expect(quantity('km/h')).toEqual({ name: 'km/h', unit: '' });
  });

  it('give an area its unit, once both are known', () => {
    const axes = { ...defaultAxes(), xName: 'time (s)', yName: 'speed (m/s)' };
    expect(areaUnit(axes)).toBe('m/s × s');
    expect(areaUnit({ ...axes, xName: '' })).toBe('');
    expect(onAxis('time (s)', 'x', '4.00')).toBe('time 4.00 s');
    expect(onAxis('', 'x', '4.00')).toBe('x 4.00');
  });

  it('change nothing on a plot that has not been given any', () => {
    expect(axesOf(defaultAxes())).toEqual({ keyPlace: 'top-right' });
  });

  it('go, along with the numbers, on a sketch graph', () => {
    const sketch = axesOf({ ...defaultAxes(), yNumbers: false, yName: '' });
    expect('yLabel' in sketch && sketch.yLabel === undefined).toBe(true);
    expect(sketch.formatY?.(12)).toBe('');
    expect('xLabel' in sketch).toBe(false);
  });
});

describe('points', () => {
  it('have error bars of one size, or of a share of each reading', () => {
    const points = [[1, 10], [2, -20]] as const;
    expect(errorSizes('0.5', points, new EvalScope()).sizes).toEqual([0.5, 0.5]);
    expect(errorSizes('0.05y', points, new EvalScope()).sizes).toEqual([0.5, 1]);
    expect(errorSizes('', points, new EvalScope()).sizes).toBeNull();
  });

  it('joined up, enclose the distance under a velocity–time graph', () => {
    // Up to 8 m/s in 4 s, steady for 4 s, stopped in 2 s: 16 + 32 + 8.
    expect(areaUnderPoints([0, 4, 8, 10], [0, 8, 8, 0])).toBe(56);
    expect(areaUnderPoints([0, 2, 1], [1, 1, 1])).toBeNull();
    const { notes, layers } = build([item('points', '0,0; 4,8; 8,8; 10,0', { joined: true, fill: true, pointShape: 'none' })]);
    expect(notes[0].text).toBe('area under the line = 56');
    expect(layers.map((l) => l.type)).toEqual(['area', 'polyline']);
  });
});

describe('what a graph depends on', () => {
  it('offers sliders for names in labels, ends and error bars, and not for what is given', () => {
    const items = [
      item('function', 'x', { to: 'T', label: 'half-life {h}' }),
      item('points', '1,2; 3,4', { errorY: 'k*y' }),
      item('sequence', 'r*u', { source2: 'A' }),
      item('label', 'p', { source2: '0', label: '{q}' }),
    ];
    expect(unboundSymbols(items, new Set())).toEqual(['A', 'T', 'h', 'k', 'p', 'q', 'r']);
  });

  it('does not ask for a first term that would not be used', () => {
    expect(unboundSymbols([item('sequence', '2n', { source2: 'A' })], new Set())).toEqual([]);
  });

  it('knows a label that counts the seconds needs the clock, and one that says "time" does not', () => {
    const tab = makeTab('graphing');
    tab.expressions = [item('label', '0', { label: 'time = {time} s' })];
    expect(usesClock(tab)).toBe(true);
    tab.expressions = [item('label', '0', { label: 'time' })];
    expect(usesClock(tab)).toBe(false);
    tab.expressions = [item('definition', 'f(x) = sin(x - time)')];
    expect(usesClock(tab)).toBe(true);
  });
});

/* ------------------------------------------------------------------ gradients
 *
 * The answers here are ones that can be got with a ruler. */
describe('the steepest and shallowest lines through the error bars', () => {
  it('cross from the bottom of one bar to the top of the other', () => {
    const lines = extremeLines([0, 10], [0, 10], [0, 0], [1, 1])!;
    expect(lines.greatest.slope).toBeCloseTo(1.2, 8);
    expect(lines.greatest.intercept).toBeCloseTo(-1, 8);
    expect(lines.least.slope).toBeCloseTo(0.8, 8);
  });

  it('allow for error bars across as well as up', () => {
    const lines = extremeLines([0, 10], [0, 10], [1, 1], [0, 0])!;
    expect(lines.greatest.slope).toBeCloseTo(10 / 8, 8);
    expect(lines.least.slope).toBeCloseTo(10 / 12, 8);
  });

  it('work for a line that slopes down, and for one that might do either', () => {
    const down = extremeLines([1, 2, 3, 4, 5], [-2, -4, -6, -8, -10], [0, 0, 0, 0, 0], [0.5, 0.5, 0.5, 0.5, 0.5])!;
    expect(down.greatest.slope).toBeCloseTo(-1.75, 7);
    expect(down.least.slope).toBeCloseTo(-2.25, 7);
    const flat = extremeLines([0, 10], [0, 0], [0, 0], [1, 1])!;
    expect(flat.greatest.slope).toBeCloseTo(0.2, 8);
    expect(flat.least.slope).toBeCloseTo(-0.2, 8);
  });

  it('are the line itself when there is no doubt about it', () => {
    const lines = extremeLines([0, 5, 10], [1, 11, 21], [0, 0, 0], [0, 0, 0])!;
    expect(lines.greatest.slope).toBeCloseTo(2, 8);
    expect(lines.least.slope).toBeCloseTo(2, 8);
  });

  it('do not exist when no straight line gets through every bar', () => {
    expect(extremeLines([0, 5, 10], [0, 9, 10], [0, 0, 0], [1, 1, 1])).toBeNull();
  });

  it('are the true limits, found by trying every gradient', () => {
    const x = [1, 2, 3, 4, 5, 6];
    const y = [2.1, 3.8, 6.3, 7.9, 10.2, 11.8];
    const ex = [0.1, 0.1, 0.1, 0.1, 0.1, 0.1];
    const ey = [0.4, 0.4, 0.5, 0.4, 0.6, 0.4];
    const lines = extremeLines(x, y, ex, ey)!;
    let [lo, hi] = [Infinity, -Infinity];
    for (let m = 0; m < 4; m += 0.0005) {
      const top = Math.min(...x.map((v, i) => y[i] + ey[i] + m * ex[i] - m * v));
      const bottom = Math.max(...x.map((v, i) => y[i] - ey[i] - m * ex[i] - m * v));
      if (top >= bottom) [lo, hi] = [Math.min(lo, m), Math.max(hi, m)];
    }
    expect(Math.abs(lines.greatest.slope - hi)).toBeLessThan(0.001);
    expect(Math.abs(lines.least.slope - lo)).toBeLessThan(0.001);
    const best = linearFit(x, y).slope;
    expect(best).toBeGreaterThan(lines.least.slope);
    expect(best).toBeLessThan(lines.greatest.slope);
  });
});

describe('several sets of readings', () => {
  const cfg = {
    ...makeTab('fitting').fitting,
    columns: ['t', 'A', 'B', '±A'],
    rows: [[0, 1, 5, 0.1], [1, 3, 4, 0.2], [2, 5, '', 0.3], [3, 7, 2, 0.4]] as (number | string)[][],
    model: 'linear' as const,
    yErrorColumn: 3,
    yErrorFixed: 9,
  };

  it('are each fitted on their own, missing out the gaps', () => {
    expect(fitColumn(cfg, 1).fit!.params[1]).toBeCloseTo(2, 10);
    const b = fitColumn(cfg, 2);
    expect(b.xs).toEqual([0, 1, 3]);
    expect(b.fit!.params[1]).toBeCloseTo(-1, 10);
  });

  it('keep a column of errors with the readings it was measured with', () => {
    expect(fitColumn(cfg, 1).ey).toEqual([0.1, 0.2, 0.3, 0.4]);
    expect(fitColumn(cfg, 2).ey).toEqual([9, 9, 9].map(() => 9));
  });
});

describe('files from before graphs had names', () => {
  /** A graph as it was saved by the version before: no sign of anything new. */
  const old = () => {
    const project = makeProject();
    project.tabs[0].expressions[0] = item('function', 'sin(x)', { label: 'wave' });
    project.tabs[0].parameters = [makeParameter('a', 2)];
    const file = JSON.parse(serialiseProject(project));
    delete file.tabs[0].axes;
    for (const key of ['step', 'from', 'to', 'joined', 'pointShape', 'errorX', 'errorY', 'runningTotal', 'dot', 'inKey']) {
      for (const e of file.tabs[0].expressions) delete e[key];
    }
    delete file.tabs[0].parameters[0].meaning;
    for (const key of ['moreY', 'xErrorColumn', 'xErrorFixed', 'yErrorColumn', 'yErrorFixed', 'showExtremes', 'showFit', 'pointShape']) {
      delete file.tabs[0].fitting[key];
    }
    return JSON.stringify(file);
  };

  it('open without complaint and draw what they drew', () => {
    const { project, warnings } = deserialiseProject(old());
    expect(warnings).toEqual([]);
    const [tab] = project.tabs;
    expect(tab.expressions[0]).toMatchObject({ label: 'wave', from: '', to: '', inKey: true, joined: false });
    expect(tab.parameters[0]).toMatchObject({ name: 'a', value: 2, meaning: '' });
    expect(tab.axes).toEqual(defaultAxes());
    expect(tab.fitting).toMatchObject({ moreY: [], yErrorColumn: -1, showFit: true });
    const { layers, errors } = build(tab.expressions);
    expect(errors).toEqual([]);
    expect(layers.length).toBeGreaterThan(0);
  });

  it('are not trusted about columns that are not there', () => {
    const file = JSON.parse(old());
    file.tabs[0].fitting.moreY = [1, 1, 7, 'B'];
    file.tabs[0].fitting.yErrorColumn = 9;
    const { fitting } = deserialiseProject(JSON.stringify(file)).project.tabs[0];
    expect(fitting.moreY).toEqual([1]);
    expect(fitting.yErrorColumn).toBe(-1);
  });
});
