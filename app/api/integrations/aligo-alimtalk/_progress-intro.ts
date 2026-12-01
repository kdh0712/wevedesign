// Pure parts of the 현장 페이지 안내 alimtalk (send/route.ts, action 'progress-intro'): the message that gives the customer
// the link to the site's progress page (/progress/<code>), sent once per site, usually when the contract is signed. It has
// its own Aligo template; the 현장소식 안내 template (ALIGO_PROGRESS_*) announces each daily report. Its only import is a
// relative .ts file, so Node tests can load it directly.
import { normalizeTemplateText } from '../../send-consultation/aligo-admin.ts';

export const DEFAULT_PROGRESS_INTRO_SUBJECT = '현장 페이지 안내';

export type ProgressIntroConfig = { templateCode: string; messageTemplate: string; buttonJson: string; subject: string; senderKey: string };

// The template code and its approved text must be set (Kakao rejects any difference from the approved text, so the text goes
// through the same cleanup as the other templates). The button (usually the link) and the subject are optional. A template
// belongs to one Kakao channel: ALIGO_PROGRESS_INTRO_SENDER_KEY, else the 현장소식 one, else the shared ALIGO_SENDER_KEY.
export function readProgressIntroConfig(env: Record<string, string | undefined> = process.env): ProgressIntroConfig | null {
  const templateCode = env.ALIGO_PROGRESS_INTRO_TEMPLATE_CODE?.trim() || '';
  const messageTemplate = normalizeTemplateText(env.ALIGO_PROGRESS_INTRO_MESSAGE_TEMPLATE?.trim() || '');
  if (!templateCode || !messageTemplate) return null;
  return {
    templateCode,
    messageTemplate,
    buttonJson: env.ALIGO_PROGRESS_INTRO_BUTTON_JSON?.trim() || '',
    subject: env.ALIGO_PROGRESS_INTRO_SUBJECT?.trim() || DEFAULT_PROGRESS_INTRO_SUBJECT,
    senderKey: env.ALIGO_PROGRESS_INTRO_SENDER_KEY?.trim() || env.ALIGO_PROGRESS_SENDER_KEY?.trim() || env.ALIGO_SENDER_KEY?.trim() || '',
  };
}

// The template's variables: #{고객명}, #{현장명}, #{코드} (the link code, for a button URL such as
// https://www.wevedesign.co.kr/progress/#{코드}) and #{링크} (the whole link). Any other #{…} is left as written.
export function fillProgressIntroText(template: string, values: { customerName: string; siteTitle: string; code: string; url: string }): string {
  const byPlaceholder: Record<string, string> = { 고객명: values.customerName, 현장명: values.siteTitle, 코드: values.code, 링크: values.url };
  return template.replace(/#\{(고객명|현장명|코드|링크)\}/g, (_match, key: string) => byPlaceholder[key]);
}

// Each site gets it once; a second send needs an explicit resend.
export function progressIntroResendRefusal(site: { progressIntroAlimtalkSentAt?: unknown }, resend: boolean): string | null {
  const sentAt = typeof site.progressIntroAlimtalkSentAt === 'string' ? site.progressIntroAlimtalkSentAt : '';
  if (!sentAt || resend === true) return null;
  return '이미 현장 페이지 안내를 보낸 현장입니다. 다시 보내려면 다시 보내기를 선택해 주세요.';
}

type LinkFields = { progressCode: string; progressCodeCreatedAt: string; progressAccess: { failedCount: number; lockedUntil: string } };

// What to write so the link in the message works: a new link (switched on) when the site has none, the old one switched on
// when it is off, nothing when it already works. The same fields as 진행 현황's 링크 켜기.
export function progressIntroLinkFields(
  site: { progressCode?: unknown; progressEnabled?: unknown },
  fresh: () => LinkFields,
): (Partial<LinkFields> & { progressEnabled: true }) | null {
  const code = typeof site.progressCode === 'string' ? site.progressCode : '';
  if (!code) return { ...fresh(), progressEnabled: true };
  if (site.progressEnabled !== true) return { progressEnabled: true };
  return null;
}
