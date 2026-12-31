'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { PLAN_NAME_MAX, naverImageUrl, naverLandUrl, newPlanId, pickPlanFile } from '../../lib/site-plans';
import { errorText } from '../progress-manager';

const FIELD = 'w-full rounded-md border border-[#d5dde2] bg-white px-3.5 py-2.5 text-[15px]! outline-none focus:border-[#38a9bd] disabled:bg-[#f4f6f7]';
const LINK = 'flex items-center justify-center gap-2 rounded-md border px-3 py-3 text-sm font-semibold';
const KEY = 'font-sans rounded-md border border-b-[3px] border-[#c5d3d9] bg-white px-2 py-0.5 text-sm font-semibold';

// [도면 찾기]: (1) Naver opened in a new tab with the apartment's name, (2) the plan found there pasted, dropped or picked,
// named, and kept with the site. Nothing is fetched from another site by the program itself.
export function SitePlanFindDialog({
  siteTitle,
  searchText,
  onSave,
  onClose,
}: {
  siteTitle: string;
  searchText: string;
  onSave: (file: File, name: string, id: string) => Promise<void>;
  onClose: () => void;
}) {
  const [text, setText] = useState(searchText);
  const [picked, setPicked] = useState<{ id: string; file: File; url: string } | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const ids = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const savingRef = useRef(false);
  const query = text.trim();

  useEffect(() => () => void (picked && URL.revokeObjectURL(picked.url)), [picked]);
  useEffect(() => {
    if (picked) nameRef.current?.focus();
  }, [picked]);

  const take = useCallback((files: File[]) => {
    if (savingRef.current) return;
    const result = pickPlanFile(files);
    if (!result) return;
    if ('error' in result) return setError(result.error);
    setError('');
    setPicked({ id: newPlanId(), file: result.file, url: URL.createObjectURL(result.file) });
  }, []);

  // Leaving the page (refresh, closing the tab) asks too, as with an unsaved estimate.
  useEffect(() => {
    if (!picked) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [picked]);

  // A picture that is not saved yet is asked about; while it is being saved the popup stays.
  const close = useCallback(() => {
    if (savingRef.current) return;
    if (picked && !window.confirm('넣은 도면을 아직 저장하지 않았어요. 저장하지 않고 닫을까요?')) return;
    onClose();
  }, [picked, onClose]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  // Ctrl+V anywhere in the popup, and a drop anywhere on the page: a file dropped beside the box would otherwise open in
  // this tab and take the unsaved estimate with it.
  useEffect(() => {
    const isTyping = (target: EventTarget | null) => target instanceof HTMLInputElement;
    const onPaste = (event: ClipboardEvent) => {
      const data = event.clipboardData;
      if (!data) return;
      if (isTyping(event.target) && data.types.includes('text/plain')) return;
      event.preventDefault();
      const files = Array.from(data.files);
      if (files.length) take(files);
      else if (!savingRef.current) setError('복사한 그림이 없어요. 윈도우 키 + Shift + S로 도면을 캡처한 뒤 다시 Ctrl+V를 눌러 주세요.');
    };
    const onDragOver = (event: DragEvent) => {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      setDragging(true);
    };
    const onDragLeave = (event: DragEvent) => {
      if (!event.relatedTarget) setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      event.preventDefault();
      setDragging(false);
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (files.length) take(files);
      else if (!savingRef.current) setError('끌어다 놓은 그림을 받지 못했어요. 도면을 캡처해서 Ctrl+V로 넣어 주세요.');
    };
    document.addEventListener('paste', onPaste);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      document.removeEventListener('paste', onPaste);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [take]);

  const save = async () => {
    if (!picked || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError('');
    try {
      await onSave(picked.file, name, picked.id);
      onClose();
    } catch (caught) {
      setError(errorText(caught, '도면을 저장하지 못했어요. 다시 시도해 주세요.'));
      setSaving(false);
      savingRef.current = false;
    }
  };

  const number = (value: number) => <span className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-full bg-[#38a9bd] text-xs font-bold text-white">{value}</span>;
  const searchLink = (href: string, label: string, dark = false) => (
    <a
      href={query ? href : undefined}
      aria-disabled={!query}
      target="_blank"
      rel="noopener noreferrer"
      className={`${LINK} ${dark ? 'border-[#171512] bg-[#171512] text-white' : 'border-[#d5dde2] bg-white text-[#171512] hover:bg-[#f2f6f8]'} ${query ? '' : 'pointer-events-none opacity-40'}`}
    >
      {label}
      <ExternalLink size={14} aria-hidden="true" />
    </a>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${ids}-title`}
      // Closes only on a press that also started on the backdrop, so a text drag ending there keeps the popup.
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      className="no-print fixed inset-0 z-[80] flex items-center justify-center bg-[#171512]/50 p-4 text-[#171512]"
    >
      <section className="flex max-h-[calc(100vh-32px)] w-full max-w-[640px] flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#d5dde2] px-6 pb-4 pt-5">
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-[0.2em] text-[#38a9bd]">FLOOR PLAN</p>
            <h2 id={`${ids}-title`} className="mt-0.5 text-xl font-semibold">도면 찾기</h2>
            <p className="mt-0.5 truncate text-[13px] text-[#60717d]">{siteTitle}</p>
          </div>
          <button type="button" onClick={close} disabled={saving} aria-label="닫기" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#eef3f5] disabled:opacity-40">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <label htmlFor={`${ids}-query`} className="flex items-center gap-2 text-[15px] font-bold">
            {number(1)}도면 찾기
          </label>
          <input
            id={`${ids}-query`}
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={80}
            placeholder="아파트 이름과 평수를 적어 주세요. 예: 한빛아파트 32평 평면도"
            className={`${FIELD} mt-2.5`}
          />
          <div className="mt-2 grid grid-cols-2 gap-2">
            {searchLink(naverImageUrl(text), '네이버 이미지에서 찾기', true)}
            {searchLink(naverLandUrl(text), '네이버 부동산에서 찾기')}
          </div>
          <p className="mt-2 text-[13px] text-[#60717d]">새 탭으로 열려요. ‘84A’처럼 타입을 붙이면 더 잘 나와요.</p>

          <p className="mt-6 flex items-center gap-2 text-[15px] font-bold">{number(2)}찾은 도면 넣기</p>
          {picked ? (
            <div className="mt-2.5 grid grid-cols-[minmax(0,3fr)_minmax(0,2.5fr)] gap-4 rounded-lg border border-[#d5dde2] p-3.5">
              <div className={`flex h-[250px] items-center justify-center overflow-hidden rounded-md border bg-white ${dragging ? 'border-[#38a9bd]' : 'border-[#e3eaee]'}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={picked.url}
                  alt="넣은 도면"
                  className="max-h-full max-w-full object-contain"
                  onError={() => {
                    setPicked(null);
                    setError('이 그림은 열 수 없어요. 화면을 캡처해서 넣거나 JPG·PNG로 넣어 주세요.');
                  }}
                />
              </div>
              <div className="flex flex-col gap-2.5">
                <label className="grid gap-1 text-[13px] font-semibold text-[#60717d]">
                  도면 이름
                  <input
                    ref={nameRef}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.nativeEvent.isComposing) void save();
                    }}
                    maxLength={PLAN_NAME_MAX}
                    placeholder="예: 84A 타입"
                    disabled={saving}
                    className={`${FIELD} text-[#171512]`}
                  />
                </label>
                <p className="text-[13px] leading-relaxed text-[#60717d]">타입이나 층을 적어 두면 나중에 찾기 쉬워요. 다시 Ctrl+V를 누르면 그림이 바뀌어요.</p>
                <button type="button" onClick={() => setPicked(null)} disabled={saving} className="mt-auto rounded-md border border-[#f3c9c5] bg-white px-3 py-2 text-[13px]! font-semibold! text-[#b3261e] hover:bg-red-50 disabled:opacity-40">
                  이 그림 빼기
                </button>
              </div>
            </div>
          ) : (
            <div className={`mt-2.5 rounded-lg border-2 border-dashed px-5 py-8 text-center ${dragging ? 'border-[#38a9bd] bg-[#e3f3f6]' : 'border-[#9fcbd5] bg-[#f4fafb]'}`}>
              <p className="text-[17px] font-bold">
                도면을 캡처하고 여기서 <kbd className={KEY}>Ctrl</kbd> + <kbd className={KEY}>V</kbd>
              </p>
              <p className="mt-2.5 text-[13px] text-[#60717d]">화면 캡처는 윈도우 키 + Shift + S 예요. 그림 파일을 끌어다 놓아도 돼요.</p>
              <label className="mt-4 inline-block cursor-pointer rounded-md border border-[#d5dde2] bg-white px-4 py-2 text-sm font-semibold hover:bg-[#f2f6f8] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#38a9bd]">
                그림 파일 고르기
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(event) => {
                    take(Array.from(event.target.files ?? []));
                    event.target.value = '';
                  }}
                />
              </label>
            </div>
          )}
          {error && <p role="alert" className="mt-3 rounded-md bg-[#fdf1f0] px-3 py-2 text-[13px] text-[#8a1f17]">{error}</p>}
        </div>

        <div className="flex items-center gap-2 border-t border-[#d5dde2] px-6 py-3.5">
          <span className="flex-1 text-[13px] text-[#60717d]">직원만 봐요. 고객 화면에는 나오지 않아요.</span>
          <button type="button" onClick={close} disabled={saving} className="rounded-md border border-[#d5dde2] bg-white px-4 py-2.5 text-[15px]! font-semibold! disabled:opacity-40">
            닫기
          </button>
          <button type="button" onClick={() => void save()} disabled={!picked || saving} className="rounded-md bg-[#171512] px-4 py-2.5 text-[15px]! font-semibold! text-white disabled:opacity-35">
            {saving ? '저장하는 중…' : '현장에 저장'}
          </button>
        </div>
      </section>
    </div>
  );
}
