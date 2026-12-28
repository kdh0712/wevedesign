import { NextResponse } from 'next/server';
import { gzipSync, gunzipSync } from 'zlib';
import * as XLSX from 'xlsx';
import { checkSanityDocumentType, hashId, isSanityIdWritable, managerClient } from '../_utils';
import { requireManager } from '../_session';
import {
  deleteEstimateTemplate,
  EstimateTemplateInputError,
  listEstimateTemplates,
  readEstimateTemplate,
  saveEstimateTemplate,
} from '../_estimate-templates';
import {
  canUseFirestoreForRequest,
  canUseFirestoreOnServer,
  deleteEstimateFromFirestore,
  deleteMaterialFromFirestore,
  getOfficeRecordFromFirestore,
  isFirestoreConflictError,
  readEstimateDataFromFirestore,
  readEstimateMaterialMetaFromFirestore,
  readEstimateMaterialSettingsForUpdate,
  readEstimateMaterialsFromFirestore,
  readEstimateSiteCardsFromFirestore,
  readSiteEstimateFromFirestore,
  readSiteEstimatesFromFirestore,
  saveEstimateIfUnchangedInFirestore,
  saveMaterialToFirestore,
  shouldUseFirestoreErp,
  touchEstimateMaterialMetaInFirestore,
  writeEstimateMaterialSettingsIfUnchanged,
} from '../firestore';
import { commonOptionsForSave, sanitizeCommonOptions } from '../../../lib/estimate-common-options';
import { normalizeOverheadRate, overheadAmount } from '../../../lib/estimate-overhead';
import { normalizeContractTerms } from '../../../lib/contract-document';
import { normalizeNoticeTerms } from '../../../lib/site-notice';
import { normalizeServiceItems } from '../../../lib/estimate-service-items';
import { isBlankDefaultPurchaseOrder, isPurchaseFormKind, normalizePurchaseForm } from '../../../lib/purchase-forms';
import { estimateLineAmount } from '../../../lib/estimate-reference';
import { CARD_ESTIMATE_FIELDS, CARD_SITE_FIELDS } from '../../../lib/estimate-site-cards';
import {
  applyMaterialSettingsOp,
  changeMaterialSettingsSafely,
  decodeMaterialSettings,
  encodeMaterialSettingsFields,
  estimateSaveConflict,
  estimateSaveConflictMessage,
  linkMaterialToEstimateCategory,
  removeMaterialFromSettings,
  type EstimateSaveConflict,
  type MaterialSettings,
  type MaterialSettingsChange,
} from '../../../lib/estimate-save-safety';
import { TRASHED_SITE_ESTIMATE_DELETE_REFUSED, TRASHED_SITE_ESTIMATE_SAVE_REFUSED, isActiveEstimate, newEstimateSiteRefusal } from '../../../lib/site-estimate-trash';
import { normalizeWorkLines, unseenPhoneLines, workLineTotals } from '../../../lib/estimate-work-lines';
import { normalizeDetailDisplay } from '../../../lib/estimate-detail-display';

export const runtime = 'nodejs';

type EstimateLine = {
  id?: string;
  space?: string;
  category?: string;
  process?: string;
  name?: string;
  spec?: string;
  unit?: string;
  quantity?: number | string;
  customerUnitPrice?: number | string;
  executionUnitPrice?: number | string;
  note?: string;
  commonName?: boolean;
  materialId?: string;
  detailOneLine?: string;
  detailDisplay?: unknown;
};

type WorkLine = {
  id?: string;
  sourceLineId?: string;
  // The 현장 영수증함 receipt the line was made from (spec 2026-11-24-site-receipts); kept only when it is a receipt id.
  receiptId?: string;
  date?: string;
  space?: string;
  category?: string;
  process?: string;
  name?: string;
  spec?: string;
  unit?: string;
  quantity?: number | string;
  executionUnitPrice?: number | string;
  income?: number | string;
  expense?: number | string;
  payment?: number | string;
  vendor?: string;
  status?: string;
  note?: string;
};

type ScheduleTask = {
  id?: string;
  name?: string;
  startDate?: string;
  endDate?: string;
  durationDays?: number | string;
  progress?: number | string;
  color?: string;
  vendorId?: string;
  vendorName?: string;
  vendorPhone?: string;
  memo?: string;
  // 주말 제외 (spec 2026-12-06): Saturday and Sunday are not work days for this task.
  skipWeekends?: boolean;
};

type PurchaseOrderItem = {
  id?: string;
  category?: string;
  modelName?: string;
  vendorName?: string;
  spec?: string;
  unit?: string;
  quantity?: number | string;
  unitPrice?: number | string;
  note?: string;
};

type PurchaseOrder = {
  id?: string;
  title?: string;
  vendorName?: string;
  orderDate?: string;
  deliveryDate?: string;
  memo?: string;
  templateKey?: string;
  doorModelName?: string;
  doorFinish?: string;
  doorBrand?: string;
  columnLabels?: Record<string, string>;
  visibleColumns?: string[];
  columnWidths?: Record<string, string>;
  cellAlignments?: Record<string, string>;
  mergeSameCategory?: boolean;
  headerMergeLabel?: string;
  headerMergeColumns?: string[];
  items?: PurchaseOrderItem[];
  formKind?: string;
  form?: unknown;
};

type PurchaseOrderTemplatePreset = {
  id?: string;
  name?: string;
  templateKey?: string;
  columnLabels?: Record<string, string>;
  visibleColumns?: string[];
  columnWidths?: Record<string, string>;
  cellAlignments?: Record<string, string>;
  mergeSameCategory?: boolean;
  headerMergeLabel?: string;
  headerMergeColumns?: string[];
};

type LegacyWorkSite = {
  id?: string;
  siteName?: string;
  rows?: WorkLine[];
};

type ExtraItem = {
  id?: string;
  name?: string;
  spec?: string;
  unit?: string;
  quantity?: number | string;
  unitPrice?: number | string;
  date?: string;
  vendorName?: string;
  note?: string;
};

type EstimateVersionType = 'draft' | 'revision' | 'final' | 'change';

type MaterialDoc = {
  _id: string;
  _type: 'estimateMaterial';
  category: string;
  process: string;
  name: string;
  spec: string;
  unit: string;
  unitPrice: number;
  // The 실행단가 when one was entered; missing or 0 means the 견적단가 (unitPrice) serves for both (materialPrices).
  executionUnitPrice?: number;
  note: string;
  sourceSheet: string;
  // Only meaningful when name is '공통': the 품명s offered when the item is picked into an estimate, in order.
  commonOptions?: string[];
  updatedAt: string;
};

// Estimate DB = full-DB materials linked to user-defined estimate categories, kept in one settings document
// (app/lib/estimate-save-safety.ts) so edits to a material show up in both views.
const MATERIAL_SETTINGS_ID = 'estimateMaterialSettings';
const materialSettingsProjection = '{estimateCategoriesJson, estimateItemsJson, materialOrderJson}';

// Sites and vendors in the 휴지통 (deletedAt set) stay out of the estimate workspace.
const sitesGroq = `*[_type == "officeSite" && !defined(deletedAt)] | order(createdAt desc, _createdAt desc)[0...300] {
    _id, title, customerName, customerPhone, customerId, consultationId, siteType, area, address, status, memo, vatMode, createdAt
  }`;
const estimateProjection = `{
    _id, siteId, siteTitle, customerName, versionType, versionLabel, linesJson, workLinesJson, scheduleJson, holidaysJson, constructionStartDate, overheadRate,
    purchaseOrdersJson, purchaseOrderTemplatesJson, extraItemsJson, contractJson, noticeJson, serviceItemsJson, legacyWorkbooksJson, legacyWorkbooksCompressedJson,
    customerEstimateTotal, executionCostTotal, marginAmount, marginRate,
    estimateExecutionCostTotal, estimatedMarginAmount, estimatedMarginRate,
    actualExecutionCostTotal, actualMarginAmount, actualMarginRate, additionalCostTotal,
    memo, updatedAt, createdAt
  }`;
// Versions that went to the 휴지통 with their site (deletedAt) stay out, like the Firestore reads (app/lib/site-estimate-trash.ts).
const allEstimatesGroq = `*[_type == "siteEstimate" && !defined(deletedAt)] | order(updatedAt desc, _updatedAt desc)[0...300] ${estimateProjection}`;
const siteEstimatesGroq = `*[_type == "siteEstimate" && siteId == $siteId && !defined(deletedAt)] | order(updatedAt desc, _updatedAt desc) ${estimateProjection}`;
const newestSiteIdGroq = `*[_type == "officeSite" && !defined(deletedAt)] | order(createdAt desc, _createdAt desc)[0]._id`;
const siteCardsGroq = `{
  "sites": *[_type == "officeSite" && !defined(deletedAt)] | order(createdAt desc, _createdAt desc)[0...300] {${CARD_SITE_FIELDS.join(', ')}},
  "estimates": *[_type == "siteEstimate" && !defined(deletedAt)] {${CARD_ESTIMATE_FIELDS.join(', ')}}
}`;
const materialsGroq = `*[_type == "estimateMaterial"] | order(category asc, process asc, name asc)[0...5000] {
    _id, category, process, name, spec, unit, unitPrice, executionUnitPrice, note, sourceSheet, updatedAt, defined(commonOptions) => { commonOptions }
  }`;
const materialSettingsGroq = `*[_id == "${MATERIAL_SETTINGS_ID}"][0] ${materialSettingsProjection}`;
const vendorsGroq = `*[_type == "officeVendor" && !defined(deletedAt)] | order(name asc)[0...300] {
    _id, name, manager, phone, service, status, memo, smsSenderId, createdAt
  }`;

const estimateQuery = ({ siteScoped, includeMaterials }: { siteScoped: boolean; includeMaterials: boolean }) => `{
  "sites": ${sitesGroq},
  "estimates": ${siteScoped ? siteEstimatesGroq : allEstimatesGroq},
  ${includeMaterials ? `"materials": ${materialsGroq},` : ''}
  "materialSettings": ${materialSettingsGroq},
  "vendors": ${vendorsGroq}
}`;

type EstimateReadOptions = {
  part: string;
  includeMaterials: boolean;
  // undefined = newest 300 versions of every site (original payload); a string = that site only, '' = newest site.
  estimatesSiteId?: string;
};

// GET variants:
// - no params: sites, the newest 300 versions of every site, materials, settings and vendors (original payload)
// - materials=skip: the same without materials
// - estimates=site&siteId=: only that site's versions ('' = newest site), plus estimatesSiteId
// - part=estimates&siteId=: { estimates, estimatesSiteId } for one site
// - part=siteCards: { sites, estimates } of every site, only the fields of the page's site cards
// - part=materials: { materials, materialsMeta, materialSettings }
// - part=materialsMeta: { materialsMeta } only (one Firestore read), to check that the page's materials are current
// - part=templates: { templates } (summaries, no lines)
// - part=template&id=: { template } with its lines and updateTime; 404 { conflict: 'deleted' } when it is gone
export async function GET(request: Request) {
  const access = requireManager(request, { anyOf: ['estimates'] });
  if (access.error) return access.error;

  try {
    const startedAt = Date.now();
    const url = new URL(request.url);
    const part = url.searchParams.get('part') || '';

    if (part === 'materialsMeta') {
      const useFirestore = shouldUseFirestoreErp() && canUseFirestoreForRequest(request);
      return NextResponse.json({ materialsMeta: useFirestore ? await readEstimateMaterialMetaFromFirestore(request) : null });
    }
    if (part === 'templates' || part === 'template') {
      const unavailable = templatesUnavailable();
      if (unavailable) return unavailable;
      if (part === 'templates') return NextResponse.json({ templates: await listEstimateTemplates() });
      const template = await readEstimateTemplate((url.searchParams.get('id') || '').trim());
      return template ? NextResponse.json({ template }) : templateDeletedResponse(404);
    }
    const siteId = (url.searchParams.get('siteId') || '').trim();
    const isSiteScoped = part === 'estimates' || url.searchParams.get('estimates') === 'site';

    if (part === 'estimates' && !siteId) {
      return NextResponse.json({ error: '현장을 먼저 선택해주세요.' }, { status: 400 });
    }

    const payload = await readEstimatePayload(request, {
      part,
      includeMaterials: url.searchParams.get('materials') !== 'skip',
      estimatesSiteId: isSiteScoped ? siteId : undefined,
    });
    return timedJson(payload, startedAt, part || (isSiteScoped ? 'site' : 'all'));
  } catch (error) {
    console.error('Estimate data fetch failed:', error);
    return NextResponse.json({ error: getErrorMessage(error, '견적 데이터를 불러오지 못했습니다.') }, { status: 500 });
  }
}

async function readEstimatePayload(request: Request, { part, includeMaterials, estimatesSiteId }: EstimateReadOptions) {
  const useFirestore = shouldUseFirestoreErp() && canUseFirestoreForRequest(request);

  if (part === 'materials') {
    if (useFirestore) {
      const data = await readEstimateMaterialsFromFirestore(request);
      return { ...data, materialSettings: decodeMaterialSettings(data.materialSettings) };
    }
    const data = await managerClient.fetch(`{ "materials": ${materialsGroq}, "materialSettings": ${materialSettingsGroq} }`);
    return { materials: data?.materials || [], materialsMeta: null, materialSettings: decodeMaterialSettings(data?.materialSettings) };
  }

  if (part === 'siteCards') {
    if (useFirestore) return readEstimateSiteCardsFromFirestore(request);
    const data = await managerClient.fetch(siteCardsGroq);
    return { sites: data?.sites || [], estimates: data?.estimates || [] };
  }

  if (part === 'estimates') {
    const siteId = estimatesSiteId || '';
    const estimates = useFirestore
      ? await readSiteEstimatesFromFirestore(request, siteId)
      : await managerClient.fetch(siteEstimatesGroq, { siteId });
    return { estimates: decodeEstimates(estimates), estimatesSiteId: siteId };
  }

  if (useFirestore) {
    return decodeEstimatePayload(await readEstimateDataFromFirestore(request, { includeMaterials, estimatesSiteId }));
  }

  const siteScoped = typeof estimatesSiteId === 'string';
  const scopedSiteId = siteScoped ? estimatesSiteId || String((await managerClient.fetch(newestSiteIdGroq)) || '') : '';
  const data = decodeEstimatePayload(
    await managerClient.fetch(estimateQuery({ siteScoped, includeMaterials }), siteScoped ? { siteId: scopedSiteId } : {}),
  );
  return {
    ...data,
    ...(siteScoped ? { estimatesSiteId: scopedSiteId } : {}),
    ...(includeMaterials ? {} : { materialsMeta: null }),
  };
}

// Server-Timing shows in the browser's network panel, so the cost of each variant can be checked against real data.
function timedJson(payload: unknown, startedAt: number, label: string) {
  const readMs = Date.now() - startedAt;
  const body = JSON.stringify(payload);
  const jsonMs = Date.now() - startedAt - readMs;
  console.info(`Estimate GET ${label}: ${Buffer.byteLength(body)} bytes, read ${readMs}ms, json ${jsonMs}ms`);
  return new NextResponse(body, {
    headers: {
      'Content-Type': 'application/json',
      'Server-Timing': `read;dur=${readMs}, json;dur=${jsonMs}`,
    },
  });
}

export async function POST(request: Request) {
  const access = requireManager(request, { anyOf: ['estimates'] });
  if (access.error) return access.error;

  try {
    const contentType = request.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      return await importMaterials(request);
    }

    const body = await request.json();
    const action = String(body?.action || '');

    if (action === 'saveEstimate') {
      return await saveEstimate(body, request);
    }

    if (action === 'deleteEstimate') {
      const id = String(body?.id || '').trim();
      if (!id) return NextResponse.json({ error: '삭제할 견적 버전을 선택해주세요.' }, { status: 400 });
      // A version that went to the 휴지통 with its site is read-only: a workspace left open elsewhere cannot delete it, so
      // restoring the site still brings it back.
      const trashedRefusal = () => NextResponse.json({ error: TRASHED_SITE_ESTIMATE_DELETE_REFUSED }, { status: 409 });
      if (shouldUseFirestoreErp() && canUseFirestoreForRequest(request)) {
        const stored = await readSiteEstimateFromFirestore(request, id);
        if (stored && !isActiveEstimate(stored)) return trashedRefusal();
        await deleteEstimateFromFirestore(request, id);
        return NextResponse.json({ ok: true });
      }
      if ((await checkSanityDocumentType(id, 'siteEstimate')) !== 'ok') {
        return NextResponse.json({ error: '삭제할 견적 버전을 찾을 수 없습니다.' }, { status: 404 });
      }
      const stored = await managerClient.fetch<{ deletedAt?: string } | null>('*[_id == $id][0]{deletedAt}', { id });
      if (stored && !isActiveEstimate(stored)) return trashedRefusal();
      await managerClient.delete(id);
      return NextResponse.json({ ok: true });
    }

    if (action === 'saveTemplate' || action === 'deleteTemplate') {
      const unavailable = templatesUnavailable();
      if (unavailable) return unavailable;
      if (action === 'deleteTemplate') {
        const id = String(body?.id || '').trim();
        if (!id) return NextResponse.json({ error: '삭제할 템플릿을 선택해 주세요.' }, { status: 400 });
        await deleteEstimateTemplate(id);
        return NextResponse.json({ ok: true });
      }
      return await saveTemplate(body?.template || {}, access.session.name);
    }

    if (action === 'saveMaterial') {
      return await saveMaterial(body?.material || {}, request, body?.estimateCategory);
    }

    if (action === 'updateMaterialSettings') {
      return await updateMaterialSettings(body || {}, request);
    }

    if (action === 'deleteMaterial') {
      const id = String(body?.id || '').trim();
      if (!id) return NextResponse.json({ error: '삭제할 자재를 선택해주세요.' }, { status: 400 });
      if (shouldUseFirestoreErp() && canUseFirestoreForRequest(request)) {
        await deleteMaterialFromFirestore(request, id);
        await touchEstimateMaterialMetaInFirestore(request);
      } else {
        if ((await checkSanityDocumentType(id, 'estimateMaterial')) !== 'ok') {
          return NextResponse.json({ error: '삭제할 자재를 찾을 수 없습니다.' }, { status: 404 });
        }
        await managerClient.delete(id);
      }
      const result = await changeMaterialSettings(request, (settings) => removeMaterialFromSettings(settings, id));
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: '지원하지 않는 견적 작업입니다.' }, { status: 400 });
  } catch (error) {
    console.error('Estimate save failed:', error);
    return NextResponse.json({ error: getErrorMessage(error, '견적 작업을 처리하지 못했습니다.') }, { status: 500 });
  }
}

async function saveEstimate(body: Record<string, unknown>, request: Request) {
  const siteId = String(body.siteId || '').trim();
  if (!siteId) return NextResponse.json({ error: '현장을 먼저 선택해주세요.' }, { status: 400 });

  const lines = Array.isArray(body.lines) ? normalizeLines(body.lines as EstimateLine[]) : [];
  const workLines = Array.isArray(body.workLines) ? normalizeWorkLines(body.workLines as WorkLine[]) : [];
  const schedule = Array.isArray(body.schedule) ? normalizeSchedule(body.schedule as ScheduleTask[]) : [];
  const purchaseOrders = Array.isArray(body.purchaseOrders) ? normalizePurchaseOrders(body.purchaseOrders as PurchaseOrder[]) : [];
  const purchaseOrderTemplatePresets = Array.isArray(body.purchaseOrderTemplatePresets) ? normalizePurchaseOrderTemplatePresets(body.purchaseOrderTemplatePresets as PurchaseOrderTemplatePreset[]) : [];
  const extraItems = Array.isArray(body.extraItems) ? normalizeExtraItems(body.extraItems as ExtraItem[]) : [];
  const legacyWorkSites = Array.isArray(body.legacyWorkSites) ? normalizeLegacyWorkSites(body.legacyWorkSites as LegacyWorkSite[]) : [];
  const legacyWorkbookFields = encodeLegacyWorkbooks(legacyWorkSites);
  const holidays = Array.isArray(body.holidays) ? normalizeHolidays(body.holidays) : [];
  const constructionStartDate = normalizeHolidays([body.constructionStartDate])[0] || '';
  const overheadRate = normalizeOverheadRate(body.overheadRate);
  const totals = calculateTotals(lines, workLines, extraItems, overheadRate);
  const now = new Date().toISOString();
  const existingId = typeof body.id === 'string' ? body.id.trim() : '';
  const versionType = normalizeVersionType(body.versionType);
  const versionLabel = String(body.versionLabel || defaultVersionLabel(versionType)).trim();
  const id = existingId || `siteEstimate-${hashId([siteId, versionType, versionLabel, now].join('|'))}`;

  const doc = {
    _id: id,
    _type: 'siteEstimate',
    siteId,
    siteTitle: String(body.siteTitle || '').trim(),
    customerName: String(body.customerName || '').trim(),
    versionType,
    versionLabel,
    linesJson: JSON.stringify(lines),
    workLinesJson: JSON.stringify(workLines),
    scheduleJson: JSON.stringify(schedule),
    holidaysJson: JSON.stringify(holidays),
    constructionStartDate,
    overheadRate,
    purchaseOrdersJson: JSON.stringify(purchaseOrders),
    purchaseOrderTemplatesJson: JSON.stringify(purchaseOrderTemplatePresets),
    extraItemsJson: JSON.stringify(extraItems),
    // 서류 출력 → 계약서's 계약 조건, in the shape app/lib/contract-document.ts reads back.
    contractJson: JSON.stringify(normalizeContractTerms(body.contractTerms)),
    // 서류 출력 → 공사안내문's typed 공사 범위 and 소음 예상일 (app/lib/site-notice.ts).
    noticeJson: JSON.stringify(normalizeNoticeTerms(body.noticeTerms)),
    // 서류 출력 → 세부내역서's 서비스 항목, listed after its 총합계 without amounts (app/lib/estimate-service-items.ts).
    serviceItemsJson: JSON.stringify(normalizeServiceItems(body.serviceItems)),
    ...legacyWorkbookFields,
    customerEstimateTotal: totals.customerEstimateTotal,
    executionCostTotal: totals.executionCostTotal,
    marginAmount: totals.marginAmount,
    marginRate: totals.marginRate,
    estimateExecutionCostTotal: totals.estimateExecutionCostTotal,
    estimatedMarginAmount: totals.estimatedMarginAmount,
    estimatedMarginRate: totals.estimatedMarginRate,
    actualExecutionCostTotal: totals.actualExecutionCostTotal,
    actualMarginAmount: totals.actualMarginAmount,
    actualMarginRate: totals.actualMarginRate,
    additionalCostTotal: totals.additionalCostTotal,
    memo: String(body.memo || '').trim(),
    createdAt: typeof body.createdAt === 'string' ? body.createdAt : now,
    updatedAt: now,
  };

  // An existing version saves only if it is still what the editor loaded (baseUpdatedAt); otherwise the page asks
  // whether to save a new version or reload, instead of one computer silently overwriting another's work. A version that
  // went to the 휴지통 with its site is refused ('trashed'), and so is a new version of a site in the 휴지통 or of a site
  // that cannot be found.
  const conflictOf = (stored: { updatedAt?: unknown; deletedAt?: unknown } | null) =>
    estimateSaveConflict(stored, { existingId, baseUpdatedAt: body.baseUpdatedAt });
  const useFirestore = shouldUseFirestoreErp() && canUseFirestoreForRequest(request);
  if (!existingId) {
    const refusal = newEstimateSiteRefusal(await readSiteTrashState(request, siteId, useFirestore));
    if (refusal) return NextResponse.json({ error: refusal }, { status: refusal === TRASHED_SITE_ESTIMATE_SAVE_REFUSED ? 409 : 404 });
  }
  // The editor keeps editing what it sent without reloading, so it gets the saved version back the way the list holds
  // it (legacy workbooks inline) and sends its updatedAt as the base of the next save.
  const record = decodeLegacyWorkbooksRecord(doc);

  if (useFirestore) {
    // Phone lines (spec 2026-11-24-phone-work-lines) that arrived while this editor was open are put back, with the
    // totals they change; the answer carries them so the editor shows them too.
    const seenIds = Array.isArray(body.seenWorkLineIds)
      ? new Set((body.seenWorkLineIds as unknown[]).filter((value): value is string => typeof value === 'string'))
      : null;
    const prepare = (stored: Record<string, unknown> | null) => {
      if (!stored || !existingId) return doc;
      const back = unseenPhoneLines(stored.workLinesJson, new Set(workLines.map((line) => line.id)), seenIds);
      if (back.length === 0) return doc;
      const merged = [...workLines, ...back];
      return { ...doc, workLinesJson: JSON.stringify(merged), ...workLineTotals(merged, totals) };
    };
    const { conflict, written } = await saveEstimateIfUnchangedInFirestore(doc, request, conflictOf, prepare);
    if (conflict) return estimateConflictResponse(conflict);
    return NextResponse.json({ record: written === doc ? record : decodeLegacyWorkbooksRecord(written) });
  }

  if (existingId && !(await isSanityIdWritable(existingId, 'siteEstimate', { allowNew: true }))) {
    return NextResponse.json({ error: '저장할 견적 버전이 올바르지 않습니다.' }, { status: 400 });
  }

  const stored = await managerClient.fetch<{ _rev?: string; updatedAt?: string; deletedAt?: string } | null>(`*[_id == $id][0]{_rev, updatedAt, deletedAt}`, { id });
  const conflict = conflictOf(stored);
  if (conflict) return estimateConflictResponse(conflict);
  try {
    if (stored?._rev) {
      const fields = Object.fromEntries(Object.entries(doc).filter(([key]) => key !== '_id' && key !== '_type'));
      await managerClient.patch(id).ifRevisionId(stored._rev).set(fields).commit();
    } else {
      await managerClient.create(doc);
    }
  } catch (error) {
    if (isSanityConflictError(error)) return estimateConflictResponse('changed');
    throw error;
  }
  return NextResponse.json({ record });
}

// 견적 템플릿 live in Firestore only and are read with the server service account.
function templatesUnavailable() {
  return shouldUseFirestoreErp() && canUseFirestoreOnServer()
    ? null
    : NextResponse.json({ error: '템플릿은 Firestore에서만 쓸 수 있어요.' }, { status: 400 });
}

function templateDeletedResponse(status: 404 | 409) {
  return NextResponse.json({ error: '삭제된 템플릿이에요.', conflict: 'deleted' }, { status });
}

async function saveTemplate(input: Record<string, unknown>, by: string) {
  const id = String(input.id || '').trim();
  try {
    const template = await saveEstimateTemplate({
      id,
      name: String(input.name || ''),
      lines: input.lines,
      baseUpdateTime: String(input.baseUpdateTime || ''),
      baseArea: input.baseArea,
      by,
    });
    return NextResponse.json({ template });
  } catch (error) {
    if (error instanceof EstimateTemplateInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    if (!isFirestoreConflictError(error)) throw error;
    if (id && !(await readEstimateTemplate(id))) return templateDeletedResponse(409);
    return NextResponse.json({ error: '다른 곳에서 먼저 고쳤어요.', conflict: 'changed' }, { status: 409 });
  }
}

// 'trashed' goes back without a conflict key: the page shows the message instead of offering to save a new version, which
// the site in the 휴지통 would refuse too.
function estimateConflictResponse(conflict: Exclude<EstimateSaveConflict, ''>) {
  if (conflict === 'trashed') return NextResponse.json({ error: TRASHED_SITE_ESTIMATE_SAVE_REFUSED }, { status: 409 });
  return NextResponse.json({ error: estimateSaveConflictMessage(conflict), conflict }, { status: 409 });
}

// The site a new version is saved to, as far as newEstimateSiteRefusal needs it: null when it cannot be found (견적 작업
// always saves to a site from its list), with deletedAt when it is in the 휴지통.
async function readSiteTrashState(request: Request, siteId: string, useFirestore: boolean): Promise<{ deletedAt?: unknown } | null> {
  return useFirestore
    ? await getOfficeRecordFromFirestore(request, 'site', siteId)
    : await managerClient.fetch<{ deletedAt?: string } | null>('*[_type == "officeSite" && _id == $id][0]{_id, deletedAt}', { id: siteId });
}

// Sanity answers 409 when ifRevisionId no longer matches or create finds the document already there.
function isSanityConflictError(error: unknown) {
  return Boolean(error && typeof error === 'object' && (error as { statusCode?: number }).statusCode === 409);
}

const LEGACY_WORKBOOKS_INLINE_LIMIT = 850000;

function encodeLegacyWorkbooks(legacyWorkSites: LegacyWorkSite[]) {
  const json = JSON.stringify(legacyWorkSites);
  if (json.length <= LEGACY_WORKBOOKS_INLINE_LIMIT) {
    return {
      legacyWorkbooksJson: json,
      legacyWorkbooksCompressedJson: '',
    };
  }

  return {
    legacyWorkbooksJson: '[]',
    legacyWorkbooksCompressedJson: gzipSync(Buffer.from(json, 'utf8')).toString('base64'),
  };
}

function decodeEstimatePayload(data: Record<string, unknown> | null | undefined): Record<string, unknown> {
  if (!data) return {};
  const decoded = { ...data, materialSettings: decodeMaterialSettings(data.materialSettings) };
  if (!Array.isArray(data.estimates)) return decoded;
  return { ...decoded, estimates: decodeEstimates(data.estimates) };
}

function decodeEstimates(estimates: unknown) {
  return Array.isArray(estimates) ? estimates.map((estimate) => decodeLegacyWorkbooksRecord(estimate as Record<string, unknown>)) : [];
}

type SettingsVersion = { exists: boolean; version: string };

// Read for a change: a failed read throws instead of looking like empty settings, and the version (Firestore
// updateTime or Sanity _rev) goes with it so the write can refuse to land on a newer copy.
async function readMaterialSettingsForUpdate(request: Request): Promise<{ settings: MaterialSettings; version: SettingsVersion }> {
  if (shouldUseFirestoreErp() && canUseFirestoreForRequest(request)) {
    const stored = await readEstimateMaterialSettingsForUpdate(request);
    return { settings: decodeMaterialSettings(stored?.record ?? null), version: { exists: Boolean(stored), version: stored?.updateTime || '' } };
  }
  const stored = await managerClient.fetch<Record<string, unknown> | null>(`*[_id == $id][0]{_rev, estimateCategoriesJson, estimateItemsJson, materialOrderJson}`, {
    id: MATERIAL_SETTINGS_ID,
  });
  return { settings: decodeMaterialSettings(stored), version: { exists: Boolean(stored), version: String(stored?._rev || '') } };
}

// Throws a conflict (FirestoreConflictError or a Sanity 409) when the settings changed after that read; nothing is written then.
async function writeMaterialSettingsIfUnchanged(settings: MaterialSettings, version: SettingsVersion, request: Request) {
  const fields = encodeMaterialSettingsFields(settings, new Date().toISOString());
  if (shouldUseFirestoreErp() && canUseFirestoreForRequest(request)) {
    await writeEstimateMaterialSettingsIfUnchanged(request, fields, version.exists ? version.version : null);
    return;
  }
  if (version.exists && version.version) {
    await managerClient.patch(MATERIAL_SETTINGS_ID).ifRevisionId(version.version).set(fields).commit();
    return;
  }
  await managerClient.create({ _id: MATERIAL_SETTINGS_ID, _type: 'estimateMaterialSettings', ...fields });
}

function changeMaterialSettings(request: Request, change: (settings: MaterialSettings) => MaterialSettingsChange) {
  return changeMaterialSettingsSafely(
    {
      read: () => readMaterialSettingsForUpdate(request),
      write: (settings, version) => writeMaterialSettingsIfUnchanged(settings, version, request),
      isConflict: (error) => isFirestoreConflictError(error) || isSanityConflictError(error),
    },
    change,
  );
}

async function updateMaterialSettings(body: Record<string, unknown>, request: Request) {
  const result = await changeMaterialSettings(request, (settings) => applyMaterialSettingsOp(settings, body));
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ materialSettings: result.settings });
}

// The client only reads legacyWorkbooksJson, so the compressed copy is dropped instead of being sent twice.
function decodeLegacyWorkbooksRecord(record: Record<string, unknown>) {
  const { legacyWorkbooksCompressedJson, ...rest } = record;
  const compressed = typeof legacyWorkbooksCompressedJson === 'string' ? legacyWorkbooksCompressedJson : '';
  if (!compressed) return rest;

  try {
    return {
      ...rest,
      legacyWorkbooksJson: gunzipSync(Buffer.from(compressed, 'base64')).toString('utf8'),
    };
  } catch {
    return rest;
  }
}

function normalizeVersionType(value: unknown): EstimateVersionType {
  const next = String(value || '').trim();
  if (next === 'revision' || next === 'final' || next === 'change') return next;
  return 'draft';
}

function defaultVersionLabel(versionType: EstimateVersionType) {
  const labels: Record<EstimateVersionType, string> = {
    draft: '초안',
    revision: '수정안',
    final: '최종안',
    change: '변경견적',
  };
  return labels[versionType];
}

async function saveMaterial(material: Record<string, unknown>, request: Request, estimateCategory?: unknown) {
  const name = String(material.name || '').trim();
  if (!name) return NextResponse.json({ error: '품명을 입력해주세요.' }, { status: 400 });

  const category = String(material.category || '').trim() || '미분류';
  const process = String(material.process || '').trim();
  const spec = String(material.spec || '').trim();
  const unit = String(material.unit || '').trim();
  const id = String(material._id || '').trim() || materialId(category, name, spec, unit);
  const now = new Date().toISOString();

  const doc: MaterialDoc = {
    _id: id,
    _type: 'estimateMaterial',
    category,
    process,
    name,
    spec,
    unit,
    unitPrice: toNumber(material.unitPrice),
    note: String(material.note || '').trim(),
    sourceSheet: String(material.sourceSheet || '직접 입력').trim(),
    updatedAt: now,
  };
  // Only a request that sends commonOptions changes them; without the field the Firestore merge keeps the stored list.
  const commonOptions = commonOptionsForSave(name, material.commonOptions);
  if (commonOptions) doc.commonOptions = commonOptions;
  // Likewise only a request that sends executionUnitPrice changes it, so a save from a page that has no 실행단가 field
  // keeps the stored one.
  if ('executionUnitPrice' in material) doc.executionUnitPrice = Math.max(0, toNumber(material.executionUnitPrice));

  let record: MaterialDoc = doc;
  if (shouldUseFirestoreErp() && canUseFirestoreForRequest(request)) {
    const stored = await saveMaterialToFirestore(doc, request);
    const storedOptions = sanitizeCommonOptions(stored?.commonOptions);
    if (storedOptions) record = { ...doc, commonOptions: storedOptions };
    await touchEstimateMaterialMetaInFirestore(request);
  } else {
    if (!(await isSanityIdWritable(id, 'estimateMaterial', { allowNew: true }))) {
      return NextResponse.json({ error: '저장할 자재가 올바르지 않습니다.' }, { status: 400 });
    }
    await managerClient.createOrReplace(doc);
  }

  if (typeof estimateCategory !== 'string') return NextResponse.json({ record });

  const result = await changeMaterialSettings(request, (settings) => linkMaterialToEstimateCategory(settings, id, estimateCategory));
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ record, materialSettings: result.settings });
}

async function importMaterials(request: Request) {
  const formData = await request.formData();
  const file = formData.get('file');

  if (!(file instanceof File)) {
    return NextResponse.json({ error: '업로드할 자재 단가 엑셀 파일을 선택해주세요.' }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  const now = new Date().toISOString();
  const docs = workbook.SheetNames.flatMap((sheetName) => parseSheet(workbook, sheetName, now));

  if (!docs.length) {
    return NextResponse.json({ error: '읽을 수 있는 자재 단가 항목을 찾지 못했습니다.' }, { status: 400 });
  }

  if (shouldUseFirestoreErp() && canUseFirestoreForRequest(request)) {
    for (const doc of docs) {
      await saveMaterialToFirestore(doc, request);
    }
    await touchEstimateMaterialMetaInFirestore(request, docs.length);
    const categories = Array.from(new Set(docs.map((doc) => doc.category))).sort();
    return NextResponse.json({ importedCount: docs.length, categories });
  }

  for (let index = 0; index < docs.length; index += 100) {
    const tx = managerClient.transaction();
    docs.slice(index, index + 100).forEach((doc) => tx.createOrReplace(doc));
    await tx.commit();
  }

  const categories = Array.from(new Set(docs.map((doc) => doc.category))).sort();
  return NextResponse.json({ importedCount: docs.length, categories });
}

function parseSheet(workbook: XLSX.WorkBook, sheetName: string, updatedAt: string): MaterialDoc[] {
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<Array<string | number>>(sheet, { header: 1, defval: '' });
  // Headers match without spaces ('실행 단가' is '실행단가'); '견적단가' may stand for '단가'.
  const label = (cell: unknown) => String(cell).replace(/\s+/g, '');
  const headerIndex = rows.findIndex((row) => row.some((cell) => label(cell) === '품명') && row.some((cell) => label(cell) === '단가' || label(cell) === '견적단가'));
  if (headerIndex < 0) return [];

  const headers = rows[headerIndex].map((cell) => label(cell));
  const column = (name: string) => headers.findIndex((header) => header === name);
  const nameIndex = column('품명');
  const specIndex = column('규격');
  const unitIndex = column('단위');
  const priceIndex = column('단가') >= 0 ? column('단가') : column('견적단가');
  // Optional: a sheet without it, or a blank cell, leaves that item's stored 실행단가 as it is.
  const executionPriceIndex = column('실행단가');
  const processIndex = column('공종');
  const noteIndex = column('비고');

  return rows
    .slice(headerIndex + 1)
    .map((row) => {
      const name = cleanCell(row[nameIndex]);
      const unitPrice = toNumber(row[priceIndex]);
      if (!name || unitPrice <= 0) return null;

      const category = cleanCell(row[processIndex]) || sheetName.trim() || '미분류';
      const spec = specIndex >= 0 ? cleanCell(row[specIndex]) : '';
      const unit = unitIndex >= 0 ? cleanCell(row[unitIndex]) : '';

      return {
        _id: materialId(category, name, spec, unit),
        _type: 'estimateMaterial',
        category,
        process: category,
        name,
        spec,
        unit,
        unitPrice,
        ...(executionPriceIndex >= 0 && String(row[executionPriceIndex] ?? '').trim() !== ''
          ? { executionUnitPrice: Math.max(0, toNumber(row[executionPriceIndex])) }
          : {}),
        note: noteIndex >= 0 ? cleanCell(row[noteIndex]) : '',
        sourceSheet: sheetName,
        updatedAt,
      };
    })
    .filter(Boolean) as MaterialDoc[];
}

function normalizeLines(lines: EstimateLine[]) {
  return lines
    .map((line, index) => {
      const quantity = toNumber(line.quantity);
      const customerUnitPrice = toNumber(line.customerUnitPrice);
      const executionUnitPrice = toNumber(line.executionUnitPrice);
      // A 참고사항 line keeps its 단가 but adds nothing to the totals (app/lib/estimate-reference.ts).
      const note = String(line.note || '').trim();
      return {
        id: line.id || `line-${Date.now()}-${index}`,
        space: String(line.space || '').trim(),
        category: String(line.category || '').trim(),
        process: String(line.process || '').trim(),
        name: String(line.name || '').trim(),
        spec: String(line.spec || '').trim(),
        unit: String(line.unit || '').trim(),
        quantity,
        customerUnitPrice,
        executionUnitPrice,
        customerAmount: Math.round(estimateLineAmount({ quantity, note }, customerUnitPrice)),
        executionAmount: Math.round(estimateLineAmount({ quantity, note }, executionUnitPrice)),
        note,
        commonName: Boolean(line.commonName),
        // The 자재 DB item the line was picked from (a template load follows its 단가); left out when there is none.
        ...(String(line.materialId || '').trim() ? { materialId: String(line.materialId).trim() } : {}),
        // 세부내역서에서 한 줄로: the 품명 the line was marked for (app/lib/estimate-detail-one-line.ts); left out when off.
        ...(typeof line.detailOneLine === 'string' && line.detailOneLine.trim() ? { detailOneLine: line.detailOneLine.trim().slice(0, 200) } : {}),
        // 세부내역서 표시 바꾸기 (app/lib/estimate-detail-display.ts); left out when nothing is set.
        ...(normalizeDetailDisplay(line.detailDisplay) ? { detailDisplay: normalizeDetailDisplay(line.detailDisplay) } : {}),
      };
    })
    // The page accepts a line with any of these filled in, so none of them may be dropped here.
    .filter((line) => line.name || line.space || line.category || line.process || line.note);
}

function normalizeSchedule(schedule: ScheduleTask[]) {
  return schedule
    .map((task, index) => ({
      id: task.id || `task-${Date.now()}-${index}`,
      name: String(task.name || '').trim(),
      startDate: String(task.startDate || '').trim(),
      endDate: String(task.endDate || '').trim(),
      durationDays: Math.max(1, Math.round(toNumber(task.durationDays) || 1)),
      progress: Math.max(0, Math.min(100, toNumber(task.progress))),
      color: normalizeColor(task.color),
      vendorId: String(task.vendorId || '').trim(),
      vendorName: String(task.vendorName || '').trim(),
      vendorPhone: String(task.vendorPhone || '').trim(),
      memo: String(task.memo || '').trim(),
      skipWeekends: task.skipWeekends === true,
    }))
    .filter((task) => task.name);
}

function normalizePurchaseOrders(orders: PurchaseOrder[]) {
  const defaultColumnLabels = {
    category: '구분',
    modelName: '모델명',
    spec: '규격',
    quantity: '수량',
    unit: '단위',
    unitPrice: '단가',
    amount: '금액',
  };
  const columnKeys = ['category', 'modelName', 'spec', 'quantity', 'unit', 'amount', 'note'];
  const alignValues = ['left', 'center', 'right'];
  const defaultVisibleColumns: Record<string, string[]> = {
    modelSpec: ['category', 'modelName', 'spec', 'quantity', 'unit', 'amount', 'note'],
    subType: ['category', 'modelName', 'quantity', 'unit'],
    doorSet: ['category', 'modelName', 'spec', 'unit', 'quantity', 'note'],
    custom: ['category', 'modelName', 'spec', 'quantity', 'unit', 'amount', 'note'],
  };

  return orders
    .map((order, index) => {
      const id = String(order.id || `purchase-${Date.now()}-${index}`).trim();
      const templateKey = ['modelSpec', 'subType', 'doorSet', 'custom'].includes(String(order.templateKey || ''))
        ? String(order.templateKey)
        : 'modelSpec';
      const columnLabels = Object.fromEntries(
        Object.entries({ ...defaultColumnLabels, ...(order.columnLabels || {}) }).map(([key, value]) => [key, String(value || '').trim() || defaultColumnLabels[key as keyof typeof defaultColumnLabels]]),
      );
      const visibleColumns = Array.isArray(order.visibleColumns)
        ? order.visibleColumns.map((column) => String(column || '')).filter((column) => columnKeys.includes(column))
        : [];
      const cellAlignments = Object.fromEntries(
        Object.entries(order.cellAlignments || {})
          .map(([key, value]) => [key, String(value || '').trim()])
          .filter(([key, value]) => columnKeys.includes(key) && alignValues.includes(value)),
      );
      const items = Array.isArray(order.items)
        ? order.items
            .map((item, itemIndex) => {
              const quantity = toNumber(item.quantity);
              const unitPrice = toNumber(item.unitPrice);
              return {
                id: String(item.id || `${id}-item-${itemIndex}`).trim(),
                category: String(item.category || '').trim(),
                modelName: String(item.modelName || '').trim(),
                vendorName: String(item.vendorName || '').trim(),
                spec: String(item.spec || '').trim(),
                unit: String(item.unit || '').trim(),
                quantity,
                unitPrice,
                amount: Math.round(quantity * unitPrice),
                note: String(item.note || '').trim(),
              };
            })
            .filter((item) => item.category || item.modelName || item.spec || item.quantity || item.unitPrice || item.note)
        : [];

      return {
        id,
        title: String(order.title || '').trim(),
        vendorName: String(order.vendorName || '').trim(),
        orderDate: String(order.orderDate || '').trim(),
        deliveryDate: String(order.deliveryDate || '').trim(),
        memo: String(order.memo || '').trim(),
        templateKey,
        doorModelName: String(order.doorModelName || '').trim(),
        doorFinish: String(order.doorFinish || '').trim(),
        doorBrand: String(order.doorBrand || '').trim(),
        columnLabels,
        visibleColumns: visibleColumns.length ? visibleColumns : defaultVisibleColumns[templateKey],
        columnWidths: typeof order.columnWidths === 'object' && order.columnWidths ? order.columnWidths : {},
        cellAlignments,
        mergeSameCategory: Boolean(order.mergeSameCategory),
        headerMergeLabel: String(order.headerMergeLabel || '').trim(),
        headerMergeColumns: Array.isArray(order.headerMergeColumns)
          ? order.headerMergeColumns.map((column) => String(column || '')).filter((column) => columnKeys.includes(column))
          : [],
        items,
        // 도어 발주서 / 마감 리스트 / 욕실 설비 발주서 (app/lib/purchase-forms.ts).
        ...(isPurchaseFormKind(order.formKind)
          ? { formKind: order.formKind, form: normalizePurchaseForm(order.formKind, order.form, () => `${id}-${Math.random().toString(36).slice(2, 10)}`) }
          : {}),
      };
    })
    // The untouched '새 발주서' the tab used to start with is not kept.
    .filter((order) => (order.title || order.vendorName || order.memo || order.items.length > 0 || 'formKind' in order) && !isBlankDefaultPurchaseOrder(order));
}

function normalizePurchaseOrderTemplatePresets(presets: PurchaseOrderTemplatePreset[]) {
  const defaultColumnLabels = {
    category: '구분',
    modelName: '모델명',
    spec: '규격',
    quantity: '수량',
    unit: '단위',
    unitPrice: '단가',
    amount: '금액',
  };
  const columnKeys = ['category', 'modelName', 'spec', 'quantity', 'unit', 'amount', 'note'];
  const alignValues = ['left', 'center', 'right'];
  const defaultVisibleColumns: Record<string, string[]> = {
    modelSpec: ['category', 'modelName', 'spec', 'quantity', 'unit', 'amount', 'note'],
    subType: ['category', 'modelName', 'quantity', 'unit'],
    doorSet: ['category', 'modelName', 'spec', 'unit', 'quantity', 'note'],
    custom: ['category', 'modelName', 'spec', 'quantity', 'unit', 'amount', 'note'],
  };

  return presets
    .map((preset, index) => {
      const templateKey = ['modelSpec', 'subType', 'doorSet', 'custom'].includes(String(preset.templateKey || ''))
        ? String(preset.templateKey)
        : 'custom';
      const visibleColumns = Array.isArray(preset.visibleColumns)
        ? preset.visibleColumns.map((column) => String(column || '')).filter((column) => columnKeys.includes(column))
        : [];
      const columnWidths = Object.fromEntries(
        Object.entries(preset.columnWidths || {})
          .map(([key, value]) => {
            const numericWidth = String(value || '').replace(/[^0-9.]/g, '');
            return [key, numericWidth || ''];
          })
          .filter(([key, value]) => columnKeys.includes(key) && value),
      );
      const cellAlignments = Object.fromEntries(
        Object.entries(preset.cellAlignments || {})
          .map(([key, value]) => [key, String(value || '').trim()])
          .filter(([key, value]) => columnKeys.includes(key) && alignValues.includes(value)),
      );

      return {
        id: String(preset.id || `purchase-template-${Date.now()}-${index}`).trim(),
        name: String(preset.name || `템플릿 ${index + 1}`).trim(),
        templateKey,
        columnLabels: Object.fromEntries(
          Object.entries({ ...defaultColumnLabels, ...(preset.columnLabels || {}) }).map(([key, value]) => [key, String(value || '').trim() || defaultColumnLabels[key as keyof typeof defaultColumnLabels]]),
        ),
        visibleColumns: visibleColumns.length ? visibleColumns : defaultVisibleColumns[templateKey],
        columnWidths,
        cellAlignments,
        mergeSameCategory: Boolean(preset.mergeSameCategory),
        headerMergeLabel: String(preset.headerMergeLabel || '').trim(),
        headerMergeColumns: Array.isArray(preset.headerMergeColumns)
          ? preset.headerMergeColumns.map((column) => String(column || '')).filter((column) => columnKeys.includes(column))
          : [],
      };
    })
    .filter((preset) => preset.name);
}

function normalizeLegacyWorkSites(sites: LegacyWorkSite[]) {
  return sites
    .map((site, index) => ({
      id: String(site.id || `legacy-${Date.now()}-${index}`).trim(),
      siteName: String(site.siteName || '').trim(),
      rows: Array.isArray(site.rows) ? normalizeWorkLines(site.rows) : [],
    }))
    .filter((site) => site.siteName || site.rows.length > 0);
}

function normalizeExtraItems(items: ExtraItem[]) {
  return items
    .map((item, index) => {
      const quantity = toNumber(item.quantity);
      const unitPrice = toNumber(item.unitPrice);
      return {
        id: String(item.id || `extra-${Date.now()}-${index}`).trim(),
        name: String(item.name || '').trim(),
        spec: String(item.spec || '').trim(),
        unit: String(item.unit || '').trim(),
        quantity,
        unitPrice,
        amount: Math.round(quantity * unitPrice),
        date: String(item.date || '').trim(),
        vendorName: String(item.vendorName || '').trim(),
        note: String(item.note || '').trim(),
      };
    })
    .filter((item) => item.name || item.spec || item.vendorName || item.quantity || item.unitPrice || item.note);
}

function normalizeHolidays(values: unknown[]) {
  return Array.from(
    new Set(
      values
        .map((value) => String(value || '').trim())
        .filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)),
    ),
  ).sort();
}

function normalizeColor(value: unknown) {
  const color = String(value || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#f1c76a';
}

function calculateTotals(
  lines: ReturnType<typeof normalizeLines>,
  workLines: ReturnType<typeof normalizeWorkLines>,
  extraItems: ReturnType<typeof normalizeExtraItems> = [],
  overheadRate = 0,
) {
  // The customer's estimate is the construction total plus its 공과잡비 (app/lib/estimate-overhead.ts), as on the PC.
  const constructionTotal = Math.round(lines.reduce((sum, line) => sum + Number(line.customerAmount || 0), 0));
  const customerEstimateTotal = constructionTotal + overheadAmount(constructionTotal, overheadRate);
  const estimateExecutionCostTotal = Math.round(lines.reduce((sum, line) => sum + Number(line.executionAmount || 0), 0));
  const additionalCostTotal = Math.round(extraItems.reduce((sum, item) => sum + Number(item.amount || 0), 0));
  const estimatedMarginAmount = customerEstimateTotal - estimateExecutionCostTotal;
  const estimatedMarginRate = customerEstimateTotal > 0 ? Math.round((estimatedMarginAmount / customerEstimateTotal) * 1000) / 10 : 0;
  // The 실행 part is shared with the phone's direct entry (app/lib/estimate-work-lines.ts).
  const actual = workLineTotals(workLines, { customerEstimateTotal, additionalCostTotal });

  return {
    customerEstimateTotal,
    executionCostTotal: actual.executionCostTotal,
    marginAmount: actual.marginAmount,
    marginRate: actual.marginRate,
    estimateExecutionCostTotal,
    estimatedMarginAmount,
    estimatedMarginRate,
    actualExecutionCostTotal: actual.actualExecutionCostTotal,
    actualMarginAmount: actual.actualMarginAmount,
    actualMarginRate: actual.actualMarginRate,
    additionalCostTotal,
  };
}

function materialId(category: string, name: string, spec: string, unit: string) {
  return `estimateMaterial-${hashId([category, name, spec, unit].join('|'))}`;
}

function cleanCell(value: unknown) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function toNumber(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const parsed = Number(String(value ?? '').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}
