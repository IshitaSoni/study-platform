import { shouldSavePosition, type PlayerMoment } from "./playback";
import type { YTPlayer } from "./youtube-api";

/**
 * Guarded access to the YouTube player. `new YT.Player()` returns an object at once, but its
 * methods are added only when the player is ready, so nothing is called before markReady()
 * or after clear(). Each call also checks that the method exists and catches errors from
 * YouTube's code: a player problem may cost a saved position, never the page.
 */
export interface SafePlayer {
  attach(player: YTPlayer): void;
  /** Call from the player's onReady. */
  markReady(): void;
  /** Destroys the player (ready or not) and forgets it. */
  clear(): void;
  /** Seconds into the video, or null if the player cannot say. */
  currentTime(): number | null;
  seek(seconds: number): void;
  setTitle(title: string): void;
}

export function createSafePlayer(): SafePlayer {
  let player: Partial<YTPlayer> | null = null;
  let ready = false;

  const attempt = <T>(call: () => T): T | null => {
    try {
      return call();
    } catch {
      return null;
    }
  };

  return {
    attach(next) {
      player = next;
      ready = false;
    },
    markReady() {
      ready = player !== null;
    },
    clear() {
      const old = player;
      player = null;
      ready = false;
      if (typeof old?.destroy === "function") attempt(() => old.destroy?.());
    },
    currentTime() {
      if (!ready || typeof player?.getCurrentTime !== "function") return null;
      const seconds = attempt(() => player?.getCurrentTime?.());
      return typeof seconds === "number" && Number.isFinite(seconds) ? seconds : null;
    },
    seek(seconds) {
      if (ready && typeof player?.seekTo === "function") attempt(() => player?.seekTo?.(seconds, true));
    },
    setTitle(title) {
      if (!ready || typeof player?.getIframe !== "function") return;
      attempt(() => {
        const iframe = player?.getIframe?.();
        if (iframe) iframe.title = title;
      });
    },
  };
}

/**
 * Saves the position when shouldSavePosition says so, and only if the player can say where
 * it is. `startSeconds` is where the video starts, which is already saved.
 */
export function createPositionSaver(
  player: Pick<SafePlayer, "currentTime">,
  startSeconds: number,
  save: (seconds: number) => void,
): (moment: PlayerMoment) => void {
  let lastSaved = startSeconds;
  return (moment) => {
    const current = player.currentTime();
    if (current === null || !shouldSavePosition(moment, current, lastSaved)) return;
    lastSaved = Math.floor(current);
    save(lastSaved);
  };
}
