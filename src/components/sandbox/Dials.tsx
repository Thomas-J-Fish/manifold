import { SegmentedControl, Select, Slider, Toggle } from '../ui/controls';

/** Whether choices can stand side by side, every one of them readable. */
export const fitsInARow = (options: { label: string }[]): boolean => options.length < 4 && options.length * Math.max(...options.map((o) => o.label.length)) <= 34;

export interface DialView {
  id: string;
  label: string;
  /** The value as it should be written, unit and all. */
  text: string;
  value: number;
  min: number;
  max: number;
  step: number;
  log: boolean;
  /** An on–off choice rather than a range. */
  toggle: boolean;
  /** One of several things, rather than a number. */
  pick?: { options: { value: string; label: string }[]; chosen: string };
}

/**
 * The settings of an experiment that are there to be changed, next to the
 * readings they change.
 *
 * Everything can be altered from the panel, but the panel is also where parts
 * are added and removed. Someone who has been given a circuit and asked what
 * happens when it gets dark wants one slider, not a workshop.
 */
export function Dials({
  dials,
  onChange,
  onPick,
}: {
  dials: DialView[];
  onChange: (id: string, value: number) => void;
  onPick?: (id: string, value: string) => void;
}) {
  if (!dials.length) return null;
  return (
    <div className="space-y-2.5 border-b border-edge px-3 py-2.5" data-dials>
      {dials.map((d) =>
        d.pick ? (
          <div key={d.id} className="block" data-dial={d.id}>
            <span className="mb-1 block text-2xs text-ink-dim">{d.label}</span>
            {!fitsInARow(d.pick.options) ? (
              <Select value={d.pick.chosen} options={d.pick.options} onChange={(v) => onPick?.(d.id, v)} />
            ) : (
              <SegmentedControl value={d.pick.chosen} options={d.pick.options} onChange={(v) => onPick?.(d.id, v)} />
            )}
          </div>
        ) : d.toggle ? (
          <Toggle key={d.id} label={d.label} checked={d.value >= 0.5} onChange={(on) => onChange(d.id, on ? 1 : 0)} />
        ) : (
          <label key={d.id} className="block" data-dial={d.id}>
            <span className="mb-1 flex items-baseline justify-between gap-3 text-2xs">
              <span className="text-ink-dim">{d.label}</span>
              <span className="tabular-nums text-ink">{d.text}</span>
            </span>
            {d.log ? (
              <Slider
                value={Math.log10(Math.max(d.min, d.value))}
                min={Math.log10(d.min)}
                max={Math.log10(d.max)}
                step={0.01}
                onChange={(v) => onChange(d.id, 10 ** v)}
              />
            ) : (
              <Slider value={d.value} min={d.min} max={d.max} step={d.step} onChange={(v) => onChange(d.id, v)} />
            )}
          </label>
        ),
      )}
    </div>
  );
}
