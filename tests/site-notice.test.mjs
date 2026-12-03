import test from 'node:test';
import assert from 'node:assert/strict';
import {
  demolitionDays,
  emptyNoticeTerms,
  formatNoticeDays,
  noisyDaysParts,
  normalizeNoticeTerms,
  noticeFields,
  noticePeriodText,
  noticeWorkNames,
  siteUnitParts,
} from '../app/lib/site-notice.ts';

// 공사안내문 (서류 출력 → 공사안내문): the notice for the neighbours, its yellow blanks filled from the site and its 공정표.

test('siteUnitParts: 동·호 from the site name, else the whole name', () => {
  assert.deepEqual(siteUnitParts('호계동 e편한세상105동2402호'), { unit: '105동 2402호', ho: '2402호' });
  assert.deepEqual(siteUnitParts('평촌 래미안 1203동 1502 호'), { unit: '1203동 1502호', ho: '1502호' });
  assert.deepEqual(siteUnitParts('청계빌라 302호'), { unit: '302호', ho: '302호' });
  assert.deepEqual(siteUnitParts('  내손동 단독주택 '), { unit: '내손동 단독주택', ho: '내손동 단독주택' });
  assert.deepEqual(siteUnitParts(''), { unit: '', ho: '' });
});

test('noticePeriodText: like the form, the second date short when the year changes', () => {
  assert.equal(noticePeriodText('2026-12-03', '2027-01-02'), '2026년 12월 3일~27년 1월 2일');
  assert.equal(noticePeriodText('2026-11-02', '2026-11-20'), '2026년 11월 2일~11월 20일');
  assert.equal(noticePeriodText('2026-11-02', ''), '2026년 11월 2일~');
  assert.equal(noticePeriodText('', ''), '');
});

const tasks = [
  { name: '목공', startDate: '2026-12-08', endDate: '2026-12-12' },
  { name: '철거', startDate: '2026-12-03', endDate: '2026-12-07' },
  { name: '전기', startDate: '2026-12-08', endDate: '2026-12-09' },
  { name: '욕실 철거', startDate: '2026-12-10', endDate: '2026-12-10' },
  { name: '목공', startDate: '2026-12-14', endDate: '2026-12-15' },
  { name: ' ', startDate: '2026-12-01', endDate: '2026-12-01' },
];

test('noticeWorkNames: the 공정표 task names in start order, each once', () => {
  assert.equal(noticeWorkNames(tasks), '철거,목공,전기,욕실 철거');
  assert.equal(noticeWorkNames([]), '');
});

test('demolitionDays: every day of a task named 철거, without the 공정표 holidays', () => {
  assert.deepEqual(demolitionDays(tasks, ['2026-12-05', '2026-12-06']), ['2026-12-03', '2026-12-04', '2026-12-07', '2026-12-10']);
  assert.deepEqual(demolitionDays([{ name: '목공', startDate: '2026-12-01', endDate: '2026-12-02' }], []), []);
  // A task without an end date is its start day.
  assert.deepEqual(demolitionDays([{ name: '철거', startDate: '2026-12-01', endDate: '' }], []), ['2026-12-01']);
});

test('formatNoticeDays: 12월 3, 4, 7일, month by month', () => {
  assert.equal(formatNoticeDays(['2026-12-03', '2026-12-04', '2026-12-07']), '12월 3, 4, 7일');
  assert.equal(formatNoticeDays(['2026-12-30', '2026-12-31', '2027-01-02']), '12월 30, 31일, 1월 2일');
  assert.equal(formatNoticeDays([]), '');
});

test('noisyDaysParts: the day numbers bold, as on the form', () => {
  assert.deepEqual(noisyDaysParts('12월 3, 4, 7일'), [
    { text: '12월 ', bold: false },
    { text: '3, 4, 7', bold: true },
    { text: '일', bold: false },
  ]);
  assert.deepEqual(noisyDaysParts('12월 30, 31일, 1월 2일'), [
    { text: '12월 ', bold: false },
    { text: '30, 31', bold: true },
    { text: '일, 1월 ', bold: false },
    { text: '2', bold: true },
    { text: '일', bold: false },
  ]);
  assert.deepEqual(noisyDaysParts('추후 안내'), [{ text: '추후 안내', bold: false }]);
});

test('normalizeNoticeTerms keeps typed text (trimmed), null when not typed', () => {
  assert.deepEqual(normalizeNoticeTerms(undefined), emptyNoticeTerms());
  assert.deepEqual(normalizeNoticeTerms({ works: ' 목공, 도배 ', noisyDays: '' }), { works: '목공, 도배', noisyDays: null });
  assert.deepEqual(normalizeNoticeTerms({ works: 3, noisyDays: '12월 3일' }), { works: null, noisyDays: '12월 3일' });
});

test('noticeFields fills the notice; typed text wins over the 공정표', () => {
  const base = { siteName: '호계동 e편한세상105동2402호', scheduleStart: '2026-12-03', scheduleEnd: '2027-01-02', tasks, holidays: ['2026-12-05', '2026-12-06'] };
  assert.deepEqual(noticeFields({ ...base, terms: emptyNoticeTerms() }), {
    unit: '105동 2402호',
    ho: '2402호',
    period: '2026년 12월 3일~27년 1월 2일',
    works: '철거,목공,전기,욕실 철거',
    noisyDays: '12월 3, 4, 7, 10일',
  });
  const typed = noticeFields({ ...base, terms: { works: '목공사,페인트,마루', noisyDays: '12월 3, 4일' } });
  assert.equal(typed.works, '목공사,페인트,마루');
  assert.equal(typed.noisyDays, '12월 3, 4일');
});
