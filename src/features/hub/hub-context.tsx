"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { DEFAULT_VIDEO_SCALE, clampVideoScale } from "./split";

/** What the notes need from the player. */
export interface PlayerControls {
  /** The current position in seconds, or null if the player is not ready. */
  currentTime(): number | null;
  seek(seconds: number): void;
}

interface HubState {
  /** The player registers itself here; null until it is ready. */
  setControls(controls: PlayerControls | null): void;
  controls(): PlayerControls | null;
  /** The video's width, as a percentage of its column (the divider changes it). */
  videoScale: number;
  setVideoScale(scale: number): void;
}

const HubContext = createContext<HubState | null>(null);

export function useHub(): HubState {
  const state = useContext(HubContext);
  if (!state) throw new Error("HubProvider is missing.");
  return state;
}

/** Shares the player and the video size between the player, the divider and the notes. */
export function HubProvider({ children }: { children: ReactNode }) {
  const controlsRef = useRef<PlayerControls | null>(null);
  const [videoScale, setScale] = useState(DEFAULT_VIDEO_SCALE);
  const setControls = useCallback((controls: PlayerControls | null) => {
    controlsRef.current = controls;
  }, []);
  const controls = useCallback(() => controlsRef.current, []);
  const setVideoScale = useCallback((scale: number) => setScale(clampVideoScale(scale)), []);
  const value = useMemo(
    () => ({ setControls, controls, videoScale, setVideoScale }),
    [setControls, controls, videoScale, setVideoScale],
  );
  return <HubContext.Provider value={value}>{children}</HubContext.Provider>;
}
