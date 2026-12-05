import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_SMS_SENDERS, normalizeSenderPhone, parseSmsSenderList, resolveSmsSender, smsSenderOptions } from '../app/lib/sms-senders.ts';

// 문자 보내는 번호 (spec docs/superpowers/specs/2026-12-05-schedule-sms-share-design.md, "Sender per vendor").

const ids = () => {
  let n = 0;
  return () => `id${++n}`;
};

test('normalizeSenderPhone takes a mobile or a landline and gives digits', () => {
  assert.equal(normalizeSenderPhone('010-1234-5678'), '01012345678');
  assert.equal(normalizeSenderPhone('031-381-0489'), '0313810489');
  assert.equal(normalizeSenderPhone('02-511-4560'), '025114560');
  assert.equal(normalizeSenderPhone('1588-0000'), null);
  assert.equal(normalizeSenderPhone('abc'), null);
});

test('parseSmsSenderList trims, keeps given ids and makes ids for new entries', () => {
  assert.deepEqual(
    parseSmsSenderList([{ id: 'keep', label: ' 대표 ', phone: '010-1111-2222' }, { label: '김실장', phone: '01033334444' }], ids()),
    { ok: true, senders: [{ id: 'keep', label: '대표', phone: '01011112222' }, { id: 'id1', label: '김실장', phone: '01033334444' }] },
  );
});

test('parseSmsSenderList refuses what cannot be a sender', () => {
  const refused = (value) => assert.equal(parseSmsSenderList(value, ids()).ok, false, JSON.stringify(value));
  refused(null);
  refused([{ label: '', phone: '01011112222' }]);
  refused([{ label: '가'.repeat(21), phone: '01011112222' }]);
  refused([{ label: '대표', phone: '1234' }]);
  refused([{ label: '대표', phone: '01011112222' }, { label: '실장', phone: '010-1111-2222' }]);
  refused([{ id: 'same', label: '대표', phone: '01011112222' }, { id: 'same', label: '실장', phone: '01033334444' }]);
  refused(Array.from({ length: MAX_SMS_SENDERS + 1 }, (_, index) => ({ label: `직원${index}`, phone: `0101111${String(index).padStart(4, '0')}` })));
});

const senders = [
  { id: 'a', label: '대표', phone: '01011112222' },
  { id: 'b', label: '김실장', phone: '01033334444' },
];

test('resolveSmsSender uses the vendor’s number from the list, else the default', () => {
  assert.deepEqual(resolveSmsSender('b', senders), { id: 'b', label: '김실장', phone: '01033334444' });
  assert.equal(resolveSmsSender('', senders), null);
  assert.equal(resolveSmsSender('gone', senders), null);
  assert.equal(resolveSmsSender(undefined, senders), null);
});

test('smsSenderOptions starts with the default and labels each number', () => {
  const masked = [
    { id: 'a', label: '대표', masked: '010-****-2222' },
    { id: 'b', label: '김실장', masked: '010-****-4444' },
  ];
  assert.deepEqual(smsSenderOptions(masked, '010-****-9999'), [
    { value: '', label: '기본 번호 (010-****-9999)' },
    { value: 'a', label: '대표 (010-****-2222)' },
    { value: 'b', label: '김실장 (010-****-4444)' },
  ]);
  assert.deepEqual(smsSenderOptions([], ''), [{ value: '', label: '기본 번호' }]);
});
