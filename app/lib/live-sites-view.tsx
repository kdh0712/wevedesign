'use client';

// 홈페이지 공사 안내문: the strip along the bottom of the first screen (지금 3곳 공사 중입니다) and the row of notices under it,
// drawn like the paper a builder puts up in the lift. A notice with photos has a button that opens them full screen
// (photo-lightbox.tsx); the photos themselves are not on the page. What a notice may say is decided in live-sites.ts.
import { useRef, useState, type MouseEvent } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  countLiveSites,
  liveCountText,
  liveDateText,
  livePeriodText,
  livePhotoSrc,
  livePlaceText,
  liveStartText,
  upcomingStartText,
  type LiveSite,
  type LiveSiteState,
} from './live-sites';
import { PhotoLightbox, pushPhotoViewerEntry, type LightboxPhoto } from './photo-lightbox';

const COMPANY_NAME = '위브디자인';
const STRIP_SITES = 3;

/** The strip says what is going on or about to; 완공 alone gives it nothing to say. */
export const hasLiveStrip = (sites: readonly LiveSite[]) => sites.some((site) => site.state !== 'done');

/** The line under the place: '아파트, 26평', and for a site not started yet when it starts. */
function StripDetails({ site }: { site: LiveSite }) {
  const start = site.state === 'upcoming' && (site.startsInDays === null ? '곧 시작합니다' : `${liveStartText(site)} 시작`);
  const details = [site.kind, site.size].filter(Boolean).join(', ');
  return (
    <>
      {details || (!start && '공사 중')}
      {details && start && ', '}
      {start && <span className="font-semibold text-[#f1c76a]">{start}</span>}
    </>
  );
}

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
              <span className="block truncate text-sm leading-5 text-white/85">
                <StripDetails site={site} />
              </span>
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
            <span className="block text-[15px] leading-6 text-white/85">
              <StripDetails site={site} />
            </span>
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
    <span className={`absolute -right-1.5 top-0 h-[84px] w-[84px] -rotate-6 ${color}`}>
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

/** One notice. In the manager's preview there is no onOpenPhotos, and the photo button is only drawn. */
export function LiveSiteCard({ site, phone, onOpenPhotos }: { site: LiveSite; phone: string; onOpenPhotos?: (opener: HTMLElement) => void }) {
  const photosText = site.photos.length > 0 && `현장 사진 ${site.photos.length}장 보기`;
  const photosLook = 'btn btn-secondary mt-5 min-h-[48px] w-full px-4';
  const rows = [
    ['장소', livePlaceText(site)],
    ['크기', site.size],
    ['기간', livePeriodText(site)],
    ['시작', liveStartText(site)],
  ].filter(([, value]) => value);
  return (
    <article className="flex h-full flex-col bg-white px-5 pb-5 pt-5 text-[#171512] shadow-[0_8px_22px_rgba(40,34,24,0.16)] md:px-6 md:pb-6">
      <h3 className="border-b-[3px] border-[#171512] pb-3 text-center text-[26px] font-bold leading-tight">{STATES[site.state].title}</h3>
      <dl>
        {rows.map(([label, value]) => (
          <div key={label} className="flex gap-3 border-b border-[#cfcac0] py-2.5 text-base leading-6">
            <dt className="w-11 shrink-0 text-[#625d54]">{label}</dt>
            <dd className="min-w-0 font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-auto pt-4">
        <div className="relative flex min-h-[84px] items-center text-[15px] font-semibold leading-6">
          <p>
            {COMPANY_NAME}
            <br />
            {phone}
          </p>
          <Stamp state={site.state} />
        </div>
      </div>
      {photosText &&
        (onOpenPhotos ? (
          <button type="button" onClick={(event) => onOpenPhotos(event.currentTarget)} aria-label={`${livePlaceText(site)} ${photosText}`} className={photosLook}>
            <span className="text-base font-semibold">{photosText}</span>
          </button>
        ) : (
          <span className={photosLook}>{photosText}</span>
        ))}
    </article>
  );
}

const boardTitle = (sites: readonly LiveSite[]) => {
  const { working, upcoming } = countLiveSites(sites);
  if (working) return '지금 공사 안내문이 붙어 있는 현장';
  return upcoming ? '곧 공사 안내문이 붙을 현장' : '최근 공사를 마친 현장';
};

export function LiveSitesBoard({ sites, phone }: { sites: readonly LiveSite[]; phone: string }) {
  const rowRef = useRef<HTMLUListElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const [opened, setOpened] = useState<LightboxPhoto[] | null>(null);

  const openPhotos = (site: LiveSite, opener: HTMLElement) => {
    openerRef.current = opener;
    pushPhotoViewerEntry();
    setOpened(
      site.photos.map((photo, index) => ({
        src: livePhotoSrc(photo.id, 1600),
        alt: `${livePlaceText(site)} 현장 사진 ${index + 1}`,
        caption: [livePlaceText(site), liveDateText(photo.date)].filter(Boolean).join(', '),
      })),
    );
  };
  const closed = () => {
    setOpened(null);
    openerRef.current?.focus();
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
          <h2 className="text-3xl font-semibold leading-tight text-[#171512] text-balance md:text-[44px]">{boardTitle(sites)}</h2>
          <p className="mt-3 text-base leading-7 text-[#4a453c] md:text-lg md:leading-8">
            {liveCountText(sites)}입니다.
          </p>
        </div>
        <ul
          ref={rowRef}
          className={`portfolio-scroll -mx-4 mt-6 flex snap-x snap-mandatory items-stretch gap-4 overflow-x-auto scroll-px-4 px-4 pb-7 md:-mx-8 md:mt-7 md:gap-5 md:scroll-px-8 md:px-8 ${beside ? 'lg:mr-0 lg:mt-0 lg:shrink-0' : ''}`}
        >
          {sites.map((site) => (
            <li key={site.key} className="w-[280px] shrink-0 snap-start md:w-[304px]">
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
      {opened && <PhotoLightbox photos={opened} startIndex={0} onClosed={closed} />}
    </section>
  );
}
