'use client';

import { ArrowLeft, Download, Loader2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { emptyMeasurePlan, type MeasurePlan, type SiteMeasureView } from '../lib/site-measure';
import {
  clearMeasureDraft,
  downloadMeasureDxf,
  isSaveConflict,
  readMeasureDraft,
  writeMeasureDraft,
  type MeasureDraft,
  type SiteMeasureApi,
} from './site-measure-api';

// 실측 도면 for one site, full screen: the phone site screen and the PC estimate page both open it. The drawing editor is a
// plain page (public/manager-weve-7519/m/measure-editor.html) in a same-origin frame, so its touch handling and styles stay
// apart from the app. Every change is kept on this device at once and saved to the server a moment later.

const EDITOR_URL = '/manager-weve-7519/m/measure-editor.html';
const SAVE_DELAY_MS = 1200;

type EditorWindow = Window & {
  weveMeasure?: { load: (plan: MeasurePlan, options: { title: string; onChange: (plan: MeasurePlan) => void }) => void };
};
type SaveState = 'saved' | 'waiting' | 'saving' | 'failed' | 'conflict';

const timeText = (iso: string) => {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};
const messageOf = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

export function SiteMeasureEditor({
  siteId,
  siteTitle,
  api,
  onClose,
  closeLabel = '현장',
}: {
  siteId: string;
  siteTitle: string;
  api: SiteMeasureApi;
  onClose: () => void;
  closeLabel?: string;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const planRef = useRef<MeasurePlan>(emptyMeasurePlan());
  const versionRef = useRef(''); // the stored version the current edits build on
  const titleRef = useRef(siteTitle); // names the pictures saved from the editor
  titleRef.current = siteTitle;
  const changeRef = useRef(0); // counts changes, so a save knows whether more came while it was on the way
  const savedChangeRef = useRef(0);
  const savingRef = useRef(false);
  const timerRef = useRef<number | undefined>(undefined);

  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false); // the plan has come from the server
  const [frameLoads, setFrameLoads] = useState(0); // counts the editor page's loads (it reloads after a failed first load)
  const [loadKey, setLoadKey] = useState(0); // bumping it puts planRef into the editor again
  const [state, setState] = useState<SaveState>('saved');
  const [problem, setProblem] = useState('');
  const [stored, setStored] = useState<Pick<SiteMeasureView, 'updatedAt' | 'updatedByName'> | null>(null);
  const [offer, setOffer] = useState<MeasureDraft | null>(null);

  const keepDraft = useCallback(() => {
    writeMeasureDraft(siteId, { plan: planRef.current, baseVersion: versionRef.current, at: new Date().toISOString() });
  }, [siteId]);

  const save = useCallback(async () => {
    window.clearTimeout(timerRef.current);
    if (savingRef.current || changeRef.current === savedChangeRef.current) return;
    savingRef.current = true;
    const sent = changeRef.current;
    setState('saving');
    try {
      const saved = await api.save(siteId, planRef.current, versionRef.current);
      versionRef.current = saved.version;
      savedChangeRef.current = sent;
      setStored({ updatedAt: saved.updatedAt, updatedByName: saved.updatedByName });
      setProblem('');
      if (changeRef.current === sent) {
        clearMeasureDraft(siteId);
        setState('saved');
      } else {
        keepDraft(); // more came meanwhile: they now build on the version just saved
        setState('waiting');
        timerRef.current = window.setTimeout(() => void saveRef.current(), SAVE_DELAY_MS);
      }
    } catch (error) {
      if (isSaveConflict(error)) {
        setState('conflict');
      } else {
        setState('failed');
        setProblem(messageOf(error, '연결이 불안정합니다.'));
      }
    } finally {
      savingRef.current = false;
    }
  }, [api, siteId, keepDraft]);
  const saveRef = useRef(save);
  saveRef.current = save;

  const onChange = useCallback(
    (plan: MeasurePlan) => {
      planRef.current = plan;
      changeRef.current += 1;
      keepDraft();
      setState((current) => (current === 'conflict' ? current : 'waiting'));
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        if (stateRef.current !== 'conflict') void saveRef.current();
      }, SAVE_DELAY_MS);
    },
    [keepDraft],
  );
  const stateRef = useRef(state);
  stateRef.current = state;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // The stored plan, or this device's unsaved one when it builds on the stored version.
  useEffect(() => {
    let alive = true;
    setReady(false);
    setLoadError('');
    api
      .get(siteId)
      .then((measure) => {
        if (!alive) return;
        versionRef.current = measure?.version ?? '';
        planRef.current = measure?.plan ?? emptyMeasurePlan();
        setStored(measure ? { updatedAt: measure.updatedAt, updatedByName: measure.updatedByName } : null);
        const draft = readMeasureDraft(siteId);
        if (draft && draft.baseVersion === versionRef.current) {
          planRef.current = draft.plan;
          changeRef.current += 1;
          setState('waiting');
          timerRef.current = window.setTimeout(() => void saveRef.current(), 300);
        } else if (draft) {
          setOffer(draft);
        }
        setReady(true);
        setLoadKey((key) => key + 1);
      })
      .catch((error) => alive && setLoadError(messageOf(error, '실측 도면을 불러오지 못했습니다.')));
    return () => {
      alive = false;
    };
  }, [api, siteId, attempt]);

  useEffect(() => {
    if (!ready || !frameLoads) return;
    const editor = (frameRef.current?.contentWindow as EditorWindow | null)?.weveMeasure;
    editor?.load(planRef.current, { title: titleRef.current, onChange: (plan) => onChangeRef.current(plan) });
  }, [ready, frameLoads, loadKey]);

  // Leaving the app or this screen saves what is waiting right away (it also stays on the device until saved).
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === 'hidden' && stateRef.current === 'waiting') void saveRef.current();
    };
    document.addEventListener('visibilitychange', flush);
    return () => {
      document.removeEventListener('visibilitychange', flush);
      window.clearTimeout(timerRef.current);
      if (stateRef.current === 'waiting') void saveRef.current();
    };
  }, []);

  // Someone saved first: take theirs (mine is dropped) or put mine on top of theirs.
  const takeLatest = async () => {
    try {
      const measure = await api.get(siteId);
      versionRef.current = measure?.version ?? '';
      planRef.current = measure?.plan ?? emptyMeasurePlan();
      setStored(measure ? { updatedAt: measure.updatedAt, updatedByName: measure.updatedByName } : null);
      savedChangeRef.current = changeRef.current;
      clearMeasureDraft(siteId);
      setOffer(null);
      setState('saved');
      setLoadKey((key) => key + 1);
    } catch (error) {
      setProblem(messageOf(error, '최신 도면을 불러오지 못했습니다.'));
    }
  };
  const keepMine = async (plan: MeasurePlan = planRef.current) => {
    try {
      const measure = await api.get(siteId);
      versionRef.current = measure?.version ?? '';
      planRef.current = plan;
      changeRef.current += 1;
      setOffer(null);
      setLoadKey((key) => key + 1);
      setState('waiting');
      await saveRef.current();
    } catch (error) {
      setProblem(messageOf(error, '도면을 저장하지 못했습니다.'));
    }
  };
  const dropOffer = () => {
    clearMeasureDraft(siteId);
    setOffer(null);
  };

  const status =
    state === 'saving'
      ? '저장 중…'
      : state === 'waiting'
        ? '저장 대기 중'
        : state === 'failed'
          ? '저장 못 함 · 이 기기에 보관 중'
          : state === 'conflict'
            ? '다른 사람이 먼저 고쳤어요'
            : stored
              ? `저장됨 · ${[timeText(stored.updatedAt), stored.updatedByName].filter(Boolean).join(' ')}`
              : '아직 그린 도면이 없어요';

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#faf6ef]" role="dialog" aria-modal="true" aria-label={`${siteTitle} 실측 도면`}>
      <header className="flex items-center gap-2 border-b border-[#eadfcd] bg-[#fffdf8] px-2 py-1.5">
        <button type="button" onClick={onClose} className="flex h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-sm text-[#625d54] active:bg-[#f1ebe0]">
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          {closeLabel}
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold leading-tight text-[#171512]">{siteTitle} 실측</p>
          <p className={`truncate text-xs ${state === 'failed' || state === 'conflict' ? 'font-semibold text-[#b3261e]' : 'text-[#625d54]'}`} role="status" aria-live="polite">
            {status}
          </p>
        </div>
        {state === 'failed' && (
          <button type="button" onClick={() => void save()} className="h-10 shrink-0 rounded-lg border border-[#948b7c] px-3 text-sm font-semibold text-[#171512]">
            다시 저장
          </button>
        )}
        <button
          type="button"
          disabled={!ready}
          onClick={() => downloadMeasureDxf(planRef.current, siteTitle)}
          className="flex h-10 shrink-0 items-center gap-1 rounded-lg bg-[#171512] px-3 text-sm font-semibold text-white disabled:opacity-40"
          title="CAD에서 여는 DXF 파일로 내려받기"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          CAD
        </button>
      </header>

      {state === 'conflict' && (
        <div className="border-b border-[#f0c9c5] bg-[#fdf1ef] px-4 py-2 text-sm text-[#171512]">
          <p className="font-semibold">다른 사람이 이 도면을 먼저 고쳐서 저장하지 않았어요.</p>
          <p className="text-xs text-[#625d54]">내가 고친 내용은 이 기기에 남아 있어요.</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => void takeLatest()} className="h-10 rounded-lg border border-[#948b7c] bg-white px-3 font-semibold">
              최신 도면 보기 (내 것 버림)
            </button>
            <button type="button" onClick={() => void keepMine()} className="h-10 rounded-lg bg-[#171512] px-3 font-semibold text-white">
              내 도면으로 덮어쓰기
            </button>
          </div>
        </div>
      )}
      {offer && state !== 'conflict' && (
        <div className="border-b border-[#eadfcd] bg-[#fff6dc] px-4 py-2 text-sm text-[#171512]">
          <p className="font-semibold">이 기기에 저장하지 못한 도면이 있어요 ({timeText(offer.at)}).</p>
          <p className="text-xs text-[#625d54]">그 뒤에 다른 사람이 도면을 고쳤어요. 이어서 쓰면 그 사람이 고친 내용을 덮어써요.</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => void keepMine(offer.plan)} className="h-10 rounded-lg bg-[#171512] px-3 font-semibold text-white">
              이 기기 도면으로 이어서
            </button>
            <button type="button" onClick={dropOffer} className="h-10 rounded-lg border border-[#948b7c] bg-white px-3 font-semibold">
              버리기
            </button>
          </div>
        </div>
      )}
      {problem && state !== 'failed' && <p className="bg-[#fdf1ef] px-4 py-2 text-sm text-[#b3261e]">{problem}</p>}

      <div className="relative min-h-0 flex-1">
        {loadError ? (
          <div className="grid h-full place-items-center p-6 text-center">
            <div>
              <p className="text-sm text-[#171512]">{loadError}</p>
              <button type="button" onClick={() => setAttempt((value) => value + 1)} className="mt-3 h-11 rounded-lg bg-[#171512] px-4 font-semibold text-white">
                다시 불러오기
              </button>
            </div>
          </div>
        ) : (
          <>
            <iframe ref={frameRef} src={EDITOR_URL} title="실측 도면 편집" onLoad={() => setFrameLoads((count) => count + 1)} className="h-full w-full border-0" />
            {!ready && (
              <div className="absolute inset-0 grid place-items-center bg-[#faf6ef]">
                <Loader2 className="h-6 w-6 animate-spin text-[#8b8276]" aria-label="불러오는 중" />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
