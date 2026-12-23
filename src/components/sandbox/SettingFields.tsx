import type { ValueSpec } from '../../core/physics/circuit';
import type { Dial } from '../../core/types';
import { threeFigures } from '../../modes/circuitUnits';
import { NumberField, Slider, Toggle } from '../ui/controls';
import { DialField } from './DialField';
import type { DialView } from './Dials';

/** A setting as the dial beside the readings wants it. */
export function dialView(dial: Dial, spec: ValueSpec, value: number, name?: string): DialView {
  const min = dial.min ?? spec.min;
  const max = dial.max ?? spec.max;
  return {
    id: dial.id,
    label: name ? `${name}: ${spec.label.toLowerCase()}` : spec.label,
    text: `${threeFigures(value)}${spec.unit === '°' ? '°' : spec.unit ? ` ${spec.unit}` : ''}`,
    value,
    min,
    max,
    step: spec.step,
    log: (spec.log ?? false) && min > 0,
    toggle: spec.toggle !== undefined,
  };
}

/**
 * A list of settings, each a number to type, a slider and a pin that keeps it
 * beside the readings. Which settings there are is the physics file's business:
 * this only draws them.
 */
export function SettingFields({
  specs,
  idOf,
  valueOf,
  onChange,
  dials,
  onDials,
}: {
  specs: ValueSpec[];
  /** The name a setting's dial goes by. */
  idOf: (spec: ValueSpec) => string;
  valueOf: (spec: ValueSpec) => number;
  onChange: (spec: ValueSpec, value: number) => void;
  dials: Dial[];
  onDials: (dials: Dial[]) => void;
}) {
  return (
    <>
      {specs.map((spec) => {
        const id = idOf(spec);
        const value = valueOf(spec);
        const pin = {
          dial: dials.find((d) => d.id === id) ?? null,
          onDial: (dial: Dial | null) => onDials([...dials.filter((d) => d.id !== id), ...(dial ? [{ ...dial, id }] : [])]),
        };
        if (spec.toggle !== undefined) {
          return (
            <DialField key={id} bare {...pin}>
              <Toggle label={spec.label} hint={spec.toggle} checked={value >= 0.5} onChange={(on) => onChange(spec, on ? 1 : 0)} />
            </DialField>
          );
        }
        return (
          <DialField key={id} label={`${spec.label}${spec.unit ? ` (${spec.unit})` : ''}`} {...pin}>
            <NumberField value={value} step={spec.step} onChange={(v) => onChange(spec, v)} />
            <Slider value={value} min={spec.min} max={spec.max} step={spec.step} onChange={(v) => onChange(spec, v)} />
          </DialField>
        );
      })}
    </>
  );
}
