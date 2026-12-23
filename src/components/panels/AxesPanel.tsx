import { useStore } from '../../core/store';
import type { AxesConfig, KeyPlace, TabState } from '../../core/types';
import { Collapsible, Field, Row, Select, Toggle } from '../ui/controls';

const KEY_PLACES: { value: KeyPlace; label: string }[] = [
  { value: 'top-right', label: 'Top right' },
  { value: 'top-left', label: 'Top left' },
  { value: 'bottom-right', label: 'Bottom right' },
  { value: 'bottom-left', label: 'Bottom left' },
  { value: 'hidden', label: 'Hidden' },
];

/**
 * What the axes say, and where the key goes.
 *
 * Graph paper calls its axes x and y; a graph of something does not. `names`
 * are what they are called when these are left blank, shown in the boxes so
 * that it is clear blank is a choice.
 */
export function AxesPanel({ tab, names = ['x', 'y'] }: { tab: TabState; names?: [string, string] }) {
  const patchActive = useStore((s) => s.patchActive);
  const { axes } = tab;
  const set = (patch: Partial<AxesConfig>) => patchActive({ axes: { ...axes, ...patch } });

  return (
    <Collapsible title="Axes and key" defaultOpen={false}>
      <Row>
        <div className="flex-1">
          <span className="field-label">Across</span>
          <input
            className="input-base"
            data-testid="x-axis-name"
            aria-label="Name of the x axis"
            value={axes.xName}
            placeholder={axes.xNumbers ? names[0] : 'no name'}
            onChange={(e) => set({ xName: e.target.value })}
          />
        </div>
        <div className="flex-1">
          <span className="field-label">Up</span>
          <input
            className="input-base"
            data-testid="y-axis-name"
            aria-label="Name of the y axis"
            value={axes.yName}
            placeholder={axes.yNumbers ? names[1] : 'no name'}
            onChange={(e) => set({ yName: e.target.value })}
          />
        </div>
      </Row>
      <p className="text-2xs leading-relaxed text-ink-faint">
        Give the unit in brackets: <span className="font-mono">speed (m/s)</span>. Type{' '}
        <span className="font-mono">m/s^2</span> for m/s².
      </p>
      <Toggle label="Numbers across" checked={axes.xNumbers} onChange={(xNumbers) => set({ xNumbers })} />
      <Toggle
        label="Numbers up"
        hint="Turn both off for a sketch graph."
        checked={axes.yNumbers}
        onChange={(yNumbers) => set({ yNumbers })}
      />
      <Field label="Key">
        <Select value={axes.key} onChange={(key) => set({ key })} options={KEY_PLACES} />
      </Field>
    </Collapsible>
  );
}
