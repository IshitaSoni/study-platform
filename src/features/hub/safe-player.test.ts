import { describe, expect, it, vi } from "vitest";
import { createPositionSaver, createSafePlayer } from "./safe-player";
import type { YTPlayer } from "./youtube-api";

/** A fake YouTube player. `methods` replaces or removes some of its methods. */
const fake = (methods: Partial<Record<keyof YTPlayer, unknown>> = {}) =>
  ({
    getCurrentTime: vi.fn(() => 42.7),
    seekTo: vi.fn(),
    getIframe: vi.fn(() => ({ title: "" })),
    destroy: vi.fn(),
    ...methods,
  }) as unknown as YTPlayer;

function setup(player: YTPlayer | null) {
  const safe = createSafePlayer();
  if (player) safe.attach(player);
  const save = vi.fn();
  return { safe, save, savePosition: createPositionSaver(safe, 0, save) };
}

describe("savePosition", () => {
  it("does nothing without a player", () => {
    const { save, savePosition } = setup(null);
    expect(() => savePosition("leaving")).not.toThrow();
    expect(save).not.toHaveBeenCalled();
  });

  it("does nothing before the player is ready, whether or not its methods exist yet", () => {
    for (const player of [fake(), {} as YTPlayer]) {
      const { save, savePosition } = setup(player);
      for (const moment of ["playing", "paused", "leaving"] as const) {
        expect(() => savePosition(moment)).not.toThrow();
      }
      expect(save).not.toHaveBeenCalled();
    }
  });

  it("saves whole seconds once ready, and not the same position twice", () => {
    const { safe, save, savePosition } = setup(fake());
    safe.markReady();
    savePosition("leaving");
    savePosition("leaving");
    expect(save.mock.calls).toEqual([[42]]);
  });

  it("does nothing if the method is missing, throws or gives no number", () => {
    const throws = () => {
      throw new Error("player error");
    };
    for (const getCurrentTime of [undefined, throws, () => undefined, () => NaN]) {
      const { safe, save, savePosition } = setup(fake({ getCurrentTime }));
      safe.markReady();
      expect(() => savePosition("leaving")).not.toThrow();
      expect(save).not.toHaveBeenCalled();
    }
  });

  it("does nothing after the player is cleared, or while a new one is loading", () => {
    const first = fake();
    const { safe, save, savePosition } = setup(first);
    safe.markReady();
    safe.clear();
    savePosition("leaving");
    expect(first.destroy).toHaveBeenCalledOnce();
    safe.attach(fake());
    savePosition("leaving");
    expect(save).not.toHaveBeenCalled();
  });
});

describe("the other player calls", () => {
  it("wait until the player is ready", () => {
    const player = fake();
    const { safe } = setup(player);
    safe.seek(10);
    expect(player.seekTo).not.toHaveBeenCalled();
    safe.markReady();
    safe.seek(10);
    expect(player.seekTo).toHaveBeenCalledWith(10, true);
  });

  it("never throw on missing or failing methods", () => {
    const fails = () => {
      throw new Error("player error");
    };
    for (const method of [undefined, fails]) {
      const { safe } = setup(fake({ seekTo: method, getIframe: method, destroy: method }));
      safe.markReady();
      expect(() => {
        safe.seek(10);
        safe.setTitle("Video");
        safe.clear();
      }).not.toThrow();
    }
  });
});
