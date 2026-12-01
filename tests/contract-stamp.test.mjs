import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { signSessionToken } from '../app/api/manager/_token.ts';
import { CONTRACT_STAMP_ENV, handleContractStampRequest, readContractStamp } from '../app/api/manager/_contract-stamp.ts';

const SECRET = 'y'.repeat(32);
process.env.MANAGER_SESSION_SECRET = SECRET;

const tokenFor = (role, perms) =>
  signSessionToken({ sub: `u-${role}`, name: '직원', loginId: `id-${role}`, role, perms, src: 'account' }, Buffer.from(SECRET)).token;

const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const readsFake = () => fakePng;
const request = (token) =>
  new Request('http://localhost/api/manager/contract-stamp', { headers: token ? { Authorization: `Bearer ${token}` } : {} });

test('the company stamp is never handed out without a session', () => {
  assert.equal(handleContractStampRequest(request(''), readsFake).status, 401);
});

test('the stamp needs the estimates permission, as the contract it goes on does', () => {
  assert.equal(handleContractStampRequest(request(tokenFor('staff', ['consultations'])), readsFake).status, 403);
});

test('a manager with estimates gets the PNG, never cached', async () => {
  for (const token of [tokenFor('staff', ['estimates']), tokenFor('admin', [])]) {
    const response = handleContractStampRequest(request(token), readsFake);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), 'image/png');
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), fakePng);
  }
});

test('no stamp set answers 404, and the contract prints without it', () => {
  const response = handleContractStampRequest(request(tokenFor('admin', [])), () => null);
  assert.equal(response.status, 404);
});

test('the stamp is read from the environment as base64, only when it is a PNG', () => {
  const base64 = Buffer.from(fakePng).toString('base64');
  assert.equal(CONTRACT_STAMP_ENV, 'CONTRACT_STAMP_PNG_BASE64');
  assert.deepEqual(readContractStamp({ CONTRACT_STAMP_PNG_BASE64: base64 }), fakePng);
  // Pasted with line breaks or spaces.
  assert.deepEqual(readContractStamp({ CONTRACT_STAMP_PNG_BASE64: ` ${base64.slice(0, 6)}\n${base64.slice(6)} ` }), fakePng);
  assert.equal(readContractStamp({}), null);
  assert.equal(readContractStamp({ CONTRACT_STAMP_PNG_BASE64: '' }), null);
  assert.equal(readContractStamp({ CONTRACT_STAMP_PNG_BASE64: Buffer.from('not a png').toString('base64') }), null);
});

test('this public repository holds no stamp image', () => {
  assert.ok(!existsSync(new URL('../contract-assets', import.meta.url)));
  const publicFiles = readdirSync(new URL('../public', import.meta.url));
  assert.ok(!publicFiles.some((name) => /stamp|도장|인감/i.test(name)), publicFiles.join(', '));
});
