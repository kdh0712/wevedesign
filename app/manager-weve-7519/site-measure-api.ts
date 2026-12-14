// Browser side of /api/manager/site-measure, shared by the phone site screen and the PC estimate page. Each caller brings its
// own request function (as with site-notes-api.ts); a refused save on top of someone else's newer plan throws with status 409.
import { buildMeasureDxf, measureFileName, type MeasurePlan, type SiteMeasureView } from '../lib/site-measure';

export type SiteMeasureRequest = (url: string, init?: RequestInit) => Promise<Record<string, unknown>>;

const URL_BASE = '/api/manager/site-measure';

export function createSiteMeasureApi(request: SiteMeasureRequest) {
  return {
    async get(siteId: string): Promise<SiteMeasureView | null> {
      const data = await request(`${URL_BASE}?siteId=${encodeURIComponent(siteId)}`);
      return (data.measure as SiteMeasureView | null) ?? null;
    },
    async save(siteId: string, plan: MeasurePlan, version: string): Promise<SiteMeasureView> {
      const data = await request(URL_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ siteId, plan, version }),
      });
      return data.measure as SiteMeasureView;
    },
  };
}

export type SiteMeasureApi = ReturnType<typeof createSiteMeasureApi>;

export const isSaveConflict = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { status?: unknown }).status === 409;

// Saves the plan as a DXF file (opens in AutoCAD, ZWCAD and the like; save it as DWG there if needed).
export function downloadMeasureDxf(plan: MeasurePlan, siteTitle: string) {
  const now = new Date();
  const text = buildMeasureDxf(plan, { title: siteTitle, dateText: now.toLocaleDateString('ko-KR') });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'application/dxf' }));
  link.download = measureFileName(siteTitle, now.toISOString());
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    URL.revokeObjectURL(link.href);
    link.remove();
  }, 2000);
}

// What is not saved yet stays on this device, so a dead signal in a basement or a closed app loses nothing. baseVersion is the
// version the edits started from: a draft whose base is no longer the stored version is offered, not applied.
export type MeasureDraft = { plan: MeasurePlan; baseVersion: string; at: string };
const draftKey = (siteId: string) => `weve-measure-draft:${siteId}`;

export function readMeasureDraft(siteId: string): MeasureDraft | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(draftKey(siteId)) || 'null') as MeasureDraft | null;
    return value && value.plan && typeof value.baseVersion === 'string' ? value : null;
  } catch {
    return null;
  }
}

export function writeMeasureDraft(siteId: string, draft: MeasureDraft) {
  try {
    window.localStorage.setItem(draftKey(siteId), JSON.stringify(draft));
  } catch {
    // Storage full or blocked: the server save is still tried.
  }
}

export function clearMeasureDraft(siteId: string) {
  try {
    window.localStorage.removeItem(draftKey(siteId));
  } catch {
    // nothing to do
  }
}
