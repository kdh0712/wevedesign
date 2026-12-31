// Browser side of /api/manager/site-plans (도면 그림, spec 2026-12-31-site-floor-plans), shared by 견적 작업's SITE box and the
// phone site screen. Each caller brings its own request function, as with site-notes-api.
import { useCallback, useEffect, useRef, useState } from 'react';
import { resizeImageFile, jpegFileName } from '../lib/resize-image';
import { shrinkPlan, type SitePlanView } from '../lib/site-plans';
import { errorText } from './progress-manager';
import type { SiteNotesRequest } from './site-notes-api';

const URL_BASE = '/api/manager/site-plans';

export function createSitePlansApi(request: SiteNotesRequest) {
  return {
    async list(siteId: string): Promise<SitePlanView[]> {
      const data = await request(`${URL_BASE}?siteId=${encodeURIComponent(siteId)}`);
      return Array.isArray(data.plans) ? (data.plans as SitePlanView[]) : [];
    },
    // Shrunk here first; no Content-Type header, so the browser adds the multipart boundary.
    async add(siteId: string, file: File, name: string, id: string): Promise<SitePlanView> {
      const shrunk = await shrinkPlan(file, resizeImageFile).catch(() => {
        throw new Error('이 그림은 열 수 없어요. 화면을 캡처해서 넣거나 JPG·PNG로 넣어 주세요.');
      });
      const form = new FormData();
      form.append('action', 'add');
      form.append('id', id);
      form.append('siteId', siteId);
      form.append('name', name);
      form.append('width', String(shrunk.width));
      form.append('height', String(shrunk.height));
      form.append('file', shrunk.blob, jpegFileName('plan'));
      const data = await request(URL_BASE, { method: 'POST', body: form });
      if (!data.plan) throw new Error('도면을 저장했는지 확인하지 못했어요. 화면을 다시 열어 확인해 주세요.');
      return data.plan as SitePlanView;
    },
    async remove(id: string): Promise<void> {
      await request(URL_BASE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'delete', id }) });
    },
  };
}

export type SitePlansApi = ReturnType<typeof createSitePlansApi>;

// A signed picture URL works for one to two hours, and these screens stay open all day.
const FRESH_MS = 45 * 60 * 1000;

// The plans of one site, newest first; null while loading. fresh() reads them again when their URLs may have run out.
export function useSitePlans(api: SitePlansApi, siteId: string) {
  const [plans, setPlans] = useState<SitePlanView[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const loaded = useRef<{ at: number; plans: SitePlanView[] }>({ at: 0, plans: [] });

  const keep = useCallback((next: SitePlanView[], at = loaded.current.at) => {
    loaded.current = { at, plans: next };
    setPlans(next);
  }, []);

  useEffect(() => {
    let alive = true;
    setPlans(null);
    setError('');
    api
      .list(siteId)
      .then((next) => alive && keep(next, Date.now()))
      .catch((caught) => alive && setError(errorText(caught, '도면을 불러오지 못했어요.')));
    return () => {
      alive = false;
    };
  }, [api, siteId, attempt, keep]);

  const reload = useCallback(async () => {
    const next = await api.list(siteId);
    keep(next, Date.now());
    return next;
  }, [api, siteId, keep]);

  return {
    plans,
    error,
    retry: () => setAttempt((value) => value + 1),
    reload,
    fresh: async () => (Date.now() - loaded.current.at < FRESH_MS ? loaded.current.plans : reload()),
    // id: from newPlanId(), the same for every try of one picture.
    add: async (file: File, name: string, id: string) => {
      const plan = await api.add(siteId, file, name, id);
      keep([plan, ...loaded.current.plans.filter((item) => item.id !== plan.id)]);
    },
    remove: async (id: string) => {
      await api.remove(id);
      keep(loaded.current.plans.filter((item) => item.id !== id));
    },
  };
}
