// 빠른 찾기 (spec docs/superpowers/specs/2026-12-31-quick-find-design.md): what a search finds among the sites, customers,
// consultations and functions, and the address each result opens. It searches the lists the page already holds. Pure, so the
// tests load it directly. Nothing here carries a price, a cost or a margin: a customer may be looking at the screen.
import { phoneKey } from './customer-match.ts';
import { ESTIMATE_WORK_PATH, estimateWorkUrl } from './estimate-site-cards.ts';
import { hasAnyPermission, type ManagerIdentity } from './manager-permissions.ts';
import { MANAGER_TAB_KEYS, canOpenTab, type ManagerTabKey } from './manager-tabs.ts';

// --- Matching ---------------------------------------------------------------------------------------------------------

export type FindRange = [start: number, end: number];

const INITIALS = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
const FINALS = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
// The Korean keyboard joins some consonants typed one after the other (ㄱㅅ becomes ㄳ).
const JOINED: Record<string, string> = { ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ' };
const FIRST_SYLLABLE = '가'.charCodeAt(0);
const SYLLABLES = 11172;
const PER_INITIAL = 588;
const PER_VOWEL = FINALS.length;

const syllableOf = (letter: string) => {
  const index = letter.charCodeAt(0) - FIRST_SYLLABLE;
  return index >= 0 && index < SYLLABLES ? index : -1;
};
const syllable = (index: number) => String.fromCharCode(FIRST_SYLLABLE + index);

// How a query may be read, letter by letter. While 사랑 is typed the box holds 살 for a moment, so a last letter with a final
// consonant is also read as 사 and ㄹ.
function readings(query: string): string[][] {
  const letters = [...query.normalize('NFC').toLowerCase().replace(/\s+/g, '')].flatMap((letter) => [...(JOINED[letter] ?? letter)]);
  if (letters.length === 0) return [];
  const last = syllableOf(letters[letters.length - 1]);
  const final = last < 0 ? 0 : last % PER_VOWEL;
  if (final === 0) return [letters];
  const [kept, moved] = JOINED[FINALS[final]] ? [...JOINED[FINALS[final]]] : ['', FINALS[final]];
  return [letters, [...letters.slice(0, -1), syllable(last - final + FINALS.indexOf(kept)), moved]];
}

function letterFits(wanted: string, letter: string, isLast: boolean): boolean {
  if (wanted === letter) return true;
  const index = syllableOf(letter);
  if (index < 0) return false;
  if (INITIALS[Math.floor(index / PER_INITIAL)] === wanted) return true;
  // The last letter may still be waiting for its final consonant: 보 fits 복.
  const typed = syllableOf(wanted);
  return isLast && typed >= 0 && typed % PER_VOWEL === 0 && index - typed > 0 && index - typed < PER_VOWEL;
}

// Where one word is found in the text; spaces and capitals do not matter.
export function findRange(text: string, word: string): FindRange | null {
  const letters = [...text.matchAll(/\S/g)].map((match) => ({ letter: match[0].toLowerCase(), at: match.index }));
  for (const wanted of readings(word)) {
    for (let start = 0; start + wanted.length <= letters.length; start += 1) {
      if (wanted.every((letter, index) => letterFits(letter, letters[start + index].letter, index === wanted.length - 1))) {
        return [letters[start].at, letters[start + wanted.length - 1].at + 1];
      }
    }
  }
  return null;
}

function joinRanges(ranges: FindRange[]): FindRange[] {
  const joined: FindRange[] = [];
  for (const [start, end] of [...ranges].sort((a, b) => a[0] - b[0])) {
    const last = joined[joined.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else joined.push([start, end]);
  }
  return joined;
}

const MIN_PHONE_DIGITS = 4;

const isNumber = (word: string) => /^[\d()+-]+$/.test(word);

// Numbers typed one after the other ('010 1234 5678') as they would stand inside a phone number.
function inPhone(phone: string, numbers: readonly string[]): boolean {
  const digits = phoneKey(numbers.join(''));
  return digits.length >= MIN_PHONE_DIGITS && phoneKey(phone).includes(digits);
}

type Match = { rank: number; marks: FindRange[][]; byPhone: boolean };

// Every word has to fit in one of the texts, or be a number of the phone number. The first text is the name: rank 0 when it starts
// with a word, 1 when it contains one, 2 when only the other texts or the phone number fit.
function matchWords(words: readonly string[], texts: readonly string[], phone: string): Match | null {
  if (words.length === 0) return null;
  const found = words.map((word) => texts.map((text) => findRange(text, word)));
  const missing = words.filter((_, index) => !found[index].some(Boolean));
  // A part of the number may fit a text as well (a 1234 in the address), so all the numbers typed are tried together too.
  const byPhone = missing.length > 0 && missing.every(isNumber) && (inPhone(phone, missing) || inPhone(phone, words.filter(isNumber)));
  if (missing.length > 0 && !byPhone) return null;
  const marks = texts.map((_, index) => joinRanges(found.flatMap((ranges) => (ranges[index] ? [ranges[index]] : []))));
  return { rank: marks[0].length === 0 ? 2 : marks[0][0][0] === 0 ? 0 : 1, marks, byPhone };
}

function matchTexts(query: string, texts: readonly string[], phone = ''): Match | null {
  const wordsOf = (text: string) => text.split(/\s+/).filter(Boolean);
  // 101-1203 is also 101동 1203호.
  const apart = query.replace(/(\d{3,})-(?=\d{3,})/g, '$1 ');
  return matchWords(wordsOf(query), texts, phone) || (apart !== query ? matchWords(wordsOf(apart), texts, phone) : null);
}

// --- What a result opens ----------------------------------------------------------------------------------------------

export const ESTIMATE_VIEW_TABS = ['lines', 'work', 'materials', 'schedule', 'purchase', 'extras', 'documents'] as const;
export const ESTIMATE_VIEW_DOCS = ['cover', 'summary', 'detail', 'contract', 'notice'] as const;
export type EstimateView = { tab: (typeof ESTIMATE_VIEW_TABS)[number]; doc?: (typeof ESTIMATE_VIEW_DOCS)[number]; vat?: 'included' };

export type FindTarget =
  | { kind: 'tab'; tab: ManagerTabKey }
  | { kind: 'newSite' }
  | { kind: 'site'; siteId: string }
  | { kind: 'chat'; siteId: string }
  | { kind: 'customer'; customerId: string }
  | { kind: 'consultation'; consultationId: string }
  | { kind: 'estimate'; siteId: string; view?: EstimateView }
  | { kind: 'estimateCards' };

const OFFICE_PATH = '/manager-weve-7519';

// A page opens its own targets in place; the other page is reached by this address and reads it back with the two below.
export function findTargetUrl(target: FindTarget): string {
  const office = (params: Record<string, string>) => `${OFFICE_PATH}?${new URLSearchParams(params)}`;
  switch (target.kind) {
    case 'tab':
      return office({ tab: target.tab });
    case 'newSite':
      return office({ tab: 'sites', new: '1' });
    case 'site':
      return office({ tab: 'sites', site: target.siteId });
    case 'chat':
      return office({ chat: target.siteId });
    case 'customer':
      return office({ tab: 'sites', customer: target.customerId });
    case 'consultation':
      return office({ tab: 'consultations', consultation: target.consultationId });
    case 'estimateCards':
      return ESTIMATE_WORK_PATH;
    case 'estimate': {
      const { tab, ...rest } = target.view ?? {};
      return tab ? `${estimateWorkUrl(target.siteId)}&${new URLSearchParams({ view: tab, ...rest })}` : estimateWorkUrl(target.siteId);
    }
  }
}

// The management page's tab a target is in; null when it is in none (a chat opens over any tab, 견적 작업 is its own page).
export function officeTabOf(target: FindTarget): ManagerTabKey | null {
  if (target.kind === 'tab') return target.tab;
  if (target.kind === 'consultation') return 'consultations';
  return target.kind === 'newSite' || target.kind === 'site' || target.kind === 'customer' ? 'sites' : null;
}

export const OFFICE_TARGET_PARAMS = ['tab', 'new', 'site', 'chat', 'customer', 'consultation'] as const;

export function officeTargetFrom(params: URLSearchParams): FindTarget | null {
  const chat = params.get('chat');
  if (chat) return { kind: 'chat', siteId: chat };
  const tab = MANAGER_TAB_KEYS.find((key) => key === params.get('tab'));
  if (!tab) return null;
  const site = params.get('site');
  const customer = params.get('customer');
  const consultation = params.get('consultation');
  if (tab === 'sites' && params.get('new')) return { kind: 'newSite' };
  if (tab === 'sites' && site) return { kind: 'site', siteId: site };
  if (tab === 'sites' && customer) return { kind: 'customer', customerId: customer };
  if (tab === 'consultations' && consultation) return { kind: 'consultation', consultationId: consultation };
  return { kind: 'tab', tab };
}

export const ESTIMATE_VIEW_PARAMS = ['view', 'doc', 'vat'] as const;

export function estimateViewFrom(params: URLSearchParams): EstimateView | null {
  const tab = ESTIMATE_VIEW_TABS.find((key) => key === params.get('view'));
  if (!tab) return null;
  if (tab !== 'documents') return { tab };
  const doc = ESTIMATE_VIEW_DOCS.find((key) => key === params.get('doc'));
  return { tab, ...(doc ? { doc } : {}), ...(params.get('vat') === 'included' ? { vat: 'included' as const } : {}) };
}

// --- Functions --------------------------------------------------------------------------------------------------------

// target: opens at once. view: a screen of one site's estimate, so the site has to be known first.
export type FindCommand = { id: string; name: string; path: string; words: string } & ({ target: FindTarget; view?: undefined } | { view: EstimateView; target?: undefined });

const tabCommand = (tab: ManagerTabKey, name: string, path: string, words: string): FindCommand => ({ id: `tab-${tab}`, name, path, words, target: { kind: 'tab', tab } });
const viewCommand = (id: string, name: string, path: string, view: EstimateView, words: string): FindCommand => ({ id, name, path: `견적 작업 › ${path}`, words, view });

// words: what else staff may call it, or what is found on that screen.
export const FIND_COMMANDS: readonly FindCommand[] = [
  { id: 'new-site', name: '새 현장 등록', path: '고객·현장', words: '현장 추가, 고객 등록, 고객 추가, 신규', target: { kind: 'newSite' } },
  viewCommand('quote', '견적서 뽑기', '서류 출력', { tab: 'documents', doc: 'cover' }, '견적 표지, 인쇄, 출력, 프린트, PDF'),
  viewCommand('quote-vat', '부가세 포함 견적서 뽑기', '서류 출력', { tab: 'documents', doc: 'summary', vat: 'included' }, '세액, VAT, 인쇄, 출력, PDF'),
  viewCommand('purchase', '발주서 만들기', '발주서', { tab: 'purchase' }, '발주, 자재 주문'),
  viewCommand('contract', '계약서 뽑기', '서류 출력 › 계약서', { tab: 'documents', doc: 'contract' }, '계약금, 중도금, 잔금, 인쇄, 출력, PDF'),
  viewCommand('contract-vat', '계약서 부가세 포함·별도 바꾸기', '서류 출력 › 계약서', { tab: 'documents', doc: 'contract' }, 'VAT, 세금'),
  viewCommand('summary', '견적 갑지 뽑기', '서류 출력 › 갑지', { tab: 'documents', doc: 'summary' }, '합계금액, 평형, 인쇄, 출력, PDF'),
  viewCommand('detail', '세부내역서 뽑기', '서류 출력 › 세부내역서', { tab: 'documents', doc: 'detail' }, '참고 사항, 서비스 항목, 인쇄, 출력, PDF'),
  viewCommand('notice', '공사안내문 뽑기', '서류 출력 › 공사안내문', { tab: 'documents', doc: 'notice' }, '엘리베이터, 소음, 인쇄, 출력, PDF'),
  viewCommand('excel', '견적서 엑셀로 받기', '서류 출력', { tab: 'documents', doc: 'summary' }, 'xlsx, 내보내기'),
  viewCommand('lines', '견적서 작성', '견적서', { tab: 'lines' }, '견적 항목, 품목, 공과잡비, 템플릿'),
  viewCommand('work', '실행 내역서', '실행 내역서', { tab: 'work' }, '지출, 수입, 영수증, 비용'),
  viewCommand('materials', '자재·견적 단가 보기', '자재 / 견적 단가', { tab: 'materials' }, '단가표, 자재 DB, 견적 DB'),
  viewCommand('schedule', '공정 일정 보기', '공정 일정', { tab: 'schedule' }, '공정표, 달력, 공사 일정'),
  viewCommand('schedule-sms', '일정 문자 보내기', '공정 일정', { tab: 'schedule' }, '협력업체 문자, 작업자 문자'),
  viewCommand('extras', '추가 사항 적기', '추가 사항', { tab: 'extras' }, '추가 공사, 변경 공사'),
  viewCommand('measure', '실측 도면 그리기', '현장 칸의 실측 도면', { tab: 'lines' }, '평면도, 치수, 3D, 가구'),
  { id: 'estimate-cards', name: '견적 작업', path: '현장 카드', words: '견적 관리, 현장 고르기', target: { kind: 'estimateCards' } },
  tabCommand('dashboard', '업무 현황', '첫 화면', '대시보드, 문자 잔액, 알리고'),
  tabCommand('consultations', '상담 요청 보기', '고객·현장 › 상담 요청', '문의, 상담 신청'),
  tabCommand('sites', '현장 목록 보기', '고객·현장', '고객 목록, 고객 정보'),
  tabCommand('sales', '매출 관리', '고객·현장 › 매출 관리', '매출 등록, 입금, 수금'),
  tabCommand('acquisition', '유입 경로', '고객·현장 › 유입 경로', '광고, 소개'),
  tabCommand('inventory', '재고 관리', '자재·협력업체 › 재고 관리', '자재, 물품'),
  tabCommand('vendors', '협력업체', '자재·협력업체 › 협력업체', '업체, 거래처, 작업자 연락처'),
  tabCommand('portfolio', '홈페이지 관리', '홈페이지·채널 › 홈페이지', '시공 사례, 사진 올리기, 팝업, 연혁, 설문'),
  tabCommand('integrations', '외부 채널', '홈페이지·채널 › 외부 채널', '카카오톡, 알림톡, 인스타그램, 블로그, 문자 번호'),
  tabCommand('lab', '실험실', '실험실', '시험 기능, 베타'),
  tabCommand('accounts', '계정 권한', '계정 권한', '직원 계정, 비밀번호, 가입 승인, 휴대폰 연결'),
  tabCommand('trash', '휴지통', '휴지통', '복구, 되살리기, 삭제한 현장'),
];
const USUAL_COMMANDS = ['new-site', 'quote', 'purchase'];

// The menu a function belongs to; the ones that are in none are in 견적 작업.
const commandTab = (command: FindCommand): ManagerTabKey => (command.target && officeTabOf(command.target)) || 'estimates';

// --- Results ----------------------------------------------------------------------------------------------------------

export type FindSite = { _id: string; title?: string; customerName?: string; customerPhone?: string; address?: string; status?: string; createdAt?: string };
export type FindCustomer = { _id: string; name?: string; phone?: string };
export type FindConsultation = {
  _id: string;
  name?: string;
  phone?: string;
  fullAddress?: string;
  address?: string;
  detailAddress?: string;
  message?: string;
  status?: string;
  createdAt?: string;
};
export type FindLists = { sites?: readonly FindSite[]; customers?: readonly FindCustomer[]; consultations?: readonly FindConsultation[] };

export type SiteWay = { key: 'estimate' | 'site' | 'chat' | 'schedule'; label: string };
// byPhone: found by the phone number, which the row then shows.
export type SiteRow = { kind: 'site'; id: string; site: FindSite; marks: { title: FindRange[]; customer: FindRange[]; address: FindRange[] }; byPhone: boolean };
export type CustomerRow = { kind: 'customer'; id: string; customer: FindCustomer; marks: FindRange[] };
// detail: the address. inMessage: found in the message, which is searched but never shown: 카카오 상담 keeps the customer's 예산 in it.
export type ConsultationRow = { kind: 'consultation'; id: string; consultation: FindConsultation; marks: FindRange[]; detail: { text: string; marks: FindRange[] }; inMessage: boolean; byPhone: boolean };
export type CommandRow = { kind: 'command'; marks: FindRange[] } & FindCommand;
export type FindRow = SiteRow | CustomerRow | ConsultationRow | CommandRow;
export type FindGroup = { key: 'recent' | 'sites' | 'customers' | 'consultations' | 'commands'; title: string; rows: FindRow[]; more: number };

const LIMITS = { recent: 4, sites: 6, customers: 3, consultations: 4, commands: 5, pick: 8 };

const SITE_WAYS: ReadonlyArray<SiteWay & { open: (user: ManagerIdentity) => boolean }> = [
  { key: 'estimate', label: '견적 작업', open: (user) => canOpenTab(user, 'estimates') },
  { key: 'site', label: '현장 정보', open: (user) => canOpenTab(user, 'sites') },
  { key: 'chat', label: '대화방', open: (user) => hasAnyPermission(user, ['sites']) },
  { key: 'schedule', label: '공정 일정', open: (user) => canOpenTab(user, 'estimates') },
];

// The ways into a site this account has, the usual one first.
export function siteWays(user: ManagerIdentity | null): SiteWay[] {
  return user ? SITE_WAYS.filter((way) => way.open(user)).map(({ key, label }) => ({ key, label })) : [];
}

export function siteWayTarget(way: SiteWay['key'], siteId: string): FindTarget {
  if (way === 'site' || way === 'chat') return { kind: way, siteId };
  return way === 'schedule' ? { kind: 'estimate', siteId, view: { tab: 'schedule' } } : { kind: 'estimate', siteId };
}

type Ranked<T> = { rank: number; row: T };

function group(key: FindGroup['key'], title: string, found: readonly FindRow[], limit: number): FindGroup {
  return { key, title, rows: found.slice(0, limit), more: Math.max(0, found.length - limit) };
}

const plainSite = (site: FindSite): SiteRow => ({ kind: 'site', id: site._id, site, marks: { title: [], customer: [], address: [] }, byPhone: false });

function rankSites(query: string, sites: readonly FindSite[], recentIds: readonly string[]): Ranked<SiteRow>[] {
  // Array.prototype.sort keeps the given order among equals, which is the page's own (newest first).
  const recency = (id: string) => (recentIds.includes(id) ? recentIds.indexOf(id) : recentIds.length);
  return sites
    .flatMap((site) => {
      const match = matchTexts(query, [site.title || '', site.customerName || '', site.address || ''], site.customerPhone);
      if (!match) return [];
      const [title, customer, address] = match.marks;
      return [{ rank: match.rank, row: { ...plainSite(site), marks: { title, customer, address }, byPhone: match.byPhone } }];
    })
    .sort((a, b) => a.rank - b.rank || recency(a.row.id) - recency(b.row.id));
}

const DETAIL_BEFORE = 10;
const DETAIL_LENGTH = 48;

// The part of a long text that was found, or its beginning.
function excerpt(text: string, marks: FindRange[]): { text: string; marks: FindRange[] } {
  const start = marks.length > 0 ? Math.max(0, marks[0][0] - DETAIL_BEFORE) : 0;
  const end = Math.min(text.length, Math.max(start + DETAIL_LENGTH, marks[0]?.[1] ?? 0));
  const lead = start > 0 ? '…' : '';
  const shift = lead.length - start;
  return {
    text: `${lead}${text.slice(start, end)}${end < text.length ? '…' : ''}`,
    marks: marks.filter((mark) => mark[1] <= end).map((mark): FindRange => [mark[0] + shift, mark[1] + shift]),
  };
}

function rankConsultations(query: string, consultations: readonly FindConsultation[]): Ranked<ConsultationRow>[] {
  return consultations
    .flatMap((consultation) => {
      const address = consultation.fullAddress || [consultation.address, consultation.detailAddress].filter(Boolean).join(' ');
      const match = matchTexts(query, [consultation.name || '', address, consultation.message || ''], consultation.phone);
      if (!match) return [];
      const [name, inAddress, message] = match.marks;
      const inMessage = message.length > 0 && inAddress.length === 0;
      return [{ rank: match.rank, row: { kind: 'consultation' as const, id: consultation._id, consultation, marks: name, detail: excerpt(address, inAddress), inMessage, byPhone: match.byPhone } }];
    })
    .sort((a, b) => a.rank - b.rank);
}

function rankCommands(query: string, user: ManagerIdentity): Ranked<CommandRow>[] {
  return FIND_COMMANDS.filter((command) => canOpenTab(user, commandTab(command)))
    .flatMap((command) => {
      const match = matchTexts(query, [command.name, command.path, ...command.words.split(', ')]);
      return match ? [{ rank: match.rank, row: { ...command, kind: 'command' as const, marks: match.marks[0] } }] : [];
    })
    .sort((a, b) => a.rank - b.rank);
}

// recentIds: the sites opened lately, newest first; they come first among equals.
export function findAll(query: string, lists: FindLists, user: ManagerIdentity | null, recentIds: readonly string[] = []): FindGroup[] {
  if (!user) return [];
  const sites = siteWays(user).length > 0 ? rankSites(query, lists.sites || [], recentIds) : [];
  const customers = canOpenTab(user, 'sites')
    ? (lists.customers || [])
        .flatMap((customer) => {
          const match = matchTexts(query, [customer.name || ''], customer.phone);
          return match ? [{ rank: match.rank, row: { kind: 'customer' as const, id: customer._id, customer, marks: match.marks[0] } }] : [];
        })
        .sort((a, b) => a.rank - b.rank)
    : [];
  const consultations = canOpenTab(user, 'consultations') ? rankConsultations(query, lists.consultations || []) : [];
  const rowsOf = (found: readonly Ranked<FindRow>[]) => found.map((item) => item.row);

  // The group with the best match first; equal ones in this order.
  return [
    { found: sites, group: group('sites', '현장', rowsOf(sites), LIMITS.sites) },
    { found: customers, group: group('customers', '고객', rowsOf(customers), LIMITS.customers) },
    { found: consultations, group: group('consultations', '상담 요청', rowsOf(consultations), LIMITS.consultations) },
    ...[rankCommands(query, user)].map((found) => ({ found, group: group('commands', '기능', rowsOf(found), LIMITS.commands) })),
  ]
    .filter((entry) => entry.found.length > 0)
    .sort((a, b) => a.found[0].rank - b.found[0].rank)
    .map((entry) => entry.group);
}

function recentGroup(sites: readonly FindSite[], recentIds: readonly string[]): FindGroup {
  const recent = recentIds.flatMap((id) => sites.filter((site) => site._id === id)).map(plainSite);
  return { ...group('recent', '최근에 연 현장', recent, LIMITS.recent), more: 0 };
}

// With nothing typed yet.
export function findStart(lists: FindLists, user: ManagerIdentity | null, recentIds: readonly string[]): FindGroup[] {
  if (!user) return [];
  const usual = USUAL_COMMANDS.flatMap((id) => FIND_COMMANDS.filter((command) => command.id === id && canOpenTab(user, commandTab(command))));
  return [
    recentGroup(siteWays(user).length > 0 ? lists.sites || [] : [], recentIds),
    group('commands', '자주 쓰는 기능', usual.map((command) => ({ ...command, kind: 'command' as const, marks: [] })), LIMITS.commands),
  ].filter((entry) => entry.rows.length > 0);
}

// The site for a function that needs one.
export function sitesToPick(query: string, sites: readonly FindSite[], recentIds: readonly string[]): FindGroup[] {
  if (query.trim()) {
    const found = rankSites(query, sites, recentIds).map((item) => item.row);
    return found.length > 0 ? [group('sites', '현장', found, LIMITS.pick)] : [];
  }
  const recent = recentGroup(sites, recentIds);
  const shown = new Set(recent.rows.map((row) => row.id));
  const others = sites.filter((site) => !shown.has(site._id)).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  return [recent, group('sites', recent.rows.length > 0 ? '다른 현장' : '현장', others.map(plainSite), LIMITS.pick)].filter((entry) => entry.rows.length > 0);
}
