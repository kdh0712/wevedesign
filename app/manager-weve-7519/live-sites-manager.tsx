'use client';

// 홈페이지 관리 > 공사 안내문: staff turn a 계약·시공중 site on for the homepage and upload the photos its notice opens.
// Nothing is public until [저장]. The 일일 보고서 photos stay with the customer and are not offered here.
// The notice itself is filled from the site and its 공정표 (app/lib/live-sites.ts); the preview is the homepage's own card.
import { useCallback, useEffect, useState } from 'react';
import { Check, ImagePlus, Loader2, X } from 'lucide-react';
import { LIVE_ROOMS, LIVE_SITE_MAX_PHOTOS, LIVE_WORKS, type LiveGroupBy, type LiveSite, type LiveSiteChoice, type LiveSiteUpload } from '../lib/live-sites';
import { LiveSiteCard } from '../lib/live-sites-view';
import { jpegFileName, resizeImageFile } from '../lib/resize-image';
import { LEAVE_UNSAVED_CONFIRM } from '../lib/unsaved-changes';
import { statusBadgeClass } from './office-ui';
import { useUnsavedChanges } from './unsaved-changes';
import { UnsavedChangesMarker } from './unsaved-marker';

/** url: a short-lived address for this screen, '' when the server could not make one */
type SitePhoto = LiveSiteUpload & { url: string };
type Choice = Omit<LiveSiteChoice, 'photos'> & { photos: SitePhoto[] };
type SiteRow = {
  siteId: string;
  title: string;
  status: string;
  choice: Choice;
  live: Omit<LiveSite, 'key' | 'photos'> | null;
  problem: string;
};

const LIVE_SITES_API = '/api/manager/live-sites';
const sameChoice = (a: Choice, b: Choice) =>
  a.on === b.on && a.groupBy === b.groupBy && a.photos.length === b.photos.length && a.photos.every((photo, index) => photo.id === b.photos[index].id && photo.room === b.photos[index].room && photo.work === b.photos[index].work);

const GROUPINGS: Record<LiveGroupBy, { title: string; choose: string; words: readonly string[] }> = {
  room: { title: '위치별', choose: '위치 고르기', words: LIVE_ROOMS },
  work: { title: '공사별', choose: '공사 고르기', words: LIVE_WORKS },
};

async function answer<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !data) throw new Error(data?.error || '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.');
  return data;
}
// fetch throws a TypeError, with the browser's own English words, when the server cannot be reached.
const messageOf = (error: unknown) =>
  error instanceof TypeError ? '서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.' : error instanceof Error ? error.message : '요청을 처리하지 못했습니다.';

export function LiveSitesManager({ authHeaders, phone }: { authHeaders: () => Record<string, string>; phone: string }) {
  const [rows, setRows] = useState<SiteRow[] | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [draft, setDraft] = useState<Choice>({ on: false, groupBy: 'room', photos: [] });
  const [uploading, setUploading] = useState<{ now: number; total: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const selected = rows?.find((row) => row.siteId === selectedId) || null;
  const dirty = Boolean(selected) && !sameChoice(draft, selected!.choice);
  useUnsavedChanges('homepage-live-sites', dirty || uploading !== null);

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

  // One after the other: each is shrunk first, and the phone's own file (with its location) never leaves the browser.
  const upload = async (files: File[]) => {
    if (!selected || !files.length) return;
    const chosen = files.slice(0, LIVE_SITE_MAX_PHOTOS - draft.photos.length);
    const problems = new Set<string>();
    if (chosen.length < files.length) problems.add(`사진은 ${LIVE_SITE_MAX_PHOTOS}장까지 올릴 수 있어 ${files.length - chosen.length}장은 올리지 않았습니다.`);
    setNotice(null);
    for (const [index, file] of chosen.entries()) {
      setUploading({ now: index + 1, total: chosen.length });
      try {
        const { blob, width, height } = await resizeImageFile(file);
        const form = new FormData();
        form.set('siteId', selected.siteId);
        form.set('file', blob, jpegFileName(file.name));
        form.set('width', String(width));
        form.set('height', String(height));
        const { photo } = await answer<{ photo: SitePhoto }>(await fetch(LIVE_SITES_API, { method: 'POST', headers: authHeaders(), body: form }));
        setDraft((now) => ({ ...now, photos: [...now.photos, photo] }));
      } catch (error) {
        problems.add(messageOf(error));
      }
    }
    setUploading(null);
    if (problems.size) setNotice({ tone: 'error', text: [...problems].join(' ') });
  };
  const removePhoto = (id: string) => {
    setNotice(null);
    setDraft((now) => ({ ...now, photos: now.photos.filter((photo) => photo.id !== id) }));
  };
  const setGroup = (id: string, word: string) => {
    setNotice(null);
    setDraft((now) => ({ ...now, photos: now.photos.map((photo) => (photo.id === id ? { ...photo, [now.groupBy]: word } : photo)) }));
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
          body: JSON.stringify({ siteId: selected.siteId, on: draft.on, groupBy: draft.groupBy, photos: draft.photos }),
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

  // The card as the homepage will draw it.
  const preview: LiveSite | null = selected?.live
    ? {
        ...selected.live,
        key: 'preview',
        photos: draft.photos.map(({ id, width, height }) => ({ id, width, height, group: '' })),
      }
    : null;
  const uploadOff = saving || uploading !== null || draft.photos.length >= LIVE_SITE_MAX_PHOTOS;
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
                    disabled={uploading !== null}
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
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h4 className="text-sm font-semibold text-[#4d5d66]">
                      현장 사진 {draft.photos.length}장 <span className="font-normal text-[#60717d]">(최대 {LIVE_SITE_MAX_PHOTOS}장)</span>
                    </h4>
                    <label
                      className={`relative inline-flex min-h-11 items-center gap-2 rounded-md bg-[#171512] px-4 text-sm font-semibold text-white focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#171512] ${uploadOff ? 'opacity-60' : 'cursor-pointer hover:bg-[#33302a]'}`}
                    >
                      {uploading ? <Loader2 size={18} className="animate-spin" /> : <ImagePlus size={18} />}
                      <span aria-live="polite">{uploading ? `올리는 중 ${uploading.now} / ${uploading.total}` : '사진 올리기'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        disabled={uploadOff}
                        onChange={(event) => {
                          const files = [...(event.target.files || [])];
                          event.target.value = '';
                          void upload(files);
                        }}
                        className="sr-only"
                      />
                    </label>
                  </div>
                  <p className="mb-3 mt-1 text-sm leading-6 text-[#60717d]">
                    올린 사진은 누구나 볼 수 있습니다. 고객 얼굴, 짐, 주소나 동·호수가 찍힌 사진은 올리지 마세요. 뺀 사진은 저장할 때 완전히 지워집니다.
                  </p>
                  {draft.photos.length > 0 && (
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
                  {draft.photos.some((photo) => !photo.url) && <p className="mb-3 rounded-md bg-[#fbe9df] px-3 py-2 text-sm text-[#9c3f1c]">사진을 불러오지 못했습니다. 잠시 후 다시 열어 주세요.</p>}
                  {draft.photos.length === 0 ? (
                    <p className="rounded-md bg-white px-3 py-8 text-center text-sm leading-6 text-[#60717d]">아직 올린 사진이 없습니다. 사진을 올리면 홈페이지에서 안내문을 눌러 볼 수 있습니다.</p>
                  ) : (
                    <ul className="grid max-h-[560px] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3 2xl:grid-cols-4">
                      {draft.photos.map((photo, index) => (
                        <li key={photo.id}>
                          <div className="relative aspect-[4/3] overflow-hidden rounded-md bg-[#dfe6ea]">
                            {photo.url && <img src={photo.url} alt={`현장 사진 ${index + 1}`} loading="lazy" className="h-full w-full object-cover" />}
                            <button
                              type="button"
                              onClick={() => removePhoto(photo.id)}
                              aria-label={`현장 사진 ${index + 1} 빼기`}
                              className="absolute right-1 top-1 flex h-9 w-9 items-center justify-center rounded-full bg-black/65 text-white transition hover:bg-black"
                            >
                              <X size={18} />
                            </button>
                          </div>
                          <select
                            value={photo[draft.groupBy]}
                            onChange={(event) => setGroup(photo.id, event.target.value)}
                            aria-label={`현장 사진 ${index + 1} ${GROUPINGS[draft.groupBy].choose}`}
                            className="mt-1.5 h-10 w-full rounded-md border border-[#c5d0d6] bg-white px-2 text-sm"
                          >
                            <option value="">{GROUPINGS[draft.groupBy].choose}</option>
                            {GROUPINGS[draft.groupBy].words.map((word) => (
                              <option key={word}>{word}</option>
                            ))}
                          </select>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 border-t border-[#d5dde2] pt-4">
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={saving || uploading !== null || !dirty}
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-[#38bcd4] px-5 py-3 font-semibold text-white disabled:opacity-60"
                >
                  {saving ? <Loader2 className="animate-spin" size={18} /> : <Check size={18} />}
                  공사 안내문 저장
                </button>
                {dirty && <UnsavedChangesMarker onDiscard={() => setDraft(selected.choice)} disabled={saving || uploading !== null} />}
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
