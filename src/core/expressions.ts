/* The parts of a graph that are not curves: where one starts and stops, the
 * points a rule makes, how big an error bar is, and what a label says.
 *
 * All of it is written as expressions rather than numbers, so that anything on
 * a graph can be tied to a slider. That is the difference between a picture of
 * a heating curve and one where the student makes the kettle more powerful.
 *
 * No drawing here and no React: modes/graphing.ts turns these into layers.
 */

import { ExpressionError, freeSymbols, parseExpression } from './math/compile';
import type { EvalScope } from './math/scope';
import { BOUND_VARIABLES, type AxesConfig, type ExpressionItem } from './types';

// ------------------------------------------------------------------ formulas

/** The `{…}` parts of a label. */
const PLACEHOLDER = /\{([^{}]*)\}/g;

/**
 * Every piece of an expression that will be evaluated, with the variables that
 * piece is given. Asked by anything that needs to know what a tab depends on:
 * which names want a slider, and whether the clock reaches it.
 */
export function formulasOf(e: ExpressionItem): { text: string; bound: readonly string[] }[] {
  const own = BOUND_VARIABLES[e.kind];
  const given = (bound: readonly string[], ...texts: string[]) =>
    texts.filter((t) => t.trim()).map((text) => ({ text, bound }));

  const named = given([], ...[...e.label.matchAll(PLACEHOLDER)].map((m) => m[1]));
  switch (e.kind) {
    case 'definition':
      return [];
    case 'function':
      return [...given(own, e.source), ...given([], e.from, e.to), ...named];
    case 'points':
      return [...given(['x', 'y'], e.errorX, e.errorY), ...named];
    case 'sequence':
      return [...given(own, e.source), ...(usesPrevious(e.source) ? given([], e.source2) : []), ...named];
    default:
      return [...given(own, e.source, e.source2), ...named];
  }
}

// ------------------------------------------------------------------ ranges

export interface Range {
  lo: number;
  hi: number;
}

/** Where a function starts and stops. Blank ends are left open. */
export function rangeOf(e: ExpressionItem, scope: EvalScope): Range & { error: string | null } {
  const end = (text: string, open: number): number | string => {
    if (!text.trim()) return open;
    const { fn, error } = scope.compile0(text);
    if (error) return error;
    const value = fn();
    return Number.isNaN(value) ? 'does not have a value' : value;
  };
  const lo = end(e.from, -Infinity);
  const hi = end(e.to, Infinity);
  if (typeof lo === 'string') return { lo: -Infinity, hi: Infinity, error: `The start of this curve: ${lo}` };
  if (typeof hi === 'string') return { lo: -Infinity, hi: Infinity, error: `The end of this curve: ${hi}` };
  return { lo, hi, error: null };
}

/** The function on its range, and undefined off it. */
export function within(fn: (x: number) => number, { lo, hi }: Range): (x: number) => number {
  if (lo === -Infinity && hi === Infinity) return fn;
  return (x) => (x < lo || x > hi ? NaN : fn(x));
}

// ------------------------------------------------------------------ sequences

const MAX_TERMS = 2000;

/** Whether a rule is written in terms of the term before it. */
export function usesPrevious(source: string): boolean {
  try {
    return freeSymbols(parseExpression(source)).includes('u');
  } catch {
    return false;
  }
}

export interface Sequence {
  ns: number[];
  /** What is plotted: the terms, or their running total. */
  values: number[];
  /** The terms themselves, whichever is plotted. */
  terms: number[];
  /** Set when there were more terms than it is sensible to draw. */
  cut: boolean;
  error: string | null;
}

/**
 * The points a rule makes, for n from `tMin` to `tMax`.
 *
 * Two kinds of rule, told apart by whether `u` is in it. `3n + 2` gives each
 * term from its place. `2u + 1` gives each from the one before, starting from
 * the first term in `source2`; there `n` is the place of the term it is worked
 * out *from*, which is how uₙ₊₁ = f(uₙ, n) is read.
 */
export function sequenceOf(e: ExpressionItem, scope: EvalScope): Sequence {
  const none = (error: string): Sequence => ({ ns: [], values: [], terms: [], cut: false, error });
  const { fn, error } = scope.compile2(e.source, 'n', 'u');
  if (error) return none(error);

  const recursive = usesPrevious(e.source);
  // Each term of a recursive rule is one after the last, so the gap is one.
  const step = recursive ? 1 : e.step;
  if (!(step > 0)) return none('The gap between one n and the next has to be more than zero.');
  if (!(e.tMax >= e.tMin)) return none('The last n has to come after the first.');

  let previous = NaN;
  if (recursive) {
    if (!e.source2.trim()) return none('This rule uses u, the term before, so it needs a first term.');
    const first = scope.compile0(e.source2);
    if (first.error) return none(`The first term: ${first.error}`);
    previous = first.fn();
  }

  // The small allowance keeps 0 to 1 in steps of 0.1 from losing its last term.
  const wanted = Math.floor((e.tMax - e.tMin) / step + 1e-9) + 1;
  const count = Math.min(wanted, MAX_TERMS);
  const ns: number[] = [];
  const terms: number[] = [];
  const values: number[] = [];
  let total = 0;
  for (let i = 0; i < count; i++) {
    const n = e.tMin + i * step;
    const term = recursive ? (i === 0 ? previous : fn(n - step, previous)) : fn(n, NaN);
    previous = term;
    total += term;
    ns.push(n);
    terms.push(term);
    values.push(e.runningTotal ? total : term);
  }
  return { ns, values, terms, cut: wanted > count, error: null };
}

// ------------------------------------------------------------------ error bars

/** The size of each error bar, from a rule in the point's own x and y. */
export function errorSizes(
  source: string,
  points: readonly (readonly [number, number])[],
  scope: EvalScope,
): { sizes: number[] | null; error: string | null } {
  if (!source.trim()) return { sizes: null, error: null };
  const { fn, error } = scope.compile2(source, 'x', 'y');
  if (error) return { sizes: null, error: `The error bars: ${error}` };
  return { sizes: points.map(([x, y]) => Math.abs(fn(x, y))), error: null };
}

// ------------------------------------------------------------------ words

/** A value as a label gives it: three significant figures unless told otherwise. */
export function spoken(value: number, figures = 3): string {
  if (!Number.isFinite(value)) return '—';
  const rounded = Number(value.toPrecision(Math.max(1, Math.min(15, figures))));
  // A true minus sign, and nothing that says "minus zero".
  return String(rounded === 0 ? 0 : rounded).replace(/^-/, '−');
}

/**
 * A label with its values filled in. `{a}` is the value of a to three
 * significant figures and `{a:2}` to two; anything that can be worked out can
 * go between the braces.
 */
export function labelText(text: string, scope: EvalScope): string {
  const filled = text.replace(PLACEHOLDER, (whole, inside: string) => {
    const asked = /^(.*):\s*(\d+)\s*$/.exec(inside);
    const source = asked ? asked[1] : inside;
    if (!source.trim()) return whole;
    const { fn, error } = scope.compile0(source);
    // Left as it was typed, which is the clearest way to say which part is wrong.
    return error ? whole : spoken(fn(), asked ? Number(asked[2]) : 3);
  });
  return typeset(filled);
}

const SUPERSCRIPT: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '-': '⁻', '−': '⁻', '+': '⁺', n: 'ⁿ',
};
const SUBSCRIPT: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', n: 'ₙ',
};

const swap = (text: string, table: Record<string, string>): string => [...text].map((c) => table[c] ?? c).join('');

/** Turns m/s^2 into m/s² and v_1 into v₁, which is how they are read but not how they are typed. */
export function typeset(text: string): string {
  return text
    .replace(/\^([-−+]?(?:\d+|n))(?![\d.\w])/g, (_, power: string) => swap(power, SUPERSCRIPT))
    .replace(/_(\d+|n)(?![\d.\w])/g, (_, index: string) => swap(index, SUBSCRIPT));
}

// ------------------------------------------------------------------ axes

export interface Quantity {
  name: string;
  unit: string;
}

/**
 * Takes "speed (m/s)" apart into its name and its unit.
 *
 * Also "speed / m s⁻¹" with spaces round the stroke, which is how A-level
 * papers write it, and "speed in m/s", which is how GCSE papers do.
 */
export function quantity(label: string): Quantity {
  const text = typeset(label.trim());
  const match =
    /^(.+?)\s*\(([^()]+)\)$/.exec(text) ?? /^(.+?)\s+\/\s+(.+)$/.exec(text) ?? /^(.+?)\s+in\s+(\S+)$/.exec(text);
  return match ? { name: match[1], unit: match[2].trim() } : { name: text, unit: '' };
}

/** The unit an area under the graph is in, or nothing if the axes have not said. */
export function areaUnit(axes: AxesConfig): string {
  const x = quantity(axes.xName).unit;
  const y = quantity(axes.yName).unit;
  return x && y ? `${y} × ${x}` : '';
}

/** Whether a piece of text can be read as an expression, for the panels. */
export function readingError(text: string): string | null {
  if (!text.trim()) return null;
  try {
    parseExpression(text);
    return null;
  } catch (err) {
    return err instanceof ExpressionError ? err.message : 'Could not read this';
  }
}
