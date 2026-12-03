// Small rules for the public homepage (app/page.tsx) that are worth testing on their own.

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
