# 계약서: 부가세 별도/포함 (short design)

Approved in chat on 2026-12-15 (mockup shown; "계약서도 만들기" after the proposed design). Follows the estimate documents'
부가세 버전 (`2026-12-15-estimate-vat-print-design.md`).

## Intent

Some customers sign for an amount that includes 부가세. Today the 계약서 always says "※ 부가세 별도", and its 기타사항 line
makes the customer bear the tax costs because the contract is 부가세 별도.

## What changes

- 계약 조건 (서류 출력 → 계약서) gets a **부가세 별도 | 부가세 포함** switch, saved with the other contract terms on the
  estimate version (`contractJson`, field `vat: 'excluded' | 'included'`). It is the contract's own setting, apart from the
  unsaved 부가세 button of the 표지·갑지·세부내역서, so a reopened contract prints the same. Contracts saved before have no
  field and read as 별도, printing exactly as today.
- 포함:
  - 총 공사금액 = the 견적 금액 plus its 세액 (`vatAmount`, 10% cut below one won), unless one is typed. A typed 총 공사금액
    is the 부가세-included figure itself, so a round agreed amount (부가세 포함 2,300만) is typed as it is.
  - 계약금~잔금 split that total by the same rules as today.
  - The form reads "※ 부가세 포함", and the 기타사항 line reads "*기타사항* 위 총 공사금액과 계약금~잔금은 부가세를 포함한
    금액입니다." (별도 keeps today's line).
  - The 계약 조건 panel shows "견적 ○○원 + 부가세 ○○원" under the total while it is not typed; the 계약 조건 설정 dialog
    labels the total (부가세 포함) and its "되돌리기" goes back to 견적 금액 + 부가세.
  - The PDF name ends in "(부가세 포함)"; 여러 서류 선택 출력 adds it only when every selected document with 부가세 is 포함.
- Switching 별도 ↔ 포함 clears a typed 총 공사금액 and typed 계약금~잔금 back to automatic (they were for the other basis);
  dates stay. The panel says so in one line when something was cleared.
- No 천원 미만 절사 on the 계약서 (that is only the 표지·갑지 headline).

## Approaches considered

- Saved contract term (picked): the contract's amounts are saved, so the basis they were set on must be too.
- Share the unsaved 표지·갑지·세부내역서 button: a reopened contract would print 별도 with amounts typed for 포함.
