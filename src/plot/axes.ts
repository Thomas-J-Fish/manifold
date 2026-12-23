import { quantity, typeset } from '../core/expressions';
import type { AxesConfig } from '../core/types';
import type { PlotScene } from './scene';

const noNumbers = (): string => '';

/**
 * What a tab's axis settings change about its plot, and nothing else.
 *
 * Laid over the scene a mode has made, so that a mode whose axes already mean
 * something keeps its own names wherever the person has not given others.
 */
export function axesOf(axes: AxesConfig): Partial<PlotScene> {
  const x = typeset(axes.xName.trim());
  const y = typeset(axes.yName.trim());
  return {
    // With neither numbers nor a name of its own an axis measures nothing,
    // and calling it x would say otherwise.
    ...(x || !axes.xNumbers ? { xLabel: x || undefined } : {}),
    ...(y || !axes.yNumbers ? { yLabel: y || undefined } : {}),
    ...(axes.xNumbers ? {} : { formatX: noNumbers }),
    ...(axes.yNumbers ? {} : { formatY: noNumbers }),
    keyPlace: axes.key,
  };
}

/** A value on one of the axes as a person would say it: "time 4.00 s". */
export function onAxis(name: string, fallback: string, value: string): string {
  const { name: what, unit } = quantity(name);
  return `${what || fallback} ${value}${unit && ` ${unit}`}`;
}
