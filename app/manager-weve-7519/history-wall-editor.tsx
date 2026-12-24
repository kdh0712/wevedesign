'use client';

// 홈페이지 관리 > 연혁: the homepage's 연혁 벽 drawn as it will look, where each year's block is dragged into place
// (left/right on the line, above/below it, line length) and the chosen year's text and photo are edited beside it.
// Saved with the other homepage settings by [홈페이지 설정 저장].

import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Loader2, Plus, Trash2, Wand2, X } from 'lucide-react';
import { HistoryWall } from '../lib/history-wall';
import {
  HISTORY_LEN_MAX,
  HISTORY_LEN_MIN,
  HISTORY_MAX_ITEMS,
  HISTORY_X_MAX,
  historyFromProjects,
  historyInReadingOrder,
  historyLatestYear,
  layoutHistoryItems,
  newHistoryItem,
  type HistoryItem,
} from '../lib/history-wall-rules';

export type HistoryDraft = {
  historyTitle: string;
  historyBody: string;
  historyStartYear: string;
  historyStartText: string;
  historyEndYear: string;
  historyEndText: string;
  historyItems: HistoryItem[];
};

const DEFAULT_START_TEXT = '의왕·안양에서\n위브디자인 시작';
const DEFAULT_END_TEXT = '지금도 현장에서';

export function HistoryWallEditor({
  draft,
  companyStartYear,
  projects,
  onChange,
  onUploadPhoto,
}: {
  draft: HistoryDraft;
  companyStartYear: string;
  projects: Array<{ title?: string; year?: string }>;
  onChange: (patch: Partial<HistoryDraft>) => void;
  /** Uploads a photo and returns its address, or '' when it failed (the manager shows the error). */
  onUploadPhoto: (file: File) => Promise<string>;
}) {
  const items = draft.historyItems;
  const [selectedKey, setSelectedKey] = useState(items[0]?.key || '');
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const selected = items.find((item) => item.key === selectedKey);
  const startYear = draft.historyStartYear || companyStartYear || '2006';
  const endYear = draft.historyEndYear || historyLatestYear(items, String(new Date().getFullYear()));

  const setItems = (next: HistoryItem[]) => onChange({ historyItems: next });
  const updateItem = (key: string, patch: Partial<HistoryItem>) => setItems(items.map((item) => (item.key === key ? { ...item, ...patch } : item)));

  const addItem = () => {
    if (items.length >= HISTORY_MAX_ITEMS) return;
    const item = newHistoryItem(items, `history-${Date.now().toString(36)}`);
    setItems([...items, item]);
    setSelectedKey(item.key);
  };

  const fillFromProjects = () => {
    const next = historyFromProjects(projects);
    if (next.length === 0) {
      window.alert('시공 사례에 연도가 적힌 현장이 없습니다. 시공 사례 탭에서 연도를 먼저 넣어 주세요.');
      return;
    }
    if (items.length > 0 && !window.confirm(`지금 연혁 ${items.length}개를 지우고 시공 사례의 연도별 현장 ${next.length}개로 새로 채울까요?`)) return;
    setItems(next);
    setSelectedKey(next[0].key);
  };

  const tidy = () => {
    if (items.length === 0) return;
    setItems(layoutHistoryItems(historyInReadingOrder(items).map(({ key, year, sites, photo }) => ({ key, year, sites, photo }))));
  };

  const removeSelected = () => {
    if (!selected) return;
    if (!window.confirm(`${selected.year || '이'} 연도를 연혁에서 뺄까요?`)) return;
    const rest = items.filter((item) => item.key !== selected.key);
    setItems(rest);
    setSelectedKey(rest[0]?.key || '');
  };

  const uploadPhoto = async (file?: File) => {
    if (!file || !selected) return;
    setUploading(true);
    try {
      const url = await onUploadPhoto(file);
      if (url) updateItem(selected.key, { photo: url });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const field = 'rounded-md border border-[#d5dde2] bg-white px-3 py-2 font-normal outline-none focus:border-[#38a9bd]';
  const toolButton =
    'inline-flex items-center gap-1.5 rounded-md border border-[#d5dde2] bg-white px-3 py-2 text-sm font-semibold text-[#2f3b43] transition hover:bg-[#edf2f5] disabled:opacity-50';

  return (
    <section className="grid gap-4 rounded-lg border border-[#d5dde2] bg-[#f7fafb] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">연혁 벽</h3>
          <p className="mt-1 text-sm leading-6 text-[#60717d]">
            홈페이지 ABOUT WEVE 아래에 나오는 연혁입니다. 연도를 하나 이상 적고 [홈페이지 설정 저장]을 누르면 홈페이지에 보입니다.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={addItem} disabled={items.length >= HISTORY_MAX_ITEMS} className={toolButton}>
            <Plus size={16} />
            연도 추가
          </button>
          <button type="button" onClick={fillFromProjects} className={toolButton}>
            <Wand2 size={16} />
            시공 사례에서 불러오기
          </button>
          <button type="button" onClick={tidy} disabled={items.length === 0} className={toolButton}>
            자리 자동 정리
          </button>
        </div>
      </div>

      <div className="grid gap-2 text-xs leading-5 text-[#60717d] md:grid-cols-3">
        <p className="rounded-md bg-white px-3 py-2">1. 연도 블록을 마우스로 끌어 옮깁니다. 선 위·아래와 세로선 길이도 함께 바뀝니다.</p>
        <p className="rounded-md bg-white px-3 py-2">2. 블록을 누르면 아래 칸에서 연도 · 현장명 · 사진을 고칩니다.</p>
        <p className="rounded-md bg-white px-3 py-2">3. 왼쪽부터 오른쪽 순서가 태블릿과 휴대폰에서는 위에서 아래 순서가 됩니다.</p>
      </div>

      <div className="rounded-lg border border-[#d5dde2] bg-[#f7f4ee] p-5">
        {items.length === 0 ? (
          <div className="grid min-h-[220px] place-items-center text-center text-sm leading-7 text-[#60717d]">
            <p>
              아직 연혁이 없습니다.
              <br />
              [시공 사례에서 불러오기]로 연도별 현장을 한 번에 채우거나, [연도 추가]로 하나씩 만드세요.
            </p>
          </div>
        ) : (
          <HistoryWall
            items={items}
            startYear={startYear}
            startText={draft.historyStartText || DEFAULT_START_TEXT}
            endYear={endYear}
            endText={draft.historyEndText || DEFAULT_END_TEXT}
            editor={{ selectedKey, onSelect: setSelectedKey, onMove: updateItem }}
          />
        )}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid content-start gap-4">
          <div className="rounded-lg border border-[#d5dde2] bg-white p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h4 className="font-semibold">{selected ? `고르는 연도: ${selected.year || '(연도 없음)'}` : '벽에서 연도 블록을 누르세요'}</h4>
              {selected && (
                <button type="button" onClick={removeSelected} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-semibold text-[#b4532f] hover:bg-[#fbe9df]">
                  <Trash2 size={15} />
                  이 연도 빼기
                </button>
              )}
            </div>
            {selected ? (
              <div className="grid gap-3 md:grid-cols-[160px_minmax(0,1fr)]">
                <label className="grid content-start gap-1 text-sm font-semibold text-[#4d5d66]">
                  연도
                  <input value={selected.year} maxLength={12} placeholder="예: 2012" onChange={(event) => updateItem(selected.key, { year: event.target.value })} className={field} />
                </label>
                <label className="grid gap-1 text-sm font-semibold text-[#4d5d66]">
                  현장명 (한 줄에 한 현장)
                  <textarea
                    value={selected.sites.join('\n')}
                    rows={Math.min(8, Math.max(3, selected.sites.length + 1))}
                    placeholder={'예:\n제주 단독 주택\n목조주택'}
                    onChange={(event) => updateItem(selected.key, { sites: event.target.value.split('\n') })}
                    className={field}
                  />
                </label>
                <div className="grid content-start gap-1 text-sm font-semibold text-[#4d5d66]">
                  선 위치
                  <div className="flex gap-2">
                    {(['up', 'down'] as const).map((side) => (
                      <button
                        key={side}
                        type="button"
                        onClick={() => updateItem(selected.key, { side })}
                        className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md border px-3 py-2 text-sm ${
                          selected.side === side ? 'border-[#171512] bg-[#171512] text-white' : 'border-[#d5dde2] bg-white text-[#2f3b43]'
                        }`}
                      >
                        {side === 'up' ? <ArrowUp size={15} /> : <ArrowDown size={15} />}
                        {side === 'up' ? '위' : '아래'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <label className="grid gap-1 text-sm font-semibold text-[#4d5d66]">
                    가로 위치 ({Math.round(selected.x)}%)
                    <input type="range" min={0} max={HISTORY_X_MAX} step={0.5} value={selected.x} onChange={(event) => updateItem(selected.key, { x: Number(event.target.value) })} />
                  </label>
                  <label className="grid gap-1 text-sm font-semibold text-[#4d5d66]">
                    세로선 길이 ({selected.len}px)
                    <input type="range" min={HISTORY_LEN_MIN} max={HISTORY_LEN_MAX} step={2} value={selected.len} onChange={(event) => updateItem(selected.key, { len: Number(event.target.value) })} />
                  </label>
                </div>
                <div className="grid gap-1 text-sm font-semibold text-[#4d5d66] md:col-span-2">
                  사진 (선택)
                  <div className="flex flex-wrap items-center gap-3">
                    {selected.photo ? (
                      <img src={selected.photo} alt="" className="h-16 w-24 rounded-md border border-[#d5dde2] object-cover" />
                    ) : (
                      <span className="text-sm font-normal text-[#60717d]">사진이 없으면 글만 나옵니다.</span>
                    )}
                    <label className={`${toolButton} cursor-pointer`}>
                      {uploading ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />}
                      {selected.photo ? '사진 바꾸기' : '사진 올리기'}
                      <input ref={fileRef} type="file" accept="image/*" className="sr-only" disabled={uploading} onChange={(event) => void uploadPhoto(event.target.files?.[0])} />
                    </label>
                    {selected.photo && (
                      <button type="button" onClick={() => updateItem(selected.key, { photo: '' })} className={toolButton}>
                        <X size={16} />
                        사진 빼기
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-sm text-[#60717d]">벽 위의 연도 블록을 누르면 여기서 연도와 현장명을 고칠 수 있습니다.</p>
            )}
          </div>

          <div className="rounded-lg border border-[#d5dde2] bg-white p-4">
            <h4 className="mb-3 font-semibold">제목과 양 끝 문구</h4>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="grid gap-1 text-sm font-semibold text-[#4d5d66]">
                큰 제목
                <input value={draft.historyTitle} placeholder="위브디자인 연혁" onChange={(event) => onChange({ historyTitle: event.target.value })} className={field} />
              </label>
              <label className="grid gap-1 text-sm font-semibold text-[#4d5d66]">
                설명
                <input
                  value={draft.historyBody}
                  placeholder={`${startYear}년부터 지금까지, 해마다 시공한 현장을 한 줄 위에 놓았습니다.`}
                  onChange={(event) => onChange({ historyBody: event.target.value })}
                  className={field}
                />
              </label>
              <label className="grid gap-1 text-sm font-semibold text-[#4d5d66]">
                왼쪽 끝 큰 연도
                <input value={draft.historyStartYear} placeholder={companyStartYear || '2006'} onChange={(event) => onChange({ historyStartYear: event.target.value })} className={field} />
              </label>
              <label className="grid gap-1 text-sm font-semibold text-[#4d5d66]">
                왼쪽 끝 문구
                <textarea value={draft.historyStartText} rows={2} placeholder={DEFAULT_START_TEXT} onChange={(event) => onChange({ historyStartText: event.target.value })} className={field} />
              </label>
              <label className="grid gap-1 text-sm font-semibold text-[#4d5d66]">
                오른쪽 끝 큰 연도
                <input value={draft.historyEndYear} placeholder={`비우면 마지막 연도(${historyLatestYear(items, String(new Date().getFullYear()))})`} onChange={(event) => onChange({ historyEndYear: event.target.value })} className={field} />
              </label>
              <label className="grid gap-1 text-sm font-semibold text-[#4d5d66]">
                오른쪽 끝 문구
                <textarea value={draft.historyEndText} rows={2} placeholder={DEFAULT_END_TEXT} onChange={(event) => onChange({ historyEndText: event.target.value })} className={field} />
              </label>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-[#d5dde2] bg-white p-4">
          <h4 className="font-semibold">휴대폰 미리보기</h4>
          <p className="mt-1 text-xs leading-5 text-[#60717d]">휴대폰에서는 가운데 선을 두고 좌우로 번갈아 내려갑니다. 제목에 ‘|’가 있으면 휴대폰에서는 그 뒤쪽만 보입니다.</p>
          <div className="mx-auto mt-3 max-h-[640px] w-[320px] max-w-full overflow-y-auto rounded-[22px] border-[6px] border-[#26221d] bg-[#f7f4ee] px-3 py-5">
            {items.length > 0 ? (
              <HistoryWall
                responsive
                items={items}
                startYear={startYear}
                startText={draft.historyStartText || DEFAULT_START_TEXT}
                endYear={endYear}
                endText={draft.historyEndText || DEFAULT_END_TEXT}
              />
            ) : (
              <p className="py-10 text-center text-xs text-[#60717d]">연도를 추가하면 여기에 보입니다.</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
