# 협력업체 폴더 · 공정 일정 업체 고르기 패널 — short design

Approved in conversation on 2026-12-06 ("이대로 진행") for both requests the owner sent through the GitHub session:
"협력업체 목록에서 카테고리로 묶어서 각 카테고리(폴더)에 몇개의 업체가 있고 어떤 업체가 있는지 한번에 볼 수있게 해줘 현장을
묶는 거처럼" and "공정일정에서 업체를 선택할 때 … 팝업창 옆에 리스트를 보여줘 카테고리(폴더로) 묶어서 업무 분야를 볼 수 있고
기본적으로 해당 공사랑 맞는 업체를 우선적으로 보이도록 해줘". Calls marked *(my call)* may be corrected.

## Shared folders

- `vendorFolderList(vendors, workName)` (`app/lib/vendor-service.ts`): one folder per 업무 분야 field (a vendor with several
  fields in each), the folders that fit the 공사 first, then most vendors, then 가나다, '업무 분야 없음' last; `total` counts
  each vendor once. `vendorInFolder`, `vendorMatchesQuery` (name, 담당자, field, phone digits), `resolveVendorFolder`,
  `defaultVendorFolder` (first fitting folder, else 전체).
- `VendorFolderNav` (`app/manager-weve-7519/vendor-folder-nav.tsx`) draws 전체, then '★ 이 공사에 맞는 분야' and '다른 분야'
  when a 공사 is given; a column beside the list on wide screens and a row of buttons on narrow ones, like the 현장 폴더.

## 협력업체 tab

- `VendorFolderList` (`app/manager-weve-7519/vendor-folder-list.tsx`) replaces the foldable groups: folders on the left with
  counts; 전체 shows every folder with its vendors (one line each: 업체명 · 담당자 · 연락처 · 상태, 업무 분야 and 문자 담당자 under
  it, 수정/삭제); a folder shows only its vendors. Search inside the chosen folder. The folder is remembered in the browser
  (`weve-vendor-folder-v1`) and falls back to 전체 when it no longer exists. The form on the left is unchanged.

## 공정 일정 수정 picker

- The 담당 작업자 dropdown is gone. The field shows the chosen vendor (or '담당자 미지정') with [지우기].
- `VendorPickerPanel` (`app/manager-weve-7519/estimate/vendor-picker-panel.tsx`) sits beside the window on wide screens
  (≥ lg); on narrow ones [업체 고르기] opens it under the field. It opens on the first folder that fits the 공정명 (following
  the 공정명 while it is typed until a folder is clicked), lists that folder's vendors, and a click picks one; '담당자 미지정'
  clears it. The search looks through every folder *(my call)*.
