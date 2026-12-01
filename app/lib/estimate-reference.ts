// 참고사항 lines of an estimate: a line whose 비고 starts with 참고사항 is listed for the customer's reference (an option or a
// price to know about) but is not part of the work. Its 단가 is printed, its 금액 cell says 참고사항, and it adds nothing to any
// amount: 공사 소계, 공과잡비, 견적 금액, 견적 원가, the Excel file, the phone view, and no 실행 line is made from it.
// Pure, with no imports, so the PC editor, the estimate API, the phone view and the tests share one rule.

export const REFERENCE_NOTE = '참고사항';

// The 비고 suggestions offered under the 비고 input (free text is still allowed).
export const ESTIMATE_NOTE_SUGGESTIONS: readonly string[] = [REFERENCE_NOTE];

export function isReferenceLine(line: { note?: unknown }): boolean {
  return typeof line.note === 'string' && line.note.trim().startsWith(REFERENCE_NOTE);
}

// The amount a line adds to the estimate: 수량 × the given 단가, or 0 for a 참고사항 line.
export function estimateLineAmount(line: { quantity?: unknown; note?: unknown }, unitPrice: unknown): number {
  if (isReferenceLine(line)) return 0;
  return (Number(line.quantity) || 0) * (Number(unitPrice) || 0);
}
