'use client';

// The 시공 사례 row on the homepage: the cards flow sideways by themselves and come round again, also under a resting mouse
// (the 대표's choice, 2026-12-28). A mouse takes hold of the row and throws it, a finger swipes it, the arrows move it a card.
// It waits only while somebody moves it, while the keyboard is on a card, while a detail is open and after 멈추기.
// Visitors who ask for less motion get it standing still, with the same button to start it.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { flowSpeed, loopPosition, nextCardEdge, setsNeeded, throwSpeed } from './flowing-row-rules';

// Seconds until about two thirds of the way: for a thrown row to calm down, and for an arrow's step.
const CALM_SECONDS = 0.4;
const ARROW_SECONDS = 0.13;
// The browser has finished a swipe or a wheel turn when the row has stood still this long.
const SETTLED_MS = 180;
// A press that moves less than this is a click on the card.
const DRAG_PX = 6;

const buttonClass =
  'h-11 w-11 items-center justify-center rounded-full border border-[#d8d1c5] bg-white text-[#171512] transition hover:border-[#171512]';

export function FlowingRow<T>({
  items,
  itemKey,
  renderItem,
  itemClassName,
  name,
  held,
}: {
  items: readonly T[];
  itemKey: (item: T) => string;
  // copy: a repeat of a card for the loop. A mouse can use it; the keyboard and screen readers only meet the first set.
  renderItem: (item: T, copy: boolean) => ReactNode;
  itemClassName: string;
  // What the cards are, for the button labels ("시공 사례").
  name: string;
  // Something lies over the row (a detail window).
  held: boolean;
}) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const [sets, setSets] = useState(1);
  const [paused, setPaused] = useState(false);
  const count = items.length;
  const looping = sets > 1;
  const state = useRef({
    looping,
    waiting: false,
    position: 0,
    // The scroll position we last wrote: any other one was made by the browser (a finger, a wheel, the Tab key).
    written: 0,
    speed: 0,
    arrow: 0,
    period: 0,
    step: 0,
    touching: false,
    browserMovedAt: -Infinity,
    pressed: false,
    dragged: false,
    onKeyboard: false,
  });

  useLayoutEffect(() => {
    state.current.looping = looping;
    state.current.waiting = paused || held;
  });

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setPaused(true);
  }, []);

  const place = useCallback((position: number) => {
    const row = rowRef.current;
    const now = state.current;
    if (!row) return;
    now.position = now.looping ? loopPosition(position, now.period) : Math.max(0, Math.min(position, row.scrollWidth - row.clientWidth));
    row.scrollLeft = now.position;
    now.written = row.scrollLeft;
  }, []);

  // The size of a card and of the whole set, and from them how often the set is repeated.
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const measure = () => {
      const now = state.current;
      const left = (index: number) => row.children[index].getBoundingClientRect().left;
      const step = count > 1 && row.children.length >= count ? left(1) - left(0) : 0;
      const period = row.children.length > count ? left(count) - left(0) : step * count;
      if (step > 0 && now.step > 0 && Math.abs(step - now.step) > 0.5) place((now.position * step) / now.step);
      now.step = step;
      now.period = period;
      // Cards that all fit stand still: a loop would show the same card twice at once.
      setSets(period > row.clientWidth ? setsNeeded(period, row.clientWidth) : 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [count, sets, place]);

  // Moves the row, only while it is on the screen.
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    let frame = 0;
    let last = 0;
    const tick = (at: number) => {
      frame = window.requestAnimationFrame(tick);
      const seconds = Math.min((at - last) / 1000, 0.05);
      last = at;
      const now = state.current;
      if (now.pressed) return;
      if (now.touching || at - now.browserMovedAt < SETTLED_MS) {
        now.position = row.scrollLeft;
        now.speed = 0;
        now.arrow = 0;
        return;
      }
      if (now.browserMovedAt > 0) {
        now.browserMovedAt = -Infinity;
        now.written = row.scrollLeft;
        // Back at the very first card: go on one period further, so the next swipe finds cards on its left as well.
        if (now.looping && !now.onKeyboard && now.position < now.step) place(now.position + now.period);
      }
      let move = 0;
      if (now.arrow) {
        move = Math.abs(now.arrow) < 0.5 ? now.arrow : now.arrow * (1 - Math.exp(-seconds / ARROW_SECONDS));
        now.arrow -= move;
        now.speed = 0;
      } else {
        const flow = now.looping && !now.waiting && !now.onKeyboard ? flowSpeed(window.devicePixelRatio) : 0;
        now.speed = flow + (now.speed - flow) * Math.exp(-seconds / CALM_SECONDS);
        if (!flow && Math.abs(now.speed) < 4) now.speed = 0;
        move = now.speed * seconds;
      }
      if (move) place(now.position + move);
    };

    // A photo starts loading two cards before it comes into view, so none slides in empty.
    const photos = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.querySelectorAll('img').forEach((image) => (image.loading = 'eager'));
          photos.unobserve(entry.target);
        });
      },
      { root: row, rootMargin: '0px 820px' },
    );
    const screen = new IntersectionObserver(([entry]) => {
      window.cancelAnimationFrame(frame);
      if (!entry.isIntersecting) return;
      last = performance.now();
      frame = window.requestAnimationFrame(tick);
      Array.from(row.children).forEach((card) => photos.observe(card));
    });
    screen.observe(row);

    const browserMoved = () => {
      state.current.browserMovedAt = performance.now();
    };
    const onScroll = () => {
      if (!state.current.pressed && Math.abs(row.scrollLeft - state.current.written) > 1.5) browserMoved();
    };
    const onWheel = (event: WheelEvent) => {
      if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) browserMoved();
    };
    const onTouchStart = () => {
      state.current.touching = true;
    };
    const onTouchEnd = (event: TouchEvent) => {
      if (event.touches.length) return;
      state.current.touching = false;
      browserMoved();
    };
    // A mouse on the move again means the keyboard is done with the card it stands on.
    const onMouse = () => {
      state.current.onKeyboard = false;
    };
    row.addEventListener('scroll', onScroll, { passive: true });
    row.addEventListener('wheel', onWheel, { passive: true });
    row.addEventListener('touchstart', onTouchStart, { passive: true });
    row.addEventListener('touchend', onTouchEnd, { passive: true });
    row.addEventListener('touchcancel', onTouchEnd, { passive: true });
    window.addEventListener('pointermove', onMouse, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      photos.disconnect();
      screen.disconnect();
      row.removeEventListener('scroll', onScroll);
      row.removeEventListener('wheel', onWheel);
      row.removeEventListener('touchstart', onTouchStart);
      row.removeEventListener('touchend', onTouchEnd);
      row.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('pointermove', onMouse);
    };
  }, [count, sets, place]);

  const stopDragRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopDragRef.current?.(), []);

  const press = (event: PointerEvent<HTMLDivElement>) => {
    const row = rowRef.current;
    if (!row || event.pointerType === 'touch' || event.button !== 0) return;
    stopDragRef.current?.();
    const now = state.current;
    const startX = event.clientX;
    const startPosition = row.scrollLeft;
    let samples = [{ x: startX, at: event.timeStamp }];
    Object.assign(now, { pressed: true, dragged: false, position: startPosition, speed: 0, arrow: 0, browserMovedAt: -Infinity });

    const move = (next: globalThis.PointerEvent) => {
      // The button came up where the page could not hear it.
      if (!(next.buttons & 1)) return release(next);
      if (!now.dragged && Math.abs(next.clientX - startX) < DRAG_PX) return;
      now.dragged = true;
      row.dataset.grabbed = '';
      samples = [...samples.slice(-12), { x: next.clientX, at: next.timeStamp }];
      place(startPosition - (next.clientX - startX));
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      stopDragRef.current = null;
      delete row.dataset.grabbed;
      now.pressed = false;
      // The click that follows a drag comes before this timer (see swallowClick).
      window.setTimeout(() => (now.dragged = false), 0);
    };
    const release = (next: globalThis.PointerEvent) => {
      if (now.dragged) now.speed = throwSpeed(samples, next.timeStamp);
      stop();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    stopDragRef.current = stop;
  };

  // Letting go of the row over a card is not a click on that card.
  const swallowClick = (event: MouseEvent) => {
    if (!state.current.dragged) return;
    event.preventDefault();
    event.stopPropagation();
  };

  const moveByCard = (direction: 1 | -1) => {
    const now = state.current;
    const from = now.position + now.arrow;
    now.arrow += nextCardEdge(from, now.step, direction) - from;
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const move = now.arrow;
    now.arrow = 0;
    place(now.position + move);
  };

  return (
    <>
      <div
        ref={rowRef}
        onPointerDown={press}
        onClickCapture={swallowClick}
        onDragStart={(event) => event.preventDefault()}
        onFocus={(event) => {
          if (event.target.matches(':focus-visible')) state.current.onKeyboard = true;
        }}
        onBlur={() => {
          state.current.onKeyboard = false;
        }}
        // The padding above and below, taken back by the margins, is room for the shadows of the cards.
        className="flowing-row -mx-4 -mb-9 -mt-5 flex items-stretch gap-5 overflow-x-auto px-4 pb-14 pt-5 md:-mx-8 md:px-8"
      >
        {Array.from({ length: sets }, (_, set) =>
          items.map((item) => (
            <div
              key={`${set}-${itemKey(item)}`}
              className={itemClassName}
              aria-hidden={set > 0 || undefined}
              // A copy is clicked but never focused: focus inside aria-hidden would be lost to a screen reader.
              onMouseDown={set > 0 ? (event) => event.preventDefault() : undefined}
            >
              {renderItem(item, set > 0)}
            </div>
          )),
        )}
      </div>
      {count > 1 && (
        <div className="relative mt-3 flex justify-end gap-2">
          {looping && (
            <button
              type="button"
              onClick={() => setPaused((value) => !value)}
              aria-label={paused ? `${name} 자동 넘김 다시 시작` : `${name} 자동 넘김 멈추기`}
              className={`flex ${buttonClass}`}
            >
              {paused ? <Play size={16} fill="currentColor" /> : <Pause size={16} fill="currentColor" />}
            </button>
          )}
          <button type="button" onClick={() => moveByCard(-1)} aria-label={`이전 ${name}`} className={`hidden md:flex ${buttonClass}`}>
            <ChevronLeft size={20} />
          </button>
          <button type="button" onClick={() => moveByCard(1)} aria-label={`다음 ${name}`} className={`hidden md:flex ${buttonClass}`}>
            <ChevronRight size={20} />
          </button>
        </div>
      )}
    </>
  );
}
