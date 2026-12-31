'use client';

// 상담 신청의 "어떤 공사를 생각하고 계세요?" and its popup (spec docs/superpowers/specs/2026-12-31-consultation-email-works-design.md).
// The list, the picking and the stored text are in app/lib/consultation-works.ts.
import { useEffect, useId, useRef } from 'react';
import { Check, X } from 'lucide-react';
import { WHOLE_PART, WORK_SCOPES, WORK_SCOPE_PARTIAL, countPicks, pickedParts, type WorkPart, type WorkPicks } from '@/app/lib/consultation-works';

export function WorkScopeQuestion({
  scope,
  parts,
  picks,
  onChoose,
  onEditPicks,
}: {
  scope: string;
  parts: readonly WorkPart[];
  picks: WorkPicks;
  onChoose: (scope: string) => void;
  onEditPicks: () => void;
}) {
  const picked = scope === WORK_SCOPE_PARTIAL ? pickedParts(parts, picks) : [];
  return (
    <>
      <div className="mt-6 grid gap-3 md:mt-12 md:grid-cols-3 md:gap-5">
        {WORK_SCOPES.map((item) => {
          const selected = scope === item.value;
          return (
            <button
              key={item.value}
              type="button"
              aria-pressed={selected}
              aria-haspopup={item.value === WORK_SCOPE_PARTIAL && parts.length > 0 ? 'dialog' : undefined}
              onClick={() => onChoose(item.value)}
              className={`flex min-h-[72px] w-full items-center justify-between gap-3 rounded-[10px] border px-5 py-3 text-left transition ${
                selected ? 'border-[#171512] bg-[#171512] text-white' : 'border-[#ece4d6] bg-[#faf7f1] text-[#171512] hover:border-[#bfb3a0] hover:bg-white'
              }`}
            >
              <span>
                <span className="block text-base font-semibold">{item.value}</span>
                <span className={`mt-0.5 block text-sm font-normal ${selected ? 'text-white/75' : 'text-[#625d54]'}`}>{item.note}</span>
              </span>
              {selected && <Check size={18} className="shrink-0" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      {picked.length > 0 && (
        <div className="mt-5 rounded-[10px] border border-[#eadfcd] bg-[#fffdf8] p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="font-semibold">고르신 공사</p>
            <button
              type="button"
              onClick={onEditPicks}
              className="min-h-11 rounded-full border border-[#d8d1c5] bg-white px-4 py-2 text-sm! font-semibold text-[#171512] transition hover:border-[#171512]"
            >
              다시 고르기
            </button>
          </div>
          <dl className="mt-3 grid gap-2 text-[15px] leading-6">
            {picked.map((item) => (
              <div key={item.name} className="grid grid-cols-[6rem_1fr] gap-3">
                <dt className="break-keep text-[#6f675c]">{item.name}</dt>
                <dd className="font-medium">{item.works.join(', ')}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </>
  );
}

// How the popup was left: 'done' with something picked, 'skip' with nothing, 'close' by ×, Esc, the phone's back button or a
// tap beside it. What was picked is kept in every case; the page decides what the answer becomes.
export type WorksDialogEnd = 'done' | 'skip' | 'close';

export function ConsultationWorksDialog({
  parts,
  picks,
  onToggle,
  onEnd,
}: {
  parts: readonly WorkPart[];
  picks: WorkPicks;
  onToggle: (part: WorkPart, work: string) => void;
  onEnd: (end: WorksDialogEnd) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const endRef = useRef<WorksDialogEnd>('close');
  const titleId = useId();
  const count = countPicks(parts, picks);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = previousOverflow;
    };
  }, []);

  // Always through the dialog's own close, which gives the focus back to the button that opened it.
  const end = (how: WorksDialogEnd) => {
    endRef.current = how;
    dialogRef.current?.close();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={() => onEnd(endRef.current)}
      onClick={(event) => {
        if (event.target === event.currentTarget) end('close');
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none items-end justify-center bg-transparent p-0 text-[#171512] backdrop:bg-[#171512]/55 open:flex md:items-center md:px-4 md:py-6"
    >
      <div className="flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-[18px] bg-white shadow-2xl md:max-w-3xl md:rounded-[14px]">
        <div className="flex items-start justify-between gap-4 px-5 pb-4 pt-5 md:px-8 md:pt-7">
          <div>
            <h3 id={titleId} className="text-xl font-semibold md:text-2xl">
              공사할 곳을 골라 주세요
            </h3>
            <p className="mt-1 text-sm text-[#625d54]">여러 개 골라도 돼요. 정확하지 않아도 괜찮아요.</p>
          </div>
          <button type="button" onClick={() => end('close')} aria-label="닫기" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-[#f3efe7]">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-[#ece6dc] px-5 md:px-8">
          {parts.map((part) => (
            <section key={part.id} aria-label={part.name} className="border-b border-[#ece6dc] py-4 md:grid md:grid-cols-[110px_1fr] md:items-start md:gap-4">
              <h4 className="mb-2.5 break-keep font-semibold md:mb-0 md:pt-2.5">{part.name}</h4>
              <div className="flex flex-wrap gap-2">
                {[WHOLE_PART, ...part.works].map((work) => {
                  const selected = Boolean(picks[part.id]?.includes(work));
                  return (
                    <button
                      key={work}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onToggle(part, work)}
                      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-[15px]! font-medium transition ${
                        selected ? 'border-[#171512] bg-[#171512] text-white' : 'border-[#ddd3c2] bg-[#faf7f1] text-[#171512] hover:border-[#bfb3a0]'
                      }`}
                    >
                      {selected && <Check size={15} className="shrink-0" aria-hidden="true" />}
                      {work === WHOLE_PART ? `${part.name} ${WHOLE_PART}` : work}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
          <p className="py-4 text-sm leading-6 text-[#625d54]">목록에 없는 공사는 마지막 단계의 요청사항에 적어 주세요.</p>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-[#ece6dc] bg-white px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 md:px-8">
          <p aria-live="polite" className="text-sm text-[#625d54]">
            {count > 0 ? (
              <>
                <strong className="text-base text-[#171512]">{count}개</strong> 골랐어요
              </>
            ) : (
              '아직 고르지 않았어요'
            )}
          </p>
          <button
            type="button"
            onClick={() => end(count > 0 ? 'done' : 'skip')}
            className={`h-12 shrink-0 rounded-full border border-[#171512] px-8 font-semibold transition ${count > 0 ? 'bg-[#171512] text-white hover:bg-[#2f2a23]' : 'bg-white text-[#171512]'}`}
          >
            {count > 0 ? '다 골랐어요' : '건너뛰기'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
