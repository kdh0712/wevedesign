'use client';

// 견적 작업 without a site in the address: the sites as cards to choose from (spec
// docs/superpowers/specs/2026-12-28-estimate-site-cards-design.md). Each card is a plain link to the page with ?siteId=, so a
// new tab, a copied link and the browser's back button work, and one site's estimate can never stay under another's name.
// 원가 and 마진 are only in the 요약 popup: a customer may be looking at the cards.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Loader2, Plus, Search, X } from 'lucide-react';
import { ManagerLoadingScreen } from '@/app/lib/manager-loading-screen';
import {
  buildSiteCards,
  estimateWorkUrl,
  estimatedCostOf,
  estimatedMarginOf,
  estimatedMarginRateOf,
  versionTypeLabel,
  workedLabel,
  type CardEstimate,
  type CardSite,
  type SiteCard,
} from '../../lib/estimate-site-cards';
import { findTargetUrl } from '../../lib/quick-find';
import { SITE_LIST_FILTERS, countSiteListFilters, filterSiteList, type SiteListFilter } from '../../lib/site-list-filter';
import { Panel, statusBadgeClass } from '../office-ui';
import { QuickFind } from '../quick-find';

export type SiteCardData = { sites: CardSite[]; estimates: CardEstimate[] };

const MANAGER_PATH = '/manager-weve-7519';
// The chosen chip, kept while the browser tab is open: coming back from a site shows the same cards.
const FILTER_KEY = 'weve-estimate-cards-filter';
// Coming back to a tab left open longer than this reads the cards again.
const STALE_MS = 60_000;

const won = (value: number) => `${Math.round(Number(value) || 0).toLocaleString('ko-KR')}원`;
const versionName = (estimate: CardEstimate) => `${versionTypeLabel(estimate.versionType)} · ${estimate.versionLabel || '버전명 없음'}`;
const siteName = (site: CardSite) => site.title || '현장명 없음';

function storedFilter(): SiteListFilter {
  try {
    const stored = window.sessionStorage.getItem(FILTER_KEY);
    return SITE_LIST_FILTERS.find((filter) => filter === stored) || '전체';
  } catch {
    return '전체';
  }
}

export function EstimateSiteCards({
  load,
  saveSalesEstimate,
  canAddSites,
  helpButtons,
}: {
  // Both throw an Error with the message to show.
  load: () => Promise<SiteCardData>;
  saveSalesEstimate: (siteId: string, estimateId: string) => Promise<void>;
  canAddSites: boolean;
  // '사용 설명서' and '원격 지원'.
  helpButtons: ReactNode;
}) {
  const [data, setData] = useState<SiteCardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<SiteListFilter>('전체');
  const [query, setQuery] = useState('');
  const [summarySiteId, setSummarySiteId] = useState('');
  // The site whose popup is open right now, for a save that ends after the popup closed.
  const openSummaryRef = useRef('');
  openSummaryRef.current = summarySiteId;
  // The 요약 button that opened the popup; the keyboard returns to it.
  const openerRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (summarySiteId) return;
    openerRef.current?.focus();
    openerRef.current = null;
  }, [summarySiteId]);
  const loadRef = useRef(load);
  loadRef.current = load;
  // The newest read wins; a saved 매출 기준 버전 also drops the reads under way, which may not have it yet.
  const requestRef = useRef(0);
  const loadedAtRef = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++requestRef.current;
    setIsLoading(true);
    try {
      const next = await loadRef.current();
      if (request !== requestRef.current) return;
      setData(next);
      setError('');
      loadedAtRef.current = Date.now();
    } catch (caught) {
      if (request === requestRef.current) setError(caught instanceof Error ? caught.message : '현장을 불러오지 못했습니다.');
    } finally {
      if (request === requestRef.current) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    setFilter(storedFilter());
    void refresh();
    // Back from a site (the browser may show this page as it was left), or back to this tab after a while.
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void refresh();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible' && loadedAtRef.current && Date.now() - loadedAtRef.current > STALE_MS) void refresh();
    };
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  const pickFilter = (next: SiteListFilter) => {
    setFilter(next);
    try {
      window.sessionStorage.setItem(FILTER_KEY, next);
    } catch {
      // Private mode: the chip still works, it is just not remembered.
    }
  };

  const sites = useMemo(() => data?.sites || [], [data]);
  const findLists = useMemo(() => ({ sites }), [sites]);
  const cards = useMemo(() => buildSiteCards(sites, data?.estimates || []), [sites, data]);
  const counts = useMemo(() => countSiteListFilters(sites), [sites]);
  const shown = useMemo(() => {
    const ids = new Set(filterSiteList(sites, filter, query).map((site) => site._id));
    return cards.filter((card) => ids.has(card.site._id));
  }, [cards, sites, filter, query]);
  const summary = summarySiteId ? cards.find((card) => card.site._id === summarySiteId) : undefined;
  const now = new Date();

  const changeSalesEstimate = async (siteId: string, estimateId: string) => {
    try {
      await saveSalesEstimate(siteId, estimateId);
    } catch (caught) {
      // The popup shows the message; when it was closed meanwhile, the page does.
      if (openSummaryRef.current !== siteId) {
        const site = sites.find((item) => item._id === siteId);
        setError(`${site ? siteName(site) : '현장'}의 매출 기준 버전이 저장되지 않았어요. ${caught instanceof Error ? caught.message : ''}`.trim());
      }
      throw caught;
    }
    requestRef.current += 1;
    setIsLoading(false);
    setData((current) => current && { ...current, sites: current.sites.map((site) => (site._id === siteId ? { ...site, salesEstimateId: estimateId } : site)) });
  };

  if (!data && isLoading) {
    return (
      <main className="min-h-screen bg-[#eef3f5]">
        <ManagerLoadingScreen message="현장을 불러오는 중입니다" />
      </main>
    );
  }

  // The links look like the buttons beside them: globals.css gives every button the page's font (16px, medium).
  const addSite = canAddSites && (
    <a href={`${MANAGER_PATH}?tab=sites`} className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#171512] px-4 py-2 text-base font-medium text-white transition hover:bg-[#2b2721]">
      <Plus size={16} />새 현장 등록
    </a>
  );

  return (
    <main className="min-h-screen bg-[#edf2f5] text-[#171512]">
      {/* inert: with the popup open, Tab and a screen reader stay in the popup. */}
      <header inert={Boolean(summary)} className="sticky top-0 z-20 border-b border-[#d5dde2] bg-white/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center gap-x-4 gap-y-2">
          <a href={MANAGER_PATH} className="inline-flex items-center gap-2 text-base font-medium text-[#60717d] hover:text-[#171512]">
            <ArrowLeft size={16} />
            관리 페이지로
          </a>
          <div className="hidden h-8 w-px bg-[#d5dde2] sm:block" />
          <div className="mr-auto">
            <p className="hidden text-xs font-bold uppercase tracking-[0.22em] text-[#38a9bd] sm:block">WEVE ESTIMATE</p>
            <h1 className="text-xl font-semibold tracking-normal md:text-2xl">견적 작업</h1>
          </div>
          <QuickFind
            look="button"
            lists={findLists}
            onOpen={(target) => {
              if (target.kind !== 'estimateCards') window.location.href = findTargetUrl(target);
            }}
          />
          {helpButtons}
        </div>
      </header>

      {/* grid-cols-1 holds the column to the screen: long names are cut with … instead of widening the page on a phone. */}
      <div inert={Boolean(summary)} className="mx-auto grid max-w-[1680px] grid-cols-1 gap-4 px-4 py-4">
        {error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-600">
            {error}
            <button type="button" onClick={() => void refresh()} disabled={isLoading} className="rounded-md border border-red-200 bg-white px-3 py-1.5 disabled:opacity-60">
              다시 불러오기
            </button>
          </div>
        )}

        {data && (
          <Panel title="견적 작업할 현장을 골라 주세요">
            {sites.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#cfd9df] bg-[#f7fafb] p-8 text-center">
                <p className="text-lg font-semibold">아직 등록된 현장이 없습니다.</p>
                <p className="mb-5 mt-2 text-sm text-[#60717d]">현장을 먼저 등록하면 여기에 카드로 나와요.</p>
                {addSite}
              </div>
            ) : (
              <>
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  <label className="flex w-full items-center gap-2 rounded-md border border-[#d5dde2] bg-white px-3 py-2 focus-within:border-[#38a9bd] sm:w-80">
                    <Search size={15} className="shrink-0 text-[#60717d]" />
                    <input
                      type="search"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="현장명·고객명·연락처·주소로 찾기"
                      aria-label="견적 현장 찾기"
                      className="min-w-0 flex-1 text-sm outline-none"
                    />
                  </label>
                  <div role="group" aria-label="현장 상태" className="flex flex-wrap gap-1.5">
                    {SITE_LIST_FILTERS.map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => pickFilter(item)}
                        aria-pressed={filter === item}
                        className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                          filter === item ? 'border-[#273541] bg-[#273541] text-white' : 'border-[#d5dde2] bg-white text-[#4d5d66] hover:border-[#9fcbd4]'
                        }`}
                      >
                        {item} <span className={filter === item ? 'text-white/80' : 'text-[#6d7b84]'}>{counts[item]}</span>
                      </button>
                    ))}
                  </div>
                  <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-[#60717d]" aria-live="polite">
                    {isLoading ? (
                      <>
                        <Loader2 className="animate-spin text-[#38a9bd]" size={13} />새로 읽는 중
                      </>
                    ) : (
                      '최근에 작업한 순서'
                    )}
                  </span>
                  {addSite}
                </div>

                {shown.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[#cfd9df] bg-[#f7fafb] px-4 py-10 text-center text-sm text-[#60717d]">조건에 맞는 현장이 없습니다.</p>
                ) : (
                  <ul className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,270px),1fr))]">
                    {shown.map((card) => (
                      <Card
                        key={card.site._id}
                        card={card}
                        now={now}
                        onSummary={(button) => {
                          openerRef.current = button;
                          setSummarySiteId(card.site._id);
                        }}
                      />
                    ))}
                  </ul>
                )}
              </>
            )}
          </Panel>
        )}
      </div>

      {summary && <SummaryDialog card={summary} now={now} onClose={() => setSummarySiteId('')} onChangeSales={(estimateId) => changeSalesEstimate(summary.site._id, estimateId)} />}
    </main>
  );
}

function Card({ card, now, onSummary }: { card: SiteCard; now: Date; onSummary: (button: HTMLButtonElement) => void }) {
  const { site, base, versions } = card;
  const status = site.status || '상담중';
  return (
    <li className="group relative flex flex-col rounded-lg border border-[#d5dde2] bg-white p-4 transition focus-within:border-[#38bcd4] hover:border-[#38bcd4] hover:bg-[#f6fcfd] hover:shadow-md">
      <div className="flex items-start justify-between gap-2">
        {/* The link covers the whole card (after:inset-0); 요약 sits above it. */}
        <a
          href={estimateWorkUrl(site._id)}
          className="min-w-0 truncate text-base font-semibold outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-[#38a9bd]"
          title={siteName(site)}
        >
          {siteName(site)}
        </a>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${statusBadgeClass(status)}`}>{status}</span>
      </div>
      <p className="mt-1 truncate text-sm text-[#60717d]">{[site.customerName, site.address].filter(Boolean).join(' · ') || '고객 정보 없음'}</p>
      <div className="mt-3">
        {base ? (
          <p className="text-xl font-semibold tabular-nums">{won(base.customerEstimateTotal || 0)}</p>
        ) : (
          <p className="text-xl font-semibold text-[#8b6420]">견적 미작성</p>
        )}
        <p className="mt-0.5 min-h-4 text-xs text-[#60717d]">
          {[base && versionTypeLabel(base.versionType), base && `버전 ${versions.length}개`, workedLabel(card, now)].filter(Boolean).join(' · ')}
        </p>
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-[#edf2f5] pt-2 text-sm font-semibold">
        {base ? (
          <button
            type="button"
            onClick={(event) => onSummary(event.currentTarget)}
            aria-label={`${siteName(site)} 견적 요약`}
            className="relative z-10 -ml-2 rounded-md px-2 py-1.5 text-[#4d5d66] underline underline-offset-[3px] hover:text-[#171512]"
          >
            요약
          </button>
        ) : (
          <span />
        )}
        <span aria-hidden="true" className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[#1d6d7b] transition group-hover:bg-[#f1c76a] group-hover:text-[#171512]">
          {base ? '견적 작업' : '견적 쓰기'}
          <ArrowRight size={15} />
        </span>
      </div>
    </li>
  );
}

// 원가, 마진 and the 매출 기준 버전 of one site (the old 견적 요약).
function SummaryDialog({ card, now, onClose, onChangeSales }: { card: SiteCard; now: Date; onClose: () => void; onChangeSales: (estimateId: string) => Promise<void> }) {
  const { site, base, versions, autoBase, chosenId } = card;
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  // The pick being saved; null shows the saved one.
  const [picked, setPicked] = useState<string | null>(null);
  const wantedRef = useRef('');
  const isSavingRef = useRef(false);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const pressedBackdropRef = useRef(false);

  useEffect(() => closeRef.current?.focus(), []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // The arrow keys change the select at every press, so it stays usable during a save (disabled, it would lose the
  // keyboard). One save runs at a time, and the newest pick is saved last.
  const change = async (estimateId: string) => {
    setPicked(estimateId);
    wantedRef.current = estimateId;
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    setIsSaving(true);
    setMessage(null);
    for (let saving: string | null = null; saving !== wantedRef.current; ) {
      saving = wantedRef.current;
      try {
        await onChangeSales(saving);
        setMessage({ tone: 'ok', text: saving ? '매출 기준 버전을 정했어요.' : '매출 기준 버전을 자동으로 되돌렸어요.' });
      } catch (caught) {
        setMessage({ tone: 'error', text: caught instanceof Error ? caught.message : '매출 기준 버전을 저장하지 못했습니다.' });
      }
    }
    isSavingRef.current = false;
    setIsSaving(false);
    setPicked(null);
  };

  const figure = (title: string, value: string, sub: string) => (
    <div className="rounded-lg border border-[#d5dde2] bg-[#f7fafb] px-4 py-3">
      <p className="text-xs font-semibold text-[#60717d]">{title}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
      <p className="mt-0.5 text-xs text-[#60717d]">{sub}</p>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-40 grid grid-cols-1 place-items-center overflow-y-auto bg-[#17212b]/60 p-4"
      onMouseDown={(event) => {
        pressedBackdropRef.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pressedBackdropRef.current && event.target === event.currentTarget) onClose();
      }}
    >
      <section role="dialog" aria-modal="true" aria-labelledby="estimate-summary-title" className="w-full max-w-[680px] rounded-lg bg-white p-5 shadow-2xl md:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="estimate-summary-title" className="text-xl font-semibold md:text-2xl">
              {siteName(site)}
            </h2>
            <p className="mt-1 text-sm text-[#60717d]">{[site.customerName, site.customerPhone, site.address].filter(Boolean).join(' · ') || '고객 정보 없음'}</p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="닫기" className="rounded-md p-2 text-[#60717d] hover:bg-[#edf2f5]">
            <X size={20} />
          </button>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {figure('견적 금액', won(base?.customerEstimateTotal || 0), '고객에게 제안할 금액')}
          {figure('예상 원가', won(estimatedCostOf(base)), '견적서 실행단가 기준')}
          {figure('예상 마진', won(estimatedMarginOf(base)), `${estimatedMarginRateOf(base).toFixed(1)}%`)}
        </div>

        <label className="mt-3 grid gap-1.5 rounded-md border border-[#e2c06d] bg-[#fff8e6] p-3 text-sm">
          <span className="font-semibold">
            매출 기준 버전 <span className="text-xs font-normal text-[#7a571a]">매출 등록의 기준 견적·매출액과 대시보드 견적 기준 예상에 쓰입니다</span>
          </span>
          <select
            value={picked ?? chosenId}
            aria-busy={isSaving}
            onChange={(event) => void change(event.target.value)}
            className="w-full min-w-0 rounded-md border border-[#d8d1c5] bg-white px-3 py-2 text-sm outline-none focus:border-[#8f6f43]"
          >
            <option value="">자동 (변경견적 → 최종안 → 수정안 → 초안){autoBase ? ` · 지금 ${versionName(autoBase)}` : ''}</option>
            {versions.map((estimate) => (
              <option key={estimate._id} value={estimate._id}>
                {versionName(estimate)} · {won(estimate.customerEstimateTotal || 0)}
              </option>
            ))}
          </select>
          <span className="text-xs text-[#7a571a]">이미 등록한 매출의 금액은 바뀌지 않습니다. 필요하면 매출 기록을 열어 고쳐 주세요.</span>
        </label>
        <p role="status" className={`mt-2 min-h-5 text-sm font-semibold ${message?.tone === 'error' ? 'text-red-600' : 'text-[#2f7d45]'}`}>
          {isSaving ? '저장하는 중…' : message?.text}
        </p>

        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[#60717d]">{[`버전 ${versions.length}개`, workedLabel(card, now)].filter(Boolean).join(' · ')}</p>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded-md border border-[#d5dde2] bg-white px-4 py-2.5 text-sm font-semibold">
              닫기
            </button>
            <a href={estimateWorkUrl(site._id)} className="inline-flex items-center gap-1.5 rounded-md bg-[#f1c76a] px-5 py-2.5 text-base font-medium transition hover:bg-[#e5b94f]">
              견적 작업
              <ArrowRight size={15} />
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
