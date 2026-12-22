import { useEffect, type RefObject } from 'react';
import type { PlotHandle } from '../plot/Plot2D';
import { isEmbedded } from '../../core/embed';
import { useStore } from '../../core/store';
import type { TabState, Viewport } from '../../core/types';

/* For each tab, the frame that was asked for and the one it was given.
 *
 * Fitting only ever widens. Fitted again from its own last answer, a view that
 * is made narrow and then wide, as a lesson's is every time the settings are
 * opened and shut, comes out larger each time and never comes back. So when
 * the box changes, the fit starts again from what was asked for.
 *
 * Only when the box changes. The width left for the plot depends on the axis
 * labels, and those depend on the frame, so starting again every time could
 * swing between two answers for ever; widening from the last one settles. */
const fitted = new Map<string, { asked: Viewport; given: Viewport; box: string }>();

const sameFrame = (a: Viewport, b: Viewport): boolean =>
  a.xMin === b.xMin && a.xMax === b.xMax && a.yMin === b.yMin && a.yMax === b.yMax;

/** The frame a tab was given before it was fitted to the box, if nobody has moved it since. */
export function askedFrame(tab: TabState): Viewport {
  const entry = fitted.get(tab.id);
  return entry && sameFrame(entry.given, tab.viewport) ? entry.asked : tab.viewport;
}

/**
 * Keeps one unit on x the same number of pixels as one unit on y.
 *
 * On a graph this is a preference. On a bench it is a correctness requirement:
 * with unequal scales a ball is drawn as an ellipse, a 45° ramp is not at 45°,
 * a circular pendulum arc becomes an oval, and a resistor's rectangle comes out
 * square. Every one of those quietly misinforms, and the first two make the
 * geometry on screen disagree with the geometry being simulated.
 *
 * By default the x range is authoritative and y is derived from it, so panning
 * and symmetric zooming leave the lock intact and only a deliberate one-axis
 * zoom (alt- or shift-scroll) can break it — at which point this pulls it back
 * on the next frame. The tolerance stops the correction from fighting
 * sub-pixel rounding and re-rendering forever.
 *
 * `mode: 'contain'` instead treats the requested rectangle as a minimum and
 * widens whichever axis needs it. That is what a diagram with a fixed shape in
 * it wants — a pole–zero plot has to show the whole unit circle, and deriving
 * y from x in a wide pane crops the top and bottom off it.
 *
 * A lesson always wants that. Its scene was framed in a full window and is
 * being shown in a box on a page, usually a wide, short one, where deriving y
 * would cut the bench off at the knees.
 */
export function useSquareScales(
  plotRef: RefObject<PlotHandle | null>,
  initial: Viewport,
  enabled = true,
  mode: 'derive-y' | 'contain' = 'derive-y',
): void {
  // Deliberately the quiet setter: relocking the scales is the app tidying up
  // after itself, not an edit, and it must not leave an unsaved-changes mark
  // on a project the user has only looked at.
  const fitViewport = useStore((s) => s.fitViewport);
  const contain = mode === 'contain' || isEmbedded();
  useEffect(() => {
    if (!enabled) return undefined;

    /* Read the viewport as it is *now*, not as it was when this render began.
     *
     * A mode that reframes itself — switching from a feasible region to a
     * constraint curve, say — does so in its own effect, which runs before
     * this one in the same commit. Squaring the argument passed in at render
     * time would then write the *old* rectangle back over the new one, and
     * because the reframe is keyed on the view it never runs again: the mode
     * silently keeps the previous view's frame. Taking the live value means
     * this only ever adjusts whatever the last word was. */
    const live = (): TabState | undefined => {
      const state = useStore.getState();
      return state.project.tabs.find((t) => t.id === state.project.activeTabId);
    };

    const apply = (): boolean => {
      const tab = live();
      const shown = tab?.viewport ?? initial;
      const box = plotRef.current?.boxKey?.() ?? '';
      const viewport = tab && contain && fitted.get(tab.id)?.box !== box ? askedFrame(tab) : shown;
      const aspect = plotRef.current?.plotAspect?.();
      /* The plot reports its aspect only once it has drawn, because the plot
       * area's width depends on how wide the axis labels turned out. On a
       * *moving* surface the next frame re-runs this effect and picks the
       * number up; on a still one — a pole–zero diagram, a lens — there is no
       * next frame, and without the retry below the scales stay unequal and
       * the unit circle is an ellipse for as long as the view is open. */
      if (!aspect || !Number.isFinite(aspect) || aspect <= 0) return false;

      const halfX = (viewport.xMax - viewport.xMin) / 2;
      const halfY = (viewport.yMax - viewport.yMin) / 2;
      if (halfX <= 0 || halfY <= 0) return true;

      const wanted = halfX * aspect;
      const cx = (viewport.xMin + viewport.xMax) / 2;
      const cy = (viewport.yMin + viewport.yMax) / 2;
      const next =
        contain && wanted < halfY
          ? // y is the binding constraint: keep it and widen x to match.
            { ...viewport, xMin: cx - halfY / aspect, xMax: cx + halfY / aspect }
          : { ...viewport, yMin: cy - wanted, yMax: cy + wanted };

      // Compared with what is on screen, which need not be what was asked for.
      const drift = Math.max(
        Math.abs(next.xMin - shown.xMin) / halfX,
        Math.abs(next.xMax - shown.xMax) / halfX,
        Math.abs(next.yMin - shown.yMin) / halfY,
        Math.abs(next.yMax - shown.yMax) / halfY,
      );
      if (drift < 0.005) return true;
      if (tab && contain) fitted.set(tab.id, { asked: askedFrame(tab), given: next, box });
      fitViewport(next);
      return true;
    };

    // A still surface is not redrawn by the app when its box changes shape, so
    // nothing would run this again; the plot says so itself.
    const stopWatching = plotRef.current?.onResize?.(apply);

    if (apply()) return stopWatching;
    // Bounded: a handful of frames, then give up rather than spin for ever on
    // a surface that never reports a box at all.
    let tries = 0;
    let frame = 0;
    const retry = () => {
      if (apply() || ++tries > 8) return;
      frame = requestAnimationFrame(retry);
    };
    frame = requestAnimationFrame(retry);
    return () => {
      cancelAnimationFrame(frame);
      stopWatching?.();
    };
  });
}
