// Rules for the full-screen photo viewer in a project detail (app/lib/photo-lightbox.tsx). No imports, so node tests
// load this file directly.

/** The photo `step` places away from `index` among `count`, going round the ends: after the last comes the first. */
export function wrapPhotoIndex(index: number, step: number, count: number): number {
  if (count <= 0) return 0;
  return (((index + step) % count) + count) % count;
}

/**
 * The photo to stay on when the list changes while the viewer is open (the project's photos arrived or changed): the same
 * place, or the last photo when the list got shorter. null when there is none left, and the viewer closes.
 */
export function clampPhotoIndex(index: number, count: number): number | null {
  if (count <= 0) return null;
  return Math.min(Math.max(0, Math.trunc(index) || 0), count - 1);
}

/**
 * What a finger that went down and came up `dx`, `dy` pixels away means. Left is the next photo, right the previous one.
 * A short move is a tap, a mostly vertical one is not a swipe, and two fingers (a pinch) or a zoomed-in page (the finger
 * pans the photo) never change the photo, so pinch zoom keeps working.
 */
export function swipeDirection(
  gesture: { dx: number; dy: number; fingers?: number; zoomed?: boolean },
  minDistance = 40,
): 'next' | 'previous' | null {
  if ((gesture.fingers ?? 1) > 1 || gesture.zoomed) return null;
  const across = Math.abs(gesture.dx);
  if (across < minDistance || across <= Math.abs(gesture.dy) * 1.5) return null;
  return gesture.dx < 0 ? 'next' : 'previous';
}
