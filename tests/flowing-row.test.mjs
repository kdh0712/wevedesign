import assert from 'node:assert/strict';
import test from 'node:test';
import { flowSpeed, loopPosition, nextCardEdge, setsNeeded, throwSpeed } from '../app/lib/flowing-row-rules.ts';

test('the repeated sets fill the view at every position the row can stand at', () => {
  for (const [period, view] of [[8610, 1344], [6500, 390], [1700, 1344], [1400, 1344]]) {
    assert.ok(setsNeeded(period, view) * period - view >= period * 1.5, `${period} / ${view}`);
  }
  assert.equal(setsNeeded(8610, 1344), 2);
  assert.equal(setsNeeded(0, 1344), 1);
});

test('a position only ever jumps by whole periods, so the jump cannot be seen', () => {
  for (const position of [-1, -430, -1000, -2300, 0, 10, 999, 1499, 1500, 1720, 2600, 5200]) {
    const looped = loopPosition(position, 1000);
    assert.ok(looped >= 0 && looped < 1500, `${position} → ${looped}`);
    assert.equal(Math.abs(position - looped) % 1000, 0, `${position} → ${looped}`);
  }
  assert.equal(loopPosition(700, 1000), 700);
  assert.equal(loopPosition(1500, 1000), 500);
  assert.equal(loopPosition(-10, 1000), 990);
  assert.equal(loopPosition(50, 0), 0);
});

test('an arrow brings the next card to the edge and never only nudges the row', () => {
  assert.equal(nextCardEdge(0, 410, 1), 410);
  assert.equal(nextCardEdge(200, 410, 1), 410);
  assert.equal(nextCardEdge(405, 410, 1), 820);
  assert.equal(nextCardEdge(820, 410, -1), 410);
  assert.equal(nextCardEdge(600, 410, -1), 410);
  assert.equal(nextCardEdge(415, 410, -1), 0);
  assert.equal(nextCardEdge(0, 410, -1), -410);
});

test('the flow moves whole screen pixels per frame at every display scale', () => {
  for (const ratio of [1, 1.25, 1.5, 1.75, 2, 2.625, 3]) {
    const perFrame = (flowSpeed(ratio) * ratio) / 60;
    assert.ok(Math.abs(perFrame - Math.round(perFrame)) < 1e-9, String(ratio));
    assert.ok(flowSpeed(ratio) >= 40 && flowSpeed(ratio) <= 70, `${ratio}: ${flowSpeed(ratio)}`);
  }
  assert.equal(flowSpeed(0), 60);
});

test('the row keeps the speed of the hand, and none when the hand had stopped', () => {
  assert.equal(throwSpeed([{ x: 300, at: 0 }, { x: 250, at: 50 }, { x: 200, at: 100 }], 100), 1000);
  assert.equal(throwSpeed([{ x: 200, at: 0 }, { x: 300, at: 100 }], 100), -1000);
  assert.equal(throwSpeed([{ x: 300, at: 0 }, { x: 200, at: 50 }], 400), 0);
  assert.equal(throwSpeed([{ x: 900, at: 0 }, { x: 0, at: 20 }], 20), 2600);
  assert.equal(throwSpeed([], 0), 0);
});
