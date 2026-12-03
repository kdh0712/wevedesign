'use client';

import { Bath, DoorOpen, PaintRoller, Table2, type LucideIcon } from 'lucide-react';
import { purchaseFormTitle, type PurchaseFormKind } from '../../lib/purchase-forms';

// 발주서 tab, nothing selected: one card per kind of order. A click makes that order (kind undefined = 기타 발주서).
const CARDS: { kind?: PurchaseFormKind; title: string; tag: string; text: string; Icon: LucideIcon }[] = [
  { kind: 'door', title: purchaseFormTitle('door'), tag: '엑셀 양식', text: '두께·폭·높이를 넣으면 후램·도어 규격을 계산해 넣습니다.', Icon: DoorOpen },
  { kind: 'finish', title: purchaseFormTitle('finish'), tag: '엑셀 양식', text: '중문·목공·필름·바닥재·가구·씽크대·조명·도배의 칼라·모델명·업체를 적습니다.', Icon: PaintRoller },
  { kind: 'bath', title: purchaseFormTitle('bath'), tag: '엑셀 양식', text: '화장실·주방·현관·베란다 타일과 도기·수전·부자재의 종류와 수량을 적습니다.', Icon: Bath },
  { title: '기타 발주서', tag: '자유 표', text: '열을 골라 쓰는 표로 그 밖의 발주를 적습니다.', Icon: Table2 },
];

export function PurchaseStartCards({ hasOrders, onCreate }: { hasOrders: boolean; onCreate: (kind?: PurchaseFormKind) => void }) {
  return (
    <div>
      <h2 className="text-xl font-semibold">새 발주서 만들기</h2>
      <p className="mt-1 text-sm leading-6 text-[#60717d]">
        {hasOrders ? '만들 발주서 양식을 고르세요. 왼쪽 목록에서 고르면 그 발주서를 엽니다.' : '아직 발주서가 없습니다. 만들 발주서 양식을 고르세요.'}
      </p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
        {CARDS.map(({ kind, title, tag, text, Icon }) => (
          <button
            key={title}
            type="button"
            onClick={() => onCreate(kind)}
            className="group flex min-h-[168px] flex-col rounded-lg border border-[#d5dde2] bg-[#f7fafb] p-4 text-left transition hover:border-[#38a9bd] hover:bg-[#edf8fb] focus-visible:border-[#38a9bd] focus-visible:outline-none"
          >
            <span className="flex items-center justify-between gap-2">
              <span className="grid h-10 w-10 place-items-center rounded-md bg-white text-[#38a9bd] shadow-sm">
                <Icon size={20} />
              </span>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${kind ? 'bg-[#fff6a8] text-[#7a6a00]' : 'bg-[#e6eef2] text-[#60717d]'}`}>{tag}</span>
            </span>
            <span className="mt-3 text-base font-bold text-[#171512]">{title}</span>
            <span className="mt-1 text-sm leading-6 text-[#60717d]">{text}</span>
            <span className="mt-auto pt-3 text-xs font-bold text-[#38a9bd] group-hover:underline">만들기 →</span>
          </button>
        ))}
      </div>
    </div>
  );
}
