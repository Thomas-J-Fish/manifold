import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math/random';
import { ELEMENTS } from '../src/core/chemistry/elements';
import { extendChain, NEUTRONS_EACH, rewindChain, startChain } from '../src/core/physics/chain';
import { daughterOf, decayTimes, describeAtom, EMITTED, ISOTOPES, jump, NUCLIDES, shells, stillThere, URANIUM_SERIES } from '../src/core/physics/nuclei';
import { countRate, counts, stopsAt, survives, transmission, type Bench } from '../src/core/physics/radiation';
import { beyond, closest, deflection, foilAngle, pathPast } from '../src/core/physics/rutherford';
import { NUCLEAR_VIEWS } from '../src/core/physics/nuclearViews';
import { makeProject, makeTab } from '../src/core/defaults';
import { deserialiseProject, serialiseProject } from '../src/core/serialize';

/* Atoms and nuclei against the tables, Rutherford's formula, and the sums that a
 * decay equation has to satisfy. */

describe('an atom', () => {
  it('is named by its protons, and is an ion when the electrons do not match', () => {
    expect(describeAtom({ protons: 11, neutrons: 12, electrons: 10 })).toMatchObject({ element: 'Sodium', mass: 23, charge: 1, written: 'Na⁺', share: 100 });
    expect(describeAtom({ protons: 8, neutrons: 8, electrons: 10 }).written).toBe('O²⁻');
    expect(describeAtom({ protons: 6, neutrons: 8, electrons: 6 }).share).toBeNull();
  });

  it('fills its shells two, eight, eight', () => {
    expect(shells(6)).toEqual([2, 4]);
    expect(shells(20)).toEqual([2, 8, 8, 2]);
    expect(shells(0)).toEqual([]);
  });

  it('has isotopes that average to the mass in the periodic table', () => {
    for (const [z, list] of Object.entries(ISOTOPES)) {
      const total = list.reduce((sum, [, share]) => sum + share, 0);
      expect(Math.abs(total - 100)).toBeLessThan(0.05);
      const mean = list.reduce((sum, [a, share]) => sum + a * share, 0) / total;
      expect(Math.abs(mean - ELEMENTS[Number(z) - 1].mass)).toBeLessThan(0.1);
    }
  });
});

describe('the levels of hydrogen', () => {
  it('give the lines that are seen', () => {
    // H-alpha, H-beta, H-gamma and Lyman-alpha, in air or a vacuum to a part in a thousand.
    for (const [a, b, nm] of [[2, 3, 656.3], [2, 4, 486.1], [2, 5, 434.0], [1, 2, 121.6]] as const) {
      expect(Math.abs(jump(a, b).wavelength / nm - 1)).toBeLessThan(0.001);
    }
    expect(jump(2, 3)).toMatchObject({ absorbs: true, kind: 'red' });
    expect(jump(3, 2)).toMatchObject({ absorbs: false, kind: 'red' });
    expect(jump(1, 2).kind).toBe('ultraviolet');
  });
});

describe('decays', () => {
  it('balance, top and bottom, and make the right element', () => {
    for (const n of NUCLIDES) {
      const child = daughterOf(n);
      expect(child.a + EMITTED[n.decays].a).toBe(n.a);
      expect(child.z + EMITTED[n.decays].z).toBe(n.z);
    }
    expect(daughterOf(NUCLIDES.find((n) => n.id === 'C-14')!)).toEqual({ a: 14, z: 7 });
    expect(daughterOf(NUCLIDES.find((n) => n.id === 'Ra-226')!)).toEqual({ a: 222, z: 86 });
  });

  it('lead from uranium-238 to lead-206 in fourteen steps', () => {
    expect(URANIUM_SERIES.length).toBe(15);
    URANIUM_SERIES.forEach((n, i) => {
      const next = URANIUM_SERIES[i + 1];
      if (!next) return;
      expect(next.a).toBe(n.a - EMITTED[n.decays!].a);
      expect(next.z).toBe(n.z - EMITTED[n.decays!].z);
    });
    expect(URANIUM_SERIES[14]).toMatchObject({ z: 82, a: 206, decays: null });
  });

  it('halve in every half-life, give or take what chance allows', () => {
    const random = new Rng(4);
    const times = decayTimes(100_000, 5, () => random.next());
    for (const halves of [1, 2, 3]) {
      const expected = 100_000 * 0.5 ** halves;
      expect(Math.abs(stillThere(times, 5 * halves) - expected)).toBeLessThan(5 * Math.sqrt(expected));
    }
  });
});

describe('an alpha and a nucleus', () => {
  it('turns by the angle Rutherford’s formula gives', () => {
    const head = closest(5.5, 79);
    expect(head).toBeCloseTo(41.4, 1);
    for (const miss of [15, 40, 90, 160]) {
      // Followed from a long way off, where the push has not begun.
      const path = pathPast(miss, head, 20_000);
      expect(Math.abs(path.turned - deflection(miss, head))).toBeLessThan(0.6);
    }
  });

  it('gets no closer than its energy lets it', () => {
    const head = closest(5.5, 79);
    const path = pathPast(0.001, head, 4000);
    expect(Math.min(...Array.from(path.x, (x, i) => Math.hypot(x, path.y[i])))).toBeCloseTo(head, 0);
    expect(path.turned).toBeGreaterThan(179);
  });

  it('goes straight through a pudding', () => {
    expect(pathPast(20, 41, 300, true).turned).toBe(0);
  });

  it('comes back from gold leaf about as rarely as Geiger and Marsden found', () => {
    // One in twenty thousand or so, for leaf of 0.4 µm and alphas of a few MeV.
    const one = 1 / beyond(90, 5.5, 79, 0.4);
    expect(one).toBeGreaterThan(15_000);
    expect(one).toBeLessThan(40_000);
    expect(beyond(90, 5.5, 79, 0.8)).toBeCloseTo(2 * beyond(90, 5.5, 79, 0.4), 12);
  });

  it('is dealt angles in those proportions', () => {
    const random = new Rng(9);
    const n = 400_000;
    let [ten, thirty] = [0, 0];
    for (let i = 0; i < n; i++) {
      const a = foilAngle(5.5, 79, 2, true, () => random.next());
      if (a > 10) ten++;
      if (a > 30) thirty++;
    }
    for (const [angle, count] of [[10, ten], [30, thirty]]) {
      const expected = n * beyond(angle, 5.5, 79, 2);
      expect(Math.abs(count - expected)).toBeLessThan(5 * Math.sqrt(expected));
    }
    for (let i = 0; i < 20_000; i++) expect(foilAngle(5.5, 79, 2, false, () => random.next())).toBeLessThan(3.01);
  });
});

describe('radiation and what stops it', () => {
  const b = (over: Partial<Bench>): Bench => ({ kind: 'alpha', absorber: 'none', thickness: 0, distance: 1, ...over });

  it('alpha: four centimetres of air, or a sheet of paper', () => {
    expect(transmission(b({ distance: 3 }))).toBeGreaterThan(0.99);
    expect(transmission(b({ distance: 4 }))).toBeCloseTo(0.5, 1);
    expect(transmission(b({ distance: 5 }))).toBeLessThan(0.001);
    expect(transmission(b({ absorber: 'paper', thickness: 0.1 }))).toBeLessThan(0.001);
  });

  it('beta: through paper, but not four and a bit millimetres of aluminium', () => {
    expect(transmission(b({ kind: 'beta', absorber: 'paper', thickness: 0.1 }))).toBeGreaterThan(0.9);
    expect(transmission(b({ kind: 'beta', absorber: 'aluminium', thickness: 3 }))).toBeLessThan(0.01);
    expect(transmission(b({ kind: 'beta', absorber: 'aluminium', thickness: 4.3 }))).toBe(0);
  });

  it('gamma: halved by every centimetre or so of lead', () => {
    // Half-value layer for cobalt-60: ln 2 / (0.05876 × 11.34) = 1.04 cm.
    expect(transmission(b({ kind: 'gamma', absorber: 'lead', thickness: 10.4, distance: 5 }))).toBeCloseTo(0.5, 2);
    expect(transmission(b({ kind: 'gamma', absorber: 'lead', thickness: 100, distance: 15 }))).toBeGreaterThan(0.001);
    expect(transmission(b({ kind: 'gamma', absorber: 'paper', thickness: 0.1 }))).toBeGreaterThan(0.999);
  });

  it('gets weaker as the square of the distance', () => {
    const rate = (distance: number) => countRate(b({ kind: 'gamma', distance }));
    expect(rate(20) / rate(40)).toBeCloseTo(4, 1);
  });

  it('stops each one where as many as should have stopped by then', () => {
    const bench = b({ kind: 'gamma', absorber: 'lead', thickness: 30, distance: 6 });
    const through = transmission(bench);
    expect(stopsAt(bench, through * 0.99)).toBe(Infinity);
    const half = stopsAt(bench, (1 + through) / 2);
    expect(half).toBeGreaterThan(1.2);
    expect(half).toBeLessThan(4.2);
    for (const kind of ['alpha', 'beta', 'gamma'] as const) expect(survives(kind, 0)).toBe(1);
  });

  it('counts at random about the right rate', () => {
    const total = counts(50, 200, new Rng(2));
    expect(Math.abs(total[2000] - 10_000)).toBeLessThan(500);
    for (let i = 1; i < total.length; i++) expect(total[i]).toBeGreaterThanOrEqual(total[i - 1]);
  });
});

describe('a chain reaction', () => {
  it('sends out neither more nor fewer neutrons than it says', () => {
    const run = startChain({ pile: 'nuclei', across: 14, sample: 1 });
    extendChain(run, 900, 0);
    const last = run.frames[899];
    // Every neutron is flying, got away, or went into a split: 1 + born = those three.
    const born = last.neutrons.length / 4 + last.escaped + last.splits - 1;
    expect(born / last.splits).toBeGreaterThan(NEUTRONS_EACH - 0.2);
    expect(born / last.splits).toBeLessThan(NEUTRONS_EACH + 0.2);
    expect(last.whole.reduce((sum, w) => sum + w, 0)).toBe(last.whole.length - last.splits);
  });

  it('loses more from a small lump', () => {
    const share = (across: number) => {
      let sum = 0;
      for (let sample = 1; sample <= 12; sample++) {
        const run = startChain({ pile: 'nuclei', across, sample });
        extendChain(run, 600, 0);
        sum += run.splits.length / run.frames[0].whole.length / 12;
      }
      return sum;
    };
    expect(share(14)).toBeGreaterThan(share(5) + 0.1);
  });

  it('grows with the rods out and dies with them in', () => {
    const after = (rods: number) => {
      const run = startChain({ pile: 'reactor', across: 0, sample: 2 });
      extendChain(run, 300, rods);
      return run.frames[299].neutrons.length / 4;
    };
    expect(after(0.2)).toBeGreaterThan(400);
    expect(after(0.85)).toBeLessThan(5);
  });

  it('goes on from the middle as it would have, and otherwise when the rods move', () => {
    const run = startChain({ pile: 'reactor', across: 0, sample: 3 });
    extendChain(run, 200, 0.57);
    const before = Array.from(run.frames[199].neutrons);
    rewindChain(run, 100);
    extendChain(run, 200, 0.57);
    expect(Array.from(run.frames[199].neutrons)).toEqual(before);
    rewindChain(run, 100);
    extendChain(run, 300, 1);
    expect(run.frames[299].neutrons.length / 4).toBeLessThan(6);
  });
});

describe('a saved scene', () => {
  it('comes back as it was, and nonsense is left out', () => {
    const tab = makeTab('nuclear', 'N');
    const reopened = (nuclear: unknown) => {
      const file = JSON.parse(serialiseProject({ ...makeProject(), tabs: [tab], activeTabId: tab.id }));
      file.tabs[0].nuclear = nuclear;
      return deserialiseProject(JSON.stringify(file)).project.tabs[0].nuclear;
    };
    const { nuclear } = makeTab('nuclear');
    nuclear.view = 'bench';
    nuclear.choices = { ...nuclear.choices, 'bench.source': 'gamma' };
    nuclear.taken = [{ distance: 3, count: 250 }];
    nuclear.dials = [{ id: 'bench.source', min: null, max: null }];
    expect(reopened(nuclear)).toEqual(nuclear);
    const back = reopened({ view: 'bomb', choices: { 'equation.nuclide': 'Kr-1' }, dials: [{ id: 'chain.fuse' }] });
    expect(back.view).toBe('atom');
    expect(back.choices['equation.nuclide']).toBe('Ra-226');
    expect(back.dials).toEqual([]);
  });

  it('starts every setting inside its own range', () => {
    for (const v of NUCLEAR_VIEWS) {
      for (const s of v.values) {
        expect(s.default).toBeGreaterThanOrEqual(s.min);
        expect(s.default).toBeLessThanOrEqual(s.max);
      }
      for (const c of v.choices) expect(c.options.map((o) => o.value)).toContain(c.default);
    }
  });
});
