'use client';

import { Bell, BellOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { PushTopic } from '../../lib/push-topics';
import type { PhoneAlerts } from './phone-alerts';
import { PUSH_TOPIC_NAME, pushPanelState, pushPanelText, type PushEnv } from './push-state';

// 새 상담 알림 (spec 2026-10-21 staff push §3) and 대화 알림 (2026-12-23 site chat) on this phone. The browser subscription is saved on
// the server only after every step worked, so the panel never says 켜짐 when it is not.

const errorText = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

export function PushPanel({ alerts, topic }: { alerts: PhoneAlerts; topic: PushTopic }) {
  const [env, setEnv] = useState<PushEnv | null>(null);
  const [lost, setLost] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const busyRef = useRef(false);
  const name = PUSH_TOPIC_NAME[topic];

  useEffect(() => {
    let alive = true;
    void alerts.check(topic).then((checked) => {
      if (!alive) return;
      setEnv(checked.env);
      setLost(checked.lost);
      setMessage(checked.error ? { tone: 'error', text: checked.error } : null);
    });
    return () => {
      alive = false;
    };
  }, [alerts, topic]);

  const run = async (task: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMessage(null);
    try {
      await task();
    } catch (error) {
      setMessage({ tone: 'error', text: errorText(error, '알림 설정을 바꾸지 못했어요.') });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const turnOn = () =>
    run(async () => {
      const permission = await alerts.askPermission();
      setEnv((current) => (current ? { ...current, permission } : current));
      // 'denied' shows the settings hint as the panel text; a closed prompt leaves it 'default'.
      if (permission === 'default') throw new Error('알림 허용 창이 닫혔어요. [알림 켜기]를 다시 눌러 [허용]을 골라 주세요.');
      if (permission !== 'granted') return;
      await alerts.turnOn(topic);
      setEnv((current) => (current ? { ...current, subscribed: true } : current));
      setLost(false);
      setMessage({ tone: 'ok', text: '알림을 켰어요. [시험 알림]으로 확인해 보세요.' });
    });

  const turnOff = () =>
    run(async () => {
      await alerts.turnOff(topic);
      setEnv((current) => (current ? { ...current, subscribed: false } : current));
      setMessage({ tone: 'ok', text: `이 휴대폰의 ${name}을 껐어요.` });
    });

  const sendTest = () =>
    run(async () => {
      setMessage(
        (await alerts.sendTest(topic))
          ? { tone: 'ok', text: '시험 알림을 보냈어요. 잠시 뒤 휴대폰 알림을 확인해 주세요.' }
          : { tone: 'error', text: '시험 알림을 보내지 못했어요. 알림을 껐다가 다시 켜 주세요.' },
      );
    });

  if (!env || !alerts.ready()) return null;
  const state = pushPanelState(env);
  const on = state === 'on';

  return (
    <div className="rounded-2xl border border-[#eadfcd] bg-white px-4 py-3">
      <p className="flex items-center gap-2 text-sm font-bold text-[#171512]">
        {on ? <Bell className="h-4 w-4 text-[#8f6f43]" aria-hidden="true" /> : <BellOff className="h-4 w-4 text-[#8b8276]" aria-hidden="true" />}
        {name} {on ? '켜짐' : '꺼짐'}
      </p>
      <p className="mt-1 text-sm text-[#625d54]">{pushPanelText(topic, state, lost)}</p>
      {(state === 'off' || state === 'on') && (
        <div className="mt-2 flex gap-2">
          {state === 'off' ? (
            <button
              type="button"
              onClick={() => void turnOn()}
              disabled={busy}
              className="h-10 flex-1 rounded-xl bg-[#171512] text-sm font-bold text-[#fffdf8] disabled:opacity-50"
            >
              {busy ? '켜는 중…' : '알림 켜기'}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void sendTest()}
                disabled={busy}
                className="h-10 flex-1 rounded-xl border border-[#171512] text-sm font-bold text-[#171512] disabled:opacity-50"
              >
                시험 알림
              </button>
              <button
                type="button"
                onClick={() => void turnOff()}
                disabled={busy}
                className="h-10 flex-1 rounded-xl border border-[#d8d1c5] text-sm text-[#514c43] disabled:opacity-50"
              >
                끄기
              </button>
            </>
          )}
        </div>
      )}
      {message && (
        <p className={`mt-2 text-xs ${message.tone === 'ok' ? 'text-[#24502d]' : 'text-[#8a1f17]'}`} role={message.tone === 'error' ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}
    </div>
  );
}
