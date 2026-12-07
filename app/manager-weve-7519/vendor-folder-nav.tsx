'use client';

// The 협력업체 폴더 list (전체, then one folder per 업무 분야) shared by the 협력업체 tab and the 공정 일정 수정 vendor picker.
// Spec: docs/superpowers/specs/2026-12-06-vendor-folders-design.md. Folders come from vendorFolderList (app/lib/vendor-service.ts):
// the ones that fit the 공사 first (shown under '이 공사에 맞는 분야'), then by most vendors, 업무 분야 없음 last.
import type { VendorFolder } from '../lib/vendor-service';

export function VendorFolderNav({
  folders,
  total,
  folder,
  onChange,
  layout = 'column',
}: {
  folders: readonly VendorFolder<unknown>[];
  total: number;
  folder: string;
  onChange: (folder: string) => void;
  // column: a column beside the list on wider screens, a row of buttons on narrow ones (like the 현장 폴더). The column
  // scrolls on its own, as tall as the search box plus the list's 65vh box beside it (vendor-folder-list.tsx).
  // wrap: always a row of buttons (the narrow picker panel).
  layout?: 'column' | 'wrap';
}) {
  const column = layout === 'column';
  const item = (value: string, label: string, count: number, matches = false) => {
    const active = folder === value;
    return (
      <button
        key={value || 'all'}
        type="button"
        onClick={() => onChange(value)}
        aria-pressed={active}
        className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-sm ${column ? 'md:border-transparent' : ''} ${
          active
            ? `border-[#273541] bg-[#273541] font-semibold text-white ${column ? 'md:border-[#273541]' : ''}`
            : matches
              ? 'border-[#bfe3ea] bg-[#edf8fb] font-semibold text-[#267d8c] hover:bg-[#e2f3f7]'
              : 'border-[#d5dde2] bg-white text-[#273541] hover:bg-[#f7fafb]'
        }`}
      >
        <span className="truncate">{label}</span>
        <span className={`text-xs tabular-nums ${active ? 'text-white/80' : 'text-[#87949c]'}`}>{count}</span>
      </button>
    );
  };
  const matching = folders.filter((item) => item.matches);
  const others = folders.filter((item) => !item.matches);
  const heading = (text: string) => (
    <span className={`px-1 text-xs font-semibold text-[#60717d] ${column ? 'w-full md:mt-1 md:border-t md:border-[#e3e8eb] md:px-2.5 md:pt-2' : 'w-full'}`}>{text}</span>
  );
  return (
    <nav
      aria-label="협력업체 폴더"
      className={column ? 'flex flex-wrap gap-1 md:max-h-[calc(65vh+54px)] md:flex-col md:flex-nowrap md:overflow-y-auto md:overscroll-contain md:rounded-lg md:border md:border-[#e3e8eb] md:bg-[#fbfcfc] md:p-1.5' : 'flex flex-wrap gap-1'}
    >
      {item('', '전체', total)}
      {matching.length > 0 && heading('★ 이 공사에 맞는 분야')}
      {matching.map((entry) => item(entry.field, entry.field, entry.count, true))}
      {matching.length > 0 && others.length > 0 && heading('다른 분야')}
      {others.map((entry) => item(entry.field, entry.field, entry.count))}
    </nav>
  );
}
