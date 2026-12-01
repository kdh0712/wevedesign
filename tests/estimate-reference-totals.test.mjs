import test from 'node:test';
import assert from 'node:assert/strict';
import { groupTemplateLines, templateCustomerTotal } from '../app/lib/estimate-templates.ts';
import { templateDocumentTotals } from '../app/lib/estimate-document-totals.ts';
import { isUnnamedPricedLine, unnamedPricedAmount } from '../app/lib/estimate-save-safety.ts';
import { mergeDetailOneLines } from '../app/lib/estimate-detail-one-line.ts';
import { estimateWorkbook } from '../app/lib/estimate-workbook.ts';
import { toCustomerEstimateView } from '../app/lib/mobile-estimate.ts';

// A 참고사항 line (비고 starts with 참고사항) adds nothing to any amount, wherever the estimate is summed.

const line = (id, name, quantity, customerUnitPrice, executionUnitPrice, note = '', category = '타일') => ({
  id,
  space: '',
  category,
  process: category,
  name,
  spec: '',
  unit: '식',
  quantity,
  customerUnitPrice,
  executionUnitPrice,
  note,
});

const lines = [
  line('a', '벽 타일', 2, 100_000, 60_000),
  line('b', '욕조 교체', 1, 500_000, 300_000, '참고사항'),
  line('c', '바닥 타일', 1, 200_000, 120_000, '별도 협의'),
];

test('templateCustomerTotal and groupTemplateLines leave 참고사항 lines out', () => {
  assert.equal(templateCustomerTotal(lines), 400_000);
  assert.deepEqual(
    groupTemplateLines(lines).map(({ label, customerTotal, executionTotal }) => ({ label, customerTotal, executionTotal })),
    [{ label: '타일', customerTotal: 400_000, executionTotal: 240_000 }],
  );
});

test('templateDocumentTotals (the live 세부내역서 beside the editor) leaves them out too', () => {
  const totals = templateDocumentTotals([...lines, line('d', '', 1, 50_000, 0, '참고사항')], 3);
  assert.equal(totals.constructionTotal, 400_000);
  assert.equal(totals.overhead, 12_000);
  assert.equal(totals.customerTotal, 412_000);
  assert.equal(totals.executionTotal, 240_000);
  // An unnamed 참고사항 line has no amount, so it is not counted as an unnamed priced line.
  assert.equal(totals.unnamed.count, 0);
});

test('an unnamed 참고사항 line is not an unnamed priced line', () => {
  const unnamed = { name: '', quantity: 1, customerUnitPrice: 50_000, note: '참고사항' };
  assert.equal(isUnnamedPricedLine(unnamed), false);
  assert.equal(unnamedPricedAmount([unnamed, { name: '', quantity: 1, customerUnitPrice: 30_000 }]), 30_000);
});

test('세부내역서에서 한 줄로: a 참고사항 line stays its own line and out of the merged amount', () => {
  const merged = mergeDetailOneLines([
    { ...line('a', '욕실', 1, 100_000, 60_000), detailOneLine: '욕실' },
    { ...line('b', '욕실', 1, 300_000, 200_000, '참고사항'), detailOneLine: '욕실' },
    { ...line('c', '욕실', 2, 50_000, 30_000), detailOneLine: '욕실' },
  ]);
  assert.deepEqual(
    merged.map((item) => [item.id, item.quantity, item.customerUnitPrice, item.executionUnitPrice, item.note]),
    [
      ['a-one-line', 1, 200_000, 120_000, ''],
      ['b', 1, 300_000, 200_000, '참고사항'],
    ],
  );
});

test('엑셀: a 참고사항 line keeps its 단가 and says 참고사항 in the 금액 cell, which the 소계 formula skips', () => {
  const book = estimateWorkbook({
    siteTitle: '현장',
    customerName: '고객',
    dateText: '2026년 12월 1일',
    versionLabel: '초안',
    rows: [
      { type: 'group', groupIndex: 0, category: '타일' },
      { type: 'line', line: { name: '벽 타일', quantity: 2, customerUnitPrice: 100_000 } },
      { type: 'line', line: { name: '욕조 교체', quantity: 1, customerUnitPrice: 500_000, note: '참고사항' } },
      { type: 'subtotal', amount: 200_000, hasNameSubtotals: false },
      { type: 'total', amount: 200_000 },
    ],
  });
  const detail = book.sheets[1];
  const reference = detail.rows.find((row) => row[0] === '욕조 교체');
  assert.deepEqual(reference[4], { t: 'n', v: 500_000, z: '#,##0' });
  assert.equal(reference[5], '참고사항');
  // The 비고 cell drops the word the 금액 cell already shows.
  assert.equal(reference[6], '');
  const subtotal = detail.rows.find((row) => row[0] === '소계');
  assert.equal(subtotal[5].v, 200_000);
});

test('휴대폰 견적 보기: a 참고사항 line is listed as reference with no amount, outside the totals', () => {
  const view = toCustomerEstimateView({ linesJson: JSON.stringify(lines), overheadRate: 0 });
  assert.equal(view.total, 400_000);
  assert.equal(view.groups[0].subtotal, 400_000);
  const reference = view.groups[0].lines.find((item) => item.name === '욕조 교체');
  assert.equal(reference.reference, true);
  assert.equal(reference.amount, 0);
  assert.equal(reference.unitPrice, 500_000);
  assert.equal(view.groups[0].lines.find((item) => item.name === '벽 타일').reference, false);
});
