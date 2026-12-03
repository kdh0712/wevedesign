'use client';

import type { CSSProperties, ReactNode } from 'react';
import { noisyDaysParts, type NoticeFields, type NoticeTerms } from '../../lib/site-notice';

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

// The two blanks of the 공사안내문 that can be typed over (saved with the estimate version): 공사 내용 (the 공정표 task names
// by default) and 소음이 심한 날 (the 공정표 철거 days by default). An empty field follows the 공정표.
export function SiteNoticePanel({
  terms,
  onChange,
  autoWorks,
  autoNoisyDays,
}: {
  terms: NoticeTerms;
  onChange: (terms: NoticeTerms) => void;
  autoWorks: string;
  autoNoisyDays: string;
}) {
  const field = (key: keyof NoticeTerms, label: string, auto: string, emptyNote: string) => (
    <label className="grid gap-1">
      <span className="text-xs font-semibold text-[#60717d]">{label}</span>
      <input
        value={terms[key] ?? ''}
        placeholder={auto || emptyNote}
        aria-label={label}
        onChange={(event) => onChange({ ...terms, [key]: event.target.value ? event.target.value : null })}
        className={inputClass}
      />
      {terms[key] !== null ? (
        <button type="button" onClick={() => onChange({ ...terms, [key]: null })} className="justify-self-start text-xs font-semibold text-[#1d6d7b] underline underline-offset-2">
          공정표대로 되돌리기
        </button>
      ) : (
        <span className="text-xs text-[#8a979f]">{auto ? `공정표: ${auto}` : emptyNote}</span>
      )}
    </label>
  );
  return (
    <div className="mt-5 grid gap-3 rounded-md border border-[#d5dde2] bg-[#f8fbfc] p-3 text-sm">
      <p className="font-bold text-[#171512]">공사안내문 내용</p>
      {field('works', '공사 내용', autoWorks, '공정표에 작업이 없어요')}
      {field('noisyDays', '소음이 심한 날', autoNoisyDays, '공정표에 철거 작업이 없으면 빈칸으로 인쇄해요')}
      <p className="text-xs leading-5 text-[#8a979f]">비워 두면 공정표대로 들어가고, 고친 내용은 견적을 저장할 때 함께 저장됩니다.</p>
    </div>
  );
}
