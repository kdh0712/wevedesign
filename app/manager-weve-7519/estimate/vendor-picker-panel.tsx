'use client';

// 공정 일정 수정 → 담당 작업자 고르기 (spec docs/superpowers/specs/2026-12-06-vendor-folders-design.md): the vendors in 업무 분야
// folders, the folders that fit the 공사 first and the first of them open. Clicking a vendor picks it; any vendor can be picked,
// and the search looks through every folder.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { defaultVendorFolder, resolveVendorFolder, vendorFolderList, vendorInFolder, vendorMatchesQuery } from '../../lib/vendor-service';
import { VendorFolderNav } from '../vendor-folder-nav';

export type PickerVendor = { _id?: string; name?: string; manager?: string; phone?: string; service?: string };

export function VendorPickerPanel<V extends PickerVendor>({
  vendors,
  workName,
  selectedId,
  onSelect,
}: {
  vendors: readonly V[];
  // The task's 공정명: the folders that fit it come first.
  workName: string;
  selectedId: string;
  onSelect: (vendor: V | null) => void;
}) {
  const { total, folders } = useMemo(() => vendorFolderList(vendors, workName), [vendors, workName]);
  const [chosenFolder, setChosenFolder] = useState(() => defaultVendorFolder(folders));
  const [query, setQuery] = useState('');
  // Until someone picks a folder, the open folder follows the 공정명 as it is typed.
  const folderPicked = useRef(false);
  useEffect(() => {
    if (!folderPicked.current) setChosenFolder(defaultVendorFolder(folders));
  }, [folders]);
  const folder = resolveVendorFolder(chosenFolder, folders);

  const searching = query.trim() !== '';
  const shown = vendors.filter((vendor) => (searching ? vendorMatchesQuery(vendor, query) : vendorInFolder(vendor, folder)));
  const heading = searching ? `검색 결과 ${shown.length}곳` : folder ? `${folder} ${shown.length}곳` : `전체 ${shown.length}곳`;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div>
        <p className="text-sm font-bold">담당 작업자 고르기</p>
        <p className="mt-0.5 text-xs text-[#60717d]">
          {!workName.trim()
            ? '업무 분야 폴더를 눌러 업체를 고르세요.'
            : folders.some((item) => item.matches)
              ? '업무 분야 폴더를 눌러 업체를 고르세요. 이 공사에 맞는 분야가 먼저 열려 있습니다.'
              : `업무 분야가 '${workName.trim()}'에 맞는 협력업체가 없어 전체를 보여 줍니다. 협력업체의 업무 분야를 확인해 주세요.`}
        </p>
      </div>
      <label className="flex items-center gap-2 rounded-md border border-[#d5dde2] bg-white px-3 py-2 focus-within:border-[#38a9bd]">
        <Search size={15} className="shrink-0 text-[#87949c]" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="업체명·담당자·번호·업무 분야 검색 (모든 분야)"
          aria-label="협력업체 검색"
          className="min-w-0 flex-1 text-sm outline-none"
        />
      </label>
      {!searching && (
        // Many 업무 분야 would push the list off the panel, so the folder buttons scroll on their own (review finding).
        <div className="max-h-40 shrink-0 overflow-y-auto">
          <VendorFolderNav
            folders={folders}
            total={total}
            folder={folder}
            onChange={(next) => {
              folderPicked.current = true;
              setChosenFolder(next);
            }}
            layout="wrap"
          />
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-[#e3e8eb] bg-[#fbfcfc] p-2">
        <p className="px-1 pb-1.5 text-xs font-semibold text-[#60717d]">{heading}</p>
        <ul className="grid gap-1">
          <li>
            <button
              type="button"
              onClick={() => onSelect(null)}
              className={`flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm ${selectedId ? 'border-dashed border-[#d5dde2] bg-white text-[#60717d] hover:bg-[#f7fafb]' : 'border-[#273541] bg-[#273541] font-semibold text-white'}`}
            >
              담당자 미지정
              {!selectedId && <Check size={15} />}
            </button>
          </li>
          {shown.length === 0 ? (
            <li className="px-2 py-4 text-center text-sm text-[#60717d]">{searching ? '검색에 맞는 업체가 없습니다.' : '이 폴더에 업체가 없습니다.'}</li>
          ) : (
            shown.map((vendor) => {
              const active = Boolean(vendor._id) && vendor._id === selectedId;
              return (
                <li key={vendor._id || vendor.name}>
                  <button
                    type="button"
                    onClick={() => onSelect(vendor)}
                    aria-pressed={active}
                    className={`flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left ${active ? 'border-[#38a9bd] bg-[#edf8fb]' : 'border-[#e3e8eb] bg-white hover:border-[#38a9bd]'}`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">
                        {vendor.name || '업체명 없음'}
                        {vendor.manager ? <span className="font-normal text-[#4d5d66]"> · {vendor.manager}</span> : null}
                      </span>
                      <span className="block truncate text-xs text-[#87949c]">
                        {[vendor.service ? `업무 분야: ${vendor.service}` : '업무 분야 없음', vendor.phone].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    {active && <span className="shrink-0 text-xs font-semibold text-[#267d8c]">선택됨</span>}
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </div>
  );
}
