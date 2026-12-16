'use client';

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { noticeScopeText, noticeWorksText, toggleWorkPick, type NoticeFields, type NoticeTerms } from '../../lib/site-notice';

// 서류 출력 → 공사안내문: the company's notice for the neighbours (공사 안내문.docx, 2026-12-16) as one A4 portrait page.
// Every line sits where the Word file puts it (positions in mm from the page's top-left, read from the file): the orange
// rounded frame round the page (pulled in to the printable area), the heading, the greeting, 공사 주소·기간 and the red
// 소음 예상일 (app/lib/site-notice.ts fills them), 공사 범위, 담당자, the office photo (public/notice-office.jpg) and the
// 문의 line.

// The form's fonts (Windows): the heading in 굴림체, the rest in 바탕체.
const TITLE_FONT = "'GulimChe', '굴림체', 'Gulim', '굴림', 'Malgun Gothic', sans-serif";
const BODY_FONT = "'BatangChe', '바탕체', 'Batang', '바탕', serif";
const FRAME = '#E97132';
const NAVY = '#153D63';
const RED = '#EE0000';

const pageStyle = `
  .notice-page {
    position: relative;
    box-sizing: border-box;
    width: 210mm;
    height: 297mm;
    margin: 0 auto;
    background: white;
    color: #000;
    overflow: hidden;
    font-family: ${BODY_FONT};
  }
  .notice-page .notice-sheet { position: absolute; left: 0; top: 0; width: 210mm; height: 297mm; }
  /* Centred on the page (105mm): 12mm to 198mm, the printable width, so nothing spills past the page margins. A line
     that is still too long spills out on both sides alike rather than off to the right. */
  .notice-page .notice-line { position: absolute; left: 12mm; width: 186mm; display: flex; justify-content: center; white-space: nowrap; }
  /* The photo's soft edges (Word's 부드러운 가장자리). */
  .notice-page .notice-photo {
    -webkit-mask-image: linear-gradient(to right, transparent, #000 6mm, #000 calc(100% - 6mm), transparent), linear-gradient(to bottom, transparent, #000 6mm, #000 calc(100% - 6mm), transparent);
    -webkit-mask-composite: source-in;
    mask-image: linear-gradient(to right, transparent, #000 6mm, #000 calc(100% - 6mm), transparent), linear-gradient(to bottom, transparent, #000 6mm, #000 calc(100% - 6mm), transparent);
    mask-composite: intersect;
  }
  @media print {
    /* The @page margins (10mm 12mm) already hold the page in: the box is the printable area, and the sheet inside is
       moved back by the margins so the page positions hold. */
    #estimate-print > section.notice-page {
      width: 186mm !important;
      height: 270mm !important;
      padding: 0 !important;
      overflow: visible !important;
      break-inside: avoid !important;
      page-break-inside: avoid !important;
      box-shadow: none !important;
      border: 0 !important;
    }
    /* Named only after the first printed sheet (a batch with landscape documents before it): a named page on the first
       sheet makes Chrome print a blank page before it. */
    #estimate-print.batch-print > section.notice-page:not(:first-of-type) {
      page: portraitPage;
    }
    /* Only as wide and tall as the page less its right and bottom margins, or Chrome would shrink the page to fit. */
    #estimate-print > section.notice-page .notice-sheet { left: -12mm; top: -10mm; width: 198mm; height: 277mm; }
  }
`;

// A line of text centred across the page: top and height of its line box in mm, size in pt.
function Line({ top, height, size, children, style }: { top: number; height: number; size: number; children: ReactNode; style?: CSSProperties }) {
  return (
    <div className="notice-line" style={{ top: `${top}mm`, height: `${height}mm`, lineHeight: `${height}mm`, fontSize: `${size}pt`, ...style }}>
      <span>{children}</span>
    </div>
  );
}

// 바탕체 and 굴림체 are fixed-width: a Korean letter is 1em, anything else half. A line longer than the room is set smaller
// so it stays inside the frame, down to 9pt (the room is kept short of the frame: browsers set the text up to 6% wider).
const PT_MM = 25.4 / 72;
const emsOf = (value: string) => [...value].reduce((sum, char) => sum + (/[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(char) ? 1 : 0.5), 0);
const fitSize = (value: string, size: number, roomMm: number) => Math.max(9, Math.min(size, roomMm / (Math.max(1, emsOf(value)) * PT_MM)));

// Left for writing in by hand when the 공정표 has no dates or no 철거.
const BLANK_PERIOD = '      /     /      –      /     /     ';
const BLANK_NOISE = '     /     ~     /     ';

// 공사 범위 wraps onto as many as three lines centred in 172mm (between the words), set smaller past that.
const SCOPE_ROOM_MM = 172;
const scopeSize = (value: string) => Math.max(9, Math.min(14, (SCOPE_ROOM_MM * 3 * 0.92) / (Math.max(1, emsOf(value)) * PT_MM)));

export function SiteNoticePrintPage({ fields }: { fields: NoticeFields }) {
  const address = `공사 주소 – ${fields.address}`;
  const period = `공사 기간 – ${fields.period || BLANK_PERIOD}`;
  const noise = `소음 예상일 - ${fields.noisyDays || BLANK_NOISE}`;
  const scope = `공사 범위 - ${fields.works}`;
  const scopePt = scopeSize(scope);
  return (
    <section className="notice-page">
      <style>{pageStyle}</style>
      <div className="notice-sheet">
        {/* The frame: a rounded box round the whole page. */}
        <div style={{ position: 'absolute', left: '12.5mm', top: '10.5mm', width: '185mm', height: '273.5mm', border: `0.75pt solid ${FRAME}`, borderRadius: '25.5mm', boxSizing: 'border-box' }} />
        <Line top={15.1} height={15.9} size={45} style={{ fontFamily: TITLE_FONT }}>
          공사 안내문
        </Line>
        {/* The greeting, broken where the form breaks it. */}
        <Line top={46} height={4.6} size={13}>
          공사 기간 동안 이웃분들에게
        </Line>
        <Line top={52} height={4.6} size={13}>
          최대한 불편함이 없도록 소음, 분진 등에 관하여
        </Line>
        <Line top={58.1} height={5.3} size={15} style={{ color: NAVY }}>
          <span style={{ textDecoration: 'underline', textUnderlineOffset: '0.8mm', textDecorationThickness: '0.3mm' }}>철저히 관리하며 안전하고 신속하게 진행하도록 하겠습니다.</span>
        </Line>
        <Line top={64.8} height={4.6} size={13}>
          양해 부탁드리며 댁내에 항상 행복함이 있기를 기원합니다. 감사합니다.
        </Line>
        {/* The site, the 공정표 period and the 철거 days. */}
        <Line top={78.9} height={6.4} size={fitSize(address, 18, 170)}>
          공사 주소 –{' '}
          <span style={{ textDecoration: 'underline', textUnderlineOffset: '0.8mm' }}>{fields.address}</span>
        </Line>
        <Line top={90.5} height={6.3} size={fitSize(period, 18, 180)} style={{ color: NAVY, whiteSpace: 'pre' }}>
          {period}
        </Line>
        <Line top={103.8} height={6.3} size={fitSize(noise, 18, 170)} style={{ color: RED, whiteSpace: 'pre' }}>
          {noise}
        </Line>
        <div
          style={{
            position: 'absolute',
            left: `${105 - SCOPE_ROOM_MM / 2}mm`,
            top: '119.7mm',
            width: `${SCOPE_ROOM_MM}mm`,
            fontSize: `${scopePt}pt`,
            lineHeight: '6.5mm',
            textAlign: 'center',
            wordBreak: 'keep-all',
          }}
        >
          {scope}
        </div>
        <Line top={147.1} height={5.7} size={16}>
          담당자 - 대표 김현종 010 6346 3882
        </Line>
        {/* The office photo. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="notice-photo" src="/notice-office.jpg" alt="" style={{ position: 'absolute', left: '17.15mm', top: '156.1mm', width: '175.7mm', height: '97.9mm', objectFit: 'cover' }} />
        <Line top={254.8} height={4.9} size={14}>
          위브디자인
        </Line>
        <Line top={264.5} height={6} size={17}>
          <span style={{ background: '#D3D3D3', whiteSpace: 'pre' }}>
            인테리어 문의 <span style={{ textDecoration: 'underline' }}>031 381 0489</span> /실장 현정민 <span style={{ textDecoration: 'underline' }}>010 8346 3882</span>
          </span>
        </Line>
      </div>
    </section>
  );
}

const inputClass = 'min-w-0 rounded-md border border-[#d5dde2] px-2 py-1.5 text-sm outline-none focus:border-[#38a9bd]';

// The 공사안내문 blanks set on the 서류 출력 tab (saved with the estimate version): 공사 범위, picked from the 견적서's 공사 in
// a popup and typed on after them (blank until picked), and 소음 예상일 (the 공정표 철거 days unless typed over).
export function SiteNoticePanel({
  terms,
  onChange,
  estimateWorks,
  autoNoisyDays,
}: {
  terms: NoticeTerms;
  onChange: (terms: NoticeTerms) => void;
  // The 공사 of the 견적서 갑지, as the notice names them (estimateWorkNames).
  estimateWorks: string[];
  autoNoisyDays: string;
}) {
  const [isPicking, setIsPicking] = useState(false);
  const works = noticeScopeText(noticeWorksText(terms));
  return (
    <div className="mt-5 grid gap-3 rounded-md border border-[#d5dde2] bg-[#f8fbfc] p-3 text-sm">
      <p className="font-bold text-[#171512]">공사안내문 내용</p>
      <div className="grid gap-1">
        <span className="text-xs font-semibold text-[#60717d]">공사 범위</span>
        <p className={`rounded-md border border-[#d5dde2] bg-white px-2 py-1.5 ${works ? 'text-[#171512]' : 'text-[#8a979f]'}`}>{works || '아직 고르지 않았어요 (빈칸으로 인쇄)'}</p>
        <button
          type="button"
          onClick={() => setIsPicking(true)}
          className="justify-self-start rounded-md border border-[#171512] bg-white px-3 py-1.5 text-xs font-semibold text-[#171512] hover:bg-[#171512] hover:text-white"
        >
          공사 범위 고르기
        </button>
      </div>
      <label className="grid gap-1">
        <span className="text-xs font-semibold text-[#60717d]">소음 예상일</span>
        <input
          value={terms.noisyDays ?? ''}
          placeholder={autoNoisyDays || '공정표에 철거 작업이 없으면 빈칸으로 인쇄해요'}
          aria-label="소음 예상일"
          onChange={(event) => onChange({ ...terms, noisyDays: event.target.value ? event.target.value : null })}
          className={inputClass}
        />
        {terms.noisyDays !== null ? (
          <button type="button" onClick={() => onChange({ ...terms, noisyDays: null })} className="justify-self-start text-xs font-semibold text-[#1d6d7b] underline underline-offset-2">
            공정표대로 되돌리기
          </button>
        ) : (
          <span className="text-xs text-[#8a979f]">{autoNoisyDays ? `공정표: ${autoNoisyDays}` : '공정표에 철거 작업이 없으면 빈칸으로 인쇄해요'}</span>
        )}
      </label>
      <p className="text-xs leading-5 text-[#8a979f]">고른 내용은 견적을 저장할 때 함께 저장됩니다.</p>
      {isPicking && (
        <NoticeWorksDialog
          terms={terms}
          estimateWorks={estimateWorks}
          onApply={(picked) => {
            onChange({ ...terms, ...picked });
            setIsPicking(false);
          }}
          onClose={() => setIsPicking(false)}
        />
      )}
    </div>
  );
}

// [공사 범위 고르기]: the 견적서's 공사 on the left (a click puts one in, a second click takes it out), 공사 범위 on the right
// in the order picked, with a box to type more after them.
function NoticeWorksDialog({
  terms,
  estimateWorks,
  onApply,
  onClose,
}: {
  terms: NoticeTerms;
  estimateWorks: string[];
  onApply: (picked: Pick<NoticeTerms, 'workPicks' | 'workExtra'>) => void;
  onClose: () => void;
}) {
  const [picks, setPicks] = useState<string[]>(() => [...terms.workPicks]);
  const [extra, setExtra] = useState(terms.workExtra);
  const preview = noticeScopeText(noticeWorksText({ workPicks: picks, workExtra: extra }));

  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="공사 범위 고르기"
      // Closes only on a press that also started on the backdrop, so a text drag ending there keeps the popup.
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="no-print fixed inset-0 z-[80] flex items-center justify-center bg-[#171512]/50 p-4"
    >
      <section className="max-h-[92vh] w-full max-w-[760px] overflow-auto rounded-xl border border-[#d5dde2] bg-white p-6 text-[#171512] shadow-2xl">
        <h2 className="text-xl font-semibold">공사 범위 고르기</h2>
        <p className="mt-1 text-sm text-[#60717d]">견적서의 공사를 누르면 공사 범위에 들어가고, 다시 누르면 빠집니다. 목록에 없는 내용은 오른쪽에 이어서 쓰세요. 끝에 '등'은 저절로 붙어요.</p>

        <div className="mt-5 grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div className="grid content-start gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold">견적서 공사</span>
              {estimateWorks.length > 0 && (
                <span className="flex gap-2 text-xs font-semibold">
                  <button type="button" onClick={() => setPicks((current) => [...current, ...estimateWorks.filter((name) => !current.includes(name))])} className="text-[#1d6d7b] underline underline-offset-2">
                    모두 넣기
                  </button>
                  <button type="button" onClick={() => setPicks((current) => current.filter((name) => !estimateWorks.includes(name)))} className="text-[#60717d] underline underline-offset-2">
                    모두 빼기
                  </button>
                </span>
              )}
            </div>
            {estimateWorks.length === 0 ? (
              <p className="rounded-md border border-dashed border-[#d5dde2] px-3 py-4 text-center text-sm text-[#8a979f]">견적서에 공사가 없어요. 오른쪽에 직접 쓰세요.</p>
            ) : (
              <ul className="grid max-h-[52vh] gap-1.5 overflow-auto pr-1">
                {estimateWorks.map((name) => {
                  const order = picks.indexOf(name);
                  const isPicked = order >= 0;
                  return (
                    <li key={name}>
                      <button
                        type="button"
                        aria-pressed={isPicked}
                        onClick={() => setPicks((current) => toggleWorkPick(current, name))}
                        className={`flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm font-semibold ${isPicked ? 'border-[#171512] bg-[#171512] text-white' : 'border-[#d5dde2] bg-white text-[#4d5d66] hover:border-[#38a9bd]'}`}
                      >
                        <span className="min-w-0 truncate">{name}</span>
                        <span className={`shrink-0 text-xs ${isPicked ? 'text-white' : 'text-[#8a979f]'}`}>{isPicked ? `${order + 1}번째 ✓` : '넣기'}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="grid content-start gap-3">
            <span className="text-sm font-bold">공사 범위</span>
            <div className="flex min-h-[44px] flex-wrap gap-1.5 rounded-md border border-[#d5dde2] bg-[#f8fbfc] p-2">
              {picks.length === 0 ? (
                <span className="self-center px-1 text-sm text-[#8a979f]">왼쪽에서 공사를 고르세요</span>
              ) : (
                picks.map((name) => (
                  <span key={name} className="inline-flex items-center gap-1 rounded-full border border-[#171512] bg-white py-0.5 pl-3 pr-1 text-sm font-semibold">
                    {name}
                    <button
                      type="button"
                      aria-label={`${name} 빼기`}
                      onClick={() => setPicks((current) => current.filter((pick) => pick !== name))}
                      className="rounded-full px-1.5 text-[#60717d] hover:bg-[#edf2f5] hover:text-[#171512]"
                    >
                      ×
                    </button>
                  </span>
                ))
              )}
            </div>
            <label className="grid gap-1">
              <span className="text-xs font-semibold text-[#60717d]">이어서 직접 쓰기</span>
              <input value={extra} onChange={(event) => setExtra(event.target.value)} placeholder="예: 베란다 확장, 샷시 교체" aria-label="이어서 직접 쓰기" className={inputClass} />
            </label>
            <div className="grid gap-1 rounded-md border border-[#cde8d6] bg-[#f0fbf4] p-3">
              <span className="text-xs font-semibold text-[#2f7d45]">인쇄될 공사 범위</span>
              <p className={`text-sm ${preview ? 'text-[#171512]' : 'text-[#8a979f]'}`}>{preview || '빈칸으로 인쇄됩니다'}</p>
            </div>
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md border border-[#d5dde2] px-4 py-2 text-sm font-semibold text-[#4d5d66]">
            취소
          </button>
          <button type="button" onClick={() => onApply({ workPicks: picks, workExtra: extra.trim() })} className="rounded-md bg-[#171512] px-5 py-2 text-sm font-semibold text-white">
            적용
          </button>
        </div>
        <p className="mt-2 text-right text-xs text-[#8a979f]">적용한 뒤 견적을 저장하면 함께 저장됩니다.</p>
      </section>
    </div>
  );
}
