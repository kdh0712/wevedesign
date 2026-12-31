'use client';

// 상담 설문 편집 > "공사 고르기": the question and the parts and works the homepage's popup offers. The rules are in
// app/lib/consultation-works.ts; what is typed here is a draft until [설문 설정 반영].
import { useState } from 'react';
import { ArrowDown, ArrowUp, Check, Plus, Trash2, X } from 'lucide-react';
import { WHOLE_PART, WORK_LIMITS, addPart, addWorks, movePart, type WorkPart, type WorksConfig } from '../lib/consultation-works';

const iconButton = 'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border bg-white transition hover:bg-[#f7fafb] disabled:cursor-not-allowed disabled:opacity-40';

export function ConsultationWorksEditor({
  works,
  groups,
  onChange,
}: {
  works: WorksConfig;
  groups: ReadonlyArray<{ id: string; label: string }>;
  onChange: (update: (current: WorksConfig) => WorksConfig) => void;
}) {
  // The part whose name gets the cursor: the one just added.
  const [newPartId, setNewPartId] = useState('');
  const full = works.parts.length >= WORK_LIMITS.parts;
  const updatePart = (id: string, update: (part: WorkPart) => WorkPart) =>
    onChange((current) => ({ ...current, parts: current.parts.map((part) => (part.id === id ? update(part) : part)) }));

  return (
    <div>
      <h3 className="text-xl font-semibold">고객이 고를 공사 목록</h3>
      <p className="mt-1.5 text-sm leading-6 text-[#60717d]">
        ‘부분 공사’를 누른 고객에게 팝업 창으로 나와요. ‘○○ {WHOLE_PART}’는 부분마다 자동으로 붙어요.
      </p>
      <label className="mt-4 grid gap-2 text-sm font-semibold text-[#4d5d66]">
        질문 문구
        <input
          value={works.title}
          onChange={(event) => {
            const title = event.target.value;
            onChange((current) => ({ ...current, title }));
          }}
          className="rounded-md border border-[#d5dde2] bg-[#f7fafb] px-4 py-3 font-normal text-[#171512] outline-none focus:border-[#38a9bd] focus:bg-white"
        />
      </label>
      <div className="mt-4 grid items-start gap-3 md:grid-cols-2">
        {works.parts.map((part, index) => (
          <PartCard
            key={part.id}
            part={part}
            groups={groups}
            focusName={part.id === newPartId}
            sameName={part.name.trim() !== '' && works.parts.some((other) => other.id !== part.id && other.name.trim() === part.name.trim())}
            isFirst={index === 0}
            isLast={index === works.parts.length - 1}
            onUpdate={(update) => updatePart(part.id, update)}
            onMove={(by) => onChange((current) => movePart(current, current.parts.findIndex((item) => item.id === part.id), by))}
            onRemove={() => {
              if (part.works.length > 0 && !window.confirm(`‘${part.name.trim() || '이름 없는 부분'}’을(를) 목록에서 뺄까요?`)) return;
              onChange((current) => ({ ...current, parts: current.parts.filter((item) => item.id !== part.id) }));
            }}
          />
        ))}
      </div>
      {works.parts.length === 0 && (
        <p className="rounded-md border border-dashed border-[#d5dde2] px-3 py-6 text-center text-sm text-[#60717d]">
          목록이 비어 있어요. 이대로 두면 팝업 창 없이 ‘부분 공사’만 받아요.
        </p>
      )}
      <button
        type="button"
        disabled={full}
        onClick={() => {
          const next = addPart(works);
          setNewPartId(next.parts[next.parts.length - 1].id);
          onChange(() => next);
        }}
        className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-md border border-[#38a9bd] px-4 py-3 text-sm! font-semibold text-[#14798a] transition hover:bg-[#e8f8fb] disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Plus size={15} aria-hidden="true" />
        {full ? `부분은 ${WORK_LIMITS.parts}개까지 넣을 수 있어요` : '부분 추가 (예: 드레스룸, 다용도실)'}
      </button>
    </div>
  );
}

function PartCard({
  part,
  groups,
  focusName,
  sameName,
  isFirst,
  isLast,
  onUpdate,
  onMove,
  onRemove,
}: {
  part: WorkPart;
  groups: ReadonlyArray<{ id: string; label: string }>;
  focusName: boolean;
  sameName: boolean;
  isFirst: boolean;
  isLast: boolean;
  onUpdate: (update: (part: WorkPart) => WorkPart) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const name = part.name.trim() || '이름 없는 부분';
  const shownToNobody = groups.length > 0 && groups.every((group) => part.hiddenFor.includes(group.id));
  const note = !part.name.trim() ? '부분 이름을 적어야 저장돼요.' : sameName ? '같은 이름이 또 있어요. 이름을 바꾸거나 하나를 빼 주세요.' : shownToNobody ? '보이는 고객이 없어요. 아래에서 골라 주세요.' : '';

  return (
    <section aria-label={name} className="rounded-lg border border-[#d5dde2] bg-[#fbfcfd] p-3.5">
      <div className="flex items-center gap-1.5">
        <input
          value={part.name}
          autoFocus={focusName}
          maxLength={WORK_LIMITS.name}
          aria-label="부분 이름"
          placeholder="부분 이름 (예: 드레스룸)"
          onChange={(event) => {
            const next = event.target.value;
            onUpdate((current) => ({ ...current, name: next }));
          }}
          className="min-w-0 flex-1 rounded-md border border-[#d5dde2] bg-white px-3 py-2 font-semibold outline-none focus:border-[#38a9bd]"
        />
        <button type="button" onClick={() => onMove(-1)} disabled={isFirst} aria-label={`${name} 위로`} className={`${iconButton} border-[#d5dde2] text-[#4d5d66]`}>
          <ArrowUp size={15} aria-hidden="true" />
        </button>
        <button type="button" onClick={() => onMove(1)} disabled={isLast} aria-label={`${name} 아래로`} className={`${iconButton} border-[#d5dde2] text-[#4d5d66]`}>
          <ArrowDown size={15} aria-hidden="true" />
        </button>
        <button type="button" onClick={onRemove} aria-label={`${name} 빼기`} className={`${iconButton} border-red-200 text-red-600`}>
          <Trash2 size={15} aria-hidden="true" />
        </button>
      </div>
      {note && <p className="mt-1.5 text-xs font-semibold text-[#b3261e]">{note}</p>}
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {part.works.map((work) => (
          <span key={work} className="inline-flex items-center rounded-full border border-[#c5d3da] bg-white pl-3 text-sm font-medium">
            {work}
            <button
              type="button"
              onClick={() => onUpdate((current) => ({ ...current, works: current.works.filter((item) => item !== work) }))}
              aria-label={`${work} 빼기`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#60717d] transition hover:text-red-600"
            >
              <X size={13} aria-hidden="true" />
            </button>
          </span>
        ))}
        <WorkInput part={part} onUpdate={onUpdate} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-[#60717d]">
        <span>보이는 고객</span>
        {groups.map((group) => {
          const shown = !part.hiddenFor.includes(group.id);
          return (
            <button
              key={group.id}
              type="button"
              aria-pressed={shown}
              onClick={() =>
                onUpdate((current) => ({
                  ...current,
                  hiddenFor: current.hiddenFor.includes(group.id) ? current.hiddenFor.filter((id) => id !== group.id) : [...current.hiddenFor, group.id],
                }))
              }
              className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 text-xs! font-semibold transition ${shown ? 'border-[#38a9bd] bg-[#e8f8fb] text-[#14798a]' : 'border-[#d5dde2] bg-white text-[#60717d]'}`}
            >
              {shown && <Check size={11} aria-hidden="true" />}
              {group.label || '이름 없는 묶음'}
            </button>
          );
        })}
      </div>
    </section>
  );
}

// [+ 공사 추가] becomes a field that stays open, so several works go in one after another: Enter or a comma between them.
function WorkInput({ part, onUpdate }: { part: WorkPart; onUpdate: (update: (part: WorkPart) => WorkPart) => void }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState('');

  const add = () => {
    const result = addWorks(part, typed);
    if (result.part !== part) onUpdate((current) => addWorks(current, typed).part);
    if (!result.problem) setTyped('');
    setProblem(result.problem);
    return !result.problem;
  };
  const close = () => {
    setOpen(false);
    setTyped('');
    setProblem('');
  };

  if (part.works.length >= WORK_LIMITS.works) return <span className="text-xs text-[#60717d]">공사는 {WORK_LIMITS.works}개까지 넣을 수 있어요.</span>;
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`${part.name.trim() || '이 부분'}에 공사 추가`}
        className="inline-flex min-h-8 items-center gap-1 rounded-full border border-dashed border-[#38a9bd] px-3 text-sm! font-semibold text-[#14798a] transition hover:bg-[#e8f8fb]"
      >
        <Plus size={13} aria-hidden="true" />
        공사 추가
      </button>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <input
        value={typed}
        autoFocus
        maxLength={WORK_LIMITS.name}
        aria-label="추가할 공사"
        aria-invalid={Boolean(problem) || undefined}
        placeholder="적고 Enter"
        onChange={(event) => {
          setTyped(event.target.value);
          setProblem('');
        }}
        onKeyDown={(event) => {
          // Enter that only finishes a Korean syllable is not an answer yet.
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Enter') {
            event.preventDefault();
            add();
          } else if (event.key === 'Escape') {
            event.stopPropagation();
            close();
          }
        }}
        // Leaving the field keeps what was typed; a name that cannot be added stays on screen with the reason.
        onBlur={() => {
          if (add()) close();
        }}
        className="h-8 w-36 rounded-full border border-[#38a9bd] bg-white px-3 text-sm! outline-none"
      />
      {problem && (
        <span role="alert" className="text-xs font-semibold text-[#b3261e]">
          {problem}
        </span>
      )}
    </span>
  );
}
