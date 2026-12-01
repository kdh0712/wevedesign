import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PROGRESS_INTRO_SUBJECT,
  fillProgressIntroText,
  progressIntroLinkFields,
  progressIntroResendRefusal,
  readProgressIntroConfig,
} from '../app/api/integrations/aligo-alimtalk/_progress-intro.ts';
import { progressIntroSendConfirmText } from '../app/lib/office-format.ts';

// 현장 페이지 안내: the alimtalk that gives the customer the link to the site's progress page (/progress/<code>), sent once
// per site with its own Aligo template (the 현장소식 안내 template announces each daily report).

const env = {
  ALIGO_PROGRESS_INTRO_TEMPLATE_CODE: 'UB_1234',
  ALIGO_PROGRESS_INTRO_MESSAGE_TEMPLATE: '#{고객명}님, #{현장명} 현장 페이지입니다.\\n아래 단추로 확인해 주세요.',
  ALIGO_PROGRESS_INTRO_BUTTON_JSON: '{"button":[{"name":"현장 보기","linkType":"WL","linkM":"https://www.wevedesign.co.kr/progress/#{코드}"}]}',
};

test('readProgressIntroConfig needs the template code and its approved text; the button, subject and channel are optional', () => {
  assert.deepEqual(readProgressIntroConfig({ ...env, ALIGO_SENDER_KEY: 'shared' }), {
    templateCode: 'UB_1234',
    messageTemplate: '#{고객명}님, #{현장명} 현장 페이지입니다.\n아래 단추로 확인해 주세요.',
    buttonJson: env.ALIGO_PROGRESS_INTRO_BUTTON_JSON,
    subject: DEFAULT_PROGRESS_INTRO_SUBJECT,
    senderKey: 'shared',
  });
  assert.equal(DEFAULT_PROGRESS_INTRO_SUBJECT, '현장 페이지 안내');
  assert.equal(readProgressIntroConfig({ ...env, ALIGO_PROGRESS_INTRO_TEMPLATE_CODE: ' ' }), null);
  assert.equal(readProgressIntroConfig({ ...env, ALIGO_PROGRESS_INTRO_MESSAGE_TEMPLATE: '' }), null);
  const bare = readProgressIntroConfig({ ALIGO_PROGRESS_INTRO_TEMPLATE_CODE: 'UB_1', ALIGO_PROGRESS_INTRO_MESSAGE_TEMPLATE: 'x', ALIGO_PROGRESS_INTRO_SUBJECT: '공사 안내' });
  assert.equal(bare.buttonJson, '');
  assert.equal(bare.subject, '공사 안내');
});

test('the channel is the intro template own, else the 현장소식 one, else the shared one', () => {
  assert.equal(readProgressIntroConfig({ ...env, ALIGO_PROGRESS_INTRO_SENDER_KEY: 'intro', ALIGO_PROGRESS_SENDER_KEY: 'p', ALIGO_SENDER_KEY: 's' }).senderKey, 'intro');
  assert.equal(readProgressIntroConfig({ ...env, ALIGO_PROGRESS_SENDER_KEY: 'p', ALIGO_SENDER_KEY: 's' }).senderKey, 'p');
  assert.equal(readProgressIntroConfig({ ...env, ALIGO_SENDER_KEY: 's' }).senderKey, 's');
});

test('fillProgressIntroText fills 고객명, 현장명, 코드 and 링크', () => {
  const values = { customerName: '김고객', siteTitle: '호계동 e편한세상', code: 'abc_DEF', url: 'https://www.wevedesign.co.kr/progress/abc_DEF' };
  assert.equal(
    fillProgressIntroText('#{고객명}님 #{현장명} #{코드} #{링크} #{기타}', values),
    '김고객님 호계동 e편한세상 abc_DEF https://www.wevedesign.co.kr/progress/abc_DEF #{기타}',
  );
});

test('a site that already got it needs resend', () => {
  assert.equal(progressIntroResendRefusal({}, false), null);
  assert.equal(progressIntroResendRefusal({ progressIntroAlimtalkSentAt: '' }, false), null);
  assert.match(progressIntroResendRefusal({ progressIntroAlimtalkSentAt: '2026-12-01T00:00:00.000Z' }, false), /다시 보내기/);
  assert.equal(progressIntroResendRefusal({ progressIntroAlimtalkSentAt: '2026-12-01T00:00:00.000Z' }, true), null);
});

test('progressIntroLinkFields: a new link when there is none, switched on when it is off, nothing when it works', () => {
  const fresh = () => ({ progressCode: 'NEW', progressCodeCreatedAt: '2026-12-01T00:00:00.000Z', progressAccess: { failedCount: 0, lockedUntil: '' } });
  assert.deepEqual(progressIntroLinkFields({}, fresh), { ...fresh(), progressEnabled: true });
  assert.deepEqual(progressIntroLinkFields({ progressCode: '', progressEnabled: true }, fresh), { ...fresh(), progressEnabled: true });
  assert.deepEqual(progressIntroLinkFields({ progressCode: 'OLD', progressEnabled: false }, fresh), { progressEnabled: true });
  assert.equal(progressIntroLinkFields({ progressCode: 'OLD', progressEnabled: true }, fresh), null);
});

test('progressIntroSendConfirmText asks only before a resend', () => {
  assert.equal(progressIntroSendConfirmText(''), null);
  assert.equal(progressIntroSendConfirmText('2026-12-01T00:00:00.000Z'), '이미 현장 페이지 안내를 보낸 현장입니다. 고객에게 다시 보낼까요?');
});
