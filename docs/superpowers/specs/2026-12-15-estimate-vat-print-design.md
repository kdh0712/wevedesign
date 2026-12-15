# 견적 서류: 부가세 포함 버전 출력 (short design)

Approved in chat on 2026-12-15 (mockup shown, "포함 버전에만").

## Intent

The 대표 wants to hand some customers a 견적서 whose amounts include 부가세 (VAT, 10%), and others the usual one with 부가세
별도, from the same estimate. Today every printed document says 부가세 별도 and the 갑지's 세액 column is always empty.

## What changes

- 서류 출력 gets a two-way switch, **부가세 별도 | 부가세 포함**, shown while 표지, 갑지 or 세부내역서 is picked. It starts at
  별도 each time the page opens (not saved), and one switch drives all three documents. The 여러 서류 선택 출력 window has
  the same switch, sharing the same value.
- **부가세 별도** prints exactly what prints today. The 세부내역서 keeps its seven columns (no 세액 column).
- **부가세 포함**:
  - 갑지: each 공정 row and the 공과잡비 row show their 세액 (10%). The 합계 row reads 합계 (no "(부가세 별도)") with the
    supply total in 금액 and its 세액 beside it, and a new last row **합계 (부가세 포함)** shows supply + 세액 across the
    금액 and 세액 columns. The top 합계금액 is labelled **(부가세 포함)** and shows supply + 세액 (일금 … 원정, ₩…).
  - 세부내역서: a **세액** column between 금액 and 비고. Every line with an amount, every 소계 / 품명 소계, 공과잡비 and
    총합계 shows its 세액; 공사 title rows and 참고사항 lines leave it empty. A last row **총합계 (부가세 포함)** shows
    supply + 세액 across 금액 and 세액. The other columns narrow to make room (품명 21, 규격 19, 단위 7, 수량 6, 단가 11,
    금액 13, 세액 12, 비고 11 %), so long names may wrap and a page may be added; page breaks keep going by measured height.
  - 표지: 견적금액 shows supply + 세액 with **(부가세 포함)**.
  - The PDF file name ends in "(부가세 포함)".
- 엑셀로 받기 stays 부가세 별도 (out of scope; can follow later).

## Rules (builder's calls, stated to the user)

- 세액 of an amount = 10% of it rounded to the won, cut below one won toward zero (원 미만 절사). Negative amounts (discount
  lines) get a negative 세액 of the same size.
- Every total's 세액 is 10% of that total, not the sum of the rows' 세액, so 합계 + 세액 is always exactly the total's 10% more.
  A few won of difference against the rows' sum is accepted.
- The 갑지 stays on one page: the 합계 (부가세 포함) row counts as one more filled row in `summaryLayout` and is drawn at
  the row height of the sheet's density, so it takes exactly the place of one blank or data row.

## Approaches considered

- One switch for 표지·갑지·세부내역서 (picked): the three go out together, so they always agree.
- A switch per document: lets them disagree (a 포함 갑지 with a 별도 표지) for no gain.
- Always show an empty 세액 column on the 별도 세부내역서 (like the 갑지): rejected by the user ("포함 버전에만"); it would
  narrow every existing 세부내역서.
