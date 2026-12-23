// Browser side of /api/manager/site-notes, shared by the PC site screen and the phone site detail. Each caller brings its
// own request function: the PC adds its session headers, the phone uses its authedFetch (refresh and one retry on 401).
import type { SiteNote, SiteNoteKind, SiteNotePerson } from '../lib/site-notes';

// people: who can be a 담당자. me: which of them is looking.
export type SiteNotesList = { notes: SiteNote[]; people: SiteNotePerson[]; me: string };

export type SiteNotesRequest = (url: string, init?: RequestInit) => Promise<Record<string, unknown>>;

const URL_BASE = '/api/manager/site-notes';

export function createSiteNotesApi(request: SiteNotesRequest) {
  const post = (body: Record<string, unknown>) =>
    request(URL_BASE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  return {
    async list(siteId: string): Promise<SiteNotesList> {
      const data = await request(`${URL_BASE}?siteId=${encodeURIComponent(siteId)}`);
      return {
        notes: Array.isArray(data.notes) ? (data.notes as SiteNote[]) : [],
        people: Array.isArray(data.people) ? (data.people as SiteNotePerson[]) : [],
        me: typeof data.me === 'string' ? data.me : '',
      };
    },
    async add(siteId: string, kind: SiteNoteKind, text: string, assignee = ''): Promise<SiteNote> {
      return (await post({ action: 'add', siteId, kind, text, assignee })).note as SiteNote;
    },
    async assign(id: string, assignee: string): Promise<SiteNote> {
      return (await post({ action: 'assign', id, assignee })).note as SiteNote;
    },
    async setDone(id: string, done: boolean): Promise<SiteNote> {
      return (await post({ action: 'setDone', id, done })).note as SiteNote;
    },
    async remove(id: string): Promise<void> {
      await post({ action: 'delete', id });
    },
  };
}

export type SiteNotesApi = ReturnType<typeof createSiteNotesApi>;

// Something outside the 할 일 block (a 대화방 beside or over it) changed a site's 할 일 or 기록.
const CHANGED = 'weve-site-notes-changed';
export const tellSiteNotesChanged = (siteId: string) => window.dispatchEvent(new CustomEvent(CHANGED, { detail: siteId }));
export function onSiteNotesChanged(run: (siteId: string) => void): () => void {
  const listener = (event: Event) => run(String((event as CustomEvent).detail));
  window.addEventListener(CHANGED, listener);
  return () => window.removeEventListener(CHANGED, listener);
}

// The PC's request function: its session headers, JSON both ways, the server's message on failure (with the HTTP status,
// so a caller can tell a refused save from a broken connection).
export function fetchWithHeaders(authHeaders: () => Record<string, string>): SiteNotesRequest {
  return async (url, init = {}) => {
    let response: Response;
    try {
      response = await fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), ...authHeaders() } });
    } catch {
      throw new Error('연결이 불안정합니다. 다시 시도해 주세요.');
    }
    const data = ((await response.json().catch(() => ({}))) || {}) as Record<string, unknown>;
    if (!response.ok) {
      const message = typeof data.error === 'string' && data.error ? data.error : '요청을 처리하지 못했어요.';
      throw Object.assign(new Error(message), { status: response.status });
    }
    return data;
  };
}
