'use client';

import { ArrowLeft, Camera, ChevronRight, FileText, MapPin, MessagesSquare, Phone, Ruler, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CustomerEstimateView } from '../../lib/mobile-estimate';
import {
  SITE_CATEGORIES,
  countSiteCategories,
  pickSiteCategory,
  siteCategory,
  sortSitesForList,
  type MobileOverview,
  type MobileSite,
  type SiteCategoryChoice,
} from '../../lib/mobile-overview';
import type { SiteNote } from '../../lib/site-notes';
import type { ProgressPhotoView, ProgressUpdateView } from '../../lib/site-progress';
import { errorText, formatReportDay, memoPreview } from '../progress-manager';
import { SiteMeasureEditor } from '../site-measure-editor';
import type { SiteMeasureApi } from '../site-measure-api';
import type { SitePlansApi } from '../site-plans-api';
import type { SiteNotesApi } from '../site-notes-api';
import { SiteNotesSection } from '../site-notes-section';
import { EstimateView } from './estimate-view';
import { ActionTile, CallButton, Card, EmptyText, Notice, ProgressBar, SectionTitle, StatePill } from './mobile-ui';
import { SitePlansSection } from './site-plans-section';

const mapHref = (address: string) => `https://map.kakao.com/link/search/${encodeURIComponent(address)}`;
const shortDate = (date: string) => date.slice(5).replace('-', '/');

type NotesProps = {
  notesApi: SiteNotesApi;
  viewer: { loginId: string; role: string };
  onNotesChange: (siteId: string, notes: SiteNote[], me: string) => void;
};

// The site's 대화 room, as its button in the detail shows it.
type SiteChat = { unread: number; lastLine: string };
type ChatProps = { siteChat: (siteId: string) => SiteChat; onOpenChat: (siteId: string) => void };
// 도면 그림: opened over the whole screen by the page, so the back button closes it first.
type PlansProps = {
  plansApi: SitePlansApi;
  onOpenPhotos: (photos: ProgressPhotoView[], index: number) => void;
  onPlanDraftChange: (draft: { dirty: boolean; busy: boolean }) => void;
};

// The estimate and the 실측 도면 are levels on top of the site detail.
export type SiteView = 'detail' | 'estimate' | 'measure';

export function SitesTab({
  overview,
  selectedId,
  onSelect,
  onOpenReport,
  loadReports,
  view,
  onViewChange,
  loadEstimate,
  measureApi,
  ...notes
}: {
  overview: MobileOverview;
  selectedId: string | null;
  onSelect: (siteId: string | null) => void;
  onOpenReport?: (siteId: string) => void;
  loadReports: (siteId: string) => Promise<ProgressUpdateView[]>;
  // The estimate is a level on top of the site detail; the page keeps it so the back button can close it first.
  view: SiteView;
  onViewChange: (view: SiteView) => void;
  loadEstimate: (siteId: string) => Promise<CustomerEstimateView | null>;
  measureApi: SiteMeasureApi;
} & NotesProps &
  ChatProps &
  PlansProps) {
  const selected = selectedId ? overview.sites.find((site) => site.id === selectedId) : undefined;
  if (selected && view === 'estimate' && overview.canViewEstimates) {
    return <EstimateView siteId={selected.id} siteTitle={selected.title} load={loadEstimate} onBack={() => onViewChange('detail')} />;
  }
  if (selected && view === 'measure') {
    return <SiteMeasureEditor siteId={selected.id} siteTitle={selected.title} api={measureApi} onClose={() => onViewChange('detail')} />;
  }
  if (selected) {
    return (
      <SiteDetail
        site={selected}
        onBack={() => onSelect(null)}
        onOpenReport={onOpenReport}
        onOpenEstimate={overview.canViewEstimates ? () => onViewChange('estimate') : undefined}
        onOpenMeasure={() => onViewChange('measure')}
        loadReports={loadReports}
        {...notes}
      />
    );
  }
  return <SiteList sites={overview.sites} onSelect={onSelect} />;
}

// The category chosen last on this phone; storage can throw (private mode, blocked storage), and then it is not kept.
const CATEGORY_KEY = 'weve-staff-site-category';
function readCategory(): unknown {
  try {
    return window.localStorage.getItem(CATEGORY_KEY);
  } catch {
    return null;
  }
}
function keepCategory(category: SiteCategoryChoice) {
  try {
    window.localStorage.setItem(CATEGORY_KEY, category);
  } catch {
    // Not kept; the list opens on the first category with sites next time.
  }
}

// One category at a time (chips above the list), so the list stays short. A search looks through every category.
function SiteList({ sites, onSelect }: { sites: MobileSite[]; onSelect: (siteId: string) => void }) {
  const [query, setQuery] = useState('');
  const counts = useMemo(() => countSiteCategories(sites), [sites]);
  const [chosen, setChosen] = useState<SiteCategoryChoice | null>(null);
  const category: SiteCategoryChoice = chosen ?? pickSiteCategory(typeof window === 'undefined' ? null : readCategory(), counts);
  const choose = (next: SiteCategoryChoice) => {
    setChosen(next);
    keepCategory(next);
  };
  const searching = query.trim() !== '';
  const groups = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matches = (site: MobileSite) => {
      const text = `${site.title} ${site.customerName} ${site.address} ${site.status}`.toLowerCase();
      return words.every((word) => text.includes(word));
    };
    const shown = sortSitesForList(sites.filter(matches));
    if (words.length > 0) return [{ title: '', sites: shown }];
    if (category) return [{ title: '', sites: shown.filter((site) => siteCategory(site.status) === category) }];
    return SITE_CATEGORIES.map((title) => ({ title, sites: shown.filter((site) => siteCategory(site.status) === title) })).filter(
      (group) => group.sites.length > 0,
    );
  }, [sites, query, category]);
  const empty = groups.every((group) => group.sites.length === 0);
  const chip = (value: SiteCategoryChoice, label: string, count: number) => {
    const active = !searching && category === value;
    return (
      <button
        key={value || 'all'}
        type="button"
        onClick={() => choose(value)}
        aria-pressed={active}
        className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[14px]! font-semibold! ${
          active ? 'border-[#171512] bg-[#171512] text-white' : 'border-[#d8d1c5] bg-white text-[#171512] active:bg-[#faf6ef]'
        } ${count === 0 && !active ? 'opacity-50' : ''}`}
      >
        {label}
        <span className={`text-[12px]! tabular-nums ${active ? 'text-white/75' : 'text-[#8b8276]'}`}>{count}</span>
      </button>
    );
  };

  return (
    <div className="space-y-3">
      <h1 className="text-[22px] font-bold text-[#171512]">현장</h1>
      <label className="flex h-11 items-center gap-2 rounded-xl border border-[#d8d1c5] bg-white px-3">
        <Search className="h-4 w-4 text-[#8b8276]" aria-hidden="true" />
        <span className="sr-only">현장 검색</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="현장, 고객, 주소"
          className="min-w-0 flex-1 bg-transparent text-base text-[#171512] outline-none placeholder:text-[#a59d90]"
        />
      </label>
      <nav aria-label="현장 분류" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {SITE_CATEGORIES.filter((value) => value !== '기타' || counts.기타 > 0).map((value) => chip(value, value, counts[value]))}
        {chip('', '전체', sites.length)}
      </nav>
      {searching && <p className="px-1 text-xs text-[#625d54]">모든 분류에서 찾았어요.</p>}
      {empty ? (
        <EmptyText>{searching ? '찾는 현장이 없어요.' : category ? `${category} 현장이 없어요.` : '진행 중인 현장이 없어요.'}</EmptyText>
      ) : (
        groups.map((group) => (
          <section key={group.title || 'list'} className="space-y-1.5">
            {group.title && (
              <h2 className="px-1 pt-1 text-sm font-bold text-[#625d54]">
                {group.title} <span className="font-semibold text-[#8b8276]">{group.sites.length}</span>
              </h2>
            )}
            <div className="overflow-hidden rounded-2xl border border-[#eadfcd] bg-white">
              {group.sites.map((site, index) => (
                <button
                  key={site.id}
                  type="button"
                  onClick={() => onSelect(site.id)}
                  className={`flex w-full items-center gap-3 px-4 py-3 text-left active:bg-[#faf6ef] ${index > 0 ? 'border-t border-[#f1ebe0]' : ''}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-[#171512]">{site.title}</span>
                    <span className="block truncate text-xs text-[#625d54]">
                      {[site.status, site.customerName, site.schedule ? `${site.schedule.percent}%` : ''].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#a59d90]" aria-hidden="true" />
                </button>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

function SiteDetail({
  site,
  onBack,
  onOpenReport,
  onOpenEstimate,
  onOpenMeasure,
  loadReports,
  siteChat,
  onOpenChat,
  plansApi,
  onOpenPhotos,
  onPlanDraftChange,
  notesApi,
  viewer,
  onNotesChange,
}: {
  site: MobileSite;
  onBack: () => void;
  onOpenReport?: (siteId: string) => void;
  onOpenEstimate?: () => void;
  onOpenMeasure: () => void;
  loadReports: (siteId: string) => Promise<ProgressUpdateView[]>;
} & NotesProps &
  ChatProps &
  PlansProps) {
  const chat = siteChat(site.id);
  const [reports, setReports] = useState<ProgressUpdateView[] | null>(null);
  const [reportError, setReportError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setReports(null);
    setReportError('');
    loadReports(site.id)
      .then((updates) => alive && setReports(updates))
      .catch((error) => alive && setReportError(errorText(error, '최근 보고를 불러오지 못했습니다.')));
    return () => {
      alive = false;
    };
  }, [site.id, loadReports, attempt]);

  return (
    <div className="space-y-3">
      <button type="button" onClick={onBack} className="-ml-1 flex h-10 items-center gap-1 pr-3 text-sm text-[#625d54]">
        <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        현장 목록
      </button>
      <div>
        <h1 className="text-[22px] font-bold leading-tight text-[#171512]">{site.title}</h1>
        <p className="mt-0.5 text-sm text-[#625d54]">{[site.address, site.status].filter(Boolean).join(' · ')}</p>
        {site.customerName && <p className="text-sm text-[#625d54]">고객 {site.customerName}</p>}
      </div>

      <div className="flex gap-2">
        {site.customerPhone && (
          <ActionTile icon={<Phone className="h-5 w-5" aria-hidden="true" />} label="고객 전화" href={`tel:${site.customerPhone.replace(/[^\d+]/g, '')}`} />
        )}
        {site.address && <ActionTile icon={<MapPin className="h-5 w-5" aria-hidden="true" />} label="길 안내" href={mapHref(site.address)} />}
        {onOpenReport && <ActionTile icon={<Camera className="h-5 w-5" aria-hidden="true" />} label="보고 쓰기" onClick={() => onOpenReport(site.id)} />}
        {onOpenEstimate && <ActionTile icon={<FileText className="h-5 w-5" aria-hidden="true" />} label="견적" onClick={onOpenEstimate} />}
        <ActionTile icon={<Ruler className="h-5 w-5" aria-hidden="true" />} label="실측" onClick={onOpenMeasure} />
      </div>

      <Card onClick={() => onOpenChat(site.id)}>
        <span className="flex items-center gap-3">
          <MessagesSquare className="h-5 w-5 shrink-0 text-[#171512]" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold text-[#171512]">이 현장 대화</span>
            <span className="block truncate text-[13px] text-[#625d54]">{chat.lastLine || '아직 대화가 없어요'}</span>
          </span>
          {chat.unread > 0 ? (
            <span className="min-w-[20px] rounded-full bg-[#171512] px-1.5 text-center text-[11px] font-bold leading-5 text-[#f1c76a]" aria-label={`안 읽은 메시지 ${chat.unread}개`}>
              {chat.unread > 99 ? '99+' : chat.unread}
            </span>
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0 text-[#a59d90]" aria-hidden="true" />
          )}
        </span>
      </Card>

      <SitePlansSection key={`plans-${site.id}`} siteId={site.id} api={plansApi} onOpenPhotos={onOpenPhotos} onDraftChange={onPlanDraftChange} />

      {site.memo && (
        <Card>
          <p className="text-xs font-semibold text-[#8b8276]">PC 메모</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-[#171512]">{site.memo}</p>
        </Card>
      )}

      {site.schedule ? (
        <>
          <Card>
            <div className="mb-2 flex items-center justify-between">
              <span className="font-bold text-[#171512]">전체 진행</span>
              <span className="font-bold text-[#171512]">{site.schedule.percent}%</span>
            </div>
            <ProgressBar percent={site.schedule.percent} />
            <p className="mt-2 text-xs text-[#625d54]">
              {shortDate(site.schedule.startDate)} ~ {shortDate(site.schedule.endDate)}
            </p>
          </Card>
          <SectionTitle aside={site.schedule.tasks.length > 6 ? '위아래로 넘겨 보기' : undefined}>공정표 · {site.schedule.tasks.length}개</SectionTitle>
          <ScheduleBox siteId={site.id} currentIndex={site.schedule.tasks.findIndex((task) => task.state !== 'done')}>
            {site.schedule.tasks.map((task, index) => (
              <div
                key={task.id}
                data-task-index={index}
                className={`flex min-h-[52px] items-center gap-3 px-4 py-2 ${index > 0 ? 'border-t border-[#f1ebe0]' : ''}`}
              >
                <StatePill state={task.state} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-[#171512]">
                    {task.name}
                    {task.state === 'delayed' || task.state === 'active' ? ` · ${task.percent}%` : ''}
                  </span>
                  <span className="block truncate text-xs text-[#8b8276]">
                    {shortDate(task.startDate)}~{shortDate(task.endDate)}
                    {task.vendorName ? ` · ${task.vendorName}` : ''}
                  </span>
                </span>
                <CallButton phone={task.vendorPhone} label={`${task.vendorName || '거래처'} 전화`} small />
              </div>
            ))}
          </ScheduleBox>
        </>
      ) : (
        <EmptyText>견적에 공정표가 없어요.</EmptyText>
      )}

      <SiteNotesSection key={site.id} siteId={site.id} api={notesApi} viewer={viewer} onNotesChange={onNotesChange} />

      <SectionTitle>최근 보고</SectionTitle>
      {reportError ? (
        <Notice onRetry={() => setAttempt((value) => value + 1)}>{reportError}</Notice>
      ) : reports === null ? (
        <p className="px-1 text-sm text-[#8b8276]">불러오는 중…</p>
      ) : reports.length === 0 ? (
        <EmptyText>아직 올린 보고가 없어요.</EmptyText>
      ) : (
        reports.slice(0, 3).map((report) => {
          const photo = report.photos.find((item) => item.url);
          return (
            <Card key={report._id}>
              <div className="flex gap-3">
                {photo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo.url} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover" loading="lazy" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-[#8b8276]">
                    {formatReportDay(report.reportDate)}
                    {report.designer ? ` · ${report.designer}` : ''}
                    {report.photos.length > 0 ? ` · 사진 ${report.photos.length}` : ''}
                  </p>
                  <p className="mt-0.5 text-sm text-[#171512]">{memoPreview(report.workDetail, 60) || '내용 없음'}</p>
                </div>
              </div>
            </Card>
          );
        })
      )}
    </div>
  );
}

// The 공정표 in a box of about six rows that scrolls on its own, opened at the first task not done yet (finished tasks
// sit above it), so a long schedule does not push 현장 기록 and 최근 보고 far down the page.
function ScheduleBox({ siteId, currentIndex, children }: { siteId: string; currentIndex: number; children: ReactNode }) {
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = boxRef.current;
    if (!box || currentIndex <= 0) return;
    const row = box.querySelector<HTMLElement>(`[data-task-index="${currentIndex}"]`);
    // One finished task stays in view above the current one.
    if (row) box.scrollTop = Math.max(0, row.offsetTop - 52);
  }, [siteId, currentIndex]);
  return (
    <div
      ref={boxRef}
      tabIndex={0}
      aria-label="공정표 (위아래로 넘겨 보기)"
      className="relative max-h-[324px] overflow-y-auto overscroll-contain rounded-2xl [scrollbar-width:thin] border border-[#eadfcd] bg-white"
    >
      {children}
    </div>
  );
}
