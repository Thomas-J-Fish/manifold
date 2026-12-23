import { useMemo } from 'react';
import { ProbePlot } from './ProbePlot';
import { Button, IconButton, Select } from '../ui/controls';
import { IconClose } from '../ui/Icons';
import { axisUnit, columnOfFigures } from '../../modes/circuitUnits';

export interface Column {
  id: string;
  label: string;
  unit: string;
  /** Never written with a k or an m in front. */
  plain?: boolean;
  colour: string;
}

/** What a column is written in. Below a microamp there is no meter on the bench
 * that would show anything, so it goes down as nought milliamps. And one that
 * runs from 30 000 Ω down to 400 Ω stays in ohms, where both can be read. */
function scaleOf(c: Column, rows: Record<string, number>[]): { unit: string; times: number } {
  const largest = Math.max(0, ...rows.map((r) => Math.abs(r[c.id])).filter(Number.isFinite));
  if (largest === 0 || (largest >= 1 && largest < 1e5)) return { unit: c.unit, times: 1 };
  return axisUnit(Math.max(largest, 1e-6), c);
}

/**
 * Readings taken by hand: set the circuit, press the button, write down what
 * the meters say, set it again.
 *
 * The app could sweep the supply and draw the whole curve in one go, and in
 * "Over time" it will. This is for when the taking of the readings is the
 * lesson. The table is written the way a student is asked to write one, each
 * column to a fixed number of decimal places, and the graph is only ever of the
 * points that have been taken. Nothing is joined up: deciding what line belongs
 * there is the next thing they are asked to do.
 *
 * The graph comes before the table because it is what each new reading adds to,
 * and in a lesson there may only be room for one of them without scrolling.
 */
export function TakenReadings({
  columns,
  rows,
  across,
  up,
  onAxes,
  onTake,
  onRemove,
  onClear,
}: {
  columns: Column[];
  rows: Record<string, number>[];
  /** Column ids of the two axes. */
  across: string;
  up: string;
  onAxes: (axes: { across?: string; up?: string }) => void;
  onTake: () => void;
  onRemove: (index: number) => void;
  onClear: () => void;
}) {
  const x = columns.find((c) => c.id === across) ?? columns[0];
  const y = columns.find((c) => c.id === up && c.id !== x?.id) ?? columns.find((c) => c.id !== x?.id);

  const scales = useMemo(() => new Map(columns.map((c) => [c.id, scaleOf(c, rows)])), [columns, rows]);
  const scaled = (row: Record<string, number>, c: Column) => (row[c.id] ?? NaN) * (scales.get(c.id)?.times ?? 1);

  const points = useMemo(() => {
    if (!x || !y) return null;
    const both = rows.filter((r) => Number.isFinite(r[x.id]) && Number.isFinite(r[y.id]));
    return {
      xs: Float64Array.from(both, (r) => scaled(r, x)),
      ys: Float64Array.from(both, (r) => scaled(r, y)),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- scaled is only scales
  }, [rows, x, y, scales]);

  const figures = useMemo(
    () => new Map(columns.map((c) => [c.id, columnOfFigures(rows.map((r) => scaled(r, c)))])),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- scaled is only scales
    [columns, rows, scales],
  );

  if (!columns.length) return null;
  const name = (c: Column) => {
    const unit = scales.get(c.id)?.unit;
    return unit ? `${c.label} (${unit})` : c.label;
  };

  return (
    <div className="border-b border-edge" data-taken-readings>
      <div className="flex items-center gap-2 px-3 py-2.5">
        <Button variant="accent" className="flex-1" onClick={onTake}>
          Take a reading
        </Button>
        {rows.length > 0 && <Button onClick={onClear}>Clear</Button>}
      </div>

      {rows.length > 0 && x && y && points && (
        <>
          <ProbePlot
            traces={[{ id: 'taken', label: '', unit: name(y), colour: y.colour, xs: points.xs, ys: points.ys }]}
            xLabel={name(x)}
            cursorTime={null}
            height={220}
            marks
          />
          {columns.length > 2 && (
            <div className="flex gap-2 px-3 pb-1">
              {(
                [
                  ['Up', y.id, (id: string) => onAxes({ up: id })],
                  ['Across', x.id, (id: string) => onAxes({ across: id })],
                ] as const
              ).map(([side, value, change]) => (
                <div key={side} className="min-w-0 flex-1">
                  <span className="field-label">{side}</span>
                  <Select value={value} onChange={change} options={columns.map((c) => ({ value: c.id, label: name(c) }))} />
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {rows.length > 0 && (
        <div className="px-3 pb-2 pt-1">
          <table className="w-full text-2xs tabular-nums">
            <thead>
              <tr className="text-ink-faint">
                {columns.map((c) => (
                  <th key={c.id} className="py-1 pr-2 text-right font-normal leading-tight">
                    {name(c)}
                  </th>
                ))}
                <th className="w-5" />
              </tr>
            </thead>
            <tbody>
              {rows.map((_, i) => (
                <tr key={i} className="border-t border-edge text-ink">
                  {columns.map((c) => (
                    <td key={c.id} className="py-0.5 pr-2 text-right">
                      {figures.get(c.id)?.[i]}
                    </td>
                  ))}
                  <td>
                    <IconButton title="Cross this one out" onClick={() => onRemove(i)}>
                      <IconClose size={11} />
                    </IconButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
