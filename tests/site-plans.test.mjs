import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PLANS_PER_SITE,
  PLAN_IMAGE_SIZES,
  cleanPlanName,
  isPlanId,
  isPlanPhotoPathname,
  landSearchText,
  naverImageUrl,
  naverLandUrl,
  newPlanRecord,
  parsePlanDelete,
  pickPlanFile,
  planSearchText,
  planSummary,
  shrinkPlan,
  toSitePlan,
} from '../app/lib/site-plans.ts';
import { addSitePlan, removeSitePlan } from '../app/api/manager/_site-plans-core.ts';
import { createProgressPhotoStore } from '../app/api/manager/_progress-photos.ts';

const search = (site) => planSearchText({ title: '', address: '', area: '', customerName: '', ...site });

test('the search words are the neighbourhood, the building, the 평수 and 평면도', () => {
  assert.equal(search({ address: '가나시 행복로 12 (다라동, 한빛아파트) 105동 1201호', area: '32' }), '다라동 한빛아파트 32평 평면도');
  assert.equal(search({ address: '가나시 다라동 12-3 한빛아파트 105동', area: '32' }), '다라동 한빛아파트 32평 평면도');
  assert.equal(search({ address: '경기도 가나시 마바구 다라동 산 12-3 한빛마을 3단지 105동 1201호', area: '25.7' }), '다라동 한빛마을 3단지 25평 평면도');
  assert.equal(search({ address: '가나시 다라동 동백 105동 1901호' }), '다라동 동백 평면도');
  assert.equal(search({ address: '가나시 행복로12번길 5 한빛아파트 101-1201', area: '32' }), '한빛아파트 32평 평면도');
  assert.equal(search({ address: '가나시 행복로 12번길 5 새봄상가 지하1층', area: '15' }), '새봄상가 15평 평면도');
});

test('without a building in the address the words come from the site title', () => {
  assert.equal(search({ address: '가나시 행복로 12 3층', title: '새봄상가 리모델링', area: '20' }), '새봄상가 20평 평면도');
  assert.equal(search({ title: '다라동 동백 105동 1901호' }), '다라동 동백 평면도');
  // The 평수 written in the title is used when the site has none.
  assert.equal(search({ title: '한빛아파트 32평 리모델링' }), '한빛아파트 32평 평면도');
  assert.equal(search({ title: '한빛아파트 32평 리모델링', area: '34' }), '한빛아파트 34평 평면도');
  assert.equal(search({ address: '가나시 다라동 12-3' }), '');
  assert.equal(search({}), '');
});

test('the customer never goes into the search words', () => {
  assert.equal(search({ title: '홍길동 고객님 한빛아파트 32평', customerName: '홍길동' }), '한빛아파트 32평 평면도');
  assert.equal(search({ title: '홍길동님 한빛아파트', customerName: '홍길동' }), '한빛아파트 평면도');
  // Even when the site is not linked to a customer with that name.
  assert.equal(search({ title: '홍길동 고객님 한빛아파트' }), '한빛아파트 평면도');
  assert.equal(search({ title: '홍길동님댁 한빛아파트' }), '한빛아파트 평면도');
  assert.equal(search({ title: '홍길동 고객님댁' }), '');
  assert.equal(search({ title: '한빛아파트 010-0000-2201 105동 1201호' }), '한빛아파트 평면도');
  assert.equal(search({ address: '가나시 다라동 12-3 한빛아파트 105동 홍길동', customerName: '홍길동' }), '다라동 한빛아파트 평면도');
  assert.equal(search({ address: '가나시 행복로 12 (다라동, 한빛아파트) 105동 (홍길동 고객)', customerName: '홍길동', area: '32' }), '다라동 한빛아파트 32평 평면도');
});

test('the 동·호 and what is noted after them never go into the search words', () => {
  assert.equal(search({ address: '가나시 다라동 12-3 한빛아파트 105동 1201호 현관 비번 1234*' }), '다라동 한빛아파트 평면도');
  assert.equal(search({ address: '가나시 다라동 한빛아파트105동 1201호', area: '32' }), '다라동 한빛아파트 32평 평면도');
  assert.equal(search({ title: '한빛아파트105동1201호 32평형 리모델링' }), '한빛아파트 32평 평면도');
  assert.equal(search({ address: '가나시 다라동 12-3 한빛빌라 가동 201호' }), '다라동 한빛빌라 평면도');
  assert.equal(search({ address: '가나시 다라동 12-3 한빛빌라 비동 열쇠는 옆집' }), '다라동 한빛빌라 평면도');
  // 다라1동 and 다라10동 are neighbourhoods.
  assert.equal(search({ address: '가나시 다라1동 한빛아파트 101동' }), '다라1동 한빛아파트 평면도');
  assert.equal(search({ address: '가나시 다라10동 12-3 한빛아파트 101동' }), '다라10동 한빛아파트 평면도');
  assert.equal(search({ address: '(가나시) 다라동 한빛아파트' }), '다라동 한빛아파트 평면도');
});

test('Naver opens with the words, and 부동산 gets the name alone', () => {
  const image = new URL(naverImageUrl('다라동 한빛아파트 32평 평면도'));
  assert.equal(image.origin + image.pathname, 'https://search.naver.com/search.naver');
  assert.equal(image.searchParams.get('where'), 'image');
  assert.equal(image.searchParams.get('query'), '다라동 한빛아파트 32평 평면도');
  assert.equal(landSearchText('다라동 한빛아파트 32평 평면도'), '다라동 한빛아파트');
  assert.equal(landSearchText('한빛아파트 84A 32평형 도면'), '한빛아파트');
  assert.equal(landSearchText('한빛마을 3단지 84㎡ 평면도'), '한빛마을 3단지');
  assert.equal(landSearchText('평면도'), '평면도');
  const land = new URL(naverLandUrl('다라동 한빛아파트 32평 평면도'));
  assert.equal(land.hostname, 'fin.land.naver.com');
  assert.equal(land.searchParams.get('q'), '다라동 한빛아파트');
});

test('a plan name is one short line, 도면 when blank', () => {
  assert.equal(cleanPlanName('  84A   타입 '), '84A 타입');
  assert.equal(cleanPlanName('1층\n2층'), '1층 2층');
  assert.equal(cleanPlanName('   '), '도면');
  assert.equal(cleanPlanName(undefined), '도면');
  assert.equal(cleanPlanName('가'.repeat(60)).length, 40);
});

const file = (type, name = 'a') => ({ type, name });

test('the picture is taken from what was pasted, dropped or picked', () => {
  const png = file('image/png', 'image.png');
  assert.deepEqual(pickPlanFile([png]), { file: png });
  assert.deepEqual(pickPlanFile([file('text/html'), png]), { file: png });
  assert.equal(pickPlanFile([]), null);
  assert.match(pickPlanFile([file('application/pdf', '도면.pdf')]).error, /PDF.*캡처/);
  assert.match(pickPlanFile([file('application/zip')]).error, /그림 파일/);
});

test('a plan keeps small writing readable and still fits one request', async () => {
  const asked = [];
  const resize = (sizes) => async (_file, edge, quality) => {
    asked.push([edge, quality]);
    return { blob: { size: sizes.shift() }, width: edge, height: 100 };
  };
  const small = await shrinkPlan(file('image/png'), resize([900_000]));
  assert.equal(small.width, 2400);
  assert.equal(asked.length, 1);
  asked.length = 0;
  const big = await shrinkPlan(file('image/png'), resize([5_000_000, 1_200_000]));
  assert.equal(big.width, 1600);
  assert.deepEqual(asked.map(([edge]) => edge), PLAN_IMAGE_SIZES.map((size) => size.edge));
});

const author = { loginId: 'staff@example.com', name: '김위브' };
const photo = { id: 'a'.repeat(16), pathname: `plans/${'b'.repeat(24)}.jpg`, width: 2400, height: 1800 };
const ID = `pl-${'c'.repeat(24)}`;
const stored = { ...newPlanRecord({ id: ID, siteId: 'site-1', name: '84A 타입', photo }, author, '2026-12-31T03:00:00.000Z') };

test('a stored plan reads back without the login id, and a broken one is dropped', () => {
  assert.equal(stored._id, ID);
  assert.equal(stored.createdBy, 'staff@example.com');
  const plan = toSitePlan(stored);
  assert.deepEqual(plan, { id: ID, siteId: 'site-1', name: '84A 타입', photo, createdAt: '2026-12-31T03:00:00.000Z', createdByName: '김위브' });
  assert.equal(toSitePlan({ ...stored, photo: { ...photo, pathname: `receipts/${'b'.repeat(24)}.jpg` } }), null);
  assert.equal(toSitePlan({ ...stored, photo: null }), null);
  assert.equal(toSitePlan({ ...stored, _id: 'x' }), null);
  assert.equal(toSitePlan(null), null);
});

test('ids, pathnames and the delete request are checked', () => {
  assert.equal(isPlanId(ID), true);
  assert.equal(isPlanId('rc-' + 'c'.repeat(24)), false);
  assert.equal(isPlanPhotoPathname(photo.pathname), true);
  assert.equal(isPlanPhotoPathname('plans/../progress/x.jpg'), false);
  assert.deepEqual(parsePlanDelete({ action: 'delete', id: ID }), { ok: true, id: ID });
  assert.equal(parsePlanDelete({ action: 'delete', id: '../x' }).ok, false);
  assert.equal(parsePlanDelete({ action: 'other', id: ID }).ok, false);
  assert.equal(parsePlanDelete(null).ok, false);
});

test('the line in the SITE box names the newest plan and counts the rest', () => {
  const view = { ...toSitePlan(stored), photo: { id: photo.id, url: 'https://x', width: 1, height: 1 } };
  assert.equal(planSummary([view]), '84A 타입 · 2026.12.31 김위브');
  // 15:30 UTC is already the next day in Seoul.
  assert.equal(planSummary([{ ...view, createdAt: '2026-12-30T15:30:00.000Z' }]), '84A 타입 · 2026.12.31 김위브');
  assert.equal(planSummary([view, view, view]), '84A 타입 외 2장');
  assert.equal(planSummary([{ ...view, createdAt: 'x', createdByName: '' }]), '84A 타입');
  assert.equal(planSummary([]), '');
});

// The server's part, on fakes.
function fakes({ live = true, count = 0, failUpload = false, failCreate = false, failDelete = false } = {}) {
  const calls = [];
  return {
    calls,
    deps: {
      isLiveSite: async () => live,
      countPlans: async () => count,
      upload: async () => {
        calls.push('upload');
        if (failUpload) throw new Error('storage');
        return { id: photo.id, pathname: photo.pathname };
      },
      createRecord: async (input) => {
        calls.push('create');
        if (failCreate) throw new Error('firestore');
        return newPlanRecord({ id: input.id, siteId: input.siteId, name: input.name, photo: input.photo }, author, '2026-12-31T03:00:00.000Z');
      },
      deleteRecord: async () => {
        calls.push('deleteRecord');
        if (failDelete) throw new Error('firestore');
      },
      deletePhoto: async (pathname) => {
        calls.push(`deletePhoto ${pathname}`);
      },
      newId: () => ID,
    },
  };
}
const input = { siteId: 'site-1', name: '84A 타입', width: 2400, height: 1800 };

test('a plan is stored after its picture', async () => {
  const { deps, calls } = fakes();
  const result = await addSitePlan(input, deps);
  assert.equal(result.ok, true);
  assert.equal(result.plan.photo.pathname, photo.pathname);
  assert.equal(result.plan.photo.width, 2400);
  assert.deepEqual(calls, ['upload', 'create']);
});

test('nothing is uploaded for a site in the 휴지통 or one that is full', async () => {
  const trashed = fakes({ live: false });
  assert.deepEqual([(await addSitePlan(input, trashed.deps)).status, trashed.calls], [404, []]);
  const full = fakes({ count: MAX_PLANS_PER_SITE });
  const refused = await addSitePlan(input, full.deps);
  assert.equal(refused.status, 409);
  assert.match(refused.error, /10장/);
  assert.deepEqual(full.calls, []);
});

test('a plan that cannot be recorded takes its picture back', async () => {
  const { deps, calls } = fakes({ failCreate: true });
  await assert.rejects(addSitePlan(input, deps), /firestore/);
  assert.deepEqual(calls, ['upload', 'create', 'deleteRecord', `deletePhoto ${photo.pathname}`]);
  // The record may have been written before the answer was lost: its picture then stays.
  const unsure = fakes({ failCreate: true, failDelete: true });
  await assert.rejects(addSitePlan(input, unsure.deps), /firestore/);
  assert.deepEqual(unsure.calls, ['upload', 'create', 'deleteRecord']);
});

test('deleting a plan removes the record and names its picture', async () => {
  const gone = [];
  const deps = { getRecord: async () => stored, deleteRecord: async (id) => void gone.push(id) };
  assert.deepEqual(await removeSitePlan(ID, deps), { ok: true, pathnames: [photo.pathname] });
  assert.deepEqual(gone, [ID]);
  // Deleted by someone else a moment ago: what was asked for is already true.
  assert.deepEqual(await removeSitePlan(ID, { ...deps, getRecord: async () => null }), { ok: true, pathnames: [] });
});

test('plan pictures live under plans/ and the store touches nothing else', async () => {
  const deleted = [];
  const saved = [];
  const bucket = { file: (name) => ({ save: async () => void saved.push(name), delete: async () => void deleted.push(name) }) };
  const store = createProgressPhotoStore({ bucket: () => bucket, folder: 'plans', log: () => {} });
  const uploaded = await store.upload(Buffer.from('x'), 'image/jpeg');
  assert.equal(isPlanPhotoPathname(uploaded.pathname), true);
  assert.deepEqual(saved, [uploaded.pathname]);
  await store.remove([uploaded.pathname, `progress/${'a'.repeat(24)}.jpg`, `receipts/${'a'.repeat(24)}.jpg`]);
  assert.deepEqual(deleted, [uploaded.pathname]);
});
