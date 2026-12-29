'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { MANAGER_SESSION_STORAGE_KEY, parseStoredSession } from '../lib/manager-session-storage';
import {
  REMOTE_FAILURES,
  REMOTE_REQUEST_MINUTES,
  REMOTE_SETUP_MINUTES,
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
const SETUP_STORAGE_KEY = 'weve-remote-setup';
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

const keepPc = (pc: string) => {
  try {
    window.localStorage.setItem(PC_STORAGE_KEY, pc);
  } catch {
    // Not kept on this PC; it still works until the panel closes.
  }
};

// The setup file this browser downloaded and has not heard from yet. Kept, so the number still arrives after a reload.
const readPendingSetup = () => {
  try {
    const stored = JSON.parse(window.localStorage.getItem(SETUP_STORAGE_KEY) ?? 'null') as { id?: unknown; at?: unknown } | null;
    // As long as the server keeps the answer: the file may report in its last minute, with this panel closed.
    const fresh = typeof stored?.at === 'number' && Date.now() - stored.at < 2 * REMOTE_SETUP_MINUTES * 60_000;
    return fresh && typeof stored?.id === 'string' ? stored.id : '';
  } catch {
    return '';
  }
};
const keepPendingSetup = (id: string) => {
  try {
    if (id) window.localStorage.setItem(SETUP_STORAGE_KEY, JSON.stringify({ id, at: Date.now() }));
    else window.localStorage.removeItem(SETUP_STORAGE_KEY);
  } catch {
    // Not kept; the panel waits for the number as long as it stays open.
  }
};

function saveFile(name: string, base64: string) {
  const bytes = Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));
  const address = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  const link = document.createElement('a');
  link.href = address;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(address), 60_000);
}

// The setup file: downloads it, then waits until it has run on this PC and reported the PC's number.
function useSetupFile(onReady: (pc: string) => void) {
  const [pending, setPending] = useState(readPendingSetup);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState('');
  const latest = useRef({ pending, onReady });
  latest.current = { pending, onReady };

  const wait = (id: string) => {
    keepPendingSetup(id);
    setPending(id);
  };

  const check = useCallback(async () => {
    const answer = await call<{ pc: string | null }>(`${API}?setup=${pending}`);
    // A failed look is not worth a message: the file's own window says what went wrong on this PC.
    if (!answer.ok || !answer.data.pc || latest.current.pending !== pending) return;
    keepPc(answer.data.pc);
    keepPendingSetup('');
    setPending('');
    latest.current.onReady(answer.data.pc);
  }, [pending]);
  usePolling(check, Boolean(pending));

  const request = async () => {
    setBusy(true);
    setProblem('');
    setCopied(false);
    const answer = await call<{ id: string; name: string; file: string; settings: string }>(API, { action: 'setup', id: pending });
    setBusy(false);
    if (answer.ok) return answer.data;
    setProblem(answer.error);
    return null;
  };

  const download = async () => {
    const setup = await request();
    if (!setup) return;
    saveFile(setup.name, setup.file);
    wait(setup.id);
  };

  const copySettings = async () => {
    const setup = await request();
    if (!setup) return;
    try {
      await navigator.clipboard.writeText(setup.settings);
      setCopied(true);
    } catch {
      setProblem('복사하지 못했어요. 한 번 더 눌러 주세요.');
    }
  };

  return { waiting: Boolean(pending), busy, copied, problem, download, copySettings, forget: () => wait(''), clearProblem: () => setProblem('') };
}

// says is read out by a screen reader when it changes. When what is shown changes (view) and the pressed button went away
// with it, the keyboard goes on from the title instead of the top of the page.
function Frame({ side, view, says, children }: { side: string; view: string; says: string; children: ReactNode }) {
  const title = useRef<HTMLParagraphElement | null>(null);
  const shown = useRef(view);
  useEffect(() => {
    if (shown.current === view) return;
    shown.current = view;
    if (!document.activeElement || document.activeElement === document.body) title.current?.focus();
  }, [view]);
  return (
    <>
      <div className="flex items-center justify-between border-b border-[#edf2f5] px-4 py-3">
        <p ref={title} tabIndex={-1} className="text-base font-bold outline-none">
          원격 지원
        </p>
        <span className="text-xs font-semibold text-[#60717d]">{side}</span>
      </div>
      <p role="status" className="sr-only">
        {says}
      </p>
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
const Ready = () => (
  <p className="flex items-center gap-2 break-keep rounded-md bg-[#e4f4ea] px-3 py-2 text-sm font-semibold leading-6 text-[#1f7a45]">
    <Check size={16} strokeWidth={3} aria-hidden="true" />
    <span>이 PC의 준비가 끝났어요.</span>
  </p>
);

type SetupFile = ReturnType<typeof useSetupFile>;

// What the setup file does, by hand: for a PC where an antivirus or the browser does not let the file through.
const ByHandSteps = ({ setup }: { setup: SetupFile }) => (
  <>
    <Step number={1}>
      RustDesk를 설치해요.{' '}
      <a href={RUSTDESK_DOWNLOAD_URL} target="_blank" rel="noreferrer" className={linkStyle}>
        RustDesk 받기
      </a>
      <br />
      받은 파일을 열고 왼쪽의 <b>[설치하기]</b>를 눌러요.
    </Step>
    <Step number={2} done={setup.copied}>
      우리 회사 설정을 넣어요.{' '}
      <button type="button" disabled={setup.busy} onClick={() => void setup.copySettings()} className={linkStyle}>
        {setup.copied ? '복사했어요' : '설정 복사하기'}
      </button>
      <br />
      RustDesk의 <b>설정 → 네트워크 → ID/릴레이 서버</b>를 열어 위쪽의 붙여넣기 아이콘과 <b>[확인]</b>을 눌러요.
    </Step>
  </>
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
  const [byHand, setByHand] = useState(false);
  const [ready, setReady] = useState(false);
  // Counts what the person pressed: an answer to a question asked before that no longer counts.
  const actions = useRef(0);
  const sending = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  const setup = useSetupFile((number) => {
    // A request sent with the number from before would stay on the 총괄 관리자's list, out of reach from here.
    if (stateRef.current && number !== pc) {
      void call(API, { action: 'cancel', pc });
      setState(null);
    }
    setPc(number);
    type(false, number);
    setReady(true);
  });

  const check = useCallback(async () => {
    // While a press is on its way the server may still answer with the state from before it.
    if (sending.current) return;
    const asked = actions.current;
    const answer = await call<{ request: { state: RemoteRequestState } | null }>(`${API}?pc=${pc}`);
    if (asked !== actions.current) return;
    if (!answer.ok) {
      // Before anything was sent a failed look is not worth a message: pressing the button says what is wrong.
      if (stateRef.current) setProblem('지금 상태를 못 불러오고 있어요. RustDesk 창이 뜨면 그대로 [수락]을 눌러도 돼요.');
      return;
    }
    const next = answer.data.request?.state ?? null;
    if (stateRef.current && !next) setNotice(`요청이 끝났어요. 보낸 뒤 ${REMOTE_REQUEST_MINUTES}분이 지나면 끝나요. 더 필요하면 다시 눌러 주세요.`);
    if (stateRef.current || next) setProblem('');
    setState(next);
  }, [pc]);
  usePolling(check, Boolean(pc) && !typing);

  const send = async (action: 'ask' | 'cancel') => {
    if (sending.current) return;
    sending.current = true;
    actions.current += 1;
    setBusy(true);
    setProblem('');
    setNotice('');
    const from = window.location.pathname.includes('/estimate') ? 'estimate' : 'office';
    const answer = await call<{ request: { state: RemoteRequestState } | null }>(API, { action, pc, from });
    sending.current = false;
    setBusy(false);
    if (answer.ok) setState(answer.data.request?.state ?? null);
    else setProblem(answer.error);
  };

  // RustDesk starts with the request: when it is off, this PC cannot be reached and the 총괄 관리자 only sees 'offline'.
  const ask = () => {
    if (sending.current) return;
    setReady(false);
    window.open(RUSTDESK_OPEN_URL, REMOTE_SUPPORT_FRAME);
    void send('ask');
  };

  const savePc = (event: FormEvent) => {
    event.preventDefault();
    const parsed = parsePcNumber(typed);
    if (!parsed.ok) return setProblem(parsed.error);
    keepPc(parsed.pc);
    setup.forget();
    setPc(parsed.pc);
    type(false, parsed.pc);
  };

  // Opens or closes the number field. A look still on its way is about the number from before.
  const type = (on: boolean, number = pc) => {
    actions.current += 1;
    setProblem('');
    setup.clearProblem();
    setNotice('');
    setTyped(formatPcNumber(number));
    setTyping(on);
    setByHand(false);
    setReady(false);
  };

  if (typing && !pc && !byHand) {
    return (
      <Frame side="처음 한 번만" view="setup" says={setup.waiting ? '설치 파일을 받았어요. 받은 파일을 더블클릭해 주세요.' : ''}>
        <button
          type="button"
          disabled={setup.busy}
          onClick={() => void setup.download()}
          className={`rounded-md px-4 py-3 text-base font-semibold disabled:opacity-60 ${setup.waiting ? 'border border-[#d5dde2] bg-white hover:bg-[#f7fafb]' : 'bg-[#f1c76a] hover:bg-[#ebbd57]'}`}
        >
          {setup.busy ? '준비하는 중' : setup.waiting ? '설치 파일 다시 받기' : '설치 파일 받기'}
        </button>
        {setup.problem && <Problem>{setup.problem}</Problem>}
        <ol className="grid gap-2.5">
          <Step number={1}>
            받은 파일을 <b>더블클릭</b>해요.
            <br />
            <span className="text-xs text-[#4d5d66]">
              파란 &lsquo;Windows의 PC 보호&rsquo; 창이 뜨면 <b>추가 정보 → 실행</b>
            </span>
          </Step>
          <Step number={2}>
            변경을 허용할지 물으면 <b>[예]</b>를 눌러요.
          </Step>
          <Step number={3}>1~2분 기다리면 이 화면이 저절로 바뀌어요.</Step>
        </ol>
        <Small>
          설치, 회사 설정, PC 번호 등록까지 저절로 돼요. 안 되면{' '}
          <button type="button" onClick={() => setByHand(true)} className={linkStyle}>
            직접 하기
          </button>
        </Small>
      </Frame>
    );
  }

  if (typing) {
    return (
      <Frame side={pc ? 'PC 번호 바꾸기' : '직접 하기'} view="number" says={setup.copied ? '설정을 복사했어요.' : ''}>
        {pc ? (
          <p className="break-keep text-sm leading-6">
            RustDesk를 열면 왼쪽 위에 보이는 <b>내 PC 번호(ID)</b>를 넣어요.
          </p>
        ) : (
          <ol className="grid gap-2.5">
            <ByHandSteps setup={setup} />
            <Step number={3}>
              RustDesk를 열면 왼쪽 위에 보이는 <b>내 PC 번호(ID)</b>를 넣어요.
            </Step>
          </ol>
        )}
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
          {pc && (
            <button type="button" onClick={() => type(false)} className="shrink-0 rounded-md border border-[#d5dde2] px-3 py-2.5 text-sm font-semibold hover:bg-[#f7fafb]">
              취소
            </button>
          )}
        </form>
        {(problem || setup.problem) && <Problem>{problem || setup.problem}</Problem>}
        {pc ? (
          <Small>
            연결이 안 되면{' '}
            <button type="button" disabled={setup.busy} onClick={() => void setup.download()} className={linkStyle}>
              설치 파일
            </button>
            을 받아 더블클릭해 주세요. {setup.waiting ? '끝나면 이 화면이 저절로 바뀌어요.' : '회사 설정과 PC 번호를 다시 맞춰 줘요.'}
          </Small>
        ) : (
          <Small>
            이 PC에서 한 번만 하면 다음부터는 묻지 않아요.{' '}
            <button type="button" onClick={() => type(true, '')} className={linkStyle}>
              설치 파일로 하기
            </button>
          </Small>
        )}
      </Frame>
    );
  }

  if (state) {
    const calling = state === 'calling';
    return (
      <Frame
        side="도움받는 쪽"
        view="sent"
        says={calling ? '대표님이 연결하기를 눌렀어요. RustDesk 창에서 수락을 눌러 주세요.' : '대표님께 요청을 보냈어요. 기다려 주세요.'}
      >
        <ol className="grid gap-2.5">
          <Step number={1} done>
            대표님께 요청을 보냈어요.
            <br />
            <span className="text-xs text-[#4d5d66]">
              이 PC 번호 <b>{formatPcNumber(pc)}</b> · RustDesk에 보이는 번호와 같아야 해요.
            </span>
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
          RustDesk 창 아래쪽에 <b>[준비 완료]</b>가 보여야 연결돼요. 창이 안 뜨면{' '}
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
    <Frame side="도움받는 쪽" view="ask" says={ready ? '이 PC의 준비가 끝났어요.' : notice}>
      {ready && <Ready />}
      {notice && <Warning>{notice}</Warning>}
      {problem && <Problem>{problem}</Problem>}
      <button
        type="button"
        disabled={busy}
        onClick={ask}
        className="rounded-md bg-[#f1c76a] px-4 py-3 text-base font-semibold hover:bg-[#ebbd57] disabled:opacity-60"
      >
        {busy ? '보내는 중' : problem ? '다시 보내기' : '원격 요청하기'}
      </button>
      <Small>
        누르면 RustDesk가 켜지고, 대표님의 [원격 지원]에 바로 보여요. 브라우저가 RustDesk를 열지 물으면 허락해 주세요.
      </Small>
      <Small>
        이 PC 번호 {formatPcNumber(pc)} ·{' '}
        <button type="button" onClick={() => type(true)} className={linkStyle}>
          바꾸기
        </button>
      </Small>
      <Warning>내 PC 화면 전체가 보여요. 개인 창은 먼저 닫아 주세요.</Warning>
    </Frame>
  );
}

// The 총괄 관리자 side: who is asking, and a button per person. onAskForHelp turns to the other side, for someone signed in as
// a 총괄 관리자 whose own PC needs help.
export function RemoteHelperPanel({ onAskForHelp }: { onAskForHelp: () => void }) {
  // null until the first answer.
  const [requests, setRequests] = useState<RemoteRequestRow[] | null>(null);
  const [problem, setProblem] = useState('');
  const [ready, setReady] = useState(false);
  const [byHand, setByHand] = useState(false);
  const setup = useSetupFile(() => setReady(true));
  // Why the last 연결하기 did not reach the staff member's screen. Kept until that person is on the list again or the next one.
  const [missed, setMissed] = useState<{ id: string; error: string } | null>(null);
  // Counts the presses: a list asked for before one, or while it is on its way, still has the state from before it.
  const actions = useRef(0);
  const sending = useRef(0);

  const check = useCallback(async () => {
    if (sending.current) return;
    const asked = actions.current;
    const answer = await call<{ requests: RemoteRequestRow[] }>(API);
    if (asked !== actions.current) return;
    if (answer.ok) {
      setRequests(answer.data.requests);
      setMissed((last) => (last && answer.data.requests.some((row) => row.id === last.id) ? null : last));
    }
    setProblem(answer.ok ? '' : answer.error);
  }, []);
  usePolling(check, true);

  // RustDesk opens from the link itself; this only tells the staff member's screen.
  const connect = async (row: RemoteRequestRow) => {
    actions.current += 1;
    sending.current += 1;
    setMissed(null);
    setRequests((rows) => rows?.map((item) => (item.id === row.id ? { ...item, state: 'calling' } : item)) ?? null);
    const answer = await call(API, { action: 'call', id: row.id });
    sending.current -= 1;
    if (!answer.ok) setMissed({ id: row.id, error: answer.error });
  };

  const setupLink = (
    <button
      type="button"
      disabled={setup.busy}
      onClick={() => {
        setReady(false);
        void setup.download();
      }}
      className={linkStyle}
    >
      설치 파일
    </button>
  );
  const setupNews = (
    <>
      {ready && <Ready />}
      {setup.problem && <Problem>{setup.problem}</Problem>}
      {setup.waiting && <Warning>받은 파일을 더블클릭하고 [예]를 눌러 주세요. 끝나면 여기에 알려 드려요.</Warning>}
    </>
  );

  return (
    <Frame
      side="도와주는 쪽"
      view="list"
      says={requests?.length ? `원격 요청: ${requests.map((row) => row.name).join(', ')}` : ready ? '이 PC의 준비가 끝났어요.' : ''}
    >
      {(missed || problem) && <Problem>{missed?.error || problem}</Problem>}
      {requests === null && !problem && <Small>요청을 불러오고 있어요.</Small>}
      {requests?.length === 0 && (
        <>
          <p className="break-keep text-sm leading-6">
            아직 들어온 요청이 없어요. 직원에게 <b>[원격 지원] → [원격 요청하기]</b>를 눌러 달라고 해 주세요. 누르면 여기에 바로 보여요.
          </p>
          {setupNews}
          <Small>
            이 PC에서 처음이면 {setupLink}을 받아 더블클릭해 주세요. 한 번만 하면 돼요. 안 되면{' '}
            <button type="button" aria-expanded={byHand} onClick={() => setByHand(!byHand)} className={linkStyle}>
              직접 하기
            </button>
          </Small>
          {byHand && (
            <ol className="grid gap-2.5 border-y border-[#edf2f5] py-3">
              <ByHandSteps setup={setup} />
            </ol>
          )}
          <Small>
            이 PC가 도움받아야 하나요?{' '}
            <button type="button" onClick={onAskForHelp} className={linkStyle}>
              요청 보내기
            </button>
          </Small>
        </>
      )}
      {Boolean(requests?.length) && (
        <>
          <ul className="grid gap-2">
            {requests!.map((row) => (
              <li key={row.id} className="flex items-center gap-3 rounded-lg border border-[#38a9bd] bg-[#edf8fb] px-3.5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-bold">{row.name}</p>
                  <p className="break-keep text-xs leading-5 text-[#4d5d66]">
                    {row.state === 'calling' ? '직원이 [수락]하기를 기다려요' : `${agoText(row.minutes)} · ${sentFromText(row.from)}`}
                    <br />
                    PC 번호 {formatPcNumber(row.pc)}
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
            <Small>이 PC에 넣을 파일: {setupLink}</Small>
            {setupNews}
          </div>
        </>
      )}
    </Frame>
  );
}
