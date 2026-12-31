'use client';

// 주소 찾기 and 평수 찾기 of a site (spec docs/superpowers/specs/2026-12-31-site-address-search-design.md), used by the 고객·현장 form
// and 견적 작업's 현장 정보 수정. The screen keeps its own fields; useSiteAddress fills them and remembers what it filled in, so
// what staff typed is never replaced.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Check, Search, X } from 'lucide-react';
import { MANAGER_SESSION_STORAGE_KEY, parseStoredSession } from '../lib/manager-session-storage';
import { addressTail, fillIfOurs, pickedAddress, unitText, withUnit, type BuildingLot, type PickedAddress, type PostcodeData } from '../lib/site-address';
import { normalizeSiteArea } from '../lib/site-area';
import { loadPostcode } from './kakao-postcode';

export type SiteAddressValues = { address: string; title: string; area: string };
type Unit = { dong: string; ho: string };
type AreaAnswer = { found: true; privateArea: number; supplyArea: number | null; pyeong: number | null } | { found: false; reason: 'none' | 'several' };
type Lookup =
  | { kind: 'idle' }
  | { kind: 'busy' }
  | { kind: 'found'; home: string; privateArea: number; supplyArea: number; pyeong: number; kept: string }
  | { kind: 'problem'; text: string };

const API = '/api/manager/building-area';
const NOTHING_FILLED: SiteAddressValues = { address: '', title: '', area: '' };
const NO_UNIT: Unit = { dong: '', ho: '' };

const FIELD = 'w-full rounded-md border border-[#d5dde2] bg-white px-3 py-2 text-sm outline-none focus:border-[#273541] disabled:opacity-60';
// Green while a field still holds what was filled in for it.
export const FILLED_FIELD = 'border-[#7fbf98]! bg-[#f3fbf6]!';

async function callArea<T>(body?: unknown): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const token = parseStoredSession(window.sessionStorage.getItem(MANAGER_SESSION_STORAGE_KEY), Date.now())?.token;
  if (!token) return { ok: false, error: '로그인이 끝났어요. 다시 로그인한 뒤 눌러 주세요.' };
  try {
    const response = await fetch(API, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
    if (response.ok && data) return { ok: true, data };
    return { ok: false, error: data?.error || '서버가 답하지 않았어요. 잠시 뒤 다시 누르거나 평수를 직접 넣어 주세요.' };
  } catch {
    return { ok: false, error: '인터넷 연결을 확인하고 다시 눌러 주세요.' };
  }
}

const notFoundText = (reason: 'none' | 'several') =>
  reason === 'several'
    ? '같은 호수의 집이 여럿이라 고르지 못했어요. 동·호를 확인하거나 평수를 직접 넣어 주세요.'
    : '건축물대장에서 이 집을 찾지 못했어요. 동·호를 확인하거나 평수를 직접 넣어 주세요. 주소는 그대로 저장돼요.';

export function useSiteAddress(values: SiteAddressValues, set: (patch: Partial<SiteAddressValues>) => void) {
  const [picked, setPicked] = useState<PickedAddress | null>(null);
  const [unit, setUnit] = useState<Unit>(NO_UNIT);
  const [filled, setFilled] = useState<SiteAddressValues>(NOTHING_FILLED);
  // The 현장명 and 평수 the last pick or 동·호 found written already and left alone.
  const [left, setLeft] = useState({ title: '', area: '' });
  const [lookup, setLookup] = useState<Lookup>({ kind: 'idle' });
  // The fields as they are when an answer comes back, not as they were when it was asked for.
  const latest = useRef({ values, filled });
  useEffect(() => {
    latest.current = { values, filled };
  });
  // Another building or another 동·호 makes the answer on its way stale.
  const asked = useRef(0);
  useEffect(
    () => () => {
      asked.current += 1;
    },
    [],
  );

  // What follows the picked address in 주소; null when it was rewritten by hand, so the picked building no longer counts.
  const tail = picked ? addressTail(values.address, filled.address) : null;

  const place = (next: PickedAddress, nextUnit: Unit, nextTail: string) => {
    asked.current += 1;
    const words = unitText(nextUnit.dong, nextUnit.ho);
    const address = withUnit(next.address, words);
    const title = withUnit(next.building, words);
    setPicked(next);
    setUnit(nextUnit);
    setFilled({ address, title, area: '' });
    setLookup({ kind: 'idle' });
    // A 평수 found for the home before this one goes away with it.
    const patch = { address: `${address}${nextTail}`, title: fillIfOurs(values.title, filled.title, title), area: fillIfOurs(values.area, filled.area, '') };
    setLeft({ title: title && patch.title !== title ? patch.title : '', area: patch.area });
    set(patch);
  };

  return {
    picked: tail === null ? null : picked,
    // Rewritten by hand after a pick: 현장명 and 평수 may still tell of the home before.
    rewritten: picked !== null && tail === null,
    unit,
    lookup,
    isFilled: (key: keyof SiteAddressValues) => tail !== null && Boolean(filled[key]) && values[key] === filled[key],
    kept: [left.title.trim() && values.title === left.title ? '현장명' : '', left.area.trim() && values.area === left.area ? '평수' : ''].filter(Boolean),
    pick: (data: PostcodeData) => place(pickedAddress(data), NO_UNIT, ''),
    editAddress: (address: string) => {
      if (!picked || addressTail(address, filled.address) !== null) return set({ address });
      // The home that was looked up is gone from the address: its 평수 and an answer on its way go too.
      asked.current += 1;
      setLookup({ kind: 'idle' });
      if (!filled.area) return set({ address });
      setFilled({ ...filled, area: '' });
      set({ address, area: fillIfOurs(values.area, filled.area, '') });
    },
    changeUnit: (patch: Partial<Unit>) => {
      if (picked && tail !== null) place(picked, { ...unit, ...patch }, tail);
    },
    findArea: async (lot: BuildingLot) => {
      if (lookup.kind === 'busy') return;
      if (!unit.ho.trim()) {
        setLookup({ kind: 'problem', text: '호수를 넣고 눌러 주세요.' });
        return;
      }
      asked.current += 1;
      const mine = asked.current;
      setLookup({ kind: 'busy' });
      const answer = await callArea<AreaAnswer>({ lot, ...unit });
      if (mine !== asked.current) return;
      if (!answer.ok) return setLookup({ kind: 'problem', text: answer.error });
      if (!answer.data.found) return setLookup({ kind: 'problem', text: notFoundText(answer.data.reason) });
      const { privateArea, supplyArea, pyeong } = answer.data;
      if (pyeong === null || supplyArea === null) {
        return setLookup({ kind: 'problem', text: `전용면적 ${privateArea}㎡만 찾았어요. 평수는 직접 넣어 주세요.` });
      }
      const now = latest.current;
      const found = String(pyeong);
      const area = fillIfOurs(now.values.area, now.filled.area, found);
      const typed = normalizeSiteArea(area);
      setLookup({ kind: 'found', home: unitText(unit.dong, unit.ho), privateArea, supplyArea, pyeong, kept: 'value' in typed && typed.value === found ? '' : area.trim() });
      if (area !== found) return;
      setFilled({ ...now.filled, area: found });
      set({ area: found });
    },
  };
}

// Kakao's own search page, inside the form. It says how tall it is; a long list scrolls inside.
function PostcodePanel({ query, onPick, onClose }: { query: string; onPick: (data: PostcodeData) => void; onClose: () => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const pickRef = useRef(onPick);
  useEffect(() => {
    pickRef.current = onPick;
  });

  useEffect(() => {
    const box = boxRef.current;
    let live = true;
    loadPostcode()
      .then((Postcode) => {
        if (!live || !box) return;
        box.replaceChildren();
        new Postcode({
          width: '100%',
          height: '100%',
          oncomplete: (data) => {
            if (live) pickRef.current(data);
          },
          onresize: ({ height }) => {
            if (live) box.style.height = `${Math.min(Math.max(height, 400), 480)}px`;
          },
        }).embed(box, query ? { q: query } : undefined);
        setState('ready');
      })
      .catch(() => {
        if (live) setState('failed');
      });
    return () => {
      live = false;
    };
    // Opened once with the text typed so far; [다시 열기] tries again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  return (
    <div className="overflow-hidden rounded-md border border-[#9fb0ba] bg-white shadow-[0_8px_24px_rgba(23,21,18,0.14)]" role="group" aria-label="카카오 주소 찾기">
      <div className="flex items-center justify-between border-b border-[#cfd8dd] bg-[#f1f4f6] py-1 pl-4 pr-1.5 text-xs font-semibold text-[#4d5d66]">
        <span>카카오 주소 찾기</span>
        <button type="button" onClick={onClose} aria-label="주소 찾기 닫기" className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-white">
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      {state === 'loading' && <p className="px-4 py-3 text-[13px] text-[#4d5d66]">주소 찾기를 여는 중…</p>}
      {state === 'failed' && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 text-[13px] text-[#5c4614]" role="alert">
          <span>주소 찾기를 열지 못했어요. 주소를 직접 적어도 돼요.</span>
          <button
            type="button"
            onClick={() => {
              setState('loading');
              setAttempt((value) => value + 1);
            }}
            className="rounded-md border border-[#d5dde2] bg-white px-3 py-1.5 text-xs font-semibold text-[#273541] hover:bg-[#f7fafb]"
          >
            다시 열기
          </button>
        </div>
      )}
      <div ref={boxRef} className={state === 'failed' ? 'hidden' : 'h-[440px]'} />
    </div>
  );
}

export function SiteAddressFields({
  site,
  address,
  disabled,
  labelClass,
  inputClass,
}: {
  site: ReturnType<typeof useSiteAddress>;
  address: string;
  disabled: boolean;
  labelClass: string;
  inputClass: string;
}) {
  const [open, setOpen] = useState(false);
  // Counts the searches, so Enter searches again while the search is open.
  const [search, setSearch] = useState(0);
  // Text typed here and not picked yet is searched as soon as the search opens; a whole stored address is not.
  const [typed, setTyped] = useState(false);
  // Whether 평수 찾기 can work (the server has its key); asked once an address is picked.
  const [ready, setReady] = useState(false);
  const searchRef = useRef<HTMLButtonElement>(null);
  const dongRef = useRef<HTMLInputElement>(null);
  const { picked, unit, lookup, kept } = site;
  const lot = ready ? (picked?.lot ?? null) : null;
  const hasPicked = Boolean(picked);

  useEffect(() => {
    if (!hasPicked) return;
    let live = true;
    let retry = 0;
    const askReady = (again: boolean) =>
      void callArea<{ ready: boolean }>().then((answer) => {
        if (!live) return;
        if (answer.ok) setReady(answer.data.ready);
        else if (again) retry = window.setTimeout(() => askReady(false), 1500);
      });
    askReady(true);
    return () => {
      live = false;
      window.clearTimeout(retry);
    };
  }, [hasPicked]);

  // Escape closes the search only, wherever the focus is: heard before the window around it, which would close with it.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);

  const close = () => {
    setOpen(false);
    searchRef.current?.focus();
  };
  // Enter that ends a Korean syllable is not an order to go.
  const onEnter = (run: () => void) => (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    run();
  };
  const pick = (data: PostcodeData) => {
    site.pick(data);
    setTyped(false);
    setOpen(false);
    // The 동 field is there after this render.
    window.setTimeout(() => dongRef.current?.focus(), 0);
  };
  const find = () => {
    if (lot && !disabled) void site.findArea(lot);
  };

  return (
    <div className="grid gap-2.5">
      {/* mt-5 is the label line, so the button is as tall as the field beside it. */}
      <div className="flex items-stretch gap-2">
        <label className={`${labelClass} min-w-0 flex-1`}>
          주소
          <input
            value={address}
            onChange={(event) => {
              setTyped(true);
              site.editAddress(event.target.value);
            }}
            onKeyDown={onEnter(() => {
              setOpen(true);
              setSearch((value) => value + 1);
            })}
            placeholder="아파트 이름, 건물 이름, 도로명으로 찾기"
            disabled={disabled}
            className={inputClass}
          />
        </label>
        <button
          ref={searchRef}
          type="button"
          onClick={() => setOpen((value) => !value)}
          disabled={disabled}
          aria-expanded={open}
          className="mt-5 inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[#273541] px-3.5 text-sm font-semibold text-white hover:bg-[#1d2833] disabled:opacity-50"
        >
          <Search size={15} aria-hidden="true" />
          주소 찾기
        </button>
      </div>

      {open && !disabled && <PostcodePanel key={search} query={typed ? address.trim() : ''} onPick={pick} onClose={close} />}

      {site.rewritten && !open && (
        <p role="status" className="rounded-md border border-[#e2c06d] bg-[#fff8e6] px-3 py-2 text-[13px] leading-5 text-[#5c4614]">
          주소를 직접 고쳤어요. 현장명과 평수가 이 집에 맞는지 확인해 주세요.
        </p>
      )}

      {picked && !open && (
        <div className="grid gap-2.5 rounded-md border border-[#d5dde2] bg-[#f7fafb] px-3 py-3">
          <div className="flex flex-wrap items-stretch gap-2">
            <label className={`${labelClass} w-24`}>
              동
              <input
                ref={dongRef}
                value={unit.dong}
                onChange={(event) => site.changeUnit({ dong: event.target.value })}
                onKeyDown={onEnter(find)}
                placeholder="예: 101"
                maxLength={20}
                disabled={disabled}
                className={FIELD}
              />
            </label>
            <label className={`${labelClass} w-28`}>
              호
              <input
                value={unit.ho}
                onChange={(event) => site.changeUnit({ ho: event.target.value })}
                onKeyDown={onEnter(find)}
                placeholder="예: 1203"
                maxLength={20}
                disabled={disabled}
                className={FIELD}
              />
            </label>
            {lot && (
              <button
                type="button"
                onClick={find}
                disabled={disabled || lookup.kind === 'busy'}
                className="rounded-md border border-[#d5dde2] bg-white px-4 py-1.5 text-sm sm:mt-5 sm:py-0 font-semibold text-[#273541] hover:bg-[#f7fafb] disabled:opacity-50"
              >
                {lookup.kind === 'busy' ? '찾는 중…' : '평수 찾기'}
              </button>
            )}
          </div>
          <div aria-live="polite" className="text-[13px] leading-5">
            {lookup.kind === 'found' ? (
              <p className="flex items-start gap-1.5 text-[#1f5f36]">
                <Check size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
                <span>
                  {lookup.home}, <b>{lookup.pyeong}평</b>
                  {lookup.kept ? '으로 나왔어요.' : '을 넣었어요.'} 전용 {lookup.privateArea}㎡, 공급 {lookup.supplyArea}㎡ (건축물대장)
                  <br />
                  <span className="text-[#4d5d66]">
                    {lookup.kept ? `적어 둔 평수(${lookup.kept})는 그대로 두었어요. 바꾸려면 아래 평수 칸에서 고치세요.` : '분양 평수와 다르면 아래 평수 칸에서 고치세요.'}
                  </span>
                </span>
              </p>
            ) : lookup.kind === 'problem' ? (
              <p className="rounded-md border border-[#e2c06d] bg-[#fff8e6] px-3 py-2 text-[#5c4614]">{lookup.text}</p>
            ) : (
              <p className="text-[#4d5d66]">
                {lot ? '동·호를 넣으면 평수를 찾아 드려요. 몰라도 저장할 수 있어요.' : '동·호를 넣으면 주소와 현장명에 붙어요. 몰라도 저장할 수 있어요.'}
              </p>
            )}
            {kept.length > 0 && lookup.kind !== 'found' && (
              <p className="mt-1 text-[#4d5d66]">
                적어 둔 {kept.join('과 ')}
                {kept.at(-1) === '평수' ? '는' : '은'} 그대로 두었어요. 다른 집이면 아래에서 고치세요.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
