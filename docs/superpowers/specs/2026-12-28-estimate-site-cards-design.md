# 견적 작업: 현장 카드로 고르기 (2026-12-28)

## Why

Staff use the 견적 작업 page most, but getting there took two steps on the management page: 견적 관리 (or 업무 현황 → 현장별 바로 보기), pick a site, then [견적 수정하기]. The 대표 asked: the [견적 작업] button on the management page goes straight to the 견적 작업 page, and that page shows the sites as cards to choose from. No cards on the management page.

## What staff see

- **Management page.** The menu item '견적 관리' is now '견적 작업' and is a link to `/manager-weve-7519/estimate` (sidebar and phone menu). The old 견적 관리 tab (site list + 견적 요약) is gone. 업무 현황's 현장별 바로 보기 and the [견적] buttons still open one site directly.
- **견적 작업 without a site in the address** shows the cards:
  - Card: 현장명, 상태, 고객 · 주소, 견적 금액, '최종안 · 버전 3개 · 오늘 14:20 수정'. Without a version: '견적 미작성' and '견적 쓰기'. The whole card is a link to `?siteId=…`, so a new tab and the browser's back button work.
  - Order: the most recently worked site first (its newest version's change; a site without a version by its registration).
  - Search (현장명·고객명·연락처·주소) and the chips 전체 · 진행중 · 미체결 · 완료 · 상담중 (`app/lib/site-list-filter.ts`). The chip is remembered in the browser tab.
  - [새 현장 등록] (staff with the sites or customers permission) opens the 고객·현장 tab: `/manager-weve-7519?tab=sites`.
  - [요약] on a card opens a popup: 견적 금액, 예상 원가, 예상 마진, 매출 기준 버전, version count, last change, [견적 작업]. 원가 and 마진 are never on the cards, because a customer may see the screen.
- **견적 작업 with a site** is as before; its back button is now [현장 카드로], with [관리 페이지로] beside it. Both ask about unsaved changes first.

## Approaches considered

1. **Cards as the page's own first screen, moving between cards and a site with a real page load** (chosen). The editor keeps a lot of state per site; a page load can never leave one site's lines under another, and links, new tabs, back and the browser's leave prompt work by themselves. Cost: the page starts again when a site is picked, as it did from the management page.
2. Switching inside the loaded page. Faster by a moment, but the back button would have to be handled by hand and could not be stopped for unsaved changes.
3. Cards on the management page. Shown first; the 대표 said no.

## Data

- `GET /api/manager/estimate?part=siteCards` → `{ sites, estimates }`: the newest 300 sites (the ones the editor can open) and every live version, each cut to the fields the cards use (`CARD_SITE_FIELDS`, `CARD_ESTIMATE_FIELDS`). No lines, no schedules, no customer-page link code.
- The amount and the 예상 figures are the 매출 기준 버전's (`app/lib/sales-estimate.ts`), as in the old 견적 요약. `POST /api/manager/sales-estimate` still changes it.
- Rules are in `app/lib/estimate-site-cards.ts` (pure, tested).

## Accounts with only the 견적 작업 permission

They used to land on the 견적 관리 tab. That tab stays as a one-line screen with a button to the 견적 작업 page, because logging out is on the management page.

## Not included

- The PDF manuals are not remade here; their content files are updated so the next `npm run manuals` matches the new screens.
