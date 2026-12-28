'use client';

import { ArrowLeft } from 'lucide-react';
import type { PushTopic } from '../../lib/push-topics';
import { EmptyText, SectionTitle } from './mobile-ui';
import type { PhoneAlerts } from './phone-alerts';
import { PushPanel } from './push-panel';

// 설정, opened by the gear beside the name: the alerts of this phone, one switch for each kind this person may get.

export function SettingsScreen({ alerts, topics, onClose }: { alerts: PhoneAlerts; topics: PushTopic[]; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-30 overflow-y-auto bg-[#fffdf8]" role="dialog" aria-modal="true" aria-label="설정">
      <header
        className="sticky top-0 z-10 flex items-center gap-1 border-b border-[#f1ebe0] bg-[#fffdf8] px-2"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <button type="button" onClick={onClose} aria-label="설정 닫기" className="flex h-12 w-11 items-center justify-center text-[#171512]">
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <h1 className="text-base font-bold text-[#171512]">설정</h1>
      </header>
      <div className="mx-auto max-w-md space-y-3 px-4 pt-3" style={{ paddingBottom: 'calc(24px + env(safe-area-inset-bottom))' }}>
        <SectionTitle>이 휴대폰 알림</SectionTitle>
        {alerts.ready() ? (
          topics.map((topic) => <PushPanel key={topic} alerts={alerts} topic={topic} />)
        ) : (
          <EmptyText>로그아웃한 뒤 다시 로그인하면 알림을 켤 수 있어요.</EmptyText>
        )}
      </div>
    </div>
  );
}
