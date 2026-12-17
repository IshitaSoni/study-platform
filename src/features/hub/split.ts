/**
 * The divider between the video and the notes. Moving it changes the video's width (its
 * height follows the 16:9 frame), which gives the notes below more or less room. Pure.
 */

/** Video width as a percentage of its column. */
export const MIN_VIDEO_SCALE = 40;
export const MAX_VIDEO_SCALE = 100;
export const DEFAULT_VIDEO_SCALE = 100;
/** One arrow key press. */
export const VIDEO_SCALE_STEP = 5;

export function clampVideoScale(scale: number): number {
  if (!Number.isFinite(scale)) return DEFAULT_VIDEO_SCALE;
  return Math.round(Math.min(MAX_VIDEO_SCALE, Math.max(MIN_VIDEO_SCALE, scale)));
}

/**
 * The scale after dragging the divider `deltaY` pixels (down is positive, a bigger video).
 * `columnWidth` is the width of the video's column; a 16:9 video at 100% is
 * columnWidth * 9 / 16 pixels tall.
 */
export function scaleAfterDrag(startScale: number, deltaY: number, columnWidth: number): number {
  if (columnWidth <= 0) return clampVideoScale(startScale);
  const fullHeight = (columnWidth * 9) / 16;
  return clampVideoScale(startScale + (deltaY / fullHeight) * 100);
}

/** The scale after a key press on the divider, or null if the key does nothing. */
export function scaleAfterKey(scale: number, key: string): number | null {
  switch (key) {
    case "ArrowUp":
      return clampVideoScale(scale - VIDEO_SCALE_STEP);
    case "ArrowDown":
      return clampVideoScale(scale + VIDEO_SCALE_STEP);
    case "Home":
      return MIN_VIDEO_SCALE;
    case "End":
      return MAX_VIDEO_SCALE;
    default:
      return null;
  }
}
