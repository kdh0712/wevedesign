import test from 'node:test';
import assert from 'node:assert/strict';
import { batchDocumentName, printFileTitle, printSiteName } from '../app/lib/print-file-name.ts';

test('a printed document is saved as 현장이름_서류명', () => {
  assert.equal(printFileTitle('호계동 e편한세상', '계약서'), '호계동 e편한세상_계약서');
  assert.equal(printFileTitle('  한빛아파트 32평 리모델링 ', '세부내역서'), '한빛아파트 32평 리모델링_세부내역서');
});

test('characters a file name cannot hold are dropped, and spaces are tidied', () => {
  assert.equal(printFileTitle('A/B동 101호: "주방"', '발주서 - 싱크대*상판?'), 'A B동 101호 주방_발주서 - 싱크대 상판');
  assert.equal(printFileTitle('a\\b|c<d>e', '계약서'), 'a b c d e_계약서');
  assert.equal(printFileTitle('줄\n바꿈\t현장', '계약서'), '줄 바꿈 현장_계약서');
});

test('without a site name the document name alone is used', () => {
  assert.equal(printFileTitle('', '계약서'), '계약서');
  assert.equal(printFileTitle('  /// ', '견적 갑지'), '견적 갑지');
});

test('a very long site name is cut so the file name stays short', () => {
  const title = printFileTitle('가'.repeat(120), '계약서');
  assert.ok(title.endsWith('_계약서'));
  assert.ok(title.length <= 84, String(title.length));
});

test('the site name is the site title, else its address, else the customer', () => {
  assert.equal(printSiteName({ title: '호계동 e편한세상', address: '안양시 동안구', customerName: '김고객' }), '호계동 e편한세상');
  assert.equal(printSiteName({ title: ' ', address: '안양시 동안구', customerName: '김고객' }), '안양시 동안구');
  assert.equal(printSiteName({ customerName: '김고객' }), '김고객');
  assert.equal(printSiteName(undefined), '');
});

test('several documents printed together are named after them', () => {
  assert.equal(batchDocumentName(['계약서']), '계약서');
  assert.equal(batchDocumentName(['견적 표지', '견적 갑지', '세부내역서']), '견적 표지·견적 갑지·세부내역서');
  assert.equal(batchDocumentName(['견적 표지', '견적 갑지', '세부내역서', '계약서', '추가 사항']), '견적 표지·견적 갑지 외 3건');
  assert.equal(batchDocumentName([]), '서류');
});
