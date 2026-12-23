/* The lesson view: one scene, inside somebody else's web page.
 *
 *   <iframe src="https://…/manifold/?embed=1#p=…"></iframe>
 *
 * A page that teaches with a scene wants the scene and nothing around it. It
 * also has to be safe to press every button in: a student who breaks the
 * circuit should be one click from the circuit they were given, and must never
 * find that a lesson page has replaced the work they had saved in Manifold.
 * So this view reads nothing from the browser's storage and writes nothing to
 * it. What a student changes lasts until the page is refreshed.
 *
 * What this file holds is the part with no interface in it: how the view is
 * asked for, and the few questions about a scene that only it needs answered.
 * The view itself is components/shell/LessonView.tsx.
 */

import { formulasOf } from './expressions';
import { MODE_BY_ID, type TabState } from './types';

const hasFlag = (name: string, search: string): boolean => new URLSearchParams(search).get(name) === '1';

/* The desktop app loads from a file and a test runs with no page at all, so
 * the address is asked for rather than assumed. */
const currentSearch = (): string => (typeof location === 'undefined' ? '' : location.search);

/** Whether this page was opened as a lesson view, with `?embed=1`. */
export function isEmbedded(search = currentSearch()): boolean {
  return hasFlag('embed', search);
}

/** `&controls=1`: start with the settings panel open, for a scene that is all sliders. */
export function controlsStartOpen(search = currentSearch()): boolean {
  return hasFlag('controls', search);
}

/**
 * Whether a turn of the wheel over a plot should zoom it.
 *
 * In the app, always. In a lesson, a student scrolling down the page passes
 * over every scene on it, and a plot that swallows the wheel stops the page
 * dead and wrecks the framing of the scene as well. There it takes ⌘ or Ctrl,
 * which is also how a browser reports a pinch on a trackpad.
 */
export function wheelZooms(e: { ctrlKey: boolean; metaKey: boolean }, embedded = isEmbedded()): boolean {
  return !embedded || e.ctrlKey || e.metaKey;
}

/** `time` standing alone, which is the name the clock goes by in an expression. */
const MENTIONS_TIME = /(^|[^\p{L}\p{N}_])time(?![\p{L}\p{N}_])/u;

/** Whether the clock reaches this tab's own algebra: a slider set to sweep, or
 *  `time` written into one of its formulas. `also` is any the mode adds. */
function sweeps(tab: TabState, also: string[] = []): boolean {
  if (tab.parameters.some((p) => p.animated)) return true;
  const formulas = tab.expressions
    .filter((e) => e.visible)
    .flatMap((e) => (e.kind === 'definition' ? [e.source] : formulasOf(e).map((f) => f.text)));
  return [...formulas, ...also].some((text) => MENTIONS_TIME.test(text));
}

/**
 * Whether pressing play would move anything in this tab.
 *
 * The app shows its clock in every mode that can use one. In a lesson a play
 * button that does nothing is a question the student cannot answer, so it is
 * offered only where the scene as it stands really runs.
 */
export function usesClock(tab: TabState): boolean {
  if (!MODE_BY_ID.get(tab.mode)?.supportsTimeline) return false;
  switch (tab.mode) {
    case 'graphing':
      return sweeps(tab);
    case 'geometry':
      return tab.geometry.runner !== null;
    case 'linear-algebra':
      return tab.linalg.view === 'transform2d' || tab.linalg.view === 'transform3d';
    case 'calculus':
      return tab.calculus.view === 'riemann' || tab.calculus.view === 'taylor' || sweeps(tab, [tab.calculus.f]);
    case 'dynamics':
      return tab.dynamics.view === 'orbit';
    case 'fields':
      return tab.fields.view !== 'vector' || tab.fields.display === 'particles' || sweeps(tab, [tab.fields.p, tab.fields.q]);
    case 'circuits':
      // A steady circuit still moves: the dots follow the charge.
      return tab.circuits.analysis === 'transient' || tab.circuits.showCurrent;
    case 'magnets':
      if (tab.magnets.view === 'magnets') return tab.magnets.pieces.some((p) => p.free);
      return tab.magnets.view !== 'charges' || tab.magnets.charges.some((p) => p.free);
    case 'machines':
      // A wire that has finished swinging has nothing left to do.
      return tab.machines.view !== 'wire';
    case 'rays':
      return tab.rays.view === 'earth' || (tab.rays.view === 'board' && tab.rays.showFronts);
    case 'heat':
      return true;
    case 'nuclear':
      return tab.nuclear.view !== 'atom' && tab.nuclear.view !== 'series';
    case 'ripples':
      return true;
    case 'forces':
      return true;
    case 'quantum':
      return tab.quantum.world.view === 'evolve';
    case 'waves':
      return tab.waves.world.view === 'propagate';
    case 'reactions':
      return tab.reactions.view === 'kinetics' || tab.reactions.view === 'equilibrium';
    case 'thermodynamics':
      return tab.thermodynamics.view === 'box' || tab.thermodynamics.view === 'speeds';
    case 'number-theory':
      return tab.numberTheory.view === 'primes' && tab.numberTheory.primeView === 'sieve';
    default:
      return true;
  }
}

/**
 * The same tab with the pointer put back to selecting.
 *
 * The part palettes are hidden until the settings are opened, and a scene left
 * on "Wire" with no palette to say so would lay wire wherever it was clicked.
 */
export function withSelectTool(tab: TabState): TabState {
  return {
    ...tab,
    mechanics: { ...tab.mechanics, tool: 'select' },
    circuits: { ...tab.circuits, tool: 'select' },
    quantum: { ...tab.quantum, tool: 'select' },
    magnets: { ...tab.magnets, tool: 'select' },
    rays: { ...tab.rays, tool: 'select' },
  };
}
