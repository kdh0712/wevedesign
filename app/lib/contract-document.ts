// 계약서 (서류 출력 → 계약서): the values that fill the yellow blanks of the company's contract form, worked out from the
// site, the estimate total and the contract terms typed on the 서류 출력 tab (saved on the estimate version as
// contractJson). Pure (its one import is the shared 세액 rule), so the PC editor, the estimate API and the tests share one
// rule.

import { vatAmount, type VatMode } from './estimate-vat.ts';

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
  // The 총 공사금액 printed on the contract when it differs from the estimate (a rounded-off figure agreed with the
  // customer); null prints the estimate amount. The estimate and its other documents keep their own amount.
  total: number | null;
  // 부가세 별도 (as the form always said) or 포함: then the 총 공사금액 is the 견적 금액 plus its 세액 unless one is typed, and a
  // typed one is the 부가세-included figure itself. The contract's own setting, saved with these terms; one saved before
  // reads as 별도 (spec docs/superpowers/specs/2026-12-15-contract-vat-design.md).
  vat: VatMode;
  contractDate: string;
  // '' follows the 공정 schedule (공사 시작일 ~ the last task's end).
  startDate: string;
  endDate: string;
  payments: Record<ContractPaymentKey, ContractPayment>;
};

export function emptyContractTerms(): ContractTerms {
  return {
    total: null,
    vat: 'excluded',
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

// Stored or typed terms in a known shape.
export function normalizeContractTerms(value: unknown): ContractTerms {
  const source = record(value);
  const payments = record(source.payments);
  const terms = emptyContractTerms();
  terms.total = amountOrNull(source.total);
  terms.vat = source.vat === 'included' ? 'included' : 'excluded';
  terms.contractDate = dateOrBlank(source.contractDate);
  terms.startDate = dateOrBlank(source.startDate);
  terms.endDate = dateOrBlank(source.endDate);
  for (const { key } of CONTRACT_PAYMENTS) {
    const payment = record(payments[key]);
    terms.payments[key] = { amount: amountOrNull(payment.amount), date: dateOrBlank(payment.date) };
  }
  return terms;
}

const wholeWon = (value: unknown) => Math.max(0, Math.round(Number(value) || 0));

// The 총 공사금액 on the contract: the one typed for it, else the estimate amount (plus its 세액 when 부가세 포함).
export function contractTotalOf(estimateTotal: number, terms: ContractTerms): number {
  if (terms.total !== null) return terms.total;
  const base = wholeWon(estimateTotal);
  return terms.vat === 'included' ? base + vatAmount(base) : base;
}

// Whether the 총 공사금액 or any of 계약금~잔금 was typed by hand (not worked out from the total).
export function contractHasTypedAmounts(terms: ContractTerms): boolean {
  return terms.total !== null || CONTRACT_PAYMENTS.some(({ key }) => terms.payments[key].amount !== null);
}

// The terms switched to 부가세 별도 or 포함. Amounts typed by hand were set for the other basis, so they go back to
// automatic; the dates stay. The same setting again returns the terms as they are.
export function withContractVat(terms: ContractTerms, vat: VatMode): ContractTerms {
  if (terms.vat === vat) return terms;
  const payments = { ...terms.payments };
  for (const { key } of CONTRACT_PAYMENTS) payments[key] = { ...payments[key], amount: null };
  return { ...terms, vat, total: null, payments };
}

// The terms with a 총 공사금액 typed straight into the 계약 조건 panel (the 부가세-included figure when 포함): typing the
// automatic amount means none is typed, and 계약금~잔금 are split from the new total again, so the contract always adds
// up; the dates stay.
export function withContractTotal(terms: ContractTerms, estimateTotal: number, typed: number): ContractTerms {
  const value = Math.max(0, Math.round(Number(typed) || 0));
  const payments = { ...terms.payments };
  for (const { key } of CONTRACT_PAYMENTS) payments[key] = { ...payments[key], amount: null };
  return { ...terms, total: value === contractTotalOf(estimateTotal, { ...terms, total: null }) ? null : value, payments };
}

// The terms from before a 부가세 switch that cleared typed amounts, and the terms it made: pressing back while the terms are
// still those (the same object) returns the typed ones, so a mis-click costs nothing.
export type ContractVatUndo = { from: ContractTerms; to: ContractTerms } | null;

// The 계약 조건 panel's 부가세 switch: withContractVat, plus the undo above.
export function switchContractVat(terms: ContractTerms, vat: VatMode, undo: ContractVatUndo): { terms: ContractTerms; undo: ContractVatUndo } {
  if (terms.vat === vat) return { terms, undo };
  if (undo && undo.to === terms && undo.from.vat === vat) return { terms: undo.from, undo: null };
  const next = withContractVat(terms, vat);
  return { terms: next, undo: contractHasTypedAmounts(terms) ? { from: terms, to: next } : null };
}

const ROUNDING_UNITS = [1_000_000, 500_000, 100_000, 10_000, 1_000];

// The unit the automatic split rounds to: the largest of 100만·50만·10만·1만·1천원 that the 계약금 (10% of the total)
// can hold, so the amounts come out as round as the total allows; 1원 for a very small total.
export function contractRoundingUnit(total: number): number {
  const deposit = (wholeWon(total) * 10) / 100;
  return ROUNDING_UNITS.find((unit) => unit <= deposit) ?? 1;
}

// The automatic split of a total: 계약금 10%, 착수금 30%, 중도금 30% each rounded to contractRoundingUnit, and 잔금
// what is left (an uneven total leaves its odd part there), so the four always add up to the total.
export function autoPaymentAmounts(total: number): Record<ContractPaymentKey, number> {
  const base = wholeWon(total);
  const unit = contractRoundingUnit(base);
  const byRate = (rate: number) => Math.round((base * rate) / 100 / unit) * unit;
  const amounts = { deposit: byRate(10), start: byRate(30), middle: byRate(30), balance: 0 };
  amounts.balance = Math.max(0, base - amounts.deposit - amounts.start - amounts.middle);
  return amounts;
}

// The won amount of each payment for a total: a typed amount, else the automatic split's; 잔금 without a typed amount
// is the rest (never below 0).
export function contractPaymentAmounts(total: number, terms: ContractTerms): Record<ContractPaymentKey, number> {
  const base = wholeWon(total);
  const auto = autoPaymentAmounts(base);
  const amounts = {
    deposit: terms.payments.deposit.amount ?? auto.deposit,
    start: terms.payments.start.amount ?? auto.start,
    middle: terms.payments.middle.amount ?? auto.middle,
    balance: 0,
  };
  amounts.balance = terms.payments.balance.amount ?? Math.max(0, base - amounts.deposit - amounts.start - amounts.middle);
  return amounts;
}

// How far the four payments are from the total: above 0 over, below 0 short, 0 when they add up.
export function contractPaymentGap(total: number, terms: ContractTerms): number {
  const amounts = contractPaymentAmounts(total, terms);
  return amounts.deposit + amounts.start + amounts.middle + amounts.balance - wholeWon(total);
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

// The customer's name on the contract's 성 명 line, spaced out letter by letter like the 시행사's 대표: 김 현 종 (강민정 →
// 강 민 정). Only an all-Korean name is spaced; any other (English, a company with a mark) prints as typed.
export function signatureName(name: string): string {
  const letters = name.replace(/\s+/g, '');
  return /^[가-힣]+$/.test(letters) ? [...letters].join(' ') : name.trim();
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
  // 부가세 포함: the form says ※ 부가세 포함 and its 기타사항 line says the amounts include it.
  vatIncluded: boolean;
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
  // The 견적 금액 (공과잡비 included, 부가세 별도), the 갑지 table's 합계; 부가세 포함 adds its 세액, and a 총 공사금액 typed
  // for the contract replaces it (contractTotalOf).
  total: number;
  scheduleStart: string;
  scheduleEnd: string;
  terms: ContractTerms;
  // The day it is printed (YYYY-MM-DD): the 계약일 and 계약금 date when none is typed.
  today: string;
}): ContractFields {
  const title = (site?.title || '').trim();
  const address = (site?.address || '').trim();
  const base = contractTotalOf(total, terms);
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
    vatIncluded: terms.vat === 'included',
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
