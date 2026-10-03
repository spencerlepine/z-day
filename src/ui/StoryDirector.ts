import { Action, InputMode, type Input } from '../components/Input';
import { gameStore } from '../state/gameStore';
import { debugRuntime } from '../constants';
import type { CutsceneOverlay } from './overlays/CutsceneOverlay';
import type { DialogOverlay } from './overlays/DialogOverlay';
import type { StoryOverlay } from './overlays/StoryOverlay';
import { CUTSCENES, StorySceneId, type DialogSceneDef } from '../entities/world/StoryScenes';

/**
 * StoryDirector — the one gate every story pause goes through.
 *
 * Three things have to happen together whenever the game stops for a sign, a conversation or a
 * cutscene: the input mode switches, the game loop stops simulating, and — for anything with a
 * `StorySceneId` — the store is consulted on the way in and written on the way out. Split across
 * call sites, that is exactly the shape that ends with a scene replaying forever because one
 * trigger forgot the store check.
 *
 * So a trigger's whole job is to say *what* should play. `index.ts` asks nothing except
 * {@link isOpen} (to freeze the loop) and {@link update} (to page it), which is the same contract
 * the inventory has.
 *
 * **`isSceneComplete` is checked here and nowhere else.** A trigger that fires every frame — the
 * boss smash, the boot check — is allowed to, because `play*` simply returns false once the scene
 * is spent.
 */
export class StoryDirector {
  /** The modal currently paging, or null when the game is running. */
  private active: StoryOverlay<unknown> | null = null;

  /**
   * The scene id to record on a completed close, or null for a sign — which is unrecorded by
   * design, since a sign is re-readable. Cleared as soon as it is spent.
   */
  private activeSceneId: StorySceneId | null = null;
  private closeWaiters: Array<() => void> = [];

  constructor(
    private dialogUI: DialogOverlay,
    private cutsceneUI: CutsceneOverlay,
    private input: Input,
    /** Run when any story opens, so the caller can step the gameplay HUD aside. */
    private onOpened: () => void,
    /** Run after any story closes, so the caller can restore gameplay HUD/mode. */
    private onClosed: () => void,
  ) {
    // Both screens report completion the same way, so one handler serves both — see
    // StoryOverlay.close for why `completed` cannot be decided by the caller.
    this.dialogUI.setOnClose((completed) => this.finish(completed));
    this.cutsceneUI.setOnClose((completed) => this.finish(completed));
  }

  /** True while a story pause is up. The game loop's freeze condition. */
  get isOpen(): boolean {
    return this.active !== null;
  }

  /**
   * Opens a sign or other speakerless narration. Never recorded, never gated — reading a sign
   * twice is not a story beat.
   */
  showSign(pages: string[]) {
    if (this.dialogUI.showSign(pages)) this.enter(this.dialogUI, null);
  }

  /**
   * Plays an authored conversation, or does nothing if it has already been seen. Returns whether
   * it opened, so a trigger can tell "played" from "already spent" if it needs to.
   */
  playDialogScene(scene: DialogSceneDef): boolean {
    if (this.isOpen || gameStore.getState().isSceneComplete(scene.id)) return false;
    if (!this.dialogUI.showScene(scene)) return false;
    this.enter(this.dialogUI, scene.id);
    return true;
  }

  /** Plays a registered cutscene by id, or does nothing if it has already been seen. */
  playCutscene(id: StorySceneId): boolean {
    const scene = CUTSCENES[id];
    if (!scene || this.isOpen || gameStore.getState().isSceneComplete(id)) return false;
    if (!this.cutsceneUI.play(scene)) return false;
    this.enter(this.cutsceneUI, id);
    return true;
  }

  /** Opens a cutscene and resolves after it has been completed or skipped. */
  playCutsceneAndWait(id: StorySceneId): Promise<boolean> {
    if (!this.playCutscene(id)) return Promise.resolve(false);
    return new Promise((resolve) => {
      this.closeWaiters.push(() => resolve(true));
    });
  }

  /**
   * Drives the open story from the game loop's input. Called only while {@link isOpen}.
   *
   * `BACK` closes from anywhere — Close on the last frame, Skip before it — and **both count as
   * completed.** Skipping is the player saying they are done with the scene, so replaying it
   * later would be the bug. What must not complete a scene is an *involuntary* end: a refresh
   * mid-conversation, or a teardown from outside (`StoryOverlay.hide`), which is the case that
   * rule exists for.
   */
  update() {
    const active = this.active;
    if (!active) return;

    if (this.input.justPressed(Action.ATTACK)) {
      if (active.isOnLastFrame()) active.close(true);
      else active.next();
    } else if (this.input.justPressed(Action.BACK)) {
      active.close(true);
    }
  }

  /**
   * Both story surfaces take the DIALOG key map: a story pause is two buttons (advance, close) in
   * every form it has, so a fourth `InputMode` would only duplicate that map.
   */
  private enter(modal: StoryOverlay<unknown>, sceneId: StorySceneId | null) {
    this.active = modal;
    this.activeSceneId = sceneId;
    // Persisted for the duration of the scene, so a refresh mid-way reopens it — see
    // `gameStore.pendingSceneId`. Set here and cleared in `finish` for the same reason
    // `markSceneComplete` has one call site: a trigger must not be able to forget either half.
    // A sign carries no id and so records nothing, which is right — it is re-readable anyway.
    if (sceneId) gameStore.getState().setPendingScene(sceneId);
    this.input.setMode(InputMode.DIALOG);
    this.onOpened();
    debugRuntime.log(`[DEBUG] story: opened ${modal.id}${sceneId ? ` (${sceneId})` : ''}`);
  }

  /**
   * The single call site of `markSceneComplete`. A skipped or interrupted scene records nothing,
   * so it replays intact next time — see `gameStore.completedScenes`.
   */
  private finish(completed: boolean) {
    const sceneId = this.activeSceneId;
    this.active = null;
    this.activeSceneId = null;

    if (sceneId) {
      // Cleared whether or not the scene completed. An *interrupted* close (a teardown from
      // outside) leaves it uncompleted and therefore replayable through the ordinary
      // `isSceneComplete` gate — the pending id exists only to survive a refresh, so holding it
      // past the close would make the boot check reopen a scene the game itself just closed.
      gameStore.getState().setPendingScene(null);
      if (completed) {
        gameStore.getState().markSceneComplete(sceneId);
        debugRuntime.log(`[DEBUG] story: completed ${sceneId}`);
      }
    }

    for (const resolve of this.closeWaiters) resolve();
    this.closeWaiters = [];

    this.input.setMode(InputMode.GAMEPLAY);
    this.onClosed();
  }
}
