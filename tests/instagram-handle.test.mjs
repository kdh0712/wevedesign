import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_INSTAGRAM_HANDLE, instagramHandle, instagramProfileUrl } from '../app/lib/instagram-handle.ts';

test('the default is the account the 대표 confirmed on 2026-12-07', () => {
  assert.equal(DEFAULT_INSTAGRAM_HANDLE, 'weve._design');
});

test('reads the account from the saved 인스타그램 링크', () => {
  assert.equal(instagramHandle('https://www.instagram.com/weve._design?dmpr=ZGh5bDZyNzRjbW9l'), 'weve._design');
  assert.equal(instagramHandle('https://instagram.com/weve.design/'), 'weve.design');
  assert.equal(instagramHandle('instagram.com/Weve_Design?igsh=abc&utm_source=qr'), 'Weve_Design');
  assert.equal(instagramHandle('  http://m.instagram.com/weve._design#top '), 'weve._design');
});

test('takes a bare account name, with or without @', () => {
  assert.equal(instagramHandle('@weve._design'), 'weve._design');
  assert.equal(instagramHandle('weve._design'), 'weve._design');
});

test('falls back to the default for empty, other sites and non-profile pages', () => {
  assert.equal(instagramHandle(''), DEFAULT_INSTAGRAM_HANDLE);
  assert.equal(instagramHandle(undefined), DEFAULT_INSTAGRAM_HANDLE);
  assert.equal(instagramHandle('https://blog.naver.com/weve'), DEFAULT_INSTAGRAM_HANDLE);
  assert.equal(instagramHandle('https://notinstagram.com/weve'), DEFAULT_INSTAGRAM_HANDLE);
  assert.equal(instagramHandle('https://www.instagram.com/'), DEFAULT_INSTAGRAM_HANDLE);
  assert.equal(instagramHandle('https://www.instagram.com/p/C1abc/'), DEFAULT_INSTAGRAM_HANDLE);
  assert.equal(instagramHandle('https://www.instagram.com/reel/C1abc/'), DEFAULT_INSTAGRAM_HANDLE);
  assert.equal(instagramHandle('https://www.instagram.com/explore/tags/interior/'), DEFAULT_INSTAGRAM_HANDLE);
  assert.equal(instagramHandle('weve design'), DEFAULT_INSTAGRAM_HANDLE);
});

test('profile address for the QR code', () => {
  assert.equal(instagramProfileUrl('weve._design'), 'https://instagram.com/weve._design');
});
