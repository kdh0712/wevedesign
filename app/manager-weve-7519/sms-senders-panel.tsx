'use client';

import { useEffect, useState } from 'react';
import { Loader2, Phone, Plus, Trash2 } from 'lucide-react';
import { formatKoreanMobile } from '../lib/alert-phones';
import { MAX_SMS_SENDERS, normalizeSenderPhone } from '../lib/sms-senders';

type SenderRow = { id: string; label: string; masked: string; phone?: string };
type SenderState = { senders: SenderRow[]; defaultMasked: string; storeReady: boolean };

const display = (phone: string) => (phone.startsWith('01') ? formatKoreanMobile(phone) : phone);

// Admin-only list of our 담당자 whose numbers can send the 공정 일정 texts (spec 2026-12-05-schedule-sms-share, "Sender per
// vendor"). Each 협력업체 picks one; every add or delete is saved right away.
export function SmsSendersPanel({ authHeaders }: { authHeaders: () => Record<string, string> }) {
  const [state, setState] = useState<SenderState | null>(null);
  const [label, setLabel] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'ok'; text: string } | null>(null);

  const request = async (init?: RequestInit) => {
    const response = await fetch('/api/manager/sms-senders', { ...init, headers: { ...authHeaders(), ...(init?.headers || {}) } });
    const data = (await response.json().catch(() => ({}))) as Partial<SenderState> & { error?: string };
    if (!response.ok) throw new Error(data.error || '담당자 번호를 처리하지 못했습니다.');
    return data as SenderState;
  };

  useEffect(() => {
    request()
      .then(setState)
      .catch((caught) => setMessage({ tone: 'error', text: caught instanceof Error ? caught.message : '담당자 번호를 불러오지 못했습니다.' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async (senders: { id?: string; label: string; phone: string }[], okText: string) => {
    setBusy(true);
    setMessage(null);
    try {
      setState(await request({ method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ senders }) }));
      setMessage({ tone: 'ok', text: okText });
      return true;
    } catch (caught) {
      setMessage({ tone: 'error', text: caught instanceof Error ? caught.message : '담당자 번호를 저장하지 못했습니다.' });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const current = () => (state?.senders || []).map((sender) => ({ id: sender.id, label: sender.label, phone: sender.phone || '' }));

  const add = async () => {
    const normalized = normalizeSenderPhone(phone);
    if (!label.trim()) return setMessage({ tone: 'error', text: '담당자 이름을 적어 주세요.' });
    if (!normalized) return setMessage({ tone: 'error', text: '전화번호를 확인해 주세요. 예: 010-1234-5678' });
    if (await save([...current(), { label: label.trim(), phone: normalized }], `${label.trim()} 담당자를 추가했습니다.`)) {
      setLabel('');
      setPhone('');
    }
  };

  const remove = async (sender: SenderRow) => {
    if (!window.confirm(`${sender.label} 담당자를 삭제할까요? 이 담당자로 정한 협력업체는 기본 번호로 문자가 갑니다.`)) return;
    await save(current().filter((item) => item.id !== sender.id), `${sender.label} 담당자를 삭제했습니다.`);
  };

  return (
    <section className="rounded-lg border border-[#d5dde2] bg-white p-4 shadow-sm">
      <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
        <span className="h-2 w-2 rounded-full bg-[#38bcd4]" />
        공정 일정 문자 보내는 담당자
      </h2>
      {!state && !message && (
        <p className="inline-flex items-center gap-2 text-sm text-[#60717d]">
          <Loader2 className="animate-spin" size={16} /> 불러오는 중
        </p>
      )}
      {state && (
        <div className="grid gap-3">
          <p className="text-sm leading-6 text-[#60717d]">
            협력업체마다 담당자를 고르면, 그 업체에 가는 일정 문자가 담당자 번호로 나가고 답장도 담당자에게 갑니다. 담당자를 고르지 않은 업체는 기본 번호
            {state.defaultMasked ? `(${state.defaultMasked})` : ''}로 나갑니다.
          </p>
          {state.senders.length > 0 && (
            <ul className="grid gap-2">
              {state.senders.map((sender) => (
                <li key={sender.id} className="flex items-center justify-between gap-3 rounded-md border border-[#d5dde2] bg-[#f7fafb] px-3 py-2">
                  <span className="inline-flex items-center gap-2 font-semibold">
                    <Phone size={16} className="text-[#38a9bd]" />
                    {sender.label}
                    <span className="font-normal text-[#4d5d66]">{sender.phone ? display(sender.phone) : sender.masked}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void remove(sender)}
                    disabled={busy}
                    className="inline-flex items-center gap-1 rounded-md border border-red-200 px-3 py-1 text-xs font-semibold text-red-600 disabled:opacity-50"
                  >
                    <Trash2 size={14} /> 삭제
                  </button>
                </li>
              ))}
            </ul>
          )}
          {state.storeReady ? (
            state.senders.length < MAX_SMS_SENDERS && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void add();
                }}
                className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto]"
              >
                <input value={label} onChange={(event) => setLabel(event.target.value)} maxLength={20} placeholder="이름 (예: 김실장)" className="rounded-md border border-[#d5dde2] bg-[#f7fafb] px-4 py-2 outline-none focus:border-[#38a9bd]" />
                <input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="010-0000-0000" className="rounded-md border border-[#d5dde2] bg-[#f7fafb] px-4 py-2 outline-none focus:border-[#38a9bd]" />
                <button
                  type="submit"
                  disabled={busy || !label.trim() || !phone.trim()}
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-[#171512] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {busy ? <Loader2 className="animate-spin" size={16} /> : <Plus size={16} />}
                  담당자 추가
                </button>
              </form>
            )
          ) : (
            <p className="text-sm font-semibold text-red-600">담당자 번호를 저장하려면 Firebase 서비스 계정 설정이 필요합니다.</p>
          )}
          <p className="text-xs leading-5 text-[#87949c]">
            알리고에 발신번호로 등록된 번호만 보낼 수 있습니다(알리고 → 문자 → 발신번호 관리, 담당자 본인 인증). 최대 {MAX_SMS_SENDERS}명까지 등록할 수 있습니다.
          </p>
        </div>
      )}
      {message && <p className={`mt-3 text-sm font-semibold ${message.tone === 'error' ? 'text-red-600' : 'text-[#26853f]'}`}>{message.text}</p>}
    </section>
  );
}
