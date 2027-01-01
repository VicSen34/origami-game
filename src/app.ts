import { effect } from '@preact/signals';
import { h, render } from 'preact';
import { PLAY } from './data/game';
import { FOLD_INPUT } from './data/interaction';
import { DEV_FIGURES, FIGURES, loadFigure, type FigureDef } from './figures';
import { figureSource } from './figures/author';
import {
  actions as historyActions,
  current,
  flapOptionCount,
  replay,
  solveManoeuvre,
  stateKey,
  viewOf,
  type FoldAction,
  type PaperState,
  type Vec2,
} from './fold';
import { SQUASH, SQUASH_GRAB, SQUASH_SETUP } from './fold/sequences';
import { FigureAttempt } from './game/attempt';
import { FreeFoldSession, type Outcome } from './game/freeFold';
import type { MessageKey } from './i18n';
import { FoldInput, type ManoeuvreTrigger } from './input/foldInput';
import { GestureRecognizer } from './input/gestures';
import { FrameLoop } from './loop';
import { levelHeight, levels } from './render/paperLayout';
import { PaperPlayer } from './render/paperPlayer';
import { qualityPreset } from './render/quality';
import { SceneView } from './render/scene';
import { App, type AppActions } from './ui/App';
import type { FoldActions } from './ui/FoldToolbar';
import { juego, layers, paper, say, screen, sense, tool } from './ui/store';

/**
 * Manoeuvres Papel libre recognises (milestone 4's test squash). Each holds on
 * the exact paper its setup produces; figures bring their own.
 */
const FREE_MANOEUVRES = [{ action: { kind: 'manoeuvre', spec: SQUASH } as FoldAction, setup: SQUASH_SETUP, grab: SQUASH_GRAB }].map((m) => ({
  ...m,
  key: stateKey(current(replay(m.setup))),
}));

type Refused = Extract<Outcome, { ok: false }>['refusal'];

/** The message for a refused action or button. */
function refusalMessage(r: Refused): MessageKey {
  if (r.reason === 'noPaperOnThatSide') return r.side === 'moving' ? 'feedback.noPaperMoving' : 'feedback.noPaperFixed';
  return `feedback.${r.reason}`;
}

/** Build the scene, input and UI; wire Papel libre and the play screen. */
export function startApp(): void {
  const canvas = document.querySelector<HTMLCanvasElement>('#scene');
  const ui = document.querySelector<HTMLElement>('#ui');
  if (!canvas || !ui) throw new Error('Page is missing #scene or #ui');

  let view: SceneView | null = null;
  let player: PaperPlayer | null = null;
  const loop = new FrameLoop((dt) => {
    const animating = player?.update(dt) ?? false;
    const idle = !animating && !input.active;
    if (idle) syncGuide();
    if (view) view.guide.visible = idle;
    view?.render();
    return animating;
  });
  view = new SceneView(canvas, qualityPreset(), loop.request);
  player = new PaperPlayer(view.paper);
  const v = view;
  const p = player;

  // --- Sessions: Papel libre's paper, and the paper of the figure being played.
  const free = new FreeFoldSession();
  let attempt: FigureAttempt | null = null;
  const session = (): FreeFoldSession => (screen.value === 'juego' && attempt ? attempt.session : free);
  p.show(free.state);

  const syncPaper = () => {
    const s = session();
    paper.value = { moves: s.moves, canUndo: s.canUndo, canUnfold: s.state.lastFold !== null };
    v.topHeight = levelHeight(Math.max(0, ...levels(s.state).level));
  };
  free.onChange(syncPaper);
  syncPaper();

  let triggersFor: { state: PaperState; triggers: ManoeuvreTrigger[] } | null = null;
  const triggers = (): ManoeuvreTrigger[] => {
    const s = session().state;
    if (triggersFor?.state === s) return triggersFor.triggers;
    const list: ManoeuvreTrigger[] = [];
    const add = (action: FoldAction, after: PaperState, root: number, grabPaper: Vec2) => {
      const grab = viewOf(s, grabPaper);
      const target = viewOf(after, grabPaper);
      if (grab && target) list.push({ action, after, root, grab, target });
    };
    if (screen.value === 'juego' && attempt) {
      for (const m of attempt.nextManoeuvres()) add(m.action, m.after, m.root, m.grab);
    } else {
      const key = stateKey(s);
      for (const m of FREE_MANOEUVRES) {
        if (m.key !== key || m.action.kind !== 'manoeuvre') continue;
        const r = solveManoeuvre(s, m.action.spec);
        if (r.ok) add(m.action, r.state, r.root, m.grab);
      }
    }
    triggersFor = { state: s, triggers: list };
    return list;
  };

  /** Play a session change, or say why it did nothing. */
  const run = (outcome: Outcome) => {
    if (outcome.ok) {
      const { before, after, action, reverse } = outcome.step;
      p.play(before, after, action, reverse);
    } else {
      say(refusalMessage(outcome.refusal));
    }
    loop.request();
  };

  const input = new FoldInput({
    enabled: () => screen.value === 'papelLibre' || (screen.value === 'juego' && attempt !== null),
    state: () => session().state,
    tool: () => tool.value,
    sense: () => sense.value,
    projector: v.projector,
    preview: (before, after) => {
      p.preview(before, after);
      loop.request();
    },
    endPreview: (action: FoldAction | null) => {
      layers.value = null;
      if (action) {
        const before = session().state;
        const outcome = session().apply(action);
        p.endPreview(outcome.ok);
        if (!outcome.ok) say(refusalMessage(outcome.refusal));
        else if (action.kind === 'fold' && action.flap) {
          // More layers could have moved: offer them (GDD §4.3).
          const count = flapOptionCount(before, action);
          if (count > 1) layers.value = { count, choice: action.flap.choice };
        }
      } else {
        p.endPreview(false);
      }
      loop.request();
    },
    commit: (action) => {
      layers.value = null;
      run(session().apply(action));
    },
    manoeuvres: triggers,
    scrub: (m, t) => {
      layers.value = null;
      p.scrub(session().state, m.after, m.root, t, m.action);
      loop.request();
    },
    endScrub: (m, commit) => {
      if (commit) {
        const outcome = session().apply(m.action);
        p.endPreview(outcome.ok);
        if (!outcome.ok) say(refusalMessage(outcome.refusal));
      } else {
        p.endPreview(false);
      }
      loop.request();
    },
    overlay: (o) => {
      v.overlay.set(o, v.topHeight + 0.0005);
      loop.request();
    },
    loupe: (at) => {
      v.loupe.show(at);
      loop.request();
    },
    feedback: (f) => say(`feedback.${f}`),
    haptic: () => navigator.vibrate?.(FOLD_INPUT.hapticMs),
  });

  const rig = v.rig;
  new GestureRecognizer(canvas, {
    press: (pt, type) => input.press(pt, type),
    move: (pt, dragging) => input.move(pt, dragging),
    release: (pt, how) => input.release(pt, how),
    tap: () => input.tap(),
    orbit: (dx, dy) => rig.orbit(dx, dy),
    zoom: (factor) => rig.zoom(factor),
  });

  /** Drop what is in progress before a button acts. */
  const settle = () => {
    input.cancel();
    layers.value = null;
  };

  const fold: FoldActions = {
    chooseLayers: (choice) => {
      const l = layers.value;
      const last = session().lastAction;
      if (!l || !last || last.kind !== 'fold' || !last.flap || choice === l.choice) return;
      input.cancel();
      run(session().replaceLast({ ...last, flap: { ...last.flap, choice } }));
      layers.value = { ...l, choice };
    },
    undo: () => {
      settle();
      run(session().undo());
    },
    unfold: () => {
      settle();
      run(session().apply({ kind: 'unfold' }));
    },
    turnOver: () => {
      settle();
      run(session().apply({ kind: 'turnOver' }));
    },
    toggleSense: () => {
      sense.value = sense.value === 'valley' ? 'mountain' : 'valley';
      guideStale = true;
      loop.request();
    },
    togglePencil: () => {
      input.cancel();
      tool.value = tool.value === 'pencil' ? 'drag' : 'pencil';
      guideStale = true;
      loop.request();
    },
  };

  // --- The play screen (milestone 5: Aprender behaviour, minimal).
  let offPathTimer = 0;
  let guideStale = false;
  /**
   * What the next step needs, on the card and on the paper. Called when the
   * paper is at rest: the guide for the legs takes a while to work out, which
   * would show as a hitch in the animation.
   */
  const syncGuide = () => {
    if (!guideStale) return;
    guideStale = false;
    const g = attempt?.guide(sense.value) ?? null;
    // With the pencil the crease is drawn, not dragged.
    v.guide.set(g && tool.value === 'pencil' ? { ...g, grabs: [], arrows: [] } : g);
    if (!juego.value || !attempt || (!g && !attempt.finished)) return; // off the path: the card stays as it is
    const step = attempt.currentStep;
    juego.value = { ...juego.value, text: step?.text ?? null, hint: step?.hint ?? null, press: g?.press ?? null, result: g?.result ?? null };
  };
  const syncJuego = (advanced: boolean) => {
    guideStale = true;
    if (!attempt) return void (juego.value = null);
    const a = attempt;
    const prev = juego.value;
    const wrong = !a.onPath && !a.marking;
    const offPathShown = wrong && (prev?.offPath ?? false);
    juego.value = {
      name: a.figure.def.name,
      total: a.steps.length,
      progress: a.progress,
      text: prev?.text ?? null,
      hint: prev?.hint ?? null,
      press: prev?.press ?? null,
      result: prev?.result ?? null,
      offPath: offPathShown,
      finished: a.finished,
    };
    clearTimeout(offPathTimer);
    if (wrong && !offPathShown) {
      // "After a moment", so the player can notice first (GDD §4.5).
      offPathTimer = window.setTimeout(() => {
        if (attempt === a && !a.onPath && !a.marking && juego.value) juego.value = { ...juego.value, offPath: true };
      }, PLAY.offPathNoticeMs);
    }
    if (advanced && !a.finished) say('juego.good');
    if (prev?.finished && !a.finished) v.viewTable(); // undone: back to folding, and the guide reads from above
    // Finished: the paper opens into the figure's display pose, seen from the side.
    const pose = advanced ? a.finalPose() : undefined;
    if (pose) {
      const { state } = a.session;
      // The change is reported before its own animation is queued (endPreview, play): the pose goes after it.
      queueMicrotask(() => {
        if (attempt !== a || a.session.state !== state) return;
        p.playFinal(state, pose);
        v.viewStanding();
        loop.request();
      });
    }
  };

  const play = (def: FigureDef) => {
    settle();
    attempt = new FigureAttempt(loadFigure(def));
    attempt.session.onChange(syncPaper);
    attempt.onChange((e) => syncJuego(e.advanced));
    syncJuego(false);
    screen.value = 'juego';
    // Also when restarting from the play screen itself (no screen change to react to).
    v.viewTable();
    p.show(attempt.session.state);
    syncPaper();
    loop.request();
  };

  const appActions: AppActions = {
    figures: import.meta.env.DEV ? [...FIGURES, ...DEV_FIGURES] : FIGURES,
    play,
    juego: {
      ...fold,
      back: () => {
        settle();
        screen.value = 'figuras';
      },
      again: () => attempt && play(attempt.figure.def),
    },
    papelLibre: {
      ...fold,
      back: () => (screen.value = 'inicio'),
      newPaper: () => {
        settle();
        free.reset();
        p.show(free.state);
        loop.request();
      },
      devSquashSetup: import.meta.env.DEV
        ? () => {
            settle();
            free.load(SQUASH_SETUP);
            p.show(free.state);
            loop.request();
          }
        : undefined,
      devExport: import.meta.env.DEV
        ? () => {
            const id = 'figura';
            const source = figureSource(id, historyActions(free.history));
            console.log(source);
            void navigator.clipboard?.writeText(source).catch(() => {});
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([source], { type: 'text/typescript' }));
            a.download = `${id}.ts`;
            a.click();
            URL.revokeObjectURL(a.href);
            say('dev.exported');
          }
        : undefined,
    },
  };

  // Changing screen drops a gesture in progress and shows that screen's paper.
  let shown = screen.value;
  effect(() => {
    const now = screen.value;
    if (now === shown) return;
    shown = now;
    settle();
    tool.value = 'drag';
    if (now !== 'juego') {
      v.viewTable();
      clearTimeout(offPathTimer);
      attempt = null;
      juego.value = null;
      guideStale = true;
    }
    p.show(session().state);
    syncPaper();
    loop.request();
  });

  // Keyboard shortcuts (GDD §4.1) while folding.
  window.addEventListener('keydown', (e) => {
    if (!(screen.value === 'papelLibre' || screen.value === 'juego') || e.altKey || e.repeat) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const key = e.key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    if (key === 'z' && mod && e.shiftKey) return void (e.preventDefault(), run(session().redo()));
    if (key === 'y' && mod) return void (e.preventDefault(), run(session().redo()));
    if (key === 'z') return void (e.preventDefault(), fold.undo());
    if (mod) return;
    if (key === 'u') fold.unfold();
    else if (key === 'f') fold.turnOver();
    else if (key === 'm') fold.toggleSense();
    else if (key === 't') fold.togglePencil();
    else if (key === 'escape') input.cancel();
  });

  render(h(App, { actions: appActions }), ui);
  loop.request();

  if (import.meta.env.DEV) {
    // Dev builds only: the sequence panel (on Inicio), and a handle for the dev-tools console.
    void Promise.all([import('./devSequences'), import('./ui/DevPanel')]).then(([{ createDevController }, { DevPanel }]) => {
      const controller = createDevController(p, loop.request, () => screen.value === 'inicio', {
        table: () => v.viewTable(),
        standing: () => v.viewStanding(),
      });
      render(h(App, { actions: appActions, devPanel: () => h(DevPanel, { controller }) }), ui);
    });
    Object.assign(window, { __debug: { view, loop, player, free, input, attempt: () => attempt } });
  }
}
