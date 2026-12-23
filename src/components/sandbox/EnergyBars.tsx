import { STORE_COLOURS } from '../../core/physics/forces';
import type { Stores } from '../../core/physics/mechanics';
import { energyScale, joules, type StoreName } from '../../core/physics/energy';

const LABELS: Record<StoreName, string> = {
  chemical: 'Chemical',
  kinetic: 'Kinetic',
  gravitational: 'Gravitational',
  elastic: 'Elastic',
  thermal: 'Thermal',
};

/**
 * How the energy is shared out, right now.
 *
 * Every bar is on one scale, fixed for the whole run, so a bar half as long is
 * half as much energy whichever store it is and whenever it is looked at. The
 * last bar is the same amounts laid end to end. When nothing is being put in,
 * its length does not change however the colours inside it do, which is the
 * whole of the law of conservation of energy in one picture.
 */
export function EnergyBars({
  now,
  shown,
  largest,
  lowest,
  pushed,
}: {
  now: Stores;
  /** The stores this run ever uses, in the order to list them. */
  shown: StoreName[];
  /** The largest and most negative amounts anywhere in the run. */
  largest: number;
  lowest: number;
  /** Is anything pushing from outside, with no store of its own to draw on? */
  pushed: boolean;
}) {
  const { top, bottom } = energyScale(largest, lowest);
  const span = top - bottom || 1;
  const at = (v: number) => `${(100 * (Math.min(top, Math.max(bottom, v)) - bottom)) / span}%`;
  const width = (v: number) => `${(100 * Math.min(Math.abs(v), span)) / span}%`;

  // Laid end to end from zero. An amount below zero is drawn from zero the
  // other way, and takes its length off the far end of the rest.
  const pieces: { name: StoreName; from: number; to: number }[] = [];
  let end = 0;
  let below = 0;
  for (const name of shown) {
    const v = now[name] ?? 0;
    if (v >= 0) {
      pieces.push({ name, from: end, to: end + v });
      end += v;
    } else {
      pieces.push({ name, from: below + v, to: below });
      below += v;
    }
  }

  return (
    <div className="px-3 py-2.5" data-energy-bars>
      <h3 className="mb-1.5 text-xs font-semibold text-ink">Energy stores</h3>
      <div className="grid items-center gap-x-2 gap-y-1 text-2xs" style={{ gridTemplateColumns: 'max-content 1fr max-content' }}>
        {shown.map((name) => {
          const v = now[name] ?? 0;
          return (
            <Bar key={name} label={LABELS[name]} text={joules(v, span)} id={name} exact={v}>
              <span
                className="absolute inset-y-0 rounded-[2px]"
                style={{ left: at(Math.min(0, v)), width: width(v), background: STORE_COLOURS[name] }}
              />
              <Zero at={at(0)} show={bottom < 0} />
            </Bar>
          );
        })}
        <span className="col-span-3 my-0.5 h-px bg-edge" />
        <Bar label="Total" text={joules(now.total, span)} id="total" exact={now.total} strong>
          {pieces.map((p) => (
            <span
              key={p.name}
              className="absolute inset-y-0"
              style={{ left: at(p.from), width: width(p.to - p.from), background: STORE_COLOURS[p.name] }}
            />
          ))}
          <Zero at={at(0)} show={bottom < 0} />
        </Bar>
        {pushed && (
          <>
            <span className="text-ink-faint">Put in by pushes</span>
            <span />
            <span className="text-right tabular-nums text-ink-dim">{joules(now.work, span)}</span>
          </>
        )}
      </div>
    </div>
  );
}

function Bar({
  label,
  text,
  id,
  exact,
  strong = false,
  children,
}: {
  label: string;
  text: string;
  /** The unrounded amount goes in the page too: the bars can only show that the
   * total looks level, and a check needs to know that it is. */
  id: string;
  exact: number;
  strong?: boolean;
  children: React.ReactNode;
}) {
  return (
    <>
      <span className={strong ? 'font-semibold text-ink' : 'text-ink-dim'}>{label}</span>
      <span className="relative h-3 overflow-hidden rounded-[2px] bg-surface-2" data-store={id} data-joules={exact}>
        {children}
      </span>
      <span className={`text-right tabular-nums ${strong ? 'font-semibold text-ink' : 'text-ink'}`}>{text}</span>
    </>
  );
}

function Zero({ at, show }: { at: string; show: boolean }) {
  if (!show) return null;
  return <span className="absolute inset-y-0 w-px bg-ink-faint" style={{ left: at }} />;
}
