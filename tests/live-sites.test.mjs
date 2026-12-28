import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIVE_SITE_MAX_PHOTOS,
  buildLiveSite,
  chosenPhotos,
  liveCountText,
  livePeriodText,
  livePlaceText,
  LIVE_ROOMS,
  LIVE_WORKS,
  liveSiteProblem,
  publicKind,
  publicPlace,
  publicSize,
  photosByGroup,
  readGroupBy,
  readPhotoPicks,
  sortLiveSites,
  upcomingStartText,
} from '../app/lib/live-sites.ts';

// 홈페이지 공사 안내문: 누구나 보는 화면이라 고객 이름, 현장명, 동·호수가 절대 섞이면 안 된다.

const task = (name, startDate, endDate, more = {}) => ({ id: name, name, startDate, endDate, durationDays: 0, progress: 0, ...more });
const estimate = (tasks, more = {}) => ({ versionType: 'final', updatedAt: '2026-12-01', scheduleJson: JSON.stringify(tasks), ...more });
const site = (more = {}) => ({
  _id: 'site-1',
  title: '포일자이 김위브 고객님',
  customerName: '김위브',
  customerPhone: '010-1234-5678',
  siteType: '아파트',
  area: '32',
  address: '경기 의왕시 내손동 포일자이 101동 1203호',
  status: '시공중',
  memo: '현관 비밀번호 1234',
  ...more,
});

test('장소는 시·군과 동까지만 읽는다', () => {
  assert.equal(publicPlace('경기 의왕시 내손동 포일자이 101동 1203호'), '의왕시 내손동');
  assert.equal(publicPlace('경기도 의왕시 내손로 12 (내손동, 포일자이) 101동 1203호'), '의왕시 내손동');
  assert.equal(publicPlace('안양시 동안구 평촌동 32-1 상가동 2층'), '안양시 평촌동');
  assert.equal(publicPlace('안양시 동안구 평촌대로 100 상가동 201호'), '안양시 동안구');
  assert.equal(publicPlace('군포시 산본2동 세종아파트 5단지'), '군포시 산본2동');
  assert.equal(publicPlace('서울 강남구 역삼동 1'), '서울 역삼동');
  assert.equal(publicPlace('서울특별시 강남구 테헤란로 1'), '서울 강남구');
  assert.equal(publicPlace('수원특례시 영통구 매탄동'), '수원시 매탄동');
  assert.equal(publicPlace('16006 경기 의왕시 오전동 1'), '의왕시 오전동');
  assert.equal(publicPlace('양평군 서종면 문호리 1'), '양평군 서종면');
});

test('건물 동은 동네 이름으로 읽지 않는다', () => {
  assert.equal(publicPlace('의왕시 가동 201호'), '의왕시');
  assert.equal(publicPlace('의왕시 101동 1203호'), '의왕시');
  assert.equal(publicPlace('의왕시 내손로 12 (포일자이 101동)'), '의왕시');
  assert.equal(publicPlace('의왕시 내손로 12 (나동)'), '의왕시');
  assert.equal(publicPlace('의왕시 내손로 12 (내손동'), '의왕시 내손동');
});

test('시·군이 없는 주소는 빈칸이고 안내문이 나오지 않는다', () => {
  for (const address of ['', undefined, '내손동 포일자이', '포일자이 101동', 12]) {
    assert.equal(publicPlace(address), '');
    assert.equal(buildLiveSite(site({ address }), [], '2026-12-28'), null);
  }
  assert.match(liveSiteProblem(site({ address: '포일자이' })), /주소/);
});

test('종류와 평수는 정해진 말만 내보낸다', () => {
  assert.equal(publicKind('아파트'), '아파트');
  assert.equal(publicKind('김위브 댁'), '');
  assert.equal(publicKind('기타'), '');
  assert.equal(publicSize('32'), '32평');
  assert.equal(publicSize('32.5'), '32평');
  assert.equal(publicSize('32평'), '32평');
  assert.equal(publicSize('0'), '');
  assert.equal(publicSize('101동 1203호'), '');
});

test('안내문에는 고객 정보와 현장명이 들어가지 않는다', () => {
  const live = buildLiveSite(site(), [estimate([task('김위브 고객 이사', '2026-12-20', '2027-01-10'), task('타일공사', '2026-12-26', '2026-12-30')])], '2026-12-28');
  assert.deepEqual(live, {
    state: 'working',
    place: '의왕시 내손동',
    kind: '아파트',
    size: '32평',
    startDate: '2026-12-20',
    endDate: '2027-01-10',
    startsInDays: null,
  });
  assert.doesNotMatch(JSON.stringify(live), /타일|김위브|자이|101|1203|010|비밀번호|site-1/);
});

test('공정표가 없거나 깨져 있으면 기간을 비워 둔다', () => {
  assert.equal(buildLiveSite(site(), [], '2026-12-28').startDate, '');
  assert.equal(buildLiveSite(site(), [{ scheduleJson: '깨진 값' }], '2026-12-28').startDate, '');
});

test('계약 현장은 시작까지 남은 날을 센다', () => {
  const estimates = [estimate([task('철거', '2027-01-11', '2027-01-13')])];
  const upcoming = buildLiveSite(site({ status: '계약' }), estimates, '2026-12-28');
  assert.equal(upcoming.state, 'upcoming');
  assert.equal(upcoming.startsInDays, 14);
  assert.equal(buildLiveSite(site({ status: '계약' }), estimates, '2027-01-11').startsInDays, null);
  assert.equal(buildLiveSite(site({ status: '계약' }), [], '2026-12-28').startsInDays, null);
});

test('다른 상태와 휴지통 현장은 켜져 있어도 나오지 않는다', () => {
  for (const status of ['상담완료', '견적', '실측 예정', '', undefined]) {
    assert.equal(buildLiveSite(site({ status }), [], '2026-12-28'), null);
    assert.notEqual(liveSiteProblem(site({ status })), '');
  }
  assert.equal(buildLiveSite(site({ deletedAt: '2026-12-01' }), [], '2026-12-28'), null);
  assert.equal(buildLiveSite(null, [], '2026-12-28'), null);
  assert.equal(liveSiteProblem(site()), '');
});

test('시공 중, 계약 완료, 완공 순서로 놓는다', () => {
  const row = (state, startDate, endDate = '', photos = []) => ({ state, startDate, endDate, photos });
  const sorted = sortLiveSites([row('done', '', '2026-11-01'), row('upcoming', ''), row('upcoming', '2027-02-01'), row('working', '2026-12-08'), row('upcoming', '2027-01-11'), row('done', '', '2026-12-20'), row('working', '2026-12-22')]);
  assert.deepEqual(
    sorted.map((item) => `${item.state} ${item.startDate || item.endDate}`.trim()),
    ['working 2026-12-22', 'working 2026-12-08', 'upcoming 2027-01-11', 'upcoming 2027-02-01', 'upcoming', 'done 2026-12-20', 'done 2026-11-01'],
  );
  // 사진이 있는 현장이 같은 상태 안에서 먼저 나온다.
  const withPhotos = sortLiveSites([row('upcoming', '2027-01-11', '', ['c']), row('working', '2026-12-22'), row('working', '2026-12-01', '', ['a']), row('working', '2026-12-08', '', ['b'])]);
  assert.deepEqual(withPhotos.map((item) => item.startDate), ['2026-12-08', '2026-12-01', '2026-12-22', '2027-01-11']);
});

test('고른 사진은 모양이 맞는 것만, 한 번씩, 정해진 수까지 읽는다', () => {
  const pick = (photoId, updateId = 'progress-1') => ({ updateId, photoId, room: '', work: '' });
  assert.deepEqual(readPhotoPicks([pick('a'), pick('a'), pick(''), null, 'x', { photoId: 'b' }, pick('../c'), { ...pick('d'), url: 'https://x' }]), [pick('a'), pick('d')]);
  assert.deepEqual(readPhotoPicks([{ ...pick('a'), room: ' 거실 ' }, { ...pick('b'), room: '홍길동 씨 방' }, { updateId: 'u', photoId: 'c' }]).map((item) => item.room), ['거실', '', '']);
  assert.deepEqual(readPhotoPicks([{ ...pick('a'), room: '안방', work: '도배' }, { ...pick('b'), work: '안방' }]).map((item) => [item.room, item.work]), [['안방', '도배'], ['', '']]);
  assert.deepEqual(['work', 'room', undefined, '홍길동'].map(readGroupBy), ['work', 'room', 'room', 'room']);
  assert.deepEqual(readPhotoPicks('아님'), []);
  assert.equal(readPhotoPicks(Array.from({ length: 30 }, (_, index) => pick(`p${index}`))).length, LIVE_SITE_MAX_PHOTOS);
});

test('고른 사진은 그 현장의 기록에 아직 있는 것만, 최근 날짜부터 나온다', () => {
  const photo = (id) => ({ id, pathname: `progress/${id}.jpg`, width: 1600, height: 1200 });
  const updates = [
    { _id: 'u1', siteId: 'site-1', reportDate: '2026-12-20', photos: [photo('a'), photo('b')] },
    { _id: 'u2', siteId: 'site-1', reportDate: '2026-12-27', photos: [photo('c')] },
    { _id: 'u3', siteId: 'other', reportDate: '2026-12-28', photos: [photo('d')] },
    null,
  ];
  const picks = [{ updateId: 'u1', photoId: 'a', room: '현관', work: '타일' }, { updateId: 'u2', photoId: 'c' }, { updateId: 'u3', photoId: 'd' }, { updateId: 'u1', photoId: 'gone' }];
  assert.deepEqual(chosenPhotos('site-1', { groupBy: 'room', photos: picks }, updates).map((item) => [item.id, item.group]), [['c', ''], ['a', '현관']]);
  assert.deepEqual(chosenPhotos('site-1', { groupBy: 'work', photos: picks }, updates).map((item) => [item.id, item.group]), [['c', ''], ['a', '타일']]);
  assert.deepEqual(chosenPhotos('site-1', { groupBy: 'room', photos: [] }, updates), []);
});

test('홈페이지 문구', () => {
  const upcoming = (startDate) => ({ state: 'upcoming', startDate, startsInDays: 5 });
  assert.equal(livePlaceText({ place: '의왕시 내손동', kind: '아파트' }), '의왕시 내손동 아파트');
  assert.equal(livePlaceText({ place: '의왕시', kind: '' }), '의왕시');
  assert.equal(livePeriodText({ startDate: '2026-12-08', endDate: '2027-01-15' }), '12월 8일 ~ 1월 15일');
  assert.equal(livePeriodText({ startDate: '', endDate: '' }), '');
  assert.equal(liveCountText([{ state: 'working' }, { state: 'working' }, { state: 'done' }]), '시공 중 2곳, 완공 1곳');
  assert.equal(upcomingStartText([upcoming('2027-01-11'), upcoming('2027-01-25')]), '1월에 시작합니다');
  assert.equal(upcomingStartText([upcoming('2027-02-01'), upcoming('2027-01-25')]), '1월부터 시작합니다');
  assert.equal(upcomingStartText([{ state: 'upcoming', startDate: '', startsInDays: null }]), '곧 시작합니다');
});

test('사진은 위치별은 현관부터, 공사별은 철거부터 묶고 고르지 않은 사진은 맨 뒤 기타로 간다', () => {
  const photo = (id, group) => ({ id, group });
  const names = (photos) => photosByGroup(photos).map((group) => [group.name, group.photos.map((item) => item.id).join('')]);
  assert.deepEqual(names([photo('a', '화장실'), photo('b', ''), photo('c', '현관'), photo('d', '화장실'), photo('e', '거실')]), [['현관', 'c'], ['거실', 'e'], ['화장실', 'ad'], ['기타', 'b']]);
  assert.deepEqual(names([photo('a', '도배'), photo('b', '목공'), photo('c', '철거')]), [['철거', 'c'], ['목공', 'b'], ['도배', 'a']]);
  assert.deepEqual(names([photo('a', ''), photo('b', undefined)]), [['', 'ab']]);
  assert.deepEqual(names([]), []);
  const words = [...LIVE_ROOMS, ...LIVE_WORKS, '기타'];
  assert.equal(new Set(words).size, words.length);
});
