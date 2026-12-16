import test from 'node:test';
import assert from 'node:assert/strict';
import {
  demolitionDays,
  emptyNoticeTerms,
  estimateWorkNames,
  normalizeNoticeTerms,
  noticeFields,
  noticeGapPieces,
  noticeNoiseText,
  noticePeriodText,
  noticeScopeText,
  noticeWorkName,
  noticeWorksText,
  toggleWorkPick,
} from '../app/lib/site-notice.ts';

// 공사안내문 (서류 출력 → 공사안내문): the notice for the neighbours, its yellow blanks filled from the site and its 공정표.

test('noticeGapPieces: Word puts a quarter-letter gap between Korean and a number or a Latin letter written against it', () => {
  assert.deepEqual(noticeGapPieces('공사 주소 – 래미안슈르 306동 505호'), ['공사 주소 – 래미안슈르 306', '동 505', '호']);
  assert.deepEqual(noticeGapPieces('(실공사일 총 33일간)'), ['(실공사일 총 33', '일간)']);
  assert.deepEqual(noticeGapPieces('e편한세상 2층'), ['e', '편한세상 2', '층']);
  assert.deepEqual(noticeGapPieces('12/22 ~12/24 철거 (강소음)'), ['12/22 ~12/24 철거 (강소음)']);
  assert.deepEqual(noticeGapPieces(''), ['']);
});

test('noticePeriodText: 2026/12/22 – 2027/01/23 and the days from the first to the last, both counted, as on the form', () => {
  assert.equal(noticePeriodText('2026-12-22', '2027-01-23'), '2026/12/22 – 2027/01/23 (실공사일 총 33일간)');
  assert.equal(noticePeriodText('2026-11-02', '2026-11-02'), '2026/11/02 – 2026/11/02 (실공사일 총 1일간)');
  assert.equal(noticePeriodText('2026-11-02', ''), '2026/11/02 –');
  // An end before the start has no count.
  assert.equal(noticePeriodText('2026-11-10', '2026-11-02'), '2026/11/10 – 2026/11/02');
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

test('noticeWorkName: a 견적서 공사 name without its trailing 공사', () => {
  assert.equal(noticeWorkName('철거공사'), '철거');
  assert.equal(noticeWorkName('철거 공사'), '철거');
  assert.equal(noticeWorkName(' 설비 공사 '), '설비');
  assert.equal(noticeWorkName('기타 공사'), '기타');
  // One letter left is the trade's name: 목공사 is 목공.
  assert.equal(noticeWorkName('목공사'), '목공');
  assert.equal(noticeWorkName('도배'), '도배');
  assert.equal(noticeWorkName('공사'), '공사');
  assert.equal(noticeWorkName(''), '');
});

test('estimateWorkNames: the 공사 of the 견적서 갑지 in order, each once, without 공사', () => {
  const lines = [
    { category: '철거공사', process: '철거', name: '거실 철거' },
    { category: '목공사', process: '목공', name: '천장' },
    { category: '철거공사', process: '철거', name: '욕실 철거' },
    { category: '', process: '전기', name: '조명' },
    { category: '', process: '', name: '청소' },
    // No 품명: not on the 갑지.
    { category: '도장공사', process: '도장', name: '' },
  ];
  assert.deepEqual(estimateWorkNames(lines), ['철거', '목공', '전기', '기타']);
  assert.deepEqual(estimateWorkNames([]), []);
});

test('toggleWorkPick: a click adds the 공사 at the end, a second click takes it out', () => {
  assert.deepEqual(toggleWorkPick([], '철거'), ['철거']);
  assert.deepEqual(toggleWorkPick(['철거'], '도배'), ['철거', '도배']);
  assert.deepEqual(toggleWorkPick(['철거', '도배'], '철거'), ['도배']);
});

test('noticeWorksText: the picked 공사, then what was typed, with a comma and a space', () => {
  assert.equal(noticeWorksText({ workPicks: ['철거', '목공'], workExtra: '' }), '철거, 목공');
  assert.equal(noticeWorksText({ workPicks: ['철거'], workExtra: '베란다 확장' }), '철거, 베란다 확장');
  assert.equal(noticeWorksText({ workPicks: ['철거'], workExtra: ', 베란다 확장' }), '철거, 베란다 확장');
  assert.equal(noticeWorksText({ workPicks: [], workExtra: '베란다 확장' }), '베란다 확장');
  assert.equal(noticeWorksText({ workPicks: [], workExtra: '' }), '');
});

test('demolitionDays: every day of a task named 철거, without the 공정표 holidays', () => {
  assert.deepEqual(demolitionDays(tasks, ['2026-12-05', '2026-12-06']), ['2026-12-03', '2026-12-04', '2026-12-07', '2026-12-10']);
  assert.deepEqual(demolitionDays([{ name: '목공', startDate: '2026-12-01', endDate: '2026-12-02' }], []), []);
  // A task without an end date is its start day.
  assert.deepEqual(demolitionDays([{ name: '철거', startDate: '2026-12-01', endDate: '' }], []), ['2026-12-01']);
});

test('noticeNoiseText: the first to the last 철거 day, as on the form: 12/22 ~12/24 철거 (강소음)', () => {
  assert.equal(noticeNoiseText(['2026-12-22', '2026-12-23', '2026-12-24']), '12/22 ~12/24 철거 (강소음)');
  assert.equal(noticeNoiseText(['2026-12-30', '2027-01-04']), '12/30 ~01/04 철거 (강소음)');
  assert.equal(noticeNoiseText(['2026-12-22']), '12/22 철거 (강소음)');
  assert.equal(noticeNoiseText([]), '');
});

test('noticeScopeText: 공사 범위 ends with 등, once', () => {
  assert.equal(noticeScopeText('철거, 화장실, 마루'), '철거, 화장실, 마루 등');
  assert.equal(noticeScopeText('에어컨, 탄성 코트 필름 등'), '에어컨, 탄성 코트 필름 등');
  assert.equal(noticeScopeText('  '), '');
});

test('normalizeNoticeTerms keeps the picks and typed text (trimmed), the 소음 days null when not typed', () => {
  assert.deepEqual(emptyNoticeTerms(), { workPicks: [], workExtra: '', noisyDays: null });
  assert.deepEqual(normalizeNoticeTerms(undefined), emptyNoticeTerms());
  assert.deepEqual(normalizeNoticeTerms({ workPicks: [' 철거 ', '', 3, '철거', '도배'], workExtra: ' 베란다 확장 ', noisyDays: '' }), {
    workPicks: ['철거', '도배'],
    workExtra: '베란다 확장',
    noisyDays: null,
  });
  assert.deepEqual(normalizeNoticeTerms({ workPicks: 'x', workExtra: 3, noisyDays: '12월 3일' }), { workPicks: [], workExtra: '', noisyDays: '12월 3일' });
  // Saved before the picks: the typed 공사 내용 is kept as the typed part.
  assert.deepEqual(normalizeNoticeTerms({ works: ' 목공, 도배 ', noisyDays: null }), { workPicks: [], workExtra: '목공, 도배', noisyDays: null });
});

test('noticeFields fills the notice: the site name whole, 공사 범위 from the picks (blank at first), 소음 예상일 from the 공정표 unless typed', () => {
  const base = { siteName: ' 래미안슈르 306동 505호 ', scheduleStart: '2026-12-03', scheduleEnd: '2027-01-02', tasks, holidays: ['2026-12-05', '2026-12-06'] };
  assert.deepEqual(noticeFields({ ...base, terms: emptyNoticeTerms() }), {
    address: '래미안슈르 306동 505호',
    period: '2026/12/03 – 2027/01/02 (실공사일 총 31일간)',
    works: '',
    noisyDays: '12/03 ~12/10 철거 (강소음)',
  });
  const typed = noticeFields({ ...base, terms: { workPicks: ['철거', '목공'], workExtra: '페인트', noisyDays: '12/3 철거, 12/10 욕실 철거' } });
  assert.equal(typed.works, '철거, 목공, 페인트 등');
  assert.equal(typed.noisyDays, '12/3 철거, 12/10 욕실 철거');
});

test('demolitionDays leaves out the weekend days of a 철거 that skips weekends (review finding, spec 2026-12-06)', () => {
  const skipping = [{ name: '철거', startDate: '2026-12-10', endDate: '2026-12-14', skipWeekends: true }];
  assert.deepEqual(demolitionDays(skipping, []), ['2026-12-10', '2026-12-11', '2026-12-14']);
  const counting = [{ name: '철거', startDate: '2026-12-10', endDate: '2026-12-12' }];
  assert.deepEqual(demolitionDays(counting, []), ['2026-12-10', '2026-12-11', '2026-12-12']);
});
