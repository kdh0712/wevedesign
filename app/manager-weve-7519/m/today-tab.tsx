'use client';

import { AlertTriangle, CalendarDays, ChevronRight, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { koreanDateLabel, timeAgo, type MobileOverview, type MobileSite, type MobileTodo } from '../../lib/mobile-overview';
import { Card, EmptyText, InstallGuide, Pill, ProgressBar, SectionTitle } from './mobile-ui';

const todayWork = (site: MobileSite) =>
  (site.schedule?.tasks || []).filter((task) => task.state === 'active' || task.state === 'delayed').map((task) => task.name);

const TODOS_SHOWN = 5;

// The 할 일 given to this person, of every site. A ticked one stays until the next load, so a wrong tick can be taken back.
function MyTodos({
  todos,
  failed,
  userName,
  canOpen,
  onOpenSite,
  onDone,
}: {
  todos: MobileTodo[];
  failed: boolean;
  userName: string;
  canOpen: (siteId: string) => boolean;
  onOpenSite: (siteId: string) => void;
  onDone: (id: string, done: boolean) => Promise<void>;
}) {
  const [error, setError] = useState('');
  const [showAll, setShowAll] = useState(false);
  const open = todos.filter((todo) => !todo.done).length;

  const tick = async (todo: MobileTodo) => {
    setError('');
    try {
      await onDone(todo.id, !todo.done);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '체크하지 못했어요.');
    }
  };

  return (
    <section className="rounded-2xl border border-[#eadfcd] bg-white px-4 py-3">
      <h2 className="font-bold text-[#171512]">내 할 일 {open > 0 ? open : ''}</h2>
      {failed && <p className="mt-1 text-sm text-[#8a1f17]">할 일을 새로 읽지 못했어요. 새로고침해 주세요.</p>}
      {error && (
        <p className="mt-1 text-sm text-[#8a1f17]" role="alert">
          {error}
        </p>
      )}
      <ul className="divide-y divide-[#f1ebe0]">
        {(showAll ? todos : todos.slice(0, TODOS_SHOWN)).map((todo) => {
          const words = (
            <>
              <span className={`block whitespace-pre-wrap [overflow-wrap:anywhere] text-sm ${todo.done ? 'text-[#8b8276] line-through' : 'text-[#171512]'}`}>{todo.text}</span>
              <span className="block text-xs text-[#625d54]">
                {todo.siteTitle}
                {todo.byName && todo.byName !== userName ? ` · ${todo.byName}` : ''}
              </span>
            </>
          );
          return (
            <li key={todo.id} className="flex items-start">
              <label className="-ml-2 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center">
                <input
                  type="checkbox"
                  checked={Boolean(todo.done)}
                  onChange={() => void tick(todo)}
                  aria-label={`${todo.text} ${todo.done ? '안 한 일로 되돌리기' : '끝낸 일로 체크'}`}
                  className="h-5 w-5 accent-[#171512]"
                />
              </label>
              {canOpen(todo.siteId) ? (
                <button type="button" onClick={() => onOpenSite(todo.siteId)} className="min-w-0 flex-1 py-2.5 text-left">
                  {words}
                </button>
              ) : (
                <div className="min-w-0 flex-1 py-2.5">{words}</div>
              )}
            </li>
          );
        })}
      </ul>
      {todos.length > TODOS_SHOWN && (
        <button type="button" onClick={() => setShowAll((shown) => !shown)} className="h-10 text-xs! font-semibold! text-[#8f6f43]">
          {showAll ? '접기' : `더 보기 (${todos.length - TODOS_SHOWN}개)`}
        </button>
      )}
    </section>
  );
}

export function TodayTab({
  overview,
  userName,
  nowMs,
  onOpenSite,
  onTodoDone,
  onOpenConsultations,
}: {
  overview: MobileOverview;
  userName: string;
  nowMs: number;
  onOpenSite: (siteId: string) => void;
  onTodoDone: (id: string, done: boolean) => Promise<void>;
  onOpenConsultations?: () => void;
}) {
  const byId = new Map(overview.sites.map((site) => [site.id, site]));
  const activeSites = overview.activeSiteIds.map((id) => byId.get(id)).filter((site): site is MobileSite => Boolean(site));
  const delayed = activeSites.flatMap((site) =>
    (site.schedule?.tasks || []).filter((task) => task.state === 'delayed').map((task) => ({ site, task })),
  );
  const newConsultations = (overview.consultations || []).filter((item) => item.status === '신규');
  const latest = newConsultations[0];

  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm text-[#625d54]">{koreanDateLabel(overview.today)}</p>
        <h1 className="text-[22px] font-bold leading-tight text-[#171512]">
          {userName}님, 오늘 현장 {activeSites.length}곳
        </h1>
      </div>

      <InstallGuide />

      {onOpenConsultations && newConsultations.length > 0 && (
        <button
          type="button"
          onClick={onOpenConsultations}
          className="flex w-full items-center gap-3 rounded-2xl bg-[#171512] px-4 py-3 text-left text-[#fffdf8] active:opacity-90"
        >
          <MessageCircle className="h-5 w-5 shrink-0 text-[#f1c76a]" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block font-bold">새 상담 {newConsultations.length}건</span>
            {latest && (
              <span className="block truncate text-xs text-[#d8d1c5]">
                가장 최근 {timeAgo(latest.createdAt, nowMs)}
                {latest.region ? ` · ${latest.region}` : ''}
              </span>
            )}
          </span>
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      )}

      {(overview.myTodos.length > 0 || overview.todosFailed) && (
        <MyTodos todos={overview.myTodos} failed={Boolean(overview.todosFailed)} userName={userName} canOpen={(id) => byId.has(id)} onOpenSite={onOpenSite} onDone={onTodoDone} />
      )}

      {delayed.length > 0 && (
        <div className="rounded-2xl border border-[#f3c9a6] bg-[#fff4ea] px-4 py-3 text-[#7c2d12]">
          <p className="flex items-center gap-2 font-bold">
            <AlertTriangle className="h-4 w-4 text-[#c2410c]" aria-hidden="true" />
            지연 {delayed.length}건
          </p>
          <ul className="mt-1 space-y-1 text-sm">
            {delayed.map(({ site, task }) => (
              <li key={`${site.id}/${task.id}`}>
                <button type="button" onClick={() => onOpenSite(site.id)} className="text-left underline-offset-2 active:underline">
                  {site.title} · {task.name} ({task.percent}%)
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <SectionTitle>진행 중 현장</SectionTitle>
      {activeSites.length === 0 ? (
        <EmptyText>오늘 진행 중인 현장이 없어요.</EmptyText>
      ) : (
        activeSites.map((site) => {
          const work = todayWork(site);
          const openTodos = overview.openTodoCounts?.[site.id] || 0;
          return (
            <Card key={site.id} onClick={() => onOpenSite(site.id)}>
              <span className="flex items-center justify-between gap-3">
                <span className="truncate font-bold text-[#171512]">{site.title}</span>
                <span className="flex shrink-0 items-center gap-2 text-sm text-[#625d54]">
                  {openTodos > 0 && <Pill>할 일 {openTodos}</Pill>}
                  {site.schedule && <span>{site.schedule.percent}%</span>}
                </span>
              </span>
              <span className="mb-2 mt-0.5 block truncate text-sm text-[#625d54]">
                {work.length > 0 ? `오늘: ${work.join(' · ')}` : site.schedule ? '오늘 예정된 공정 없음' : '공정표 없음'}
              </span>
              {site.schedule && <ProgressBar percent={site.schedule.percent} />}
            </Card>
          );
        })
      )}

      {overview.tomorrow.length > 0 && (
        <div className="space-y-1 px-1 text-sm text-[#625d54]">
          {overview.tomorrow.map((item) => (
            <p key={`${item.siteId}/${item.taskId}`} className="flex items-start gap-2">
              <CalendarDays className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                내일 시작: {item.taskName} ({item.siteTitle}){item.vendorName ? ` · ${item.vendorName}` : ''}
              </span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
