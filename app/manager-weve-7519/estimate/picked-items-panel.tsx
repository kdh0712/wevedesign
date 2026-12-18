'use client';

import { X } from 'lucide-react';
import { groupDbPicks, type DbPick } from '../../lib/estimate-db-picks';

// Beside the 'DB에서 추가' picker: the items ticked so far, 공종 by 공종, until they go into the estimate together.
export function PickedItemsPanel({
  picks,
  onRemove,
  onClear,
  onApply,
  className = '',
}: {
  picks: DbPick[];
  onRemove: (key: string) => void;
  onClear: () => void;
  onApply: () => void;
  className?: string;
}) {
  const groups = groupDbPicks(picks);
  return (
    <aside aria-label="담은 항목" className={`flex min-h-0 flex-col overflow-hidden rounded-xl border border-[#d5dde2] bg-white shadow-2xl ${className}`}>
      <div className="border-b border-[#edf2f5] px-5 py-4">
        <h3 className="text-base font-semibold">담은 항목 {picks.length}개</h3>
        <p className="mt-1 text-xs text-[#60717d]">공종별로 묶어 보여 줍니다. ✕로 뺄 수 있어요.</p>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
        {groups.length === 0 ? (
          <p className="px-2 py-10 text-center text-sm leading-6 text-[#60717d]">왼쪽에서 품목을 체크하면 여기에 공종별로 모입니다.</p>
        ) : (
          groups.map((group) => (
            <section key={group.label} className="mb-3">
              <h4 className="flex items-center justify-between border-b border-[#edf2f5] px-1 py-1.5 text-sm font-bold">
                <span className="min-w-0 truncate">{group.label}</span>
                <span className="shrink-0 text-[#267d8c]">{group.picks.length}개</span>
              </h4>
              <ul>
                {group.picks.map((pick) => {
                  const name = pick.commonOption || pick.material.name || '품명 없음';
                  const price = Number(pick.material.unitPrice || 0);
                  const detail = [pick.commonOption ? '공통' : '', pick.material.spec, pick.material.unit, price ? `${price.toLocaleString('ko-KR')}원` : '']
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <li key={pick.key} className="flex items-start gap-2 border-b border-dashed border-[#edf2f5] px-1 py-2 text-sm">
                      <span className="min-w-0 flex-1">
                        <span className="block break-words">{name}</span>
                        {detail && <small className="block text-xs text-[#60717d]">{detail}</small>}
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemove(pick.key)}
                        aria-label={`${name} 빼기`}
                        className="mt-0.5 shrink-0 rounded-full border border-[#d5dde2] p-1 text-[#60717d] hover:border-[#171512] hover:text-[#171512]"
                      >
                        <X size={12} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>
      <div className="grid gap-2 border-t border-[#edf2f5] px-4 py-3">
        <button
          type="button"
          disabled={!picks.length}
          onClick={onApply}
          className="rounded-md bg-[#171512] px-4 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          {picks.length}개 견적서에 넣기
        </button>
        {picks.length > 0 && (
          <button type="button" onClick={onClear} className="text-xs font-semibold text-[#60717d] underline underline-offset-2">
            모두 비우기
          </button>
        )}
      </div>
    </aside>
  );
}
