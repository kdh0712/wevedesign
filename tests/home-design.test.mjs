import test from 'node:test';
import assert from 'node:assert/strict';
import { contactBarVisible, siteLabel } from '../app/lib/home-design-rules.ts';

// 홈페이지 디자인 정리: '시공 사례' 이름 통일과 휴대폰 아래 연락 바.

test('old Project defaults saved in the manager show the new name', () => {
  assert.equal(siteLabel('PROJECT', '시공 사례'), '시공 사례');
  assert.equal(siteLabel('전체 Project', '시공 사례 전체 보기'), '시공 사례 전체 보기');
  assert.equal(siteLabel('Project 보기', '시공 사례 보기'), '시공 사례 보기');
  assert.equal(siteLabel('Project를 둘러보세요.', '시공 사례를 둘러보세요.'), '시공 사례를 둘러보세요.');
  assert.equal(siteLabel(' PROJECT ', '시공 사례'), '시공 사례');
});

test('empty settings fall back, other text typed in the manager stays', () => {
  assert.equal(siteLabel(undefined, '시공 사례'), '시공 사례');
  assert.equal(siteLabel('', '시공 사례'), '시공 사례');
  assert.equal(siteLabel('   ', '시공 사례'), '시공 사례');
  assert.equal(siteLabel('우리 현장', '시공 사례'), '우리 현장');
  assert.equal(siteLabel('Projects', '시공 사례'), 'Projects');
});

test('the contact bar shows only once the hero buttons are off screen', () => {
  const base = { heroButtonsOnScreen: false, inConsultation: false, projectOpen: false };
  assert.equal(contactBarVisible(base), true);
  assert.equal(contactBarVisible({ ...base, heroButtonsOnScreen: true }), false);
  assert.equal(contactBarVisible({ ...base, inConsultation: true }), false);
  assert.equal(contactBarVisible({ ...base, projectOpen: true }), false);
});
