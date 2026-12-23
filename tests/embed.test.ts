import { describe, expect, it } from 'vitest';
import { controlsStartOpen, isEmbedded, usesClock, wheelZooms, withSelectTool } from '../src/core/embed';
import { makeParameter, makeTab } from '../src/core/defaults';
import { EXAMPLES } from '../src/core/examples';
import { MODES, type TabState } from '../src/core/types';

/* The lesson view is chosen by the address alone, and an address is typed by
 * hand into a web page. What it takes to ask for it is therefore exact. */
describe('asking for the lesson view', () => {
  it('needs embed=1 in the address', () => {
    expect(isEmbedded('?embed=1')).toBe(true);
    expect(isEmbedded('?controls=1&embed=1')).toBe(true);
    expect(isEmbedded('')).toBe(false);
    expect(isEmbedded('?embed=0')).toBe(false);
    expect(isEmbedded('?embedded=1')).toBe(false);
  });

  it('opens the settings only when told to', () => {
    expect(controlsStartOpen('?embed=1')).toBe(false);
    expect(controlsStartOpen('?embed=1&controls=1')).toBe(true);
  });

  it('is never on where there is no address at all', () => {
    expect(isEmbedded()).toBe(false);
  });
});

describe('the wheel in a lesson', () => {
  const bare = { ctrlKey: false, metaKey: false };

  it('scrolls the page, and zooms only with a key held or a pinch', () => {
    expect(wheelZooms(bare, true)).toBe(false);
    expect(wheelZooms({ ...bare, ctrlKey: true }, true)).toBe(true);
    expect(wheelZooms({ ...bare, metaKey: true }, true)).toBe(true);
  });

  it('always zooms in the app', () => {
    expect(wheelZooms(bare, false)).toBe(true);
  });
});

describe('whether a scene has a clock to offer', () => {
  const tabWith = (mode: TabState['mode'], change: (t: TabState) => void = () => {}): TabState => {
    const tab = makeTab(mode);
    change(tab);
    return tab;
  };

  it('is no wherever the app itself shows none', () => {
    for (const mode of MODES.filter((m) => !m.supportsTimeline)) {
      expect(usesClock(makeTab(mode.id)), mode.id).toBe(false);
    }
  });

  it('is no for a graph until something in it moves', () => {
    expect(usesClock(makeTab('graphing'))).toBe(false);
    const swept = tabWith('graphing', (t) => {
      t.parameters = [{ ...makeParameter('a', 1), animated: true }];
    });
    expect(usesClock(swept)).toBe(true);
    for (const [source, runs] of [
      ['sin(x - time)', true],
      ['time', true],
      ['sin(x) + lifetime', false],
      ['time_0 x', false],
    ] as const) {
      const tab = tabWith('graphing', (t) => {
        t.expressions[0].source = source;
      });
      expect(usesClock(tab), source).toBe(runs);
    }
  });

  it('ignores a formula that is not being drawn', () => {
    const tab = tabWith('graphing', (t) => {
      t.expressions[0].source = 'sin(x - time)';
      t.expressions[0].visible = false;
    });
    expect(usesClock(tab)).toBe(false);
  });

  it('is yes for a steady circuit only while its current is drawn', () => {
    const steady = (showCurrent: boolean) =>
      tabWith('circuits', (t) => {
        t.circuits.analysis = 'dc';
        t.circuits.showCurrent = showCurrent;
      });
    expect(usesClock(steady(true))).toBe(true);
    expect(usesClock(steady(false))).toBe(false);
  });

  it('follows the view in the modes where only some of them run', () => {
    const wave = (view: TabState['waves']['world']['view']) =>
      tabWith('waves', (t) => {
        t.waves.world.view = view;
      });
    expect(usesClock(wave('propagate'))).toBe(true);
    expect(usesClock(wave('rays'))).toBe(false);

    const gas = (view: TabState['thermodynamics']['view']) =>
      tabWith('thermodynamics', (t) => {
        t.thermodynamics.view = view;
      });
    expect(usesClock(gas('box'))).toBe(true);
    expect(usesClock(gas('cycle'))).toBe(false);

    const machine = (view: TabState['machines']['view']) =>
      tabWith('machines', (t) => {
        t.machines.view = view;
      });
    expect(usesClock(machine('coil'))).toBe(true);
    expect(usesClock(machine('wire'))).toBe(false);

    const light = (view: TabState['rays']['view'], showFronts = false) =>
      tabWith('rays', (t) => {
        t.rays.view = view;
        t.rays.showFronts = showFronts;
      });
    expect(usesClock(light('earth'))).toBe(true);
    expect(usesClock(light('board'))).toBe(false);
    expect(usesClock(light('board', true))).toBe(true);
    expect(usesClock(light('lens', true))).toBe(false);
  });

  it('never hides the clock from an example that opens already playing', () => {
    for (const example of EXAMPLES) {
      const tab = example.build();
      if (tab.timeline.playing) expect(usesClock(tab), example.id).toBe(true);
    }
  });
});

describe('hiding the palettes', () => {
  it('puts every bench back to selecting and changes nothing else', () => {
    const tab = makeTab('circuits');
    tab.circuits.tool = 'wire';
    tab.mechanics.tool = 'spring';
    const after = withSelectTool(tab);
    expect(after.circuits).toEqual({ ...tab.circuits, tool: 'select' });
    expect(after.mechanics).toEqual({ ...tab.mechanics, tool: 'select' });
    expect(after.id).toBe(tab.id);
  });
});
