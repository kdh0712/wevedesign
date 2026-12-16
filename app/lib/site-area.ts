// 현장 평수: written in the 현장 등록·수정 칸 (고객·현장 tab) and the 견적 작업's 현장 정보 수정 창, kept on the site as text
// ('32', '32.5'), and printed on the 갑지 as '평형: 32평'. Pure, no imports, so Node tests load it directly.

const AREA_PATTERN = /^\d+(\.\d+)?$/;

// What staff typed, as the number to keep: '32평' and ' 32.50 ' keep '32' and '32.5', thousands commas are dropped, and a
// blank stays blank (a site need not have one). Anything else is refused with the message the form shows.
export function normalizeSiteArea(input: string): { value: string } | { error: string } {
  const typed = input.trim().replace(/\s*평$/, '').replace(/,/g, '').trim();
  if (!typed) return { value: '' };
  const number = Number(typed);
  if (!AREA_PATTERN.test(typed) || !(number > 0)) return { error: '평수는 숫자로 넣어 주세요. 예: 32' };
  return { value: String(Math.round(number * 100) / 100) };
}

// The 갑지's 평형 line, or '' for a site without a 평수 (the line is then left out).
export function siteAreaLabel(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  return text ? `평형: ${text}평` : '';
}
