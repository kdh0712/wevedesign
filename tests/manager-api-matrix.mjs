// Manual check of every manager API against signed sessions with different permissions.
// Usage: node tests/manager-api-matrix.mjs [baseUrl]   (reads test values from .env.local)
// Writes stay harmless: allowed writes either fail for lack of a write token or target ids that do not exist.
import { localEnv, mintSession } from './manager-test-env.mjs';

const base = process.argv[2] || 'http://localhost:3217';
const sessions = {
  admin: mintSession('admin', []),
  none: mintSession('staff', []),
  consult: mintSession('staff', ['dashboard', 'consultations']),
  sites: mintSession('staff', ['sites']),
  estimates: mintSession('staff', ['estimates']),
  sales: mintSession('staff', ['sales']),
  portfolio: mintSession('staff', ['portfolio']),
  expired: mintSession('staff', ['dashboard', 'consultations'], { remainingSeconds: -60 }),
};
const [consultBody, consultSignature] = sessions.consult.token.split('.');
const forgedBody = Buffer.from(
  JSON.stringify({ ...JSON.parse(Buffer.from(consultBody, 'base64url').toString('utf8')), role: 'admin' }),
).toString('base64url');
const forgedToken = `${forgedBody}.${consultSignature}`;

const tokenFor = (who) => (who === 'forged' ? forgedToken : who === 'missing' ? '' : sessions[who].token);

async function call(method, path, who, body) {
  const headers = {};
  const token = tokenFor(who);
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: response.status, json, text };
}

const results = [];
const record = (name, pass, detail = '') => results.push({ name, pass, detail });
const expectStatus = async (method, path, who, expected, body) => {
  const { status } = await call(method, path, who, body);
  const pass = typeof expected === 'function' ? expected(status) : status === expected;
  record(`${method} ${path} as ${who}`, pass, `status ${status}`);
};
const notAuthBlocked = (status) => status !== 401 && status !== 403;

for (const who of ['missing', 'forged', 'expired']) await expectStatus('GET', '/api/manager/office', who, 401);

const adminOffice = await call('GET', '/api/manager/office', 'admin');
record('GET /api/manager/office as admin', adminOffice.status === 200, `status ${adminOffice.status}`);
const collections = ['consultations', 'customers', 'sites', 'estimates', 'sales', 'inventory', 'vendors', 'projects', 'categories'];
const readable = {
  consult: ['consultations'],
  sales: ['sites', 'estimates', 'sales'],
  none: [],
};
for (const who of Object.keys(readable)) {
  const office = await call('GET', '/api/manager/office', who);
  record(`GET /api/manager/office as ${who}`, office.status === 200, `status ${office.status}`);
  if (office.status !== 200 || adminOffice.status !== 200) continue;
  for (const collection of collections) {
    const adminCount = adminOffice.json?.[collection]?.length ?? 0;
    const count = office.json?.[collection]?.length ?? 0;
    const expected = readable[who].includes(collection) ? adminCount : 0;
    record(`  ${who} sees ${collection}`, count === expected, `${count} (admin ${adminCount}, expected ${expected})`);
  }
  const hasVisits = office.json?.visitStats != null;
  record(`  ${who} visitStats`, hasVisits === (who === 'consult'), `present=${hasVisits}`);
}
const dataRows = collections.filter((collection) => (adminOffice.json?.[collection]?.length ?? 0) > 0);
record('office data available for filtering checks', dataRows.length > 0, dataRows.join(',') || 'admin saw no data');

// Per-site estimate loading (#8) and the dashboard refresh / 휴지통 (#9, #10).
const firstSiteId = encodeURIComponent(adminOffice.json?.sites?.[0]?._id || 'matrix-missing-site');
for (const query of [`estimates=site&siteId=${firstSiteId}&materials=skip`, `part=estimates&siteId=${firstSiteId}`, 'part=materials']) {
  await expectStatus('GET', `/api/manager/estimate?${query}`, 'consult', 403);
  await expectStatus('GET', `/api/manager/estimate?${query}`, 'estimates', 200);
}
await expectStatus('GET', '/api/manager/office?scope=refresh', 'missing', 401);
const refreshAsConsult = await call('GET', '/api/manager/office?scope=refresh', 'consult');
record(
  'GET /api/manager/office?scope=refresh as consult',
  refreshAsConsult.status === 200 && (refreshAsConsult.json?.customers?.length ?? 0) === 0 && (refreshAsConsult.json?.estimates?.length ?? 0) === 0,
  `status ${refreshAsConsult.status}, customers ${refreshAsConsult.json?.customers?.length}, estimates ${refreshAsConsult.json?.estimates?.length}`,
);
await expectStatus('GET', '/api/manager/office?view=trash', 'consult', 403);
await expectStatus('GET', '/api/manager/office?view=trash', 'admin', 200);
await expectStatus('PATCH', '/api/manager/office', 'consult', 403, { id: 'matrix-missing', type: 'consultation' });
await expectStatus('PATCH', '/api/manager/office', 'admin', 404, { id: 'matrix-missing', type: 'consultation' });
await expectStatus('DELETE', '/api/manager/office', 'consult', 403, { id: 'matrix-missing', type: 'consultation', permanent: true });
await expectStatus('DELETE', '/api/manager/office', 'admin', 404, { id: 'matrix-missing', type: 'consultation', permanent: true });
await expectStatus('DELETE', '/api/manager/office', 'consult', 404, { id: 'matrix-missing', type: 'consultation' });

await expectStatus('GET', '/api/manager/estimate?materials=skip', 'consult', 403);
await expectStatus('GET', '/api/manager/estimate?materials=skip', 'estimates', 200);
await expectStatus('GET', '/api/manager/estimate?materials=skip', 'admin', 200);
await expectStatus('POST', '/api/manager/estimate', 'consult', 403, { action: 'deleteEstimate', id: 'missing-estimate' });

await expectStatus('POST', '/api/manager/office', 'consult', 403, { type: 'sale', data: {} });
await expectStatus('POST', '/api/manager/office', 'sales', notAuthBlocked, { type: 'sale', data: {} });
await expectStatus('POST', '/api/manager/office', 'consult', 403, { type: 'project', data: {} });
// A write permission for one type must not reach a document of another type through a client-supplied id.
await expectStatus('POST', '/api/manager/office', 'consult', 400, { type: 'consultation', id: 'siteSettings', data: { memo: 'x' } });
await expectStatus('POST', '/api/manager/office', 'portfolio', 400, { type: 'project', id: 'siteSettings', data: {} });
await expectStatus('POST', '/api/manager/estimate', 'estimates', 400, { action: 'saveEstimate', id: 'siteSettings', siteId: 'matrix-site' });
await expectStatus('POST', '/api/manager/estimate', 'estimates', 400, { action: 'saveMaterial', material: { _id: 'siteSettings', name: 'matrix' } });
await expectStatus('DELETE', '/api/manager/office', 'consult', 403, { id: 'missing-sale', type: 'sale' });
await expectStatus('DELETE', '/api/manager/office', 'admin', 400, { id: 'siteSettings', type: 'consultation' });
await expectStatus('DELETE', '/api/manager/office', 'admin', 400, { id: 'missing-account', type: 'managerAccount' });
await expectStatus('DELETE', '/api/manager/office', 'admin', 400, { id: 'missing-account' });

await expectStatus('GET', '/api/manager/settings', 'none', 200);
await expectStatus('PATCH', '/api/manager/settings', 'consult', 403, {});
await expectStatus('PATCH', '/api/manager/settings', 'portfolio', notAuthBlocked, {});

await expectStatus('GET', '/api/manager/accounts', 'consult', 403);
await expectStatus('GET', '/api/manager/accounts', 'admin', 200);
await expectStatus('POST', '/api/manager/accounts', 'consult', 403, {});
await expectStatus('DELETE', '/api/manager/accounts', 'consult', 403, {});
await expectStatus('GET', '/api/manager/alert-phones', 'missing', 401);
await expectStatus('GET', '/api/manager/alert-phones', 'consult', 403);
await expectStatus('PUT', '/api/manager/alert-phones', 'consult', 403, { phones: [] });
await expectStatus('GET', '/api/manager/alert-phones', 'admin', 200);
// Locally there is no Firebase service account, so an allowed save stops at 503 before writing anything.
await expectStatus('PUT', '/api/manager/alert-phones', 'admin', 503, { phones: ['010-1234-5678'] });

// Staff sign-up: the admin API is for the 총괄 관리자 only (503 locally without the Firebase service account); the public
// sign-up API answers without a session (an unknown token is a plain { ok: false }, or 503 without the store).
for (const who of ['missing', 'forged', 'expired']) await expectStatus('GET', '/api/manager/signup', who, 401);
await expectStatus('GET', '/api/manager/signup', 'consult', 403);
await expectStatus('POST', '/api/manager/signup', 'consult', 403, { action: 'createLink', memo: 'matrix', days: 7 });
await expectStatus('GET', '/api/manager/signup', 'admin', (status) => status === 200 || status === 503);
await expectStatus('POST', '/api/staff-signup', 'missing', (status) => status === 200 || status === 503, { action: 'check', token: 'matrix-unknown-token-0000' });

// Customer progress API. Locally there is no Firebase service account, so an allowed request answers 503 (store not ready)
// before it reads or writes anything; with a store the site does not exist, so the same requests end in a harmless 404 (or 400).
const progressPath = '/api/manager/progress?siteId=matrix-missing-site';
const okOrNoStore = (status) => status === 200 || status === 404 || status === 503;
const rejectedOrNoStore = (status) => status === 503 || status === 400 || status === 404;
for (const who of ['missing', 'forged', 'expired']) await expectStatus('GET', progressPath, who, 401);
await expectStatus('GET', progressPath, 'consult', 403);
await expectStatus('GET', progressPath, 'none', 403);
await expectStatus('GET', progressPath, 'sites', okOrNoStore);
await expectStatus('GET', progressPath, 'admin', okOrNoStore);
await expectStatus('GET', `${progressPath}&preview=1`, 'consult', 403);
await expectStatus('GET', `${progressPath}&preview=1`, 'sites', (status) => status === 404 || status === 503);
await expectStatus('POST', '/api/manager/progress', 'missing', 401, { action: 'deleteUpdate', id: 'matrix-missing' });
for (const body of [
  { action: 'deleteUpdate', id: 'matrix-missing' },
  { action: 'setLink', siteId: 'matrix-missing-site', mode: 'enable' },
  { action: 'notify', updateId: 'matrix-missing', resend: false },
  { action: 'createUpdate', siteId: 'matrix-missing-site', photos: [] },
]) {
  await expectStatus('POST', '/api/manager/progress', 'consult', 403, body);
  await expectStatus('POST', '/api/manager/progress', 'sites', rejectedOrNoStore, body);
}
const photoForm = new FormData();
photoForm.set('action', 'uploadPhoto');
photoForm.set('siteId', 'matrix-missing-site');
photoForm.set('file', new Blob(['x'], { type: 'image/jpeg' }), 'matrix.jpg');
const photoAsConsult = await fetch(`${base}/api/manager/progress`, { method: 'POST', headers: { Authorization: `Bearer ${sessions.consult.token}` }, body: photoForm });
record('POST /api/manager/progress (uploadPhoto) as consult', photoAsConsult.status === 403, `status ${photoAsConsult.status}`);
await expectStatus('POST', '/api/manager/migrate-firestore', 'consult', 403, {});
await expectStatus('POST', '/api/manager/bulk-upload', 'consult', 403, {});
await expectStatus('POST', '/api/manager/settings-image', 'consult', 403, {});
await expectStatus('POST', '/api/manager/project-asset', 'consult', 403, {});
await expectStatus('POST', '/api/manager/project-asset', 'portfolio', notAuthBlocked, {});
// Publishing a 시공 사례 is a portfolio action; a missing project answers 400.
const visibilityBody = { type: 'project', id: 'project-matrix-missing', action: 'setVisibility', isVisible: true };
await expectStatus('POST', '/api/manager/office', 'consult', 403, visibilityBody);
await expectStatus('POST', '/api/manager/office', 'portfolio', notAuthBlocked, visibilityBody);
await expectStatus('POST', '/api/integrations/aligo-alimtalk/send', 'consult', 403, {});
// Copying a customer edit to its sites follows the site write permission (a missing customer answers 404).
const syncBody = { action: 'syncCustomerToSites', customerId: 'matrix-missing-customer', previousPhone: '' };
await expectStatus('POST', '/api/manager/office', 'consult', 403, syncBody);
await expectStatus('POST', '/api/manager/office', 'sites', notAuthBlocked, syncBody);
// The contract alimtalk is per site now: the merged 고객·현장 tab's sites permission may send it (a missing site answers 404).
await expectStatus('POST', '/api/integrations/aligo-alimtalk/send', 'sites', notAuthBlocked, { action: 'contract-complete', siteId: 'matrix-missing-site' });
await expectStatus('POST', '/api/integrations/kakao-bizform/sync', 'none', 403);
await expectStatus('POST', '/api/integrations/kakao-bizform/sync', 'consult', 200);
await expectStatus('GET', '/api/manager/office', 'estimates', 200);

// 공정 일정 문자 (spec 2026-12-05-schedule-sms-share): estimates only. Locally there is no Firebase service account, so an
// allowed GET answers 200 with storeReady false and an allowed POST stops at 503 before reading anything. The POST never
// names a recipient (400 with a store), so this check cannot send a text anywhere.
const smsPath = '/api/manager/schedule-sms?siteId=matrix-missing-site';
const smsBody = { siteId: 'matrix-missing-site', recipients: [] };
for (const who of ['missing', 'forged', 'expired']) {
  await expectStatus('GET', smsPath, who, 401);
  await expectStatus('POST', '/api/manager/schedule-sms', who, 401, smsBody);
}
for (const who of ['none', 'consult', 'sites', 'sales', 'portfolio']) {
  await expectStatus('GET', smsPath, who, 403);
  await expectStatus('POST', '/api/manager/schedule-sms', who, 403, smsBody);
}
for (const who of ['estimates', 'admin']) {
  await expectStatus('GET', smsPath, who, 200);
  await expectStatus('POST', '/api/manager/schedule-sms', who, (status) => status === 400 || status === 503, smsBody);
}
// 문자 보내는 담당자: names and masked numbers for 협력업체 and 견적 staff, full numbers and saving for the 총괄 관리자 only.
// The admin save sends a malformed list (400 with a store, 503 locally), so it never changes the real list.
for (const who of ['missing', 'forged', 'expired']) {
  await expectStatus('GET', '/api/manager/sms-senders', who, 401);
  await expectStatus('PUT', '/api/manager/sms-senders', who, 401, { senders: 'matrix' });
}
for (const who of ['none', 'consult', 'sites', 'sales', 'portfolio']) await expectStatus('GET', '/api/manager/sms-senders', who, 403);
for (const who of ['estimates', 'consult', 'sites']) await expectStatus('PUT', '/api/manager/sms-senders', who, 403, { senders: 'matrix' });
await expectStatus('GET', '/api/manager/sms-senders', 'admin', 200);
const sendersAsStaff = await call('GET', '/api/manager/sms-senders', 'estimates');
record(
  'GET /api/manager/sms-senders as estimates (no full numbers)',
  sendersAsStaff.status === 200 && (sendersAsStaff.json?.senders || []).every((sender) => !('phone' in sender)),
  `status ${sendersAsStaff.status}`,
);
await expectStatus('PUT', '/api/manager/sms-senders', 'admin', (status) => status === 400 || status === 503, { senders: 'matrix' });

// 알리고 잔여 포인트: the dashboard's 외부 채널 panel only. Locally Aligo refuses the unregistered IP (502) or the key is unset (503).
for (const who of ['missing', 'forged', 'expired']) await expectStatus('GET', '/api/manager/aligo-balance', who, 401);
for (const who of ['none', 'sites', 'estimates', 'sales', 'portfolio']) await expectStatus('GET', '/api/manager/aligo-balance', who, 403);
for (const who of ['consult', 'admin']) await expectStatus('GET', '/api/manager/aligo-balance', who, (status) => [200, 502, 503].includes(status));

// Each run logs in from its own test addresses so the in-memory attempt limit of earlier runs does not interfere.
const testIp = () => `203.0.113.${Math.floor(Math.random() * 200) + 20}`;
const login = (loginId, password, ip) =>
  fetch(`${base}/api/manager/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ loginId, password }),
  });

const loginIp = testIp();
const goodLogin = await login('admin', localEnv.MANAGER_PASSWORD, loginIp);
const goodLoginText = await goodLogin.text();
record('POST /api/manager/auth (test master password)', goodLogin.status === 200 && !goodLoginText.includes(localEnv.MANAGER_PASSWORD), `status ${goodLogin.status}`);
const badLogin = await login('admin', 'wrong-password', loginIp);
record('POST /api/manager/auth (wrong password)', badLogin.status === 401, `status ${badLogin.status}`);

const limitIp = testIp();
const limitId = `matrix-limit-${Date.now()}`;
const limitStatuses = [];
for (let attempt = 0; attempt < 6; attempt += 1) limitStatuses.push((await login(limitId, 'wrong-password', limitIp)).status);
record('login limit: 5 failures then 429', limitStatuses.join(',') === '401,401,401,401,401,429', limitStatuses.join(','));
const otherIdSameIp = await login('admin', localEnv.MANAGER_PASSWORD, limitIp);
record('login limit: other ID on that address still logs in', otherIdSameIp.status === 200, `status ${otherIdSameIp.status}`);
const lockedIp = testIp();
for (let attempt = 0; attempt < 5; attempt += 1) await login('admin', 'wrong-password', lockedIp);
const correctWhileLocked = await login('admin', localEnv.MANAGER_PASSWORD, lockedIp);
record('login limit: correct password is refused while blocked', correctWhileLocked.status === 429, `status ${correctWhileLocked.status}`);
const sameIdOtherIp = await login('admin', localEnv.MANAGER_PASSWORD, testIp());
record('login limit: same ID from another address still logs in', sameIdOtherIp.status === 200, `status ${sameIdOtherIp.status}`);

for (const { name, pass, detail } of results) console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${detail}`);
// 현장 영수증함 (spec 2026-11-24-site-receipts): the phone needs sites, a site's full list needs estimates.
for (const who of ['missing', 'forged']) await expectStatus('GET', '/api/manager/receipts?mine=1', who, 401);
await expectStatus('GET', '/api/manager/receipts?mine=1', 'consult', 403);
await expectStatus('GET', '/api/manager/receipts?mine=1', 'sites', 200);
await expectStatus('GET', '/api/manager/receipts?sites=1', 'estimates', 403);
await expectStatus('GET', '/api/manager/receipts?sites=1', 'sites', 200);
await expectStatus('GET', `/api/manager/receipts?siteId=${firstSiteId}`, 'sites', 403);
await expectStatus('GET', `/api/manager/receipts?siteId=${firstSiteId}`, 'estimates', 200);
const matrixReceipt = {
  action: 'create',
  siteId: 'matrix-missing-site',
  photos: [{ id: '0'.repeat(16), pathname: `receipts/${'0'.repeat(24)}.jpg`, width: 1, height: 1 }],
  amount: '',
  memo: '',
};
await expectStatus('POST', '/api/manager/receipts', 'estimates', 403, matrixReceipt);
// A site that does not exist: nothing is written.
await expectStatus('POST', '/api/manager/receipts', 'sites', 404, matrixReceipt);
await expectStatus('POST', '/api/manager/receipts', 'sites', 400, { ...matrixReceipt, photos: [] });
await expectStatus('POST', '/api/manager/receipts', 'sites', 403, { action: 'setSkipped', id: `rc-${'0'.repeat(24)}`, skipped: true });

// 현장 대화방 (spec 2026-12-23-site-chat): staff with the sites permission only.
const matrixChat = { action: 'send', room: 'matrix-missing-site', id: `cm-${'0'.repeat(24)}`, text: '점검', photos: [] };
for (const who of ['missing', 'forged', 'expired']) await expectStatus('GET', '/api/manager/site-chat?summary=1', who, 401);
for (const who of ['none', 'consult', 'estimates']) await expectStatus('GET', '/api/manager/site-chat?summary=1', who, 403);
await expectStatus('GET', '/api/manager/site-chat?summary=1', 'sites', 200);
await expectStatus('GET', '/api/manager/site-chat?room=matrix-missing-site', 'sites', 404);
await expectStatus('POST', '/api/manager/site-chat', 'missing', 401, matrixChat);
await expectStatus('POST', '/api/manager/site-chat', 'estimates', 403, matrixChat);
await expectStatus('POST', '/api/manager/site-chat', 'sites', 400, { ...matrixChat, text: '' });
// A site that does not exist: nothing is written.
await expectStatus('POST', '/api/manager/site-chat', 'sites', 409, matrixChat);

const failed = results.filter((result) => !result.pass).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
