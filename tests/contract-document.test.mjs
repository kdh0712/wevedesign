import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTRACT_PAYMENTS,
  autospaceParts,
  contractDays,
  contractFields,
  contractPaymentAmounts,
  contractPaymentDates,
  customerAddressLine,
  emptyContractTerms,
  formatContractDate,
  koreanAmount,
  normalizeContractTerms,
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
    contractDate: '2026-10-30',
    startDate: '',
    endDate: '2026-11-19',
    payments: {
      deposit: { amount: 2_000_000, date: '2026-10-30' },
      start: { amount: 6_750_000, date: '' },
      middle: { amount: null, date: '' },
      // 잔금 is always what is left of the total; a stored amount is not kept.
      balance: { amount: null, date: '2026-11-18' },
    },
  });
});

test('contractPaymentAmounts: 10/30/30% cut to 만원, 잔금 is what is left', () => {
  assert.deepEqual(contractPaymentAmounts(22_500_000, emptyContractTerms()), {
    deposit: 2_250_000,
    start: 6_750_000,
    middle: 6_750_000,
    balance: 6_750_000,
  });
  assert.deepEqual(contractPaymentAmounts(12_345_678, emptyContractTerms()), {
    deposit: 1_230_000,
    start: 3_700_000,
    middle: 3_700_000,
    balance: 3_715_678,
  });
});

test('contractPaymentAmounts uses typed amounts, and 잔금 still makes up the total', () => {
  const terms = normalizeContractTerms({ payments: { deposit: { amount: 2_000_000 } } });
  assert.deepEqual(contractPaymentAmounts(22_500_000, terms), {
    deposit: 2_000_000,
    start: 6_750_000,
    middle: 6_750_000,
    balance: 7_000_000,
  });
});

test('contractPaymentAmounts never gives a negative 잔금', () => {
  const terms = normalizeContractTerms({ payments: { deposit: { amount: 30_000_000 } } });
  assert.equal(contractPaymentAmounts(22_500_000, terms).balance, 0);
  assert.deepEqual(contractPaymentAmounts(0, emptyContractTerms()), { deposit: 0, start: 0, middle: 0, balance: 0 });
});

test('contractFields fills the contract from the site, the estimate total and the terms', () => {
  const terms = normalizeContractTerms({
    contractDate: '2026-10-30',
    payments: {
      deposit: { amount: 2_000_000, date: '2026-10-30' },
      start: { date: '2026-11-02' },
      middle: { date: '2026-11-13' },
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
