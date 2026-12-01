// 계약서 (서류 출력 → 계약서): the values that fill the yellow blanks of the company's contract form, worked out from the
// site, the estimate total and the contract terms typed on the 서류 출력 tab (saved on the estimate version as
// contractJson). Pure, with no imports, so the PC editor, the estimate API and the tests share one rule.

export type ContractPaymentKey = 'deposit' | 'start' | 'middle' | 'balance';

// The rates are part of the printed wording ("공사대금의 10%"); the amounts start from them and can be changed.
export const CONTRACT_PAYMENTS: ReadonlyArray<{ key: ContractPaymentKey; label: string; rate: number }> = [
  { key: 'deposit', label: '계약금', rate: 10 },
  { key: 'start', label: '착수금', rate: 30 },
  { key: 'middle', label: '중도금', rate: 30 },
  { key: 'balance', label: '잔금', rate: 30 },
];

// amount null: worked out from the total (contractPaymentAmounts). Dates are YYYY-MM-DD or '' (left blank to write by hand).
export type ContractPayment = { amount: number | null; date: string };

export type ContractTerms = {
  contractDate: string;
  // '' follows the 공정 schedule (공사 시작일 ~ the last task's end).
  startDate: string;
  endDate: string;
  payments: Record<ContractPaymentKey, ContractPayment>;
};

export function emptyContractTerms(): ContractTerms {
  return {
    contractDate: '',
    startDate: '',
    endDate: '',
    payments: {
      deposit: { amount: null, date: '' },
      start: { amount: null, date: '' },
      middle: { amount: null, date: '' },
      balance: { amount: null, date: '' },
    },
  };
}

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

// A real calendar date as YYYY-MM-DD, or ''.
function dateOrBlank(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  const match = DATE_PATTERN.exec(text);
  if (!match) return '';
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? text : '';
}

// A whole won amount of 0 or more, or null (not typed).
function amountOrNull(value: unknown): number | null {
  const text = typeof value === 'string' ? value.replace(/,/g, '').trim() : value;
  if (text === '' || text === null || text === undefined || typeof text === 'boolean') return null;
  const amount = Number(text);
  return Number.isFinite(amount) && amount >= 0 ? Math.round(amount) : null;
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

// Stored or typed terms in a known shape. 잔금 has no amount of its own: it is always what is left of the total.
export function normalizeContractTerms(value: unknown): ContractTerms {
  const source = record(value);
  const payments = record(source.payments);
  const terms = emptyContractTerms();
  terms.contractDate = dateOrBlank(source.contractDate);
  terms.startDate = dateOrBlank(source.startDate);
  terms.endDate = dateOrBlank(source.endDate);
  for (const { key } of CONTRACT_PAYMENTS) {
    const payment = record(payments[key]);
    terms.payments[key] = { amount: key === 'balance' ? null : amountOrNull(payment.amount), date: dateOrBlank(payment.date) };
  }
  return terms;
}

// The won amount of each payment: a typed amount, else its rate of the total cut down to 만원; 잔금 is the rest (never
// below 0), so the four always add up to the total when they can.
export function contractPaymentAmounts(total: number, terms: ContractTerms): Record<ContractPaymentKey, number> {
  const base = Math.max(0, Math.round(Number(total) || 0));
  const byRate = (rate: number) => Math.floor((base * rate) / 100 / 10_000) * 10_000;
  const amounts = { deposit: 0, start: 0, middle: 0, balance: 0 };
  for (const { key, rate } of CONTRACT_PAYMENTS) {
    if (key === 'balance') continue;
    amounts[key] = terms.payments[key].amount ?? byRate(rate);
  }
  amounts.balance = Math.max(0, base - amounts.deposit - amounts.start - amounts.middle);
  return amounts;
}

const DIGITS = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
const SMALL_UNITS = ['', '십', '백', '천'];
const BIG_UNITS = ['', '만', '억', '조'];

// A won amount in Korean numerals for "일금 ○○원정": 22,500,000 → 이천이백오십만. 일 is written before 십·백·천 too
// (일천오백만), as contracts do so nothing can be added in front. '' for 0 or anything that is not an amount.
export function koreanAmount(value: unknown): string {
  const amount = Math.floor(Number(value));
  if (!Number.isFinite(amount) || amount <= 0) return '';
  const digits = String(amount);
  const groups: string[] = [];
  for (let end = digits.length; end > 0; end -= 4) groups.unshift(digits.slice(Math.max(0, end - 4), end));
  return groups
    .map((group, index) => {
      const words = group
        .padStart(4, '0')
        .split('')
        .map((digit, position) => (digit === '0' ? '' : DIGITS[Number(digit)] + SMALL_UNITS[3 - position]))
        .join('');
      return words ? words + BIG_UNITS[groups.length - 1 - index] : '';
    })
    .join('');
}

// The contract page puts a quarter-em gap wherever Hangul meets a digit or a Latin letter ("2026년" reads "2026 년"),
// as Word does with its Asian/Latin spacing on; this splits a text at those places.
export function autospaceParts(text: string): string[] {
  return text.split(/(?<=[가-힣])(?=[0-9A-Za-z])|(?<=[0-9A-Za-z])(?=[가-힣])/);
}

// 2026-11-02 → 2026년 11월 2일; '' for anything that is not a date.
export function formatContractDate(value: unknown): string {
  const date = dateOrBlank(value);
  if (!date) return '';
  const [year, month, day] = date.split('-').map(Number);
  return `${year}년 ${month}월 ${day}일`;
}

const dayNumber = (date: string) => {
  const [year, month, day] = date.split('-').map(Number);
  return Date.UTC(year, month - 1, day) / 86_400_000;
};

// 제1조's "공사개시일로부터 ○일": the days from start to end, both counted. null without both dates or when the end
// comes first.
export function contractDays(start: string, end: string): number | null {
  const from = dateOrBlank(start);
  const to = dateOrBlank(end);
  if (!from || !to || to < from) return null;
  return dayNumber(to) - dayNumber(from) + 1;
}

// The construction period on the contract: the typed dates, else the 공정 schedule's (공사 시작일 ~ the last task's end).
export function contractPeriod(terms: ContractTerms, scheduleStart: string, scheduleEnd: string): { start: string; end: string } {
  return { start: terms.startDate || dateOrBlank(scheduleStart), end: terms.endDate || dateOrBlank(scheduleEnd) };
}

// The 계약일: the typed one, else the day the contract is printed.
export function contractDateOf(terms: ContractTerms, today: string): string {
  return terms.contractDate || dateOrBlank(today);
}

// The date each payment falls on (YYYY-MM-DD or ''): a typed date, else 계약금 on the 계약일, 착수금 on the construction
// start and 잔금 on its end. 중도금 is agreed with the customer, so it has only a typed date.
export function contractPaymentDates(
  terms: ContractTerms,
  { start, end, today }: { start: string; end: string; today: string },
): Record<ContractPaymentKey, string> {
  const fallback: Record<ContractPaymentKey, string> = {
    deposit: contractDateOf(terms, today),
    start: dateOrBlank(start),
    middle: '',
    balance: dateOrBlank(end),
  };
  const dates = { ...fallback };
  for (const { key } of CONTRACT_PAYMENTS) dates[key] = terms.payments[key].date || fallback[key];
  return dates;
}

const money = (amount: number) => (amount > 0 ? amount.toLocaleString('en-US') : '');

// Only the first few words of an address name its 시·군; one further on belongs to a building or a road.
const CITY_WORDS = 4;
const CITY = /^[가-힣]{1,8}[시군]$/;
// A 동·읍·면 name is Hangul (a number may follow: 호계1동); '101동' is a building, not a 동.
const DONG = /^[가-힣]+\d*[동읍면]$/;

// 고객 주소 by the signature: the 시·군 and 동·읍·면 of the site's address, then the site's name
// ('경기도 의왕시 청계동' + '청계휴먼시아 101동 202호' → '의왕시 청계동 청계휴먼시아 101동 202호'). A 시 or 동 the name
// already holds is not repeated. Without a name it is the address as written; without an address, the name.
export function customerAddressLine(address: unknown, siteName: unknown): string {
  const written = typeof address === 'string' ? address.trim() : '';
  const name = typeof siteName === 'string' ? siteName.trim() : '';
  if (!name) return written;
  const words = written.split(/[\s,()[\]]+/).filter(Boolean);
  const cityIndex = words.findIndex((word, index) => index < CITY_WORDS && CITY.test(word) && !word.endsWith('도시'));
  const dong = words.slice(cityIndex + 1).find((word) => DONG.test(word));
  const nameWords = new Set(name.split(/\s+/));
  const place = [cityIndex >= 0 ? words[cityIndex] : '', dong || ''].filter((word) => word && !nameWords.has(word));
  return [...place, name].join(' ');
}

export type ContractFields = {
  // The top 주소 line: the site's name, or its address when it has none.
  siteName: string;
  // 고객 주소 by the signature: 시·동 of the address with the site's name (customerAddressLine).
  customerAddress: string;
  customerName: string;
  totalAmount: string;
  totalWords: string;
  startDate: string;
  endDate: string;
  days: string;
  contractDate: string;
  payments: Array<{ key: ContractPaymentKey; label: string; rate: number; amount: string; words: string; date: string }>;
};

// Every value printed on the contract, as text; '' where the form keeps its blank to be written by hand.
export function contractFields({
  site,
  total,
  scheduleStart,
  scheduleEnd,
  terms,
  today,
}: {
  site?: { title?: string; address?: string; customerName?: string };
  // The 견적 금액 (공과잡비 included, 부가세 별도), as on the 갑지.
  total: number;
  scheduleStart: string;
  scheduleEnd: string;
  terms: ContractTerms;
  // The day it is printed (YYYY-MM-DD): the 계약일 and 계약금 date when none is typed.
  today: string;
}): ContractFields {
  const title = (site?.title || '').trim();
  const address = (site?.address || '').trim();
  const base = Math.max(0, Math.round(Number(total) || 0));
  const amounts = contractPaymentAmounts(base, terms);
  const { start, end } = contractPeriod(terms, scheduleStart, scheduleEnd);
  const days = contractDays(start, end);
  const dates = contractPaymentDates(terms, { start, end, today });
  return {
    siteName: title || address,
    customerAddress: customerAddressLine(address, title),
    customerName: (site?.customerName || '').trim(),
    totalAmount: money(base),
    totalWords: koreanAmount(base),
    startDate: formatContractDate(start),
    endDate: formatContractDate(end),
    days: days === null ? '' : String(days),
    contractDate: formatContractDate(contractDateOf(terms, today)),
    payments: CONTRACT_PAYMENTS.map(({ key, label, rate }) => ({
      key,
      label,
      rate,
      amount: money(amounts[key]),
      words: koreanAmount(amounts[key]),
      date: formatContractDate(dates[key]),
    })),
  };
}
