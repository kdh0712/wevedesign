'use client';

// 빠른 찾기 (spec docs/superpowers/specs/2026-12-31-quick-find-design.md): the field in the console header, the '찾기' button in
// 견적 작업, and the box both open (Ctrl+K). What is found and where a result leads is in ../lib/quick-find.ts; the page opens
// the target it is given.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import {
  ArrowLeft,
  Boxes,
  CalendarDays,
  ChevronDown,
  ClipboardList,
  Clock,
  CornerDownLeft,
  FileText,
  FolderUp,
  Home,
  Phone,
  Printer,
  Receipt,
  Ruler,
  Search,
  User,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  findAll,
  findStart,
  siteWayTarget,
  siteWays,
  sitesToPick,
  type CommandRow,
  type FindGroup,
  type FindLists,
  type FindRange,
  type FindRow,
  type FindTarget,
} from '../lib/quick-find';
import { recentLabel, type RecentSite } from '../lib/recent-sites';
import type { StoredManagerUser } from '../lib/manager-session-storage';
import { formatPhoneNumber, shortDate, statusBadgeClass } from './office-ui';
import { readRecentSites, storedManagerUser } from './recent-sites';

// globals.css gives every button and input the page's font (16px, medium), so a size of their own needs '!'.

// Any window of the pages: they all lie over the whole page. The shortcut leaves them alone.
const OTHER_WINDOW = '.fixed.inset-0';
const isShown = (element: Element) => element.getClientRects().length > 0;

type FindProps = {
  lists: FindLists;
  // The site on screen in 견적 작업: a function that needs a site opens there.
  openSiteId?: string;
  onOpen: (target: FindTarget) => void;
};

export function QuickFind({ look, ...props }: FindProps & { look: 'field' | 'button' }) {
  // Who is asking, and the sites opened lately, as they were when the box opened (null while closed).
  const [asked, setAsked] = useState<{ user: StoredManagerUser | null; recent: RecentSite[]; now: number } | null>(null);
  const open = () => setAsked({ user: storedManagerUser(), recent: readRecentSites(), now: Date.now() });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // By the key's place: with the Korean keyboard on, K types ㅏ.
      if (event.code !== 'KeyK' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      event.preventDefault();
      if (document.querySelector('dialog[open]') || [...document.querySelectorAll(OTHER_WINDOW)].some(isShown)) return;
      open();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      {look === 'field' ? (
        <button
          type="button"
          onClick={open}
          aria-haspopup="dialog"
          aria-keyshortcuts="Control+K"
          className="flex w-full items-center gap-3 rounded-md border border-[#9fb0ba] bg-[#f7fafb] px-4 py-2.5 text-left text-[15px]! font-normal! text-[#4d5d66] transition hover:border-[#38a9bd] hover:bg-white"
        >
          <Search size={18} aria-hidden="true" />
          <span className="flex-1">현장, 고객, 기능 찾기</span>
          <span className="hidden items-center gap-1 sm:flex" aria-hidden="true">
            <Key>Ctrl</Key>
            <Key>K</Key>
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={open}
          aria-haspopup="dialog"
          aria-keyshortcuts="Control+K"
          title="현장, 기능 찾기 (Ctrl+K)"
          className="inline-flex items-center gap-1.5 rounded-md border border-[#d5dde2] bg-white px-3 py-1.5 text-sm font-semibold text-[#171512] transition hover:bg-[#f7fafb]"
        >
          <Search size={15} aria-hidden="true" />
          찾기
        </button>
      )}
      {asked && <FindBox {...props} {...asked} onClose={() => setAsked(null)} />}
    </>
  );
}

function FindBox({
  lists,
  openSiteId = '',
  onOpen,
  user,
  recent,
  now,
  onClose,
}: FindProps & { user: StoredManagerUser | null; recent: RecentSite[]; now: number; onClose: () => void }) {
  const [query, setQuery] = useState('');
  // The function whose site is being asked for.
  const [picking, setPicking] = useState<CommandRow | null>(null);
  // The row chosen with the arrows or ⌄, by its key: a list read again in the background may move it. '' is the first one.
  const [active, setActive] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // A press that began in the box and ended outside it (text dragged over) does not close it.
  const pressedOutsideRef = useRef(false);
  const id = useId();

  // A modal <dialog> keeps the focus inside, lies over everything and gives the focus back when it closes.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    inputRef.current?.focus();
  }, []);

  const recentIds = useMemo(() => recent.map((site) => site.id), [recent]);
  const openedAt = useMemo(() => new Map(recent.map((site) => [site.id, site.at])), [recent]);
  const ways = useMemo(() => siteWays(user), [user]);
  const groups = useMemo<FindGroup[]>(() => {
    if (picking) return sitesToPick(query, lists.sites || [], recentIds);
    return query.trim() ? findAll(query, lists, user, recentIds) : findStart(lists, user, recentIds);
  }, [picking, query, lists, user, recentIds]);
  const rows = groups.flatMap((group) => group.rows.map((row) => ({ row, key: `${group.key}-${row.id}` })));
  const chosen = Math.max(0, rows.findIndex((item) => item.key === active));

  // Only when the choice changes: a list read again in the background must not scroll what someone is looking at.
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const ask = (next: string) => {
    setQuery(next);
    setActive('');
    listRef.current?.scrollTo({ top: 0 });
  };
  const pickSiteFor = (command: CommandRow | null) => {
    setPicking(command);
    ask('');
    inputRef.current?.focus();
  };
  const go = (target: FindTarget) => {
    // Closed first: the page may ask about unsaved input, or open a window of its own.
    dialogRef.current?.close();
    onOpen(target);
  };
  const openRow = (row: FindRow) => {
    switch (row.kind) {
      case 'site':
        return go(picking?.view ? { kind: 'estimate', siteId: row.id, view: picking.view } : siteWayTarget(ways[0].key, row.id));
      case 'customer':
        return go({ kind: 'customer', customerId: row.id });
      case 'consultation':
        return go({ kind: 'consultation', consultationId: row.id });
      case 'command':
        if (row.target) return go(row.target);
        return openSiteId ? go({ kind: 'estimate', siteId: openSiteId, view: row.view }) : pickSiteFor(row);
    }
  };

  const onKeyDown = (event: ReactKeyboardEvent) => {
    // While a letter is being put together the keys belong to the Korean keyboard.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && rows.length > 0) {
      event.preventDefault();
      setActive(rows[(chosen + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length].key);
      inputRef.current?.focus();
    } else if (event.target !== inputRef.current) {
      return;
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (rows[chosen]) openRow(rows[chosen].row);
    } else if (event.key === 'Backspace' && picking && !query) {
      event.preventDefault();
      pickSiteFor(null);
    }
  };

  const hint = picking ? '어느 현장인가요?' : lists.customers ? '현장, 고객, 기능 이름을 적어 보세요' : '현장, 기능 이름을 적어 보세요';
  const nothing = picking && !query.trim() ? '등록된 현장이 없어요.' : query.trim() ? `‘${query.trim()}’(으)로 찾은 것이 없어요.` : '아래처럼 적어 보세요.';
  let index = -1;

  return (
    <dialog
      ref={dialogRef}
      aria-label="빠른 찾기"
      onClose={onClose}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => {
        pressedOutsideRef.current = event.target === dialogRef.current;
      }}
      onClick={(event) => {
        if (pressedOutsideRef.current && event.target === dialogRef.current) dialogRef.current?.close();
      }}
      className="fixed inset-x-0 top-3 bottom-auto mx-auto max-h-[calc(100%-24px)] w-[calc(100%-24px)] max-w-[640px] flex-col overflow-hidden rounded-xl border border-[#c5d3da] bg-white p-0 text-left text-[#171512] shadow-[0_24px_60px_rgba(23,33,41,0.28)] backdrop:bg-[#172129]/45 open:flex sm:top-[10%] sm:max-h-[80%]"
    >
      <div className="flex shrink-0 items-center gap-3 border-b border-[#d5dde2] px-4 py-3">
        {picking ? (
          <button type="button" onClick={() => pickSiteFor(null)} aria-label="기능 찾기로 돌아가기" className="-ml-1.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#4d5d66] hover:bg-[#edf2f5]">
            <ArrowLeft size={19} aria-hidden="true" />
          </button>
        ) : (
          <Search size={19} className="shrink-0 text-[#4d5d66]" aria-hidden="true" />
        )}
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => ask(event.target.value)}
          placeholder={hint}
          aria-label={picking ? `${picking.name}: 어느 현장인가요?` : hint}
          role="combobox"
          aria-expanded={rows.length > 0}
          aria-haspopup="grid"
          aria-controls={`${id}-list`}
          aria-activedescendant={rows[chosen] ? `${id}-${chosen}` : undefined}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          className="min-w-0 flex-1 bg-transparent py-1 text-[17px]! outline-none! placeholder:text-[#6b7a84]"
        />
        <button type="button" onClick={() => dialogRef.current?.close()} aria-label="닫기" className="inline-flex h-8 min-w-8 shrink-0 items-center justify-center rounded-md text-[#4d5d66] hover:bg-[#edf2f5]">
          <X size={19} className="sm:hidden" aria-hidden="true" />
          <span className="hidden sm:inline-flex" aria-hidden="true">
            <Key>Esc</Key>
          </span>
        </button>
      </div>
      {picking && <p className="shrink-0 border-b border-[#edf2f5] bg-[#f7fafb] px-4 py-2 text-[13px] font-semibold text-[#273541]">{picking.name}</p>}

      <div ref={listRef} id={`${id}-list`} role="grid" aria-label="찾은 것" className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-1">
        {groups.map((group) => (
          <div key={group.key} role="rowgroup" aria-labelledby={`${id}-${group.key}`} className="py-1.5">
            <h3 id={`${id}-${group.key}`} className="px-4 pb-1 pt-1.5 text-xs font-semibold text-[#60717d]">
              {group.title}
            </h3>
            {group.rows.map((row) => {
              index += 1;
              const place = index;
              const selected = place === chosen;
              const canUnfold = row.kind === 'site' && !picking && ways.length > 1;
              return (
                <div key={`${group.key}-${row.id}`} id={`${id}-${place}`} role="row" aria-selected={selected} className={`mx-2 rounded-md ${selected ? 'bg-[#e6f5f9]' : 'hover:bg-[#f5f8fa]'}`}>
                  <div role="gridcell" className="flex items-center">
                    <button type="button" tabIndex={-1} onClick={() => openRow(row)} className="flex min-w-0 flex-1 items-center gap-3 px-2.5 py-2 text-left font-normal">
                      <RowText row={row} selected={selected} openedAt={group.key === 'recent' ? openedAt.get(row.id) : undefined} now={now} />
                    </button>
                    {canUnfold && !selected && (
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => {
                          setActive(rows[place].key);
                          inputRef.current?.focus();
                        }}
                        aria-label={`${row.site.title || '현장'} 들어갈 곳 보기`}
                        className="mr-1.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[#4d5d66] hover:bg-[#e3eaee]"
                      >
                        <ChevronDown size={17} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  {canUnfold && selected && (
                    <div role="gridcell" className="flex flex-wrap gap-1.5 pb-2.5 pl-[54px] pr-2.5">
                      {ways.map((way, order) => (
                        <button
                          key={way.key}
                          type="button"
                          onClick={() => go(siteWayTarget(way.key, row.id))}
                          className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-[13px]! font-semibold! ${
                            order === 0 ? 'border-[#273541] bg-[#273541] text-white hover:bg-[#1c2730]' : 'border-[#c5d3da] bg-white text-[#273541] hover:bg-[#f7fafb]'
                          }`}
                        >
                          {way.label}
                          {order === 0 && <CornerDownLeft size={13} className="hidden sm:block" aria-hidden="true" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            {group.more > 0 && <p className="px-4 pb-1 pt-1.5 text-[13px] text-[#60717d]">{group.more}개 더 있어요. 더 적으면 좁혀져요.</p>}
          </div>
        ))}
        {rows.length === 0 && (
          <div className="px-4 py-8 text-center">
            <p className="break-words text-[15px] font-semibold">{nothing}</p>
            <p className="mt-1 text-sm leading-6 text-[#60717d]">{picking ? '현장명, 고객명, 주소, 전화번호로 찾을 수 있어요.' : '현장명, 고객명, 주소, 전화번호, 기능 이름으로 찾을 수 있어요. 초성만 적어도 돼요.'}</p>
          </div>
        )}
      </div>

      <p role="status" className="sr-only">
        {query.trim() ? `찾은 것 ${rows.length}개` : ''}
      </p>
      <p aria-hidden="true" className="hidden shrink-0 items-center gap-4 border-t border-[#edf2f5] bg-[#f7fafb] px-4 py-2 text-xs text-[#60717d] sm:flex">
        <span className="flex items-center gap-1">
          <Key>↑</Key>
          <Key>↓</Key> 고르기
        </span>
        <span className="flex items-center gap-1">
          <Key>Enter</Key> 열기
        </span>
      </p>
    </dialog>
  );
}

function Key({ children }: { children: ReactNode }) {
  return <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-[#d5dde2] bg-[#f7fafb] px-1.5 font-sans text-[11px] font-semibold text-[#60717d]">{children}</kbd>;
}

// The text with the found parts marked.
function Marked({ text, marks }: { text: string; marks: FindRange[] }) {
  const parts: ReactNode[] = [];
  let from = 0;
  for (const [start, end] of marks) {
    parts.push(
      text.slice(from, start),
      <mark key={start} className="rounded-[3px] bg-[#fff0c2] text-inherit">
        {text.slice(start, end)}
      </mark>,
    );
    from = end;
  }
  return (
    <>
      {parts}
      {text.slice(from)}
    </>
  );
}

const COMMAND_ICONS: Record<string, LucideIcon> = {
  'new-site': Home,
  'quote-vat': Receipt,
  contract: FileText,
  'contract-vat': FileText,
  notice: FileText,
  lines: FileText,
  work: Receipt,
  materials: Boxes,
  schedule: CalendarDays,
  'schedule-sms': CalendarDays,
  measure: Ruler,
  'tab-consultations': Phone,
  'tab-sites': Home,
  'tab-inventory': Boxes,
  'tab-portfolio': FolderUp,
};

function rowIcon(row: FindRow, openedAt?: number): LucideIcon {
  if (row.kind === 'site') return openedAt === undefined ? Home : Clock;
  if (row.kind === 'customer') return User;
  if (row.kind === 'consultation') return Phone;
  return COMMAND_ICONS[row.id] || (row.view?.tab === 'documents' ? Printer : ClipboardList);
}

// The two lines of a row and its badge.
function RowText({ row, selected, openedAt, now }: { row: FindRow; selected: boolean; openedAt?: number; now: number }) {
  const Icon = rowIcon(row, openedAt);
  let title: ReactNode;
  // Parts of the second line, joined with ' · '.
  let details: ReactNode[] = [];
  let status = '';
  if (row.kind === 'site') {
    const { site, marks } = row;
    title = <Marked text={site.title || '현장명 없음'} marks={marks.title} />;
    status = site.status || '상담중';
    details = [
      site.customerName && <Marked text={site.customerName} marks={marks.customer} />,
      row.byPhone && formatPhoneNumber(site.customerPhone || ''),
      openedAt === undefined ? site.address && <Marked text={site.address} marks={marks.address} /> : recentLabel(openedAt, now),
    ];
  } else if (row.kind === 'customer') {
    title = <Marked text={row.customer.name || '이름 없음'} marks={row.marks} />;
    details = [formatPhoneNumber(row.customer.phone || '') || '연락처 없음'];
  } else if (row.kind === 'consultation') {
    title = <Marked text={row.consultation.name || '이름 없음'} marks={row.marks} />;
    status = row.consultation.status || '신규';
    details = [
      row.byPhone && formatPhoneNumber(row.consultation.phone || ''),
      row.detail.text && <Marked text={row.detail.text} marks={row.detail.marks} />,
      row.inMessage && '문의 내용에 있어요',
      shortDate(row.consultation.createdAt),
    ];
  } else {
    title = <Marked text={row.name} marks={row.marks} />;
    details = [row.path];
  }
  const shown = details.filter(Boolean);

  return (
    <>
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${selected ? 'bg-white text-[#1d6d7b]' : 'bg-[#f1f5f7] text-[#4d5d66]'}`}>
        <Icon size={16} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold leading-6 text-[#171512]">{title}</span>
        {shown.length > 0 && (
          <span className="block truncate text-[13px] leading-5 text-[#60717d]">
            {shown.map((part, order) => (
              <span key={order}>
                {order > 0 && ' · '}
                {part}
              </span>
            ))}
          </span>
        )}
      </span>
      {status && <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${statusBadgeClass(status)}`}>{status}</span>}
    </>
  );
}
