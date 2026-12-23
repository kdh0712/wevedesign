'use client';

import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ProgressPhotoView } from '../../lib/site-progress';

export type ViewedPhotos = { photos: ProgressPhotoView[]; index: number };

// The photos of one message over the whole screen. The page around it closes it (the phone's back button too).
export function ChatPhotoViewer({ viewed, onClose }: { viewed: ViewedPhotos; onClose: () => void }) {
  const [index, setIndex] = useState(viewed.index);
  const closeRef = useRef<HTMLButtonElement>(null);
  const count = viewed.photos.length;
  const photo = viewed.photos[index];

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => before?.focus?.();
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
      if (event.key === 'ArrowLeft') setIndex((current) => Math.max(0, current - 1));
      if (event.key === 'ArrowRight') setIndex((current) => Math.min(count - 1, current + 1));
    };
    // Before the panel behind it, which also closes with Escape.
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [count, onClose]);

  const move = 'absolute top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white disabled:opacity-0';
  return (
    <div role="dialog" aria-modal="true" aria-label={`사진 ${index + 1} / ${count}`} className="fixed inset-0 z-[95] flex items-center justify-center bg-black/90" onClick={onClose}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.url} alt={`사진 ${index + 1}`} className="max-h-full max-w-full object-contain" onClick={(event) => event.stopPropagation()} />
      <button ref={closeRef} type="button" onClick={onClose} aria-label="닫기" className="absolute right-3 flex h-12 w-12 items-center justify-center rounded-full bg-black/50 text-white" style={{ top: 'calc(12px + env(safe-area-inset-top))' }}>
        <X className="h-6 w-6" aria-hidden="true" />
      </button>
      {count > 1 && (
        <div onClick={(event) => event.stopPropagation()}>
          <button type="button" onClick={() => setIndex(index - 1)} disabled={index === 0} aria-label="이전 사진" className={`${move} left-2`}>
            <ChevronLeft className="h-6 w-6" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setIndex(index + 1)} disabled={index === count - 1} aria-label="다음 사진" className={`${move} right-2`}>
            <ChevronRight className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
