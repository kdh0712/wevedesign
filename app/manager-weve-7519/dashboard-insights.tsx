'use client';

import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { compactWon, marginAxis, marginChartRows, marginTotals, type MarginEstimate, type MarginRow } from '../lib/dashboard-margins';
import { calendarMonth, scheduleSiteColors, weekSiteCount } from '../lib/dashboard-schedule';
import { buildMobileSites, type MobileSite } from '../lib/mobile-overview';
import { monthLabel, monthOf, type MonthDay } from '../lib/mobile-schedule';
import { CALENDAR_WEEKDAYS, isWeekendColumn, shiftMonthKey } from '../lib/schedule-calendar';
import { todayInSeoul } from '../lib/site-progress';
import type { Site } from './office-types';
import { statusBadgeClass } from './office-ui';

// 업무 현황's 현장별 마진 그래프 and 공정 달력 (spec docs/superpowers/specs/2026-12-07-dashboard-margin-calendar-design.md),
// shown under the summary cards to accounts that receive estimate summaries (estimates or sales).

export type InsightEstimate = MarginEstimate & { scheduleJson?: string; holidaysJson?: string };

// Folded or not, remembered per computer.
const FOLD_STORAGE_KEY = 'weve-dashboard-insights-folded';
// The site panel the chart and the day window jump to.
export const DASHBOARD_SITE_PANEL_ID = 'dashboard-site-panel';

const EXPECTED_COLOR = '#84b9f3';
const CURRENT_COLOR = '#1b64be';
const NEGATIVE_TEXT = '#b42318';

const won = (value: number) => `${Math.round(value).toLocaleString('ko-KR')}원`;
const signed = (value: number) => `${value > 0 ? '+' : ''}${compactWon(value)}`;

function readFolded(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(FOLD_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function DashboardInsights({
  sites,
  estimates,
  selectedSiteId,
  onSelectSite,
}: {
  sites: Site[];
  estimates: InsightEstimate[];
  selectedSiteId: string;
  onSelectSite: (siteId: string) => void;
}) {
  const today = todayInSeoul();
  const [folded, setFolded] = useState(readFolded);
  const rows = useMemo(() => marginChartRows(sites, estimates), [sites, estimates]);
  const totals = useMemo(() => marginTotals(rows), [rows]);
  // The phone's 일정 data, built from the dashboard's own lists: listed sites, each with its schedule version's tasks.
  const scheduleSites = useMemo(() => buildMobileSites({ sites, estimates, today, showVendors: true }), [sites, estimates, today]);
  const weekCount = useMemo(() => weekSiteCount(scheduleSites, today), [scheduleSites, today]);

  useEffect(() => {
    try {
      window.localStorage.setItem(FOLD_STORAGE_KEY, folded ? '1' : '0');
    } catch {
      // Not remembered this time.
    }
  }, [folded]);

  const selectSite = (siteId: string) => {
    onSelectSite(siteId);
    document.getElementById(DASHBOARD_SITE_PANEL_ID)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="mt-4 border-t border-[#edf2f5] pt-3">
      <div className="flex items-center gap-3 text-[13px] text-[#33434d]">
        <p className="min-w-0 flex-1 truncate">
          {totals.count > 0 ? (
            <>
              지출을 적은 <b>{totals.count}곳</b> · 예상 마진 <b>{compactWon(totals.estimated)}</b> → 현재 마진 <b>{compactWon(totals.current)}</b>{' '}
              <span className={totals.difference < 0 ? 'font-bold text-[#b42318]' : ''}>({signed(totals.difference)})</span>
            </>
          ) : (
            '지출을 적은 현장 없음'
          )}
          {' · '}이번 주 공사 <b>{weekCount}곳</b>
        </p>
        <button
          type="button"
          onClick={() => setFolded((value) => !value)}
          aria-expanded={!folded}
          className="shrink-0 rounded-md border border-[#d5dde2] bg-white px-2.5 py-1 text-xs font-semibold text-[#4d5d66] hover:bg-[#f7fafb]"
        >
          {folded ? '그래프·달력 펼치기 ▼' : '접기 ▲'}
        </button>
      </div>

      {!folded && (
        <div className="mt-3 grid gap-4 xl:grid-cols-2">
          <MarginChart rows={rows} selectedSiteId={selectedSiteId} onSelect={selectSite} />
          <ScheduleCalendar sites={scheduleSites} today={today} onSelect={selectSite} />
        </div>
      )}
    </div>
  );
}

function PanelTitle({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="flex h-[22px] items-baseline justify-between gap-2">
      <h3 className="text-[15px] font-bold text-[#171512]">{title}</h3>
      <span className="truncate text-xs text-[#87949c]">{hint}</span>
    </div>
  );
}

// ---------- 현장별 마진 ----------

// Room on the right of the largest bar for its value label, in % of the plot width.
const LABEL_ROOM = 14;

type Tip = { row: MarginRow; x: number; y: number };

function MarginChart({ rows, selectedSiteId, onSelect }: { rows: MarginRow[]; selectedSiteId: string; onSelect: (siteId: string) => void }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const axis = useMemo(() => marginAxis(rows.flatMap((row) => [row.figures.estimatedMargin, row.figures.currentMargin ?? 0])), [rows]);
  const x = (value: number) => ((value - axis.min) / (axis.max - axis.min)) * (100 - LABEL_ROOM);
  const zero = x(0);

  return (
    // At xl the column takes the calendar's height (contain: size keeps its own rows from growing the grid row) and scrolls.
    <div className="flex min-h-0 flex-col xl:[contain:size]">
      <PanelTitle title="현장별 마진" hint="계약·시공중·완료 현장 · 최신 최종안 기준" />
      <div className="mt-1.5 flex gap-3.5 text-xs text-[#4d5d66]">
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block h-2.5 w-3 rounded-sm" style={{ backgroundColor: EXPECTED_COLOR }} />
          예상 마진
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="inline-block h-2.5 w-3 rounded-sm" style={{ backgroundColor: CURRENT_COLOR }} />
          현재 마진 (지출·추가 비용 반영)
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="mt-6 text-sm text-[#87949c]">계약·시공중·완료 현장의 견적이 없습니다.</p>
      ) : (
        <div className="mt-1.5 max-h-[360px] min-h-0 overflow-y-auto pr-1 xl:max-h-none xl:flex-1">
          <div className="sticky top-0 z-[2] grid grid-cols-[150px_minmax(0,1fr)] bg-white pb-1 pt-0.5 text-[11px] text-[#87949c]">
            <span />
            <div className="relative h-3.5">
              {axis.ticks.map((tick) => (
                <span key={tick} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${x(tick)}%` }}>
                  {compactWon(tick)}
                </span>
              ))}
            </div>
          </div>
          {rows.map((row) => (
            <button
              key={row.siteId}
              type="button"
              onClick={() => onSelect(row.siteId)}
              onMouseMove={(event) => setTip({ row, x: event.clientX, y: event.clientY })}
              onMouseLeave={() => setTip(null)}
              onFocus={(event) => {
                const box = event.currentTarget.getBoundingClientRect();
                setTip({ row, x: box.left + 150, y: box.bottom - 4 });
              }}
              onBlur={() => setTip(null)}
              className={`grid w-full grid-cols-[150px_minmax(0,1fr)] items-center rounded-md border-b border-[#f1f4f6] py-1 text-left hover:bg-[#f5f9fb] ${
                row.siteId === selectedSiteId ? 'bg-[#eef7f9]' : ''
              }`}
            >
              <span className="min-w-0 pl-1.5 pr-2.5">
                <span className="block truncate text-[13px] font-semibold text-[#171512]">{row.siteTitle}</span>
                <span className="mt-px flex items-center gap-1.5 text-[11px] text-[#87949c]">
                  <span className={`rounded-full px-1.5 text-[10px] font-bold ${statusBadgeClass(row.status)}`}>{row.status}</span>
                  견적 {compactWon(row.figures.customerTotal)}
                </span>
              </span>
              <span className="relative block h-7">
                {axis.ticks.map((tick) => (
                  <span key={tick} className="absolute inset-y-0 w-px bg-[#e6ecef]" style={{ left: `${x(tick)}%` }} />
                ))}
                <span className="absolute -inset-y-0.5 w-px bg-[#9aa8b0]" style={{ left: `${zero}%` }} />
                <MarginBar value={row.figures.estimatedMargin} top={3} color={EXPECTED_COLOR} x={x} zero={zero} />
                {row.figures.currentMargin === null ? (
                  <span className="absolute top-4 whitespace-nowrap text-[11px] leading-[10px] text-[#a0abb2]" style={{ left: `calc(${zero}% + 4px)` }}>
                    미작성
                  </span>
                ) : (
                  <MarginBar value={row.figures.currentMargin} top={16} color={CURRENT_COLOR} x={x} zero={zero} />
                )}
              </span>
            </button>
          ))}
        </div>
      )}
      {tip && <MarginTip tip={tip} />}
    </div>
  );
}

function MarginBar({ value, top, color, x, zero }: { value: number; top: number; color: string; x: (value: number) => number; zero: number }) {
  const end = x(value);
  const negative = value < 0;
  const width = Math.max(Math.abs(end - zero), 0.4);
  return (
    <>
      <span
        className={`absolute h-2.5 ${negative ? 'rounded-l' : 'rounded-r'}`}
        style={{ top, left: `${negative ? end : zero}%`, width: `${width}%`, backgroundColor: color }}
      />
      <span
        className="absolute whitespace-nowrap text-[11px] font-semibold leading-[10px]"
        style={{ top, left: `calc(${negative ? zero : end}% + 6px)`, color: negative ? NEGATIVE_TEXT : '#33434d' }}
      >
        {compactWon(value)}
      </span>
    </>
  );
}

function MarginTip({ tip }: { tip: Tip }) {
  const { row } = tip;
  const figures = row.figures;
  const lines: Array<[string, string]> = [
    ['견적 금액', won(figures.customerTotal)],
    ['견적 예상원가', won(figures.estimatedCost)],
    ['예상 마진', `${won(figures.estimatedMargin)} (${figures.estimatedRate.toFixed(1)}%)`],
    ['지출 합계', figures.expense ? won(figures.expense) : '없음'],
    ['추가 비용', won(figures.additionalCost)],
    [
      '현재 마진',
      figures.currentMargin === null
        ? figures.legacy
          ? '미작성 (예전 방식 견적)'
          : '미작성 (지출을 적으면 계산돼요)'
        : `${won(figures.currentMargin)} (${(figures.currentRate ?? 0).toFixed(1)}%)`,
    ],
  ];
  // Kept inside the window: to the left of the pointer near the right edge.
  const left = typeof window !== 'undefined' && tip.x + 280 > window.innerWidth ? tip.x - 266 : tip.x + 14;
  return (
    <div
      role="tooltip"
      className="pointer-events-none fixed z-30 min-w-[230px] rounded-md bg-[#171512] px-2.5 py-2 text-xs leading-relaxed text-white shadow-lg"
      style={{ left, top: tip.y + 12 }}
    >
      <p className="font-bold">
        {row.siteTitle} <span className="font-normal text-[#b8c4cb]">· {row.versionName}</span>
      </p>
      {lines.map(([label, value]) => (
        <p key={label}>
          <span className="inline-block w-[92px] text-[#b8c4cb]">{label}</span>
          {value}
        </p>
      ))}
    </div>
  );
}

// ---------- 공정 달력 ----------

const MAX_LANES = 3;
const LANE_HEIGHT = 13;
const POP_WIDTH = 290;

// The open day window: which day, and where (px in the calendar box). Its entries are read from the weeks each time, so the
// dashboard's refresh shows in it.
type OpenDay = { date: string; left: number; top?: number; bottom?: number };

function ScheduleCalendar({ sites, today, onSelect }: { sites: MobileSite[]; today: string; onSelect: (siteId: string) => void }) {
  const thisMonth = monthOf(today);
  const [month, setMonth] = useState(thisMonth);
  const [open, setOpen] = useState<OpenDay | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const weeks = useMemo(() => calendarMonth(sites, month, today, MAX_LANES), [sites, month, today]);
  const colours = useMemo(() => scheduleSiteColors(sites), [sites]);
  const colourOf = (siteId: string) => colours.get(siteId) || '#5b6b7a';
  const openedDay = open ? weeks.flatMap((week) => week.days).find((day) => day.date === open.date) : undefined;

  const changeMonth = (next: string) => {
    setOpen(null);
    setMonth(next);
  };

  // The day window closes with Esc or a click outside the calendar (a day click moves it there or, on its own day, closes it).
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(null);
    };
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (popRef.current?.contains(target) || boxRef.current?.contains(target)) return;
      setOpen(null);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  const openDay = (day: MonthDay, event: ReactMouseEvent<HTMLButtonElement>) => {
    if (open?.date === day.date) {
      setOpen(null);
      return;
    }
    const box = boxRef.current?.getBoundingClientRect();
    const cell = event.currentTarget.getBoundingClientRect();
    if (!box) return;
    const left = Math.max(4, Math.min(cell.left - box.left + cell.width / 2 - POP_WIDTH / 2, box.width - POP_WIDTH - 4));
    // Upper half of the month: under the day; lower half: above it.
    const upper = cell.top - box.top < box.height / 2;
    setOpen(upper ? { date: day.date, left, top: cell.bottom - box.top + 2 } : { date: day.date, left, bottom: box.bottom - cell.top + 2 });
  };

  return (
    <div className="flex min-w-0 flex-col">
      <PanelTitle title="공정 달력" hint="모든 현장의 공정 일정" />
      <div className="mt-1.5 flex h-[30px] items-center gap-1.5">
        <button
          type="button"
          aria-label="지난달"
          onClick={() => changeMonth(shiftMonthKey(month, -1))}
          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#d5dde2] bg-white text-[#4d5d66] hover:bg-[#f7fafb]"
        >
          <ChevronLeft size={16} />
        </button>
        <p className="flex-1 text-center text-sm font-bold text-[#171512]">{monthLabel(month)}</p>
        <button
          type="button"
          aria-label="다음 달"
          onClick={() => changeMonth(shiftMonthKey(month, 1))}
          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#d5dde2] bg-white text-[#4d5d66] hover:bg-[#f7fafb]"
        >
          <ChevronRight size={16} />
        </button>
        <button
          type="button"
          onClick={() => changeMonth(thisMonth)}
          className={`rounded-md border border-[#d5dde2] bg-white px-2 py-1 text-xs font-semibold text-[#4d5d66] hover:bg-[#f7fafb] ${month === thisMonth ? 'invisible' : ''}`}
        >
          이번 달로
        </button>
      </div>

      <div ref={boxRef} className="relative mt-1.5 rounded-[10px] border border-[#e3e9ec]">
        <div className="grid grid-cols-7 border-b border-[#edf2f5] text-center text-[11px] font-semibold">
          {CALENDAR_WEEKDAYS.map((weekday, index) => (
            <span key={weekday} className={`py-1 ${isWeekendColumn(index) ? 'text-[#d92d20]' : 'text-[#87949c]'}`}>
              {weekday}
            </span>
          ))}
        </div>
        <div>
          {weeks.map((week) => (
            <div key={week.weekStart} className="relative h-[62px] border-b border-[#f1f4f6] last:border-b-0">
              <div className="grid h-full grid-cols-7">
                {week.days.map((day, column) => (
                  <button
                    key={day.date}
                    type="button"
                    onClick={(event) => openDay(day, event)}
                    aria-label={`${day.date} 일정 보기`}
                    className={`flex items-start justify-between border-l border-[#f6f8f9] px-1.5 py-[3px] text-left first:border-l-0 hover:bg-[#f7fafb] ${
                      open?.date === day.date ? 'bg-[#eaf5f8]' : ''
                    }`}
                  >
                    <span
                      className={`inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[11px] font-semibold ${
                        day.isToday
                          ? 'bg-[#171512] text-white'
                          : isWeekendColumn(column)
                            ? day.inMonth
                              ? 'text-[#d92d20]'
                              : 'text-[#f0a49c]'
                            : day.inMonth
                              ? 'text-[#33434d]'
                              : 'text-[#c4ccd1]'
                      }`}
                    >
                      {Number(day.date.slice(8))}
                    </span>
                    {week.more[column] > 0 && (
                      <span className="rounded-full bg-[#eef2f4] px-[5px] text-[10px] font-bold leading-[15px] text-[#60717d]">+{week.more[column]}</span>
                    )}
                  </button>
                ))}
              </div>
              <div className="pointer-events-none absolute inset-x-0 top-[22px]">
                {week.bars.map((bar) => {
                  const outside = week.days.slice(bar.startCol, bar.endCol + 1).every((day) => !day.inMonth);
                  return (
                    <span
                      key={`${bar.task.siteId}/${bar.task.startDate}`}
                      className={`absolute h-3 truncate px-[5px] text-[10px] font-semibold leading-3 text-white ${
                        bar.startsHere ? 'rounded-l-[3px]' : ''
                      } ${bar.endsHere ? 'rounded-r-[3px]' : ''} ${outside ? 'opacity-45' : ''}`}
                      style={{
                        left: `calc(${(bar.startCol / 7) * 100}% + 2px)`,
                        width: `calc(${((bar.endCol - bar.startCol + 1) / 7) * 100}% - 4px)`,
                        top: bar.lane * LANE_HEIGHT,
                        backgroundColor: colourOf(bar.task.siteId),
                      }}
                    >
                      {bar.task.siteTitle}
                    </span>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {open && openedDay && (
          <div
            ref={popRef}
            role="dialog"
            aria-label={`${openedDay.date} 공사 일정`}
            className="absolute z-10 rounded-[10px] border border-[#d5dde2] bg-white px-3 py-2.5 shadow-[0_8px_24px_rgba(23,21,18,0.14)]"
            style={{ width: POP_WIDTH, left: open.left, ...(open.top !== undefined ? { top: open.top } : { bottom: open.bottom }) }}
          >
            <div className="flex items-center justify-between text-[13px] font-bold text-[#171512]">
              <span>
                {Number(openedDay.date.slice(5, 7))}월 {Number(openedDay.date.slice(8))}일 ({openedDay.weekday}){openedDay.isToday ? ' · 오늘' : ''}
              </span>
              <button type="button" aria-label="닫기" onClick={() => setOpen(null)} className="text-[#87949c] hover:text-[#171512]">
                <X size={16} />
              </button>
            </div>
            {openedDay.entries.length === 0 ? (
              <p className="mt-1 text-xs text-[#a0abb2]">일정 없음</p>
            ) : (
              <ul className="mt-1 max-h-[220px] divide-y divide-[#f1f4f6] overflow-y-auto">
                {openedDay.entries.map((entry) => (
                  <li key={`${entry.siteId}/${entry.taskId}`}>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(null);
                        onSelect(entry.siteId);
                      }}
                      className="flex w-full items-start gap-2 py-1.5 text-left hover:bg-[#f7fafb]"
                    >
                      <span aria-hidden="true" className="mt-1 h-[9px] w-[9px] shrink-0 rounded-full" style={{ backgroundColor: colourOf(entry.siteId) }} />
                      <span className="min-w-0">
                        <span className={`block text-[12.5px] font-semibold ${entry.delayed ? 'text-[#c2410c]' : 'text-[#171512]'}`}>
                          {entry.siteTitle} · {entry.taskName}
                          {entry.delayed ? ' (지연)' : ''}
                        </span>
                        <span className="block text-[11.5px] text-[#60717d]">
                          {[`${entry.dayIndex}/${entry.dayCount}일`, entry.starts ? '시작' : '', entry.ends ? '마감' : '', entry.vendorName || ''].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
