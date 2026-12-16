# 세부내역서: 서비스 항목 (short design)

Approved in chat on 2026-12-16 (mockup shown; the user picked "서류 탭에서 따로" and the rest of the proposed design).

## Intent

Things given to the customer free (a door handle, a towel rail, 입주 청소) should be listed on the 세부내역서 so the customer
sees them, but they are not priced and must not touch any amount. With none, the 세부내역서 shows nothing new.

## What changes

- 서류 출력 → 세부내역서 shows a 서비스 항목 panel on the left: rows of 품명, 규격, 단위, 수량 (new rows start 식 · 1),
  [+ 서비스 항목 추가], × to remove. Saved with the estimate version (`serviceItemsJson`, `app/lib/estimate-service-items.ts`);
  a copied version keeps them, a new blank one starts empty, versions saved before read as none.
- The 세부내역서 (preview, print, 여러 서류 선택 출력) ends, after 총합계 (and 총합계 (부가세 포함) when 포함), with a
  '서비스 항목' row and one row per item with a 품명: 품명, 규격, 단위, 수량 (blank when 0), the 단가·금액 cells (and 세액
  when 포함) merged and reading 서비스, 비고 blank. No item with a 품명 → no rows at all.
- Pages: the service rows follow the totals and flow onto the next page when they do not fit; the '서비스 항목' row keeps
  at least its first item with it (`paginateByHeight`'s trailing rows).
- Not on the 표지, 갑지, 계약서, phone view or 엑셀로 받기 (this round). No amount, 공과잡비, 원가 or 실행 changes.

## Approaches considered

- A separate list in the 서류 tab (picked): what the user asked for; amounts and cost untouched.
- A 견적서 line marked 서비스 in its 비고 (like 참고사항): would tie into 실행/발주 cost, but is entered in the 견적서 tab.

## Change (2026-12-16): 참고 사항, 표시 문구, popup

- The user renamed it: the 세부내역서 title row and the panel say 참고 사항 (the saved field stays `serviceItemsJson`).
- Each item has a 표시 문구 (`note`, up to 100 characters) printed in the merged 단가·금액 (·세액) cell in place of the
  fixed 서비스: new rows start with 서비스, items saved before read as 서비스, a cleared one prints blank. The input
  suggests 서비스, 무상, 별도, 고객 지급 and takes anything typed.
- The list is typed in a popup so the left panel stays short: the panel shows up to 3 items (품명 … 표시 문구), '외 N개'
  and one button; the popup (Escape or the backdrop closes it, 취소/적용) holds the table and [+ 참고 사항 추가], opens
  with a blank row when there is nothing yet, and [적용] keeps the rows with a 품명.
