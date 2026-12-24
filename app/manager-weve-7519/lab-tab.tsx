'use client';

import { ArrowLeft, FlaskConical, Loader2, Monitor } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LAB_EXPERIMENTS, type LabExperiment } from '../lib/manager-lab';
import { Panel } from './office-ui';

// 실험실 tab: features still being tried out (app/lib/manager-lab.ts). Each opens full screen in a same-origin frame.

function BetaBadge() {
  return <span className="rounded-full bg-[#fff1d6] px-2 py-0.5 text-xs font-bold text-[#8a5a00]">베타</span>;
}

export function LabTab() {
  const [open, setOpen] = useState<LabExperiment | null>(null);

  return (
    <>
      <Panel title="실험실">
        <p className="text-sm text-[#60717d]">
          아직 만들고 있는 기능을 미리 써 보는 곳이에요. 써 보고 불편한 점이나 있었으면 하는 기능을 대표님께 알려 주세요. 의견을 받아 실제 기능으로 만들어요.
        </p>
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          {LAB_EXPERIMENTS.map((experiment) => (
            <article key={experiment.id} className="flex flex-col rounded-lg border border-[#d5dde2] bg-[#f7fafb] p-4">
              <div className="flex items-center gap-2">
                <FlaskConical size={18} className="text-[#38a9bd]" aria-hidden="true" />
                <h3 className="text-base font-semibold text-[#171512]">{experiment.title}</h3>
                <BetaBadge />
              </div>
              <p className="mt-2 text-sm text-[#33424c]">{experiment.summary}</p>
              <p className="mt-3 text-xs font-bold text-[#60717d]">이렇게 써 보세요</p>
              <ul className="mt-1 grid gap-1 text-sm text-[#33424c]">
                {experiment.tryThis.map((line) => (
                  <li key={line} className="flex gap-2">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#38bcd4]" aria-hidden="true" />
                    {line}
                  </li>
                ))}
              </ul>
              <p className="mt-3 rounded-md bg-[#fff8e8] px-3 py-2 text-xs text-[#6b4e12]">{experiment.notYet}</p>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-xs text-[#60717d]">
                  <Monitor size={14} aria-hidden="true" />
                  컴퓨터 화면에 맞춰 만들었어요
                </span>
                <button
                  type="button"
                  onClick={() => setOpen(experiment)}
                  className="rounded-md bg-[#273541] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1c2731]"
                >
                  열어 보기
                </button>
              </div>
            </article>
          ))}
        </div>
      </Panel>
      {open && <LabFrame experiment={open} onClose={() => setOpen(null)} />}
    </>
  );
}

// Full screen above the manager page. It goes to document.body, outside the page's 0.9 zoom, so the experiment gets the
// whole window at its real size.
function LabFrame({ experiment, onClose }: { experiment: LabExperiment; onClose: () => void }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-[#faf6ef]" role="dialog" aria-modal="true" aria-label={`실험실 · ${experiment.title}`}>
      <header className="flex items-center gap-3 border-b border-[#d5dde2] bg-white px-3 py-1.5 text-[#171512]">
        <button
          type="button"
          onClick={onClose}
          className="flex h-10 shrink-0 items-center gap-1 rounded-md px-2 text-sm font-semibold text-[#4d5d66] hover:bg-[#edf2f5]"
        >
          <ArrowLeft size={18} aria-hidden="true" />
          실험실
        </button>
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-semibold">{experiment.title}</span>
          <BetaBadge />
        </span>
        <span className="ml-auto hidden truncate text-xs text-[#60717d] md:block">고친 내용은 이 브라우저에만 남아요 · 현장·견적과 연결되지 않아요</span>
      </header>
      <div className="relative min-h-0 flex-1">
        <iframe
          ref={frameRef}
          src={experiment.url}
          title={experiment.title}
          allowFullScreen
          onLoad={() => {
            setLoaded(true);
            // Shortcut keys work at once, without a first click into the page.
            frameRef.current?.contentWindow?.focus();
          }}
          className="h-full w-full border-0"
        />
        {!loaded && (
          <div className="absolute inset-0 grid place-items-center bg-[#faf6ef]">
            <Loader2 className="h-6 w-6 animate-spin text-[#8b8276]" aria-label="불러오는 중" />
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
