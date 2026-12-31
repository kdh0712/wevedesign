'use client';

import { useEffect, useRef, useState } from 'react';
import { PLAN_NAME_MAX, newPlanId, pickPlanFile, planSummary } from '../../lib/site-plans';
import type { ProgressPhotoView } from '../../lib/site-progress';
import { errorText } from '../progress-manager';
import { useSitePlans, type SitePlansApi } from '../site-plans-api';
import { Card, Notice } from './mobile-ui';

// 도면 그림 on the phone's site screen (spec 2026-12-31-site-floor-plans): the plans kept with the site, opened large by a
// tap, and a paper plan added as a photo. Deleting is done on the PC.
export function SitePlansSection({
  siteId,
  api,
  onOpenPhotos,
  onDraftChange,
}: {
  siteId: string;
  api: SitePlansApi;
  onOpenPhotos: (photos: ProgressPhotoView[], index: number) => void;
  // A photo is picked and not saved, or on its way: the page asks before the site screen is left.
  onDraftChange: (draft: { dirty: boolean; busy: boolean }) => void;
}) {
  const { plans, error, retry, fresh, add } = useSitePlans(api, siteId);
  const [picked, setPicked] = useState<{ id: string; file: File; url: string } | null>(null);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const buttonsRef = useRef<HTMLDivElement>(null);

  useEffect(() => () => void (picked && URL.revokeObjectURL(picked.url)), [picked]);
  const dirty = picked !== null;
  useEffect(() => {
    onDraftChange({ dirty, busy: saving });
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      onDraftChange({ dirty: false, busy: false });
    };
  }, [dirty, saving, onDraftChange]);

  const pick = (files: File[]) => {
    const result = pickPlanFile(files);
    if (!result) return;
    if ('error' in result) return setProblem(result.error);
    setProblem('');
    setName('');
    setPicked({ id: newPlanId(), file: result.file, url: URL.createObjectURL(result.file) });
  };
  const save = async () => {
    if (!picked || saving) return;
    setSaving(true);
    setProblem('');
    try {
      await add(picked.file, name, picked.id);
      setPicked(null);
    } catch (caught) {
      setProblem(errorText(caught, '도면을 저장하지 못했어요. 다시 시도해 주세요.'));
    } finally {
      setSaving(false);
    }
  };
  const open = async (id: string) => {
    setProblem('');
    try {
      const shown = (await fresh()).filter((plan) => plan.photo.url);
      const index = shown.findIndex((plan) => plan.id === id);
      if (index < 0) setProblem('그림을 불러오지 못했어요. 잠시 후 다시 눌러 주세요.');
      else onOpenPhotos(shown.map((plan) => plan.photo), index);
    } catch (caught) {
      setProblem(errorText(caught, '도면을 불러오지 못했어요.'));
    }
  };

  const picture = (plan: { id: string; name: string; photo: ProgressPhotoView }, className: string) => (
    <button key={plan.id} type="button" onClick={() => void open(plan.id)} aria-label={`${plan.name} 크게 보기`} className={`overflow-hidden rounded-[10px] border border-[#eadfcd] bg-white ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {plan.photo.url && <img src={plan.photo.url} alt="" loading="lazy" className="h-full w-full object-contain" />}
    </button>
  );

  if (error) return <Notice onRetry={retry}>{error}</Notice>;
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[15px] font-bold text-[#171512]">도면 그림</span>
        {plans && !picked && (
          <label className="-my-2 cursor-pointer py-2 text-[13px] font-semibold text-[#6b5230]">
            + 사진으로 넣기
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(event) => {
                pick(Array.from(event.target.files ?? []));
                event.target.value = '';
              }}
            />
          </label>
        )}
      </div>

      {picked ? (
        <div className="mt-2.5 space-y-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={picked.url}
            alt="넣을 도면"
            className="max-h-[240px] w-full rounded-[10px] border border-[#eadfcd] object-contain"
            // The floating [실행내역서 등록] would cover the buttons at the bottom of the screen.
            onLoad={() => buttonsRef.current?.scrollIntoView({ block: 'center' })}
            onError={() => {
              setPicked(null);
              setProblem('이 사진은 열 수 없어요. JPG나 PNG 사진으로 넣어 주세요.');
            }}
          />
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={PLAN_NAME_MAX}
            disabled={saving}
            aria-label="도면 이름"
            placeholder="도면 이름 (예: 84A 타입)"
            className="w-full rounded-xl border border-[#d8d1c5] bg-white px-3 py-2.5 text-base! outline-none focus:border-[#8f6f43]"
          />
          <div ref={buttonsRef} className="flex gap-2">
            <button type="button" onClick={() => setPicked(null)} disabled={saving} className="min-h-[44px] flex-1 rounded-xl border border-[#d8d1c5] bg-white text-sm! font-semibold! disabled:opacity-40">
              취소
            </button>
            <button type="button" onClick={() => void save()} disabled={saving} className="min-h-[44px] flex-1 rounded-xl bg-[#171512] text-sm! font-semibold! text-[#fffdf8] disabled:opacity-60">
              {saving ? '저장하는 중…' : '현장에 저장'}
            </button>
          </div>
        </div>
      ) : plans === null ? (
        <p className="mt-1 text-[13px] text-[#8b8276]">불러오는 중…</p>
      ) : plans.length === 0 ? (
        <p className="mt-1 text-[13px] text-[#625d54]">아직 없어요. 종이 도면을 찍어 올리거나 PC의 견적 작업에서 넣어 주세요.</p>
      ) : (
        <>
          <div className="mt-2.5">{picture(plans[0], 'block h-[230px] w-full')}</div>
          {plans.length > 1 && <div className="mt-2 flex gap-2 overflow-x-auto">{plans.slice(1).map((plan) => picture(plan, 'h-16 w-20 shrink-0'))}</div>}
          <p className="mt-2 text-[13px] text-[#625d54]">{planSummary(plans)} · 누르면 크게 보여요</p>
        </>
      )}
      {problem && <p role="alert" className="mt-2 text-[13px] text-[#8a1f17]">{problem}</p>}
    </Card>
  );
}
