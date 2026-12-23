import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearAutosave,
  decodeProject,
  encodeProject,
  openBeside,
  openLink,
  readAutosave,
  writeAutosave,
} from '../src/core/share';
import { makeProject, makeTab } from '../src/core/defaults';
import { deserialiseProject } from '../src/core/serialize';
import { EXAMPLES } from '../src/core/examples';
import type { ProjectFile } from '../src/core/types';

/* The link is the whole distribution mechanism for the web version: someone
 * sends it, someone else opens it, and if the encoding is wrong the recipient
 * sees a corrupt-file error for work that was perfectly fine when it left. So
 * it gets the same treatment as the physics — round-trip everything, including
 * the awkward inputs. */

function withTabs(...builders: (() => ProjectFile['tabs'][number])[]): ProjectFile {
  const project = makeProject();
  project.tabs = builders.map((b) => b());
  project.activeTabId = project.tabs[0].id;
  return project;
}

describe('share links', () => {
  it('round-trips a project exactly', async () => {
    const project = withTabs(
      () => EXAMPLES.find((e) => e.id === 'double-pendulum')!.build(),
      () => EXAMPLES.find((e) => e.id === 'rlc-ringing')!.build(),
      () => makeTab('statistics'),
    );
    project.meta.title = 'Shared work';

    const payload = await encodeProject(project);
    const { project: back, warnings } = deserialiseProject(await decodeProject(payload));

    expect(warnings).toEqual([]);
    expect(back.meta.title).toBe('Shared work');
    expect(back.tabs).toHaveLength(3);
    expect(back.tabs[0].mechanics.world).toEqual(project.tabs[0].mechanics.world);
    expect(back.tabs[1].circuits.world).toEqual(project.tabs[1].circuits.world);
  });

  it('leaves out only what opening it puts back', async () => {
    const project = withTabs(
      () => makeTab('waves'),
      () => {
        // A tab that has been something else keeps what was done there.
        const tab = makeTab('linear-algebra');
        tab.circuits = { ...tab.circuits, showCurrent: false };
        return tab;
      },
    );
    const text = await decodeProject(await encodeProject(project));
    const sent = JSON.parse(text).tabs as Record<string, unknown>[];
    expect(sent[0].waves).toBeDefined();
    expect(sent[0].machines).toBeUndefined();
    expect(sent[1].linalg).toBeDefined();
    expect(sent[1].circuits).toBeDefined();
    const { project: back, warnings } = deserialiseProject(text);
    expect(warnings).toEqual([]);
    expect(back.tabs[0].waves).toEqual(project.tabs[0].waves);
    expect(back.tabs[0].machines).toEqual(project.tabs[0].machines);
    expect(back.tabs[1].circuits.showCurrent).toBe(false);
  });

  it('compresses far enough to fit in a message', async () => {
    // Five tabs is a realistic piece of work, and every tab carries every
    // mode's settings. A link leaves out the ones never touched, and what is
    // left is repetitive, which is exactly what deflate is good at.
    const project = withTabs(
      () => makeTab('graphing'),
      () => makeTab('statistics'),
      () => makeTab('mechanics'),
      () => makeTab('circuits'),
      () => makeTab('monte-carlo'),
    );
    const raw = JSON.stringify(project).length;
    const encoded = (await encodeProject(project)).length;

    expect(raw).toBeGreaterThan(20_000);
    // A long way inside the 30,000 characters the share dialog warns at, and it
    // no longer creeps up every time a mode is added.
    expect(encoded).toBeLessThan(6_000);
    expect(encoded / raw).toBeLessThan(0.2);
  });

  it('survives characters that are not ASCII', async () => {
    const project = makeProject();
    project.meta.title = 'Pendel — θ₀ = 45°, naïve';
    project.meta.notes = 'μₖ = 0.25 · ∫ f(x) dx · 日本語';
    project.tabs[0].name = 'θ vs t';

    const back = deserialiseProject(await decodeProject(await encodeProject(project))).project;
    expect(back.meta.title).toBe('Pendel — θ₀ = 45°, naïve');
    expect(back.meta.notes).toBe('μₖ = 0.25 · ∫ f(x) dx · 日本語');
    expect(back.tabs[0].name).toBe('θ vs t');
  });

  it('produces a payload that is safe in a URL', async () => {
    const payload = await encodeProject(makeProject());
    // Base64url: no +, / or =, so nothing needs escaping and nothing is lost
    // by a chat client that decides to "helpfully" tidy the link.
    expect(payload).toMatch(/^[01][A-Za-z0-9_-]*$/);
    expect(encodeURIComponent(payload)).toBe(payload);
  });

  it('reads a link made by a browser without compression', async () => {
    // The prefix byte records which encoding was used, so a link made in an
    // older browser still opens in a new one and vice versa.
    const project = makeProject();
    project.meta.title = 'Uncompressed';
    const json = JSON.stringify(
      JSON.parse(await decodeProject(await encodeProject(project))),
    );
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);
    const legacy = `0${btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;

    const back = deserialiseProject(await decodeProject(legacy)).project;
    expect(back.meta.title).toBe('Uncompressed');
  });

  it('rejects a truncated link rather than opening half a project', async () => {
    const payload = await encodeProject(makeProject());
    await expect(decodeProject(payload.slice(0, Math.floor(payload.length / 2)))).rejects.toThrow();
  });
});

describe('autosave', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    // Node has no localStorage; the shim is enough to exercise the real code
    // path rather than mocking the module under test.
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
    });
  });

  it('writes and reads a project back', () => {
    const project = withTabs(() => EXAMPLES.find((e) => e.id === 'rc-charging')!.build());
    project.meta.title = 'Session';
    expect(writeAutosave(project)).toBe(true);

    const restored = readAutosave();
    expect(restored).not.toBeNull();
    expect(restored!.result.project.meta.title).toBe('Session');
    expect(restored!.result.project.tabs[0].circuits.world).toEqual(project.tabs[0].circuits.world);
    expect(restored!.savedAt).toBeGreaterThan(0);
  });

  it('returns nothing when there is nothing stored', () => {
    expect(readAutosave()).toBeNull();
  });

  it('survives a corrupted entry instead of refusing to start', () => {
    localStorage.setItem('manifold.session.v1', '{"project": "not json at all"');
    expect(readAutosave()).toBeNull();
    localStorage.setItem('manifold.session.v1', JSON.stringify({ project: 42 }));
    expect(readAutosave()).toBeNull();
  });

  it('reports a failure to store rather than throwing', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: () => null,
        setItem: () => {
          throw new DOMException('QuotaExceededError');
        },
        removeItem: () => {},
      },
    });
    expect(writeAutosave(makeProject())).toBe(false);
  });

  it('clears cleanly', () => {
    writeAutosave(makeProject());
    clearAutosave();
    expect(readAutosave()).toBeNull();
  });
});

/* Following a link used to replace whatever the browser was remembering, for
 * good. These are the promises that stopped it doing so. */
describe('opening a link beside existing work', () => {
  const example = (id: string) => () => EXAMPLES.find((e) => e.id === id)!.build();

  const lesson = (): ProjectFile => {
    const project = withTabs(example('rlc-ringing'), example('double-pendulum'));
    project.meta.title = 'A lesson';
    return project;
  };

  const homework = (): ProjectFile => {
    const project = withTabs(() => makeTab('statistics', 'Rabbits'), () => makeTab('fitting', 'Foxes'));
    project.meta.title = 'My homework';
    return project;
  };

  /** What the recipient's browser really has: the project after a trip through a link or the autosave. */
  const travelled = (project: ProjectFile): ProjectFile => deserialiseProject(JSON.stringify(project)).project;

  it('keeps every tab that was there, in order, and brings the new one to the front', () => {
    const own = homework();
    const shared = lesson();
    const { project, how } = openBeside(own, shared);

    expect(how).toBe('added');
    expect(project.meta.title).toBe('My homework');
    expect(project.tabs.slice(0, 2)).toEqual(own.tabs);
    expect(project.tabs.slice(2).map((t) => t.name)).toEqual(shared.tabs.map((t) => t.name));
    expect(project.activeTabId).toBe(project.tabs[2].id);
    expect(own.tabs).toHaveLength(2);
  });

  it('opens the tab the sender was looking at, not merely the first', () => {
    const shared = lesson();
    shared.activeTabId = shared.tabs[1].id;
    const { project } = openBeside(homework(), shared);
    expect(project.tabs.find((t) => t.id === project.activeTabId)?.name).toBe(shared.tabs[1].name);
  });

  it('gives the new tabs ids of their own, since a scene file always has the same ones', () => {
    const shared = lesson();
    const own = homework();
    own.tabs[0].id = shared.tabs[0].id;
    const { project } = openBeside(own, shared);
    expect(new Set(project.tabs.map((t) => t.id)).size).toBe(4);
    expect(project.activeTabId).toBe(project.tabs[2].id);
  });

  it('takes the place of the blank project the app starts with', () => {
    const { project, how } = openBeside(travelled(makeProject()), lesson());
    expect(how).toBe('alone');
    expect(project.meta.title).toBe('A lesson');
    expect(project.tabs).toHaveLength(2);
    expect(openBeside(null, lesson()).how).toBe('alone');
  });

  it('does not count a renamed or edited project as blank', () => {
    const renamed = makeProject();
    renamed.meta.title = 'Week 1';
    expect(openBeside(renamed, lesson()).how).toBe('added');

    const edited = makeProject();
    edited.tabs[0].expressions[0].source = 'x^3';
    expect(openBeside(edited, lesson()).how).toBe('added');
  });

  it('goes to the copy already open when the same scene is opened again', () => {
    const first = openBeside(homework(), travelled(lesson())).project;
    // Watched, moved round and clicked on since, none of which makes it different work.
    const watched = travelled(first);
    watched.activeTabId = watched.tabs[0].id;
    watched.tabs[2].timeline.t = 0.004;
    watched.tabs[2].viewport.xMax += 3;
    watched.tabs[2].circuits.selectedId = watched.tabs[2].circuits.world.elements[0].id;

    const again = openBeside(watched, travelled(lesson()));
    expect(again.how).toBe('already-open');
    expect(again.project.tabs).toEqual(watched.tabs);
    expect(again.project.activeTabId).toBe(watched.tabs[2].id);
  });

  it('opens the original again beside a copy that has been changed', () => {
    const first = openBeside(homework(), travelled(lesson())).project;
    const changed = travelled(first);
    changed.tabs[2].circuits.world.elements[0].values = { ...changed.tabs[2].circuits.world.elements[0].values, x: 1 };
    const again = openBeside(changed, travelled(lesson()));
    expect(again.how).toBe('added');
    expect(again.project.tabs).toHaveLength(5);
    expect(again.project.tabs[4].name).toBe(`${lesson().tabs[0].name} 2`);
    expect(again.project.tabs[2]).toEqual(changed.tabs[2]);
  });
});

describe('the link out of a lesson', () => {
  const base = 'https://example.org/manifold/';
  const payloadOf = (url: string) => url.slice(url.indexOf('#p=') + 3);

  it('carries every example exactly, though it leaves the defaults out', async () => {
    for (const example of EXAMPLES) {
      const project = withTabs(() => example.build());
      const { project: back, warnings } = deserialiseProject(await decodeProject(payloadOf(openLink(project, base))));
      const whole = deserialiseProject(JSON.stringify(project)).project;
      expect(warnings, example.id).toEqual([]);
      expect(openBeside(whole, back).how, example.id).toBe('already-open');
      // Which is allowed to overlook how the scene was being looked at, so:
      expect(back.tabs[0].name).toBe(whole.tabs[0].name);
      expect(back.tabs[0].viewport, example.id).toEqual(whole.tabs[0].viewport);
      expect(back.tabs[0].camera, example.id).toEqual(whole.tabs[0].camera);
      expect(back.tabs[0].timeline, example.id).toEqual(whole.tabs[0].timeline);
    }
  });

  it('starts at the app itself, not at the lesson view', () => {
    expect(openLink(makeProject(), base).startsWith(`${base}#p=0`)).toBe(true);
  });

  it('stays a sensible length without being compressed', () => {
    const project = withTabs(() => makeTab('graphing'), () => makeTab('circuits'), () => makeTab('waves'));
    expect(openLink(project, base).length).toBeLessThan(12_000);
  });
});
