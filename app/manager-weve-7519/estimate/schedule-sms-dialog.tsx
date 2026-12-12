'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, MessageSquareText, Send, UserX, X } from 'lucide-react';
import { formatKoreanMobile } from '../../lib/alert-phones';
import {
  SCHEDULE_SMS_LIMITS,
  buildScheduleSmsText,
  estimateScheduleSmsCost,
  formatSmsTaskLine,
  groupScheduleByVendor,
  isScheduleSmsPreselected,
  koreaToday,
  scheduleSmsConfirmReady,
  smsByteLength,
  smsMessageType,
  stripSmsUnsupported,
  vendorShareStatus,
  type ScheduleSmsSettings,
  type ScheduleSmsSourceTask,
  type ScheduleSmsStatus,
  type ScheduleSmsVendorGroup,
  type ScheduleSmsVendorInfo,
  type ScheduleSmsVendorLog,
} from '../../lib/schedule-sms';
import type { MaskedSmsSender } from '../../lib/sms-senders';

// 공정 일정 → 일정 문자 보내기 (spec docs/superpowers/specs/2026-12-05-schedule-sms-share-design.md). The vendors and dates
// come from the 공정표 on screen; the server reads the phones and the address from the stored records and keeps the log.

type LoadState = {
  loading: boolean;
  configured: boolean;
  testMode: boolean;
  storeReady: boolean;
  // The default sending number, masked; vendors without a 담당자 get texts (and reply) there.
  sender: string;
  // Our 담당자 (name and masked number); a vendor with one saved gets its text from that number.
  senders: MaskedSmsSender[];
  error: string;
};

type SendResult = { vendorId: string; ok: boolean; error?: string; sentAt?: string; testMode?: boolean; uncertain?: boolean; notAttempted?: boolean };

type Props = {
  siteId: string;
  siteAddress: string;
  tasks: ScheduleSmsSourceTask[];
  vendors: ScheduleSmsVendorInfo[];
  request: (url: string, init?: RequestInit) => Promise<Response>;
  hasUnsavedChanges: boolean;
  isSaving: boolean;
  // [지금 저장]: true when the estimate was saved. When it was not, saveError (the page's error message, hidden behind
  // this window) shows by the button.
  onSave: () => Promise<boolean>;
  saveError: string;
  onEditTask: (taskId: string) => void;
  onClose: () => void;
};

const STATUS_LABEL: Record<ScheduleSmsStatus, string> = {
  none: '안 보냄',
  sent: '보냄',
  changed: '보낸 뒤 일정 바뀜',
  failed: '실패',
  unknown: '확인 필요',
  test: '테스트로만 보냄',
};
const STATUS_STYLE: Record<ScheduleSmsStatus, string> = {
  none: 'bg-[#edf2f5] text-[#4d5d66]',
  sent: 'bg-[#e7f6ec] text-[#1f7a3d]',
  changed: 'bg-[#fff3c7] text-[#8b6420]',
  failed: 'bg-red-50 text-red-600',
  unknown: 'bg-[#fff1e6] text-[#b25e09]',
  test: 'bg-[#edf8fb] text-[#267d8c]',
};

const inputClass = 'w-full rounded-md border border-[#d5dde2] px-3 py-2 text-sm outline-none focus:border-[#38a9bd] disabled:bg-[#f7fafb] disabled:text-[#9aa8b1]';

function formatSentAt(at: string) {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getMonth() + 1}월 ${date.getDate()}일 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const hasUnsupported = (value: string) => stripSmsUnsupported(value) !== value;

// null when the body is not JSON (a gateway error page, a cut-off response).
async function readJson(response: Response): Promise<Record<string, unknown> | null> {
  const data = await response.json().catch(() => null);
  return data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
}

// Answers the server gives before it sends anything: a refused request, missing setup, an unknown site. Any other failure
// (a 500 after sending started, a gateway timeout, a cut connection) may hide texts that went out.
const SENT_NOTHING_STATUSES = new Set([400, 401, 403, 404, 503]);

export function ScheduleSmsDialog({ siteId, siteAddress, tasks, vendors, request, hasUnsavedChanges, isSaving, onSave, saveError, onEditTask, onClose }: Props) {
  const today = koreaToday();
  const [saveFailed, setSaveFailed] = useState(false);
  const saveNow = async () => {
    setSaveFailed(false);
    setSaveFailed(!(await onSave()));
  };
  const { groups, unassigned } = useMemo(() => groupScheduleByVendor(tasks, vendors), [tasks, vendors]);

  const [tab, setTab] = useState<'send' | 'unassigned'>('send');
  const [load, setLoad] = useState<LoadState>({ loading: true, configured: false, testMode: false, storeReady: false, sender: '', senders: [], error: '' });
  const [logs, setLogs] = useState<Record<string, ScheduleSmsVendorLog>>({});
  const [sitePassword, setSitePassword] = useState('');
  const [entranceEnabled, setEntranceEnabled] = useState(false);
  const [entrancePassword, setEntrancePassword] = useState('');
  const [commonMemo, setCommonMemo] = useState('');
  const [memos, setMemos] = useState<Record<string, string>>({});
  const [openMemo, setOpenMemo] = useState<Record<string, boolean>>({});
  const [openPreview, setOpenPreview] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [lastResults, setLastResults] = useState<SendResult[] | null>(null);
  const [trackingWarning, setTrackingWarning] = useState('');
  const selectionStarted = useRef(false);
  // When the confirm step opened (0 = closed), and whether a send is running: guards against a double-click confirming.
  const confirmOpenedAt = useRef(0);
  const sendingRef = useRef(false);

  // The saved passwords and each vendor's last send, from the server's log.
  const readLog = async (): Promise<{ state: LoadState; logs: Record<string, ScheduleSmsVendorLog>; settings: ScheduleSmsSettings | null }> => {
    const state: LoadState = { loading: false, configured: false, testMode: false, storeReady: false, sender: '', senders: [], error: '' };
    try {
      const response = await request(`/api/manager/schedule-sms?siteId=${encodeURIComponent(siteId)}`);
      const data = await readJson(response);
      if (!response.ok || !data) return { state: { ...state, error: typeof data?.error === 'string' && data.error ? data.error : '발송 기록을 불러오지 못했습니다.' }, logs: {}, settings: null };
      return {
        state: {
          loading: false,
          configured: data.configured === true,
          testMode: data.testMode === true,
          storeReady: data.storeReady === true,
          sender: typeof data.sender === 'string' ? data.sender : '',
          senders: Array.isArray(data.senders) ? (data.senders as MaskedSmsSender[]) : [],
          error: typeof data.error === 'string' ? data.error : '',
        },
        logs: (data.vendors && typeof data.vendors === 'object' ? data.vendors : {}) as Record<string, ScheduleSmsVendorLog>,
        settings: (data.settings && typeof data.settings === 'object' ? data.settings : null) as ScheduleSmsSettings | null,
      };
    } catch {
      return { state: { ...state, error: '연결이 불안정해 발송 기록을 불러오지 못했습니다.' }, logs: {}, settings: null };
    }
  };

  // The selection starts once the log is known: every vendor that can receive a text and has not been told these dates
  // (or maybe told: 확인 필요).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const read = await readLog();
      if (cancelled) return;
      setLoad(read.state);
      setLogs(read.logs);
      if (read.settings) {
        setSitePassword(read.settings.sitePassword || '');
        setEntrancePassword(read.settings.entrancePassword || '');
        setEntranceEnabled(read.settings.entranceEnabled === true);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Read once per site; request changes identity on every page render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteId]);

  useEffect(() => {
    if (load.loading || selectionStarted.current) return;
    selectionStarted.current = true;
    setSelected(new Set(groups.filter((group) => group.mobile && isScheduleSmsPreselected(vendorShareStatus(group.tasks, logs[group.vendorId]))).map((group) => group.vendorId)));
  }, [load.loading, groups, logs]);

  // Any change to who gets a text or what it says closes the confirm step, so what was confirmed is what goes out.
  useEffect(() => {
    setConfirming(false);
    confirmOpenedAt.current = 0;
  }, [selected, sitePassword, entranceEnabled, entrancePassword, commonMemo, memos]);

  // Whose number each vendor's text goes out from: the 담당자 saved on the vendor while still on the list, else the default.
  const senderOf = (group: ScheduleSmsVendorGroup) => load.senders.find((sender) => sender.id === group.senderId);
  const senderName = (group: ScheduleSmsVendorGroup) => senderOf(group)?.label || '기본 번호';
  const senderText = (group: ScheduleSmsVendorGroup) => {
    const sender = senderOf(group);
    return sender ? `${sender.label} (${sender.masked})` : `기본 번호${load.sender ? ` (${load.sender})` : ''}`;
  };

  const shared = { address: siteAddress, sitePassword, entranceEnabled, entrancePassword, commonMemo };
  const messageFor = (group: ScheduleSmsVendorGroup) => buildScheduleSmsText(shared, group.tasks, memos[group.vendorId] || '', today);

  const sendable = groups.filter((group) => group.mobile);
  const chosen = sendable.filter((group) => selected.has(group.vendorId));
  const cost = estimateScheduleSmsCost(chosen.map((group) => smsMessageType(messageFor(group))));
  const tooLong = chosen.filter((group) => smsByteLength(messageFor(group)) > SCHEDULE_SMS_LIMITS.messageBytes);
  const typedEmoji = [sitePassword, entrancePassword, commonMemo, ...Object.values(memos)].some(hasUnsupported);

  // A setup problem is shown as a banner at the top; the other reasons under the send button.
  const setupProblem = load.loading
    ? ''
    : !load.storeReady
      ? load.error || '문자 발송 기록 저장소(Firestore)가 설정되지 않아 보낼 수 없습니다.'
      : !load.configured
        ? '알리고 문자 설정(ALIGO_API_KEY, ALIGO_USER_ID, 보내는 번호 ALIGO_SCHEDULE_SENDER_PHONE 또는 ALIGO_SENDER_PHONE)이 없어 보낼 수 없습니다.'
        : '';
  const selectionProblem =
    chosen.length === 0
      ? '문자를 보낼 업체를 골라 주세요.'
      : tooLong.length > 0
        ? `${tooLong.map((group) => group.label).join(', ')} 문자가 2,000바이트를 넘습니다. 메모를 줄여 주세요.`
        : '';
  const blockReason = setupProblem || (hasUnsavedChanges ? '저장 안 된 변경이 있습니다. 먼저 저장해 주세요.' : selectionProblem);

  const toggle = (vendorId: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(vendorId)) next.delete(vendorId);
      else next.add(vendorId);
      return next;
    });
  };

  const openConfirm = () => {
    confirmOpenedAt.current = Date.now();
    setConfirming(true);
  };
  const closeConfirm = () => {
    confirmOpenedAt.current = 0;
    setConfirming(false);
  };

  // The texts may or may not have gone out: nothing stays checked, and the log is read again from the server.
  const afterUnclearSend = async (message: string) => {
    setSendError(message);
    setSelected(new Set());
    const read = await readLog();
    if (read.state.storeReady) setLogs(read.logs);
  };

  const send = async () => {
    if (sendingRef.current || !scheduleSmsConfirmReady(confirmOpenedAt.current, Date.now())) return;
    sendingRef.current = true;
    setSending(true);
    setSendError('');
    setTrackingWarning('');
    try {
      const response = await request('/api/manager/schedule-sms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          siteId,
          sitePassword,
          entranceEnabled,
          entrancePassword,
          commonMemo,
          recipients: chosen.map((group) => ({
            vendorId: group.vendorId,
            memo: memos[group.vendorId] || '',
            tasks: group.tasks.map(({ name, startDate, endDate, skipWeekends }) => ({ name, startDate, endDate, ...(skipWeekends ? { skipWeekends: true } : {}) })),
          })),
        }),
      });
      const data = await readJson(response);
      if (!response.ok && SENT_NOTHING_STATUSES.has(response.status)) {
        setSendError(typeof data?.error === 'string' && data.error ? data.error : '문자를 보내지 못했습니다.');
        return;
      }
      if (!response.ok || !data || !Array.isArray(data.results)) {
        await afterUnclearSend('서버 응답이 끊겨 문자가 갔는지 확실하지 않습니다. 아래 상태를 다시 불러왔으니, 다시 보내기 전에 알리고 전송결과조회에서 확인해 주세요.');
        return;
      }
      const results = data.results as SendResult[];
      setLastResults(results);
      if (data.vendors && typeof data.vendors === 'object') setLogs(data.vendors as Record<string, ScheduleSmsVendorLog>);
      if (typeof data.trackingWarning === 'string') setTrackingWarning(data.trackingWarning);
      // Only the clear failures stay checked, so pressing send again never repeats a text that went out or may have.
      const retry = new Set(results.filter((result) => !result.ok && !result.uncertain).map((result) => result.vendorId));
      setSelected((current) => new Set(Array.from(current).filter((vendorId) => retry.has(vendorId))));
    } catch {
      await afterUnclearSend('연결이 끊겨 문자가 갔는지 확실하지 않습니다. 다시 보내기 전에 알리고 전송결과조회에서 확인해 주세요.');
    } finally {
      sendingRef.current = false;
      setSending(false);
      closeConfirm();
    }
  };

  const sentCount = lastResults?.filter((result) => result.ok).length ?? 0;
  const failedCount = lastResults ? lastResults.length - sentCount : 0;

  return (
    <div className="no-print fixed inset-0 z-40 flex items-center justify-center bg-[#171512]/45 px-4 py-6 backdrop-blur-sm">
      <section role="dialog" aria-modal="true" aria-labelledby="schedule-sms-title" className="flex max-h-full w-full max-w-3xl flex-col rounded-xl border border-[#d5dde2] bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-[#edf2f5] p-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-[#38a9bd]">SMS</p>
            <h2 id="schedule-sms-title" className="mt-1 text-2xl font-semibold">일정 문자 보내기</h2>
            <p className="mt-1 text-sm text-[#60717d]">공정표에 담당자로 지정된 협력업체에 각자의 일정을 문자(SMS/LMS)로 보냅니다.</p>
          </div>
          <button type="button" onClick={onClose} disabled={sending} aria-label="닫기" className="rounded-full border border-[#d5dde2] p-2 text-[#60717d] hover:bg-[#f7fafb] disabled:opacity-40">
            <X size={18} />
          </button>
        </header>

        <div className="flex gap-1 border-b border-[#edf2f5] px-5 pt-3" role="tablist">
          {([
            ['send', `업체에 보내기 (${groups.length})`],
            ['unassigned', `담당자 미정 일정 (${unassigned.length})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`-mb-px rounded-t-md border px-4 py-2 text-sm font-semibold ${tab === key ? 'border-[#edf2f5] border-b-white bg-white text-[#171512]' : 'border-transparent text-[#60717d] hover:text-[#171512]'} ${key === 'unassigned' && unassigned.length > 0 && tab !== key ? 'text-[#b25e09]' : ''}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {tab === 'unassigned' ? (
            <div className="grid gap-2">
              <p className="text-sm text-[#60717d]">날짜가 정해졌지만 담당 업체가 없는 일정입니다. 눌러서 담당 작업자를 지정하면 '업체에 보내기'에 나타납니다.</p>
              {unassigned.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#d5dde2] bg-[#f7fafb] p-5 text-sm text-[#60717d]">담당자가 정해지지 않은 일정이 없습니다.</div>
              ) : (
                unassigned.map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => onEditTask(task.id)}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#ead9b9] bg-[#fffdf8] px-4 py-3 text-left hover:border-[#c6a25d]"
                  >
                    <span className="flex items-center gap-2 text-sm font-semibold">
                      <UserX size={16} className="text-[#b25e09]" />
                      {formatSmsTaskLine(task, today)}
                    </span>
                    <span className="shrink-0 text-xs font-semibold text-[#8b6420]">담당자 지정</span>
                  </button>
                ))
              )}
            </div>
          ) : (
            <fieldset disabled={sending} className="grid min-w-0 gap-5">
              {setupProblem ? (
                <div className="flex items-start gap-2 rounded-lg border border-[#f2c9b5] bg-[#fff6f1] px-3 py-2 text-sm text-[#a24b1c]">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                  <span>{setupProblem}</span>
                </div>
              ) : (
                !load.loading &&
                load.testMode && (
                  <div className="flex items-start gap-2 rounded-lg border border-[#bfe3ea] bg-[#edf8fb] px-3 py-2 text-sm text-[#267d8c]">
                    <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                    <span>테스트 모드입니다. 알리고가 요청만 확인하고 실제로 보내거나 요금을 받지 않습니다.</span>
                  </div>
                )
              )}

              <section className="grid gap-3 rounded-lg border border-[#d5dde2] bg-[#f7fafb] p-4">
                <h3 className="text-sm font-bold">모든 업체에 같이 들어가는 내용</h3>
                <div className="grid gap-1">
                  <span className="text-xs font-semibold text-[#60717d]">현장 주소</span>
                  <p className="rounded-md border border-[#d5dde2] bg-white px-3 py-2 text-sm">{siteAddress.trim() || <span className="text-[#b25e09]">현장 주소가 없습니다. '현장 정보 수정'에서 입력해 주세요.</span>}</p>
                </div>
                {load.sender && (
                  <p className="text-xs text-[#60717d]">
                    업체마다 협력업체에서 정한 담당자 번호로 나가고, 업체가 답장하면 그 번호로 갑니다. 담당자를 정하지 않은 업체는 기본 번호{' '}
                    <strong className="text-[#171512]">{load.sender}</strong>로 나갑니다.
                  </p>
                )}
                <label className="grid gap-1">
                  <span className="text-xs font-semibold text-[#60717d]">현장 비밀번호</span>
                  <input value={sitePassword} maxLength={SCHEDULE_SMS_LIMITS.password} onChange={(event) => setSitePassword(event.target.value)} placeholder="예: 1234*" className={inputClass} />
                  {!sitePassword.trim() && <span className="text-xs font-semibold text-[#b25e09]">비밀번호 없음 — 비워 두면 문자에 '현장 비밀번호: 비밀번호 없음'으로 나갑니다.</span>}
                </label>
                <div className="grid gap-1">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-[#60717d]">1층 공동현관 비밀번호</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={entranceEnabled}
                      aria-label="1층 공동현관 비밀번호 넣기"
                      onClick={() => setEntranceEnabled((current) => !current)}
                      className={`relative h-6 w-11 rounded-full transition ${entranceEnabled ? 'bg-[#38a9bd]' : 'bg-[#c9d3d9]'}`}
                    >
                      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${entranceEnabled ? 'left-[22px]' : 'left-0.5'}`} />
                    </button>
                  </div>
                  <input
                    value={entrancePassword}
                    maxLength={SCHEDULE_SMS_LIMITS.password}
                    disabled={!entranceEnabled}
                    onChange={(event) => setEntrancePassword(event.target.value)}
                    placeholder={entranceEnabled ? '예: #5678' : '꺼져 있으면 문자에 넣지 않습니다'}
                    className={inputClass}
                  />
                  {entranceEnabled && !entrancePassword.trim() && <span className="text-xs font-semibold text-[#b25e09]">비밀번호 없음 — 비워 두면 '공동현관 비밀번호: 비밀번호 없음'으로 나갑니다.</span>}
                </div>
                <label className="grid gap-1">
                  <span className="flex justify-between text-xs font-semibold text-[#60717d]">
                    추가 안내 (모든 업체)
                    <span>{commonMemo.length}/{SCHEDULE_SMS_LIMITS.commonMemo}</span>
                  </span>
                  <textarea value={commonMemo} maxLength={SCHEDULE_SMS_LIMITS.commonMemo} onChange={(event) => setCommonMemo(event.target.value)} rows={2} placeholder="예: 주차는 지하 2층만 가능합니다." className={inputClass} />
                </label>
                {typedEmoji && <p className="text-xs text-[#a24b1c]">이모지는 문자에서 깨지므로 빼고 보냅니다.</p>}
              </section>

              <section className="grid gap-2">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-bold">업체 {groups.length}곳</h3>
                  {sendable.length > 0 && (
                    <div className="flex gap-2 text-xs font-semibold">
                      <button type="button" onClick={() => setSelected(new Set(sendable.map((group) => group.vendorId)))} className="text-[#267d8c] hover:underline">전체 선택</button>
                      <button type="button" onClick={() => setSelected(new Set())} className="text-[#60717d] hover:underline">전체 해제</button>
                    </div>
                  )}
                </div>
                {load.loading && (
                  <p className="flex items-center gap-2 text-sm text-[#60717d]">
                    <Loader2 size={14} className="animate-spin text-[#38a9bd]" />
                    발송 기록을 불러오는 중
                  </p>
                )}
                {groups.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[#d5dde2] bg-[#f7fafb] p-5 text-sm text-[#60717d]">
                    담당 작업자가 지정된 일정이 없습니다. 일정을 눌러 '담당 작업자'를 고르면 이곳에 업체별로 나타납니다.
                  </div>
                ) : (
                  groups.map((group) => {
                    const log = logs[group.vendorId];
                    const status = vendorShareStatus(group.tasks, log);
                    const message = messageFor(group);
                    const memo = memos[group.vendorId] || '';
                    const canSend = Boolean(group.mobile);
                    return (
                      <article key={group.vendorId} className={`rounded-lg border p-3 ${selected.has(group.vendorId) && canSend ? 'border-[#38a9bd] bg-[#f7fdfe]' : 'border-[#d5dde2] bg-white'}`}>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <label className={`flex min-w-0 items-start gap-2 ${canSend ? 'cursor-pointer' : 'cursor-not-allowed'}`}>
                            <input type="checkbox" aria-label={`${group.label}에 보내기`} checked={canSend && selected.has(group.vendorId)} disabled={!canSend || load.loading || sending} onChange={() => toggle(group.vendorId)} className="mt-1 h-4 w-4 accent-[#38a9bd]" />
                            <span className="min-w-0">
                              <span className="block text-sm font-semibold">{group.label}</span>
                              <span className="block text-xs text-[#60717d]">{group.mobile ? formatKoreanMobile(group.mobile) : group.phone || '번호 없음'}</span>
                              <span className="block text-xs text-[#267d8c]">보내는 사람: {senderText(group)}</span>
                            </span>
                          </label>
                          <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>
                        </div>
                        <ul className="mt-2 grid gap-0.5 pl-6 text-sm text-[#2d3a42]">
                          {group.tasks.map((task) => (
                            <li key={task.id}>{formatSmsTaskLine(task, today)}</li>
                          ))}
                        </ul>
                        <div className="mt-1 pl-6 text-xs text-[#60717d]">
                          {!canSend && <p className="font-semibold text-red-600">협력업체에 휴대폰 번호가 없어 문자를 보낼 수 없습니다. 협력업체 탭에서 번호를 넣어 주세요.</p>}
                          {log?.lastSent && (
                            <p>
                              {formatSentAt(log.lastSent.at)} {log.lastSent.by}님이 보냄{log.lastSent.from ? ` (${log.lastSent.from} 번호로)` : ''}
                              {status === 'changed' && ' — 그 뒤로 일정이 바뀌었습니다.'}
                            </p>
                          )}
                          {log?.lastTest && (!log.lastSent || log.lastTest.at > log.lastSent.at) && (
                            <p className="text-[#267d8c]">{formatSentAt(log.lastTest.at)} {log.lastTest.by}님이 테스트 모드로 보냄 (실제로는 가지 않음)</p>
                          )}
                          {status === 'failed' && log?.lastError && <p className="font-semibold text-red-600">{formatSentAt(log.lastError.at)} 실패: {log.lastError.error}</p>}
                          {status === 'unknown' && log?.lastError && (
                            <p className="font-semibold text-[#b25e09]">
                              {formatSentAt(log.lastError.at)} 갔는지 확인 필요: {log.lastError.error} 받지 못했다면 다시 체크해서 보내 주세요.
                            </p>
                          )}
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2 pl-6">
                          <button type="button" onClick={() => setOpenMemo((current) => ({ ...current, [group.vendorId]: !current[group.vendorId] }))} className="rounded-md border border-[#d5dde2] bg-white px-2.5 py-1 text-xs font-semibold text-[#4d5d66] hover:bg-[#f7fafb]">
                            {memo.trim() ? '이 업체만 메모 (작성함)' : '이 업체만 메모'}
                          </button>
                          <button type="button" onClick={() => setOpenPreview((current) => ({ ...current, [group.vendorId]: !current[group.vendorId] }))} className="rounded-md border border-[#d5dde2] bg-white px-2.5 py-1 text-xs font-semibold text-[#4d5d66] hover:bg-[#f7fafb]">
                            {openPreview[group.vendorId] ? '미리보기 닫기' : '문자 미리보기'}
                          </button>
                        </div>
                        {openMemo[group.vendorId] && (
                          <label className="mt-2 grid gap-1 pl-6">
                            <span className="flex justify-between text-xs font-semibold text-[#60717d]">
                              {group.label}에만 붙는 메모
                              <span>{memo.length}/{SCHEDULE_SMS_LIMITS.vendorMemo}</span>
                            </span>
                            <textarea value={memo} maxLength={SCHEDULE_SMS_LIMITS.vendorMemo} rows={2} onChange={(event) => setMemos((current) => ({ ...current, [group.vendorId]: event.target.value }))} placeholder="예: 자재는 오전에 들어옵니다." className={inputClass} />
                          </label>
                        )}
                        {openPreview[group.vendorId] && (
                          <div className="mt-2 pl-6">
                            <pre className="whitespace-pre-wrap rounded-lg border border-[#d5dde2] bg-[#f7fafb] p-3 font-sans text-sm leading-6 text-[#171512]">{message}</pre>
                            <p className="mt-1 text-xs text-[#60717d]">
                              {smsMessageType(message)} · {smsByteLength(message).toLocaleString()}바이트
                            </p>
                          </div>
                        )}
                      </article>
                    );
                  })
                )}
              </section>
            </fieldset>
          )}
        </div>

        <footer className="grid gap-2 border-t border-[#edf2f5] p-5">
          {lastResults && (
            <div className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${failedCount ? 'bg-red-50 text-red-700' : 'bg-[#e7f6ec] text-[#1f7a3d]'}`}>
              {failedCount ? <AlertTriangle size={16} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={16} className="mt-0.5 shrink-0" />}
              <span>
                {sentCount}곳에 보냈습니다{failedCount ? `, ${failedCount}곳은 보내지 못했거나 확인이 필요합니다(업체 목록에 사유).` : '.'}
                {lastResults.some((result) => result.ok && result.testMode) && ' 테스트 모드라 실제로는 가지 않았습니다.'}
              </span>
            </div>
          )}
          {trackingWarning && <p className="text-sm font-semibold text-[#a24b1c]">{trackingWarning}</p>}
          {sendError && <p className="text-sm font-semibold text-red-600">{sendError}</p>}
          {tab === 'send' && hasUnsavedChanges && !setupProblem && !load.loading && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#ead9b9] bg-[#fffdf8] px-3 py-2 text-sm text-[#8b6420]">
              <span>저장 안 된 변경이 있어 보낼 수 없습니다. 저장한 공정표대로 보냅니다.</span>
              <button type="button" onClick={() => void saveNow()} disabled={isSaving} className="rounded-md bg-[#f1c76a] px-3 py-1.5 text-sm font-semibold text-[#171512] disabled:opacity-60">
                {isSaving ? '저장 중…' : '지금 저장'}
              </button>
              {saveFailed && saveError && (
                <p role="alert" className="basis-full font-semibold text-red-600">
                  {saveError}
                </p>
              )}
            </div>
          )}
          {confirming ? (
            // The confirm step is its own panel: the send button's place now holds 취소 (on the right), and 보내기 is on
            // the left and ignores clicks for a moment, so a double-click on the send button cannot confirm.
            <div role="alertdialog" aria-labelledby="schedule-sms-confirm" className="grid gap-3 rounded-lg border border-[#f3b4ad] bg-[#fff6f5] p-3">
              <div>
                <p id="schedule-sms-confirm" className="text-sm font-bold text-[#b42318]">
                  아래 {chosen.length}곳에 문자를 보냅니다{load.testMode ? ' (테스트 모드: 실제로는 가지 않음)' : ''}. 보낸 문자는 취소할 수 없습니다.
                </p>
                <p className="mt-1 text-sm text-[#2d3a42]">{chosen.map((group) => `${group.label} ← ${senderName(group)}`).join(', ')}</p>
                <p className="mt-1 text-xs text-[#60717d]">
                  예상 약 {cost.won.toLocaleString()}원 ({[cost.lms ? `LMS ${cost.lms}건` : '', cost.sms ? `SMS ${cost.sms}건` : ''].filter(Boolean).join(', ')}, 부가세 별도)
                </p>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <button type="button" onClick={() => void send()} disabled={sending} className="inline-flex items-center gap-2 rounded-md bg-[#d92d20] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
                  {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                  {sending ? '보내는 중…' : `${chosen.length}곳에 보내기 확인`}
                </button>
                <button type="button" onClick={closeConfirm} disabled={sending} className="rounded-md border border-[#d5dde2] bg-white px-4 py-2 text-sm font-semibold disabled:opacity-60">취소</button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-[#60717d]">
                선택 <strong className="text-[#171512]">{chosen.length}곳</strong>
                {chosen.length > 0 && (
                  <>
                    {' '}· 예상 약 {cost.won.toLocaleString()}원 ({[cost.lms ? `LMS ${cost.lms}건` : '', cost.sms ? `SMS ${cost.sms}건` : ''].filter(Boolean).join(', ')}, 부가세 별도)
                  </>
                )}
              </p>
              <div className="flex gap-2">
                <button type="button" onClick={onClose} className="rounded-md border border-[#d5dde2] bg-white px-4 py-2 text-sm font-semibold">닫기</button>
                <button
                  type="button"
                  onClick={openConfirm}
                  disabled={Boolean(blockReason) || load.loading || tab !== 'send'}
                  title={blockReason || undefined}
                  className="inline-flex items-center gap-2 rounded-md bg-[#171512] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
                >
                  <MessageSquareText size={16} />
                  {chosen.length > 0 ? `${chosen.length}곳에 문자 보내기` : '문자 보내기'}
                </button>
              </div>
            </div>
          )}
          {!confirming && !setupProblem && !hasUnsavedChanges && selectionProblem && !load.loading && tab === 'send' && groups.length > 0 && (
            <p className="text-right text-xs text-[#60717d]">{selectionProblem}</p>
          )}
        </footer>
      </section>
    </div>
  );
}
