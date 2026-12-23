/* A mode made of several pictures, each with a few numbers and choices to set.
 * The panel, the dials beside the readings, a new tab and the reading of a saved
 * file are all made from the same list, so none of them can miss one out. */

import type { ValueSpec } from './circuit';

export interface ChoiceSpec {
  key: string;
  label: string;
  default: string;
  options: { value: string; label: string }[];
}

export interface ViewSpec<V extends string> {
  view: V;
  name: string;
  blurb: string;
  values: ValueSpec[];
  choices: ChoiceSpec[];
}

/** Settings are kept as `view.key`, so that every view keeps its own. */
export const defaultValues = <V extends string>(views: ViewSpec<V>[]): Record<string, number> =>
  Object.fromEntries(views.flatMap((v) => v.values.map((s) => [`${v.view}.${s.key}`, s.default])));

export const defaultChoices = <V extends string>(views: ViewSpec<V>[]): Record<string, string> =>
  Object.fromEntries(views.flatMap((v) => v.choices.map((c) => [`${v.view}.${c.key}`, c.default])));
