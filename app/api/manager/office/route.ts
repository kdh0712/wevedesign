import { NextResponse, after } from 'next/server';
import { canReadOffice, canWriteOffice, filterOfficeData, hasAnyPermission } from '../../../lib/manager-permissions';
import { slimEstimateSchedules } from '../../../lib/dashboard-schedule';
import { OFFICE_TRACKED_COLLECTIONS, parseOfficeVersionsParam, readableOfficeCollections } from '../../../lib/office-changes';
import { assertSanityWriteConfigured, getOrCreateCategory, isSanityIdWritable, managerClient } from '../_utils';
import { requireManager } from '../_session';
import { dropBrowserSiteFields, stripServerOwnedSiteFields } from '../_site-fields';
import { shouldCloseLinkOnSave } from '../_progress-link-rules';
import { deleteProgressUpdate, isProgressStoreReady, listProgressUpdates, saveSiteProgressFields } from '../_progress-store';
import { deleteChatPhotos, deleteLiveSitePhotos, deletePlanPhotos, deleteProgressPhotos, deleteReceiptPhotos } from '../_progress-photo-storage';
import { deleteLiveSiteChoice } from '../_live-sites-store';
import { deleteChatOfSite, syncChatWithSite } from '../_site-chat';
import { deleteSiteNotesOfSite } from '../_site-notes';
import { deleteSiteMeasure } from '../_site-measure';
import { deletePlansOfSite } from '../_site-plans';
import { deleteReceiptsOfSite } from '../_site-receipts';
import { customerDeleteBlockedMessage, pickSitesToSync } from '../../../lib/customer-match';
import { buildProjectPatch, isSanityRevisionConflict, publishBlockReason } from '../../../lib/project-form';
import { readProjectOrder } from '../../../lib/project-order';
import { isTrashedProject, planProjectTrashBatch, projectTrashBlock, readProjectTrashAction, readProjectTrashIds } from '../../../lib/project-trash';
import {
  ESTIMATE_TRASH_FIELDS,
  SITE_ESTIMATE_COUNT_FAILED,
  deleteSiteForeverWithEstimates,
  estimateRestoreFields,
  estimateTrashFields,
  estimatesToDeleteWithSite,
  estimatesToRestoreWithSite,
  estimatesToTrashWithSite,
  restoreSiteWithEstimates,
  sweepLiveEstimates,
  trashSiteWithEstimates,
} from '../../../lib/site-estimate-trash';
import {
  canUseFirestoreForRequest,
  deleteEstimateFromFirestore,
  deleteOfficeRecordFromFirestore,
  getFirestoreDocument,
  getOfficeRecordFromFirestore,
  officeFirestoreCollections,
  patchOfficeRecordFields,
  queryFirestoreCollectionByField,
  readOfficeDataWithVersionsFromFirestore,
  readOfficeTrashFromFirestore,
  readSiteEstimateTrashRowsFromFirestore,
  saveOfficeRecordToFirestoreWithPrevious,
  setOfficeRecordTrashInFirestore,
  setSiteEstimateTrashFieldsInFirestore,
  setSiteTrashFieldsInFirestore,
  shouldUseFirestoreErp,
  type PrivateOfficeType,
} from '../firestore';

export const runtime = 'nodejs';

type OfficeType = 'consultation' | 'customer' | 'site' | 'sale' | 'inventory' | 'vendor' | 'project' | 'category';

const typeMap: Record<OfficeType, string> = {
  consultation: 'officeConsultation',
  customer: 'officeCustomer',
  site: 'officeSite',
  sale: 'officeSale',
  inventory: 'officeInventoryItem',
  vendor: 'officeVendor',
  project: 'project',
  category: 'category',
};

// The 시공 사례 list for the manager (홈페이지 > 시공 사례): with each photo's _key and order and the 시공 전 사진, so the editor
// can rename and reorder groups, remove photos and save them back (app/lib/project-form.ts).
const PROJECTS_QUERY = `*[_type == "project" && !(_id in path("drafts.**"))] | order(_createdAt desc)[0...200] {
    _id, _rev, title, description, location, siteType, area, year, materials, blogUrl, displayOrder, featured, isVisible, deletedAt, deletedBy, mainImagePosition, mainImagePositionX, mainImagePositionY,
    "mainImage": mainImage.asset->url,
    "mainImageAssetId": mainImage.asset->_id,
    "mainImageAlt": mainImage.alt,
    "beforeImage": beforeImage.asset->url,
    "beforeImageAssetId": beforeImage.asset->_id,
    "categoryId": category->_id,
    "categoryTitle": category->title,
    "galleryGroups": galleryGroups[] {
      _key, roomType, title, displayOrder,
      images[] {
        _key,
        "assetId": asset->_id,
        "url": asset->url,
        alt, caption, displayOrder
      }
    },
    "gallery": gallery[] {
      _key,
      "assetId": asset->_id,
      "url": asset->url,
      alt, caption, roomType, displayOrder
    }
  }`;

const query = `{
  "consultations": *[_type == "officeConsultation" && !defined(deletedAt)] | order(createdAt desc, _createdAt desc)[0...100] {
    _id, name, phone, email, siteType, propertyType, areaRange, homeStatus, reason, workScope, workDetail, budget, timeline,
    postcode, address, detailAddress, fullAddress, message, privacyAgreed, status, source, memo, createdAt
  },
  "customers": *[_type == "officeCustomer" && !defined(deletedAt)] | order(createdAt desc, _createdAt desc)[0...100] {
    _id, name, phone, email, chatRoomUrl, siteType, address, status, memo, contractAlimtalkSentAt, createdAt
  },
  "sites": *[_type == "officeSite" && !defined(deletedAt)] | order(createdAt desc, _createdAt desc)[0...200] {
    _id, title, customerName, customerPhone, customerId, consultationId, siteType, area, address, status, memo, createdAt
  },
  "estimates": *[_type == "siteEstimate" && !defined(deletedAt)] | order(updatedAt desc, _updatedAt desc)[0...300] {
    _id, siteId, siteTitle, customerName, versionType, versionLabel, customerEstimateTotal, executionCostTotal, marginAmount, marginRate, estimateExecutionCostTotal, estimatedMarginAmount, estimatedMarginRate, additionalCostTotal, linesJson, scheduleJson, holidaysJson, updatedAt, createdAt
  },
  "sales": *[_type == "officeSale" && !defined(deletedAt)] | order(paymentDate desc, createdAt desc, _createdAt desc)[0...1000] {
    _id, siteId, estimateId, customerName, projectTitle, amount, cost, status, paymentDate, memo, createdAt
  },
  "inventory": *[_type == "officeInventoryItem" && !defined(deletedAt)] | order(itemName asc)[0...200] {
    _id, itemName, category, quantity, unit, minQuantity, vendor, memo, createdAt
  },
  "vendors": *[_type == "officeVendor" && !defined(deletedAt)] | order(name asc)[0...100] {
    _id, name, manager, phone, service, status, memo, smsSenderId, createdAt
  },
  "categories": *[_type == "category"] | order(displayOrder asc, title asc) {
    _id, title, "slug": slug.current
  },
  "projects": ${PROJECTS_QUERY}
}`;

const publicQuery = `{
  "categories": *[_type == "category"] | order(displayOrder asc, title asc) {
    _id, title, "slug": slug.current
  },
  "projects": ${PROJECTS_QUERY}
}`;

const trashProjection = '{ _id, name, phone, title, customerName, projectTitle, amount, itemName, deletedAt, deletedBy, createdAt }';
// A site row also says how many estimate versions went to the 휴지통 with it and how many 영구 삭제 removes with it
// (app/lib/site-estimate-trash.ts).
const siteTrashProjection =
  '{ _id, name, phone, title, customerName, projectTitle, amount, itemName, deletedAt, deletedBy, createdAt, "trashedEstimateCount": count(*[_type == "siteEstimate" && trashedWithSite == ^._id && defined(deletedAt)]), "siteEstimateCount": count(*[_type == "siteEstimate" && (siteId == ^._id || trashedWithSite == ^._id)]) }';

const trashQuery = `{
  "consultations": *[_type == "officeConsultation" && defined(deletedAt)] | order(deletedAt desc)[0...200] ${trashProjection},
  "customers": *[_type == "officeCustomer" && defined(deletedAt)] | order(deletedAt desc)[0...200] ${trashProjection},
  "sites": *[_type == "officeSite" && defined(deletedAt)] | order(deletedAt desc)[0...200] ${siteTrashProjection},
  "sales": *[_type == "officeSale" && defined(deletedAt)] | order(deletedAt desc)[0...200] ${trashProjection},
  "inventory": *[_type == "officeInventoryItem" && defined(deletedAt)] | order(deletedAt desc)[0...200] ${trashProjection},
  "vendors": *[_type == "officeVendor" && defined(deletedAt)] | order(deletedAt desc)[0...200] ${trashProjection}
}`;

const emptyOfficeData = {
  consultations: [],
  customers: [],
  sites: [],
  estimates: [],
  sales: [],
  inventory: [],
  vendors: [],
};

async function readPublicData() {
  return managerClient.fetch(publicQuery).catch(() => ({ categories: [], projects: [] }));
}

const seoulDateKey = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);

const weekDateKeys = () => {
  const now = new Date();
  const seoulNow = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Seoul' }));
  const day = seoulNow.getDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;
  const monday = new Date(seoulNow);
  monday.setDate(seoulNow.getDate() + mondayOffset);

  const keys: string[] = [];
  for (let date = new Date(monday); date <= seoulNow; date.setDate(date.getDate() + 1)) {
    keys.push(seoulDateKey(date));
  }
  return keys;
};

async function getVisitStats() {
  const today = seoulDateKey(new Date());
  const weekDates = weekDateKeys();
  const rows = await managerClient
    .fetch<Array<{ date: string; count?: number }>>('*[_type == "siteVisitDaily" && date in $dates]{date,count}', { dates: weekDates })
    .catch(() => []);
  const todayCount = rows.find((row) => row.date === today)?.count || 0;
  const weekCount = rows.reduce((sum, row) => sum + Number(row.count || 0), 0);

  return {
    today,
    todayCount,
    weekCount,
    refreshSeconds: 30,
  };
}

// Site records leave this route without the server-owned progress fields (link code, enabled flag, lockout record).
// The Firestore readers already drop them; this also covers the Sanity paths and the 휴지통 list.
function withoutServerOwnedSiteFields<T extends Record<string, unknown>>(data: T): T {
  if (!Array.isArray(data.sites)) return data;
  const sites = data.sites.map((site: unknown) =>
    typeof site === 'object' && site !== null ? stripServerOwnedSiteFields(site as Record<string, unknown>) : site,
  );
  return { ...data, sites };
}

// Server-Timing shows in the browser's network panel and the log line in Vercel, so the dashboard payload
// (and how much of it is estimate lines) can be checked against real data.
function timedJson(rawPayload: Record<string, unknown>, startedAt: number, label: string) {
  const payload = withoutServerOwnedSiteFields(rawPayload);
  const readMs = Date.now() - startedAt;
  const body = JSON.stringify(payload);
  const jsonMs = Date.now() - startedAt - readMs;
  const estimates = Array.isArray(payload.estimates) ? (payload.estimates as Array<{ linesJson?: unknown }>) : [];
  const estimateBytes = Buffer.byteLength(JSON.stringify(estimates));
  const linesBytes = estimates.reduce(
    (sum, estimate) => sum + (typeof estimate.linesJson === 'string' ? Buffer.byteLength(estimate.linesJson) : 0),
    0,
  );
  console.info(
    `Office GET ${label}: ${Buffer.byteLength(body)} bytes, estimates ${estimates.length} versions ${estimateBytes} bytes (linesJson ${linesBytes}), read ${readMs}ms, json ${jsonMs}ms`,
  );
  return new NextResponse(body, {
    headers: {
      'Content-Type': 'application/json',
      'Server-Timing': `read;dur=${readMs}, json;dur=${jsonMs}`,
    },
  });
}

// What a session gets of the office lists: filterOfficeData, then each site's 공정표 kept only on its schedule version
// with the calendar's task fields, 업체 names only for accounts that may see estimates or vendors (업무 현황 공정 달력).
function officeDataFor<T extends Record<string, unknown>>(session: Parameters<typeof filterOfficeData>[0], data: T): T {
  const filtered = filterOfficeData(session, data);
  if (!Array.isArray(filtered.estimates)) return filtered;
  const showVendors = hasAnyPermission(session, ['estimates', 'vendors']);
  return { ...filtered, estimates: slimEstimateSchedules(filtered.estimates as Array<Record<string, unknown>>, { showVendors }) };
}

export async function GET(request: Request) {
  const access = requireManager(request);
  if (access.error) return access.error;
  const { session } = access;

  // ?siteEdit=<id>: one site as stored now and its customer's name and number, for 견적 작업's 현장 정보 수정 popup
  // (spec docs/superpowers/specs/2026-11-26-site-quick-edit-design.md).
  const siteEditParam = new URL(request.url).searchParams.get('siteEdit');
  if (siteEditParam !== null) return readSiteForQuickEdit(request, session, siteEditParam);

  // ?estimateCount=<id>: how many live estimate versions go to the 휴지통 with the site, for the 삭제 question.
  const estimateCountParam = new URL(request.url).searchParams.get('estimateCount');
  if (estimateCountParam !== null) return readSiteEstimateCount(request, session, estimateCountParam);

  const startedAt = Date.now();
  // The dashboard's periodic refresh sends scope=refresh: it keeps the portfolio (projects, categories) it has.
  const isRefresh = new URL(request.url).searchParams.get('scope') === 'refresh';
  // A refresh may send versions=<base64url JSON> from its last answer: then only the lists that changed are read.
  // Without it (or when it is invalid) everything is read.
  const knownVersions = isRefresh ? parseOfficeVersionsParam(new URL(request.url).searchParams.get('versions')) : null;
  const readPortfolio = () => (isRefresh ? Promise.resolve({}) : readPublicData());
  try {
    // ?view=trash lists the records in the 휴지통 instead of the dashboard data. Like the 휴지통 tab, it is admin-only.
    if (new URL(request.url).searchParams.get('view') === 'trash') {
      if (session.role !== 'admin') return NextResponse.json({ error: '총괄 관리자만 사용할 수 있습니다.' }, { status: 403 });
      const useFirestore = shouldUseFirestoreErp() && canUseFirestoreForRequest(request);
      const trash = useFirestore ? await readOfficeTrashFromFirestore(request) : await managerClient.fetch(trashQuery);
      return NextResponse.json(withoutServerOwnedSiteFields(trash));
    }

    if (shouldUseFirestoreErp()) {
      try {
        if (!canUseFirestoreForRequest(request)) {
          throw new Error('Firestore 인증 정보가 없습니다. Firebase 서비스 계정 환경변수 또는 Firebase 로그인 토큰을 확인해 주세요.');
        }

        // Lists this session cannot read are not read at all; filterOfficeData below would blank them anyway.
        const readable = readableOfficeCollections((list) => canReadOffice(session, list));
        const [officeData, publicData, visitStats] = await Promise.all([
          readOfficeDataWithVersionsFromFirestore(request, knownVersions, readable),
          readPortfolio(),
          getVisitStats(),
        ]);
        const listsRead = readable.length - (officeData.unchangedCollections?.length || 0);
        return timedJson(
          officeDataFor(session, { ...officeData, ...publicData, visitStats }),
          startedAt,
          `${isRefresh ? 'firestore refresh' : 'firestore'} (${listsRead}/${OFFICE_TRACKED_COLLECTIONS.length} lists)`,
        );
      } catch (firestoreError) {
        const warning = firestoreError instanceof Error ? firestoreError.message : 'Firestore 데이터를 불러오지 못했습니다.';
        console.error('Firestore office data fetch failed:', firestoreError);

        const [fallbackData, publicData, visitStats] = await Promise.all([
          managerClient.fetch(query).catch(() => null),
          readPortfolio(),
          getVisitStats(),
        ]);

        return timedJson(
          officeDataFor(session, {
            ...(fallbackData || emptyOfficeData),
            ...publicData,
            visitStats,
            storageWarning: `Firestore 연결 확인 필요: ${warning}`,
          }),
          startedAt,
          'sanity fallback',
        );
      }
    }

    const data = await managerClient.fetch(query);
    data.visitStats = await getVisitStats();
    if (isRefresh) {
      delete data.categories;
      delete data.projects;
    }
    return timedJson(officeDataFor(session, data), startedAt, isRefresh ? 'sanity refresh' : 'sanity');
  } catch (error) {
    console.error('Office data fetch failed:', error);
    return NextResponse.json({ error: getErrorMessage(error, '업무 데이터를 불러오지 못했습니다.') }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const access = requireManager(request);
  if (access.error) return access.error;

  try {
    const body = await request.json();
    if (body?.action === 'syncCustomerToSites') {
      if (!canWriteOffice(access.session, 'site')) return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });
      return await syncCustomerToSites(body);
    }

    const type = body?.type as OfficeType;
    const sanityType = typeMap[type];

    if (!sanityType) {
      return NextResponse.json({ error: '지원하지 않는 업무 데이터 유형입니다.' }, { status: 400 });
    }

    if (!canWriteOffice(access.session, type)) {
      return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });
    }

    const sanitized = sanitizeRecord(body?.data || {});
    // The progress link fields belong to /api/manager/progress and the 유입 경로 answer to the acquisition routes. A site form,
    // possibly opened before one of them changed, must not overwrite or revive them, so they are dropped before anything is
    // merged over the stored record.
    const cleanData = type === 'site' ? dropBrowserSiteFields(sanitized) : sanitized;
    const now = new Date().toISOString();
    const firestoreType = type as PrivateOfficeType;

    if (firestoreType in officeFirestoreCollections && shouldUseFirestoreErp() && canUseFirestoreForRequest(request)) {
      const { saved, previous } = await saveOfficeRecordToFirestoreWithPrevious(request, firestoreType, cleanData, body?.id ? String(body.id) : undefined);
      if (type === 'site') await closeProgressLinkWhenSiteDone(previous, saved);
      if (type === 'site') await renameChatRoomWithSite(previous, saved);
      // The stored site carries the progress link fields; the browser gets it back without them.
      const record = type === 'site' ? stripServerOwnedSiteFields(saved) : saved;
      return NextResponse.json({ record });
    }

    if (type === 'project') {
      if (body?.id && !(await isSanityIdWritable(String(body.id).replace(/^drafts\./, ''), 'project'))) {
        return NextResponse.json({ error: '수정할 프로젝트를 찾을 수 없습니다.' }, { status: 400 });
      }

      const sanityError = assertSanityWriteConfigured();
      if (sanityError) return sanityError;

      // [순서 저장] (spec docs/superpowers/specs/2026-11-27-project-order-drag-design.md): 보이는 순서 1, 2, 3 … from the
      // top, on every project and its draft, in one transaction.
      if (body?.action === 'setOrder') {
        const ids = readProjectOrder(body?.ids);
        if (!Array.isArray(ids)) return NextResponse.json({ error: ids.error }, { status: 400 });
        const found = await managerClient.fetch<Array<{ _id: string; displayOrder?: number }>>(
          '*[_type == "project" && _id in $ids]{_id, displayOrder}',
          { ids },
        );
        if (found.length !== ids.length) {
          return NextResponse.json({ error: '시공 사례 목록이 바뀌었습니다. 새로고침한 뒤 다시 정해 주세요.' }, { status: 409 });
        }
        // Only projects whose number changes are written, and their updatedAt stays: a reorder is not a content change
        // (sitemap lastModified, other tabs' save guard).
        const current = new Map(found.map((project) => [project._id, project.displayOrder]));
        const changed = ids.map((id, index) => ({ id, order: index + 1 })).filter(({ id, order }) => current.get(id) !== order);
        if (changed.length === 0) return NextResponse.json({ ok: true, changed: 0 });
        // Drafts are only visible in the raw perspective (the client's default since API v2025-02-19 is published).
        const draftIds = await managerClient.fetch<string[]>(
          '*[_id in $draftIds]._id',
          { draftIds: changed.map(({ id }) => `drafts.${id}`) },
          { perspective: 'raw' },
        );
        const transaction = managerClient.transaction();
        for (const { id, order } of changed) {
          transaction.patch(id, (patch) => patch.set({ displayOrder: order }));
          if (draftIds.includes(`drafts.${id}`)) transaction.patch(`drafts.${id}`, (patch) => patch.set({ displayOrder: order }));
        }
        await transaction.commit();
        return NextResponse.json({ ok: true, changed: changed.length });
      }

      // [선택] (spec docs/superpowers/specs/2026-11-27-project-trash-bulk-design.md): [휴지통으로 옮기기], [되돌리기] or
      // [완전히 삭제] on several projects (ids) at once, before the create below could take a request without an id. As
      // with one project, each project and its draft change together, and updatedAt stays. One another screen already
      // changed is skipped and counted.
      const batchAction = body?.ids !== undefined ? readProjectTrashAction(body?.action) : null;
      if (batchAction) {
        const ids = readProjectTrashIds(body?.ids);
        if (!Array.isArray(ids)) return NextResponse.json({ error: ids.error }, { status: 400 });
        const stored = await managerClient.fetch<Array<{ _id: string; deletedAt?: string }>>(
          '*[_type == "project" && _id in $ids]{_id, deletedAt}',
          { ids },
        );
        const plan = planProjectTrashBatch(batchAction, ids, stored, access.session.role === 'admin');
        if ('refused' in plan) return NextResponse.json({ error: plan.refused.error }, { status: plan.refused.status });
        // Drafts are only visible in the raw perspective (the client's default since API v2025-02-19 is published).
        const draftIds = await managerClient.fetch<string[]>(
          '*[_id in $draftIds]._id',
          { draftIds: plan.allowed.map((id) => `drafts.${id}`) },
          { perspective: 'raw' },
        );
        const targets = [...plan.allowed, ...draftIds];
        const transaction = managerClient.transaction();
        if (batchAction === 'deleteForever') {
          for (const id of targets) transaction.delete(id);
        } else if (batchAction === 'trash') {
          // Who deleted it comes from the signed session, not from anything the browser sends.
          const trash = { deletedAt: now, deletedBy: (access.session.name || access.session.loginId).slice(0, 80) };
          for (const id of targets) transaction.patch(id, (patch) => patch.set(trash));
        } else {
          for (const id of targets) transaction.patch(id, (patch) => patch.unset(['deletedAt', 'deletedBy']));
        }
        await transaction.commit();
        return NextResponse.json({ ok: true, done: plan.allowed.length, skipped: plan.skipped });
      }

      if (!body?.id) {
        const record = await managerClient.create({
          _type: 'project',
          ...cleanData,
          isVisible: false,
          createdAt: now,
          updatedAt: now,
        });
        return NextResponse.json({ record });
      }

      const projectId = String(body.id).replace(/^drafts\./, '');
      const draftId = `drafts.${projectId}`;
      // Drafts are only visible in the raw perspective (the client's default since API v2025-02-19 is published).
      const draft = await managerClient.fetch('*[_id == $draftId][0]{_id}', { draftId }, { perspective: 'raw' });

      // 휴지통 (spec docs/superpowers/specs/2026-11-27-project-trash-design.md): [삭제], [되돌리기] and [완전히 삭제]. The
      // project and its draft change together, so publishing the draft in Studio cannot bring a trashed project back.
      // updatedAt stays: a move to the 휴지통 is not a content change.
      const trashAction = readProjectTrashAction(body?.action);
      if (trashAction) {
        const stored = await managerClient.fetch<{ deletedAt?: string } | null>('*[_type == "project" && _id == $id][0]{deletedAt}', { id: projectId });
        const blocked = projectTrashBlock(trashAction, stored, access.session.role === 'admin');
        if (blocked) return NextResponse.json({ error: blocked.error }, { status: blocked.status });
        const ids = draft?._id ? [projectId, draftId] : [projectId];
        const transaction = managerClient.transaction();
        if (trashAction === 'deleteForever') {
          for (const id of ids) transaction.delete(id);
        } else if (trashAction === 'trash') {
          // Who deleted it comes from the signed session, not from anything the browser sends.
          const trash = { deletedAt: now, deletedBy: (access.session.name || access.session.loginId).slice(0, 80) };
          for (const id of ids) transaction.patch(id, (patch) => patch.set(trash));
        } else {
          for (const id of ids) transaction.patch(id, (patch) => patch.unset(['deletedAt', 'deletedBy']));
        }
        await transaction.commit();
        return NextResponse.json({ ok: true });
      }

      // 홈페이지에 공개 / 숨기기: publishing checks the stored project, whatever the screen thought.
      if (body?.action === 'setVisibility') {
        const isVisible = body?.isVisible === true;
        const stored = await managerClient.fetch<{ title?: string; categoryId?: string; mainImageAssetId?: string; deletedAt?: string } | null>(
          '*[_id == $id][0]{title, "categoryId": category._ref, "mainImageAssetId": mainImage.asset._ref, deletedAt}',
          { id: projectId },
        );
        // A project moved to the 휴지통 from another screen keeps the state it had, for [되돌리기].
        if (stored && isTrashedProject(stored)) {
          return NextResponse.json({ error: '휴지통에 있는 시공 사례입니다. 되돌린 뒤에 바꿔 주세요.' }, { status: 409 });
        }
        if (isVisible) {
          const blocked = publishBlockReason(stored || {});
          if (blocked) return NextResponse.json({ error: blocked }, { status: 400 });
        }
        const visibility = { isVisible, updatedAt: now };
        await managerClient.patch(projectId).set(visibility).commit();
        if (draft?._id) await managerClient.patch(draftId).set(visibility).commit();
        return NextResponse.json({ ok: true, isVisible });
      }

      // The 시공 사례 form: checked and turned into a Sanity patch (blank fields are removed, never saved as '' or 0).
      if (typeof body?.data !== 'object' || body.data === null) {
        return NextResponse.json({ error: '요청 형식이 올바르지 않습니다.' }, { status: 400 });
      }
      const built = buildProjectPatch(body.data);
      if (!built.ok) return NextResponse.json({ error: built.error }, { status: 400 });
      const updates = { ...built.patch.set, updatedAt: now };
      // The form rewrites every photo field, so it saves only on the version it was opened at: a tab left open while photos
      // were replaced elsewhere is told to reload instead of silently putting the old photos back.
      const rev = typeof body?.rev === 'string' ? body.rev : '';
      let record;
      try {
        const patch = managerClient.patch(projectId).set(updates).unset(built.patch.unset);
        record = await (rev ? patch.ifRevisionId(rev) : patch).commit();
      } catch (error) {
        if (isSanityRevisionConflict(error)) {
          return NextResponse.json({ error: '다른 곳에서 이 시공 사례가 바뀌었습니다. 새로고침한 뒤 다시 저장해 주세요.' }, { status: 409 });
        }
        throw error;
      }

      if (draft?._id) {
        await managerClient.patch(draftId).set(updates).unset(built.patch.unset).commit();
      }

      return NextResponse.json({ record });
    }

    if (type === 'category') {
      const sanityError = assertSanityWriteConfigured();
      if (sanityError) return sanityError;

      const title = String(cleanData.title || '').trim();
      if (!title) {
        return NextResponse.json({ error: '추가할 카테고리 이름을 입력해 주세요.' }, { status: 400 });
      }

      const record = await getOrCreateCategory(title);
      return NextResponse.json({ record });
    }

    if (body?.id && !(await isSanityIdWritable(String(body.id), sanityType))) {
      return NextResponse.json({ error: '수정할 항목을 찾을 수 없습니다.' }, { status: 400 });
    }

    const sanityError = assertSanityWriteConfigured();
    if (sanityError) return sanityError;

    const record = body?.id
      ? await managerClient.patch(String(body.id)).set({ ...cleanData, updatedAt: now }).commit()
      : await managerClient.create({ _type: sanityType, ...cleanData, createdAt: now, updatedAt: now });

    return NextResponse.json({ record });
  } catch (error) {
    console.error('Office data save failed:', error);
    return NextResponse.json({ error: getErrorMessage(error, '업무 데이터를 저장하지 못했습니다.') }, { status: 500 });
  }
}

// Moves an office record to the 휴지통 (sets deletedAt / deletedBy). With permanent: true, removes a record that is
// already in the 휴지통.
export async function DELETE(request: Request) {
  const access = requireManager(request);
  if (access.error) return access.error;

  try {
    const body = await request.json();
    const id = String(body?.id || '').trim();
    const type = String(body?.type || '').trim() as PrivateOfficeType;
    const permanent = body?.permanent === true;

    if (!id) {
      return NextResponse.json({ error: '삭제할 항목을 선택해 주세요.' }, { status: 400 });
    }

    if (!Object.hasOwn(officeFirestoreCollections, type)) {
      return NextResponse.json({ error: '삭제할 수 없는 항목입니다.' }, { status: 400 });
    }

    if (!canWriteOffice(access.session, type)) {
      return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });
    }

    // Moving to the 휴지통 follows the record type's permission; emptying it is admin-only like the 휴지통 tab.
    if (permanent && access.session.role !== 'admin') return NextResponse.json({ error: '총괄 관리자만 사용할 수 있습니다.' }, { status: 403 });

    const useFirestore = shouldUseFirestoreErp() && canUseFirestoreForRequest(request);

    // A customer with sites stays: the sites (trashed ones too, which could be restored) would point at nothing.
    if (type === 'customer') {
      const linked = await countCustomerSites(request, id, useFirestore);
      const blocked = customerDeleteBlockedMessage(linked.total, linked.trashed);
      if (blocked) return NextResponse.json({ error: blocked }, { status: 409 });
    }

    const existing = await findOfficeRecord(request, type, id, useFirestore);
    if (!existing) {
      return NextResponse.json({ error: '이미 삭제되었거나 찾을 수 없는 항목입니다.' }, { status: 404 });
    }

    if (!useFirestore && existing._type !== typeMap[type]) {
      return NextResponse.json({ error: '삭제할 수 없는 항목입니다.' }, { status: 400 });
    }

    if (!useFirestore) {
      const sanityError = assertSanityWriteConfigured();
      if (sanityError) return sanityError;
    }

    if (permanent) {
      if (!existing.deletedAt) {
        return NextResponse.json({ error: '휴지통에 있는 항목만 영구 삭제할 수 있습니다.' }, { status: 409 });
      }

      const deleteRecordForGood = async () => {
        // A site's customer progress records and their photos go with it; otherwise the photos would stay in the private
        // bucket with nothing pointing at them. Records first, then the site; the photos are removed after the answer
        // (a photo that cannot be deleted is only logged, as with a single record delete). Its staff notes and todos go too,
        // its 현장 영수증함 receipts with their photos, its 실측 도면 and 도면 그림, and its 현장 대화방 with every message and photo.
        if (type === 'site' && isProgressStoreReady()) {
          const updates = await listProgressUpdates(id);
          for (const update of updates) await deleteProgressUpdate(update._id);
          await deleteSiteNotesOfSite(id);
          await deleteSiteMeasure(id);
          // Removed as soon as nothing points at them: a later step that fails would leave them behind for good.
          const planPathnames = await deletePlansOfSite(id);
          if (planPathnames.length) after(() => deletePlanPhotos(planPathnames));
          const receiptPathnames = await deleteReceiptsOfSite(id);
          // Its place on the homepage (공사 안내문) with the photos uploaded for it.
          const livePathnames = await deleteLiveSiteChoice(id);
          await deleteChatOfSite(id, (pathnames) => after(() => deleteChatPhotos(pathnames)));
          const pathnames = updates.flatMap((update) => update.photos.map((photo) => photo.pathname));
          if (pathnames.length) after(() => deleteProgressPhotos(pathnames));
          if (receiptPathnames.length) after(() => deleteReceiptPhotos(receiptPathnames));
          if (livePathnames.length) after(() => deleteLiveSitePhotos(livePathnames));
        }

        if (useFirestore) await deleteOfficeRecordFromFirestore(request, type, id);
        else await managerClient.delete(id);
      };

      if (type !== 'site') {
        await deleteRecordForGood();
        return NextResponse.json({ ok: true });
      }

      // Every estimate version of the site (the ones that went to the 휴지통 with it and any left live) is deleted first, so
      // one that fails leaves the site in the 휴지통 and another 영구 삭제 finishes (app/lib/site-estimate-trash.ts).
      const estimateIds = estimatesToDeleteWithSite(await readSiteEstimateRows(request, id, 'siteId', useFirestore), id);
      const result = await deleteSiteForeverWithEstimates({
        estimateIds,
        deleteEstimate: (estimateId) => (useFirestore ? deleteEstimateFromFirestore(request, estimateId) : managerClient.delete(estimateId)),
        deleteSiteAndRecords: deleteRecordForGood,
      });
      if (!result.ok) {
        console.error('Site permanent delete stopped at its estimate versions:', result.cause);
        return NextResponse.json({ error: result.error }, { status: 500 });
      }
      return NextResponse.json({ ok: true, estimates: result.estimates });
    }

    const trash = {
      deletedAt: new Date().toISOString(),
      // Who deleted it comes from the signed session, not from anything the browser sends.
      deletedBy: (access.session.name || access.session.loginId).slice(0, 80),
    };

    if (type === 'site') return await trashSiteAndEstimates(request, id, trash, useFirestore);

    if (useFirestore) await setOfficeRecordTrashInFirestore(request, type, id, existing, trash);
    else await managerClient.patch(id).set(trash).commit();
    return NextResponse.json({ ok: true, ...trash });
  } catch (error) {
    console.error('Office data delete failed:', error);
    return NextResponse.json({ error: getErrorMessage(error, '업무 데이터를 삭제하지 못했습니다.') }, { status: 500 });
  }
}

// Restores an office record from the 휴지통.
export async function PATCH(request: Request) {
  // Restoring happens in the admin-only 휴지통 tab.
  const access = requireManager(request, { admin: true });
  if (access.error) return access.error;

  try {
    const body = await request.json();
    const id = String(body?.id || '').trim();
    const type = String(body?.type || '').trim() as PrivateOfficeType;

    if (!id || !Object.hasOwn(officeFirestoreCollections, type)) {
      return NextResponse.json({ error: '복구할 항목을 선택해 주세요.' }, { status: 400 });
    }

    const useFirestore = shouldUseFirestoreErp() && canUseFirestoreForRequest(request);

    const existing = await findOfficeRecord(request, type, id, useFirestore);
    if (!existing || (!useFirestore && existing._type !== typeMap[type])) {
      return NextResponse.json({ error: '복구할 항목을 찾을 수 없습니다. 이미 영구 삭제되었을 수 있습니다.' }, { status: 404 });
    }

    if (!useFirestore) {
      const sanityError = assertSanityWriteConfigured();
      if (sanityError) return sanityError;
    }

    if (type === 'site') return await restoreSiteAndEstimates(request, id, existing, useFirestore);

    if (useFirestore) await setOfficeRecordTrashInFirestore(request, type, id, existing, null);
    else await managerClient.patch(id).unset(['deletedAt', 'deletedBy']).commit();
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Office data restore failed:', error);
    return NextResponse.json({ error: getErrorMessage(error, '휴지통에서 복구하지 못했습니다.') }, { status: 500 });
  }
}

// The popup starts from the site as stored now (the page's list is read once, when it opens) and shows only the fields it
// edits; of the customer only the name and number. A trashed site or customer is not found; a customer that cannot be
// read comes back as customerError, so the site part can still be edited.
async function readSiteForQuickEdit(request: Request, session: Parameters<typeof canReadOffice>[0], rawId: string) {
  if (!canReadOffice(session, 'sites')) return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });
  const id = rawId.trim();
  if (!id) return NextResponse.json({ error: '현장을 찾을 수 없습니다.' }, { status: 404 });
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  try {
    const useFirestore = shouldUseFirestoreErp() && canUseFirestoreForRequest(request);
    const read = (type: 'site' | 'customer', docId: string, sanityType: string) =>
      useFirestore
        ? getOfficeRecordFromFirestore(request, type, docId)
        : managerClient.fetch<Record<string, unknown> | null>(`*[_type == $sanityType && _id == $id][0]`, { sanityType, id: docId });
    const stored = await read('site', id, typeMap.site);
    if (!stored || stored.deletedAt) return NextResponse.json({ error: '현장을 찾을 수 없습니다.' }, { status: 404 });
    const site = {
      _id: id,
      title: text(stored.title),
      siteType: text(stored.siteType),
      area: text(stored.area),
      address: text(stored.address),
      status: text(stored.status),
      memo: text(stored.memo),
      customerId: text(stored.customerId),
      customerName: text(stored.customerName),
      customerPhone: text(stored.customerPhone),
    };
    if (!site.customerId) return NextResponse.json({ site, customer: null });
    if (!canReadOffice(session, 'customers')) return NextResponse.json({ site, customer: null, customerError: '고객 정보를 볼 권한이 없습니다.' });
    try {
      const customer = await read('customer', site.customerId, typeMap.customer);
      if (!customer || customer.deletedAt) return NextResponse.json({ site, customer: null, customerError: '연결된 고객을 찾을 수 없습니다.' });
      return NextResponse.json({ site, customer: { _id: site.customerId, name: text(customer.name), phone: text(customer.phone) } });
    } catch (error) {
      console.error('Office customer read failed:', error);
      return NextResponse.json({ site, customer: null, customerError: getErrorMessage(error, '고객 정보를 불러오지 못했습니다.') });
    }
  } catch (error) {
    console.error('Office site read failed:', error);
    return NextResponse.json({ error: getErrorMessage(error, '현장 정보를 불러오지 못했습니다.') }, { status: 500 });
  }
}

// The stored record (Firestore) or its _type and trash state (Sanity); null when it does not exist.
async function findOfficeRecord(request: Request, type: PrivateOfficeType, id: string, useFirestore: boolean) {
  if (useFirestore) return getOfficeRecordFromFirestore(request, type, id);
  return managerClient.fetch<Record<string, unknown> | null>('*[_id == $id][0]{_type, deletedAt}', { id });
}

// Every site linked to the customer, trashed ones included (they can be restored).
async function countCustomerSites(request: Request, customerId: string, useFirestore: boolean) {
  if (useFirestore) {
    const sites = await queryFirestoreCollectionByField<{ deletedAt?: unknown }>(
      officeFirestoreCollections.site,
      'customerId',
      customerId,
      request.headers.get('x-firebase-token') || '',
    );
    return { total: sites.length, trashed: sites.filter((site) => Boolean(site.deletedAt)).length };
  }

  return managerClient.fetch<{ total: number; trashed: number }>(
    '{"total": count(*[_type == "officeSite" && customerId == $customerId]), "trashed": count(*[_type == "officeSite" && customerId == $customerId && defined(deletedAt)])}',
    { customerId },
  );
}

// After a customer edit in the 고객·현장 tab: copies the customer's new name and number to its other sites that carried the
// old number or none (pickSitesToSync). Only those two fields are written (masked), so nothing else on a site changes.
// Firestore only, with the server service account; a failure part way leaves the sites done so far, and calling it again
// is safe.
async function syncCustomerToSites(body: Record<string, unknown>) {
  if (!isProgressStoreReady()) {
    return NextResponse.json({ error: '고객 정보 반영은 Firestore에서만 할 수 있습니다.' }, { status: 400 });
  }
  const customerId = typeof body.customerId === 'string' ? body.customerId.trim() : '';
  if (!customerId) return NextResponse.json({ error: '고객을 찾을 수 없습니다.' }, { status: 404 });

  const customer = await getFirestoreDocument<{ name?: unknown; phone?: unknown; deletedAt?: unknown }>(officeFirestoreCollections.customer, customerId);
  if (!customer || customer.deletedAt) return NextResponse.json({ error: '고객을 찾을 수 없습니다.' }, { status: 404 });

  const sites = await queryFirestoreCollectionByField<{ _id: string; customerId?: string; customerPhone?: string; deletedAt?: unknown }>(
    officeFirestoreCollections.site,
    'customerId',
    customerId,
  );
  const targets = pickSitesToSync(sites, customerId, body.previousPhone);
  const fields = {
    customerName: typeof customer.name === 'string' ? customer.name : '',
    customerPhone: typeof customer.phone === 'string' ? customer.phone : '',
  };

  let updated = 0;
  for (const site of targets) {
    try {
      await patchOfficeRecordFields('site', site._id, fields);
      updated += 1;
    } catch (error) {
      console.error('Customer sync to a site failed:', error);
      return NextResponse.json({ error: '일부 현장에 반영하지 못했습니다. 다시 시도해 주세요.', updated }, { status: 500 });
    }
  }
  return NextResponse.json({ updated });
}

// A site's estimate versions with only their site and trash fields: by siteId (its versions, live or not) or by
// trashedWithSite (the ones that went to the 휴지통 with it). The rules in app/lib/site-estimate-trash.ts pick from these,
// on both storage paths.
async function readSiteEstimateRows(request: Request, siteId: string, by: 'siteId' | 'trashedWithSite', useFirestore: boolean) {
  if (useFirestore) return readSiteEstimateTrashRowsFromFirestore(request, by, siteId);
  return managerClient.fetch<Array<Record<string, unknown>>>(
    `*[_type == "siteEstimate" && ${by} == $siteId]{ _id, siteId, deletedAt, deletedBy, trashedWithSite }`,
    { siteId },
  );
}

// Asked right before the 삭제 question by anyone who may delete sites, so the question counts every live version that goes
// too, also for an account that does not receive the estimate lists. One query on the site's versions, never on a refresh.
async function readSiteEstimateCount(request: Request, session: Parameters<typeof canWriteOffice>[0], rawId: string) {
  if (!canWriteOffice(session, 'site')) return NextResponse.json({ error: '권한이 없습니다.' }, { status: 403 });
  const id = rawId.trim();
  if (!id) return NextResponse.json({ error: '현장을 찾을 수 없습니다.' }, { status: 404 });
  try {
    const useFirestore = shouldUseFirestoreErp() && canUseFirestoreForRequest(request);
    const rows = await readSiteEstimateRows(request, id, 'siteId', useFirestore);
    return NextResponse.json({ count: estimatesToTrashWithSite(rows, id).length });
  } catch (error) {
    console.error('Site estimate count failed:', error);
    return NextResponse.json({ error: SITE_ESTIMATE_COUNT_FAILED }, { status: 500 });
  }
}

// 현장 → 휴지통 with its live estimate versions: each gets the site's deletedAt and deletedBy and trashedWithSite = the site.
// Sanity: one transaction. Firestore: the versions first, then the site; if the site (or a version) cannot be written the
// versions tried are put back (trashSiteWithEstimates explains the order). On both paths a version saved while this ran is
// moved afterwards too (sweepLiveEstimates).
async function trashSiteAndEstimates(
  request: Request,
  siteId: string,
  trash: { deletedAt: string; deletedBy: string },
  useFirestore: boolean,
) {
  const liveEstimateIds = async () => estimatesToTrashWithSite(await readSiteEstimateRows(request, siteId, 'siteId', useFirestore), siteId);
  const estimateIds = await liveEstimateIds();
  if (!useFirestore) {
    const transaction = managerClient.transaction();
    for (const estimateId of estimateIds) transaction.patch(estimateId, (patch) => patch.set(estimateTrashFields(trash, siteId)));
    transaction.patch(siteId, (patch) => patch.set(trash));
    await transaction.commit();
    const sweep = await sweepLiveEstimates({
      liveEstimateIds,
      trashEstimate: (estimateId) => managerClient.patch(estimateId).set(estimateTrashFields(trash, siteId)).commit(),
    });
    logSiteTrashLeftovers(siteId, sweep);
    return NextResponse.json({ ok: true, ...trash, estimates: estimateIds.length + sweep.swept });
  }

  const result = await trashSiteWithEstimates({
    estimateIds,
    trashEstimate: (estimateId) => setSiteEstimateTrashFieldsInFirestore(request, estimateId, estimateTrashFields(trash, siteId)),
    untrashEstimate: (estimateId) => setSiteEstimateTrashFieldsInFirestore(request, estimateId, estimateRestoreFields()),
    trashSite: () => setSiteTrashFieldsInFirestore(request, siteId, trash),
    siteIsTrashed: async () => Boolean((await getOfficeRecordFromFirestore(request, 'site', siteId))?.deletedAt),
    liveEstimateIds,
  });
  if (!result.ok) {
    console.error('Site trash failed:', result.cause, result.stillHidden.length ? `versions left in the 휴지통: ${result.stillHidden.join(', ')}` : '');
    return NextResponse.json({ error: result.error }, { status: 500 });
  }
  logSiteTrashLeftovers(siteId, result);
  await syncChatWithSite(siteId, { hidden: true });
  return NextResponse.json({ ok: true, ...trash, estimates: result.estimates });
}

// The site is in the 휴지통 either way, so these are only logged; 영구 삭제 removes a version left live with the site.
function logSiteTrashLeftovers(siteId: string, outcome: { siteWriteError?: unknown; unswept?: string[]; sweepError?: unknown }) {
  if (outcome.siteWriteError) {
    console.warn(`Site ${siteId}: the trash write answered with an error, but the site is in the 휴지통:`, outcome.siteWriteError);
  }
  if (outcome.sweepError) {
    const ids = outcome.unswept?.length ? `: ${outcome.unswept.join(', ')}` : '';
    console.error(`Site ${siteId} is in the 휴지통, but estimate versions saved meanwhile may still be live${ids}`, outcome.sweepError);
  }
}

// 복구 of a site: the site, then exactly the versions marked trashedWithSite = the site. On a site that is already live it
// only retries the versions still in the 휴지통, so a second 복구 finishes one that stopped part way.
async function restoreSiteAndEstimates(request: Request, siteId: string, existing: Record<string, unknown>, useFirestore: boolean) {
  const estimateIds = estimatesToRestoreWithSite(await readSiteEstimateRows(request, siteId, 'trashedWithSite', useFirestore), siteId);
  if (!useFirestore) {
    const transaction = managerClient.transaction();
    transaction.patch(siteId, (patch) => patch.unset(['deletedAt', 'deletedBy']));
    for (const estimateId of estimateIds) transaction.patch(estimateId, (patch) => patch.unset([...ESTIMATE_TRASH_FIELDS]));
    await transaction.commit();
    return NextResponse.json({ ok: true, estimates: estimateIds.length });
  }

  const result = await restoreSiteWithEstimates({
    siteTrashed: Boolean(existing.deletedAt),
    estimateIds,
    restoreSite: () => setSiteTrashFieldsInFirestore(request, siteId, null),
    restoreEstimate: (estimateId) => setSiteEstimateTrashFieldsInFirestore(request, estimateId, estimateRestoreFields()),
  });
  // The site itself is live again even when some of its estimate versions are not.
  await syncChatWithSite(siteId, { hidden: false });
  if (!result.ok) {
    console.error(`Site restore left estimate versions in the 휴지통: ${result.failed.join(', ')}`, result.cause);
    return NextResponse.json({ error: result.error, partial: true }, { status: 500 });
  }
  return NextResponse.json({ ok: true, estimates: result.estimates });
}

// A site saved into 완료 closes its customer progress link. The site is already saved, so a failure here is logged and never
// turned into a save error. Only the move into 완료 closes it: staff can switch a finished site's link back on by hand.
async function closeProgressLinkWhenSiteDone(previous: Record<string, unknown> | null, saved: Record<string, unknown>) {
  const siteId = typeof saved._id === 'string' ? saved._id : '';
  const previousStatus = typeof previous?.status === 'string' ? previous.status : undefined;
  const nextStatus = typeof saved.status === 'string' ? saved.status : undefined;
  const wasEnabled = typeof previous?.progressEnabled === 'boolean' ? previous.progressEnabled : undefined;
  if (!siteId || !shouldCloseLinkOnSave(previousStatus, nextStatus, wasEnabled)) return;

  try {
    await saveSiteProgressFields(siteId, { progressEnabled: false });
  } catch (error) {
    console.error('Progress link close failed after the site was saved:', error);
  }
}

// The 현장 대화방 list keeps a copy of the site's name.
async function renameChatRoomWithSite(previous: Record<string, unknown> | null, saved: Record<string, unknown>) {
  if (!previous || previous.title === saved.title || typeof saved._id !== 'string') return;
  await syncChatWithSite(saved._id, { title: typeof saved.title === 'string' ? saved.title : '' });
}

function sanitizeRecord(value: Record<string, unknown>) {
  // deletedAt / deletedBy change only through DELETE (휴지통) and PATCH (복구).
  const blocked = new Set(['_id', '_type', '_createdAt', '_updatedAt', '_rev', 'deletedAt', 'deletedBy']);
  const clean: Record<string, unknown> = {};

  for (const [key, item] of Object.entries(value)) {
    if (blocked.has(key)) continue;
    if (typeof item === 'string') clean[key] = item.trim();
    else clean[key] = item;
  }

  return clean;
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}
