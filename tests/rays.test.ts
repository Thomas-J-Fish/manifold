import { describe, expect, it } from 'vitest';
import {
  aimAt,
  firstMeeting,
  followRay,
  lensImage,
  opticDial,
  opticValues,
  principalRays,
  raysFrom,
  reflectedShare,
  wavefronts,
  type Optic,
  type OpticKind,
} from '../src/core/physics/optics';
import { appearance, lightPath, nameOf, observer, share, WAVELENGTHS, type Tint } from '../src/core/physics/colour';
import { makeProject, makeTab } from '../src/core/defaults';
import { deserialiseProject, serialiseProject } from '../src/core/serialize';
import { alongRay, earthRay, firstArrival, shadows, speedAt } from '../src/core/physics/earth';

/* Light on a bench against Snell, Fresnel and the lens equation; colour against
 * the standard observer; and earthquake waves against the published tables. */

let n = 0;
const optic = (kind: OpticKind, x: number, y: number, values: Record<string, number> = {}, angle = 0): Optic => ({
  id: `o${n++}`,
  kind,
  x,
  y,
  angle,
  label: '',
  values: { ...opticValues(kind), ...values },
});
const rad = Math.PI / 180;

describe('at a surface', () => {
  it('a mirror sends a ray back at the angle it came', () => {
    const [m] = followRay([optic('mirror', 0, 0)], { x: -4, y: 3 }, { x: 0.8, y: -0.6 }, 600, false).meetings;
    expect(m.incidence).toBeCloseTo(Math.atan(4 / 3) / rad, 9);
    expect(m.reflection).toBeCloseTo(m.incidence, 12);
    expect(m.reflected!.x).toBeCloseTo(0.8, 12);
    expect(m.reflected!.y).toBeCloseTo(0.6, 12);
  });

  it('a block bends it by Snell’s law, and lets it out parallel to the way it came in', () => {
    for (const a of [10, 35, 60, 80]) {
      const way = { x: Math.sin(a * rad), y: -Math.cos(a * rad) };
      const trace = followRay([optic('block', 0, 0, { length: 60, width: 6, index: 1 })], { x: -8 * way.x, y: 3 - 8 * way.y }, way, 589, false);
      const glass = followRay([optic('block', 0, 0, { length: 60, width: 6, index: 1.5 })], { x: -8 * way.x, y: 3 - 8 * way.y }, way, 587.56, false);
      expect(trace.meetings[0].refraction).toBeCloseTo(a, 6);
      const [into, out] = glass.meetings;
      expect(Math.sin(into.incidence * rad) / Math.sin(into.refraction * rad)).toBeCloseTo(1.5, 9);
      expect(out.refraction).toBeCloseTo(into.incidence, 9);
      const last = glass.legs[glass.legs.length - 1];
      expect((last.x1 - last.x0) / Math.hypot(last.x1 - last.x0, last.y1 - last.y0)).toBeCloseTo(way.x, 9);
    }
  });

  it('is reflected totally past the critical angle and not before', () => {
    // From inside a semicircle, aimed at the middle of its flat face.
    const block = optic('half', 0, 0, { index: 1.5, radius: 5 });
    const critical = Math.asin(1 / 1.5) / rad;
    const shine = (a: number) => {
      const way = { x: Math.cos(a * rad), y: Math.sin(a * rad) };
      return followRay([block], { x: -8 * way.x, y: -8 * way.y }, way, 587.56, false).meetings;
    };
    const under = shine(critical - 0.5);
    // Straight in through the curve, not bent at all.
    expect(under[0].incidence).toBeCloseTo(0, 6);
    expect(under[1].total).toBe(false);
    expect(under[1].refraction).toBeGreaterThan(80);
    const over = shine(critical + 0.5);
    expect(over[1].total).toBe(true);
    expect(over[1].reflection).toBeCloseTo(critical + 0.5, 6);
    expect(over[1].refraction).toBeNaN();
  });

  it('splits the light as Fresnel says: 4% straight on at glass, and nothing gained or lost', () => {
    expect(reflectedShare(1, 1, 1, 1.5)).toBeCloseTo(0.04, 12);
    const trace = followRay([optic('block', 0, 0, { length: 60, index: 1.5 })], { x: 0, y: 8 }, { x: 0, y: -1 }, 587.56, true);
    const leaving = trace.legs.filter((l) => l.open).reduce((s, l) => s + l.ending, 0);
    expect(leaving).toBeCloseTo(1, 1);
    expect(leaving).toBeLessThanOrEqual(1.0001);
  });

  it('a tinted block takes the same share of what is left in every centimetre', () => {
    const trace = followRay([optic('block', 0, 0, { length: 60, width: 6, index: 1, absorbs: 10 })], { x: 0, y: 8 }, { x: 0, y: -1 }, 600, false);
    expect(trace.legs[trace.legs.length - 1].strength).toBeCloseTo(0.9 ** 6, 9);
  });

  it('a prism turns white light into colours, violet furthest', () => {
    const prism = optic('prism', 0, 0, { index: 1.62 });
    const turned = (nm: number) => {
      const trace = followRay([prism], { x: -8, y: -1.6 }, { x: Math.cos(0.35), y: Math.sin(0.35) }, nm, false);
      const last = trace.legs[trace.legs.length - 1];
      return Math.atan2(last.y1 - last.y0, last.x1 - last.x0);
    };
    expect(turned(420)).toBeLessThan(turned(550));
    expect(turned(550)).toBeLessThan(turned(680));
    expect(turned(680)).toBeLessThan(0.35);
  });

  it('a rough surface scatters rays that arrive together, each by the same law', () => {
    const rough = optic('mirror', 0, 0, { rough: 1 });
    const box = optic('box', -4, 5, { rays: 9, width: 3 }, -50);
    const ways = raysFrom(box).map((r) => followRay([rough], r.from, r.way, 600, false).meetings[0]);
    for (const m of ways) expect(m.reflection).toBeCloseTo(m.incidence, 9);
    const headings = ways.map((m) => Math.atan2(m.reflected!.y, m.reflected!.x));
    expect(Math.max(...headings) - Math.min(...headings)).toBeGreaterThan(0.4);
  });

  it('a glass lens brings rays near its middle to its focus', () => {
    const lens = optic('lens', 0, 0, { focal: 10, height: 6 });
    const crossing = (y: number) => {
      const legs = followRay([lens], { x: -8, y }, { x: 1, y: 0 }, 587.56, false).legs;
      const l = legs[legs.length - 1];
      return l.x0 - (l.y0 * (l.x1 - l.x0)) / (l.y1 - l.y0);
    };
    expect(crossing(0.2)).toBeCloseTo(10, 0);
    // And from further out, a little short of it.
    expect(crossing(2.5)).toBeLessThan(crossing(0.2));
    const spread = optic('lens', 0, 0, { focal: -10, height: 6 });
    const legs = followRay([spread], { x: -8, y: 0.2 }, { x: 1, y: 0 }, 587.56, false).legs;
    const l = legs[legs.length - 1];
    expect(l.x0 - (l.y0 * (l.x1 - l.x0)) / (l.y1 - l.y0)).toBeCloseTo(-10, 0);
  });
});

describe('moving the box', () => {
  it('keeps the point it shines at and changes the angle', () => {
    const block = optic('block', 0, 0);
    const box = optic('box', -6, 9, {}, -45);
    const before = firstMeeting([block, box], box)!;
    for (const a of [5, 30, 70]) {
      const after = firstMeeting([block, box], aimAt([block, box], box, a))!;
      expect(after.x).toBeCloseTo(before.x, 9);
      expect(after.y).toBeCloseTo(before.y, 9);
      expect(after.incidence).toBeCloseTo(a, 9);
      expect(Math.sign(after.incoming.x)).toBe(Math.sign(before.incoming.x));
    }
    expect(opticDial([block, box], `${box.id}.incidence`)?.value).toBeCloseTo(before.incidence, 9);
  });
});

describe('wavefronts', () => {
  it('are closer together in glass by its refractive index, and turn by Snell’s law', () => {
    const block = optic('block', 0, -10, { length: 60, width: 20, index: 1.5 });
    const box = optic('box', -6, 6, { width: 4 }, -45);
    const fronts = wavefronts([block, box], box, 1, 0, 30);
    const inside = fronts.filter((f) => f.every((p) => p.y < -0.5));
    expect(inside.length).toBeGreaterThan(3);
    const [a, b] = inside;
    const slope = Math.atan2(a[a.length - 1].y - a[0].y, a[a.length - 1].x - a[0].x);
    // Tilted from the surface by the angle of refraction.
    expect(Math.abs(slope) / rad).toBeCloseTo(Math.asin(Math.sin(45 * rad) / 1.5) / rad, 0);
    const gap = Math.abs((b[0].x - a[0].x) * Math.sin(slope) - (b[0].y - a[0].y) * Math.cos(slope));
    expect(gap).toBeCloseTo(1 / 1.5, 2);
  });
});

describe('the thin lens', () => {
  it('puts the image where 1/f = 1/u + 1/v says', () => {
    expect(lensImage(10, 30)).toMatchObject({ real: true, none: false });
    expect(lensImage(10, 30).v).toBeCloseTo(15, 9);
    expect(lensImage(10, 30).magnification).toBeCloseTo(-0.5, 9);
    expect(lensImage(10, 20).magnification).toBeCloseTo(-1, 9);
    // A magnifying glass, and a concave lens.
    expect(lensImage(10, 5)).toMatchObject({ real: false, v: -10, magnification: 2 });
    expect(lensImage(-10, 10).v).toBeCloseTo(-5, 9);
    expect(lensImage(-10, 10).magnification).toBeCloseTo(0.5, 9);
    expect(lensImage(10, 10).none).toBe(true);
  });

  it('has three rays that all pass through it', () => {
    for (const [f, u] of [[10, 30], [10, 14], [10, 6], [-10, 12]]) {
      const image = lensImage(f, u);
      const rays = principalRays(f, u, 3, 60);
      expect(rays.filter((r) => !r.dashed).length).toBe(3);
      for (const r of rays.filter((q) => q.dashed === !image.real)) {
        const [a, b] = r.points.slice(-2);
        const y = a.y + ((b.y - a.y) * (image.v - a.x)) / (b.x - a.x);
        expect(y).toBeCloseTo(3 * image.magnification, 6);
      }
    }
  });
});

describe('colour', () => {
  it('uses the standard observer: greenest at 555 nm', () => {
    const y = WAVELENGTHS.map((nm) => observer(nm)[1]);
    expect(WAVELENGTHS[y.indexOf(Math.max(...y))]).toBeGreaterThanOrEqual(550);
    expect(WAVELENGTHS[y.indexOf(Math.max(...y))]).toBeLessThanOrEqual(560);
    expect(observer(555)[1]).toBeCloseTo(1, 1);
  });

  const seen = (source: Tint, first: Tint, second: Tint, surface: Tint) => nameOf(appearance(lightPath(source, first, second, surface).reflected));
  it('gives everything its own colour in white light', () => {
    for (const tint of ['white', 'red', 'green', 'blue', 'yellow', 'cyan', 'magenta', 'black'] as Tint[]) expect(seen('white', 'white', 'white', tint)).toBe(tint);
  });

  it('makes a red thing black in green light, and a white thing green', () => {
    expect(seen('green', 'white', 'white', 'red')).toBe('black');
    expect(seen('green', 'white', 'white', 'white')).toBe('green');
    expect(seen('white', 'red', 'white', 'yellow')).toBe('red');
    expect(seen('white', 'green', 'white', 'yellow')).toBe('green');
    expect(seen('white', 'blue', 'white', 'yellow')).toBe('black');
  });

  it('lets next to nothing through two filters of different primary colours', () => {
    expect(seen('white', 'red', 'green', 'white')).toBe('black');
    expect(seen('white', 'yellow', 'cyan', 'white')).toBe('green');
    expect(share('red', 700)).toBeGreaterThan(0.99);
    expect(share('red', 520)).toBeLessThan(0.01);
  });
});

describe('the Earth', () => {
  it('has PREM’s speeds, at the tops and bottoms of its layers', () => {
    // Table A.1 of Dziewonski and Anderson, 1981.
    const table: [number, number, number][] = [
      [6346.5, 8.11, 4.49], [6200, 8.02, 4.44], [5970, 9.13, 4.93], [5771, 10.16, 5.52], [5700, 10.75, 5.95], [3481, 13.72, 7.26], [3480, 8.06, 0], [1222, 10.36, 0], [1221.5, 11.03, 3.5], [100, 11.26, 3.67],
    ];
    for (const [r, p, s] of table) {
      expect(speedAt('P', r)).toBeCloseTo(p, 1);
      expect(speedAt('S', r)).toBeCloseTo(s, 1);
    }
  });

  it('is crossed in the times the USGS gives, to about one per cent', () => {
    // For a source 33 km down, which is a few seconds quicker than the surface.
    const table: [number, number, number][] = [[30, 365.5, 662.1], [60, 603.2, 1094.1], [90, 776.1, 1426.8]];
    for (const [d, p, s] of table) {
      expect(firstArrival('P', d)! / p).toBeGreaterThan(0.995);
      expect(firstArrival('P', d)! / p).toBeLessThan(1.02);
      expect(firstArrival('S', d)! / s).toBeGreaterThan(0.99);
      expect(firstArrival('S', d)! / s).toBeLessThan(1.02);
    }
    // Straight through the middle takes twenty minutes and a bit.
    expect(firstArrival('P', 179.5, true)! / 60).toBeCloseTo(20.2, 0);
  });

  it('has shadows: a ring for P, and everything beyond for S', () => {
    const z = shadows();
    expect(z.pFrom).toBeGreaterThan(95);
    expect(z.pFrom).toBeLessThan(104);
    expect(z.pTo).toBeGreaterThan(138);
    expect(z.pTo).toBeLessThan(147);
    expect(z.sFrom).toBeGreaterThan(95);
    expect(z.sFrom).toBeLessThan(105);
    expect(firstArrival('P', 120)).toBeNull();
    expect(firstArrival('P', 160)).not.toBeNull();
    for (const d of [110, 150, 175]) expect(firstArrival('S', d)).toBeNull();
  });

  it('bends rays back up to the surface, as deep on the way as p allows', () => {
    const ray = earthRay('P', 30);
    expect(ray.radius[ray.radius.length - 1]).toBeCloseTo(6371, 6);
    const deepest = Math.min(...ray.radius);
    expect(alongRay(ray, ray.time[ray.time.length - 1] / 2)!.radius).toBeLessThan(deepest + 60);
    expect(earthRay('S', 10).arrives).toBeNull();
  });
});

describe('a semicircular block', () => {
  const shone = (incidence: number) => {
    const a = incidence * rad;
    return [optic('half', 0, 0, { radius: 5 }, 90), optic('box', 9 * Math.sin(a), -9 * Math.cos(a), {}, 90 + incidence)];
  };

  it('is measured at its flat side, which light reaches without being bent', () => {
    const [half, box] = shone(35);
    const met = firstMeeting([half, box], box)!;
    expect(Math.hypot(met.x, met.y)).toBeLessThan(1e-9);
    expect(met.incidence).toBeCloseTo(35, 9);
    expect(Math.sin(met.refraction * rad)).toBeCloseTo(1.5 * Math.sin(35 * rad), 2);
  });

  it('lets nothing out past the critical angle', () => {
    const critical = Math.asin(1 / 1.5) / rad;
    for (const [angle, total] of [[critical - 0.1, false], [critical + 0.1, true]] as const) {
      const [half, box] = shone(20);
      const [, turned] = opticDial([half, box], `${box.id}.incidence`)!.set(angle);
      const met = firstMeeting([half, turned], turned)!;
      expect(met.incidence).toBeCloseTo(angle, 6);
      expect(met.total).toBe(total);
    }
  });

  it('is measured where light lands when that is the flat side', () => {
    const half = optic('half', 0, 0, { radius: 5 }, 90);
    const box = optic('box', 0, 9, {}, -90);
    expect(firstMeeting([half, box], box)!.y).toBeCloseTo(0, 9);
  });
});

describe('a saved bench', () => {
  const reopened = (rays: unknown) => {
    const tab = makeTab('rays', 'R');
    const file = JSON.parse(serialiseProject({ ...makeProject(), tabs: [tab], activeTabId: tab.id }));
    file.tabs[0].rays = rays;
    return deserialiseProject(JSON.stringify(file)).project.tabs[0].rays;
  };

  it('comes back as it was', () => {
    const { rays } = makeTab('rays');
    rays.optics = [optic('box', -5, 5, { white: 1 }, -45), optic('prism', 0, 0, { index: 1.62 })];
    rays.choices = { ...rays.choices, 'colour.surface': 'blue' };
    rays.taken = [{ incidence: 30, reflection: 30, refraction: 19.5 }];
    rays.dials = [{ id: `${rays.optics[0].id}.incidence`, min: 0, max: 80 }];
    expect(reopened(rays)).toEqual(rays);
  });

  it('can be written by hand, and nonsense in it is put right', () => {
    const back = reopened({
      view: 'board',
      optics: [
        { id: 'box', kind: 'box', x: -6, y: 6, angle: -45 },
        { id: 'glass', kind: 'block', x: 0, y: 0, values: { index: 0.2, width: 'wide' } },
        { id: 'what', kind: 'hologram' },
      ],
      dials: [{ id: 'box.incidence' }, { id: 'glass.index' }, { id: 'glass.colour' }],
    });
    expect(back.optics.map((o) => o.id)).toEqual(['box', 'glass']);
    expect(back.optics[1].values.index).toBe(1);
    expect(back.optics[1].values.width).toBe(opticValues('block').width);
    expect(back.dials.map((d) => d.id)).toEqual(['box.incidence', 'glass.index']);
    expect(back.values['lens.focal']).toBeGreaterThan(0);
    // Every ray still ends somewhere.
    const [ray] = raysFrom(back.optics[0]);
    expect(followRay(back.optics, ray.from, ray.way, 600, true).legs.length).toBeGreaterThan(0);
  });
});
