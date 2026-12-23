/* Two ways a project survives without a server: the browser remembers the last
 * one, and a link carries a whole project inside itself.
 *
 * Neither needs an account, a database or a privacy policy, which is the
 * entire point. A student's work stays on their own machine, and a link they
 * send a friend contains the work rather than pointing at a copy of it that
 * someone has to host, back up and eventually delete.
 *
 * The link puts the project in the URL *fragment*, after the `#`. Fragments
 * are never sent to the server, so even a hosted copy of Manifold never
 * receives what anybody built — the browser strips it before the request goes
 * out. That is a stronger privacy guarantee than any policy could offer, and
 * it comes for free from where the data is put.
 */

import { makeProject, makeTab, uid } from './defaults';
import { deserialiseProject, serialiseProject, type LoadResult } from './serialize';
import type { ProjectFile, TabMode, TabState } from './types';

const AUTOSAVE_KEY = 'manifold.session.v1';
const SHARE_PREFIX = '#p=';

/* Roughly where browsers and, more importantly, chat apps stop coping with a
 * URL. Beyond this the honest answer is "send the file instead" rather than a
 * link that silently truncates in the middle of a message. */
const MAX_SHARE_URL = 30_000;

// ------------------------------------------------------------------ encoding

const toBase64Url = (bytes: Uint8Array): string => {
  let binary = '';
  // A chunked loop rather than spreading into String.fromCharCode: a project
  // of any size blows the argument limit and throws a RangeError that looks
  // like a corrupt document.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromBase64Url = (text: string): Uint8Array<ArrayBuffer> => {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

async function through(stream: ReadableStream<Uint8Array>): Promise<Uint8Array<ArrayBuffer>> {
  const chunks: Uint8Array[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

const hasCompression = () => typeof CompressionStream === 'function';

/**
 * Compresses text with raw deflate where the browser has it.
 *
 * A Manifold project is extremely repetitive JSON, so deflate takes it down by
 * roughly nine tenths, which is the difference between a shareable link and one
 * that will not fit in a message. The `1` or `0` prefix records which of the
 * two encodings was used, so a link made in one browser opens in another.
 */
export async function encodeProject(project: ProjectFile): Promise<string> {
  const text = serialiseProject({ ...project, tabs: project.tabs.map(withoutUntouched) });
  const bytes = new TextEncoder().encode(text) as Uint8Array<ArrayBuffer>;
  if (!hasCompression()) return `0${toBase64Url(bytes)}`;
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return `1${toBase64Url(await through(stream))}`;
}

export async function decodeProject(payload: string): Promise<string> {
  const compressed = payload.startsWith('1');
  const bytes = fromBase64Url(payload.slice(1));
  if (!compressed) return new TextDecoder().decode(bytes);
  if (typeof DecompressionStream !== 'function') {
    throw new Error('This browser cannot read compressed links. Try Chrome, Edge, Firefox or Safari 16.4 or newer.');
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new TextDecoder().decode(await through(stream));
}

/** The settings a tab's own mode reads, where the two names differ. */
const OWN: Partial<Record<TabMode, keyof TabState>> = {
  'linear-algebra': 'linalg',
  'monte-carlo': 'monteCarlo',
  'number-theory': 'numberTheory',
};

/** Every mode's settings, and nothing that belongs to the tab as a whole. */
const SHARED = new Set(['viewport', 'camera', 'timeline', 'axes', 'expressions', 'parameters']);

/**
 * A tab without the settings of modes it has never been.
 *
 * Every tab carries every mode's settings, so that changing its mode and back
 * loses nothing. In a link that is two dozen blocks nobody has touched, and it
 * grows with every mode added. Opening a file fills in whatever is missing with
 * the defaults, which is what these are, so they need not be sent.
 */
function withoutUntouched(tab: TabState): TabState {
  const fresh = makeTab(tab.mode);
  const own = OWN[tab.mode] ?? tab.mode;
  return Object.fromEntries(
    Object.entries(tab).filter(
      ([key, value]) =>
        key === own || SHARED.has(key) || typeof value !== 'object' || canonical(value) !== canonical(fresh[key as keyof TabState]),
    ),
  ) as unknown as TabState;
}

// ------------------------------------------------------------------ links

export interface ShareResult {
  url: string;
  /** Length in characters, so the caller can say how big it turned out. */
  length: number;
  tooLong: boolean;
}

export async function buildShareUrl(project: ProjectFile): Promise<ShareResult> {
  const payload = await encodeProject(project);
  const base = `${location.origin}${location.pathname}${location.search}`;
  const url = `${base}${SHARE_PREFIX}${payload}`;
  return { url, length: url.length, tooLong: url.length > MAX_SHARE_URL };
}

/* A piece of a project as text that is the same whenever the piece is.
 *
 * Two things get in the way of comparing JSON directly. Ids are made up afresh
 * for every new tab, including the ones its untouched settings refer to each
 * other by; numbering them in the order they appear keeps what they are for,
 * which part is joined to which, and drops the rest. And a file that has been
 * read back may hold the same settings in another order. */
function canonical(value: unknown, skip: ReadonlySet<string> = new Set()): string {
  const tidy = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(tidy);
    if (typeof v !== 'object' || v === null) return v;
    const kept = Object.entries(v).filter(([key]) => !skip.has(key));
    return Object.fromEntries(kept.sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, inner]) => [key, tidy(inner)]));
  };
  const tidied = tidy(value);

  const number = new Map<string, string>();
  JSON.stringify(tidied, (key, v: unknown) => {
    if (key === 'id' && typeof v === 'string' && !number.has(v)) number.set(v, `#${number.size}`);
    return v;
  });
  return JSON.stringify(tidied, (_key, v: unknown) => (typeof v === 'string' ? (number.get(v) ?? v) : v));
}

/**
 * A link that opens a scene in the full app, built on the spot.
 *
 * The lesson view needs its "Open in Manifold" link to be right at the moment
 * it is clicked, and compression is asynchronous: by the time it had finished
 * the browser would already have followed the old address. So this one is not
 * compressed. To keep it a sensible size it leaves out every setting still at
 * its default, which `deserialiseProject` puts back, and which is nearly all of
 * them, because a tab carries the settings of every mode it is not using.
 */
export function openLink(project: ProjectFile, base: string): string {
  const full = JSON.parse(serialiseProject(project)) as ProjectFile;
  const tabs = full.tabs.map((tab) => {
    const plain = makeTab(tab.mode);
    const identity: (keyof TabState)[] = ['id', 'name', 'mode'];
    const keys = (Object.keys(tab) as (keyof TabState)[]).filter(
      (key) => identity.includes(key) || canonical(tab[key]) !== canonical(plain[key]),
    );
    return Object.fromEntries(keys.map((key) => [key, tab[key]]));
  });
  return `${base}${SHARE_PREFIX}0${toBase64Url(new TextEncoder().encode(JSON.stringify({ ...full, tabs })))}`;
}

/** The project a link carries, if this page was opened from one. */
export function pendingSharePayload(): string | null {
  const hash = location.hash;
  return hash.startsWith(SHARE_PREFIX) ? hash.slice(SHARE_PREFIX.length) : null;
}

/**
 * Takes the shared project out of the address bar once it has been loaded.
 *
 * Leaving it there means a refresh silently throws away everything done since
 * the link was opened and starts again from the sender's version — which looks
 * exactly like the app losing your work.
 */
export function clearSharePayload(): void {
  history.replaceState(null, '', `${location.pathname}${location.search}`);
}

// ------------------------------------------------------------------ opening beside

/* What a tab is, for deciding whether two are the same scene. Left out is
 * everything that moves by itself or by looking: ids, the clock, the framing,
 * which part is selected. A scene opened from a lesson yesterday and only
 * watched since is still that scene. */
const LOOKING = new Set(['timeline', 'viewport', 'camera', 'selectedId', 'tool']);

function contentOf(tab: TabState): string {
  const { id: _id, name: _name, ...rest } = tab;
  return canonical(rest, LOOKING);
}

/** Whether a project is still the blank one the app starts with. */
function isUntouched(project: ProjectFile): boolean {
  const blank = makeProject();
  return (
    project.tabs.length === 1 &&
    project.meta.title === blank.meta.title &&
    project.tabs[0].name === blank.tabs[0].name &&
    contentOf(project.tabs[0]) === contentOf(blank.tabs[0])
  );
}

function freshName(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name;
  let n = 2;
  while (taken.has(`${name} ${n}`)) n += 1;
  return `${name} ${n}`;
}

export interface OpenedBeside {
  project: ProjectFile;
  /** `alone`: there was nothing to put it beside. `added`: new tabs were made.
   *  `already-open`: every tab in it was there already, so nothing was. */
  how: 'alone' | 'added' | 'already-open';
}

/**
 * Puts a project that arrived by link next to the work already here.
 *
 * It used to take that work's place. The browser remembers one session, so
 * following a link replaced whatever was in it, within a second and with no
 * way back, which is a poor return for having clicked on something a friend
 * or a lesson page offered.
 *
 * Now its tabs join the end of the row, and the one the sender was looking at
 * comes to the front. Opening the same thing twice goes to the copy already
 * there rather than lining up duplicates; a copy that has been changed counts
 * as somebody's own work, so the original opens again beside it.
 */
export function openBeside(own: ProjectFile | null, shared: ProjectFile): OpenedBeside {
  if (!own || isUntouched(own)) return { project: shared, how: 'alone' };

  const tabs = [...own.tabs];
  const taken = new Set(tabs.map((t) => t.name));
  const unmatched = own.tabs.map((t) => ({ id: t.id, content: contentOf(t) }));
  const newId = new Map<string, string>();

  for (const tab of shared.tabs) {
    const content = contentOf(tab);
    const match = unmatched.findIndex((t) => t.content === content);
    if (match >= 0) {
      newId.set(tab.id, unmatched[match].id);
      unmatched.splice(match, 1);
      continue;
    }
    const id = uid('tab');
    const name = freshName(tab.name, taken);
    taken.add(name);
    newId.set(tab.id, id);
    tabs.push({ ...tab, id, name });
  }

  return {
    project: { ...own, tabs, activeTabId: newId.get(shared.activeTabId) ?? own.activeTabId },
    how: tabs.length > own.tabs.length ? 'added' : 'already-open',
  };
}

// ------------------------------------------------------------------ autosave

export interface RestoredSession {
  result: LoadResult;
  savedAt: number;
}

/**
 * Writes the project to local storage.
 *
 * Returns false when it did not fit — a project with a large imported dataset
 * can exceed the five-megabyte quota — so the caller can say so once rather
 * than failing silently every second for the rest of the session.
 */
export function writeAutosave(project: ProjectFile): boolean {
  try {
    localStorage.setItem(
      AUTOSAVE_KEY,
      JSON.stringify({ savedAt: Date.now(), project: serialiseProject(project) }),
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Whether a stored session exists, without paying to deserialise it.
 *
 * The greeting needs to know only whether this browser has been used before,
 * and parsing a megabyte of project to answer a yes/no question would put that
 * cost on the first paint of every load.
 */
export function hasAutosave(): boolean {
  try {
    return localStorage.getItem(AUTOSAVE_KEY) !== null;
  } catch {
    return false;
  }
}

export function readAutosave(): RestoredSession | null {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; project?: string };
    if (typeof parsed.project !== 'string') return null;
    return { result: deserialiseProject(parsed.project), savedAt: parsed.savedAt ?? 0 };
  } catch {
    // A half-written or outdated entry should never stop the app from opening.
    return null;
  }
}

export function clearAutosave(): void {
  try {
    localStorage.removeItem(AUTOSAVE_KEY);
  } catch {
    /* Private browsing can refuse; there is nothing to do about it and nothing
     * to tell the user, since the failure means their work was never stored. */
  }
}
