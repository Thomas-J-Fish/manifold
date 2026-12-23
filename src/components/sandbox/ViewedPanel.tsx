import type { ReactNode } from 'react';
import { useStore } from '../../core/store';
import type { ViewSpec } from '../../core/physics/views';
import type { Dial, TabState, ViewedConfig, Viewport } from '../../core/types';
import { Callout, Collapsible, Field, SegmentedControl, Select, Toggle } from '../ui/controls';
import { DialField } from './DialField';
import { dialView, SettingFields } from './SettingFields';
import { fitsInARow, type DialView } from './Dials';

/** The pinned settings of whichever view is showing. */
export function viewedDials<V extends string>(cfg: ViewedConfig<V>, views: ViewSpec<V>[], hidden: (key: string) => boolean = () => false): DialView[] {
  const spec = views.find((v) => v.view === cfg.view);
  return cfg.dials.flatMap((dial): DialView[] => {
    const dot = dial.id.indexOf('.');
    const key = dial.id.slice(dot + 1);
    if (dial.id.slice(0, dot) !== cfg.view || hidden(key)) return [];
    const value = spec?.values.find((v) => v.key === key);
    if (value) return [dialView(dial, value, cfg.values[dial.id])];
    const choice = spec?.choices.find((c) => c.key === key);
    if (!choice) return [];
    return [{ id: dial.id, label: choice.label, text: '', value: 0, min: 0, max: 1, step: 1, log: false, toggle: false, pick: { options: choice.options, chosen: cfg.choices[dial.id] } }];
  });
}

/**
 * The panel of a mode made of several pictures: which one, its choices, its
 * numbers, and whatever else that mode has to add.
 */
export function ViewedPanel<V extends string>({
  tab,
  cfg,
  views,
  onChange,
  clocks,
  frames,
  hidden = () => false,
  display,
  children,
}: {
  tab: TabState;
  cfg: ViewedConfig<V>;
  views: ViewSpec<V>[];
  onChange: (patch: Partial<ViewedConfig<V>>) => void;
  /** How long each view runs for, and how fast. */
  clocks: Record<V, { seconds: number; speed: number }>;
  frames: Record<V, Viewport>;
  /** Settings that would do nothing as things stand. */
  hidden?: (key: string) => boolean;
  /** More switches, beside the one for the equations. */
  display?: ReactNode;
  children?: ReactNode;
}) {
  const patchActive = useStore((s) => s.patchActive);
  const fitViewport = useStore((s) => s.fitViewport);
  const commit = useStore((s) => s.commit);
  const spec = views.find((v) => v.view === cfg.view)!;
  const edit = (patch: Partial<ViewedConfig<V>>) => {
    commit();
    onChange(patch);
  };
  const setDials = (dials: Dial[]) => edit({ dials });
  const values = spec.values.filter((v) => !hidden(v.key));

  return (
    <>
      <Collapsible title="Show">
        <Select
          value={cfg.view}
          options={views.map((v) => ({ value: v.view, label: v.name }))}
          onChange={(next) => {
            const view = next as V;
            edit({ view, taken: [] });
            patchActive({ timeline: { ...tab.timeline, t: 0, playing: false, tMax: clocks[view].seconds, speed: clocks[view].speed } });
            fitViewport(frames[view]);
          }}
        />
        <Callout>{spec.blurb}</Callout>
        {spec.choices
          .filter((c) => !hidden(c.key))
          .map((c) => {
            const id = `${cfg.view}.${c.key}`;
            const pick = (value: string) => edit({ choices: { ...cfg.choices, [id]: value } });
            return (
              <DialField
                key={id}
                bare
                dial={cfg.dials.find((d) => d.id === id) ?? null}
                onDial={(dial) => setDials([...cfg.dials.filter((d) => d.id !== id), ...(dial ? [{ ...dial, id }] : [])])}
              >
                <Field label={c.label}>
                  {!fitsInARow(c.options) ? (
                    <Select value={cfg.choices[id]} options={c.options} onChange={pick} />
                  ) : (
                    <SegmentedControl value={cfg.choices[id]} options={c.options} onChange={pick} />
                  )}
                </Field>
              </DialField>
            );
          })}
      </Collapsible>

      {values.length > 0 && (
        <Collapsible title="Settings">
          <SettingFields
            specs={values}
            idOf={(v) => `${cfg.view}.${v.key}`}
            valueOf={(v) => cfg.values[`${cfg.view}.${v.key}`]}
            onChange={(v, value) => edit({ values: { ...cfg.values, [`${cfg.view}.${v.key}`]: value } })}
            dials={cfg.dials}
            onDials={setDials}
          />
        </Collapsible>
      )}

      {children}

      <Collapsible title="Display">
        {display}
        <Toggle label="Governing equations" checked={cfg.showEquations} onChange={(showEquations) => onChange({ showEquations } as Partial<ViewedConfig<V>>)} />
      </Collapsible>
    </>
  );
}
