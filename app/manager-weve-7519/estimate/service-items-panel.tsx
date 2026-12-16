'use client';

import { useEffect, useState } from 'react';
import { emptyServiceItem, normalizeServiceItems, type ServiceItem } from '../../lib/estimate-service-items';
import { NumberTextInput } from './number-text-input';

// 서류 출력 → 세부내역서's 참고 사항 (saved as 서비스 항목): items listed after the 세부내역서's 총합계 without amounts, each
// with a 표시 문구 (서비스 unless typed otherwise) in place of the 단가·금액 (spec
// docs/superpowers/specs/2026-12-16-detail-service-items-design.md). The panel only sums them up; they are typed in a
// popup, and [적용] keeps the rows with a 품명 (normalizeServiceItems). Saved with the estimate version.
// The text size sits on the containers: the global button and input rules reset an element's own font.
const MAX_ITEMS = 50;
const MAX_TEXT = 100;
const PREVIEW_COUNT = 3;
const NOTE_SUGGESTIONS = ['서비스', '무상', '별도', '고객 지급'];
const inputClass = 'w-full min-w-0 rounded-md border border-[#d5dde2] bg-white px-2 py-1.5 outline-none focus:border-[#38a9bd]';
const GRID = 'grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_3.5rem_4.5rem_minmax(0,1.4fr)_1.75rem] items-center gap-2';

function newServiceId() {
  return `service-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function ServiceItemsPanel({ items, onChange }: { items: ServiceItem[]; onChange: (items: ServiceItem[]) => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const shown = items.filter((item) => item.name.trim());
  const preview = shown.slice(0, PREVIEW_COUNT);

  return (
    <div className="mt-4 grid grid-cols-1 gap-2 rounded-md border border-[#d5dde2] bg-[#f8fbfc] p-3 text-sm">
      <p className="font-bold text-[#171512]">
        참고 사항 <span className="text-xs font-normal text-[#8a979f]">세부내역서 맨 끝, 금액 없이</span>
      </p>
      {shown.length === 0 ? (
        <p className="text-xs text-[#8a979f]">없으면 세부내역서에 아무것도 나오지 않아요.</p>
      ) : (
        <div className="grid gap-0.5 text-xs">
          {preview.map((item) => (
            <div key={item.id} className="flex items-baseline justify-between gap-2">
              <span className="truncate font-semibold text-[#171512]">{item.name}</span>
              <span className="shrink-0 text-[#1d6d7b]">{item.note || '빈칸'}</span>
            </div>
          ))}
          {shown.length > PREVIEW_COUNT && <span className="text-[#8a979f]">외 {shown.length - PREVIEW_COUNT}개</span>}
        </div>
      )}
      <button type="button" onClick={() => setIsOpen(true)} className="mt-1 rounded-md bg-[#171512] px-3 py-2 text-sm font-semibold text-white">
        {shown.length ? `참고 사항 설정 (${shown.length}개)` : '참고 사항 추가'}
      </button>
      {isOpen && (
        <ServiceItemsDialog
          items={items}
          onApply={(next) => {
            onChange(next);
            setIsOpen(false);
          }}
          onClose={() => setIsOpen(false)}
        />
      )}
    </div>
  );
}

// [참고 사항 설정]: the items in a table (품명, 규격, 단위, 수량, 표시 문구). Nothing changes until [적용].
function ServiceItemsDialog({ items, onApply, onClose }: { items: ServiceItem[]; onApply: (items: ServiceItem[]) => void; onClose: () => void }) {
  // Opens with a blank row when there is nothing yet, so typing can start at once.
  const [draft, setDraft] = useState<ServiceItem[]>(() => (items.length ? items.map((item) => ({ ...item })) : [emptyServiceItem(newServiceId())]));
  const [focusId, setFocusId] = useState(() => (items.length ? '' : draft[0]?.id || ''));

  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onClose]);

  const update = (id: string, patch: Partial<ServiceItem>) => setDraft((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  const remove = (id: string) => setDraft((current) => current.filter((item) => item.id !== id));
  const add = () => {
    const item = emptyServiceItem(newServiceId());
    setDraft((current) => [...current, item]);
    setFocusId(item.id);
  };
  // Rows left without a 품명 are dropped on [적용]; said only once some row has one, so a fresh popup stays quiet.
  const unnamed = draft.filter((item) => !item.name.trim()).length;
  const named = draft.length - unnamed;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="참고 사항 설정"
      // Closes only on a press that also started on the backdrop, so a text drag ending there keeps the popup.
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="no-print fixed inset-0 z-[80] flex items-center justify-center bg-[#171512]/50 p-4"
    >
      <section className="flex max-h-[92vh] w-full max-w-[760px] flex-col rounded-xl border border-[#d5dde2] bg-white p-6 text-[#171512] shadow-2xl">
        <h2 className="text-xl font-semibold">참고 사항</h2>
        <p className="mt-1 text-sm text-[#60717d]">세부내역서 총합계 아래에 금액 없이 들어가요. 표시 문구는 단가·금액 칸에 적혀요. 견적 금액과 다른 서류는 바뀌지 않아요.</p>

        <div className="mt-4 min-h-0 overflow-auto rounded-md border border-[#d5dde2]">
          <div className={`${GRID} sticky top-0 z-10 bg-[#f4f7f8] px-3 py-2 text-xs font-semibold text-[#60717d]`}>
            <span>품명</span>
            <span>규격</span>
            <span className="text-center">단위</span>
            <span className="pr-1 text-right">수량</span>
            <span>표시 문구</span>
            <span />
          </div>
          {draft.length === 0 && <p className="border-t border-[#e3e9ec] px-3 py-4 text-center text-sm text-[#8a979f]">참고 사항이 없어요. 아래 버튼으로 추가하세요.</p>}
          {draft.map((item, index) => (
            <div key={item.id} className={`${GRID} border-t border-[#e3e9ec] px-3 py-1.5 text-sm`}>
              <input
                aria-label={`참고 사항 ${index + 1} 품명`}
                placeholder="품명"
                maxLength={MAX_TEXT}
                autoFocus={item.id === focusId}
                value={item.name}
                onChange={(event) => update(item.id, { name: event.target.value })}
                className={`${inputClass} font-semibold`}
              />
              <input aria-label={`참고 사항 ${index + 1} 규격`} placeholder="규격" maxLength={MAX_TEXT} value={item.spec} onChange={(event) => update(item.id, { spec: event.target.value })} className={inputClass} />
              <input aria-label={`참고 사항 ${index + 1} 단위`} placeholder="단위" maxLength={MAX_TEXT} value={item.unit} onChange={(event) => update(item.id, { unit: event.target.value })} className={`${inputClass} text-center`} />
              <NumberTextInput value={item.quantity} ariaLabel={`참고 사항 ${index + 1} 수량`} onChange={(value) => update(item.id, { quantity: Math.max(0, value) })} className="w-full min-w-0 bg-white py-1.5!" />
              <input
                aria-label={`참고 사항 ${index + 1} 표시 문구`}
                placeholder="비우면 빈칸"
                maxLength={MAX_TEXT}
                list="service-note-suggestions"
                value={item.note}
                onChange={(event) => update(item.id, { note: event.target.value })}
                className={`${inputClass} font-semibold text-[#1d6d7b]`}
              />
              <button
                type="button"
                aria-label={`참고 사항 ${index + 1} 지우기`}
                onClick={() => remove(item.id)}
                className="rounded px-1 py-1 text-base text-[#8a979f] hover:bg-red-50 hover:text-red-600"
              >
                ×
              </button>
            </div>
          ))}
        </div>
        <datalist id="service-note-suggestions">
          {NOTE_SUGGESTIONS.map((note) => (
            <option key={note} value={note} />
          ))}
        </datalist>
        {draft.length < MAX_ITEMS && (
          <div className="mt-2 text-sm">
            <button
              type="button"
              onClick={add}
              className="w-full rounded-md border border-dashed border-[#9fb0ba] py-2 font-semibold text-[#4d5d66] hover:border-[#38a9bd] hover:text-[#1d6d7b]"
            >
              + 참고 사항 추가
            </button>
          </div>
        )}

        <div className="mt-5 flex items-center justify-between gap-2">
          <p className="text-xs text-[#8a979f]">{unnamed && named ? `품명이 빈 줄 ${unnamed}개는 빠져요. ` : ''}적용한 뒤 견적을 저장하면 함께 저장됩니다.</p>
          <div className="flex shrink-0 gap-2">
            <button type="button" onClick={onClose} className="rounded-md border border-[#d5dde2] px-4 py-2 text-sm font-semibold text-[#4d5d66]">
              취소
            </button>
            <button type="button" onClick={() => onApply(normalizeServiceItems(draft))} className="rounded-md bg-[#171512] px-5 py-2 text-sm font-semibold text-white">
              적용
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
