'use client';

import { emptyServiceItem, type ServiceItem } from '../../lib/estimate-service-items';
import { NumberTextInput } from './number-text-input';

// 서류 출력 → 세부내역서's 서비스 항목: things given free, listed after the 세부내역서's 총합계 without amounts (spec
// docs/superpowers/specs/2026-12-16-detail-service-items-design.md). Rows without a 품명 stay here while being typed but
// are neither printed nor saved (normalizeServiceItems). Saved with the estimate version.
// The text size sits on the containers: the global button and input rules reset an element's own font.
const MAX_ITEMS = 50;
const inputClass = 'w-full min-w-0 rounded-md border border-[#d5dde2] bg-white px-2 py-1 outline-none focus:border-[#38a9bd]';

function newServiceId() {
  return `service-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function ServiceItemsPanel({ items, onChange }: { items: ServiceItem[]; onChange: (items: ServiceItem[]) => void }) {
  const update = (id: string, patch: Partial<ServiceItem>) => onChange(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  const remove = (id: string) => onChange(items.filter((item) => item.id !== id));
  const add = () => onChange([...items, emptyServiceItem(newServiceId())]);

  return (
    <div className="mt-4 grid grid-cols-1 gap-2 rounded-md border border-[#d5dde2] bg-[#f8fbfc] p-3 text-sm">
      <p className="font-bold text-[#171512]">
        서비스 항목 <span className="text-xs font-normal text-[#8a979f]">세부내역서 맨 끝, 금액 없이</span>
      </p>
      {items.map((item, index) => (
        <div key={item.id} className="grid gap-1 rounded-md border border-[#e3e9ec] bg-white p-2">
          <div className="flex items-center gap-1">
            <input
              aria-label={`서비스 항목 ${index + 1} 품명`}
              placeholder="품명"
              value={item.name}
              onChange={(event) => update(item.id, { name: event.target.value })}
              className={`${inputClass} flex-1 font-semibold`}
            />
            <button
              type="button"
              aria-label={`서비스 항목 ${index + 1} 지우기`}
              onClick={() => remove(item.id)}
              className="rounded px-1.5 py-1 text-[#8a979f] hover:bg-red-50 hover:text-red-600"
            >
              ×
            </button>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_3rem_3.5rem] gap-1 text-xs">
            <input aria-label={`서비스 항목 ${index + 1} 규격`} placeholder="규격" value={item.spec} onChange={(event) => update(item.id, { spec: event.target.value })} className={inputClass} />
            <input aria-label={`서비스 항목 ${index + 1} 단위`} placeholder="단위" value={item.unit} onChange={(event) => update(item.id, { unit: event.target.value })} className={`${inputClass} text-center`} />
            <NumberTextInput value={item.quantity} ariaLabel={`서비스 항목 ${index + 1} 수량`} onChange={(value) => update(item.id, { quantity: Math.max(0, value) })} className="w-full min-w-0 bg-white py-1!" />
          </div>
        </div>
      ))}
      {items.length === 0 && <p className="text-xs text-[#8a979f]">없으면 세부내역서에 아무것도 나오지 않아요.</p>}
      {items.length < MAX_ITEMS && (
        <div className="text-xs">
          <button
            type="button"
            onClick={add}
            className="w-full rounded-md border border-dashed border-[#9fb0ba] py-1.5 font-semibold text-[#4d5d66] hover:border-[#38a9bd] hover:text-[#1d6d7b]"
          >
            + 서비스 항목 추가
          </button>
        </div>
      )}
    </div>
  );
}
