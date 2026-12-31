import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_WORKS,
  WORK_LIMITS,
  WORK_SCOPES,
  WORK_SCOPE_PARTIAL,
  addPart,
  addWorks,
  cleanWorks,
  countPicks,
  movePart,
  pickedParts,
  readWorks,
  togglePick,
  wantedWorkText,
  workDetailText,
  workPartsFor,
  worksProblem,
} from '../app/lib/consultation-works.ts';
import { CONSULTATION_FIELD_LIMITS } from '../app/lib/consultation-guard.ts';

const part = (id, works, extra = {}) => ({ id, name: id, works, hiddenFor: [], ...extra });
const bath = part('욕실', ['타일', '천장']);
const kitchen = part('주방', ['싱크대', '상판']);

test('without a saved list the starting list is used', () => {
  for (const saved of [undefined, null, 'x', 3, [], {}, { parts: 'x' }]) assert.deepEqual(readWorks(saved), DEFAULT_WORKS);
  assert.ok(DEFAULT_WORKS.parts.length > 4);
  assert.deepEqual(cleanWorks(DEFAULT_WORKS, ['residential', 'commercial']), DEFAULT_WORKS, 'the starting list is itself clean');
});

test('an emptied list stays empty, and a lost question gets its words back', () => {
  assert.deepEqual(readWorks({ title: ' ', parts: [] }), { title: DEFAULT_WORKS.title, parts: [] });
  assert.equal(readWorks({ title: ' 무엇을 할까요? ', parts: [] }).title, '무엇을 할까요?');
});

test('a damaged list is read as far as it goes', () => {
  const read = readWorks({ title: '질문', parts: [null, { name: ' 욕실 ', works: [' 타일 ', '', 7, '타일', '천장'] }, { name: '' }, { id: 'x', name: '주방' }, { id: 'x', name: '현관', works: 'a', hiddenFor: ['g', 3] }] });
  assert.deepEqual(read.parts.map((item) => [item.name, item.works, item.hiddenFor]), [['욕실', ['타일', '천장'], []], ['주방', [], []], ['현관', [], ['g']]]);
  assert.equal(new Set(read.parts.map((item) => item.id)).size, 3, 'every part has an id of its own');
});

test('a part shows for every group it is not kept from', () => {
  const works = { title: '', parts: [bath, part('간판', [], { hiddenFor: ['residential'] })] };
  assert.deepEqual(workPartsFor(works, 'residential').map((item) => item.name), ['욕실']);
  assert.deepEqual(workPartsFor(works, 'commercial').map((item) => item.name), ['욕실', '간판']);
  assert.deepEqual(workPartsFor(works, 'a-new-group').map((item) => item.name), ['욕실', '간판']);
});

test('homes are not asked about signs, shops are', () => {
  const names = (group) => workPartsFor(DEFAULT_WORKS, group).map((item) => item.name);
  assert.ok(!names('residential').includes('간판·외부'));
  assert.ok(names('commercial').includes('간판·외부'));
  assert.ok(!names('commercial').includes('발코니·창'));
});

test('the whole part and its single works replace each other', () => {
  let picks = togglePick({}, bath, '타일');
  picks = togglePick(picks, bath, '천장');
  picks = togglePick(picks, kitchen, '상판');
  assert.deepEqual(picks, { 욕실: ['타일', '천장'], 주방: ['상판'] });
  picks = togglePick(picks, bath, '전체');
  assert.deepEqual(picks, { 욕실: ['전체'], 주방: ['상판'] });
  assert.deepEqual(togglePick(picks, bath, '타일'), { 욕실: ['타일'], 주방: ['상판'] });
  assert.deepEqual(togglePick(picks, bath, '전체'), { 주방: ['상판'] });
});

test('the answer follows the list, not the order of tapping', () => {
  const parts = [bath, kitchen];
  let picks = togglePick({}, kitchen, '상판');
  picks = togglePick(picks, kitchen, '싱크대');
  picks = togglePick(picks, bath, '전체');
  assert.equal(countPicks(parts, picks), 3);
  assert.deepEqual(pickedParts(parts, picks), [{ name: '욕실', works: ['전체'] }, { name: '주방', works: ['싱크대', '상판'] }]);
  assert.equal(workDetailText(parts, picks), '욕실: 전체\n주방: 싱크대, 상판');
  assert.equal(workDetailText(parts, {}), '');
  // A part that is not on screen (another space was chosen, or staff removed it) is not sent.
  assert.equal(workDetailText([kitchen], picks), '주방: 싱크대, 상판');
  assert.equal(countPicks([part('주방', ['싱크대'])], picks), 1);
});

test('the longest answer the editor allows still gets through', () => {
  const parts = Array.from({ length: WORK_LIMITS.parts }, (_, p) => part(String(p).padStart(WORK_LIMITS.name, '가'), Array.from({ length: WORK_LIMITS.works }, (_, w) => String(w).padStart(WORK_LIMITS.name, '나'))));
  const picks = Object.fromEntries(parts.map((item) => [item.id, item.works]));
  assert.ok(workDetailText(parts, picks).length <= CONSULTATION_FIELD_LIMITS.workDetail);
  for (const scope of WORK_SCOPES) assert.ok(scope.value.length <= CONSULTATION_FIELD_LIMITS.workScope);
  assert.ok(WORK_SCOPES.some((scope) => scope.value === WORK_SCOPE_PARTIAL));
});

test('works are added by typing, several at once, and never twice', () => {
  assert.deepEqual(addWorks(bath, ' 젠다이 , 타일,수전 '), { part: { ...bath, works: ['타일', '천장', '젠다이', '수전'] }, problem: '' });
  assert.deepEqual(addWorks(bath, '타일'), { part: bath, problem: '이미 있는 공사예요.' });
  assert.deepEqual(addWorks(bath, '전체'), { part: bath, problem: '‘전체’는 자동으로 붙어요.' });
  assert.deepEqual(addWorks(bath, '  '), { part: bath, problem: '' });
  assert.match(addWorks(bath, '가'.repeat(WORK_LIMITS.name + 1)).problem, /자 이내/);
  const long = addWorks(bath, '젠다이, ' + '가'.repeat(WORK_LIMITS.name + 1));
  assert.deepEqual([long.part.works, /자 이내/.test(long.problem)], [['타일', '천장', '젠다이'], true], 'the one left out is not left out silently');
  const full = part('가득', Array.from({ length: WORK_LIMITS.works }, (_, index) => `공사${index}`));
  assert.match(addWorks(full, '하나 더').problem, /개까지/);
});

test('parts are added and moved', () => {
  const works = { title: '질문', parts: [bath, kitchen] };
  const added = addPart(works);
  assert.equal(added.parts.length, 3);
  assert.equal(added.parts[2].name, '');
  assert.equal(new Set(addPart(added).parts.map((item) => item.id)).size, 4);
  assert.deepEqual(movePart(works, 1, -1).parts.map((item) => item.name), ['주방', '욕실']);
  assert.deepEqual(movePart(works, 0, -1), works);
  assert.deepEqual(movePart(works, 1, 1), works);
  const full = { title: '', parts: Array.from({ length: WORK_LIMITS.parts }, (_, index) => part(`p${index}`, [])) };
  assert.equal(addPart(full), full);
});

test('nothing typed is dropped in silence: a part without a name or with a name twice is not saved', () => {
  const problem = (...parts) => worksProblem({ title: '', parts });
  assert.equal(problem(bath, kitchen), '');
  assert.equal(problem(bath, part('b', [], { name: ' ' })), '', 'an empty new card is simply left out');
  assert.match(problem(bath, part('b', ['타일'], { name: ' ' })), /이름이 없는 부분/);
  assert.match(problem(bath, part('b', ['방수'], { name: ' 욕실 ' })), /‘욕실’이\(가\) 두 개/);
  assert.equal(worksProblem(DEFAULT_WORKS), '');
});

test('saving drops empty new parts and forgets removed groups', () => {
  const cleaned = cleanWorks({ title: '  ', parts: [part('a', ['타일'], { name: ' 욕실 ', hiddenFor: ['gone', 'commercial'] }), part('c', [], { name: ' ' })] }, ['residential', 'commercial']);
  assert.equal(cleaned.title, DEFAULT_WORKS.title);
  assert.deepEqual(cleaned.parts, [{ id: 'a', name: '욕실', works: ['타일'], hiddenFor: ['commercial'] }]);
});

test('the wanted work as one line, for mail and the site memo', () => {
  assert.equal(wantedWorkText('부분 공사', '욕실: 전체\n주방: 싱크대, 상판'), '부분 공사 (욕실: 전체 / 주방: 싱크대, 상판)');
  assert.equal(wantedWorkText('전체 공사', ''), '전체 공사');
  assert.equal(wantedWorkText('', ''), '');
  assert.equal(wantedWorkText(undefined, undefined), '');
});
