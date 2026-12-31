# 빠른 찾기 (2026-12-31)

Asked for by the 대표 on 2026-12-31: the management and 견적 작업 pages have many functions, and staff want to find a site or a function without knowing the menu. The example pictures were approved as they are ("이대로 만들기").

## What staff see

- The console header has a wide field "현장, 고객, 기능 찾기" (Ctrl+K). 견적 작업's header, with a site open and on the site cards, has the same as a small "찾기" button.
- It opens a box over the page. Typing finds, in groups: 현장 (현장명, 고객명, 주소, 전화번호), 고객, 상담 요청, 기능. 초성 work ('ㅎㅂㅁㅇ' finds 행복마을), spaces do not matter, and every word typed has to fit somewhere, a phone number or a part of one (four digits or more) included.
- The chosen site shows its ways in: 견적 작업 (Enter), 현장 정보, 대화방, 공정 일정. A click on a row does what Enter does; the ⌄ button opens the ways in of another row.
- A function that needs a site ("부가세 포함 견적서 뽑기") asks which one, recent sites first, and opens that screen. In 견적 작업 with a site open it goes straight there.
- With nothing typed: 최근에 연 현장 and 자주 쓰는 기능 (새 현장 등록, 견적서 뽑기, 발주서 만들기).

## Rules

- Only what the account may open is shown: ways in and functions follow the same permissions as the menus (`app/lib/manager-tabs.ts`). A site with no way in for the account is not listed.
- No 원가, 마진 or 금액: a customer may be looking at the screen. The message of a 상담 요청 is searched but not shown ("문의 내용에 있어요"): 카카오 상담 keeps the customer's 예산 in it.
- Unsaved input is asked about by the same guards as before (`switchTab`, `guardUnsavedChanges`, the browser's own prompt).
- 견적 작업 finds 현장 and 기능 only: it does not load 고객 and 상담 요청, and reading them for a search would cost database reads on every visit.
- 최근에 연 현장 is kept per browser and per account, as site ids and times only.
- The shortcut does nothing while another window is open over the page.

## Approaches

1. **One box on both pages, results as addresses (chosen).** Every result is a target (`app/lib/quick-find.ts`); a page opens its own targets in place and goes to the other page by address (`?tab=sites&site=…`, `?siteId=…&view=documents&doc=cover`). Searching runs in the browser over lists the pages already hold: no new reads, no server part.
2. A search on the server: would also reach sites beyond the 200 loaded, but costs reads per keystroke and waits for the network.
3. A search package (cmdk, Fuse): neither knows 초성, and the box itself is small.

## Parts

- `app/lib/quick-find.ts`: 초성 matching, groups, functions, targets and their addresses. Pure, tested in `tests/quick-find.test.mjs`.
- `app/lib/manager-tabs.ts`: which permission opens which tab (moved out of the page).
- `app/manager-weve-7519/quick-find.tsx`: the field and the box (a native `<dialog>`: focus stays inside, Esc closes).
- `app/manager-weve-7519/recent-sites.ts`: the signed-in account and its recent sites in this browser.
