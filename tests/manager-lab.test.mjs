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

// A page with the scripts it loads from its own folder, and those they import from it.
function sourcesOf(url) {
  const seen = new Map(), base = 'http://lab.test';
  const add = (path) => {
    if (seen.has(path)) return;
    const text = readFileSync(new URL(`../public${path}`, import.meta.url), 'utf8');
    seen.set(path, text);
    for (const [, src] of text.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)) own(src, path);
    for (const [, src] of text.matchAll(/^import [^;]*?from '(\.[^']+)'/gm)) own(src, path);
  };
  const own = (src, from) => {
    const next = new URL(src, base + from);
    if (next.origin === base && next.pathname.startsWith('/manager-weve-7519/lab/')) add(next.pathname);
  };
  add(url);
  return seen;
}

test('experiment pages call no server and keep their work under the lab names', () => {
  for (const experiment of LAB_EXPERIMENTS) {
    const sources = sourcesOf(experiment.url), hosts = new Set(), keys = [];
    for (const [path, text] of sources) {
      assert.doesNotMatch(text, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|\/api\//, `${path} talks to a server`);
      for (const match of text.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) hosts.add(match[1]);
      keys.push(...[...text.matchAll(/'(weve-[a-z0-9-]+)'/g)].map((match) => match[1]));
    }
    assert.deepEqual([...hosts], ['cdn.jsdelivr.net'], `${experiment.url} loads from another host`);
    assert.ok(keys.length > 0);
    for (const key of keys) assert.ok(key.startsWith('weve-lab-'), `${key} is not a lab storage name`);
  }
});

test('the interior design page is checked together with its scripts', () => {
  assert.deepEqual([...sourcesOf('/manager-weve-7519/lab/interior-design.html').keys()].map((path) => path.split('/').pop()).sort(),
    ['interior-design-data.js', 'interior-design-scene.js', 'interior-design.html', 'interior-design.js']);
});
