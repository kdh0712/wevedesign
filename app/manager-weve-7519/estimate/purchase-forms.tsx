'use client';

import { Plus, Trash2, X } from 'lucide-react';
import { useState, type CSSProperties, type ReactNode } from 'react';
import {
  applyDoorCalc,
  bathAddRow,
  bathArrivalText,
  bathRemoveRow,
  bathSpans,
  doorCalcResult,
  doorFloorOptions,
  FINISH_VERTICAL_GROUPS,
  finishAddRow,
  finishRemoveRow,
  finishSpans,
  type BathForm,
  type BathRow,
  type DoorCalc,
  type DoorForm,
  type DoorPair,
  type DoorRow,
  type DoorSill,
  type FinishRow,
  type PurchaseFormData,
  type PurchaseFormKind,
} from '../../lib/purchase-forms';
import { BATH_ROW_RULES, DOOR_ROW_RULES, FINISH_ROW_RULES, PLAIN_ROW_RULES } from '../../lib/purchase-row-order';
import { useRowOrder } from './row-order';

// 발주서 탭의 세 양식 (app/lib/purchase-forms.ts) on screen and in print. On screen the yellow cells of the Excel files are
// inputs, tinted yellow; the tint is not printed. Sizes are the files' (column widths, row heights, fonts, border weights).

const MALGUN = "'Malgun Gothic', '맑은 고딕', 'Apple SD Gothic Neo', sans-serif";
const GULIM = "GulimChe, 굴림체, Gulim, 굴림, 'Malgun Gothic', monospace";
const MEDIUM = '0.5mm solid #000';
const THIN = '0.25mm solid #000';
const HAIR = '0.15mm solid #000';
const YELLOW = '#fff6a8';
// The column beside a sheet on screen: × and + where rows can be added, or ⋮⋮ ↑ ↓ while the order is being changed
// (ordering, 순서 변경), so a row is never deleted by a slip.
const EDIT_WIDTH = '18mm';
const editCell: CSSProperties = { padding: '0 0 0 1.5mm', whiteSpace: 'nowrap' };

let idCounter = 0;
export const makePurchaseFormId = () => `pf-${Date.now().toString(36)}-${(idCounter += 1).toString(36)}-${Math.random().toString(16).slice(2, 6)}`;

// A cell's text: an input on screen (tinted when it is one of the file's yellow cells), plain text in print.
function Field({
  value,
  onChange,
  editable,
  yellow,
  placeholder,
  align = 'center',
  label,
}: {
  value: string;
  onChange?: (value: string) => void;
  editable: boolean;
  yellow?: boolean;
  placeholder?: string;
  align?: 'left' | 'center' | 'right';
  label: string;
}) {
  if (!editable || !onChange) return <span style={{ display: 'block', textAlign: align, whiteSpace: 'pre', overflow: 'hidden' }}>{value}</span>;
  return (
    <input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      aria-label={label}
      className="placeholder:text-[#b7b19a] focus:outline focus:outline-2 focus:outline-[#38a9bd]"
      // Over the whole cell (the cell is position: relative), so the yellow fills it as in the file.
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0, padding: '0 0.8mm', margin: 0, font: 'inherit', textAlign: align, background: yellow ? YELLOW : 'transparent', color: 'inherit', boxSizing: 'border-box' }}
    />
  );
}

const cell = (style: CSSProperties): CSSProperties => ({ position: 'relative', padding: 0, verticalAlign: 'middle', overflow: 'hidden', ...style });

// ---------------------------------------------------------------- 도어 발주서

// Column widths of 도어발주.xlsx B..F as printed (mm), row heights 37.15pt and 28.15pt.
const DOOR_COLUMNS = [23.2, 31.75, 16.8, 27.9, 26.4];
const DOOR_TITLE_ROW = '13.1mm';
const DOOR_ROW = '9.93mm';

export function DoorSheet({ form, editable, ordering, onChange }: { form: DoorForm; editable: boolean; ordering?: boolean; onChange?: (form: DoorForm) => void }) {
  const set = (patch: Partial<DoorForm>) => onChange?.({ ...form, ...patch });
  const slots = Math.max(2, form.pairs.length);
  // Typing into an empty slot makes the pairs up to it.
  const setPair = (index: number, patch: Partial<DoorPair>) => {
    const pairs = [...form.pairs];
    while (pairs.length <= index) pairs.push({ id: makePurchaseFormId(), frame: '', frameOption: '', sets: '', door: '', doorOption: '' });
    pairs[index] = { ...pairs[index], ...patch };
    set({ pairs });
  };
  const setRow = (index: number, patch: Partial<DoorRow>) => set({ rows: form.rows.map((row, at) => (at === index ? { ...row, ...patch } : row)) });
  const field = (value: string, change: ((value: string) => void) | undefined, label: string, options: { yellow?: boolean; placeholder?: string; align?: 'left' | 'center' } = {}) => (
    <Field value={value} onChange={change} editable={editable} yellow={options.yellow} placeholder={options.placeholder} align={options.align} label={label} />
  );
  const pairOrder = useRowOrder(form.pairs, PLAIN_ROW_RULES, ordering ? (pairs) => set({ pairs }) : undefined);
  const rowOrder = useRowOrder(form.rows, DOOR_ROW_RULES, ordering ? (rows) => set({ rows }) : undefined);
  const width = `${DOOR_COLUMNS.reduce((a, b) => a + b, 0)}mm`;

  return (
    // The outer line is the columns' while ordering, so the order buttons stand outside the sheet.
    <table style={{ borderCollapse: 'collapse', tableLayout: 'fixed', width: ordering ? `calc(${width} + ${EDIT_WIDTH})` : width, fontFamily: MALGUN, fontSize: '14pt', color: '#000', border: ordering ? undefined : MEDIUM }}>
      <colgroup style={ordering ? { border: MEDIUM } : undefined}>
        {DOOR_COLUMNS.map((width, index) => (
          <col key={index} style={{ width: `${width}mm` }} />
        ))}
      </colgroup>
      {ordering && (
        <colgroup>
          <col style={{ width: EDIT_WIDTH }} />
        </colgroup>
      )}
      <tbody>
        <tr style={{ height: DOOR_TITLE_ROW }}>
          <td colSpan={4} style={cell({ textAlign: 'center', fontSize: '18pt', fontWeight: 700, borderBottom: MEDIUM, whiteSpace: 'pre' })}>
            발  주  서
          </td>
          <td style={cell({ textAlign: 'center', verticalAlign: 'bottom', fontSize: '12pt', fontWeight: 700, borderBottom: MEDIUM, paddingBottom: '0.8mm' })}>위브디자인</td>
        </tr>
        <tr style={{ height: DOOR_ROW }}>
          <td style={cell({ borderRight: THIN, borderBottom: MEDIUM })} />
          <td style={cell({ textAlign: 'center', fontWeight: 700, border: THIN, borderBottom: MEDIUM })}>모델명</td>
          <td style={cell({ border: THIN, borderBottom: MEDIUM })}>{field(form.modelName, (modelName) => set({ modelName }), '모델명', { yellow: true, placeholder: 'TA-04' })}</td>
          <td style={cell({ textAlign: 'center', fontWeight: 700, border: THIN, borderBottom: MEDIUM })}>필름</td>
          <td style={cell({ borderLeft: THIN, borderBottom: MEDIUM })}>{field(form.film, (film) => set({ film }), '필름', { yellow: true, placeholder: '영림83' })}</td>
        </tr>
        {Array.from({ length: slots }, (_, index) => {
          const pair = form.pairs[index];
          const no = pair ? `${index + 1}. ` : '';
          return [
            <tr key={`frame-${index}`} {...(pair ? pairOrder.row(index, 'first') : {})} style={{ height: DOOR_ROW }}>
              <td style={cell({ borderRight: THIN, borderBottom: THIN, paddingLeft: '0.8mm', whiteSpace: 'nowrap' })}>{pair ? `${no}후램` : ''}</td>
              <td colSpan={2} style={cell({ border: THIN })}>{field(pair?.frame ?? '', (frame) => setPair(index, { frame }), `${index + 1}번 프레임 규격`, { yellow: true })}</td>
              <td style={cell({ border: THIN })}>{field(pair?.frameOption ?? '', (frameOption) => setPair(index, { frameOption }), `${index + 1}번 프레임 식무/식유`, { yellow: true })}</td>
              <td style={cell({ borderLeft: THIN, borderBottom: THIN })}>{field(pair?.sets ?? '', (sets) => setPair(index, { sets }), `${index + 1}번 세트 수량`, { yellow: true })}</td>
              {ordering && pair && (
                <td rowSpan={2} style={editCell}>
                  {pairOrder.controls(index, `${index + 1}번 후램·도어`)}
                </td>
              )}
            </tr>,
            <tr key={`door-${index}`} {...(pair ? pairOrder.row(index, 'last') : {})} style={{ height: DOOR_ROW }}>
              <td style={cell({ borderRight: THIN, borderBottom: MEDIUM, paddingLeft: '0.8mm', whiteSpace: 'nowrap' })}>{pair ? `${no}도어` : ''}</td>
              <td colSpan={2} style={cell({ border: THIN, borderBottom: MEDIUM })}>{field(pair?.door ?? '', (door) => setPair(index, { door }), `${index + 1}번 도어 규격`, { yellow: true })}</td>
              <td colSpan={2} style={cell({ borderLeft: THIN, borderBottom: MEDIUM, fontSize: '12pt' })}>
                {field(pair?.doorOption ?? '', (doorOption) => setPair(index, { doorOption }), `${index + 1}번 도어 타공`, { yellow: true })}
              </td>
            </tr>,
          ];
        })}
        {form.rows.map((row, index) => {
          // A medium line under the second row (걸레받이 in the file; not across a shared 수량 cell) and under the last.
          const lineBelow = (at: number) => ((at === 1 && !form.rows[2]?.shareQty) || at === form.rows.length - 1 ? MEDIUM : THIN);
          const bottom = lineBelow(index);
          let qtyRows = 1;
          while (form.rows[index + qtyRows]?.shareQty) qtyRows += 1;
          const name = row.label || `${index + 1}번째 줄`;
          return (
            <tr key={row.id} {...rowOrder.row(index)} style={{ height: DOOR_ROW }}>
              <td style={cell({ borderRight: THIN, borderBottom: bottom, paddingLeft: editable ? 0 : '0.8mm' })}>{field(row.label, (label) => setRow(index, { label }), `${index + 1}번째 줄 구분`, { align: 'left' })}</td>
              <td colSpan={2} style={cell({ border: THIN, borderBottom: bottom })}>{field(row.spec, (spec) => setRow(index, { spec }), `${name} 규격`)}</td>
              <td style={cell({ border: THIN, borderBottom: bottom })}>{field(row.option, (option) => setRow(index, { option }), `${name} 옵션`)}</td>
              {!row.shareQty && (
                <td rowSpan={qtyRows} style={cell({ borderLeft: THIN, borderBottom: lineBelow(index + qtyRows - 1) })}>
                  {field(row.qty, (qty) => setRow(index, { qty }), `${name} 수량`, { yellow: qtyRows === 1, placeholder: row.label === '평판' ? '9개' : row.label === '걸레받이' ? '18개' : undefined })}
                </td>
              )}
              {ordering && <td style={editCell}>{rowOrder.controls(index, name)}</td>}
            </tr>
          );
        })}
        <tr style={{ height: DOOR_ROW }}>
          <td rowSpan={2} style={cell({ textAlign: 'center', borderRight: THIN })}>
            기타
          </td>
          <td colSpan={4} style={cell({ borderBottom: THIN, fontSize: '12pt' })}>
            {field(form.note, (note) => set({ note }), '기타', { yellow: true, align: 'left', placeholder: '실린더타공하부 900 / 키홈 / 양면엣지 / 가스켓' })}
          </td>
        </tr>
        <tr style={{ height: DOOR_ROW }}>
          {form.noteCells.map((value, index) => (
            <td key={index} style={cell({ borderLeft: index ? THIN : 0, fontSize: '12pt' })}>
              {field(value, (next) => set({ noteCells: form.noteCells.map((item, at) => (at === index ? next : item)) }), `기타 ${index + 1}번째 칸`)}
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}

const calcInputClass = 'min-w-0 rounded-md border border-[#d5dde2] bg-white px-2 py-1.5 text-sm outline-none focus:border-[#38a9bd]';

// The right half of 도어발주.xlsx: 두께·폭·높이, 식무/식유, 바닥, 타공, SET, the size after the conditions, and the macro
// buttons — [적용하기] writes pair No., [프레임 삭제] takes it out.
export function DoorCalculator({ form, onChange }: { form: DoorForm; onChange: (form: DoorForm) => void }) {
  const [no, setNo] = useState('');
  const calc = form.calc;
  const result = doorCalcResult(calc);
  const nextNo = form.pairs.length + 1;
  const target = Math.max(1, Math.floor(Number(no) || nextNo));
  const setCalc = (patch: Partial<DoorCalc>) => onChange({ ...form, calc: { ...calc, ...patch } });
  const setSill = (sill: DoorSill) => setCalc({ sill, floor: doorFloorOptions(sill)[0] });
  const apply = () => {
    onChange({ ...form, pairs: applyDoorCalc(form.pairs, calc, target, makePurchaseFormId) });
    setNo('');
  };
  const remove = () => {
    const index = Math.min(target, form.pairs.length) - 1;
    if (index < 0) return;
    onChange({ ...form, pairs: form.pairs.filter((_, at) => at !== index) });
    setNo('');
  };
  const sizeField = (key: 'thickness' | 'width' | 'height', label: string, placeholder: string) => (
    <label className="grid gap-1">
      <span className="text-xs font-semibold text-[#60717d]">{label}</span>
      <input value={calc[key]} placeholder={placeholder} aria-label={label} onChange={(event) => setCalc({ [key]: event.target.value.replace(/[^\d.]/g, '') })} className={calcInputClass} />
    </label>
  );

  return (
    <div className="grid content-start gap-3 rounded-lg border border-[#d5dde2] bg-[#f7fafb] p-3 text-sm">
      <div>
        <h3 className="font-semibold">도어 사이즈 계산</h3>
        <p className="mt-1 text-xs leading-5 text-[#60717d]">실측한 프레임 사이즈와 조건을 넣고 [적용하기]를 누르면 발주서에 후램·도어 줄이 들어갑니다.</p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {sizeField('thickness', '두께', '155')}
        {sizeField('width', '폭', '665')}
        {sizeField('height', '높이', '2100')}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1">
          <span className="text-xs font-semibold text-[#60717d]">문턱</span>
          <select value={calc.sill} onChange={(event) => setSill(event.target.value as DoorSill)} aria-label="식무/식유" className={calcInputClass}>
            <option value="식무">식무</option>
            <option value="식유">식유</option>
          </select>
        </label>
        <label className="grid gap-1">
          <span className="text-xs font-semibold text-[#60717d]">바닥</span>
          <select value={calc.floor} onChange={(event) => setCalc({ floor: event.target.value })} aria-label="바닥" className={calcInputClass}>
            {doorFloorOptions(calc.sill).map((floor) => (
              <option key={floor} value={floor}>
                {floor}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          <span className="text-xs font-semibold text-[#60717d]">타공</span>
          <input value={calc.hole} onChange={(event) => setCalc({ hole: event.target.value })} aria-label="타공" className={calcInputClass} />
        </label>
        <label className="grid gap-1">
          <span className="text-xs font-semibold text-[#60717d]">세트 수량</span>
          <input value={calc.sets} onChange={(event) => setCalc({ sets: event.target.value })} placeholder="2SET" aria-label="세트 수량" className={calcInputClass} />
        </label>
      </div>
      <div className="rounded-md border border-[#cde8d6] bg-[#f0fbf4] p-3">
        <p className="text-xs font-semibold text-[#2f7d45]">조건 적용 후</p>
        {result ? (
          <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
            <dt className="text-[#60717d]">프레임</dt>
            <dd className="font-semibold">
              {result.frame} · {calc.sill} · {calc.sets || '-'}
            </dd>
            <dt className="text-[#60717d]">도어</dt>
            <dd className="font-semibold">
              {result.door} · {calc.hole || '-'}
            </dd>
          </dl>
        ) : (
          <p className="mt-1 text-[#8a979f]">두께·폭·높이를 넣으면 계산됩니다.</p>
        )}
        <p className="mt-1 text-[11px] text-[#8a979f]">도어 = (폭 − 67) × (높이 + 바닥)</p>
      </div>
      <div className="flex items-end gap-2">
        <label className="grid w-20 gap-1">
          <span className="text-xs font-semibold text-[#60717d]">No.</span>
          <input value={no} placeholder={String(nextNo)} onChange={(event) => setNo(event.target.value.replace(/\D/g, ''))} aria-label="No." className={calcInputClass} />
        </label>
        <button type="button" disabled={!result} onClick={apply} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[#171512] px-3 py-2 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">
          <Plus size={15} />
          적용하기
        </button>
        <button type="button" disabled={!form.pairs.length} onClick={remove} className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-3 py-2 font-semibold text-red-600 disabled:cursor-not-allowed disabled:opacity-40">
          <Trash2 size={14} />
          프레임 삭제
        </button>
      </div>
      <p className="text-xs text-[#8a979f]">
        No.를 비우면 {nextNo}번으로 새로 들어가고, 있는 번호를 쓰면 그 줄을 바꿉니다. 프레임 삭제는 {Math.min(target, form.pairs.length) || '-'}번을 지웁니다.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- 마감 리스트

// 마감재.xlsx A..I in Excel pixels: 분류, 구분 (B:C room, D:E 벽체/천정), 칼라, 모델명, 업체, 발주; 186mm wide in print.
const FINISH_PX = { group: 107, room: 93, part: 85, color: 90, model: 119, vendor: 121, order: 91 };
const FINISH_TOTAL_PX = Object.values(FINISH_PX).reduce((a, b) => a + b, 0);
const finishWidth = (px: number) => `${((px / FINISH_TOTAL_PX) * 186).toFixed(2)}mm`;

// The sample values of the file, shown faintly in the empty cells on screen.
const FINISH_SAMPLES: Record<string, Partial<Record<'color' | 'model' | 'vendor', string>>> = {
  몰딩: { model: '마이너스몰딩', vendor: '대산' },
  걸레받이: { model: '4전', vendor: '대산' },
  탄성코트: { color: '크림실버' },
  현관문: { color: '3700', vendor: '삼성필름' },
  '거실/주방': { color: '4000K', model: '3인치다운라이트' },
  방등: { color: '4000K', model: '사각엣지등' },
  식탁등: { color: '4000K' },
  커튼박스: { model: 'T3' },
};

export function FinishSheet({ rows, editable, ordering, onChange }: { rows: FinishRow[]; editable: boolean; ordering?: boolean; onChange?: (rows: FinishRow[]) => void }) {
  const spans = finishSpans(rows);
  // The file's 23.1pt rows, shorter when rows are added so the list stays on one page (with the heading, 250mm).
  const bodyHeight = Math.min(8.15, 235 / Math.max(1, rows.length));
  const setRow = (id: string, patch: Partial<FinishRow>) => onChange?.(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  // A room name is on both of its rows.
  const setRoom = (index: number, item: string) => {
    const ids = new Set([rows[index].id, rows[index + 1]?.part === '천정' ? rows[index + 1].id : '']);
    onChange?.(rows.map((row) => (ids.has(row.id) ? { ...row, item } : row)));
  };
  const lastOfGroup = (index: number) => rows[index + 1]?.group !== rows[index].group;
  const order = useRowOrder(rows, FINISH_ROW_RULES, ordering ? onChange : undefined);

  return (
    <table style={{ borderCollapse: 'collapse', tableLayout: 'fixed', width: editable ? `calc(186mm + ${EDIT_WIDTH})` : '186mm', fontFamily: MALGUN, fontSize: '11pt', lineHeight: 1.15, color: '#000' }}>
      <colgroup>
        {Object.values(FINISH_PX).map((px, index) => (
          <col key={index} style={{ width: finishWidth(px) }} />
        ))}
        {editable && <col style={{ width: EDIT_WIDTH }} />}
      </colgroup>
      <thead>
        <tr style={{ height: '8.9mm' }}>
          <th colSpan={7} style={cell({ fontSize: '18pt', fontWeight: 400, textAlign: 'center', borderBottom: THIN })}>
            마감 리스트
          </th>
          {editable && <th />}
        </tr>
        <tr style={{ height: '5.8mm', background: '#bfbfbf', fontSize: '12pt' }}>
          {['분 류', '구 분', '칼라', '모   델   명', '업체', '발주'].map((label, index) => (
            <th key={label} colSpan={index === 1 ? 2 : 1} style={cell({ border: THIN, fontWeight: 700, textAlign: 'center', whiteSpace: 'pre' })}>
              {label}
            </th>
          ))}
          {editable && <th style={{ background: 'white' }} />}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => {
          const span = spans[index];
          const startsGroup = span.group > 0;
          const line = startsGroup ? THIN : HAIR;
          const sample = FINISH_SAMPLES[row.item] ?? {};
          const vertical = FINISH_VERTICAL_GROUPS.includes(row.group);
          const valueCell = (key: 'color' | 'model' | 'vendor' | 'order', label: string) => (
            <td style={cell({ borderLeft: THIN, borderRight: THIN, borderTop: line, borderBottom: lastOfGroup(index) ? THIN : HAIR })}>
              <Field value={row[key]} onChange={(value) => setRow(row.id, { [key]: value })} editable={editable} yellow placeholder={key === 'order' ? undefined : sample[key]} label={`${row.item || row.group} ${label}`} />
            </td>
          );
          return (
            <tr key={row.id} {...order.row(index)} style={{ height: `${bodyHeight}mm` }}>
              {startsGroup && (
                <td rowSpan={span.group} style={cell({ border: THIN, fontWeight: 700, textAlign: 'center', whiteSpace: 'pre', ...(vertical ? { writingMode: 'vertical-rl', textOrientation: 'upright', letterSpacing: '0.1em' } : {}) })}>
                  {vertical ? <span style={{ display: 'inline-block', margin: '0 auto' }}>{row.group}</span> : row.group}
                </td>
              )}
              {row.part ? (
                <>
                  {span.item > 0 && (
                    <td rowSpan={span.item} style={cell({ border: THIN, borderTop: line })}>
                      <Field value={row.item} onChange={(item) => setRoom(index, item)} editable={editable} yellow label={`${row.group} 방 이름`} placeholder="방 이름" />
                    </td>
                  )}
                  <td style={cell({ border: THIN, borderTop: span.item > 0 ? line : HAIR, borderBottom: row.part === '벽체' ? HAIR : THIN, textAlign: 'center' })}>{row.part}</td>
                </>
              ) : (
                <td colSpan={2} style={cell({ borderLeft: THIN, borderRight: THIN, borderTop: line, borderBottom: lastOfGroup(index) ? THIN : HAIR, fontSize: row.group === '현관중문' ? '12pt' : undefined })}>
                  <Field value={row.item} onChange={(item) => setRow(row.id, { item })} editable={editable} yellow={row.group === '현관중문' && startsGroup} label={`${row.group} 구분`} placeholder="구분" />
                </td>
              )}
              {valueCell('color', '칼라')}
              {valueCell('model', '모델명')}
              {valueCell('vendor', '업체')}
              {valueCell('order', '발주')}
              {editable && (
                <td style={editCell}>
                  {ordering ? (
                    // A room's 천정 moves with its 벽체, whose buttons move both.
                    span.item > 0 && order.controls(index, row.item || row.group)
                  ) : (
                    <RowButtons
                      onRemove={() => onChange?.(finishRemoveRow(rows, row.id))}
                      removeLabel={`${row.item || row.group} 줄 삭제`}
                      onAdd={lastOfGroup(index) ? () => onChange?.(finishAddRow(rows, row.group, makePurchaseFormId)) : undefined}
                      addLabel={`${row.group}에 줄 추가`}
                    />
                  )}
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function RowButtons({ onRemove, removeLabel, onAdd, addLabel }: { onRemove: () => void; removeLabel: string; onAdd?: () => void; addLabel: string }) {
  return (
    <span className="inline-flex gap-1 align-middle">
      <button type="button" onClick={onRemove} title={removeLabel} aria-label={removeLabel} className="rounded border border-[#d5dde2] bg-white p-0.5 text-[#8a979f] hover:border-red-300 hover:text-red-600">
        <X size={13} />
      </button>
      {onAdd && (
        <button type="button" onClick={onAdd} title={addLabel} aria-label={addLabel} className="rounded border border-[#d5dde2] bg-white p-0.5 text-[#1d6d7b] hover:border-[#38a9bd]">
          <Plus size={13} />
        </button>
      )}
    </span>
  );
}

// ---------------------------------------------------------------- 욕실 설비 발주서

// 욕실발주서.xlsx A..E (Excel pixels): 구분, 소구분, 종류, 수량, 단위; 166mm wide, centred on the page.
const BATH_PX = [129, 142, 188, 97, 72];
const BATH_WIDTH_MM = 166;
const bathWidth = (px: number) => `${((px / BATH_PX.reduce((a, b) => a + b, 0)) * BATH_WIDTH_MM).toFixed(2)}mm`;

const BATH_SAMPLES: Record<string, string> = {
  '거실 화장실/벽타일': 'EPIC6602 PEE',
  '거실 화장실/바닥타일': 'EPIC6602 PEE',
  '거실 화장실/세면기': 'PL 1062',
  '거실 화장실/양변기': 'KCC',
  '거실 화장실/욕실장/거울': '1200*600',
  '거실 화장실/샤워수전': 'E7-1005NB',
  '거실 화장실/세면수전': 'E7-1001NB',
  '안방 화장실/벽타일': 'OZ177',
  '안방 화장실/바닥타일': 'IK177',
  '안방 화장실/세면기': '대림 VELO',
  '안방 화장실/양변기': 'DT1218U',
  '안방 화장실/수건장 /거울': '1200*7009(콘센트)',
  '안방 화장실/세면수전': 'R3-1001NBM',
  '안방 화장실/샤워수전': 'SW-L001SS',
  '주방타일/벽': '6660 PEO',
  '현관타일/바닥타일': 'AKVA 아이보리',
  '베란다/거실앞베란다': 'AKVA 아이보리',
  '베란다/안방앞베란다': '필세니자',
  '베란다/다용도실': '필세니자',
  '부자재/매지시멘트': '아덱스',
  '부자재/코너비트': '알류미늄L',
  '부자재/수건/휴지걸이': 'IC02AMA/IC02BMA',
  '부자재/슬라이드바': '베니스 N606',
  '부자재/샴푸선반': '니켈/메트',
  '부자재/씽크수전': 'G7-4WAY',
};

export function BathSheet({
  form,
  editable,
  ordering,
  onChange,
  siteName,
  deliveryDate,
}: {
  form: BathForm;
  editable: boolean;
  ordering?: boolean;
  onChange?: (form: BathForm) => void;
  siteName: string;
  deliveryDate: string;
}) {
  const rows = form.rows;
  const spans = bathSpans(rows);
  const bodyHeight = Math.min(7.36, (262 - 28.8) / Math.max(1, rows.length));
  const setRows = (next: BathRow[]) => onChange?.({ ...form, rows: next });
  const setRow = (id: string, patch: Partial<BathRow>) => setRows(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  // A 소구분 over several rows (시멘트) is one name.
  const setItem = (index: number, item: string) => {
    const span = spans[index].item;
    const ids = new Set(rows.slice(index, index + Math.max(1, span)).map((row) => row.id));
    setRows(rows.map((row) => (ids.has(row.id) ? { ...row, item } : row)));
  };
  const lastOfGroup = (index: number) => rows[index + 1]?.group !== rows[index].group;
  const order = useRowOrder(rows, BATH_ROW_RULES, ordering ? setRows : undefined);
  const siteLine = form.siteLine ?? siteName;
  const arrival = bathArrivalText(form.arrival, deliveryDate);

  return (
    <table style={{ borderCollapse: 'collapse', tableLayout: 'fixed', width: editable ? `calc(${BATH_WIDTH_MM}mm + ${EDIT_WIDTH})` : `${BATH_WIDTH_MM}mm`, fontFamily: GULIM, fontSize: '12pt', color: '#000', margin: '0 auto' }}>
      <colgroup>
        {BATH_PX.map((px, index) => (
          <col key={index} style={{ width: bathWidth(px) }} />
        ))}
        {editable && <col style={{ width: EDIT_WIDTH }} />}
      </colgroup>
      <thead>
        <tr style={{ height: '11.4mm' }}>
          <th colSpan={5} style={cell({ fontSize: '14pt', fontWeight: 700, textAlign: 'center', whiteSpace: 'pre' })}>
            욕실 설비 발주서     (위브디자인)
          </th>
          {editable && <th />}
        </tr>
        <tr style={{ height: '10.05mm', fontWeight: 700 }}>
          <th colSpan={2} style={cell({ textAlign: 'center' })}>
            <Field value={siteLine} onChange={(value) => onChange?.({ ...form, siteLine: value === siteName ? null : value })} editable={editable} yellow label="현장" />
          </th>
          <th colSpan={3} style={cell({ fontSize: '11pt', textAlign: 'right' })}>
            <Field value={arrival} onChange={(value) => onChange?.({ ...form, arrival: value })} editable={editable} yellow align="right" label="입고" placeholder="입고 12월 16일 오후" />
          </th>
          {editable && <th />}
        </tr>
        <tr style={{ height: '7.36mm' }}>
          {['구   분', '종   류', '수  량', '단 위 '].map((label, index) => (
            <th key={label} colSpan={index === 0 ? 2 : 1} style={cell({ border: THIN, fontWeight: 700, textAlign: 'center', whiteSpace: 'pre' })}>
              {label}
            </th>
          ))}
          {editable && <th />}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => {
          const span = spans[index];
          const line = span.group > 0 ? THIN : HAIR;
          const bottom = lastOfGroup(index) ? THIN : HAIR;
          return (
            <tr key={row.id} {...order.row(index)} style={{ height: `${bodyHeight}mm` }}>
              {span.group > 0 && (
                <td rowSpan={span.group} style={cell({ border: THIN, fontSize: '11pt', fontWeight: 700, textAlign: 'center' })}>
                  {row.group}
                </td>
              )}
              {span.item > 0 && (
                <td rowSpan={span.item} style={cell({ border: THIN, borderTop: line, borderBottom: index + span.item - 1 === rows.length - 1 || lastOfGroup(index + span.item - 1) ? THIN : HAIR })}>
                  <Field value={row.item} onChange={(item) => setItem(index, item)} editable={editable} label={`${row.group} 소구분`} placeholder="구분" />
                </td>
              )}
              <td style={cell({ border: THIN, borderTop: line, borderBottom: bottom })}>
                <Field value={row.kind} onChange={(kind) => setRow(row.id, { kind })} editable={editable} yellow={!row.fixedKind} label={`${row.group} ${row.item} 종류`} placeholder={BATH_SAMPLES[`${row.group}/${row.item}`]} />
              </td>
              {span.qty > 0 && (
                <td rowSpan={span.qty} style={cell({ border: THIN, borderTop: line, borderBottom: lastOfGroup(index + span.qty - 1) ? THIN : HAIR })}>
                  <Field value={row.qty} onChange={(qty) => setRow(row.id, { qty })} editable={editable} yellow label={`${row.group} ${row.item} 수량`} />
                </td>
              )}
              <td style={cell({ border: THIN, borderTop: line, borderBottom: bottom, fontSize: '11pt' })}>
                <Field value={row.unit} onChange={(unit) => setRow(row.id, { unit })} editable={editable} label={`${row.group} ${row.item} 단위`} />
              </td>
              {editable && (
                <td style={editCell}>
                  {ordering ? (
                    order.controls(index, row.kind || row.item || row.group)
                  ) : (
                    <RowButtons
                      onRemove={() => setRows(bathRemoveRow(rows, row.id))}
                      removeLabel={`${row.group} ${row.item || ''} 줄 삭제`}
                      onAdd={lastOfGroup(index) ? () => setRows(bathAddRow(rows, row.group, makePurchaseFormId)) : undefined}
                      addLabel={`${row.group}에 줄 추가`}
                    />
                  )}
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// ---------------------------------------------------------------- screen and print

type FormOrder = { formKind?: PurchaseFormKind; form?: PurchaseFormData | null; deliveryDate?: string };

// The 발주서 tab: the form with its yellow cells as inputs (the 도어 calculator beside it). ordering: 순서 변경 is on.
export function PurchaseFormEditor({ order, siteName, ordering, onChange }: { order: FormOrder; siteName: string; ordering: boolean; onChange: (form: PurchaseFormData) => void }) {
  if (!order.formKind || !order.form) return null;
  let sheet: ReactNode;
  if (order.formKind === 'door') {
    const form = order.form as DoorForm;
    return (
      <div className="mt-4 grid gap-4 2xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 overflow-x-auto rounded-lg border border-[#d5dde2] bg-white p-4">
          <DoorSheet form={form} editable ordering={ordering} onChange={onChange} />
          <EditorHint />
        </div>
        <DoorCalculator form={form} onChange={onChange} />
      </div>
    );
  }
  if (order.formKind === 'finish') {
    const form = order.form as { rows: FinishRow[] };
    sheet = <FinishSheet rows={form.rows} editable ordering={ordering} onChange={(rows) => onChange({ rows })} />;
  } else {
    sheet = <BathSheet form={order.form as BathForm} editable ordering={ordering} onChange={onChange} siteName={siteName} deliveryDate={order.deliveryDate || ''} />;
  }
  return (
    <div className="mt-4 min-w-0 overflow-x-auto rounded-lg border border-[#d5dde2] bg-white p-4">
      {sheet}
      <EditorHint rows />
    </div>
  );
}

function EditorHint({ rows }: { rows?: boolean }) {
  return (
    <p className="mt-3 text-xs leading-5 text-[#8a979f]">
      노란 칸이 현장마다 채우는 곳입니다(노란색은 인쇄되지 않아요).{rows ? ' 오른쪽 ×로 줄을 지우고, 구분의 마지막 줄 옆 +로 줄을 더합니다.' : ''}
    </p>
  );
}

const printStyle = `
  .purchase-form-page { background: white; color: #000; }
  @media print {
    #estimate-print > section.purchase-form-page {
      width: 186mm !important;
      height: auto !important;
      min-height: 0 !important;
      padding: 0 !important;
      border: 0 !important;
      box-shadow: none !important;
      break-inside: avoid;
    }
    #estimate-print.batch-print > section.purchase-form-page { height: 270mm !important; }
    /* 도어발주.xlsx prints from its 1-inch margins past an empty column A: 44.4mm in and 31.7mm down the page. */
    #estimate-print > section.purchase-form-door { padding: 21.7mm 0 0 32.4mm !important; }
    /* 욕실발주서.xlsx is centred on the page both ways. */
    #estimate-print > section.purchase-form-bath { height: 270mm !important; display: flex !important; flex-direction: column; justify-content: center; }
  }
`;

// 서류 출력 and 여러 서류 선택 출력: the form as printed, one A4 portrait page.
export function PurchaseFormPrintPage({ order, siteName }: { order: FormOrder; siteName: string }) {
  if (!order.formKind || !order.form) return null;
  const kind = order.formKind;
  return (
    <section className={`print-portrait purchase-form-page purchase-form-${kind} bg-white p-6 shadow-sm print:p-0 print:shadow-none`}>
      <style>{printStyle}</style>
      {kind === 'door' && <DoorSheet form={order.form as DoorForm} editable={false} />}
      {kind === 'finish' && (
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <FinishSheet rows={(order.form as { rows: FinishRow[] }).rows} editable={false} />
        </div>
      )}
      {kind === 'bath' && (
        <div>
          <BathSheet form={order.form as BathForm} editable={false} siteName={siteName} deliveryDate={order.deliveryDate || ''} />
          <p style={{ width: `${BATH_WIDTH_MM}mm`, margin: '3mm auto 0', textAlign: 'right', fontFamily: GULIM, fontSize: '10pt' }}>위브디자인</p>
        </div>
      )}
    </section>
  );
}
