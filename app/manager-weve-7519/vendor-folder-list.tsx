'use client';

// 협력업체 tab: the vendors in 업무 분야 folders, like the 현장 폴더 (spec docs/superpowers/specs/2026-12-06-vendor-folders-design.md).
// 전체 shows every folder at once with its vendors; a folder shows only its vendors. The search works inside the chosen folder,
// and the chosen folder is remembered in this browser.
import { useEffect, useMemo, useState } from 'react';
import { NO_VENDOR_FIELD, resolveVendorFolder, vendorFolderList, vendorMatchesQuery } from '../lib/vendor-service';
import { VendorFolderNav } from './vendor-folder-nav';

export type FolderVendor = { _id: string; name?: string; manager?: string; phone?: string; service?: string; status?: string; memo?: string; smsSenderId?: string };

const STORAGE_KEY = 'weve-vendor-folder-v1';

function readStoredFolder(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function VendorFolderList<V extends FolderVendor>({
  vendors,
  senderName,
  onEdit,
  onDelete,
}: {
  vendors: readonly V[];
  // The 문자 보낼 담당자 shown on a row, or '' when the vendor has none.
  senderName: (id?: string) => string;
  onEdit: (vendor: V) => void;
  onDelete: (vendor: V) => void;
}) {
  const [storedFolder, setStoredFolder] = useState(readStoredFolder);
  const [query, setQuery] = useState('');
  const { total, folders } = useMemo(() => vendorFolderList(vendors), [vendors]);
  const folder = resolveVendorFolder(storedFolder, folders);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, folder);
    } catch {
      // The page works the same without it.
    }
  }, [folder]);

  const sections = (folder ? folders.filter((item) => item.field === folder) : folders)
    .map((item) => ({ ...item, shown: item.vendors.filter((vendor) => vendorMatchesQuery(vendor, query)) }))
    .filter((item) => item.shown.length > 0);

  const row = (vendor: V, field: string) => {
    const sender = senderName(vendor.smsSenderId);
    return (
      <li key={`${field}-${vendor._id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#e3e8eb] bg-white px-3 py-2">
        <div className="min-w-0">
          <p className="text-sm">
            <span className="font-semibold text-[#171512]">{vendor.name || '업체명 없음'}</span>
            <span className="text-[#4d5d66]"> · {vendor.manager || '담당자 없음'} · {vendor.phone || '연락처 없음'}</span>
            {vendor.status && <span className="ml-2 rounded border border-[#d5dde2] px-1.5 py-0.5 text-[11px] font-semibold text-[#60717d]">{vendor.status}</span>}
          </p>
          {(vendor.service || sender) && (
            <p className="mt-0.5 text-xs text-[#87949c]">
              {vendor.service ? `업무 분야: ${vendor.service}` : ''}
              {vendor.service && sender ? ' · ' : ''}
              {sender ? `문자: ${sender}` : ''}
            </p>
          )}
          {vendor.memo && <p className="mt-0.5 line-clamp-1 text-xs text-[#60717d]">{vendor.memo}</p>}
        </div>
        <div className="flex shrink-0 gap-2">
          <button type="button" onClick={() => onEdit(vendor)} className="rounded-md border border-[#d8d1c5] px-3 py-1 text-xs font-semibold">
            수정
          </button>
          <button type="button" onClick={() => onDelete(vendor)} className="rounded-md border border-red-200 px-3 py-1 text-xs font-semibold text-red-600">
            삭제
          </button>
        </div>
      </li>
    );
  };

  if (vendors.length === 0) {
    return <p className="rounded-md bg-[#f7fafb] px-4 py-4 text-sm text-[#60717d]">등록된 협력업체가 없습니다.</p>;
  }

  return (
    <div className="grid gap-3 md:grid-cols-[150px_minmax(0,1fr)] md:items-start">
      <VendorFolderNav folders={folders} total={total} folder={folder} onChange={setStoredFolder} />
      <div className="grid min-w-0 gap-3">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={folder ? `${folder}에서 업체명·담당자·번호 검색` : '업체명·담당자·번호·업무 분야 검색'}
          aria-label="협력업체 검색"
          className="rounded-md border border-[#d5dde2] bg-white px-3 py-2 text-sm outline-none focus:border-[#38a9bd]"
        />
        {sections.length === 0 ? (
          <p className="rounded-md border border-dashed border-[#d5dde2] px-3 py-6 text-center text-sm text-[#60717d]">조건에 맞는 협력업체가 없습니다.</p>
        ) : (
          // The rows scroll in their own box so a long list does not stretch the page; the search stays above it.
          <div className="grid max-h-[65vh] gap-3 overflow-y-auto overscroll-contain pr-1">
            {sections.map((section) => (
              <section key={section.field} className="grid gap-1.5">
                <h3 className={`flex items-baseline gap-2 text-sm font-bold ${section.field === NO_VENDOR_FIELD ? 'text-[#87949c]' : 'text-[#267d8c]'}`}>
                  {section.field}
                  <span className="text-xs font-semibold text-[#60717d]">{section.count}곳</span>
                </h3>
                <ul className="grid gap-1.5">{section.shown.map((vendor) => row(vendor, section.field))}</ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
