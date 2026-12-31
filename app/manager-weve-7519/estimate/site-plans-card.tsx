'use client';

import { useState } from 'react';
import { planSearchText, planSummary, type PlanSearchSite } from '../../lib/site-plans';
import { errorText } from '../progress-manager';
import { useSitePlans, type SitePlansApi } from '../site-plans-api';
import { SitePlanFindDialog } from './site-plan-find-dialog';
import { SitePlanViewDialog } from './site-plan-view-dialog';

const THUMBS = 3;
const button = 'rounded-md border px-2.5 py-1 text-xs! font-semibold! disabled:opacity-40';
const plain = `${button} border-[#d5dde2] bg-white text-[#171512] hover:bg-[#f2f6f8]`;

// The SITE box's 도면 그림 line (spec 2026-12-31-site-floor-plans): the floor plans kept with the site, and [도면 찾기] to
// look one up by the apartment's name. Saved on its own, apart from the estimate.
export function SitePlansCard({ site, api }: { site: PlanSearchSite & { _id: string }; api: SitePlansApi }) {
  const { plans, error, retry, reload, fresh, add, remove } = useSitePlans(api, site._id);
  const [finding, setFinding] = useState(false);
  // By id: another plan added meanwhile must not change which one is open.
  const [viewing, setViewing] = useState<string | null>(null);
  const [openError, setOpenError] = useState('');
  const siteTitle = site.title || site.address || '현장';
  const count = plans?.length ?? 0;
  const shown = viewing === null ? -1 : (plans ?? []).findIndex((plan) => plan.id === viewing);

  const open = async (id: string) => {
    setOpenError('');
    try {
      const next = await fresh();
      if (next.some((plan) => plan.id === id)) setViewing(id);
      else setOpenError('이 도면은 그사이 지워졌어요.');
    } catch (caught) {
      setOpenError(errorText(caught, '도면을 불러오지 못했어요.'));
    }
  };

  return (
    <div className="no-print mt-2 flex flex-wrap items-center gap-2 border-t border-[#e3eaee] pt-2 text-xs">
      <span className="font-bold text-[#1d6d7b]">도면 그림</span>
      {plans?.slice(0, THUMBS).map((plan) => (
        <button
          key={plan.id}
          type="button"
          onClick={() => void open(plan.id)}
          aria-label={`${plan.name} 크게 보기`}
          title={plan.name}
          className="h-[46px] w-[58px] shrink-0 overflow-hidden rounded border border-[#d5dde2] bg-white hover:border-[#38a9bd]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {plan.photo.url && <img key={plan.photo.url} src={plan.photo.url} alt="" onError={(event) => (event.currentTarget.hidden = true)} className="h-full w-full object-contain" />}
        </button>
      ))}
      <span className="min-w-0 flex-1 truncate text-[#60717d]">
        {error || openError ? (
          <button type="button" onClick={() => {
              setOpenError('');
              retry();
            }} className="text-xs! text-red-600 underline underline-offset-2">
            {error || openError} 다시 불러오기
          </button>
        ) : plans === null ? (
          '불러오는 중…'
        ) : count ? (
          planSummary(plans)
        ) : (
          '아직 없음 · 아파트 이름으로 찾아서 넣어요'
        )}
      </span>
      {plans && count > 0 && (
        <button type="button" onClick={() => void open(plans[0].id)} className={plain}>
          크게 보기
        </button>
      )}
      <button
        type="button"
        onClick={() => setFinding(true)}
        disabled={plans === null}
        className={count ? plain : `${button} border-[#171512] bg-[#171512] text-white hover:bg-[#2c2822]`}
      >
        {count ? '도면 더 넣기' : '도면 찾기'}
      </button>
      {finding && <SitePlanFindDialog siteTitle={siteTitle} searchText={planSearchText(site)} onSave={add} onClose={() => setFinding(false)} />}
      {plans && shown >= 0 && (
        <SitePlanViewDialog
          siteTitle={siteTitle}
          plans={plans}
          index={shown}
          onMove={(index) => setViewing(plans[index].id)}
          onReload={reload}
          onDelete={async (id) => {
            // The one after it is shown next, or the one before; the last one deleted closes the popup.
            const next = plans[shown + 1] ?? plans[shown - 1];
            await remove(id);
            setViewing(next?.id ?? null);
          }}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
}
