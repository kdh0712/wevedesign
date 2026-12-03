'use client';

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { noisyDaysParts, noticeWorksText, toggleWorkPick, type NoticeFields, type NoticeTerms } from '../../lib/site-notice';

// 서류 출력 → 공사안내문: the company's notice for the neighbours (공사안내문.docx) as one A4 portrait page. Every box sits
// where the Word file puts it (positions in mm from the page's top-left, read from the file): the orange frame, the heading
// between two lines, the greeting, the divider, the label pills with their values, the red 소음이 심한 날 line and the closing
// line under the frame. The yellow highlight only marked the blanks and is not printed (app/lib/site-notice.ts fills them).

const FONT = "'Malgun Gothic', '맑은 고딕', 'Apple SD Gothic Neo', sans-serif";
const ORANGE = '#C55A11';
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
    font-family: ${FONT};
  }
  .notice-page .notice-sheet { position: absolute; left: 0; top: 0; width: 210mm; height: 297mm; }
  /* Centred on the page (105mm): 12mm to 198mm, the printable width, so nothing spills past the page margins. */
  .notice-page .notice-line { position: absolute; left: 12mm; width: 186mm; text-align: center; white-space: nowrap; }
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
      {children}
    </div>
  );
}

// The rows of the list: a pill on the left (30.6mm) and its value (73.2mm), centred on the same line.
const ROWS: Array<{ label: string; center: number; key: 'period' | 'ho' | 'works' | 'company' | 'phone' }> = [
  { label: '공사 기간', center: 165.25, key: 'period' },
  { label: '공사 세대', center: 180.05, key: 'ho' },
  { label: '공사 내용', center: 195.2, key: 'works' },
  { label: '공사 업체', center: 210.2, key: 'company' },
  { label: '연 락 처', center: 225.3, key: 'phone' },
];

// About how many ems the value holds at 14pt (73.2mm to 192mm, inside the frame); a longer 공사 내용 is set smaller, down to
// 7pt (shorten it on the 서류 출력 tab when that is still too long).
const VALUE_EMS = 24;
const emsOf = (value: string) => [...value].reduce((sum, char) => sum + (/[가-힣ㄱ-ㅎ]/.test(char) ? 1 : 0.55), 0);
const valueSize = (value: string) => Math.max(7, Math.min(14, (14 * VALUE_EMS) / Math.max(1, emsOf(value))));

// The blank left for the handwritten date when the 공정표 has no 철거.
const BLANK_DAYS = '      월      일';

export function SiteNoticePrintPage({ fields }: { fields: NoticeFields }) {
  const values: Record<(typeof ROWS)[number]['key'], string> = {
    period: fields.period,
    ho: fields.ho,
    works: fields.works,
    company: '위브디자인',
    phone: '010-6346-3882',
  };
  const days = fields.noisyDays || BLANK_DAYS;
  return (
    <section className="notice-page">
      <style>{pageStyle}</style>
      <div className="notice-sheet">
        {/* The frame. */}
        <div style={{ position: 'absolute', left: '11.9mm', top: '16.4mm', width: '185mm', height: '235.7mm', border: `1pt solid ${ORANGE}`, borderRadius: '8mm', boxSizing: 'border-box' }} />
        {/* The heading between two orange lines. */}
        <div style={{ position: 'absolute', left: '55.8mm', top: '25.3mm', width: '93.9mm', borderTop: '1pt solid #ED7D31' }} />
        <div style={{ position: 'absolute', left: '56mm', top: '40.1mm', width: '93.9mm', borderTop: '1pt solid #ED7D31' }} />
        <Line top={29.3} height={8.2} size={18}>
          <b>{fields.unit}</b> 인테리어 공사
        </Line>
        <Line top={48.6} height={14.5} size={32} style={{ fontWeight: 700 }}>
          공 사 안 내 문
        </Line>
        {/* The greeting, broken where the form breaks it. */}
        <Line top={70.4} height={7.3} size={16}>
          안녕하세요. 이웃 여러분.
        </Line>
        <Line top={85.4} height={7.3} size={16}>
          {fields.ho}에서 인테리어 리모델링 공사를 합니다.
        </Line>
        <Line top={100.5} height={7.3} size={16}>
          공사 기간 동안 이웃분들에게 최대한 불편이 없도록 <span style={{ color: ORANGE }}>소음, 분진 등에</span>
        </Line>
        <Line top={112.7} height={7.3} size={16}>
          <span style={{ color: ORANGE }}>관하여 철저히 관리하며 안전하고 신속하게 진행</span>하도록
        </Line>
        <Line top={124.9} height={7.3} size={16}>
          하겠습니다.
        </Line>
        <Line top={139.9} height={7.3} size={16}>
          댁내 항상 건강과 행복이 가득하시길 기원합니다. 감사합니다.
        </Line>
        {/* The divider: a thin yellow bar with pointed ends. */}
        <svg style={{ position: 'absolute', left: '24.5mm', top: '150.7mm', width: '162.1mm', height: '1.3mm', overflow: 'visible' }} viewBox="0 0 162.1 1.3" preserveAspectRatio="none">
          <polygon points="0,0.65 0.7,0 161.4,0 162.1,0.65 161.4,1.3 0.7,1.3" fill="#FFD966" stroke="#41719C" strokeWidth="0.3" />
        </svg>
        {/* The list: pills and values. */}
        {ROWS.map((row) => {
          const value = values[row.key];
          const size = row.key === 'works' ? valueSize(value) : 14;
          return (
            <div key={row.key}>
              <div
                style={{
                  position: 'absolute',
                  left: '30.6mm',
                  top: `${row.center - 5.4}mm`,
                  width: '30mm',
                  height: '10.8mm',
                  border: '1pt solid #000',
                  borderRadius: '999px',
                  boxSizing: 'border-box',
                  fontSize: '14pt',
                  lineHeight: '10mm',
                  textAlign: 'center',
                  whiteSpace: 'pre',
                }}
              >
                {row.label}
              </div>
              <div
                style={{
                  position: 'absolute',
                  left: '73.2mm',
                  top: `${row.center - 3.2}mm`,
                  height: '6.4mm',
                  lineHeight: '6.4mm',
                  fontSize: `${size}pt`,
                  whiteSpace: 'nowrap',
                  textDecoration: 'underline',
                  textUnderlineOffset: '0.6mm',
                }}
              >
                {value || ' '}
              </div>
            </div>
          );
        })}
        {/* 소음이 심한 날: the 철거 days of the 공정표, the day numbers bold. */}
        <Line top={237.9} height={6.4} size={14} style={{ color: RED }}>
          소음이 심한 날{' '}
          {noisyDaysParts(days).map((part, index) => (
            <span key={index} style={{ fontWeight: part.bold ? 700 : 400, whiteSpace: 'pre' }}>
              {part.text}
            </span>
          ))}
        </Line>
        <Line top={258.4} height={9.1} size={20}>
          이웃분들의 양해 부탁드립니다.
        </Line>
      </div>
    </section>
  );
}

const inputClass = 'min-w-0 rounded-md border border-[#d5dde2] px-2 py-1.5 text-sm outline-none focus:border-[#38a9bd]';

// The 공사안내문 blanks set on the 서류 출력 tab (saved with the estimate version): 공사 내용, picked from the 견적서's 공사 in
// a popup and typed on after them (blank until picked), and 소음이 심한 날 (the 공정표 철거 days unless typed over).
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
  const works = noticeWorksText(terms);
  return (
    <div className="mt-5 grid gap-3 rounded-md border border-[#d5dde2] bg-[#f8fbfc] p-3 text-sm">
      <p className="font-bold text-[#171512]">공사안내문 내용</p>
      <div className="grid gap-1">
        <span className="text-xs font-semibold text-[#60717d]">공사 내용</span>
        <p className={`rounded-md border border-[#d5dde2] bg-white px-2 py-1.5 ${works ? 'text-[#171512]' : 'text-[#8a979f]'}`}>{works || '아직 고르지 않았어요 (빈칸으로 인쇄)'}</p>
        <button
          type="button"
          onClick={() => setIsPicking(true)}
          className="justify-self-start rounded-md border border-[#171512] bg-white px-3 py-1.5 text-xs font-semibold text-[#171512] hover:bg-[#171512] hover:text-white"
        >
          공사 내용 고르기
        </button>
      </div>
      <label className="grid gap-1">
        <span className="text-xs font-semibold text-[#60717d]">소음이 심한 날</span>
        <input
          value={terms.noisyDays ?? ''}
          placeholder={autoNoisyDays || '공정표에 철거 작업이 없으면 빈칸으로 인쇄해요'}
          aria-label="소음이 심한 날"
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

// [공사 내용 고르기]: the 견적서's 공사 on the left (a click puts one in, a second click takes it out), 공사 내용 on the right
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
  const preview = noticeWorksText({ workPicks: picks, workExtra: extra });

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
      aria-label="공사 내용 고르기"
      // Closes only on a press that also started on the backdrop, so a text drag ending there keeps the popup.
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="no-print fixed inset-0 z-[80] flex items-center justify-center bg-[#171512]/50 p-4"
    >
      <section className="max-h-[92vh] w-full max-w-[760px] overflow-auto rounded-xl border border-[#d5dde2] bg-white p-6 text-[#171512] shadow-2xl">
        <h2 className="text-xl font-semibold">공사 내용 고르기</h2>
        <p className="mt-1 text-sm text-[#60717d]">견적서의 공사를 누르면 공사 내용에 들어가고, 다시 누르면 빠집니다. 목록에 없는 내용은 오른쪽에 이어서 쓰세요.</p>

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
            <span className="text-sm font-bold">공사 내용</span>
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
              <span className="text-xs font-semibold text-[#2f7d45]">인쇄될 공사 내용</span>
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
