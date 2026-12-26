'use client';

import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import {
  CONTRACT_PAYMENTS,
  autospaceParts,
  contractDateOf,
  contractPaymentAmounts,
  contractPaymentDates,
  contractPaymentGap,
  contractPeriod,
  contractRoundingUnit,
  contractTotalOf,
  normalizeContractTerms,
  signatureName,
  switchContractVat,
  withContractTotal,
  type ContractFields,
  type ContractPaymentKey,
  type ContractTerms,
  type ContractVatUndo,
} from '../../lib/contract-document';
import { vatModeLabel, type VatMode } from '../../lib/estimate-vat';
import { NumberTextInput } from './number-text-input';

// 서류 출력 → 계약서: the company's contract form (계약서 (1).docx) drawn as three A4 portrait pages — the contract,
// 공사 계약 일반 조건 and the cover — with its yellow blanks filled from the site (app/lib/contract-document.ts). Sizes,
// indents and fonts follow the Word file (page margins 22.5mm top/bottom, 17.5mm left/right); its yellow highlight only
// marked the blanks and is not printed. A blank with nothing to fill keeps room to be written by hand.

const GULIM = "'새굴림', 'New Gulim', '굴림', Gulim, sans-serif";
const BATANG = "'바탕', Batang, 'Batang', serif";
const HY_GOTHIC = "'HY중고딕', 'HYGothic-Medium', '맑은 고딕', 'Malgun Gothic', sans-serif";

// Blanks left for handwriting, as wide as the Word form leaves them.
const BLANK_DATE = '        년      월      일';
const BLANK_AMOUNT = '              ';

// The day it is printed, YYYY-MM-DD in the browser's time zone.
export function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

// The company stamp for 대표 (인): fetched with the manager session (it is not in public/; app/api/manager/_contract-stamp.ts)
// once the contract is shown, as an object URL. '' until it arrives or when it cannot be had; the contract then prints
// "(인)" alone.
export function useContractStamp(enabled: boolean, fetchStamp: () => Promise<Response>): string {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!enabled || url) return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetchStamp();
        if (!response.ok || cancelled) return;
        const blob = await response.blob();
        if (!cancelled) setUrl(URL.createObjectURL(blob));
      } catch {
        // No stamp: the page prints without it.
      }
    })();
    return () => {
      cancelled = true;
    };
    // fetchStamp changes every render (it reads the current session); the stamp is fetched once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, url]);
  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url]);
  return url;
}

const pageStyle = `
  .contract-page {
    position: relative;
    box-sizing: border-box;
    width: 210mm;
    height: 297mm;
    padding: 22.5mm 17.5mm;
    margin: 0 auto;
    background: white;
    color: #000;
    overflow: hidden;
  }
  .contract-page p { margin: 0; white-space: pre-wrap; text-align: justify; }
  .contract-page .contract-gap { display: inline-block; width: 0.25em; }
  .contract-gulim { font-family: ${GULIM}; line-height: 1.3; }
  /* Word thickens these fonts for bold (they have no bold face) without widening them; Chrome's bold would add a pixel
     to every letter and is lost when printing, so a thin outline does it on paper. On a screen of ordinary resolution
     Chrome draws small 새굴림 and 바탕 letters from the fonts' own pixel pictures, which that outline does not line up with
     (the letters showed double), so there the browser's bold is used, its letters pulled back by the pixel it adds
     (--contract-bold-spacing, boldMetrics) so the lines keep their printed width. Sharper screens draw the outline cleanly
     and keep it. */
  .contract-page .contract-bold { font-weight: 400; -webkit-text-stroke: 0.035em currentColor; }
  @media screen and (max-resolution: 1.2dppx) {
    .contract-page .contract-bold { font-weight: 700; -webkit-text-stroke: 0; letter-spacing: var(--contract-bold-spacing) !important; }
  }
  .contract-batang { font-family: ${BATANG}; line-height: 18pt; }
  @media print {
    /* The @page margins (10mm 12mm) already hold the page in, so the box is the printable area less a little slack
       (a box as tall as the page is pushed onto the next one, leaving a blank page) and the rest of the Word margin is
       its padding. */
    #estimate-print > section.contract-page {
      width: 186mm !important;
      height: 270mm !important;
      padding: 12.5mm 5.5mm 0 !important;
      break-inside: avoid !important;
      page-break-inside: avoid !important;
      box-shadow: none !important;
      border: 0 !important;
    }
    /* The portrait page is named only after the first printed sheet, in a batch that mixes in landscape documents: a
       named page on the first sheet makes Chrome print a blank page before it. The first sheet takes the default
       @page, portrait whenever the contract prints first. */
    #estimate-print.batch-print > section.contract-page:not(:first-of-type) {
      page: portraitPage;
    }
    #estimate-print > section.contract-page + section.contract-page {
      break-before: page;
      page-break-before: always;
    }
  }
`;

// Chrome draws 새굴림 and 바탕 at a whole number of pixels (10pt, 13.3px, is drawn 13px wide), while Word sets every
// letter exactly 1em and every space half an em. This spaces the letters back to Word's width and widens the space
// (the fonts' own is a third of an em), so lines, wraps and labels padded with spaces (잔  금, 공    사    명) come out
// as in the Word file.
function wordMetrics(pt: number): CSSProperties {
  const px = (pt * 4) / 3;
  const drawn = Math.round(px);
  const letter = px - drawn;
  const space = px / 2 - (drawn / 3 + letter);
  return { fontSize: `${pt}pt`, letterSpacing: `${letter.toFixed(3)}px`, wordSpacing: `${space.toFixed(3)}px` };
}

// wordMetrics for a bold line, with the letter spacing it takes on an ordinary screen, where the browser's bold sets
// every letter `widening` px wider: 1px up to 15.5pt, where these fonts are drawn from their pixel pictures; the 21pt
// title, drawn from outlines, widens by about half a pixel a letter and is centred, so nothing is taken back there.
function boldMetrics(pt: number, widening = 1): CSSProperties {
  const metrics = wordMetrics(pt);
  return { ...metrics, '--contract-bold-spacing': `${(parseFloat(String(metrics.letterSpacing)) - widening).toFixed(3)}px` } as CSSProperties;
}

const text10 = wordMetrics(10);
const bold11 = boldMetrics(11);

// Text of the contract page with Word's Asian/Latin spacing: a quarter-em gap where Hangul meets a digit or a Latin
// letter (autospaceParts).
function sp(text: string): ReactNode {
  const parts = autospaceParts(text);
  if (parts.length === 1) return text;
  return parts.map((part, index) => (
    <Fragment key={index}>
      {index > 0 && <span className="contract-gap" />}
      {part}
    </Fragment>
  ));
}

// An empty Word paragraph at the given size: one line of space.
function Gap({ size = 10 }: { size?: number }) {
  return <p style={wordMetrics(size)}>{' '}</p>;
}

// 제N조: the bold 11pt label, then the text hanging under its first word (Word: left 881, hanging 881 twips).
function Article({ no, children, hanging = true }: { no: string; children: string; hanging?: boolean }) {
  return (
    <p style={hanging ? { paddingLeft: '15.5mm', textIndent: '-15.5mm' } : undefined}>
      <span className="contract-bold" style={bold11}>{sp(`제${no}조`)}</span>
      {'  '}
      {sp(children)}
    </p>
  );
}

// A circled-number item of 제1조·제2조 (Word numbering: number at 900, text at 1260 twips).
function Numbered({ mark, children }: { mark: string; children: string }) {
  return (
    <p style={{ paddingLeft: '22.2mm', textIndent: '-6.3mm' }}>
      <span style={{ display: 'inline-block', width: '6.3mm', textIndent: 0 }}>{mark}</span>
      {sp(children)}
    </p>
  );
}

function ContractMainPage({ fields, stampUrl }: { fields: ContractFields; stampUrl: string }) {
  const marks = ['①', '②', '③', '④'];
  const paymentLabel = (label: string) => (label === '잔금' ? '잔  금' : label);
  return (
    <section className="contract-page contract-gulim" style={text10}>
      {/* Word draws this line taller than the font asks for. */}
      <p className="contract-bold" style={{ ...boldMetrics(21, 0), fontFamily: BATANG, textAlign: 'center', textDecoration: 'underline', padding: '1.7mm 0 1.2mm' }}>
        {'계     약     서'}
      </p>
      <p className="contract-bold" style={bold11}>{sp('공    사    명 : 내부 인테리어공사')}</p>
      <p className="contract-bold" style={bold11}>{sp(`주          소 : ${fields.siteName}`)}</p>
      <p className="contract-bold" style={bold11}>
        {/* The figure first, the Korean numerals after it in brackets. */}
        {sp(`총 공 사 금 액 : ₩ ${fields.totalAmount || BLANK_AMOUNT} (일금 ${fields.totalWords}원정) `)}
        <span style={{ ...text10, WebkitTextStroke: 0, fontWeight: 400 }}>{fields.vatIncluded ? '※ 부가세 포함' : '※ 부가세 별도'}</span>
      </p>
      <Gap />
      <p style={{ textIndent: '3.5mm' }}>
        {'위 공사를 '}
        <span style={{ textDecoration: 'underline' }}>{fields.customerName ? sp(fields.customerName) : '          '}</span>
        {'(이하 “갑”이라 칭한다.)이(가) 위브디자인(이하 “을”이라 칭한다.)에게 의뢰함에 있어 다음과 같이 공사계약을 체결한다.'}
      </p>
      <Gap />
      <Article no="1" hanging={false}>{`공사기간은 공사개시일로부터 ${fields.days ? `${fields.days}` : '    '}일로 한다.`}</Article>
      <p style={{ textIndent: '15.9mm' }}>{sp(`(${fields.startDate || BLANK_DATE}부터 ${fields.endDate || BLANK_DATE}까지)`)}</p>
      <p style={{ textIndent: '15.9mm' }}>{'단, 아래와 같은 경우에는 “갑”과 “을”이 협의하여 연장 및 변경할 수 있다.'}</p>
      <Numbered mark="①">{' 천재지변 또는 부득이한 사유가 발생할 경우'}</Numbered>
      <p style={{ textIndent: '15.9mm' }}>{'② “갑”이 계획을 변경 또는 수정하는 경우'}</p>
      <p style={{ textIndent: '15.9mm' }}>{'③ 공사품질 개선 및 원가절감 사유발생'}</p>
      <Gap />
      <Article no="2" hanging={false}>{'설계비 및 공사대금은 아래와 같이 지불한다.'}</Article>
      {fields.payments.map((payment, index) => (
        <Numbered key={payment.key} mark={marks[index]}>
          {`${paymentLabel(payment.label)} : 공사대금의 ${payment.rate}% 일금 ${payment.words || '  '}원정(₩${payment.amount || BLANK_AMOUNT}) ${payment.date || BLANK_DATE}`}
        </Numbered>
      ))}
      <Gap />
      <p style={{ paddingLeft: '14.1mm' }}>
        {'※ “갑”은 정당한 사유 없이 대금의 지급을 지연해서는 안 되며, 지연 시에는 대금 납입 시까지 공사를 중지하며, 납입 시까지의 지연이자를 “을”에게 추가로 지불한다.'}
      </p>
      <Gap />
      <Article no="3">{'설계도면 및 설계도서의 저작권은 “을”에게 귀속되며, “갑”은 설계도면 및 설계도서를 “을”의 허가 없이 재사용할 수 없다.'}</Article>
      <Gap />
      <Article no="4" hanging={false}>{'계약내용은 붙임 견적서에 따른다.'}</Article>
      <Gap />
      <Article no="5">{'“을”은 공사 진행 중 또는 완료 후 “갑”의 요구에 의하여 시설변경을 할 경우 “을”은 이에 응할 수 있으며 “갑”은 설계변경 사항에 해당하는 금액을 추가 지불하여야 한다.'}</Article>
      <Gap />
      <Article no="6" hanging={false}>{'하자보수기간은 준공 후부터 1년간 한다.'}</Article>
      <Gap />
      <Article no="7">{'기타 본 계약서에 표시되지 아니한 사항은 통상적인 관례에 따르며, “갑”과 “을”이 협의하여 결정한다.'}</Article>
      <Gap />
      <Article no="8">
        {'“갑”과 “을”은 합의에 따라 별첨의 계약문서 및 위 사항에 의하여 계약을 체결하고 신의에 따라 성실히 계약상의 의무를 이행할 것을 확약하며 이 계약의 증거로서 2부를 작성하여 “갑”과 “을”이 각각 1부씩 보관한다.'}
      </Article>
      <Gap />
      {/* One line, as on the form: with a name of three letters it runs a few millimetres long, so its letters sit a
          hair closer (13.2px instead of 13.3px apart). */}
      <p className="contract-bold" style={{ fontFamily: BATANG, textAlign: 'left', letterSpacing: '-0.1px', '--contract-bold-spacing': '-1.1px' } as CSSProperties}>
        {fields.vatIncluded
          ? '*기타사항* 위 총 공사금액과 계약금~잔금은 부가세를 포함한 금액입니다.'
          : `*기타사항* 부가세 별도로 계약하므로 세금 신고 시 모든 발생 비용을 갑(${fields.customerName || '      '})이 부담할 것을 협의합니다.`}
      </p>
      <Gap />
      <p style={{ fontFamily: BATANG, textIndent: '70.6mm' }}>{sp(`  ${fields.contractDate || BLANK_DATE}`)}</p>
      <Gap />
      <p style={{ textIndent: '45.9mm' }}>
        <span style={{ fontFamily: BATANG }}>{'고  객  '}</span>
        {sp(`주 소: ${fields.customerAddress}`)}
      </p>
      <p style={{ textIndent: '67mm' }}>{sp(`성 명: ${signatureName(fields.customerName)}  (인)`)}</p>
      <Gap />
      <p style={{ textIndent: '45.9mm' }}>{sp('시행사  주 소: 경기도  의왕시 오리나무1길 12 1층')}</p>
      <p style={{ textIndent: '67mm' }}>{'상 호: 위 브 디 자 인'}</p>
      <p style={{ textIndent: '67mm' }}>
        {'대 표: 김 현 종 '}
        {/* The stamp sits on 대표 (인) the way it is stamped on the Word file: centred on it, a little right and below. */}
        <span style={{ position: 'relative', display: 'inline-block', textIndent: 0 }}>
          (인)
          {stampUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={stampUrl}
              alt=""
              style={{ position: 'absolute', left: 'calc(50% + 1mm)', top: 'calc(50% + 2mm)', width: '22.9mm', height: '19.1mm', maxWidth: 'none', transform: 'translate(-50%, -50%)', pointerEvents: 'none' }}
            />
          )}
        </span>
      </p>
    </section>
  );
}

// 공사 계약 일반 조건: Word's 18pt line grid. Where the form broke lines by hand mid-word (7.), the text runs on and wraps.
function ContractConditionsPage() {
  const hang = (left: string): CSSProperties => ({ paddingLeft: left, textIndent: `-${left}` });
  return (
    <section className="contract-page contract-batang" style={wordMetrics(10.5)}>
      <p>{' '}</p>
      <p className="contract-bold" style={{ ...boldMetrics(15.5), textAlign: 'center', lineHeight: '36pt' }}>공사 계약 일반 조건</p>
      <p style={{ lineHeight: '36pt' }}>{' '}</p>
      <p>{'고객(이하 “갑”이라 한다.)과 위브 디자인(이하 “을”이라 한다.)은 대등한 입장에서 서로 협력하여 신의에 따라 아래와 같이 성실히 계약을 이행한다.'}</p>
      <p>{' '}</p>
      <p style={hang('7.4mm')}>{'1. “을”의 귀책사유 없이 공사 착공일에 착공할 수 없는 경우에는 “을”의 현장 인수일자를 착공일로 하며, 이 경우 “을”은 공사 기간의 연장을 요구할 수 있다.'}</p>
      <p>{' '}</p>
      <p style={hang('7.4mm')}>
        {'2. “갑”은 계약서에 정한 바에 따라 “을”에게 계약금 및 중도금을 지불하여야 하며, “을”은 계약금을 목적 달성을 위한 용도 이외의 타 목적으로 사용할 수 없으며, 노임 지급 및 자재 확보에 우선 사용하여야 한다'}
      </p>
      <p>{' '}</p>
      <p style={hang('3.7mm')}>{'3. 설계 변경으로 인하여 공사량의 증감이 발생한 때에는 계약금액을 조정하며, 필요한 경우 공사 기간을 연장한다.'}</p>
      <p>{' '}</p>
      <p>{'4. “을”은 공사현장에서 발생한 폐기물을 관계법령에 의거 처리하여야 하며, “갑”은 '}</p>
      <p style={{ textIndent: '7.4mm' }}>{'폐기물 처리에 소요되는 비용을 계약금액에 반영하여야 한다. '}</p>
      <p>{' '}</p>
      <p>{'5. “을”은 “갑”의 준공 검사에 합격한 후 즉시 잉여자재, 폐기물, 가설물 등을 철거,'}</p>
      <p>{'   반출하는 등 공사 현장을 정리하고 잔금의 지급을 “갑”에게 청구할 수 있다.'}</p>
      <p>{' '}</p>
      <p>{'6. “갑”은 특약이 없는 한 공사 완료 후 “을”에게 공사 대금을 지불하여야 한다.'}</p>
      <p>{' '}</p>
      <p style={hang('5.6mm')}>{'7. 하자 보증 기간은 준공일로부터 1년 기간이며, 설비, 기기 등 별도의 보증이 있는 경우 그 보증 내용 및 기간을 따른다.'}</p>
      <p style={{ paddingLeft: '5.8mm' }}>
        {'“을”은 준공 검사를 완료한 날부터 계약서에 정한 하자 보증 기간 중 당해 공사에 발생하는 일체의 하자를 보수하여야 한다. 다만, 공사 목적물의 인도 후에 천재지변 등 불가항력이나 “을”의 책임이 아닌 사유로 인하여 발생한 것일 때에는 그러하지 아니한다.'}
      </p>
      <p>{' '}</p>
      <p>{'8. 본 계약에 의하여 발생하는 권리 의무는 제3자에게 양도하거나 위임할 수 없다.'}</p>
    </section>
  );
}

// The cover: title, logo and company name where the Word file puts them (positions from its page top, less the margin).
function ContractCoverPage() {
  return (
    // HY중고딕 is often there but Chrome cannot always read it; the 맑은 고딕 that stands in is drawn regular, as close to it.
    <section className="contract-page" style={{ fontFamily: HY_GOTHIC }}>
      <div style={{ position: 'relative', height: '100%' }}>
        <p style={{ position: 'absolute', top: '22.4mm', left: 0, right: 0, fontSize: '29pt', lineHeight: 1, textAlign: 'center' }}>{'계     약     서'}</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/contract-cover-logo.png" alt="WEVE INTERIOR DESIGN" style={{ position: 'absolute', top: '102.3mm', left: '64.2mm', width: '46.7mm', height: '30.5mm' }} />
        <p style={{ position: 'absolute', top: '210.4mm', left: 0, right: 0, fontSize: '26pt', lineHeight: 1, textAlign: 'center' }}>{'위 브 디 자 인'}</p>
      </div>
    </section>
  );
}

// The three pages, each its own section of #estimate-print (one A4 portrait page each when printed).
export function ContractPrintPages({ fields, stampUrl }: { fields: ContractFields; stampUrl: string }) {
  return (
    <>
      <style>{pageStyle}</style>
      <ContractMainPage fields={fields} stampUrl={stampUrl} />
      <ContractConditionsPage />
      <ContractCoverPage />
    </>
  );
}

const inputClass = 'min-w-0 rounded-md border border-[#d5dde2] px-2 py-1.5 text-sm outline-none focus:border-[#38a9bd]';
const won = (amount: number) => `${amount.toLocaleString('en-US')}원`;
const shortDate = (date: string) => (date ? date.replace(/-/g, '.') : '');

const AUTO_DATE_RULE: Record<ContractPaymentKey, string> = {
  deposit: '계약일',
  start: '공사 시작일',
  middle: '',
  balance: '공사 마감일',
};

// The gap between the four payments and the 총 공사금액, in words and colour.
function gapText(gap: number): { text: string; tone: string } {
  if (gap === 0) return { text: '합계가 총 공사금액과 같습니다', tone: 'border-[#cde8d6] bg-[#f0fbf4] text-[#2f7d45]' };
  if (gap < 0) return { text: `${won(-gap)} 부족합니다`, tone: 'border-red-200 bg-red-50 text-red-600' };
  return { text: `${won(gap)} 넘칩니다`, tone: 'border-red-200 bg-red-50 text-red-600' };
}

// A saved 부가세 별도 | 포함 switch: the contract's own (spec docs/superpowers/specs/2026-12-15-contract-vat-design.md) and the
// site's in 실행 내역서 (spec 2026-12-26-site-vat-and-purchase-row-order-design.md).
// The text size sits on the group: the global button rule resets a button's own font.
export function VatSwitch({ label, value, onChange, disabled }: { label: string; value: VatMode; onChange: (mode: VatMode) => void; disabled?: boolean }) {
  const options: Array<[VatMode, string]> = [
    ['excluded', '부가세 별도'],
    ['included', '부가세 포함'],
  ];
  return (
    <div role="group" aria-label={label} className="grid grid-cols-2 gap-1 rounded-full border border-[#d5dde2] bg-white p-1 text-sm font-semibold">
      {options.map(([mode, text]) => (
        <button
          key={mode}
          type="button"
          disabled={disabled}
          aria-pressed={value === mode}
          onClick={() => onChange(mode)}
          className={`rounded-full px-3 py-1.5 text-center ${value === mode ? 'bg-[#171512] text-white' : 'text-[#4d5d66] hover:bg-[#eef3f5]'} disabled:cursor-wait disabled:opacity-60`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

// The 계약 조건 the contract is filled with, on the 서류 출력 tab beside the preview: what will be printed, and the
// [계약 조건 설정] popup that changes it. Saved with the estimate version.
export function ContractTermsPanel({
  terms,
  onChange,
  total,
  scheduleStart,
  scheduleEnd,
  today,
}: {
  terms: ContractTerms;
  onChange: (terms: ContractTerms) => void;
  // The estimate amount (공과잡비 included, 부가세 별도).
  total: number;
  scheduleStart: string;
  scheduleEnd: string;
  today: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  // Set when switching 별도 ↔ 포함 cleared amounts typed by hand: the notice shows, and pressing back brings them back,
  // only while the terms are still the ones that switch made (switchContractVat).
  const [vatUndo, setVatUndo] = useState<ContractVatUndo>(null);
  const vatCleared = vatUndo !== null && vatUndo.to === terms;
  const contractTotal = contractTotalOf(total, terms);
  // The 총 공사금액 when none is typed: the estimate amount, plus its 세액 when 부가세 포함.
  const estimateWon = Math.max(0, Math.round(total || 0));
  const autoTotal = contractTotalOf(total, { ...terms, total: null });
  const switchVat = (vat: VatMode) => {
    if (vat === terms.vat) return;
    const result = switchContractVat(terms, vat, vatUndo);
    setVatUndo(result.undo);
    onChange(result.terms);
  };
  const amounts = contractPaymentAmounts(contractTotal, terms);
  const gap = contractPaymentGap(contractTotal, terms);
  const period = contractPeriod(terms, scheduleStart, scheduleEnd);
  const dates = contractPaymentDates(terms, { start: period.start, end: period.end, today });

  return (
    <div className="mt-5 grid gap-2 rounded-md border border-[#d5dde2] bg-[#f8fbfc] p-3 text-sm">
      <p className="font-bold text-[#171512]">계약 조건</p>
      <VatSwitch label="계약서 부가세" value={terms.vat} onChange={switchVat} />
      {vatCleared && vatUndo && (
        <p className="text-xs font-semibold text-[#b9741c]">직접 넣은 금액은 자동 계산으로 돌아갔어요. {vatModeLabel(vatUndo.from.vat).slice(1, -1)}를 다시 누르면 되돌아가요.</p>
      )}
      {/* Typed straight in: the 부가세-included figure when 포함; 계약금~잔금 are split from it again (withContractTotal). */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#60717d]">총 공사금액</span>
        <span className="flex items-center gap-1">
          <NumberTextInput value={contractTotal} ariaLabel="계약서 총 공사금액 직접 입력" onChange={(value) => onChange(withContractTotal(terms, total, value))} className="w-32 bg-white py-1! font-bold" />
          <span className="text-xs">원</span>
        </span>
      </div>
      {terms.total !== null && terms.total !== autoTotal ? (
        <p className="-mt-1 flex flex-wrap items-center justify-end gap-x-2 text-right text-xs text-[#b9741c]">
          <span>계약서만 · {terms.vat === 'included' ? `견적 금액 + 부가세 ${won(autoTotal)}` : `견적 금액 ${won(estimateWon)}`}</span>
          <button type="button" onClick={() => onChange(withContractTotal(terms, total, autoTotal))} className="font-semibold text-[#1d6d7b] underline underline-offset-2">
            되돌리기
          </button>
        </p>
      ) : (
        terms.vat === 'included' && <p className="-mt-1 text-right text-xs text-[#60717d]">견적 {won(estimateWon)} + 부가세 {won(autoTotal - estimateWon)}</p>
      )}
      <div className="grid gap-1 border-t border-[#e3e9ec] pt-2">
        {CONTRACT_PAYMENTS.map(({ key, label }) => (
          <div key={key} className="grid grid-cols-[3rem_1fr_auto] items-baseline gap-1 text-xs">
            <span className="font-semibold text-[#60717d]">{label}</span>
            <span className="text-right font-semibold text-[#171512]">{amounts[key].toLocaleString('en-US')}</span>
            <span className={`w-[4.6rem] text-right ${dates[key] ? 'text-[#60717d]' : 'font-semibold text-[#b9741c]'}`}>{dates[key] ? shortDate(dates[key]) : '날짜 미정'}</span>
          </div>
        ))}
      </div>
      <div className="grid gap-1 border-t border-[#e3e9ec] pt-2 text-xs text-[#60717d]">
        <span>계약일 {shortDate(contractDateOf(terms, today))}{terms.contractDate ? '' : ' (출력하는 날)'}</span>
        <span>공사 기간 {period.start || period.end ? `${shortDate(period.start) || '?'} ~ ${shortDate(period.end) || '?'}` : '미정'}</span>
      </div>
      {gap !== 0 && <p className="rounded-md bg-red-50 px-2 py-1.5 text-xs font-semibold text-red-600">계약금~잔금 합계가 {gapText(gap).text.replace('합계가 ', '')}</p>}
      <button type="button" onClick={() => setIsOpen(true)} className="mt-1 rounded-md bg-[#171512] px-3 py-2 text-sm font-semibold text-white">
        계약 조건 설정
      </button>
      {isOpen && (
        <ContractTermsDialog
          terms={terms}
          estimateTotal={total}
          scheduleStart={scheduleStart}
          scheduleEnd={scheduleEnd}
          today={today}
          onApply={(next) => {
            onChange(next);
            setIsOpen(false);
          }}
          onClose={() => setIsOpen(false)}
        />
      )}
    </div>
  );
}

// [계약 조건 설정]: the contract's 총 공사금액 (the estimate amount unless another is typed), the four payments and the
// dates. Amounts are split automatically (autoPaymentAmounts) until one is typed; from then on all four are the user's,
// the popup shows live how far they are from the total, and [적용] waits until they add up.
function ContractTermsDialog({
  terms,
  estimateTotal,
  scheduleStart,
  scheduleEnd,
  today,
  onApply,
  onClose,
}: {
  terms: ContractTerms;
  estimateTotal: number;
  scheduleStart: string;
  scheduleEnd: string;
  today: string;
  onApply: (terms: ContractTerms) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<ContractTerms>(() => normalizeContractTerms(terms));
  const estimate = Math.max(0, Math.round(estimateTotal || 0));
  // The 총 공사금액 when none is typed: the estimate amount, plus its 세액 when 부가세 포함.
  const autoTotal = contractTotalOf(estimate, { ...draft, total: null });
  const vatIncluded = draft.vat === 'included';
  const contractTotal = contractTotalOf(estimate, draft);
  const amounts = contractPaymentAmounts(contractTotal, draft);
  const gap = contractPaymentGap(contractTotal, draft);
  const isManual = CONTRACT_PAYMENTS.some(({ key }) => draft.payments[key].amount !== null);
  const period = contractPeriod(draft, scheduleStart, scheduleEnd);
  const dates = contractPaymentDates(draft, { start: period.start, end: period.end, today });
  const status = gapText(gap);

  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onClose]);

  const setPayment = (key: ContractPaymentKey, patch: Partial<ContractTerms['payments'][ContractPaymentKey]>) =>
    setDraft((current) => ({ ...current, payments: { ...current.payments, [key]: { ...current.payments[key], ...patch } } }));
  // Typing one amount fixes all four as they stand, so the others no longer move and the gap shows.
  const typeAmount = (key: ContractPaymentKey, amount: number) =>
    setDraft((current) => {
      const now = contractPaymentAmounts(contractTotalOf(estimate, current), current);
      const payments = { ...current.payments };
      for (const { key: other } of CONTRACT_PAYMENTS) payments[other] = { ...payments[other], amount: other === key ? Math.max(0, Math.round(amount)) : now[other] };
      return { ...current, payments };
    });
  const autoSplit = () =>
    setDraft((current) => {
      const payments = { ...current.payments };
      for (const { key } of CONTRACT_PAYMENTS) payments[key] = { ...payments[key], amount: null };
      return { ...current, payments };
    });
  const settleOnBalance = () => setPayment('balance', { amount: Math.max(0, amounts.balance - gap) });
  const canSettleOnBalance = gap !== 0 && amounts.balance - gap >= 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="계약 조건 설정"
      // Closes only on a press that also started on the backdrop, so a text drag ending there keeps the popup.
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="no-print fixed inset-0 z-[80] flex items-center justify-center bg-[#171512]/50 p-4"
    >
      <section className="max-h-[92vh] w-full max-w-[640px] overflow-auto rounded-xl border border-[#d5dde2] bg-white p-6 text-[#171512] shadow-2xl">
        <h2 className="text-xl font-semibold">계약 조건 설정</h2>
        <p className="mt-1 text-sm text-[#60717d]">계약서에만 쓰이는 금액과 날짜입니다. 견적 금액과 다른 서류는 바뀌지 않습니다.</p>

        <div className="mt-5 grid gap-2">
          <label className="text-sm font-semibold" htmlFor="contract-total">
            총 공사금액 <span className="font-normal text-[#60717d]">{vatModeLabel(draft.vat)}</span>
          </label>
          <div className="flex items-center gap-2">
            <NumberTextInput
              value={contractTotal}
              ariaLabel="계약서 총 공사금액"
              onChange={(value) => setDraft((current) => ({ ...current, total: Math.round(value) === autoTotal ? null : Math.max(0, Math.round(value)) }))}
              className="w-48 text-base font-bold"
            />
            <span className="text-sm">원</span>
            {draft.total !== null && (
              <button type="button" onClick={() => setDraft((current) => ({ ...current, total: null }))} className="text-xs font-semibold text-[#1d6d7b] underline underline-offset-2 hover:text-[#38a9bd]">
                {vatIncluded ? '견적 금액 + 부가세로 되돌리기' : '견적 금액으로 되돌리기'}
              </button>
            )}
          </div>
          <p className="text-xs text-[#8a979f]">
            견적 금액 {won(estimate)}
            {vatIncluded ? ` + 부가세 ${won(autoTotal - estimate)}` : ''}
            {draft.total !== null ? ' · 계약서에는 위 금액이 들어갑니다' : ''}
          </p>
        </div>

        <div className="mt-5 flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">
            계약금 ~ 잔금 <span className={`ml-1 rounded px-1.5 py-0.5 text-xs ${isManual ? 'bg-[#fff4e0] text-[#b9741c]' : 'bg-[#e7f6f8] text-[#1d6d7b]'}`}>{isManual ? '직접 입력' : '자동 계산'}</span>
          </p>
          <button type="button" onClick={autoSplit} className="rounded-md border border-[#d5dde2] px-3 py-1.5 text-xs font-semibold text-[#4d5d66] hover:border-[#38a9bd]">
            다시 자동 계산
          </button>
        </div>
        <p className="mt-1 text-xs text-[#8a979f]">
          자동 계산: 계약금 10%·착수금 30%·중도금 30%를 {contractRoundingUnit(contractTotal).toLocaleString('en-US')}원 단위로 맞추고, 잔금은 나머지입니다.
        </p>
        <div className="mt-2 overflow-hidden rounded-md border border-[#d5dde2]">
          <div className="grid grid-cols-[5.5rem_1fr_9.5rem] gap-2 bg-[#f4f7f8] px-3 py-2 text-xs font-semibold text-[#60717d]">
            <span>구분</span>
            <span className="text-right">금액(원)</span>
            <span>날짜</span>
          </div>
          {CONTRACT_PAYMENTS.map(({ key, label, rate }) => {
            const typedDate = draft.payments[key].date;
            return (
              <div key={key} className="grid grid-cols-[5.5rem_1fr_9.5rem] items-start gap-2 border-t border-[#e3e9ec] px-3 py-2">
                <span className="pt-2 text-sm font-semibold">
                  {label} <span className="text-xs font-normal text-[#8a979f]">{rate}%</span>
                </span>
                <NumberTextInput value={amounts[key]} ariaLabel={`${label} 금액`} onChange={(value) => typeAmount(key, value)} className="w-full" />
                <div className="grid gap-0.5">
                  <input type="date" aria-label={`${label} 날짜`} value={typedDate} onChange={(event) => setPayment(key, { date: event.target.value })} className={inputClass} />
                  {key === 'middle' ? (
                    !typedDate && <span className="text-xs font-semibold text-[#b9741c]">소비자와 상의 후 입력</span>
                  ) : typedDate ? (
                    <button type="button" onClick={() => setPayment(key, { date: '' })} className="text-left text-xs font-semibold text-[#1d6d7b] underline underline-offset-2">
                      자동으로 ({AUTO_DATE_RULE[key]})
                    </button>
                  ) : (
                    <span className="text-xs text-[#8a979f]">{dates[key] ? `${shortDate(dates[key])} (${AUTO_DATE_RULE[key]})` : `${AUTO_DATE_RULE[key]} 미정`}</span>
                  )}
                </div>
              </div>
            );
          })}
          <div className="grid grid-cols-[5.5rem_1fr_9.5rem] gap-2 border-t border-[#171512] bg-[#f4f7f8] px-3 py-2 text-sm font-bold">
            <span>합계</span>
            <span className="text-right">{(amounts.deposit + amounts.start + amounts.middle + amounts.balance).toLocaleString('en-US')}</span>
            <span className="text-xs font-normal text-[#60717d]">총액 {contractTotal.toLocaleString('en-US')}</span>
          </div>
        </div>
        <div role="status" className={`mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm font-semibold ${status.tone}`}>
          <span>{status.text}</span>
          {canSettleOnBalance && (
            <button type="button" onClick={settleOnBalance} className="rounded-md border border-current bg-white px-2 py-1 text-xs">
              차이를 잔금에 맞추기
            </button>
          )}
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1">
            <span className="text-sm font-semibold">계약일</span>
            <input type="date" aria-label="계약일" value={draft.contractDate} onChange={(event) => setDraft((current) => ({ ...current, contractDate: event.target.value }))} className={inputClass} />
            <span className="text-xs text-[#8a979f]">{draft.contractDate ? '계약금 날짜도 이 날로 들어갑니다' : `비우면 출력하는 날 (${shortDate(today)})`}</span>
          </label>
          <div className="grid gap-1">
            <span className="text-sm font-semibold">공사 기간</span>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1">
              <input type="date" aria-label="공사 시작일" value={draft.startDate} onChange={(event) => setDraft((current) => ({ ...current, startDate: event.target.value }))} className={inputClass} />
              <span className="text-[#60717d]">~</span>
              <input type="date" aria-label="공사 마감일" value={draft.endDate} onChange={(event) => setDraft((current) => ({ ...current, endDate: event.target.value }))} className={inputClass} />
            </div>
            <span className="text-xs text-[#8a979f]">
              {draft.startDate || draft.endDate ? '착수금·잔금 날짜도 따라갑니다' : period.start || period.end ? `비우면 공정표대로 (${shortDate(period.start) || '?'} ~ ${shortDate(period.end) || '?'})` : '공정표에 일정이 없으면 빈칸으로 인쇄'}
            </span>
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md border border-[#d5dde2] px-4 py-2 text-sm font-semibold text-[#4d5d66]">
            취소
          </button>
          <button
            type="button"
            disabled={gap !== 0}
            title={gap !== 0 ? '계약금~잔금 합계가 총 공사금액과 같아야 적용할 수 있습니다' : undefined}
            onClick={() => onApply(normalizeContractTerms(draft))}
            className="rounded-md bg-[#171512] px-5 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            적용
          </button>
        </div>
        <p className="mt-2 text-right text-xs text-[#8a979f]">적용한 뒤 견적을 저장하면 함께 저장됩니다.</p>
      </section>
    </div>
  );
}
