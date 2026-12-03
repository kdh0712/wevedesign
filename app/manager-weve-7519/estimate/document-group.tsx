'use client';

import { ChevronDown, ChevronRight, Package } from 'lucide-react';
import type { ReactNode } from 'react';

// A folding group in 서류 출력 (the 발주서 there), so a site with many orders keeps the list short.
// `active` marks the header while it is folded over the document that is open (or, in 여러 서류 출력, chosen).
export function DocumentGroup({
  title,
  count,
  note,
  open,
  active,
  onToggle,
  children,
}: {
  title: string;
  count: number;
  note?: string;
  open: boolean;
  active?: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <div className={`rounded-md border ${active && !open ? 'border-[#171512]' : 'border-[#d5dde2]'} bg-[#f8fbfc]`}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold text-[#4d5d66]"
      >
        <Package size={15} className="shrink-0 text-[#8a979f]" />
        <span className="text-[#171512]">{title}</span>
        <span className="rounded-full bg-[#e6eef2] px-2 py-0.5 text-xs font-bold text-[#60717d]">{count}</span>
        {note && <span className="min-w-0 truncate text-xs font-semibold text-[#38a9bd]">{note}</span>}
        <Chevron size={16} className="ml-auto shrink-0 text-[#8a979f]" />
      </button>
      {open && <div className="grid gap-1.5 border-t border-[#e3eaee] p-2">{children}</div>}
    </div>
  );
}
