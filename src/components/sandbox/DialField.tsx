import type { ReactNode } from 'react';
import type { Dial } from '../../core/types';
import { IconButton } from '../ui/controls';
import { IconTarget } from '../ui/Icons';

/**
 * A setting that can be kept beside the readings as well, where someone using
 * the scene can reach it without opening this panel. Narrowing its ends is
 * how a scene keeps a student between 0 and 6 V.
 */
export function DialField({
  label,
  hint,
  dial,
  onDial,
  bare = false,
  children,
}: {
  label?: string;
  hint?: string;
  dial: Dial | null;
  onDial: (dial: Dial | null) => void;
  /** The setting has a label of its own, and no range to narrow. */
  bare?: boolean;
  children: ReactNode;
}) {
  // Labels are set in capitals, and a unit must not be: mm is not MM.
  const [name, unit] = label?.split(/(?= \()/) ?? [];
  return (
    <div className="space-y-1">
      <div className={bare ? 'flex items-start gap-2' : 'flex items-center gap-2'}>
        {bare ? (
          <div className="min-w-0 flex-1">{children}</div>
        ) : (
          <span className="field-label flex-1">
            {name}
            {unit && <span className="normal-case">{unit}</span>}
          </span>
        )}
        <IconButton
          title={dial ? 'Take this away from beside the readings' : 'Keep this beside the readings'}
          active={!!dial}
          onClick={() => onDial(dial ? null : { id: '', min: null, max: null })}
        >
          <IconTarget size={13} />
        </IconButton>
      </div>
      {!bare && children}
      {hint && <span className="block text-2xs leading-snug text-ink-faint">{hint}</span>}
      {dial && !bare && (
        <div className="flex items-center gap-1.5 text-2xs text-ink-faint">
          <span className="shrink-0">Beside the readings, from</span>
          <DialEnd value={dial.min} onChange={(min) => onDial({ ...dial, min })} />
          <span>to</span>
          <DialEnd value={dial.max} onChange={(max) => onDial({ ...dial, max })} />
        </div>
      )}
    </div>
  );
}

/** One end of a dial. Empty is the part's own limit. */
function DialEnd({ value, onChange }: { value: number | null; onChange: (value: number | null) => void }) {
  return (
    <input
      type="number"
      className="w-14 rounded border border-edge bg-surface-1 px-1.5 py-0.5 text-2xs text-ink"
      placeholder="any"
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
    />
  );
}
