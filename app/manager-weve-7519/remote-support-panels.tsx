'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { MANAGER_SESSION_STORAGE_KEY, parseStoredSession } from '../lib/manager-session-storage';
import {
  REMOTE_FAILURES,
  REMOTE_REQUEST_MINUTES,
  RUSTDESK_DOWNLOAD_URL,
  RUSTDESK_OPEN_URL,
  agoText,
  formatPcNumber,
  parsePcNumber,
  remoteConnectUrl,
  remotePollMs,
  sentFromText,
  type RemoteRequestRow,
  type RemoteRequestState,
} from '../lib/remote-support';

// The two sides of the 원격 지원 panel (remote-support-button.tsx). Mounted only while the panel is open, so nothing is asked
// of the server when it is closed.

export const REMOTE_SUPPORT_FRAME = 'remote-support-opener';
const PC_STORAGE_KEY = 'weve-remote-pc';
const API = '/api/manager/remote-support';

type Answer<T> = { ok: true; data: T } | { ok: false; error: string };

async function call<T>(path: string, body?: unknown): Promise<Answer<T>> {
  const token = parseStoredSession(window.sessionStorage.getItem(MANAGER_SESSION_STORAGE_KEY), Date.now())?.token;
  if (!token) return { ok: false, error: '로그인이 끝났어요. 다시 로그인한 뒤 눌러 주세요.' };
  try {
    const response = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: 'no-store',
      // A stuck connection must not leave the button waiting for ever.
      signal: AbortSignal.timeout(15000),
    });
    const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
    if (response.ok && data) return { ok: true, data };
    return { ok: false, error: data?.error || '서버가 답하지 않았어요. 잠시 뒤 다시 눌러 주세요.' };
  } catch {
    return { ok: false, error: '인터넷 연결을 확인하고 다시 눌러 주세요.' };
  }
}

// Runs tick now and again while the panel is open and the page is visible. One run at a time.
function usePolling(tick: () => Promise<void>, on: boolean) {
  useEffect(() => {
    if (!on) return;
    const openedAt = Date.now();
    let timer = 0;
    let stopped = false;
    let running = false;
    const run = async () => {
      if (running) return;
      window.clearTimeout(timer);
      running = true;
      if (!document.hidden) await tick();
      running = false;
      if (!stopped) timer = window.setTimeout(run, remotePollMs(Date.now() - openedAt));
    };
    const onVisible = () => {
      if (!document.hidden) void run();
    };
    void run();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [tick, on]);
}

const readPc = () => {
  try {
    const stored = parsePcNumber(window.localStorage.getItem(PC_STORAGE_KEY) ?? '');
    return stored.ok ? stored.pc : '';
  } catch {
    return '';
  }
};

function Frame({ side, children }: { side: string; children: ReactNode }) {
  return (
    <>
      <div className="flex items-center justify-between border-b border-[#edf2f5] px-4 py-3">
        <p className="text-base font-bold">원격 지원</p>
        <span className="text-xs font-semibold text-[#60717d]">{side}</span>
      </div>
      <div className="grid gap-3 p-4">{children}</div>
    </>
  );
}

function Step({ number, done, children }: { number: number; done?: boolean; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[24px_1fr] gap-2.5 text-sm leading-6">
      <span
        aria-hidden="true"
        className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${done ? 'bg-[#e4f4ea] text-[#1f7a45]' : 'bg-[#edf8fb] text-[#1d6d7b]'}`}
      >
        {done ? <Check size={14} strokeWidth={3} /> : number}
      </span>
      <span className="break-keep">{children}</span>
    </li>
  );
}

const Problem = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="break-keep rounded-md bg-[#fdeeec] px-3 py-2 text-sm font-medium leading-6 text-[#a3352b]">
    {children}
  </p>
);
const Warning = ({ children }: { children: ReactNode }) => (
  <p className="break-keep rounded-md bg-[#fff8e1] px-3 py-2 text-xs font-medium leading-5 text-[#7a5613]">{children}</p>
);
const Small = ({ children }: { children: ReactNode }) => <p className="break-keep text-xs leading-5 text-[#4d5d66]">{children}</p>;

const linkStyle = 'font-semibold text-[#1d6d7b] underline underline-offset-2';
const InstallLink = () => (
  <a href={RUSTDESK_DOWNLOAD_URL} target="_blank" rel="noreferrer" className={linkStyle}>
    설치 파일 받기
  </a>
);

// The staff side: once per PC its RustDesk number, then one button.
export function RemoteHelpedPanel() {
  const [pc, setPc] = useState(readPc);
  const [typing, setTyping] = useState(() => !readPc());
  const [typed, setTyped] = useState(() => formatPcNumber(readPc()));
  const [state, setState] = useState<RemoteRequestState | null>(null);
  const [problem, setProblem] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  // Counts what the person pressed: an answer to a question asked before that no longer counts.
  const actions = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;

  const check = useCallback(async () => {
    const asked = actions.current;
    const answer = await call<{ request: { state: RemoteRequestState } | null }>(`${API}?pc=${pc}`);
    if (asked !== actions.current) return;
    if (!answer.ok) {
      // Before anything was sent a failed look is not worth a message: pressing the button says what is wrong.
      if (stateRef.current) setProblem('지금 상태를 못 불러오고 있어요. RustDesk 창이 뜨면 그대로 [수락]을 눌러도 돼요.');
      return;
    }
    const next = answer.data.request?.state ?? null;
    if (stateRef.current && !next) setNotice(`${REMOTE_REQUEST_MINUTES}분이 지나 요청이 끝났어요. 더 필요하면 다시 눌러 주세요.`);
    if (stateRef.current || next) setProblem('');
    setState(next);
  }, [pc]);
  usePolling(check, Boolean(pc) && !typing);

  const send = async (action: 'ask' | 'cancel') => {
    actions.current += 1;
    const mine = actions.current;
    setBusy(true);
    setProblem('');
    setNotice('');
    const from = window.location.pathname.includes('/estimate') ? 'estimate' : 'office';
    const answer = await call<{ request: { state: RemoteRequestState } | null }>(API, { action, pc, from });
    if (mine !== actions.current) return;
    // A look that left while this was on its way may carry the state from before it.
    actions.current += 1;
    setBusy(false);
    if (answer.ok) setState(answer.data.request?.state ?? null);
    else setProblem(answer.error);
  };

  const savePc = (event: FormEvent) => {
    event.preventDefault();
    const parsed = parsePcNumber(typed);
    if (!parsed.ok) return setProblem(parsed.error);
    try {
      window.localStorage.setItem(PC_STORAGE_KEY, parsed.pc);
    } catch {
      // Not kept on this PC; it still works until the panel closes.
    }
    setProblem('');
    setNotice('');
    setPc(parsed.pc);
    setTyped(formatPcNumber(parsed.pc));
    setTyping(false);
  };

  if (typing) {
    return (
      <Frame side={pc ? 'PC 번호 바꾸기' : '처음 한 번만'}>
        <ol className="grid gap-2.5">
          <Step number={1}>
            RustDesk를 설치해요. <InstallLink />
            <br />
            받은 파일을 열고 왼쪽의 <b>[설치하기]</b>를 눌러요.
          </Step>
          <Step number={2}>
            RustDesk를 열면 왼쪽 위에 보이는 <b>내 PC 번호(ID)</b>를 넣어요.
          </Step>
        </ol>
        <form onSubmit={savePc} className="flex gap-2">
          <input
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            aria-label="내 PC 번호"
            inputMode="numeric"
            autoComplete="off"
            placeholder="123 456 789"
            className="min-w-0 flex-1 rounded-md border border-[#d5dde2] px-3 py-2.5 text-base font-semibold outline-none focus:border-[#38a9bd]"
          />
          <button type="submit" className="shrink-0 rounded-md bg-[#f1c76a] px-4 py-2.5 text-sm font-semibold hover:bg-[#ebbd57]">
            저장
          </button>
        </form>
        {problem && <Problem>{problem}</Problem>}
        <Small>이 PC에서 한 번만 넣으면 다음부터는 묻지 않아요.</Small>
      </Frame>
    );
  }

  if (state) {
    const calling = state === 'calling';
    return (
      <Frame side="도움받는 쪽">
        <ol className="grid gap-2.5" aria-live="polite">
          <Step number={1} done>
            대표님께 요청을 보냈어요.
          </Step>
          <Step number={2} done={calling}>
            {calling ? '대표님이 [연결하기]를 눌렀어요.' : '대표님이 [연결하기]를 누르기를 기다리고 있어요.'}
          </Step>
          <Step number={3}>
            {calling ? '곧 뜨는' : '그다음 뜨는'} RustDesk 창에서 <b>[수락]</b>을 눌러 주세요.
          </Step>
        </ol>
        {problem && <Problem>{problem}</Problem>}
        <Warning>대표님과 통화 중이 아니라면 [수락]을 누르지 마세요.</Warning>
        <Small>
          창이 안 뜨면{' '}
          <a href={RUSTDESK_OPEN_URL} target={REMOTE_SUPPORT_FRAME} className={linkStyle}>
            RustDesk 켜기
          </a>
          를 누르고, 다른 창 뒤에 있는지도 봐 주세요.
        </Small>
        <button
          type="button"
          disabled={busy}
          onClick={() => void send('cancel')}
          className="rounded-md border border-[#d5dde2] bg-white px-4 py-2.5 text-sm font-semibold hover:bg-[#f7fafb] disabled:opacity-60"
        >
          요청 취소
        </button>
      </Frame>
    );
  }

  return (
    <Frame side="도움받는 쪽">
      {notice && <Warning>{notice}</Warning>}
      {problem && <Problem>{problem}</Problem>}
      <button
        type="button"
        disabled={busy}
        onClick={() => void send('ask')}
        className="rounded-md bg-[#f1c76a] px-4 py-3 text-base font-semibold hover:bg-[#ebbd57] disabled:opacity-60"
      >
        {busy ? '보내는 중' : problem ? '다시 보내기' : '원격 요청하기'}
      </button>
      <Small>
        누르면 대표님의 [원격 지원]에 바로 보여요. 이 PC 번호 {formatPcNumber(pc)} ·{' '}
        <button
          type="button"
          onClick={() => {
            setProblem('');
            setTyping(true);
          }}
          className={linkStyle}
        >
          바꾸기
        </button>
      </Small>
      <Warning>내 PC 화면 전체가 보여요. 개인 창은 먼저 닫아 주세요.</Warning>
    </Frame>
  );
}

// The 총괄 관리자 side: who is asking, and a button per person.
export function RemoteHelperPanel() {
  // null until the first answer.
  const [requests, setRequests] = useState<RemoteRequestRow[] | null>(null);
  const [problem, setProblem] = useState('');
  // Why the last 연결하기 did not reach the staff member's screen. Kept until the next one: the list below moves on by itself.
  const [missed, setMissed] = useState('');

  const check = useCallback(async () => {
    const answer = await call<{ requests: RemoteRequestRow[] }>(API);
    if (answer.ok) setRequests(answer.data.requests);
    setProblem(answer.ok ? '' : answer.error);
  }, []);
  usePolling(check, true);

  // RustDesk opens from the link itself; this only tells the staff member's screen.
  const connect = async (row: RemoteRequestRow) => {
    setMissed('');
    setRequests((rows) => rows?.map((item) => (item.id === row.id ? { ...item, state: 'calling' } : item)) ?? null);
    const answer = await call(API, { action: 'call', id: row.id });
    if (!answer.ok) setMissed(answer.error);
  };

  const sameName = (row: RemoteRequestRow) => (requests ?? []).filter((item) => item.name === row.name).length > 1;

  return (
    <Frame side="도와주는 쪽">
      {(missed || problem) && <Problem>{missed || problem}</Problem>}
      {requests === null && !problem && <Small>요청을 불러오고 있어요.</Small>}
      {requests?.length === 0 && (
        <>
          <p className="break-keep text-sm leading-6">
            아직 들어온 요청이 없어요. 직원에게 <b>[원격 지원] → [원격 요청하기]</b>를 눌러 달라고 해 주세요. 누르면 여기에 바로 보여요.
          </p>
          <Small>
            이 PC에도 RustDesk가 있어야 해요. 없으면 <InstallLink />
          </Small>
        </>
      )}
      {Boolean(requests?.length) && (
        <>
          <ul className="grid gap-2" aria-live="polite">
            {requests!.map((row) => (
              <li key={row.id} className="flex items-center gap-3 rounded-lg border border-[#38a9bd] bg-[#edf8fb] px-3.5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-bold">{row.name}</p>
                  <p className="break-keep text-xs leading-5 text-[#4d5d66]">
                    {row.state === 'calling' ? '직원이 [수락]하기를 기다려요' : `${agoText(row.minutes)} · ${sentFromText(row.from)}`}
                    {sameName(row) && ` · PC ${formatPcNumber(row.pc)}`}
                  </p>
                </div>
                <a
                  href={remoteConnectUrl(row.pc)}
                  target={REMOTE_SUPPORT_FRAME}
                  onClick={() => void connect(row)}
                  className="shrink-0 rounded-md bg-[#f1c76a] px-4 py-2.5 text-sm font-bold hover:bg-[#ebbd57]"
                >
                  {row.state === 'calling' ? '다시 연결하기' : '연결하기'}
                </a>
              </li>
            ))}
          </ul>
          <Small>누르면 RustDesk가 열리고, 직원이 [수락]하면 화면이 보여요. 브라우저가 열지 물으면 허락해 주세요.</Small>
          <div className="grid gap-2 border-t border-[#edf2f5] pt-3">
            <p className="text-sm font-bold">연결이 안 되나요?</p>
            <dl className="grid gap-2">
              {REMOTE_FAILURES.map((failure) => (
                <div key={failure.shows} className="grid grid-cols-[132px_1fr] gap-2.5 text-xs leading-5">
                  <dt className="break-keep font-semibold text-[#7a5613]">{failure.shows}</dt>
                  <dd className="break-keep">{failure.fix}</dd>
                </div>
              ))}
            </dl>
          </div>
        </>
      )}
    </Frame>
  );
}
