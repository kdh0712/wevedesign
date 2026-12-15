# 견적 서류 부가세 포함 버전 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Print the 표지, 갑지 and 세부내역서 either as today (부가세 별도) or with 10% 세액 on every amount and totals including it (부가세 포함), picked by one switch.

**Architecture:** A pure helper (`app/lib/estimate-vat.ts`) owns the 세액 rule and the labels; `summaryLayout` learns about one extra filled row. The estimate page keeps a `vatMode` state, passes it to `LandscapeEstimateDocumentPreview` (screen and 여러 서류 선택 출력), which switches labels, amounts, the 세부내역서 columns and a closing row.

**Tech Stack:** Next.js 16 app router, React, TypeScript, Tailwind v4, node:test.

**Spec:** `docs/superpowers/specs/2026-12-15-estimate-vat-print-design.md`

## Global Constraints

- 세액 = 10%, rounded to the won and cut toward zero below one won; a total's 세액 is 10% of the total.
- 부가세 별도 prints exactly what prints today (seven-column 세부내역서, empty 갑지 세액, "(부가세 별도)" labels).
- 포함 세부내역서 columns: 품명 21, 규격 19, 단위 7, 수량 6, 단가 11, 금액 13, 세액 12, 비고 11 (%).
- The 갑지 stays one A4 page; the switch starts at 별도 and is not saved; 엑셀로 받기 is unchanged.
- Keep each file's line endings (CRLF files stay CRLF); minimal diffs.

## Review Focus

- A discount line (negative amount) gets a negative 세액, never one won more than 10% (`vatAmount(-12345) === -1234`).
- A fractional line amount (수량 1.5 × 단가 333) gets the 세액 of its won-rounded amount.
- Switching 별도 ↔ 포함 re-measures the 세부내역서 rows at the new column widths before splitting pages.
- A 갑지 with 15 or 22 filled rows plus the 포함 합계 row does not spill onto a second page (density counts the extra row).
- 참고사항 lines and 공사 title rows show no 세액.

---

### Task 1: 세액 rule and labels

**Files:**
- Create: `app/lib/estimate-vat.ts`
- Modify: `app/lib/estimate-detail-pages.ts` (`summaryLayout`)
- Test: `tests/estimate-vat.test.mjs`, `tests/estimate-detail-pages.test.mjs`

**Interfaces:**
- Produces: `type VatMode = 'excluded' | 'included'`; `vatAmount(amount: number): number`; `vatTotal(supply: number, mode: VatMode): number` (supply, or supply + its 세액); `vatModeLabel(mode: VatMode): '(부가세 별도)' | '(부가세 포함)'`; `summaryLayout(groupCount: number, hasOverhead: boolean, extraRows = 0)`.

- [ ] **Step 1: Write the failing tests**: `vatAmount` (12,345 → 1,234; 1,850,000 → 185,000; -12,345 → -1,234; 1.5 × 333 = 499.5 → 50; 0 and NaN → 0, never -0); `vatTotal(22927800, 'included') === 25220580`, `'excluded'` returns the supply; labels; `summaryLayout(12, true, 1)` → `{ blankRows: 0, density: 'normal' }`, `summaryLayout(14, true, 1)` → tight, `summaryLayout(8, true, 1)` → 3 blank rows.
- [ ] **Step 2: Run** `node --test tests/estimate-vat.test.mjs tests/estimate-detail-pages.test.mjs` — Expected: FAIL (module missing, extraRows ignored).
- [ ] **Step 3: Implement** the helpers and the `extraRows` parameter (counted in `filled`).
- [ ] **Step 4: Run** the same command — Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 2: Documents in the 포함 version

**Files:**
- Modify: `app/manager-weve-7519/estimate/page.tsx`

**Interfaces:**
- Consumes: Task 1.
- Produces: `LandscapeEstimateDocumentPreview` prop `vatMode?: VatMode` (default 'excluded'); `DetailPrintRow` gains `{ type: 'vatTotal'; key: string; amount: number }`; `buildEstimateDetailRows(lines, totals, vatMode = 'excluded')`; `renderDetailPrintRow(row, nameRowSpan, withVat)`.

- [ ] **Step 1:** 표지: 견적금액 text and side use `vatTotal` and `vatModeLabel`.
- [ ] **Step 2:** 갑지: top label/amount from `vatTotal`/`vatModeLabel`; 세액 cells filled when 포함; 합계 row label '합계' when 포함; extra '합계 (부가세 포함)' row drawn with the density cell class; `summaryLayout(..., included ? 1 : 0)`.
- [ ] **Step 3:** 세부내역서: column set per mode (seven today, eight with 세액 at index 6 and 비고 at 7); header; 세액 cell per row type; `vatTotal` tail row (label '총합계 (부가세 포함)', amount spanning 금액+세액) with the 총합계 height; `detailRowHeight` reads the 비고 width of the mode's columns; the measurer uses the mode's columns and re-measures when the mode changes.
- [ ] **Step 4:** `npx tsc --noEmit` — Expected: no errors. `npm test` — Expected: all pass.
- [ ] **Step 5: Commit.**

### Task 3: The switch

**Files:**
- Modify: `app/manager-weve-7519/estimate/page.tsx`

- [ ] **Step 1:** `vatMode` state on the page ('excluded'); a two-button switch (부가세 별도 | 부가세 포함, `aria-pressed`) in 서류 출력 under the document buttons while 표지·갑지·세부내역서 is picked; passed to the preview.
- [ ] **Step 2:** `DocumentBatchPrintModal` takes `vatMode`/`onVatModeChange`, shows the same switch (non-schedule mode) and passes it to the three estimate documents.
- [ ] **Step 3:** File names: '현재 서류 인쇄' and the batch print add ' (부가세 포함)' to the document name when 포함 and an estimate document is printed.
- [ ] **Step 4:** `npx tsc --noEmit`, `npm test` — Expected: clean, all pass. Screenshot the documents in both modes through the harness.
- [ ] **Step 5: Commit.**

### Task 4: Docs and checks

- [ ] Add an Estimate Documents bullet to `docs/WEVE_WORKING_RULES.md` (switch, 세액 rule, 별도 unchanged, Excel unchanged).
- [ ] `npm test`, `npx tsc --noEmit`, `npm run build` — Expected: pass.
- [ ] Commit.
