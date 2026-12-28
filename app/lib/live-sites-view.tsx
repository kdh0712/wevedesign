'use client';

// 홈페이지 공사 안내문: the strip along the bottom of the first screen (지금 3곳 공사 중입니다) and the row of notices under it,
// drawn like the paper a builder puts up in the lift. A pressed notice with photos grows into a popup that
// shows them beside it, by place or by work (live-site-popup.tsx); the photos are not in the row. What a notice may say: live-sites.ts.
import { useRef, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  countLiveSites,
  liveCountText,
  livePeriodText,
  livePhotoSrc,
  livePlaceText,
  upcomingStartText,
  type LiveSite,
  type LiveSiteState,
} from './live-sites';
import { LiveSitePopup } from './live-site-popup';
import { pushPhotoViewerEntry } from './photo-lightbox';

const COMPANY_NAME = '위브디자인';
const STRIP_SITES = 3;

/** The strip says what is going on or about to; 완공 alone gives it nothing to say. */
export const hasLiveStrip = (sites: readonly LiveSite[]) => sites.some((site) => site.state !== 'done');

/** The line under the place: '아파트, 26평' */
const stripLine = (site: LiveSite) => [site.kind, site.size].filter(Boolean).join(', ') || (site.state === 'working' ? '공사 중' : '공사 예정');

export function LiveSitesStrip({ sites, onOpen }: { sites: readonly LiveSite[]; onOpen: () => void }) {
  const { working, upcoming } = countLiveSites(sites);
  const lead: LiveSiteState = working ? 'working' : 'upcoming';
  const shown = sites.filter((site) => site.state === lead).slice(0, STRIP_SITES);
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOpen();
  };

  return (
    <a href="#live-sites" onClick={open} className="group relative z-10 block shrink-0 border-t border-white/15 bg-[#171512]/86 text-white">
      <span className="block py-3.5 lg:hidden">
        <span className="flex items-baseline justify-between gap-3 px-5 sm:px-8 md:px-10">
          <span className="flex items-center gap-2 text-base font-semibold">
            <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-[#f1c76a]" />
            {working ? `지금 ${working}곳 공사 중` : `계약 완료 ${upcoming}곳`}
          </span>
          <span className="text-sm text-white/80">{working && upcoming ? `계약 완료 ${upcoming}곳` : '안내문 보기'}</span>
        </span>
        {/* From md up the share button stands over the right end of the row. */}
        <span className="live-strip-row mt-2.5 flex gap-2.5 overflow-x-auto px-5 sm:px-8 md:pl-10 md:pr-[92px]">
          {shown.map((site) => (
            <span key={site.key} className="w-[212px] shrink-0 rounded-md bg-white/10 px-3.5 py-2.5 md:w-auto md:flex-1">
              <span className="block truncate text-[15px] font-semibold leading-6">{site.place}</span>
              <span className="block truncate text-sm leading-5 text-white/85">{stripLine(site)}</span>
            </span>
          ))}
        </span>
      </span>

      <span
        className="mx-auto hidden max-w-[1600px] px-12 lg:flex xl:px-16"
      >
        <span className="flex w-[236px] shrink-0 items-center gap-3.5 py-5 pr-6 text-[22px] font-semibold leading-[1.4]">
          <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#f1c76a]" />
          <span>
            {working ? `지금 ${working}곳` : `계약 완료 ${upcoming}곳`}
            <br />
            {working ? '공사 중입니다' : upcomingStartText(sites)}
          </span>
        </span>
        {shown.map((site) => (
          <span key={site.key} className="flex min-w-0 flex-1 flex-col justify-center border-l border-white/15 px-6 py-5">
            <span className="block truncate text-[17px] font-semibold leading-7 group-hover:underline group-hover:underline-offset-4">
              {site.place}
            </span>
            <span className="block text-[15px] leading-6 text-white/85">{stripLine(site)}</span>
          </span>
        ))}
        {working > 0 && upcoming > 0 && (
          <span className="flex w-[196px] shrink-0 flex-col justify-center border-l border-white/15 py-5 pl-6">
            <span className="block text-[17px] font-semibold leading-7">계약 완료 {upcoming}곳</span>
            <span className="block text-[15px] leading-6 text-white/85">{upcomingStartText(sites)}</span>
          </span>
        )}
      </span>
    </a>
  );
}

const STATES: Record<LiveSiteState, { title: string; stamp: readonly string[]; color: string }> = {
  working: { title: '공사 안내', stamp: ['시공', '중'], color: 'text-[#b3261e]' },
  upcoming: { title: '공사 예정', stamp: ['계약', '완료'], color: 'text-[#1f4e8c]' },
  done: { title: '공사 완료', stamp: ['완공'], color: 'text-[#5d584f]' },
};

function Stamp({ state }: { state: LiveSiteState }) {
  const { stamp, color } = STATES[state];
  return (
    <span className={`absolute -right-[0.4em] top-0 h-[5.6em] w-[5.6em] -rotate-6 ${color}`}>
      <span className="sr-only">{stamp.join(' ')}</span>
      <svg viewBox="0 0 100 100" aria-hidden="true" className="h-full w-full">
        <circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" strokeWidth="4" />
        <circle cx="50" cy="50" r="39" fill="none" stroke="currentColor" strokeWidth="1.5" />
        {stamp.map((word, index) => (
          <text key={word} x="50" y={stamp.length > 1 ? 47 + index * 25 : 60} textAnchor="middle" fontSize={stamp.length > 1 ? 23 : 28} fontWeight="700" fill="currentColor">
            {word}
          </text>
        ))}
      </svg>
    </span>
  );
}

/** The WEVE symbol in its gold, drawn over from weve-mark.png (which is too small to enlarge). Faint: the words stand on it. */
function Watermark() {
  return (
    <svg viewBox="-8 4 1290 766" aria-hidden="true" className="pointer-events-none absolute inset-[0.75em] h-[calc(100%-1.5em)] w-[calc(100%-1.5em)] opacity-30">
      <linearGradient id="live-notice-gold" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1274" y2="770">
        <stop offset="0" stopColor="#c9952f" />
        <stop offset="0.5" stopColor="#ecca78" />
        <stop offset="1" stopColor="#a87420" />
      </linearGradient>
      <path
        d="M99 93C61 93-8 61 34 33C48 22 69 26 83 57C94 82 102 101 123 160L307 671C322 712 345 746 393 746C432 746 453 731 469 694L484 656M264 33C255 72 248 92 277 175L393 502C408 540 432 556 482 556H790C850 556 868 533 886 483L1001 157C1018 105 1016 80 1009 57C1002 34 990 30 976 33L768 107C710 128 675 160 657 199L524 547M654 741H870C930 741 948 715 968 660L1166 109C1184 56 1196 33 1234 33C1262 34 1260 60 1238 74C1212 90 1192 88 1172 113"
        fill="none"
        stroke="url(#live-notice-gold)"
        strokeWidth="37"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M464 656L486 600H526L504 656ZM664 293C674 297 680 303 683 312L750 514H710L655 345C650 326 655 305 664 293ZM751 600H790L826 698H786Z" fill="url(#live-notice-gold)" />
    </svg>
  );
}

/**
 * One notice. Every measure is in em, so it is the same sheet at any size: whoever places it sets the font size (16px in the
 * row, larger in the popup). onOpenPhotos: the whole notice is then a button. watermark: the gold symbol behind the lines.
 */
export function LiveSiteCard({ site, phone, onOpenPhotos, watermark }: { site: LiveSite; phone: string; onOpenPhotos?: (opener: HTMLElement) => void; watermark?: boolean }) {
  const rows = [
    ['장소', livePlaceText(site)],
    ['크기', site.size],
    ['기간', livePeriodText(site)],
  ].filter(([, value]) => value);
  const row = 'flex gap-[0.75em] border-b border-[#cfcac0] py-[0.625em]';
  return (
    <article className="group/notice relative flex h-full flex-col bg-white px-[1.5em] pb-[1.5em] pt-[1.25em] leading-[1.5] text-[#171512] shadow-[0_8px_22px_rgba(40,34,24,0.16)]">
      <h3 className="border-b-[3px] border-[#171512] pb-[0.46em] text-center text-[1.625em] font-bold leading-tight">{STATES[site.state].title}</h3>
      <div className="relative flex-1">
        {watermark && <Watermark />}
        <dl className="relative">
          {rows.map(([label, value]) => (
            <div key={label} className={row}>
              <dt className="w-[2.75em] shrink-0 text-[#625d54]">{label}</dt>
              <dd className="min-w-0 font-semibold">{value}</dd>
            </div>
          ))}
          {site.photos.length > 0 && (
            <div className={row}>
              <dt className="w-[2.75em] shrink-0 text-[#625d54]">사진</dt>
              <dd className="flex min-w-0 flex-1 items-center justify-between font-semibold">
                <span className={onOpenPhotos && 'underline-offset-4 group-hover/notice:underline'}>{site.photos.length}장</span>
                {onOpenPhotos && <ChevronRight size="1.25em" aria-hidden="true" />}
              </dd>
            </div>
          )}
        </dl>
      </div>
      {/* At the foot, so the stamps stand level in the row whatever a notice leaves out. */}
      <div className="pt-[1.25em]">
        <div className="relative flex min-h-[5.6em] items-center text-[0.9375em] font-semibold leading-[1.6]">
          <p>
            {COMPANY_NAME}
            <br />
            {phone}
          </p>
          <Stamp state={site.state} />
        </div>
      </div>
      {onOpenPhotos && site.photos.length > 0 && (
        <button
          type="button"
          onClick={(event) => onOpenPhotos(event.currentTarget)}
          aria-label={`${livePlaceText(site)} 현장 사진 ${site.photos.length}장 보기`}
          className="absolute inset-0 cursor-pointer"
        />
      )}
    </article>
  );
}

// The notice in the row and the one in the popup take turns with this name, so the browser draws one growing into the other.
const NOTICE_TRANSITION = 'live-notice';

/** Runs update as a view transition; without support, or for a visitor who asked for less motion, it just runs. */
function withTransition(update: () => void): Promise<unknown> {
  if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    update();
    return Promise.resolve();
  }
  return document.startViewTransition(update).finished;
}

export function LiveSitesBoard({ sites, phone }: { sites: readonly LiveSite[]; phone: string }) {
  const rowRef = useRef<HTMLUListElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const [opened, setOpened] = useState<LiveSite | null>(null);

  const openPhotos = (site: LiveSite, opener: HTMLElement) => {
    openerRef.current = opener;
    const notice = opener.closest('article');
    pushPhotoViewerEntry();
    if (notice) notice.style.viewTransitionName = NOTICE_TRANSITION;
    void withTransition(() => {
      if (notice) notice.style.viewTransitionName = '';
      flushSync(() => setOpened(site));
    });
  };
  const closed = () => {
    const notice = openerRef.current?.closest('article');
    void withTransition(() => {
      flushSync(() => setOpened(null));
      if (notice) notice.style.viewTransitionName = NOTICE_TRANSITION;
      openerRef.current?.focus({ preventScroll: true });
    }).finally(() => {
      if (notice) notice.style.viewTransitionName = '';
    });
  };
  const scrollRow = (direction: 1 | -1) => {
    const row = rowRef.current;
    row?.scrollBy({ left: direction * (((row.firstElementChild as HTMLElement | null)?.offsetWidth || 304) + 20), behavior: 'smooth' });
  };

  // One or two notices stand beside the title on a wide screen instead of leaving the row half empty.
  const beside = sites.length <= 2;
  return (
    <section id="live-sites" className="scroll-mt-16 bg-[#d8d5cf] px-4 pb-5 pt-10 md:px-8 md:pb-8 md:pt-14">
      <div className={`mx-auto max-w-7xl ${beside ? 'lg:flex lg:items-center lg:justify-between lg:gap-12' : ''}`}>
        <div>
          <h2 className="text-3xl font-semibold leading-tight text-[#171512] text-balance md:text-[44px]">공사 진행 현황</h2>
          <p className="mt-3 text-base leading-7 text-[#4a453c] md:text-lg md:leading-8">
            {liveCountText(sites)}입니다.
          </p>
        </div>
        <ul
          ref={rowRef}
          className={`portfolio-scroll -mx-4 mt-6 flex snap-x snap-mandatory items-stretch gap-4 overflow-x-auto scroll-px-4 px-4 pb-7 md:-mx-8 md:mt-7 md:gap-5 md:scroll-px-8 md:px-8 ${beside ? 'lg:mr-0 lg:mt-0 lg:shrink-0' : ''}`}
        >
          {sites.map((site) => (
            <li key={site.key} className="w-[280px] shrink-0 snap-start text-base md:w-[304px]">
              <LiveSiteCard site={site} phone={phone} onOpenPhotos={(opener) => openPhotos(site, opener)} />
            </li>
          ))}
        </ul>
        {sites.length > 4 && (
          <div className="mt-1 hidden justify-end gap-2 md:flex">
            {([-1, 1] as const).map((direction) => (
              <button
                key={direction}
                type="button"
                onClick={() => scrollRow(direction)}
                aria-label={direction < 0 ? '이전 공사 안내문' : '다음 공사 안내문'}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-[#b9b3a7] bg-white text-[#171512] transition hover:border-[#171512]"
              >
                {direction < 0 ? <ChevronLeft size={20} /> : <ChevronRight size={20} />}
              </button>
            ))}
          </div>
        )}
      </div>
      {opened && (
        <LiveSitePopup
          site={opened}
          onClosed={closed}
          notice={
            <div className="h-full" style={{ viewTransitionName: NOTICE_TRANSITION }}>
              <LiveSiteCard site={opened} phone={phone} watermark />
            </div>
          }
        />
      )}
    </section>
  );
}
