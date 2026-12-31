'use client';

import { useEffect, useId, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { printFileTitle } from '../../lib/print-file-name';
import type { SitePlanView } from '../../lib/site-plans';
import { errorText } from '../progress-manager';

// Prints the picture alone, on one sheet turned the way the plan lies. The page itself is not printed: its print styles
// belong to the 서류 출력 documents.
export function printPlan(plan: SitePlanView, siteTitle: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(frame);
    const page = frame.contentDocument;
    const view = frame.contentWindow;
    if (!page || !view) {
      frame.remove();
      reject(new Error('인쇄 창을 열지 못했어요.'));
      return;
    }
    const wide = plan.photo.width >= plan.photo.height;
    const style = page.createElement('style');
    style.textContent = `@page{size:A4 ${wide ? 'landscape' : 'portrait'};margin:10mm}html,body{margin:0;height:100%}img{display:block;margin:0 auto;max-width:100%;max-height:${wide ? 188 : 275}mm;object-fit:contain}`;
    page.head.appendChild(style);
    // A PDF saved from the print window takes the page's title as its name.
    const title = printFileTitle(siteTitle, plan.name === '도면' ? '도면' : `도면 ${plan.name}`);
    const before = document.title;
    const done = () => {
      document.title = before;
      frame.remove();
    };
    const picture = page.createElement('img');
    picture.onerror = () => {
      done();
      reject(new Error('그림을 불러오지 못해 인쇄하지 못했어요.'));
    };
    picture.onload = () => {
      page.title = title;
      document.title = title;
      view.addEventListener('afterprint', () => window.setTimeout(done, 0));
      view.focus();
      view.print();
      resolve();
    };
    picture.src = plan.photo.url;
    page.body.appendChild(picture);
  });
}

// The kept plans, one at a time and large. A press on the picture shows it at its own size, to read the numbers on it.
export function SitePlanViewDialog({
  siteTitle,
  plans,
  index,
  onMove,
  onReload,
  onDelete,
  onClose,
}: {
  siteTitle: string;
  plans: SitePlanView[];
  index: number;
  onMove: (index: number) => void;
  // Reads the plans again, with new picture URLs.
  onReload: () => Promise<unknown>;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
}) {
  const plan = plans[index];
  const count = plans.length;
  const [zoomed, setZoomed] = useState(false);
  const [broken, setBroken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const titleId = useId();

  useEffect(() => {
    setZoomed(false);
    setError('');
  }, [plan.id]);
  useEffect(() => setBroken(false), [plan.photo.url]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowLeft' && index > 0) onMove(index - 1);
      if (event.key === 'ArrowRight' && index < count - 1) onMove(index + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, count, onMove, onClose]);

  const run = async (work: () => Promise<unknown>, failed: string) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (caught) {
      setError(errorText(caught, failed));
    } finally {
      setBusy(false);
    }
  };

  const move = 'absolute top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-[#171512]/60 text-white disabled:opacity-0';
  const foot = 'rounded-md border px-4 py-2.5 text-[15px]! font-semibold! disabled:opacity-40';
  const missing = broken || !plan.photo.url;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="no-print fixed inset-0 z-[80] flex items-center justify-center bg-[#171512]/50 p-4 text-[#171512]"
    >
      <section className="flex max-h-[calc(100vh-32px)] w-full max-w-[1000px] flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#d5dde2] px-6 pb-4 pt-5">
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-[0.2em] text-[#38a9bd]">FLOOR PLAN</p>
            <h2 id={titleId} className="mt-0.5 truncate text-xl font-semibold">
              도면 그림 · {plan.name}
              {count > 1 && <span className="ml-2 text-sm font-normal text-[#60717d]">{index + 1} / {count}</span>}
            </h2>
            <p className="mt-0.5 truncate text-[13px] text-[#60717d]">{siteTitle}</p>
          </div>
          <button type="button" autoFocus onClick={onClose} aria-label="닫기" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#eef3f5]">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="relative min-h-0 flex-1">
          {missing ? (
            <div className="grid h-[40vh] place-content-center gap-3 text-center text-sm text-[#60717d]">
              <p>그림을 불러오지 못했어요.</p>
              <button type="button" disabled={busy} onClick={() => void run(onReload, '도면을 불러오지 못했어요.')} className={`${foot} border-[#d5dde2] bg-white text-[#171512]`}>
                다시 불러오기
              </button>
            </div>
          ) : (
            <div className={`h-[calc(100vh-230px)] bg-[#f7fafb] ${zoomed ? 'overflow-auto' : 'flex items-center justify-center p-4'}`}>
              {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
              <img
                key={plan.photo.url}
                src={plan.photo.url}
                alt={`${plan.name} 도면`}
                title={zoomed ? '누르면 한눈에 보여요' : '누르면 더 크게 보여요'}
                onClick={() => setZoomed((value) => !value)}
                onError={() => setBroken(true)}
                className={zoomed ? 'mx-auto max-w-none cursor-zoom-out' : 'max-h-full max-w-full cursor-zoom-in object-contain'}
              />
            </div>
          )}
          {count > 1 && (
            <>
              <button type="button" onClick={() => onMove(index - 1)} disabled={index === 0} aria-label="이전 도면" className={`${move} left-3`}>
                <ChevronLeft size={24} aria-hidden="true" />
              </button>
              <button type="button" onClick={() => onMove(index + 1)} disabled={index === count - 1} aria-label="다음 도면" className={`${move} right-3`}>
                <ChevronRight size={24} aria-hidden="true" />
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 border-t border-[#d5dde2] px-6 py-3.5">
          <span className={`flex-1 text-[13px] ${error ? 'text-[#8a1f17]' : 'text-[#60717d]'}`} role={error ? 'alert' : undefined}>
            {error || '직원만 봐요. 고객 화면에는 나오지 않아요.'}
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (window.confirm(`'${plan.name}' 도면을 지울까요? 지우면 되돌릴 수 없어요.`)) void run(() => onDelete(plan.id), '도면을 지우지 못했어요. 다시 시도해 주세요.');
            }}
            className={`${foot} border-[#f3c9c5] bg-white text-[#b3261e] hover:bg-red-50`}
          >
            지우기
          </button>
          <button type="button" disabled={busy || missing} onClick={() => void run(() => printPlan(plan, siteTitle), '인쇄하지 못했어요.')} className={`${foot} border-[#d5dde2] bg-white hover:bg-[#f2f6f8]`}>
            인쇄
          </button>
          <button type="button" onClick={onClose} className={`${foot} border-[#171512] bg-[#171512] text-white`}>
            닫기
          </button>
        </div>
      </section>
    </div>
  );
}
