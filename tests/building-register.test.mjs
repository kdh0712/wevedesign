import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lookupBuildingArea, parseUnitRequest, readRegister, registerUrl, unitArea } from '../app/api/manager/_building-register.ts';

const lot = { bcode: '4199910300', mountain: false, bun: '120', ji: '0' };
const request = { lot, dong: '101', ho: '1203' };

// One 전유공용면적 row, with the field names of the register.
const row = (over = {}) => ({
  mgmBldrgstPk: 'unit-1', dongNm: '101동', hoNm: '1203', bldNm: '행복마을3단지', flrGbCdNm: '지상', flrNoNm: '12층',
  exposPubuseGbCd: '1', mainAtchGbCd: '0', etcPurps: '아파트', area: 84.97, ...over,
});
const home = (over = {}) => [
  row(over),
  row({ exposPubuseGbCd: '2', etcPurps: '계단실, 승강기', area: 21.4, ...over }),
  row({ exposPubuseGbCd: '2', etcPurps: '벽체', area: '6.03', ...over }),
  row({ exposPubuseGbCd: '2', etcPurps: '지하층 계단실', flrGbCdNm: '지하', area: 3.1, ...over }),
  row({ exposPubuseGbCd: '2', etcPurps: '지하주차장', flrGbCdNm: '지하', area: 40.2, ...over }),
  row({ exposPubuseGbCd: '2', mainAtchGbCd: '1', etcPurps: '경비실', area: 0.4, ...over }),
  row({ exposPubuseGbCd: '2', etcPurps: '관리사무소', area: 1.2, ...over }),
];
const answer = (items, total = items.length) => ({
  response: { header: { resultCode: '00', resultMsg: 'NORMAL SERVICE' }, body: { items: items.length ? { item: items } : '', numOfRows: 100, pageNo: 1, totalCount: total } },
});
const reply = (data, status = 200) => new Response(typeof data === 'string' ? data : JSON.stringify(data), { status });

test('공급 is 전용 and the shared area above ground; parking, basements and offices are left out', () => {
  assert.deepEqual(unitArea(home()), { privateArea: 84.97, supplyArea: 112.4, pyeong: 34 });
});

test('no 평수 when the shares make no sense: 전용 alone is given', () => {
  assert.deepEqual(unitArea([row()]), { privateArea: 84.97, supplyArea: null, pyeong: null });
  assert.deepEqual(unitArea([row(), row({ exposPubuseGbCd: '2', etcPurps: '계단실', area: 900 })]), { privateArea: 84.97, supplyArea: null, pyeong: null });
  assert.equal(unitArea([row({ exposPubuseGbCd: '2', etcPurps: '계단실', area: 20 })]), null);
  assert.equal(unitArea([]), null);
});

test('the request: the code split in two, 번지 in four digits, 산, and a key pasted in either form', () => {
  const url = new URL(registerUrl('ab+c/d==', { ...lot, mountain: true, ji: '34' }, { dong: '101동', ho: '1203호' }));
  assert.equal(url.origin + url.pathname, 'https://apis.data.go.kr/1613000/BldRgstHubService/getBrExposPubuseAreaInfo');
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    serviceKey: 'ab+c/d==', sigunguCd: '41999', bjdongCd: '10300', platGbCd: '1', bun: '0120', ji: '0034', dongNm: '101동', hoNm: '1203호', numOfRows: '100', pageNo: '1', _type: 'json',
  });
  assert.equal(new URL(registerUrl('ab%2Bc%2Fd%3D%3D', lot, { ho: '1' })).searchParams.get('serviceKey'), 'ab+c/d==');
  assert.equal(new URL(registerUrl('k', lot, { ho: '1' })).searchParams.has('dongNm'), false);
});

test('reads one row, many rows, none, and the ways the service refuses', () => {
  assert.equal(readRegister(200, JSON.stringify(answer(home()))).rows.length, 7);
  const single = answer([row()]);
  single.response.body.items.item = row();
  assert.equal(readRegister(200, JSON.stringify(single)).rows.length, 1);
  assert.deepEqual(readRegister(200, JSON.stringify(answer([]))), { ok: true, rows: [], total: 0 });
  assert.deepEqual(readRegister(200, JSON.stringify({ response: { header: { resultCode: '03', resultMsg: 'NODATA_ERROR' } } })), { ok: true, rows: [], total: 0 });
  const xml = (text) => `<OpenAPI_ServiceResponse><cmmMsgHeader><returnAuthMsg>${text}</returnAuthMsg></cmmMsgHeader></OpenAPI_ServiceResponse>`;
  assert.equal(readRegister(200, xml('SERVICE_KEY_IS_NOT_REGISTERED_ERROR')).reason, 'key');
  assert.equal(readRegister(401, 'Unauthorized').reason, 'key');
  assert.equal(readRegister(403, 'Forbidden').reason, 'key');
  assert.equal(readRegister(200, xml('LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR')).reason, 'limit');
  assert.equal(readRegister(429, '').reason, 'limit');
  assert.equal(readRegister(200, xml('HTTP_ERROR')).reason, 'down');
  assert.equal(readRegister(500, 'Unexpected errors').reason, 'down');
  assert.equal(readRegister(200, JSON.stringify({ response: { header: { resultCode: '99' } } })).reason, 'down');
});

// Answers as a register would that keeps rows under exactly these names.
const register = (rows, seen = []) => async (input) => {
  const query = new URL(input).searchParams;
  seen.push([query.get('dongNm'), query.get('hoNm')]);
  return reply(answer(rows.filter((item) => (query.get('dongNm') === null || item.dongNm === query.get('dongNm')) && item.hoNm === query.get('hoNm'))));
};

test('finds the home whichever way its 동 and 호 are written', async () => {
  for (const names of [{ dongNm: '101', hoNm: '1203' }, { dongNm: '101동', hoNm: '1203호' }, { dongNm: '101', hoNm: '1203호' }, { dongNm: '101동', hoNm: '1203' }]) {
    assert.deepEqual(await lookupBuildingArea('k', request, register(home(names))), { ok: true, found: true, privateArea: 84.97, supplyArea: 112.4, pyeong: 34 }, JSON.stringify(names));
  }
  // Typed with its words, the same questions are asked.
  assert.equal((await lookupBuildingArea('k', { ...request, dong: '제101동', ho: '1203호' }, register(home()))).found, true);
});

test('a 동 written another way is found by the 호, in the 동 or in the building name', async () => {
  const other = home({ dongNm: '제102동', mgmBldrgstPk: 'unit-2', area: 10 });
  assert.equal((await lookupBuildingArea('k', request, register([...home({ dongNm: '제101동' }), ...other]))).pyeong, 34);
  assert.equal((await lookupBuildingArea('k', request, register([...home({ dongNm: '', bldNm: '행복마을3단지 제101동' }), ...other]))).pyeong, 34);
});

test('a building without 동 is found by the 호 alone; a home that could be another is not guessed', async () => {
  assert.equal((await lookupBuildingArea('k', { ...request, dong: '' }, register(home({ dongNm: '' })))).pyeong, 34);
  assert.equal((await lookupBuildingArea('k', request, register(home({ dongNm: '', bldNm: '행복빌라' })))).pyeong, 34);
  const second = home({ dongNm: '102동', mgmBldrgstPk: 'unit-2' });
  assert.deepEqual(await lookupBuildingArea('k', { ...request, dong: '' }, register([...home(), ...second])), { ok: true, found: false, reason: 'several' });
  assert.deepEqual(await lookupBuildingArea('k', { ...request, dong: '105' }, register([...home(), ...second])), { ok: true, found: false, reason: 'none' });
  assert.deepEqual(await lookupBuildingArea('k', request, register([])), { ok: true, found: false, reason: 'none' });
});

test('one failed question does not hide an answer, and a failure is not reported as "없음"', async () => {
  const good = register(home());
  const flaky = async (input) => (new URL(input).searchParams.get('dongNm') === '101' ? reply('Unexpected errors', 500) : good(input));
  assert.equal((await lookupBuildingArea('k', request, flaky)).pyeong, 34);
  assert.equal((await lookupBuildingArea('k', { ...request, ho: '9999' }, flaky)).reason, 'down');
  assert.equal((await lookupBuildingArea('k', request, async () => reply('Forbidden', 403))).reason, 'key');
  assert.equal((await lookupBuildingArea('k', request, async () => { throw new DOMException('late', 'TimeoutError'); })).reason, 'down');
});

test('a long answer is read to its end', async () => {
  const rows = [...Array.from({ length: 100 }, (_, index) => row({ dongNm: `제${index + 200}동`, mgmBldrgstPk: `other-${index}` })), ...home({ dongNm: '제101동' })];
  const paged = async (input) => {
    const query = new URL(input).searchParams;
    if (query.get('dongNm') !== null || query.get('hoNm') !== '1203') return reply(answer([]));
    const page = Number(query.get('pageNo'));
    return reply(answer(rows.slice((page - 1) * 100, page * 100), rows.length));
  };
  assert.equal((await lookupBuildingArea('k', request, paged)).pyeong, 34);
});

test('two homes are never added together: long number keys, or none, still tell them apart', async () => {
  // Unquoted 21-digit keys lose their last digits when read as numbers.
  const longKeys = (key) => (item) => ({ ...item, mgmBldrgstPk: key });
  const both = [...home().map(longKeys('KEY1')), ...home({ dongNm: '102동' }).map(longKeys('KEY2'))];
  const body = JSON.stringify(answer(both)).replaceAll('"KEY1"', '100000000000000308725').replaceAll('"KEY2"', '100000000000000308726');
  assert.deepEqual(await lookupBuildingArea('k', { ...request, dong: '' }, async () => reply(body)), { ok: true, found: false, reason: 'several' });
  const sameDong = JSON.stringify(answer(both.map((item) => ({ ...item, dongNm: '' })))).replaceAll('"KEY1"', '100000000000000308725').replaceAll('"KEY2"', '100000000000000308726');
  assert.deepEqual(await lookupBuildingArea('k', { ...request, dong: '' }, async () => reply(sameDong)), { ok: true, found: false, reason: 'several' });
  const noKeys = both.map((item) => ({ ...item, mgmBldrgstPk: undefined }));
  assert.deepEqual(await lookupBuildingArea('k', { ...request, dong: '' }, register(noKeys)), { ok: true, found: false, reason: 'several' });
});

test('a shared row that mixes stairs with machine rooms leaves the 평수 open', () => {
  const mixed = [row(), row({ exposPubuseGbCd: '2', etcPurps: '계단실, 승강기, 전기실', area: 21.4 }), row({ exposPubuseGbCd: '2', etcPurps: '벽체', area: 6.03 })];
  assert.deepEqual(unitArea(mixed), { privateArea: 84.97, supplyArea: null, pyeong: null });
  // Below ground it is 그 밖의 공용 whatever it is called.
  assert.equal(unitArea([...home(), row({ exposPubuseGbCd: '2', etcPurps: '계단실, 전기실', flrGbCdNm: '지하', area: 5 })]).pyeong, 34);
  // Hardly any shared area: some rows are missing.
  assert.equal(unitArea([row(), row({ exposPubuseGbCd: '2', etcPurps: '벽체', area: 6.03 })]).pyeong, null);
});

test('a shelter or a store room kept with the home is not living space', () => {
  assert.deepEqual(unitArea([...home(), row({ etcPurps: '대피소', area: 6 })]), { privateArea: 84.97, supplyArea: 112.4, pyeong: 34 });
});

test('a home of another lettered 동 is not taken for the one asked for', async () => {
  const villa = home({ dongNm: '', bldNm: '행복빌라 가동', hoNm: '401' });
  assert.deepEqual(await lookupBuildingArea('k', { lot, dong: '나', ho: '401' }, register(villa)), { ok: true, found: false, reason: 'none' });
  assert.equal((await lookupBuildingArea('k', { lot, dong: '가', ho: '401' }, register(villa))).pyeong, 34);
});

test('an answer too long to read whole is not added up', async () => {
  const others = Array.from({ length: 1000 }, (_, index) => row({ dongNm: `제${index + 200}동`, mgmBldrgstPk: `other-${index}` }));
  const mine = home({ dongNm: '제101동' });
  const rows = [mine[0], mine[2], ...others, mine[1]];
  const paged = async (input) => {
    const query = new URL(input).searchParams;
    if (query.get('dongNm') !== null || query.get('hoNm') !== '1203') return reply(answer([]));
    const page = Number(query.get('pageNo'));
    return reply(answer(rows.slice((page - 1) * 100, page * 100), rows.length));
  };
  assert.deepEqual(await lookupBuildingArea('k', request, paged), { ok: true, found: false, reason: 'several' });
});

test('a 호 the register keeps with a leading zero is found when it is typed so', async () => {
  assert.equal((await lookupBuildingArea('k', { ...request, ho: '0101' }, register(home({ hoNm: '0101' })))).pyeong, 34);
});

test('a refusal says what the service answered, for the log', async () => {
  assert.equal(readRegister(403, 'Forbidden').detail, '403');
  assert.equal(readRegister(200, '<returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg>').detail, '200 SERVICE_KEY_IS_NOT_REGISTERED_ERROR');
  assert.equal(readRegister(200, JSON.stringify({ response: { header: { resultCode: '99' } } })).detail, '200 99');
  assert.equal((await lookupBuildingArea('secret', request, async () => reply('Forbidden secret', 403))).detail, '403');
});

test('only a proper request reaches the register', () => {
  assert.deepEqual(parseUnitRequest({ lot, dong: ' 101 ', ho: '1203' }), { request });
  assert.deepEqual(parseUnitRequest({ lot, dong: '', ho: '' }), { error: '호수를 넣어 주세요.' });
  // Only the word itself is no 호: the register would answer with rows that have none.
  assert.deepEqual(parseUnitRequest({ lot, dong: '101', ho: ' 호 ' }), { error: '호수를 넣어 주세요.' });
  for (const bad of [null, {}, { lot: null, ho: '1' }, { lot: { ...lot, bcode: '41' }, ho: '1' }, { lot: { ...lot, bun: 'x' }, ho: '1' }, { lot: { ...lot, ji: '12345' }, ho: '1' }]) {
    assert.deepEqual(parseUnitRequest(bad), { error: '주소를 다시 찾아 주세요.' }, JSON.stringify(bad));
  }
  assert.deepEqual(parseUnitRequest({ lot, dong: '101', ho: '1'.repeat(21) }), { error: '동·호를 확인해 주세요.' });
  assert.deepEqual(parseUnitRequest({ lot, dong: '101&x=1', ho: '1' }), { error: '동·호를 확인해 주세요.' });
});
