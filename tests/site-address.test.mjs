import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addressTail, fillIfOurs, pickedAddress, unitText, withUnit } from '../app/lib/site-address.ts';
import { publicPlace } from '../app/lib/live-sites.ts';
import { siteRegion } from '../app/lib/site-folders.ts';
import { customerAddressLine } from '../app/lib/contract-document.ts';

// What Kakao's address search hands back (postcode.map.kakao.com/guide), with made-up places.
const apartment = {
  roadAddress: '경기 예시시 행복로 36',
  jibunAddress: '경기 예시시 행복동 120',
  autoJibunAddress: '',
  bcode: '4199910300',
  bname: '행복동',
  buildingName: '행복마을3단지',
  buildingCode: '4199910300101200000012345',
  apartment: 'Y',
};

test('an apartment gives its road address with the 동 and the name, and the lot the register needs', () => {
  assert.deepEqual(pickedAddress(apartment), {
    address: '경기 예시시 행복로 36 (행복동, 행복마을3단지)',
    building: '행복마을3단지',
    lot: { bcode: '4199910300', mountain: false, bun: '120', ji: '0' },
  });
});

test('a house has no building name; a 리 is not put in the parentheses', () => {
  assert.equal(pickedAddress({ ...apartment, buildingName: '' }).address, '경기 예시시 행복로 36 (행복동)');
  assert.equal(pickedAddress({ ...apartment, buildingName: '' }).building, '');
  assert.equal(pickedAddress({ ...apartment, bname: '예시리', buildingName: '' }).address, '경기 예시시 행복로 36');
  assert.equal(pickedAddress({ ...apartment, bname: '예시1가', buildingName: '한빛빌딩' }).address, '경기 예시시 행복로 36 (예시1가, 한빛빌딩)');
});

test('an address without one road uses the lot address', () => {
  assert.equal(pickedAddress({ ...apartment, roadAddress: '' }).address, '경기 예시시 행복동 120 행복마을3단지');
});

test('the lot number: with a 부번, on a mountain, after 1가, and from the building code when no lot address came', () => {
  const lot = (data) => pickedAddress({ ...apartment, ...data }).lot;
  assert.deepEqual(lot({ jibunAddress: '경기 예시시 행복동 825-34' }), { bcode: '4199910300', mountain: false, bun: '825', ji: '34' });
  assert.deepEqual(lot({ jibunAddress: '경기 예시시 행복동 산 12-3' }), { bcode: '4199910300', mountain: true, bun: '12', ji: '3' });
  assert.deepEqual(lot({ jibunAddress: '서울 종로구 종로1가 24' }), { bcode: '4199910300', mountain: false, bun: '24', ji: '0' });
  assert.deepEqual(lot({ jibunAddress: '', autoJibunAddress: '경기 예시시 행복동 77' }), { bcode: '4199910300', mountain: false, bun: '77', ji: '0' });
  assert.deepEqual(lot({ jibunAddress: '', buildingCode: '4199910300208250034027240' }), { bcode: '4199910300', mountain: true, bun: '825', ji: '34' });
  assert.equal(lot({ jibunAddress: '', buildingCode: '' }), null);
  assert.equal(lot({ bcode: '' }), null);
});

test('동·호 are written the usual way however they are typed', () => {
  assert.equal(unitText('101', '1203'), '101동 1203호');
  assert.equal(unitText(' 101동 ', '1203 호'), '101동 1203호');
  assert.equal(unitText('제101동', '제1203호'), '101동 1203호');
  assert.equal(unitText('가', '2층'), '가동 2층');
  assert.equal(unitText('', 'B01'), 'B01호');
  assert.equal(unitText('101', ''), '101동');
  assert.equal(unitText(' ', ''), '');
});

test('동·호 are added after a name or an address', () => {
  assert.equal(withUnit('행복마을3단지', '101동 1203호'), '행복마을3단지 101동 1203호');
  assert.equal(withUnit('행복마을3단지', ''), '행복마을3단지');
  assert.equal(withUnit('', '101동 1203호'), '');
});

test('only an empty field, or one still holding what the form put there, is filled', () => {
  assert.equal(fillIfOurs('', '', '행복마을3단지'), '행복마을3단지');
  assert.equal(fillIfOurs('  ', '', '행복마을3단지'), '행복마을3단지');
  assert.equal(fillIfOurs('행복마을3단지', '행복마을3단지', '행복마을3단지 101동'), '행복마을3단지 101동');
  assert.equal(fillIfOurs('우리집', '행복마을3단지', '행복마을3단지 101동'), '우리집');
  // A 평수 found for the previous unit goes away with it; one that was typed stays.
  assert.equal(fillIfOurs('34', '34', ''), '');
  assert.equal(fillIfOurs('32', '34', ''), '32');
  assert.equal(fillIfOurs('32', '', ''), '32');
});

test('the homepage, the folders and the contract read the address without taking 101동 for a neighbourhood', () => {
  const address = withUnit(pickedAddress(apartment).address, '101동 1203호');
  assert.equal(address, '경기 예시시 행복로 36 (행복동, 행복마을3단지) 101동 1203호');
  assert.equal(publicPlace(address), '예시시 행복동');
  assert.equal(siteRegion(address), '예시시');
  assert.equal(customerAddressLine(address, '행복마을3단지 101동 1203호'), '예시시 행복동 행복마을3단지 101동 1203호');
  assert.equal(siteRegion('인천 남동구 예시로 1 (예시동)'), '인천');
  assert.equal(siteRegion('세종특별자치시 예시로 1'), '세종');
});

test('an address stays with its building while the words the search put there still head it', () => {
  const filled = '경기 예시시 행복로 36 (행복동, 행복마을3단지) 101동 1203호';
  assert.equal(addressTail(filled, filled), '');
  assert.equal(addressTail(`${filled} (후문)`, filled), ' (후문)');
  assert.equal(addressTail(`${filled} `, filled), ' ');
  assert.equal(addressTail(filled.replace('101동', '102동'), filled), null);
  assert.equal(addressTail('', filled), null);
  assert.equal(addressTail('경기 예시시 다른로 5', ''), null);
  // 365번 is not 36번 with something added.
  assert.equal(addressTail('경기 예시시 행복로 365', '경기 예시시 행복로 36'), null);
  assert.equal(addressTail('경기 예시시 행복로 36-2', '경기 예시시 행복로 36'), null);
  assert.equal(addressTail('경기 예시시 행복로 36, 2층', '경기 예시시 행복로 36'), ', 2층');
});
