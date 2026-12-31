// Rules that keep the public consultation form from being abused: every submission saves a record and sends a paid
// alimtalk to every admin phone plus an email. No imports, so node tests load this file directly.

export const CONSULTATION_FIELD_LIMITS: Record<string, number> = {
  name: 40,
  phone: 20,
  email: 100,
  propertyType: 40,
  areaRange: 40,
  homeStatus: 40,
  reason: 80,
  workScope: 40,
  workDetail: 5000,
  budget: 40,
  timeline: 40,
  postcode: 10,
  address: 200,
  detailAddress: 120,
  message: 2000,
};

export const CONSULTATION_FIELD_LABELS: Record<string, string> = {
  name: '이름',
  phone: '연락처',
  email: '이메일',
  propertyType: '공간 종류',
  areaRange: '평수',
  homeStatus: '현재 상태',
  reason: '인테리어 이유',
  workScope: '원하는 공사',
  workDetail: '원하는 공사',
  budget: '예산',
  timeline: '희망 시작일',
  postcode: '우편번호',
  address: '주소',
  detailAddress: '상세 주소',
  message: '요청사항',
};

// What a submission must carry. 상세 주소 (동·호수) is optional: a house, a shop or an office often has none, and the
// base address from the postcode search already places the site. Its length limit above still applies.
export const CONSULTATION_REQUIRED_FIELDS = ['name', 'phone', 'propertyType', 'areaRange', 'homeStatus', 'reason', 'workScope', 'budget', 'timeline', 'address', 'email'] as const;

// Asked since 2026-12-31. A page opened before that sends neither key; it is not refused for them (isOlderConsultationPage).
const ADDED_REQUIRED_FIELDS: readonly string[] = ['workScope', 'email'];

// The last step of the form, the part the customer types in: 이름, 휴대폰번호, 이메일, 시공 주소 and the consent.
export const CONSULTATION_CONTACT_FIELDS = ['name', 'phone', 'email', 'address'] as const;

// The consent the customer agrees to before sending (개인정보 수집·이용 동의). The homepage shows it when the site
// settings hold none, and the manager's 상담 설문 편집 > 동의문 starts from it; one text, so saving the manager's settings
// can never bring back an older notice. Retention as on /privacy.
export const CONSULTATION_PRIVACY_TEXT =
  '위브디자인은 상담 신청을 받기 위해 아래와 같이 개인정보를 수집·이용합니다.\n\n수집 항목: 이름, 휴대폰번호, 이메일, 시공 주소(우편번호, 주소, 상세 주소), 상담 설문 답변(공간 종류, 평수, 현재 상태, 인테리어 이유, 원하는 공사, 예산, 희망 시작 시기), 요청사항\n이용 목적: 인테리어 상담, 실측 및 견적 안내, 고객 문의 응대\n보유 기간: 상담 완료 후 1년 또는 정보주체의 삭제 요청 시까지 보유하며, 관련 법령에 별도 보존 의무가 있는 경우 해당 기간을 따릅니다.\n동의를 거부할 권리: 개인정보 수집·이용에 동의하지 않으실 수 있습니다. 다만 동의하지 않으시면 상담 신청을 하실 수 없습니다.';

// The notice to show for the one saved in the settings ('' or nothing: the text above). A notice saved before the form asked
// for an email gets it added to its 수집 항목 line; everything else stays as staff wrote it.
export function consultationNotice(saved: unknown): string {
  const notice = typeof saved === 'string' && saved.trim() ? saved : CONSULTATION_PRIVACY_TEXT;
  // '수집 항목: …', also with a bullet or a number before it. The items may stand on the lines below instead.
  const items = notice.match(/^[^\S\n]*(?:[-*•·]|\d+[.)])?[^\S\n]*수집(?:하는)?\s*(?:개인정보\s*)?항목\s*:[^\S\n]*/m);
  const start = items ? (items.index || 0) + items[0].length : 0;
  const end = notice.indexOf('\n', start) < 0 ? notice.length : notice.indexOf('\n', start);
  const line = items ? notice.slice(start, end) : '';
  if (!line.trim()) return notice.includes('이메일') ? notice : `${notice}\n\n수집 항목 추가: 이메일`;
  if (line.includes('이메일')) return notice;
  const phone = line.match(/(?:연락처|휴대폰\s*번호|전화번호)(?=\s*(?:,|$))/);
  const added = phone ? line.replace(phone[0], `${phone[0]}, 이메일`) : `이메일, ${line}`;
  return notice.slice(0, start) + added + notice.slice(end);
}

type ConsultationFields = { [key: string]: unknown; privacyAgreed?: unknown };

const isFilled = (value: unknown) => String(value ?? '').trim() !== '';

export function consultationContactComplete(fields: ConsultationFields) {
  return CONSULTATION_CONTACT_FIELDS.every((key) => isFilled(fields[key])) && fields.privacyAgreed === true;
}

export type ConsultationContactProblem = { field: 'name' | 'phone' | 'email' | 'address' | 'privacyAgreed'; message: string };

// What the contact step still needs, one message per field in screen order, so the form can say it under that field.
export function consultationContactProblems(fields: ConsultationFields): ConsultationContactProblem[] {
  const problems: ConsultationContactProblem[] = [];
  if (!isFilled(fields.name)) problems.push({ field: 'name', message: '이름을 입력해 주세요.' });
  if (!isFilled(fields.phone)) problems.push({ field: 'phone', message: '휴대폰번호를 입력해 주세요.' });
  else if (!isValidKoreanPhone(fields.phone)) {
    problems.push({ field: 'phone', message: '휴대폰번호를 정확히 입력해 주세요. (예: 010-1234-5678)' });
  }
  if (!isFilled(fields.email)) problems.push({ field: 'email', message: '이메일을 입력해 주세요.' });
  else if (!isValidEmail(fields.email)) problems.push({ field: 'email', message: EMAIL_PROBLEM });
  if (!isFilled(fields.address)) problems.push({ field: 'address', message: '주소 검색으로 시공 주소를 찾아 주세요.' });
  if (fields.privacyAgreed !== true) problems.push({ field: 'privacyAgreed', message: '개인정보 수집·이용에 동의해 주세요.' });
  return problems;
}

// The same rule on the page (before sending) and on the server (before saving and alerting).
export function consultationComplete(fields: ConsultationFields, { olderPage = false } = {}) {
  const required = CONSULTATION_REQUIRED_FIELDS.filter((key) => !olderPage || !ADDED_REQUIRED_FIELDS.includes(key));
  return required.every((key) => isFilled(fields[key])) && fields.privacyAgreed === true;
}

// Sent by a page that was already open when 이메일 and 원하는 공사 were added: today's page always sends both keys.
export function isOlderConsultationPage(payload: { email?: unknown; workScope?: unknown }) {
  return payload.email === undefined && payload.workScope === undefined;
}

export function phoneDigits(value: unknown) {
  return String(value ?? '').replace(/\D/g, '');
}

// Korean mobile, landline and 050x numbers: 0 followed by 8 to 10 more digits.
export function isValidKoreanPhone(value: unknown) {
  return /^0\d{8,10}$/.test(phoneDigits(value));
}

const EMAIL_PROBLEM = '이메일을 정확히 입력해 주세요. (예: weve@example.com)';

// Endings that do not exist and are always a slip for .com or .net.
const MISTYPED_ENDING = /\.(?:con|cmo|comm|ocm|nett)$/i;

export function isValidEmail(value: unknown) {
  const email = String(value ?? '').trim();
  if (email.length > CONSULTATION_FIELD_LIMITS.email || MISTYPED_ENDING.test(email)) return false;
  return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:[a-z]{2,}|xn--[a-z0-9-]+)$/i.test(email);
}

const EMAIL_ENDINGS = ['naver.com', 'gmail.com', 'daum.net', 'hanmail.net'];

// Whole addresses to offer for what is typed so far; none once the address is complete or its ending is another one.
export function emailSuggestions(typed: string): string[] {
  const [local, ending = '', ...more] = typed.trim().split('@');
  if (more.length || !/^[a-z0-9._%+-]+$/i.test(local) || EMAIL_ENDINGS.includes(ending)) return [];
  return EMAIL_ENDINGS.filter((item) => item.startsWith(ending.toLowerCase())).map((item) => `${local}@${item}`);
}

// '' when the fields are acceptable, otherwise the message to show.
export function consultationFieldError(fields: Record<string, string>) {
  for (const [key, limit] of Object.entries(CONSULTATION_FIELD_LIMITS)) {
    if ((fields[key] || '').length > limit) return `${CONSULTATION_FIELD_LABELS[key] || key}은(는) ${limit}자 이내로 입력해 주세요.`;
  }
  if (!isValidKoreanPhone(fields.phone)) return '연락처를 정확히 입력해 주세요. (예: 010-1234-5678)';
  if (fields.email && !isValidEmail(fields.email)) return EMAIL_PROBLEM;
  return '';
}

// A person needs a few seconds to fill the multi-step form; a filled hidden field or an instant submit is a bot.
// A page that sends no start time (opened before this check shipped) is not judged by time.
export const MIN_CONSULTATION_FILL_MS = 3000;

export function looksAutomated(input: { honeypot?: unknown; startedAt?: unknown; now: number }) {
  if (String(input.honeypot ?? '').trim()) return true;
  const startedAt = Number(input.startedAt);
  if (!Number.isFinite(startedAt) || startedAt <= 0) return false;
  return input.now - startedAt < MIN_CONSULTATION_FILL_MS;
}

export const DUPLICATE_CONSULTATION_WINDOW_MS = 10 * 60 * 1000;
export const CONSULTATION_IP_WINDOW_MS = 60 * 60 * 1000;
export const CONSULTATION_IP_LIMIT = 5;

export type RecentConsultation = { phoneDigits?: unknown; phone?: unknown; email?: unknown; ipHash?: unknown; createdAt?: unknown };

// 'duplicate': the same number already applied within 10 minutes (a double click or a resend), so nothing new is
// saved or sent; with another email it is the customer putting their address right, which is saved. 'too-many': the same connection sent 5 or more within an hour.
export function consultationRateDecision(
  recent: readonly RecentConsultation[],
  current: { phoneDigits: string; email?: string; ipHash: string; now: number },
): 'ok' | 'duplicate' | 'too-many' {
  const ageOf = (record: RecentConsultation) => current.now - Date.parse(String(record.createdAt || ''));
  const within = (record: RecentConsultation, windowMs: number) => {
    const age = ageOf(record);
    return Number.isFinite(age) && age >= 0 && age < windowMs;
  };
  const emailOf = (value: unknown) => String(value ?? '').trim().toLowerCase();
  const alreadySent = recent.some((record) => {
    const digits = phoneDigits(record.phoneDigits || record.phone);
    const corrected = emailOf(record.email) !== '' && emailOf(current.email) !== '' && emailOf(record.email) !== emailOf(current.email);
    return Boolean(current.phoneDigits) && digits === current.phoneDigits && !corrected && within(record, DUPLICATE_CONSULTATION_WINDOW_MS);
  });
  if (alreadySent) return 'duplicate';
  const fromSameConnection = current.ipHash
    ? recent.filter((record) => record.ipHash === current.ipHash && within(record, CONSULTATION_IP_WINDOW_MS)).length
    : 0;
  return fromSameConnection >= CONSULTATION_IP_LIMIT ? 'too-many' : 'ok';
}

// The first address in x-forwarded-for (the client as Vercel saw it), else x-real-ip.
export function clientAddress(headers: { get(name: string): string | null }) {
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || headers.get('x-real-ip')?.trim() || '';
}
