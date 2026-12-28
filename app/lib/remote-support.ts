// 원격 지원 (asked for by the 대표 on 2026-12-28): the 대표 and a staff member are on the phone, and Windows' own 빠른 지원
// (Quick Assist) shows and controls the staff member's PC. Our page only opens it and says what to press on each side;
// nothing about a session passes through our server. Pure, no imports, so the Node tests load it directly.

// Opens 빠른 지원 on Windows 10 and 11. Microsoft does not document this address, so the panel also names Ctrl + Windows + Q.
export const REMOTE_SUPPORT_URL = 'ms-quick-assist:';

// Words between two * are shown bold.
export type RemoteSupportGuide = { side: string; steps: string[]; note: string };

const HELPER: RemoteSupportGuide = {
  side: '도와주는 쪽',
  steps: [
    '[다른 사용자 지원]을 누르고 Microsoft 계정으로 로그인해요.',
    '나온 *6자리 코드*를 전화로 불러 줘요.',
    '직원이 허용하면 화면이 보여요. 대신 고치려면 *[제어권 요청]*을 눌러요.',
  ],
  note: '대신 고친 내용은 직원 이름으로 저장돼요.',
};

const HELPED: RemoteSupportGuide = {
  side: '도움받는 쪽',
  steps: ['전화로 들은 *6자리 코드*를 넣고 [제출]을 눌러요.', '화면을 보여 줄지 물으면 *[허용]*을 눌러요.', '대신 고쳐 줄 때는 [허용]을 한 번 더 눌러요.'],
  note: '내 PC 화면 전체가 보여요. 개인 창은 먼저 닫아 주세요. 모르는 사람이 부르는 코드는 절대 넣지 마세요.',
};

// Anyone who is not known to be a 총괄 관리자 gets the helped side: it is the one with the warning about strangers.
export const remoteSupportGuide = (role: string | undefined): RemoteSupportGuide => (role === 'admin' ? HELPER : HELPED);
