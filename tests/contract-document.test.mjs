import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTRACT_PAYMENTS,
  autoPaymentAmounts,
  autospaceParts,
  contractDays,
  contractFields,
  contractPaymentAmounts,
  contractPaymentDates,
  contractPaymentGap,
  contractRoundingUnit,
  contractHasTypedAmounts,
  contractTotalOf,
  customerAddressLine,
  emptyContractTerms,
  switchContractVat,
  withContractTotal,
  withContractVat,
  formatContractDate,
  koreanAmount,
  normalizeContractTerms,
  signatureName,
} from '../app/lib/contract-document.ts';

test('the four payments keep the contract wording: 계약금 10%, 착수금·중도금·잔금 30%', () => {
  assert.deepEqual(
    CONTRACT_PAYMENTS.map((payment) => [payment.key, payment.label, payment.rate]),
    [
      ['deposit', '계약금', 10],
      ['start', '착수금', 30],
      ['middle', '중도금', 30],
      ['balance', '잔금', 30],
    ],
  );
});

test('koreanAmount writes won amounts the way a contract spells them', () => {
  assert.equal(koreanAmount(22_500_000), '이천이백오십만');
  assert.equal(koreanAmount(2_000_000), '이백만');
  assert.equal(koreanAmount(6_750_000), '육백칠십오만');
  assert.equal(koreanAmount(15_000_000), '일천오백만');
  assert.equal(koreanAmount(11_010_000), '일천일백일만');
  assert.equal(koreanAmount(10_000), '일만');
  assert.equal(koreanAmount(123_456_789), '일억이천삼백사십오만육천칠백팔십구');
  assert.equal(koreanAmount(100_000_000), '일억');
  assert.equal(koreanAmount(205_000_007), '이억오백만칠');
});

test('koreanAmount is empty for nothing to write (0, negative, not a number)', () => {
  for (const value of [0, -5, NaN, Infinity, undefined, null, '']) assert.equal(koreanAmount(value), '', String(value));
});

test('formatContractDate turns a YYYY-MM-DD key into 2026년 11월 2일, anything else into blank', () => {
  assert.equal(formatContractDate('2026-11-02'), '2026년 11월 2일');
  assert.equal(formatContractDate('2026-10-30'), '2026년 10월 30일');
  for (const value of ['', undefined, '2026-11', '2026-13-01', 'abc']) assert.equal(formatContractDate(value), '', String(value));
});

test('contractDays counts both the first and the last day', () => {
  assert.equal(contractDays('2026-11-02', '2026-11-19'), 18);
  assert.equal(contractDays('2026-11-02', '2026-11-02'), 1);
  assert.equal(contractDays('2026-10-25', '2026-11-03'), 10);
  assert.equal(contractDays('2026-12-30', '2027-01-02'), 4);
});

test('contractDays is null when a date is missing or the end comes first', () => {
  assert.equal(contractDays('', '2026-11-19'), null);
  assert.equal(contractDays('2026-11-02', ''), null);
  assert.equal(contractDays('2026-11-19', '2026-11-02'), null);
});

test('normalizeContractTerms keeps valid dates and amounts, drops the rest', () => {
  assert.deepEqual(normalizeContractTerms(undefined), emptyContractTerms());
  assert.deepEqual(normalizeContractTerms('junk'), emptyContractTerms());
  const terms = normalizeContractTerms({
    total: '45,000,000',
    contractDate: '2026-10-30',
    startDate: '2026-11-31',
    endDate: ' 2026-11-19 ',
    payments: {
      deposit: { amount: 2_000_000, date: '2026-10-30' },
      start: { amount: '6750000', date: 'soon' },
      middle: { amount: -3, date: '' },
      balance: { amount: 7_000_000.4, date: '2026-11-18' },
      extra: { amount: 1, date: '2026-01-01' },
    },
  });
  assert.deepEqual(terms, {
    total: 45_000_000,
    vat: 'excluded',
    contractDate: '2026-10-30',
    startDate: '',
    endDate: '2026-11-19',
    payments: {
      deposit: { amount: 2_000_000, date: '2026-10-30' },
      start: { amount: 6_750_000, date: '' },
      middle: { amount: null, date: '' },
      balance: { amount: 7_000_000, date: '2026-11-18' },
    },
  });
  assert.equal(normalizeContractTerms({ total: -5 }).total, null);
  assert.equal(normalizeContractTerms({ total: '' }).total, null);
});

test('contractRoundingUnit: the largest of 100만·50만·10만·1만·1천원 the 계약금 (10%) can hold', () => {
  assert.equal(contractRoundingUnit(22_500_000), 1_000_000);
  assert.equal(contractRoundingUnit(10_000_000), 1_000_000);
  assert.equal(contractRoundingUnit(9_000_000), 500_000);
  assert.equal(contractRoundingUnit(3_000_000), 100_000);
  assert.equal(contractRoundingUnit(500_000), 10_000);
  assert.equal(contractRoundingUnit(50_000), 1_000);
  assert.equal(contractRoundingUnit(5_000), 1);
  assert.equal(contractRoundingUnit(0), 1);
});

test('autoPaymentAmounts: 계약금 10%·착수금 30%·중도금 30% rounded to that unit, 잔금 the rest', () => {
  assert.deepEqual(autoPaymentAmounts(22_500_000), { deposit: 2_000_000, start: 7_000_000, middle: 7_000_000, balance: 6_500_000 });
  assert.deepEqual(autoPaymentAmounts(45_000_000), { deposit: 5_000_000, start: 14_000_000, middle: 14_000_000, balance: 12_000_000 });
  assert.deepEqual(autoPaymentAmounts(3_000_000), { deposit: 300_000, start: 900_000, middle: 900_000, balance: 900_000 });
  assert.deepEqual(autoPaymentAmounts(9_000_000), { deposit: 1_000_000, start: 2_500_000, middle: 2_500_000, balance: 3_000_000 });
  // An uneven total leaves its odd part in 잔금.
  assert.deepEqual(autoPaymentAmounts(45_497_000), { deposit: 5_000_000, start: 14_000_000, middle: 14_000_000, balance: 12_497_000 });
  assert.deepEqual(autoPaymentAmounts(0), { deposit: 0, start: 0, middle: 0, balance: 0 });
});

test('contractTotalOf: the 총 공사금액 typed for the contract, else the estimate amount', () => {
  assert.equal(contractTotalOf(29_449_000, emptyContractTerms()), 29_449_000);
  assert.equal(contractTotalOf(29_449_000, normalizeContractTerms({ total: 29_000_000 })), 29_000_000);
  assert.equal(contractTotalOf(29_449_000, normalizeContractTerms({ total: 0 })), 0);
});

test('contractPaymentAmounts: the automatic split, with typed amounts in their place and 잔금 the rest', () => {
  assert.deepEqual(contractPaymentAmounts(22_500_000, emptyContractTerms()), autoPaymentAmounts(22_500_000));
  const deposit = normalizeContractTerms({ payments: { deposit: { amount: 3_000_000 } } });
  assert.deepEqual(contractPaymentAmounts(22_500_000, deposit), { deposit: 3_000_000, start: 7_000_000, middle: 7_000_000, balance: 5_500_000 });
  const all = normalizeContractTerms({
    payments: { deposit: { amount: 2_000_000 }, start: { amount: 6_750_000 }, middle: { amount: 6_750_000 }, balance: { amount: 7_000_000 } },
  });
  assert.deepEqual(contractPaymentAmounts(22_500_000, all), { deposit: 2_000_000, start: 6_750_000, middle: 6_750_000, balance: 7_000_000 });
});

test('contractPaymentAmounts never gives a negative 잔금 of its own', () => {
  const terms = normalizeContractTerms({ payments: { deposit: { amount: 30_000_000 } } });
  assert.equal(contractPaymentAmounts(22_500_000, terms).balance, 0);
  assert.deepEqual(contractPaymentAmounts(0, emptyContractTerms()), { deposit: 0, start: 0, middle: 0, balance: 0 });
});

test('contractPaymentGap: how far the four payments are from the total (+ over, − short)', () => {
  assert.equal(contractPaymentGap(22_500_000, emptyContractTerms()), 0);
  const typed = (balance) =>
    normalizeContractTerms({ payments: { deposit: { amount: 2_000_000 }, start: { amount: 7_000_000 }, middle: { amount: 7_000_000 }, balance: { amount: balance } } });
  assert.equal(contractPaymentGap(22_500_000, typed(6_500_000)), 0);
  assert.equal(contractPaymentGap(22_500_000, typed(6_000_000)), -500_000);
  assert.equal(contractPaymentGap(22_500_000, typed(7_120_000)), 620_000);
  // 잔금 left to fill the rest cannot be short, only over when the others already pass the total.
  assert.equal(contractPaymentGap(22_500_000, normalizeContractTerms({ payments: { deposit: { amount: 30_000_000 } } })), 21_500_000);
});

test('contractFields fills the contract from the site, the estimate total and the terms', () => {
  const terms = normalizeContractTerms({
    contractDate: '2026-10-30',
    payments: {
      deposit: { amount: 2_000_000, date: '2026-10-30' },
      start: { amount: 6_750_000, date: '2026-11-02' },
      middle: { amount: 6_750_000, date: '2026-11-13' },
      balance: { date: '2026-11-18' },
    },
  });
  const fields = contractFields({
    site: { title: '대원칸타빌 104동 206호', address: '의왕시 내손동 대원칸타빌 104동 206호', customerName: '홍길동' },
    total: 22_500_000,
    scheduleStart: '2026-11-02',
    scheduleEnd: '2026-11-19',
    terms,
    today: '2026-12-01',
  });
  assert.deepEqual(fields, {
    siteName: '대원칸타빌 104동 206호',
    customerAddress: '의왕시 내손동 대원칸타빌 104동 206호',
    customerName: '홍길동',
    totalAmount: '22,500,000',
    totalWords: '이천이백오십만',
    vatIncluded: false,
    startDate: '2026년 11월 2일',
    endDate: '2026년 11월 19일',
    days: '18',
    contractDate: '2026년 10월 30일',
    payments: [
      { key: 'deposit', label: '계약금', rate: 10, amount: '2,000,000', words: '이백만', date: '2026년 10월 30일' },
      { key: 'start', label: '착수금', rate: 30, amount: '6,750,000', words: '육백칠십오만', date: '2026년 11월 2일' },
      { key: 'middle', label: '중도금', rate: 30, amount: '6,750,000', words: '육백칠십오만', date: '2026년 11월 13일' },
      { key: 'balance', label: '잔금', rate: 30, amount: '7,000,000', words: '칠백만', date: '2026년 11월 18일' },
    ],
  });
});

test('contractFields: typed 공사 기간 wins over the schedule; the address stands in for a missing site name', () => {
  const fields = contractFields({
    site: { title: '  ', address: '안양시 동안구 1-2', customerName: '' },
    total: 10_000_000,
    scheduleStart: '2026-11-02',
    scheduleEnd: '2026-11-19',
    terms: normalizeContractTerms({ startDate: '2026-11-05', endDate: '2026-11-30' }),
    today: '2026-12-01',
  });
  assert.equal(fields.siteName, '안양시 동안구 1-2');
  assert.equal(fields.customerName, '');
  assert.equal(fields.startDate, '2026년 11월 5일');
  assert.equal(fields.endDate, '2026년 11월 30일');
  assert.equal(fields.days, '26');
});

test('untyped dates: 계약일·계약금 on the day it is printed, 착수금 on the start, 잔금 on the end, 중도금 blank', () => {
  const fields = contractFields({
    site: { title: '현장', address: '주소', customerName: '고객' },
    total: 10_000_000,
    scheduleStart: '2026-11-02',
    scheduleEnd: '2026-11-19',
    terms: emptyContractTerms(),
    today: '2026-12-01',
  });
  assert.equal(fields.contractDate, '2026년 12월 1일');
  assert.deepEqual(
    fields.payments.map((payment) => [payment.key, payment.date]),
    [
      ['deposit', '2026년 12월 1일'],
      ['start', '2026년 11월 2일'],
      ['middle', ''],
      ['balance', '2026년 11월 19일'],
    ],
  );
});

test('a typed 계약일 also dates the 계약금; a typed 공사 기간 moves 착수금 and 잔금 with it', () => {
  const fields = contractFields({
    site: undefined,
    total: 10_000_000,
    scheduleStart: '2026-11-02',
    scheduleEnd: '2026-11-19',
    terms: normalizeContractTerms({ contractDate: '2026-10-30', startDate: '2026-11-05', endDate: '2026-11-30', payments: { middle: { date: '2026-11-13' } } }),
    today: '2026-12-01',
  });
  assert.equal(fields.contractDate, '2026년 10월 30일');
  assert.deepEqual(
    fields.payments.map((payment) => payment.date),
    ['2026년 10월 30일', '2026년 11월 5일', '2026년 11월 13일', '2026년 11월 30일'],
  );
});

test('contractPaymentDates gives the date each payment falls on, for the inputs to show', () => {
  assert.deepEqual(
    contractPaymentDates(emptyContractTerms(), { start: '2026-11-02', end: '2026-11-19', today: '2026-12-01' }),
    { deposit: '2026-12-01', start: '2026-11-02', middle: '', balance: '2026-11-19' },
  );
  const typed = normalizeContractTerms({ payments: { deposit: { date: '2026-10-28' }, balance: { date: '2026-11-25' } } });
  assert.deepEqual(contractPaymentDates(typed, { start: '', end: '', today: '2026-12-01' }), {
    deposit: '2026-10-28',
    start: '',
    middle: '',
    balance: '2026-11-25',
  });
});

test('contractFields leaves blanks to write by hand when there is nothing to fill', () => {
  const fields = contractFields({ site: undefined, total: 0, scheduleStart: '', scheduleEnd: '', terms: emptyContractTerms(), today: '' });
  assert.equal(fields.siteName, '');
  assert.equal(fields.customerAddress, '');
  assert.equal(fields.totalAmount, '');
  assert.equal(fields.totalWords, '');
  assert.equal(fields.startDate, '');
  assert.equal(fields.endDate, '');
  assert.equal(fields.days, '');
  assert.equal(fields.contractDate, '');
  assert.deepEqual(
    fields.payments.map((payment) => [payment.amount, payment.words, payment.date]),
    [
      ['', '', ''],
      ['', '', ''],
      ['', '', ''],
      ['', '', ''],
    ],
  );
});

test('autospaceParts splits where Hangul meets a digit or a Latin letter, as Word spaces them apart', () => {
  assert.deepEqual(autospaceParts('2026년 11월 2일'), ['2026', '년 11', '월 2', '일']);
  assert.deepEqual(autospaceParts('대원칸타빌 104동 206호'), ['대원칸타빌 104', '동 206', '호']);
  assert.deepEqual(autospaceParts('제1조'), ['제', '1', '조']);
  assert.deepEqual(autospaceParts('호계동 e편한세상'), ['호계동 e', '편한세상']);
});

test('autospaceParts leaves text without such a meeting in one piece', () => {
  assert.deepEqual(autospaceParts('단, 아래와 같은 경우에는'), ['단, 아래와 같은 경우에는']);
  assert.deepEqual(autospaceParts('2026 년 (₩2,000,000)'), ['2026 년 (₩2,000,000)']);
  assert.deepEqual(autospaceParts(''), ['']);
});

test('customerAddressLine: the 시 and 동 of the address, then the site name', () => {
  assert.equal(customerAddressLine('경기도 의왕시 청계동', '청계휴먼시아 101동 202호'), '의왕시 청계동 청계휴먼시아 101동 202호');
  assert.equal(customerAddressLine('13579 경기도 군포시 산본동 1-2 세종아파트 501동', '세종아파트 501동 101호'), '군포시 산본동 세종아파트 501동 101호');
  assert.equal(customerAddressLine('서울특별시 강남구 역삼동 1', '역삼 래미안 1동 1호'), '서울특별시 역삼동 역삼 래미안 1동 1호');
  assert.equal(customerAddressLine('경기 안양시 동안구 평촌동', '평촌 래미안 2동 3호'), '안양시 평촌동 평촌 래미안 2동 3호');
});

test('customerAddressLine does not repeat a 시 or 동 the site name already starts with', () => {
  assert.equal(customerAddressLine('경기 안양시 동안구 호계동 123', '호계동 e편한세상 101동 1203호'), '안양시 호계동 e편한세상 101동 1203호');
});

test('customerAddressLine takes the 동 from the address, never a building number', () => {
  assert.equal(customerAddressLine('경기도 의왕시 청계동 101동 202호', '청계마을'), '의왕시 청계동 청계마을');
  // A road-name address has no 동: the 시 alone.
  assert.equal(customerAddressLine('경기도 의왕시 오리나무1길 12', '대원칸타빌 104동 206호'), '의왕시 대원칸타빌 104동 206호');
});

test('customerAddressLine without a site name is the address, and without an address the site name', () => {
  assert.equal(customerAddressLine('경기도 의왕시 내손동', '  '), '경기도 의왕시 내손동');
  assert.equal(customerAddressLine('', '대원칸타빌 104동 206호'), '대원칸타빌 104동 206호');
  assert.equal(customerAddressLine(undefined, undefined), '');
});

test('contractFields: 주소 at the top is the site name; 고객 주소 is 시 동 + site name', () => {
  const fields = contractFields({
    site: { title: '청계휴먼시아 101동 202호', address: '경기도 의왕시 청계동', customerName: '김고객' },
    total: 10_000_000,
    scheduleStart: '',
    scheduleEnd: '',
    terms: emptyContractTerms(),
    today: '2026-12-01',
  });
  assert.equal(fields.siteName, '청계휴먼시아 101동 202호');
  assert.equal(fields.customerAddress, '의왕시 청계동 청계휴먼시아 101동 202호');
});

test('contractFields prints the 총 공사금액 typed for the contract and splits that', () => {
  const fields = contractFields({
    site: { title: '현장', address: '의왕시 청계동', customerName: '고객' },
    total: 29_449_000,
    scheduleStart: '',
    scheduleEnd: '',
    terms: normalizeContractTerms({ total: 29_000_000 }),
    today: '2026-12-01',
  });
  assert.equal(fields.totalAmount, '29,000,000');
  assert.equal(fields.totalWords, '이천구백만');
  assert.deepEqual(
    fields.payments.map((payment) => payment.amount),
    ['3,000,000', '9,000,000', '9,000,000', '8,000,000'],
  );
});

// 부가세 (spec docs/superpowers/specs/2026-12-15-contract-vat-design.md): the contract's own saved setting.
test('normalizeContractTerms keeps 부가세 포함, and reads anything else (a contract saved before) as 별도', () => {
  assert.equal(emptyContractTerms().vat, 'excluded');
  assert.equal(normalizeContractTerms({ vat: 'included' }).vat, 'included');
  assert.equal(normalizeContractTerms({ vat: 'yes' }).vat, 'excluded');
  assert.equal(normalizeContractTerms({}).vat, 'excluded');
});

test('contractTotalOf with 부가세 포함: the estimate amount plus its 10%, unless a total is typed', () => {
  const included = normalizeContractTerms({ vat: 'included' });
  assert.equal(contractTotalOf(21_040_536, included), 23_144_589);
  assert.equal(contractTotalOf(21_040_536, { ...included, total: 23_000_000 }), 23_000_000);
});

test('contractFields with 부가세 포함 prints the total with 부가세 and splits it', () => {
  const fields = contractFields({
    site: { title: '현장', address: '의왕시 청계동', customerName: '고객' },
    total: 21_040_536,
    scheduleStart: '',
    scheduleEnd: '',
    terms: normalizeContractTerms({ vat: 'included' }),
    today: '2026-12-01',
  });
  assert.equal(fields.vatIncluded, true);
  assert.equal(fields.totalAmount, '23,144,589');
  assert.deepEqual(
    fields.payments.map((payment) => payment.amount),
    ['2,000,000', '7,000,000', '7,000,000', '7,144,589'],
  );
});

test('withContractVat: switching clears typed amounts back to automatic and keeps the dates', () => {
  const typed = normalizeContractTerms({
    total: 21_000_000,
    contractDate: '2026-12-01',
    payments: { deposit: { amount: 2_000_000, date: '2026-12-01' }, balance: { amount: 19_000_000 } },
  });
  assert.equal(contractHasTypedAmounts(typed), true);
  const switched = withContractVat(typed, 'included');
  assert.equal(switched.vat, 'included');
  assert.equal(switched.total, null);
  assert.deepEqual(
    Object.values(switched.payments).map((payment) => payment.amount),
    [null, null, null, null],
  );
  assert.equal(switched.contractDate, '2026-12-01');
  assert.equal(switched.payments.deposit.date, '2026-12-01');
  assert.equal(contractHasTypedAmounts(switched), false);
  // The same setting again changes nothing.
  assert.equal(withContractVat(typed, 'excluded'), typed);
});

test('switchContractVat: pressing back right away brings typed amounts back; anything else in between keeps them cleared', () => {
  const typed = normalizeContractTerms({ total: 21_000_000, payments: { deposit: { amount: 2_000_000 }, balance: { amount: 19_000_000 } } });
  const first = switchContractVat(typed, 'included', null);
  assert.equal(first.terms.vat, 'included');
  assert.equal(first.terms.total, null);
  assert.deepEqual(first.undo, { from: typed, to: first.terms });
  // Back to 별도 at once: the typed terms return as they were.
  const back = switchContractVat(first.terms, 'excluded', first.undo);
  assert.equal(back.terms, typed);
  assert.equal(back.undo, null);
  // Once the terms changed (another version loaded, a date set), the old ones do not come back.
  const changed = { ...first.terms, contractDate: '2026-12-20' };
  const later = switchContractVat(changed, 'excluded', first.undo);
  assert.equal(later.terms.vat, 'excluded');
  assert.equal(later.terms.total, null);
  assert.equal(later.terms.contractDate, '2026-12-20');
  // Nothing typed: nothing to bring back.
  assert.equal(switchContractVat(emptyContractTerms(), 'included', null).undo, null);
  // The same setting: unchanged.
  assert.deepEqual(switchContractVat(typed, 'excluded', null), { terms: typed, undo: null });
});

test('withContractTotal: a 총 공사금액 typed in the panel, 계약금~잔금 split from it again', () => {
  const included = normalizeContractTerms({
    vat: 'included',
    contractDate: '2026-12-01',
    payments: { deposit: { amount: 2_000_000, date: '2026-12-01' }, balance: { amount: 21_144_589 } },
  });
  // The 부가세-included figure, typed as it is.
  const typed = withContractTotal(included, 21_040_536, 23_000_000);
  assert.equal(typed.total, 23_000_000);
  assert.equal(contractTotalOf(21_040_536, typed), 23_000_000);
  assert.deepEqual(
    Object.values(typed.payments).map((payment) => payment.amount),
    [null, null, null, null],
  );
  assert.equal(typed.payments.deposit.date, '2026-12-01');
  assert.equal(typed.contractDate, '2026-12-01');
  assert.equal(contractPaymentGap(23_000_000, typed), 0);
  // Typing the automatic amount (견적 + 부가세) back means not typed.
  assert.equal(withContractTotal(typed, 21_040_536, 23_144_589).total, null);
  // 별도: the estimate amount is the automatic one.
  assert.equal(withContractTotal(emptyContractTerms(), 21_040_536, 21_040_536).total, null);
  assert.equal(withContractTotal(emptyContractTerms(), 21_040_536, -5).total, 0);
});

test('signatureName spaces a Korean name out letter by letter, as 대표: 김 현 종 is, and leaves any other name as typed', () => {
  assert.equal(signatureName('강민정'), '강 민 정');
  assert.equal(signatureName(' 남궁 민수 '), '남 궁 민 수');
  assert.equal(signatureName('John Kim'), 'John Kim');
  assert.equal(signatureName('(주)위브'), '(주)위브');
  assert.equal(signatureName(''), '');
});
