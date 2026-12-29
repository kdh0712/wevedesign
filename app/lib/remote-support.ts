// 원격 지원 (asked for by the 대표 on 2026-12-28, without a code to read out since 2026-12-29): a staff member presses
// 원격 요청하기, the 총괄 관리자 sees the name and presses 연결하기, and RustDesk on both PCs does the rest once the staff
// member presses 수락. Our server only carries the request; the screen itself never passes through it.
// Pure, no imports, so the Node tests load it directly.

export const REMOTE_REQUEST_MINUTES = 10;
// How long a downloaded setup file may still report its PC number.
export const REMOTE_SETUP_MINUTES = 60;

export type RemoteRequestFrom = 'estimate' | 'office';
export type RemoteRequestState = 'waiting' | 'calling';

// One row of the 총괄 관리자's list.
export type RemoteRequestRow = { id: string; name: string; pc: string; from: RemoteRequestFrom; state: RemoteRequestState; minutes: number };

// The Windows installer of a version that knows ?request-approval (1.5.3 and later).
export const RUSTDESK_DOWNLOAD_URL = 'https://github.com/rustdesk/rustdesk/releases/download/1.5.5/rustdesk-1.5.5-x86_64.exe';
// As GitHub states it for that file. Change both together.
export const RUSTDESK_DOWNLOAD_SHA256 = '24102101febd3cecd44a31b015c36221bb21bd5369a580435252b43353888cd9';

// On its own this address only opens RustDesk's main window (and starts it when it was off).
export const RUSTDESK_OPEN_URL = 'rustdesk://';

// RustDesk's PC number ('ID'): made from the PC's network card, usually 9 digits but sometimes fewer, or 10 when taken.
export function parsePcNumber(typed: unknown): { ok: true; pc: string } | { ok: false; error: string } {
  const pc = typeof typed === 'string' ? typed.normalize('NFKC').replace(/[\s\u200b\ufeff-]/g, '') : '';
  if (!pc) return { ok: false, error: 'RustDesk에 보이는 내 PC 번호를 넣어 주세요.' };
  if (!/^\d+$/.test(pc)) return { ok: false, error: '숫자만 넣어 주세요. 비밀번호가 아니라 그 위에 있는 번호예요.' };
  if (pc.length < 6 || pc.length > 10) return { ok: false, error: `PC 번호는 보통 9~10자리예요. 지금은 ${pc.length}자리예요.` };
  if (pc.startsWith('0')) return { ok: false, error: '번호가 맞는지 RustDesk에서 다시 확인해 주세요.' };
  return { ok: true, pc };
}

// '123 456 789', as RustDesk shows it.
export const formatPcNumber = (pc: string) => pc.replace(/\B(?=(\d{3})+$)/g, ' ');

// Opens RustDesk on the other PC's number and asks that PC for approval, so nobody types a password.
export const remoteConnectUrl = (pc: string) => `rustdesk://${pc}?request-approval=true`;

export function isRemoteRequestLive(request: { touchedAt: string }, nowMs: number): boolean {
  const touched = Date.parse(request.touchedAt);
  return Number.isFinite(touched) && nowMs - touched < REMOTE_REQUEST_MINUTES * 60_000;
}

// How long an open panel waits before asking the server again. Quick while a staff member may still be installing RustDesk;
// a panel forgotten open slows down, so it costs little.
export const remotePollMs = (openForMs: number) => (openForMs < 30 * 60_000 ? 3000 : 15000);

export const agoText = (minutes: number) => (minutes < 1 ? '방금 요청' : `${minutes}분 전 요청`);

export const sentFromText = (from: RemoteRequestFrom) => (from === 'estimate' ? '견적 화면에서 보냄' : '관리 화면에서 보냄');

// '연결이 안 되나요?': what the 총괄 관리자 sees (RustDesk's own words, ' · ' between two ways of saying it) and what to do about
// it. The public server's messages are English whatever the program's language.
export const REMOTE_FAILURES: ReadonlyArray<{ shows: string; fix: string }> = [
  { shows: '아무것도 안 열림', fix: '이 PC에 RustDesk가 있는지 확인해 주세요.' },
  { shows: 'connection is not allowed · 로그인하라고 나옴', fix: '이 PC에 우리 회사 설정이 없어요. 아래 설치 파일을 받아 더블클릭해 주세요. 로그인은 하지 않아도 돼요.' },
  { shows: 'target device is offline · 오프라인입니다', fix: '직원의 RustDesk 창 아래쪽에 [준비 완료]가 보이는지, PC 번호가 맞는지 물어봐 주세요. 안 보이면 [RustDesk 켜기]를 눌러 달라고 해 주세요.' },
  { shows: 'ID가 존재하지 않습니다', fix: '직원 PC에서 설치 파일을 실행했는지, PC 번호가 맞는지 물어봐 주세요. 직원 화면의 [요청 취소] → [바꾸기]에서 받을 수 있어요.' },
  { shows: '키가 일치하지 않습니다', fix: '이 PC에서 설치 파일을 다시 받아 더블클릭해 주세요.' },
  { shows: '계속 기다리는 중', fix: '직원 화면에서 [수락] 창을 찾아 달라고 해 주세요. 다른 창 뒤에 있을 수 있어요.' },
  { shows: '피어가 수동으로 닫았습니다', fix: '직원이 거부했거나 창을 닫았어요. [다시 연결하기]를 눌러 주세요.' },
  { shows: '비밀번호를 물음', fix: '두 PC의 RustDesk를 새 버전으로 업데이트해 주세요.' },
  { shows: '시간 초과 · 서버 연결에 실패', fix: '두 PC의 인터넷을 확인해 주세요. 그대로면 휴대폰 핫스팟으로 해 보세요.' },
];
