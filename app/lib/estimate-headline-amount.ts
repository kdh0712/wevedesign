// The 견적 금액 printed at the head of the 견적 표지 and the 갑지 (일금 … 원정 and ₩…): the total, 부가세 included or not
// as the document is printed, with everything below 10,000원 cut off (만원 미만 절사: 37,461,100 → 37,460,000). The 갑지
// table, the 세부내역서, the 계약서 and the Excel workbook keep the exact won. Pure, with no imports, so tests load it directly.
export function headlineAmount(total: number): number {
  const won = Math.round(Number(total) || 0);
  return Math.trunc(won / 10_000) * 10_000 || 0;
}
