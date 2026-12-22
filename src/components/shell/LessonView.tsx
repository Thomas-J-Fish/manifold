import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { controlsStartOpen, usesClock, withSelectTool } from '../../core/embed';
import { deserialiseProject } from '../../core/serialize';
import { decodeProject, openLink, pendingSharePayload } from '../../core/share';
import { useStore } from '../../core/store';
import { MODE_BY_ID, type ProjectFile, type TabState } from '../../core/types';
import { MODE_REGISTRY } from '../../modes/registry';
import { askedFrame } from '../sandbox/useSquareScales';
import { Button, Callout, IconButton } from '../ui/controls';
import { IconPause, IconPlay, IconRefresh, IconSidebar, IconSkipBack } from '../ui/Icons';
import { SettingsShownProvider } from './SettingsContext';
import { formatClock, formatSpeed } from './Timeline';
import { Toasts } from './Toasts';

/** The window every "Open in Manifold" goes to, so that a lesson's worth of
 *  scenes collects in one place instead of one browser tab each. */
const APP_WINDOW = 'manifold';

const appAddress = (): string => `${location.origin}${location.pathname}`;

/** The scene as the student has left it, ready to be opened somewhere else. */
function currentScene(): ProjectFile {
  const { project } = useStore.getState();
  // Framed as it was in the lesson file rather than as it was stretched to fit
  // the lesson's box, unless the student has moved it.
  return { ...project, tabs: project.tabs.map((tab) => ({ ...tab, viewport: askedFrame(tab) })) };
}

type Status = { is: 'loading' } | { is: 'ready' } | { is: 'failed'; message: string; detail?: string };

/**
 * One scene in a lesson page: what core/embed.ts describes, on screen.
 *
 * The scene comes from the address and stays there, so refreshing the page is
 * always a way back to the start. Nothing here goes near the autosave.
 */
export function LessonView() {
  const tabs = useStore((s) => s.project.tabs);
  const tab = useStore((s) => s.project.tabs.find((t) => t.id === s.project.activeTabId) ?? s.project.tabs[0]);
  const selectTab = useStore((s) => s.selectTab);
  const [status, setStatus] = useState<Status>({ is: 'loading' });
  const [settings, setSettings] = useState(() => controlsStartOpen());
  /** The scene as text, so that no later edit can reach into it. */
  const original = useRef('');
  /** Part of the surface's key: a reset scene is a new one, half-built link and all. */
  const [round, setRound] = useState(0);

  const show = useCallback((keepTab: boolean) => {
    const state = useStore.getState();
    const scene = JSON.parse(original.current) as ProjectFile;
    const here = state.project.activeTabId;
    const activeTabId = keepTab && scene.tabs.some((t) => t.id === here) ? here : scene.activeTabId;
    state.loadProject({ ...scene, activeTabId, tabs: scene.tabs.map(withSelectTool) }, null);
    setRound((n) => n + 1);
  }, []);

  useEffect(() => {
    let live = true;
    const load = async () => {
      const payload = pendingSharePayload();
      if (!payload) {
        setStatus({
          is: 'failed',
          message: 'There is no scene in this link',
          detail: 'The address should carry one after “#p=”. It may have been cut short when it was copied.',
        });
        return;
      }
      try {
        const { project, warnings } = deserialiseProject(await decodeProject(payload));
        if (!live) return;
        original.current = JSON.stringify(project);
        show(false);
        setStatus({ is: 'ready' });
        for (const message of warnings) useStore.getState().pushToast({ kind: 'warn', message });
      } catch (err) {
        if (!live) return;
        setStatus({
          is: 'failed',
          message: 'This scene could not be read',
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    };
    void load();
    // A page can point the same frame at another scene, which changes only the
    // part of the address after the # and so does not reload anything.
    const onHash = () => void load();
    window.addEventListener('hashchange', onHash);
    return () => {
      live = false;
      window.removeEventListener('hashchange', onHash);
    };
  }, [show]);

  const toggleSettings = () => {
    // Going back out of sight, so back to selecting: see withSelectTool.
    if (settings) {
      useStore.setState((s) => ({ project: { ...s.project, tabs: s.project.tabs.map(withSelectTool) } }));
    }
    setSettings(!settings);
  };

  if (status.is === 'loading') return <div className="h-full bg-surface-1" />;
  if (status.is === 'failed') {
    return (
      <div className="flex h-full items-center justify-center bg-surface-1 p-6" data-testid="lesson-failed">
        <div className="max-w-md">
          <Callout kind="warn">
            <strong>{status.message}.</strong> {status.detail}
          </Callout>
        </div>
      </div>
    );
  }

  const mode = MODE_REGISTRY[tab.mode];

  return (
    <SettingsShownProvider value={settings}>
      <div className="lesson flex h-full flex-col overflow-hidden bg-surface-0 text-ink" data-testid="lesson-view">
        {tabs.length > 1 && (
          <div role="tablist" className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-edge px-3 py-2">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={t.id === tab.id}
                onClick={() => selectTab(t.id)}
                className={`shrink-0 rounded-md border px-3 py-1 text-xs font-medium transition-colors ${
                  t.id === tab.id
                    ? 'border-accent-deep bg-accent/20 text-accent-soft'
                    : 'border-edge bg-surface-2 text-ink-dim hover:bg-surface-3 hover:text-ink'
                }`}
              >
                {t.name}
              </button>
            ))}
          </div>
        )}

        <div className="flex min-h-0 flex-1">
          {settings && (
            <aside
              data-testid="lesson-settings"
              style={{ width: 'clamp(280px, 32%, 348px)' }}
              className="shrink-0 space-y-2.5 overflow-y-auto overflow-x-hidden border-r border-edge bg-surface-0 p-2.5"
            >
              <mode.Panel tab={tab} />
            </aside>
          )}
          <main className="min-w-0 flex-1 bg-surface-1">
            <mode.Surface key={round} tab={tab} />
          </main>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-edge bg-surface-0 px-3 py-2">
          <Button
            testId="lesson-controls"
            title={settings ? 'Hide the settings for this scene' : 'Show the settings for this scene'}
            className={settings ? '!border-accent-deep !bg-accent/20 !text-accent-soft' : ''}
            onClick={toggleSettings}
          >
            <IconSidebar size={14} />
            Controls
          </Button>
          {usesClock(tab) && <LessonClock tab={tab} />}
          <Button
            testId="lesson-reset"
            title="Put the scene back to how it started"
            className="ml-auto"
            onClick={() => show(true)}
          >
            <IconRefresh size={14} />
            Reset
          </Button>
          <OpenInManifold />
        </div>
        <Toasts />
      </div>
    </SettingsShownProvider>
  );
}

/* The clock with everything a student does not need taken off it. The length
 * of the run, its speed and what happens at the end belong to whoever made the
 * scene; the speed is still shown when it is slow motion, because a pulse that
 * takes three seconds to cross the screen is otherwise a false statement about
 * how fast sound is. */
function LessonClock({ tab }: { tab: TabState }) {
  const setTime = useStore((s) => s.setTime);
  const togglePlay = useStore((s) => s.togglePlay);
  const restartTime = useStore((s) => s.restartTime);
  const tl = tab.timeline;
  const span = tl.tMax - tl.tMin || 1;
  const progress = Math.max(0, Math.min(100, ((tl.t - tl.tMin) / span) * 100));

  const play = () => {
    // A run that plays once stops at its end, and pressing play there would
    // stop it again on the next frame.
    if (!tl.playing && tl.mode === 'once' && tl.t >= tl.tMax) restartTime();
    togglePlay();
  };

  return (
    // On a phone there is no room between the buttons, so it has a row to itself.
    <div className="order-last flex min-w-0 basis-full items-center gap-1 px-1 sm:order-none sm:flex-1 sm:basis-0">
      <IconButton title="Back to the start" onClick={restartTime}>
        <IconSkipBack size={14} />
      </IconButton>
      <IconButton title={tl.playing ? 'Pause' : 'Play'} active={tl.playing} onClick={play}>
        {tl.playing ? <IconPause size={14} /> : <IconPlay size={14} />}
      </IconButton>
      <input
        type="range"
        aria-label="Time"
        className="manifold-slider mx-1.5 min-w-[3rem] flex-1"
        style={{ ['--fill' as string]: `${progress}%` }}
        min={tl.tMin}
        max={tl.tMax}
        step={span / 2000}
        value={tl.t}
        onChange={(e) => setTime(Number(e.target.value))}
      />
      <span className="shrink-0 text-right font-mono text-2xs tabular-nums text-ink-dim">
        {formatClock(tl.t, span)} {MODE_BY_ID.get(tab.mode)?.timeUnit ?? 's'}
        {tl.speed < 1 && <span className="ml-1.5 hidden text-ink-faint sm:inline">{formatSpeed(tl.speed)}</span>}
      </span>
    </div>
  );
}

/**
 * The way out of the lesson and into the app, with whatever has been changed.
 *
 * A real link rather than a button, so that it can be copied, middle-clicked
 * or opened from the keyboard like any other. Its address is the scene as it
 * was given until the moment somebody goes to use it, and is then rewritten to
 * the scene as it stands: keeping it up to date all along would mean packing
 * the whole project sixty times a second while the clock runs.
 */
function OpenInManifold() {
  const bring = (e: SyntheticEvent<HTMLAnchorElement>) => {
    e.currentTarget.href = openLink(currentScene(), appAddress());
  };
  return (
    <a
      href={`${appAddress()}${location.hash}`}
      target={APP_WINDOW}
      data-testid="lesson-open"
      title="Open this scene in the full app, beside your own work"
      className="btn btn-accent shrink-0"
      onClick={bring}
      onAuxClick={bring}
      onContextMenu={bring}
    >
      Open in Manifold
    </a>
  );
}
