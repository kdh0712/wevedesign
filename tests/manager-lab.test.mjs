import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { LAB_EXPERIMENTS, canOpenLab } from '../app/lib/manager-lab.ts';

// 실험실 (manager page): experiments every staff member can try, which read and send no office data.

const staff = (permissions) => ({ role: 'staff', permissions });

test('canOpenLab lets in the admin and any staff account with a menu permission', () => {
  assert.equal(canOpenLab({ role: 'admin', permissions: [] }), true);
  assert.equal(canOpenLab(staff(['estimates'])), true);
  assert.equal(canOpenLab(staff(['customers'])), true);
});

test('canOpenLab keeps out a staff account with no menu permission, and no account', () => {
  assert.equal(canOpenLab(staff([])), false);
  // 계정 권한 is admin-only whatever the checkbox says, so it alone opens nothing.
  assert.equal(canOpenLab(staff(['accounts'])), false);
  assert.equal(canOpenLab(null), false);
});

test('every experiment is a page in the lab folder', () => {
  assert.ok(LAB_EXPERIMENTS.length > 0);
  const ids = new Set();
  for (const experiment of LAB_EXPERIMENTS) {
    assert.ok(!ids.has(experiment.id), `${experiment.id} appears twice`);
    ids.add(experiment.id);
    assert.match(experiment.url, /^\/manager-weve-7519\/lab\/[a-z0-9-]+\.html$/);
    assert.ok(existsSync(new URL(`../public${experiment.url}`, import.meta.url)), `${experiment.url} is missing`);
  }
});

test('experiment pages call no server and keep their work under the lab names', () => {
  for (const experiment of LAB_EXPERIMENTS) {
    const html = readFileSync(new URL(`../public${experiment.url}`, import.meta.url), 'utf8');
    assert.doesNotMatch(html, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|\/api\//, `${experiment.url} talks to a server`);
    const hosts = new Set([...html.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((match) => match[1]));
    assert.deepEqual([...hosts], ['cdn.jsdelivr.net'], `${experiment.url} loads from another host`);
    const keys = [...html.matchAll(/'(weve-[a-z0-9-]+)'/g)].map((match) => match[1]);
    assert.ok(keys.length > 0);
    for (const key of keys) assert.ok(key.startsWith('weve-lab-'), `${key} is not a lab storage name`);
  }
});
