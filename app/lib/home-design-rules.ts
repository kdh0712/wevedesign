// Small rules for the public homepage (app/lib/weve-design-landing.tsx) that are worth testing on their own.

/**
 * The homepage calls its project gallery '시공 사례' everywhere. Older defaults said 'Project', and the manager settings
 * saved those defaults, so a saved value that is still one of the old defaults shows the new name instead.
 * Anything else typed in the manager is shown as it is.
 */
const OLD_PROJECT_LABELS = new Set(['PROJECT', 'Project 보기', '전체 Project', 'Project를 둘러보세요.']);

export function siteLabel(saved: string | undefined | null, fallback: string): string {
  const value = (saved || '').trim();
  if (!value || OLD_PROJECT_LABELS.has(value)) return fallback;
  return value;
}

/**
 * The phone-only contact bar (전화 · 카톡 · 상담 신청) at the bottom of the screen. It stays out of the way while the
 * hero's own 상담 신청 button is on screen, inside the consultation section and footer, and behind an open project.
 */
export function contactBarVisible(state: {
  heroButtonsOnScreen: boolean;
  inConsultation: boolean;
  projectOpen: boolean;
}): boolean {
  return !state.heroButtonsOnScreen && !state.inConsultation && !state.projectOpen;
}

/**
 * What a project list shows. The server puts the projects in the first HTML, but if it could not, the list is empty
 * until the browser has loaded them: that is a skeleton, not '준비 중인 시공 사례가 없습니다', which shows only once the
 * list has really loaded and is empty. A failed load stays a skeleton rather than claiming there are no projects.
 */
export function projectListState(state: { loaded: boolean; count: number }): 'cards' | 'loading' | 'empty' {
  if (state.count > 0) return 'cards';
  return state.loaded ? 'empty' : 'loading';
}

/**
 * 사례 상세의 '이 사례처럼 상담 신청' fills the first survey answer (공간 종류) from the project's category, but only when
 * the match is certain. A wrong space sends the customer down the wrong questions (주거 or 상업), so anything unsure stays
 * unselected. The live categories are 아파트 (slug '1'), 주택 (slug '2'), 상가 and 사무실; 주택 could be 단독주택, 빌라
 * or a 상가주택, so it is left out. Opaque slugs like '1' never decide on their own: the title is read first, and the
 * slug only when it is a real word. The answer must also be one of the options the survey offers right now.
 */
const CATEGORY_SPACES: Record<string, string> = {
  아파트: '아파트',
  빌라: '빌라',
  단독주택: '단독주택',
  오피스텔: '오피스텔',
  상가: '상가',
  오피스: '오피스',
  사무실: '오피스',
};

const compact = (value: string | undefined | null) => (value || '').replace(/\s+/g, '');

export function consultationSpaceForCategory(
  project: { category?: string; categoryTitle?: string },
  options: readonly string[],
): string {
  // A title we do not map (주택) means no space; only a missing title falls back to the slug.
  const name = compact(project.categoryTitle) || compact(project.category);
  if (!name) return '';
  const sameName = options.find((option) => compact(option) === name);
  if (sameName) return sameName;
  const mapped = CATEGORY_SPACES[name];
  return mapped && options.includes(mapped) ? mapped : '';
}

/**
 * The note '관심 사례: <project title>' on the first line of the request field (요청사항), where the customer can see,
 * change or delete it. Opening another project replaces the earlier note; the customer's own text is never cut, so when
 * the note would push the field past its limit the text is left as it is.
 */
export const INTEREST_NOTE_PREFIX = '관심 사례:';

export function withInterestNote(message: string, projectTitle: string, maxLength = 300): string {
  const title = projectTitle.replace(/\s+/g, ' ').trim();
  if (!title) return message;
  const note = `${INTEREST_NOTE_PREFIX} ${title}`;
  if (!message.trim()) return note.slice(0, maxLength);

  const lines = message.split('\n');
  const noteLine = lines.findIndex((line) => line.trim().startsWith(INTEREST_NOTE_PREFIX));
  const next = noteLine >= 0 ? lines.map((line, index) => (index === noteLine ? note : line)).join('\n') : `${note}\n${message}`;
  return next.length <= maxLength ? next : message;
}
