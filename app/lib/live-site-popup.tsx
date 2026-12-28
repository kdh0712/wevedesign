'use client';

// The popup a pressed 공사 안내문 opens on the homepage: one white window with the notice on the left, the groups of its
// photos (현관, 거실 … or 철거, 목공 …) in the middle and the chosen group's photo on the right. On a phone the same three stand one under the other. The page
// stays visible behind it. Moving, closing, keys and swipes are usePhotoViewer's (photo-lightbox.tsx).
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { liveDateText, livePhotoSrc, livePlaceText, photosByGroup, type LiveSite } from './live-sites';
import { usePhotoViewer } from './photo-lightbox';

export function LiveSitePopup({ site, notice, onClosed }: { site: LiveSite; notice: ReactNode; onClosed: () => void }) {
  // In the order of the groups, so the arrows walk through one after the other.
  const { groups, photos } = useMemo(() => {
    const groups = photosByGroup(site.photos);
    return {
      groups,
      photos: groups.flatMap((group) =>
        group.photos.map((photo, index) => ({
          src: livePhotoSrc(photo.id, 1600),
          alt: `${livePlaceText(site)} ${group.name || '현장'} 사진 ${index + 1}`,
          group: group.name,
          count: group.photos.length > 1 ? `${index + 1} / ${group.photos.length}` : '',
          date: liveDateText(photo.date),
        })),
      ),
    };
  }, [site]);
  const { boxRef, closeButtonRef, photo, count, go, show, close, swipe } = usePhotoViewer({ photos, startIndex: 0, onClosed });
  const pressedOutsideRef = useRef(false);
  const railRef = useRef<HTMLDivElement>(null);
  const group = photo?.group;

  // With more groups than fit, the arrows and swipes keep the chosen one in sight.
  useEffect(() => {
    const rail = railRef.current;
    const chosen = rail?.querySelector('[aria-pressed=true]');
    if (!rail || !chosen) return;
    const [outer, inner] = [rail.getBoundingClientRect(), chosen.getBoundingClientRect()];
    rail.scrollBy({ left: inner.left + inner.width / 2 - (outer.left + outer.width / 2), top: inner.top + inner.height / 2 - (outer.top + outer.height / 2) });
  }, [group]);

  if (!photo) return null;
  const isOutside = (target: EventTarget) => !(target as Element).closest('[data-popup-window]');

  return createPortal(
    <div
      ref={boxRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${livePlaceText(site)} 현장 사진`}
      className="fixed inset-0 z-[90] flex items-center justify-center overscroll-none bg-[#171512]/45 p-4 text-[#171512]"
      onMouseDown={(event) => {
        pressedOutsideRef.current = isOutside(event.target);
      }}
      onClick={(event) => {
        if (pressedOutsideRef.current && isOutside(event.target)) close();
      }}
    >
      {/* From md up everything is in em, so the window keeps its shape: as large as the screen allows. */}
      <div
        data-popup-window
        className="relative flex max-h-full w-full max-w-[30rem] flex-col bg-white shadow-[0_24px_70px_rgba(23,21,18,0.38)] md:grid md:h-[27.5em] md:w-[52.5em] md:max-w-none md:grid-cols-[19em_auto_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)] md:text-[length:clamp(14px,min(calc((100vw-48px)/52.5),2.9vh),24px)]"
      >
        <div className="min-h-0 overflow-y-auto overscroll-contain md:contents">
          <div className="text-[15px] md:min-h-0 md:overflow-y-auto md:text-[1em] [&_article]:shadow-none">{notice}</div>

          {groups[0].name ? (
            <div
              ref={railRef}
              role="group"
              aria-label="사진 분류"
              className="sticky top-0 z-10 flex overflow-x-auto border-y border-[#cfcac0] bg-[#f4f1eb] pr-14 md:static md:w-[max(5.25rem,5em)] md:flex-col md:overflow-y-auto md:overflow-x-hidden md:border-x md:border-y-0 md:pr-0"
            >
              {groups.map(({ name }) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={name === group}
                  onClick={() => show(photos.findIndex((item) => item.group === name))}
                  className={`min-h-12 shrink-0 border-r border-[#cfcac0] px-4 transition-colors md:min-h-[max(2.75rem,2.4em)] md:border-b md:border-r-0 md:px-1 ${name === group ? 'bg-[#171512] text-white' : 'hover:bg-white'}`}
                >
                  <span className="whitespace-nowrap text-base font-semibold md:text-[length:max(15px,0.75em)]">{name}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="border-t border-[#cfcac0] md:border-l md:border-t-0" />
          )}

          <div className="flex min-w-0 flex-col md:min-h-0">
            <div className="relative aspect-square bg-[#e6e2da] md:aspect-auto md:min-h-0 md:flex-1" {...swipe}>
              <img key={photo.src} src={photo.src} alt={photo.alt} className="absolute inset-0 h-full w-full select-none object-contain" draggable={false} />
            </div>
            <div className="flex min-h-14 items-center justify-between gap-3 pl-4 pr-2">
              <p className="min-w-0 truncate text-base" aria-live="polite">
                <span className="font-semibold tabular-nums">{[photo.group, photo.count].filter(Boolean).join(' ')}</span>
                <span className="ml-3 text-[#625d54]">{photo.date}</span>
              </p>
              {count > 1 && (
                <div className="flex shrink-0">
                  {([-1, 1] as const).map((step) => (
                    <button key={step} type="button" onClick={() => go(step)} aria-label={step < 0 ? '이전 사진' : '다음 사진'} className="flex h-11 w-11 items-center justify-center rounded-full transition hover:bg-[#f4f1eb]">
                      {step < 0 ? <ChevronLeft size={24} /> : <ChevronRight size={24} />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <button
          ref={closeButtonRef}
          type="button"
          onClick={close}
          aria-label="현장 사진 닫기"
          className="absolute right-2 top-2 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#171512] shadow-[0_2px_8px_rgba(23,21,18,0.22)] transition hover:bg-[#f4f1eb]"
        >
          <X size={22} />
        </button>
      </div>
    </div>,
    document.body,
  );
}
