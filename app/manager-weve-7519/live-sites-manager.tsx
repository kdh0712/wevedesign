'use client';

// 홈페이지 관리 > 공사 안내문: staff turn a 계약·시공중 site on for the homepage and tick which of its progress photos the
// notice opens. Nothing is public until [저장]: progress photos are otherwise for that customer alone.
// The notice itself is filled from the site and its 공정표 (app/lib/live-sites.ts); the preview is the homepage's own card.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { LIVE_ROOMS, LIVE_SITE_MAX_PHOTOS, LIVE_WORKS, liveDateText, type LiveGroupBy, type LivePhotoPick, type LiveSite, type LiveSiteChoice } from '../lib/live-sites';
import { LiveSiteCard } from '../lib/live-sites-view';
import { LEAVE_UNSAVED_CONFIRM } from '../lib/unsaved-changes';
import { statusBadgeClass } from './office-ui';
import { useUnsavedChanges } from './unsaved-changes';
import { UnsavedChangesMarker } from './unsaved-marker';

type SiteRow = {
  siteId: string;
  title: string;
  status: string;
  choice: LiveSiteChoice;
  live: Omit<LiveSite, 'key' | 'photos'> | null;
  problem: string;
};
type SitePhoto = Pick<LivePhotoPick, 'updateId' | 'photoId'> & { url: string; date: string; width: number; height: number };

const LIVE_SITES_API = '/api/manager/live-sites';
const sameChoice = (a: LiveSiteChoice, b: LiveSiteChoice) =>
  a.on === b.on && a.groupBy === b.groupBy && a.photos.length === b.photos.length && a.photos.every((photo) => b.photos.some((other) => other.photoId === photo.photoId && other.room === photo.room && other.work === photo.work));

const GROUPINGS: Record<LiveGroupBy, { title: string; choose: string; words: readonly string[] }> = {
  room: { title: '위치별', choose: '위치 고르기', words: LIVE_ROOMS },
  work: { title: '공사별', choose: '공사 고르기', words: LIVE_WORKS },
};

async function answer<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !data) throw new Error(data?.error || '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.');
  return data;
}
const messageOf = (error: unknown) => (error instanceof Error ? error.message : '요청을 처리하지 못했습니다.');

export function LiveSitesManager({ authHeaders, phone }: { authHeaders: () => Record<string, string>; phone: string }) {
  const [rows, setRows] = useState<SiteRow[] | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [draft, setDraft] = useState<LiveSiteChoice>({ on: false, groupBy: 'room', photos: [] });
  // The photos of the chosen site; null while they load.
  const [photos, setPhotos] = useState<SitePhoto[] | null>(null);
  const [photosNote, setPhotosNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const selected = rows?.find((row) => row.siteId === selectedId) || null;
  // A photo whose record was deleted drops out of the draft's count and of what is saved.
  const picks = useMemo(() => (photos ? draft.photos.filter((pick) => photos.some((photo) => photo.photoId === pick.photoId)) : draft.photos), [draft.photos, photos]);
  const dirty = Boolean(selected) && !sameChoice(draft, selected!.choice);
  useUnsavedChanges('homepage-live-sites', dirty);

  const open = (row: SiteRow) => {
    setSelectedId(row.siteId);
    setDraft(row.choice);
    setNotice(null);
  };

  const load = useCallback(async () => {
    setNotice(null);
    try {
      const { sites } = await answer<{ sites: SiteRow[] }>(await fetch(LIVE_SITES_API, { headers: authHeaders(), cache: 'no-store' }));
      setRows(sites);
      if (sites[0]) {
        setSelectedId(sites[0].siteId);
        setDraft(sites[0].choice);
      }
    } catch (error) {
      setRows([]);
      setNotice({ tone: 'error', text: messageOf(error) });
    }
    // Once, when the tab opens: authHeaders is a new function on every render of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!selectedId) return;
    let current = true;
    setPhotos(null);
    setPhotosNote('');
    fetch(`${LIVE_SITES_API}?siteId=${encodeURIComponent(selectedId)}`, { headers: authHeaders(), cache: 'no-store' })
      .then((response) => answer<{ photos: SitePhoto[]; photosUnavailable: boolean }>(response))
      .then((data) => {
        if (!current) return;
        setPhotos(data.photos);
        if (data.photosUnavailable) setPhotosNote('사진을 불러오지 못했습니다. 잠시 후 다시 열어 주세요.');
      })
      .catch((error) => {
        // photos stays null, so a failed load never makes the ticked photos look deleted.
        if (current) setPhotosNote(messageOf(error));
      });
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const togglePhoto = (photo: SitePhoto) => {
    const ticked = picks.some((pick) => pick.photoId === photo.photoId);
    if (!ticked && picks.length >= LIVE_SITE_MAX_PHOTOS) {
      setNotice({ tone: 'error', text: `사진은 ${LIVE_SITE_MAX_PHOTOS}장까지 고를 수 있습니다. 다른 사진을 먼저 빼 주세요.` });
      return;
    }
    setNotice(null);
    setDraft((now) => ({
      ...now,
      photos: ticked ? picks.filter((pick) => pick.photoId !== photo.photoId) : [...picks, { updateId: photo.updateId, photoId: photo.photoId, room: '', work: '' }],
    }));
  };
  const setGroup = (photoId: string, word: string) => {
    setNotice(null);
    setDraft((now) => ({ ...now, photos: now.photos.map((pick) => (pick.photoId === photoId ? { ...pick, [now.groupBy]: word } : pick)) }));
  };

  const save = async () => {
    if (!selected) return;
    setSaving(true);
    setNotice(null);
    try {
      const { site } = await answer<{ site: SiteRow }>(
        await fetch(LIVE_SITES_API, {
          method: 'PUT',
          headers: { ...authHeaders(), 'Content-Type': 'application/json' },
          body: JSON.stringify({ siteId: selected.siteId, on: draft.on, groupBy: draft.groupBy, photos: picks }),
        }),
      );
      setRows((now) => (now || []).map((row) => (row.siteId === site.siteId ? site : row)));
      setDraft(site.choice);
      setNotice({ tone: 'ok', text: site.choice.on ? '저장했습니다. 1~2분 안에 홈페이지에 나옵니다.' : '저장했습니다. 1~2분 안에 홈페이지에서 빠집니다.' });
    } catch (error) {
      setNotice({ tone: 'error', text: messageOf(error) });
    } finally {
      setSaving(false);
    }
  };

  // The card as the homepage will draw it: newest day first, like the public list.
  const preview: LiveSite | null = selected?.live
    ? {
        ...selected.live,
        key: 'preview',
        photos: (photos || []).filter((photo) => picks.some((pick) => pick.photoId === photo.photoId)).map(({ photoId, date, width, height }) => ({ id: photoId, date, width, height, group: '' })),
      }
    : null;
  const onCount = rows?.filter((row) => row.choice.on && row.live).length || 0;

  return (
    <div className="grid gap-4">
      <p className="text-sm leading-6 text-[#60717d]">
        켠 현장만 홈페이지 첫 화면 아래 띠와 공사 안내문에 나옵니다. 장소(시·동), 종류, 평수, 기간은 현장 정보와 공정표에서 자동으로 채우고, 고객 이름과 현장명, 동·호수는 나오지 않습니다.
      </p>
      {rows === null && (
        <p className="flex items-center gap-2 py-8 text-sm text-[#60717d]">
          <Loader2 size={18} className="animate-spin" />
          현장을 불러오는 중입니다.
        </p>
      )}
      {rows?.length === 0 && !notice && <p className="rounded-lg bg-[#f7fafb] px-4 py-8 text-center text-sm text-[#60717d]">계약이나 시공중 상태인 현장이 없습니다. 현장 상태를 바꾸면 여기에 나옵니다.</p>}
      {rows?.length === 0 && notice && (
        <p role="alert" className="rounded-md bg-[#fbe9df] px-4 py-3 text-sm font-semibold text-[#9c3f1c]">
          {notice.text}
        </p>
      )}

      {rows && rows.length > 0 && (
        <div className="grid items-start gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
          <div>
            <h3 className="mb-2 text-sm font-semibold text-[#4d5d66]">홈페이지에 나오는 현장 {onCount}곳</h3>
            <ul className="grid max-h-[300px] gap-1.5 overflow-y-auto lg:max-h-[680px]">
              {rows.map((row) => (
                <li key={row.siteId}>
                  <button
                    type="button"
                    aria-current={row.siteId === selectedId || undefined}
                    onClick={() => {
                      if (row.siteId === selectedId || (dirty && !window.confirm(LEAVE_UNSAVED_CONFIRM))) return;
                      open(row);
                    }}
                    className={`grid w-full gap-1 rounded-md border px-3 py-2.5 text-left transition ${
                      row.siteId === selectedId ? 'border-[#171512] bg-white' : 'border-[#d5dde2] bg-[#f7fafb] hover:bg-[#edf2f5]'
                    }`}
                  >
                    <span className="block text-sm font-semibold leading-5 text-[#171512]">{row.title}</span>
                    <span className="flex items-center gap-2 text-xs">
                      <span className={`rounded px-1.5 py-0.5 font-semibold ${statusBadgeClass(row.status)}`}>{row.status}</span>
                      {row.choice.on ? (
                        <span className={row.live ? 'font-semibold text-[#277a46]' : 'font-semibold text-[#9c3f1c]'}>{row.live ? `나오는 중, 사진 ${row.choice.photos.length}장` : '켰지만 안 나옴'}</span>
                      ) : (
                        <span className="text-[#60717d]">꺼짐</span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {selected && (
            <div className="grid gap-4 rounded-lg border border-[#d5dde2] bg-[#f7fafb] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-semibold">{selected.title}</h3>
                <label className={`flex items-center gap-2 text-sm font-semibold ${selected.problem && !draft.on ? 'text-[#87949c]' : 'cursor-pointer'}`}>
                  <input
                    type="checkbox"
                    checked={draft.on}
                    disabled={Boolean(selected.problem) && !draft.on}
                    onChange={(event) => setDraft((now) => ({ ...now, on: event.target.checked }))}
                    className="h-5 w-5 accent-[#171512]"
                  />
                  홈페이지에 보이기
                </label>
              </div>
              {selected.problem && <p className="rounded-md bg-[#fff3d6] px-3 py-2 text-sm leading-6 text-[#6b4c10]">{selected.problem}</p>}

              <div className="grid items-start gap-5 xl:grid-cols-[auto_minmax(0,1fr)]">
                {preview && (
                  <div>
                    <h4 className="mb-2 text-sm font-semibold text-[#4d5d66]">안내문 미리보기</h4>
                    <div className="w-fit max-w-full rounded-lg bg-[#d8d5cf] p-4">
                      <div className="w-[304px] max-w-full text-base">
                        <LiveSiteCard site={preview} phone={phone} />
                      </div>
                    </div>
                    {!preview.startDate && <p className="mt-2 max-w-[320px] text-xs leading-5 text-[#60717d]">공정표에 날짜를 넣으면 기간도 나옵니다.</p>}
                  </div>
                )}
                <div className="min-w-0">
                  <h4 className="text-sm font-semibold text-[#4d5d66]">
                    보여 줄 진행 사진 {picks.length}장 <span className="font-normal text-[#60717d]">(최대 {LIVE_SITE_MAX_PHOTOS}장)</span>
                  </h4>
                  <p className="mb-3 mt-1 text-sm leading-6 text-[#60717d]">고른 사진은 누구나 볼 수 있습니다. 고객 얼굴, 짐, 주소나 동·호수가 찍힌 사진은 고르지 마세요.</p>
                  {picks.length > 0 && (
                    <fieldset className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                      <legend className="float-left mr-4 font-semibold text-[#4d5d66]">홈페이지에서 사진 나누기</legend>
                      {(['room', 'work'] as const).map((groupBy) => (
                        <label key={groupBy} className="flex min-h-9 cursor-pointer items-center gap-2">
                          <input
                            type="radio"
                            name="live-site-group-by"
                            checked={draft.groupBy === groupBy}
                            onChange={() => {
                              setNotice(null);
                              setDraft((now) => ({ ...now, groupBy }));
                            }}
                            className="h-4 w-4 accent-[#171512]"
                          />
                          <span>
                            <span className="font-semibold">{GROUPINGS[groupBy].title}</span> <span className="text-[#60717d]">({GROUPINGS[groupBy].words.slice(0, 3).join(', ')} 등)</span>
                          </span>
                        </label>
                      ))}
                    </fieldset>
                  )}
                  {photosNote && <p className="rounded-md bg-[#fbe9df] px-3 py-2 text-sm text-[#9c3f1c]">{photosNote}</p>}
                  {photos === null && !photosNote && (
                    <p className="flex items-center gap-2 py-6 text-sm text-[#60717d]">
                      <Loader2 size={18} className="animate-spin" />
                      사진을 불러오는 중입니다.
                    </p>
                  )}
                  {photos?.length === 0 && <p className="rounded-md bg-white px-3 py-6 text-center text-sm text-[#60717d]">이 현장에 올린 진행 사진이 없습니다. 업무 현황의 일일 보고서에서 올리면 여기서 고를 수 있습니다.</p>}
                  {photos && photos.length > 0 && !photosNote && (
                    <ul className="grid max-h-[560px] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3 2xl:grid-cols-4">
                      {photos.map((photo) => {
                        const pick = picks.find((item) => item.photoId === photo.photoId);
                        const ticked = Boolean(pick);
                        return (
                          <li key={photo.photoId}>
                            <button
                              type="button"
                              aria-pressed={ticked}
                              aria-label={`${liveDateText(photo.date)} 사진 ${ticked ? '빼기' : '고르기'}`}
                              onClick={() => togglePhoto(photo)}
                              className={`relative block aspect-[4/3] w-full overflow-hidden rounded-md bg-[#dfe6ea] outline-offset-2 ${ticked ? 'ring-[3px] ring-inset ring-[#171512]' : ''}`}
                            >
                              <img src={photo.url} alt="" loading="lazy" className={`h-full w-full object-cover ${ticked ? 'p-[3px]' : ''}`} />
                              <span className="absolute bottom-1.5 left-1.5 rounded bg-black/65 px-1.5 py-0.5 text-xs text-white">{liveDateText(photo.date)}</span>
                              <span className={`absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded border-2 ${ticked ? 'border-[#171512] bg-[#171512] text-white' : 'border-white bg-black/25 text-transparent'}`}>
                                <Check size={16} strokeWidth={3} />
                              </span>
                            </button>
                            {pick && (
                              <select
                                value={pick[draft.groupBy]}
                                onChange={(event) => setGroup(photo.photoId, event.target.value)}
                                aria-label={`${liveDateText(photo.date)} 사진 ${GROUPINGS[draft.groupBy].choose}`}
                                className="mt-1.5 h-10 w-full rounded-md border border-[#c5d0d6] bg-white px-2 text-sm"
                              >
                                <option value="">{GROUPINGS[draft.groupBy].choose}</option>
                                {GROUPINGS[draft.groupBy].words.map((word) => (
                                  <option key={word}>{word}</option>
                                ))}
                              </select>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 border-t border-[#d5dde2] pt-4">
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={saving || !dirty}
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-[#38bcd4] px-5 py-3 font-semibold text-white disabled:opacity-60"
                >
                  {saving ? <Loader2 className="animate-spin" size={18} /> : <Check size={18} />}
                  공사 안내문 저장
                </button>
                {dirty && <UnsavedChangesMarker onDiscard={() => setDraft(selected.choice)} disabled={saving} />}
                {notice && (
                  <p role={notice.tone === 'error' ? 'alert' : 'status'} className={`text-sm font-semibold ${notice.tone === 'error' ? 'text-[#9c3f1c]' : 'text-[#277a46]'}`}>
                    {notice.text}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
