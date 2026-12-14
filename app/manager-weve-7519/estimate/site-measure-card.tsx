'use client';

import { useEffect, useState } from 'react';
import type { SiteMeasureView } from '../../lib/site-measure';
import { SiteMeasureEditor } from '../site-measure-editor';
import { downloadMeasureDxf, type SiteMeasureApi } from '../site-measure-api';

// The SITE box's 실측 도면 line: what the phone (or anyone) drew for this site, a button to open it full screen, and the CAD
// file (DXF) of it for the office's CAD program.
export function SiteMeasureCard({ siteId, siteTitle, api }: { siteId: string; siteTitle: string; api: SiteMeasureApi }) {
  const [measure, setMeasure] = useState<SiteMeasureView | null | undefined>(undefined); // undefined while loading
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (open) return; // read again when the editor closes
    let alive = true;
    setMeasure(undefined);
    setError('');
    api
      .get(siteId)
      .then((value) => alive && setMeasure(value))
      .catch((caught) => alive && setError(caught instanceof Error ? caught.message : '실측 도면을 불러오지 못했습니다.'));
    return () => {
      alive = false;
    };
  }, [api, siteId, open, attempt]);

  const summary = measure
    ? `공간 ${measure.summary.rooms} · 문·창 ${measure.summary.openings} · ${measure.summary.areaM2.toLocaleString('ko-KR')}m²${
        measure.updatedByName ? ` · ${measure.updatedByName}` : ''
      }`
    : '';
  const button = 'rounded-md border border-[#d5dde2] bg-white px-2.5 py-1 text-xs font-semibold text-[#171512] hover:bg-[#f2f6f8] disabled:opacity-40';

  return (
    <div className="no-print mt-2 flex flex-wrap items-center gap-2 border-t border-[#e3eaee] pt-2 text-xs">
      <span className="font-bold text-[#1d6d7b]">실측 도면</span>
      <span className="min-w-0 flex-1 truncate text-[#60717d]">
        {error ? (
          <button type="button" onClick={() => setAttempt((value) => value + 1)} className="text-red-600 underline underline-offset-2">
            {error} 다시 불러오기
          </button>
        ) : measure === undefined ? (
          '불러오는 중…'
        ) : measure ? (
          summary
        ) : (
          '아직 없음 · 직원 앱 현장 화면의 [실측]에서 그려요'
        )}
      </span>
      <button type="button" onClick={() => setOpen(true)} disabled={measure === undefined && !error} className={button}>
        {measure ? '도면 열기' : '도면 그리기'}
      </button>
      <button
        type="button"
        onClick={() => measure && downloadMeasureDxf(measure.plan, siteTitle)}
        disabled={!measure || measure.summary.rooms === 0}
        className={button}
        title="오토캐드·ZWCAD 등에서 여는 DXF 파일"
      >
        CAD 파일 (DXF)
      </button>
      {open && <SiteMeasureEditor siteId={siteId} siteTitle={siteTitle} api={api} onClose={() => setOpen(false)} closeLabel="견적으로" />}
    </div>
  );
}
