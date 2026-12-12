'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Loader2, RefreshCw, X } from 'lucide-react';
import { ALIGO_UNIT_POINTS, aligoBalanceSessionKey, approxPointsLabel, isLowAligoBalance, type AligoCounts } from '../lib/aligo-balance';

// 외부 채널: 알리고 잔여 포인트 (spec docs/superpowers/specs/2026-12-07-aligo-balance-design.md). Asks once when the
// dashboard opens and again on '다시 조회'; the 30-second dashboard refresh does not call Aligo. One row, the 건수 under the
// title, so the card is no taller than the 외부 채널 cards above it (the 대표 found the taller card left a gap beside it).

const ALIGO_CHARGE_URL = 'https://smartsms.aligo.in/';

type Balance = { counts: AligoCounts; points: number | null; checkedAt: string };

const countText = (count: number | null) => (count === null ? '-' : `${count.toLocaleString('ko-KR')}건`);

function seoulDateTime(iso: string) {
  const time = new Date(iso);
  if (Number.isNaN(time.getTime())) return { date: '', time: '' };
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(time)
      .map((part) => [part.type, part.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

const unitNote = `알림톡 ${ALIGO_UNIT_POINTS.alt}P · 단문 ${ALIGO_UNIT_POINTS.sms}P · 장문 ${ALIGO_UNIT_POINTS.lms}P · 그림 ${ALIGO_UNIT_POINTS.mms}P`;

export function AligoBalanceCard({ authHeaders }: { authHeaders: () => Record<string, string> }) {
  const [balance, setBalance] = useState<Balance | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const headers = useRef(authHeaders);
  useEffect(() => {
    headers.current = authHeaders;
  });
  // The card mounts with the dashboard, which can be before the login or the session restore has finished. It asked
  // once then, got "다시 로그인" for the empty token and kept showing it after the login (brief F6). Now it asks whenever
  // the session changes and not at all while logged out.
  const sessionKey = aligoBalanceSessionKey(authHeaders());
  // Only the newest request's answer shows; a session change or closing the card drops the rest.
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/manager/aligo-balance', { headers: { ...headers.current() }, cache: 'no-store' });
      const data = (await response.json().catch(() => ({}))) as Partial<Balance> & { error?: string };
      if (id !== requestId.current) return;
      if (!response.ok || !data.counts) throw new Error(data.error || '알리고 잔여 포인트를 불러오지 못했습니다.');
      setBalance({ counts: data.counts, points: data.points ?? null, checkedAt: data.checkedAt || new Date().toISOString() });
    } catch (loadError) {
      if (id !== requestId.current) return;
      setBalance(null);
      setError(loadError instanceof Error ? loadError.message : '알리고 잔여 포인트를 불러오지 못했습니다.');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!sessionKey) {
      requestId.current += 1;
      setBalance(null);
      setError('');
      setLoading(false);
      return;
    }
    void load();
    return () => {
      requestId.current += 1;
    };
  }, [sessionKey, load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const checked = balance ? seoulDateTime(balance.checkedAt) : null;
  const low = isLowAligoBalance(balance?.points ?? null);

  return (
    <div className="grid gap-3 rounded-lg border border-[#d5dde2] bg-[#f7fafb] p-3 sm:col-span-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4">
      <div className="flex min-w-0 items-start gap-3">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#ff5a36] text-[11px] font-extrabold text-white">알리고</span>
        <div className="min-w-0">
          <p className="text-sm font-semibold">알리고 문자·알림톡</p>
          <p className="mt-1 text-xs text-[#60717d]">
            {balance ? `알림톡 ${countText(balance.counts.alt)} · 문자 ${countText(balance.counts.sms)}` : '알림톡·안내 문자를 보내는 충전금'}
            {checked?.time ? ` · ${checked.time} 조회` : ''}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3">
        {balance ? (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-baseline gap-2 rounded-lg border border-[#d5dde2] bg-white px-3 py-1.5 transition hover:border-[#38a9bd]"
            title="잔여포인트 정보 보기"
          >
            <span className="text-[11px] font-bold tracking-wide text-[#60717d]">잔여 포인트</span>
            <span className={`text-lg font-bold ${low ? 'text-[#b42318]' : 'text-[#171512]'}`}>{approxPointsLabel(balance.points)}</span>
          </button>
        ) : loading ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#60717d]">
            <Loader2 size={14} className="animate-spin" /> 조회 중…
          </span>
        ) : (
          <span className="flex max-w-xs flex-wrap items-center justify-end gap-2 text-xs font-semibold text-[#b42318]">
            {error}
            <button type="button" onClick={() => void load()} className="rounded-md border border-[#d5dde2] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#4d5d66]">
              다시 조회
            </button>
          </span>
        )}
        <a href={ALIGO_CHARGE_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md bg-white px-3 py-2 text-xs font-bold text-[#273541] shadow-sm">
          충전 <ExternalLink size={13} />
        </a>
      </div>

      {open && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-[#17212b]/40 px-4 py-6" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="aligo-balance-title"
            className="w-full max-w-[440px] rounded-[10px] bg-white px-5 pb-5 pt-4 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 id="aligo-balance-title" className="text-base font-bold">
                잔여포인트 정보
              </h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="닫기" className="rounded p-1 text-[#87949c] hover:text-[#273541]">
                <X size={20} />
              </button>
            </div>

            {balance ? (
              <>
                <div className="mt-4">
                  <table className="w-full border-collapse text-[13px]">
                    <tbody>
                      <tr>
                        <th className="w-[38%] border border-[#e3e9ec] bg-[#f7fafb] p-2 font-semibold text-[#4d5d66]">잔여포인트 (어림값)</th>
                        <td className="border border-[#e3e9ec] p-2 text-[15px] font-bold text-[#b42318]">{approxPointsLabel(balance.points)}</td>
                      </tr>
                    </tbody>
                  </table>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#87949c]">
                    알리고는 포인트 금액을 알려 주지 않아서, 발송 가능 건수 × 건당 단가({unitNote})로 계산한 값입니다. 정확한 금액은 알리고 사이트에서 확인하세요.
                  </p>
                </div>
                <div className="mt-4 border-t border-[#edf2f5] pt-3.5">
                  <h3 className="mb-2 text-sm font-bold">발송 가능 건수</h3>
                  <table className="w-full border-collapse text-center text-[13px]">
                    <thead>
                      <tr>
                        {['단문:SMS', '장문:LMS', '그림:MMS', '알림톡'].map((label) => (
                          <th key={label} className="border border-[#e3e9ec] bg-[#f7fafb] p-2 font-semibold text-[#4d5d66]">
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        {[balance.counts.sms, balance.counts.lms, balance.counts.mms, balance.counts.alt].map((count, index) => (
                          <td key={index} className="border border-[#e3e9ec] p-2">
                            {countText(count)}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <p className={`mt-4 text-sm font-semibold ${loading ? 'text-[#60717d]' : 'text-[#b42318]'}`}>{loading ? '조회 중…' : error}</p>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#87949c]">
              <span className="inline-flex items-center gap-1.5">
                {checked?.date ? `${checked.date} ${checked.time} 조회` : ''}
                <button
                  type="button"
                  onClick={() => void load()}
                  disabled={loading}
                  className="inline-flex items-center gap-1 rounded-md border border-[#d5dde2] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#4d5d66] disabled:opacity-60"
                >
                  {loading ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />} 다시 조회
                </button>
              </span>
              <a href={ALIGO_CHARGE_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md border border-[#d5dde2] px-3 py-1.5 font-bold text-[#273541]">
                알리고에서 충전하기 <ExternalLink size={12} />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
