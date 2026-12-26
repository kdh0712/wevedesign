# 현장 부가세 (실행 내역서) and 발주서 줄 순서 (short design)

Asked for by the 대표 on 2026-12-26: "실행 내역서에서 부가세 별도랑 포함 상관 없이 부가세가 포함된 상태로 표시 됨 → 현장 단위로 부가세
포함 여부 설정" and "발주서 항목의 순서 변경 기능 추가".

## 1. 현장 부가세

Cause: 남은 받을 금액 was always 견적 금액 × 1.1 − 받은 금액 (`workLedgerMoney`, decided on 2026-11-26), whatever the
contract said, so a 부가세 별도 site showed 10% too much.

- Each site has its own setting, `officeSites.vatMode: 'excluded' | 'included'`, for all its estimate versions. It is set with a
  부가세 별도 | 부가세 포함 switch above the money cards of 실행 내역서 and saved at once, not with the version.
- 별도: 견적 금액 − 받은 금액. 포함: 견적 금액 + 세액 (`vatTotal`, cut below one won) − 받은 금액. The card says which
  ("부가세 별도" / "부가세 ○○원 포함").
- A site not set yet follows the opened version's 계약서 setting (`siteVatMode`), which is 별도 unless it was switched; the
  switch says so. Existing sites therefore show 견적 금액 − 받은 금액 until someone picks 포함.
- Nothing else depends on it: 받은 금액, 현장 잔액 and 현재 마진 stay as they were, and the 표지·갑지·세부내역서 switch and
  the 계약서's own setting are still their own.
- Only `/api/manager/site-vat` (`estimates` permission) writes the field, with a masked write; it is one of
  `SERVER_WRITTEN_SITE_FIELDS`, so a 현장 form saved from an older screen never puts it back.

Considered: reading the contract's setting alone (a version setting, and the 대표 asked for one per site); a field in the 현장
정보 form (far from the number it changes).

## 2. 발주서 줄 순서

[순서 변경] beside "발주서 작성" turns on a mode ("순서 변경모드에서 위치 변경 가능하게", 2026-12-26). In it every row has ⋮⋮ (drag,
mouse only) and ↑ ↓ (touch and keyboard) in place of its × and +, a 기타 발주서's 항목 입력 box is put away and its rows do not
open for 수정. [순서 변경 완료], or opening another 발주서, turns it off; outside it the sheets look as they did before. None of it
is printed. The rules are in `app/lib/purchase-row-order.ts`:

- A row changes places inside its 구분. At the top or bottom of its 구분, one more step (or a drop on another 구분) moves the
  whole 구분, so a merged 구분 cell is never split.
- 마감 리스트: a 도배 room's 벽체 and 천정 move as one.
- Rows sharing one 수량 cell (욕실 벽타일·바닥타일, the last two of the 도어 발주서) change places inside it while the 수량 stays,
  and move together past other rows. A 도어 row now carries `shareQty` itself, as a 욕실 row does; it used to be "the fourth
  row", which would have hidden a 수량 moved there. Older forms read as before.
- 도어 발주서: a 후램·도어 pair is one row, renumbered by its place.
- 기타 발주서 with 같은 구분 자동 병합: the rows are gathered by 구분 first, the way the table already shows them.

The order is part of the 발주서, so it counts as an unsaved change and is saved with the estimate.
