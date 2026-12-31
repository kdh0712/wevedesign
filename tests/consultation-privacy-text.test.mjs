import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONSULTATION_PRIVACY_TEXT } from '../app/lib/consultation-guard.ts';

// 상담 신청의 개인정보 동의문: 홈페이지와 관리자가 같은 '수집·이용' 동의문을 씁니다.

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the consent notice is about collection and use, not provision to a third party', () => {
  assert.match(CONSULTATION_PRIVACY_TEXT, /개인정보를 수집·이용합니다/);
  for (const part of ['수집 항목:', '이용 목적:', '보유 기간:', '동의를 거부할 권리:']) {
    assert.ok(CONSULTATION_PRIVACY_TEXT.includes(part), part);
  }
  assert.doesNotMatch(CONSULTATION_PRIVACY_TEXT, /제공받는 자|제3자/);
});

test('the homepage and the manager use the same consent notice', () => {
  const landing = source('app/lib/weve-design-landing.tsx');
  const manager = source('app/manager-weve-7519/page.tsx');
  for (const [name, file] of [['landing', landing], ['manager', manager]]) {
    assert.match(file, /import \{[^}]*\bCONSULTATION_PRIVACY_TEXT\b[^}]*\} from '[^']*lib\/consultation-guard'/, name);
    assert.doesNotMatch(file, /제공받는 자/, `${name} keeps no copy of the old notice`);
  }
  assert.match(landing, /consultationPrivacyText: CONSULTATION_PRIVACY_TEXT,/);
  // What is shown always names what the form collects (consultationNotice), whatever notice is saved.
  assert.match(landing, /\{consultationNotice\(settings\.consultationPrivacyText\)\}/);
  // Saving the homepage settings writes what the manager shows, so its fallback must be the same notice.
  assert.match(manager, /consultationPrivacyText: consultationNotice\(settings\.consultationPrivacyText\),/);
  assert.match(manager, /privacyText=\{homepageSettings\.consultationPrivacyText \|\| CONSULTATION_PRIVACY_TEXT\}/);
});

test('the manager names the notice as collection and use', () => {
  const manager = source('app/manager-weve-7519/page.tsx');
  assert.match(manager, />개인정보 수집·이용 동의 내용</);
  assert.doesNotMatch(manager, /제3자 제공 동의/);
});
