// 부가세 on the printed estimate documents (표지, 갑지, 세부내역서; spec docs/superpowers/specs/2026-12-15-estimate-vat-print-design.md).
// 서류 출력 prints them either as always (부가세 별도) or with a 세액 beside every amount and totals that include it
// (부가세 포함). Pure, with no imports, so tests load it directly.

export type VatMode = 'excluded' | 'included';

// 세액: 10% of the amount at the won it shows as, cut below one won toward zero (원 미만 절사), so a discount line gets a
// negative 세액 of the same size. A total's 세액 is 10% of the total, not the sum of its rows' 세액.
export function vatAmount(amount: number): number {
  const value = Number(amount) || 0;
  // Half a won rounds away from zero either side, so a discount's 세액 mirrors the same amount's.
  const won = Math.sign(value) * Math.round(Math.abs(value));
  return Math.trunc(won / 10) || 0;
}

// What the customer pays as the document states it: the supply total, plus its 세액 when 부가세 포함.
export function vatTotal(supply: number, mode: VatMode): number {
  return mode === 'included' ? supply + vatAmount(supply) : supply;
}

export function vatModeLabel(mode: VatMode): '(부가세 별도)' | '(부가세 포함)' {
  return mode === 'included' ? '(부가세 포함)' : '(부가세 별도)';
}
