'use client';

// 사진 크게 보기 in a project detail (사례 상세): every photo of the project, one at a time, fitted to the whole screen on a
// dark background. Swipe, ← →, or the buttons move through them and go round the ends; the close button, Esc and the
// phone's back button close it. Pinch zoom is never blocked: nothing here cancels a touch, and a swipe only counts with
// one finger on an unzoomed page (photo-lightbox-rules.ts).
//
// usePhotoViewer is everything but the looks; the popup of a 공사 안내문 on the homepage (live-site-popup.tsx) uses it too.
//
// The manager has its own viewer (app/manager-weve-7519/project-photo-viewer.tsx), but that one sorts uploaded files into
// rooms; it shares nothing with this one but the dark background.
import { useCallback, useEffect, useRef, useState, type TouchEvent } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { clampPhotoIndex, swipeDirection, wrapPhotoIndex } from './photo-lightbox-rules';

export type LightboxPhoto = { src: string; alt: string; caption: string };

const VIEWER_STATE_KEY = 'photoViewer';

/**
 * Call when opening the viewer. It adds a history entry at the same address, so the phone's back button closes the viewer
 * instead of leaving the detail. The entry keeps the detail's own state (projectId), so the page's other history
 * handling sees the detail as still open.
 */
export function pushPhotoViewerEntry() {
  window.history.pushState({ ...(window.history.state || {}), [VIEWER_STATE_KEY]: true }, '');
}

/** True while the viewer's own history entry is the current one. */
export const isPhotoViewerEntry = () => Boolean(window.history.state?.[VIEWER_STATE_KEY]);

/**
 * Which photo is shown, and moving, closing, focus, keys and swipes, for a dialog that shows photos one at a time. The
 * dialog takes boxRef, its close button closeButtonRef, and the area the photo is in the swipe handlers.
 */
export function usePhotoViewer<Photo extends { src: string }>({
  photos,
  startIndex,
  onClosed,
}: {
  photos: readonly Photo[];
  startIndex: number;
  // Called once the viewer has closed (its history entry is gone): hide it and give focus back to the photo.
  onClosed: () => void;
}) {
  const count = photos.length;
  const empty = count === 0;
  const [index, setIndex] = useState(() => wrapPhotoIndex(startIndex, 0, count));
  // The photos can change while it is open (the project's photos arrive or change): it stays on a photo that exists.
  const shown = clampPhotoIndex(index, count) ?? 0;
  const boxRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const touchRef = useRef<{ x: number; y: number; fingers: number } | null>(null);
  const closingRef = useRef(false);
  const onClosedRef = useRef(onClosed);
  useEffect(() => {
    onClosedRef.current = onClosed;
  });
  const photo = empty ? undefined : photos[shown];
  const go = (step: number) => setIndex((current) => wrapPhotoIndex(clampPhotoIndex(current, count) ?? 0, step, count));

  // The close button and Esc take the viewer's history entry back off; the popstate that follows closes it. Without the
  // entry (opened some other way) it closes at once. Only once: a second Esc or click before that popstate would go back
  // again and leave the detail as well.
  const close = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    if (window.history.state?.[VIEWER_STATE_KEY]) window.history.back();
    else onClosedRef.current();
  }, []);

  // Opened with no photos, or none left while open: close. Otherwise keep the index on a photo that exists.
  useEffect(() => {
    if (empty) close();
    else setIndex((current) => clampPhotoIndex(current, count) ?? 0);
  }, [close, count, empty]);

  // Back, from the phone button or from close() above, closes the viewer.
  useEffect(() => {
    const onPopState = () => onClosedRef.current();
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Focus moves into the viewer, and the page behind it does not scroll while it shows a photo.
  useEffect(() => {
    if (empty) return;
    closeButtonRef.current?.focus();
    const { documentElement: html, body } = document;
    const before = [html.style.overflow, body.style.overflow];
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    return () => {
      html.style.overflow = before[0];
      body.style.overflow = before[1];
    };
  }, [empty]);

  // ← → move, Esc closes, and Tab stays among the viewer's buttons.
  useEffect(() => {
    if (empty) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      else if (event.key === 'ArrowRight') go(1);
      else if (event.key === 'ArrowLeft') go(-1);
      else if (event.key === 'Tab' && boxRef.current) {
        const buttons = Array.from(boxRef.current.querySelectorAll<HTMLElement>('button'));
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        const active = document.activeElement;
        const outside = !boxRef.current.contains(active);
        if (event.shiftKey && (active === first || outside)) last?.focus();
        else if (!event.shiftKey && (active === last || outside)) first?.focus();
        else return;
      } else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // The photos either side load ahead, so a swipe shows the next one at once.
  useEffect(() => {
    if (count < 2) return;
    for (const step of [1, -1]) {
      const neighbour = photos[wrapPhotoIndex(shown, step, count)];
      if (neighbour) new Image().src = neighbour.src;
    }
  }, [count, shown, photos]);

  return {
    boxRef,
    closeButtonRef,
    photo,
    shown,
    count,
    go,
    show: setIndex,
    close,
    swipe: {
      onTouchStart: (event: TouchEvent) => {
        const first = event.touches[0];
        // A second finger turns the gesture into a pinch; the start point stays the first finger's.
        touchRef.current =
          touchRef.current && event.touches.length > 1
            ? { ...touchRef.current, fingers: Math.max(touchRef.current.fingers, event.touches.length) }
            : { x: first.clientX, y: first.clientY, fingers: event.touches.length };
      },
      onTouchEnd: (event: TouchEvent) => {
        const start = touchRef.current;
        if (!start || event.touches.length > 0) return;
        touchRef.current = null;
        const end = event.changedTouches[0];
        const direction = swipeDirection({
          dx: end.clientX - start.x,
          dy: end.clientY - start.y,
          fingers: start.fingers,
          zoomed: (window.visualViewport?.scale ?? 1) > 1.01,
        });
        if (direction) go(direction === 'next' ? 1 : -1);
      },
      onTouchCancel: () => {
        touchRef.current = null;
      },
    },
  };
}

export function PhotoLightbox(props: { photos: LightboxPhoto[]; startIndex: number; onClosed: () => void }) {
  const { boxRef, closeButtonRef, photo, shown, count, go, close, swipe } = usePhotoViewer(props);
  if (!photo) return null;

  return createPortal(
    <div
      ref={boxRef}
      role="dialog"
      aria-modal="true"
      aria-label="사진 크게 보기"
      className="fixed inset-0 z-[90] flex flex-col overscroll-none bg-[#0f0e0c] text-white"
    >
      <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] md:px-6">
        <p className="min-w-0 truncate text-[15px]" aria-live="polite">
          <span className="font-bold tabular-nums">
            {shown + 1} / {count}
          </span>
          <span className="ml-3 text-white/80">{photo.caption}</span>
        </p>
        <button
          ref={closeButtonRef}
          type="button"
          onClick={close}
          aria-label="사진 크게 보기 닫기"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
        >
          <X size={24} />
        </button>
      </div>

      <div className="relative min-h-0 flex-1 pb-[env(safe-area-inset-bottom)]" {...swipe}>
        <img key={photo.src} src={photo.src} alt={photo.alt} className="absolute inset-0 h-full w-full select-none object-contain" draggable={false} />
        {count > 1 && (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label="이전 사진"
              className="absolute left-2 top-1/2 inline-flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white transition hover:bg-black/65 md:left-5 md:h-14 md:w-14"
            >
              <ChevronLeft size={30} />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label="다음 사진"
              className="absolute right-2 top-1/2 inline-flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white transition hover:bg-black/65 md:right-5 md:h-14 md:w-14"
            >
              <ChevronRight size={30} />
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
