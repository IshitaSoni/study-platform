"use client";

import { GripHorizontal } from "lucide-react";
import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { useHub } from "./hub-context";
import { MAX_VIDEO_SCALE, MIN_VIDEO_SCALE, scaleAfterDrag, scaleAfterKey } from "./split";

/**
 * The draggable divider between the video and the notes. Dragging it (mouse, pen or
 * touch) or using the arrow keys, Home and End changes the video's size; the notes take
 * the rest of the room. It is a focusable separator, so it works without a pointer, and
 * its touch target is 44 px tall.
 */
export function SplitDivider() {
  const { videoScale, setVideoScale } = useHub();
  const drag = useRef<{ y: number; scale: number; width: number } | null>(null);
  const handle = useRef<HTMLDivElement>(null);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const column = handle.current?.parentElement;
    drag.current = { y: event.clientY, scale: videoScale, width: column?.clientWidth ?? 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (start) setVideoScale(scaleAfterDrag(start.scale, event.clientY - start.y, start.width));
  };
  const onPointerEnd = () => {
    drag.current = null;
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = scaleAfterKey(videoScale, event.key);
    if (next === null) return;
    event.preventDefault();
    setVideoScale(next);
  };

  return (
    <div
      ref={handle}
      role="separator"
      aria-orientation="horizontal"
      aria-label="Resize the video and the notes"
      aria-valuemin={MIN_VIDEO_SCALE}
      aria-valuemax={MAX_VIDEO_SCALE}
      aria-valuenow={videoScale}
      aria-valuetext={`Video at ${videoScale}% width`}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onKeyDown={onKeyDown}
      className="group flex h-11 cursor-row-resize touch-none items-center justify-center rounded-md outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="flex h-2 w-full items-center justify-center rounded-full bg-muted group-hover:bg-border">
        <GripHorizontal aria-hidden="true" className="size-5 rounded bg-background text-foreground" />
      </span>
    </div>
  );
}
