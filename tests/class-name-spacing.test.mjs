import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// A Tailwind spacing class run into the next one ("mt-5inline-flex") is two classes lost at once: Tailwind ignores the
// unknown word, so the element drops its margin and its layout without any error.
function tsxFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return tsxFiles(full);
    return entry.name.endsWith('.tsx') ? [full] : [];
  });
}

test('no className runs a spacing class into the next class', () => {
  const glued = /className="[^"]*\b[mp][trblxy]?-\d+(?:\.\d+)?[a-z][^" ]*/g;
  const found = tsxFiles('app').flatMap((file) =>
    readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .flatMap((line, index) => [...line.matchAll(glued)].map((match) => `${file}:${index + 1} ${match[0].slice(-40)}`)),
  );
  assert.deepEqual(found, []);
});
