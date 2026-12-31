'use client';

import { ClipboardPlus, LogOut, RefreshCw, Settings } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type TouchEvent } from 'react';
import type { PushTopic } from '../../lib/push-topics';
import { visibleMobileTabs, type MobileConsultation, type MobileOverview, type MobileTab } from '../../lib/mobile-overview';
import type { CustomerEstimateView } from '../../lib/mobile-estimate';
import { withNewTicks, withSiteTodos, withTodoDone, type SiteNote, type TodoTick } from '../../lib/site-notes';
import type { ProgressUpdateView } from '../../lib/site-progress';
import { createProgressApi } from '../progress-manager';
import { createPhoneWorkLineApi, createReceiptApi } from '../receipt-api';
import { createSiteMeasureApi } from '../site-measure-api';
import { createSitePlansApi } from '../site-plans-api';
import { createSiteNotesApi, onSiteNotesChanged } from '../site-notes-api';
import { ChatPhotoViewer, type ViewedPhotos } from '../chat/chat-photo-viewer';
import { useChatClient, useChatState } from '../chat/use-chat';
import { ChatRoomScreen, ChatTab } from './chat-tab';
import { ConsultationsTab, type ConsultationChange } from './consultations-tab';
import { LoginScreen } from './login-screen';
import {
  createBackGuard,
  freshScreen,
  LEAVE_PLAN_CONFIRM,
  LEAVE_REPORT_CONFIRM,
  PLAN_BUSY_NOTICE,
  openSiteFrom,
  REPORT_BUSY_NOTICE,
  reportLeaveDecision,
  selectSite,
} from './mobile-screen';
import {
  createMobileSession,
  MobileSessionError,
  sameSessionUser,
  sendWithSession,
  type ActiveSession,
  type KeyValueStorage,
  type MobileSession,
} from './mobile-session';
import { Notice, TabBar } from './mobile-ui';
import { clearChatAlert, createPhoneAlerts, SERVICE_WORKER_SCOPE, SERVICE_WORKER_URL } from './phone-alerts';
import { LEAVE_RECEIPT_CONFIRM, WorkLineSheet } from './work-line-sheet';
import { ReportTab } from './report-tab';
import { ScheduleTab } from './schedule-tab';
import { SettingsScreen } from './settings-screen';
import { SitesTab, type SiteView } from './sites-tab';
import { TodayTab } from './today-tab';

// The staff phone app (specs 2026-10-20-staff-mobile-app and 2026-10-21-staff-app-notes-schedule-estimate). One page, six tabs; the data
// comes from GET /api/manager/mobile/overview and is read again when the app comes back after 5 minutes or on pull-down.

const RELOAD_AFTER_MS = 5 * 60 * 1000;
const PULL_TRIGGER_PX = 70;
// A phone alert is put on screen by the service worker while the page hears of it; it is cleared a moment later.
const ALERT_SHOWN_MS = 1500;
// How often the 대화 unread total is read while the app is on screen.
const CHAT_TOTAL_MS = 60 * 1000;
const NETWORK_ERROR = '연결이 불안정합니다.';
const SIGNED_OUT_NOTICE = '로그인이 끝났어요. 다시 로그인해 주세요.';

// localStorage can throw (private mode, blocked storage); the app then simply asks for a login each time.
const safeLocalStorage = (): KeyValueStorage => ({
  getItem: (key) => {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: (key, value) => {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Not kept: the next app start asks for a login again.
    }
  },
  removeItem: (key) => {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Nothing stored to remove.
    }
  },
});

type Phase = 'starting' | 'login' | 'ready' | 'offline';

const newestFirst = (a: ProgressUpdateView, b: ProgressUpdateView) =>
  a.reportDate < b.reportDate ? 1 : a.reportDate > b.reportDate ? -1 : a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;

// Leaving the site screen drops a 도면 사진 that is not saved yet, so it asks; while it is being saved the screen stays.
function leavePlanOk({ dirty, busy }: { dirty: boolean; busy: boolean }): boolean {
  if (busy) window.alert(PLAN_BUSY_NOTICE);
  return !busy && (!dirty || window.confirm(LEAVE_PLAN_CONFIRM));
}

export default function StaffAppPage() {
  const [mobile, setMobile] = useState<MobileSession | null>(null);
  const [phase, setPhase] = useState<Phase>('starting');
  const [loginNotice, setLoginNotice] = useState('');
  const [startError, setStartError] = useState('');
  const [user, setUser] = useState<ActiveSession['user'] | null>(null);
  const [overview, setOverview] = useState<MobileOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(() => freshScreen().loadError);
  const [tab, setTab] = useState<MobileTab>(() => freshScreen().tab);
  const [siteId, setSiteId] = useState<string | null>(() => freshScreen().siteId);
  const [reportSiteId, setReportSiteId] = useState<string | null>(() => freshScreen().reportSiteId);
  const [reportDirty, setReportDirty] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [menuOpen, setMenuOpen] = useState(false);
  // 설정 (the gear beside the name): the alert switches of this phone, over every tab.
  const [settingsOpen, setSettingsOpen] = useState(false);
  // 실행내역서 등록 (specs 2026-11-24-site-receipts, 2026-11-24-phone-work-lines): a sheet over every tab, opened by its button.
  const [receiptOpen, setReceiptOpen] = useState(false);
  const receiptStateRef = useRef({ dirty: false, busy: false });
  // A 도면 사진 picked on the site screen; the section resets it when it is saved, dropped or left.
  const planDraftRef = useRef({ dirty: false, busy: false });
  // 현장 대화방 (spec 2026-12-23-site-chat): the open room lies over every tab, a photo of it over the room.
  const [chatRoomId, setChatRoomId] = useState<string | null>(null);
  const [chatPhotos, setChatPhotos] = useState<ViewedPhotos | null>(null);
  const [pull, setPull] = useState(0);
  const loadedAtRef = useRef(0);
  // The tab a site detail was opened from (오늘 or 일정), where the back button returns.
  const siteOriginRef = useRef<MobileTab | null>(null);
  const pullStartRef = useRef<number | null>(null);

  useEffect(() => setMobile(createMobileSession({ storage: safeLocalStorage() })), []);

  const signedOut = useCallback((notice = SIGNED_OUT_NOTICE) => {
    const screen = freshScreen();
    setUser(null);
    setOverview(null);
    setTab(screen.tab);
    setSiteId(screen.siteId);
    setReportSiteId(screen.reportSiteId);
    setLoadError(screen.loadError);
    setReportDirty(false);
    setReportBusy(false);
    siteOriginRef.current = null;
    setMenuOpen(false);
    setSettingsOpen(false);
    setReceiptOpen(false);
    setChatRoomId(null);
    setChatPhotos(null);
    setLoginNotice(notice);
    setPhase('login');
  }, []);

  // A refresh re-reads the account, so new or removed permissions reach the tabs without restarting the app.
  const applySession = useCallback((session: ActiveSession) => {
    setUser((current) => (sameSessionUser(current, session.user) ? current : session.user));
  }, []);

  // A fresh session for every request; null means the phone has to log in again.
  const ensureSession = useCallback(async () => {
    if (!mobile) throw new MobileSessionError(NETWORK_ERROR, 0);
    const session = await mobile.current();
    if (!session) {
      signedOut();
      throw new MobileSessionError(SIGNED_OUT_NOTICE, 401);
    }
    applySession(session);
    return session;
  }, [mobile, signedOut, applySession]);

  // A 401 gets one forced refresh and a second try; refused again, the phone is logged out (its device ended too).
  const authedFetch = useCallback(
    async (url: string, init: RequestInit = {}) => {
      if (!mobile) throw new MobileSessionError(NETWORK_ERROR, 0);
      const send = async (session: ActiveSession) => {
        try {
          return await fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${session.token}` } });
        } catch {
          throw new MobileSessionError(NETWORK_ERROR, 0);
        }
      };
      const response = await sendWithSession(mobile, send, applySession);
      if (!response) {
        signedOut();
        throw new MobileSessionError(SIGNED_OUT_NOTICE, 401);
      }
      const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok) {
        throw new MobileSessionError(typeof data.error === 'string' ? data.error : `요청을 처리하지 못했습니다. (HTTP ${response.status})`, response.status);
      }
      return data;
    },
    [mobile, signedOut, applySession],
  );

  const ticksRef = useRef(new Map<string, TodoTick>());
  const loadOverview = useCallback(async () => {
    setLoading(true);
    const askedAt = Date.now();
    try {
      const data = (await authedFetch('/api/manager/mobile/overview')) as unknown as MobileOverview;
      // 할 일 that could not be read this time stay as they were.
      setOverview((current) =>
        withNewTicks(data.todosFailed && current ? { ...data, openTodoCounts: current.openTodoCounts, myTodos: current.myTodos } : data, ticksRef.current, askedAt),
      );
      setLoadError('');
      loadedAtRef.current = Date.now();
      setNowMs(Date.now());
    } catch (error) {
      // The last screen stays; only a banner says the refresh failed.
      if (!(error instanceof MobileSessionError && error.status === 401)) {
        setLoadError(error instanceof Error ? error.message : NETWORK_ERROR);
      }
    } finally {
      setLoading(false);
    }
  }, [authedFetch]);

  const start = useCallback(async () => {
    if (!mobile) return;
    if (!mobile.hasDevice()) {
      setPhase('login');
      return;
    }
    setPhase('starting');
    try {
      const session = await mobile.current();
      if (!session) {
        signedOut();
        return;
      }
      setUser(session.user);
      setPhase('ready');
    } catch (error) {
      // A server answer (e.g. the account could not be checked) is shown as written; no answer at all is a connection problem.
      setStartError(error instanceof MobileSessionError && error.status > 0 ? error.message : `${NETWORK_ERROR} 인터넷 연결을 확인해 주세요.`);
      setPhase('offline');
    }
  }, [mobile, signedOut]);

  useEffect(() => {
    void start();
  }, [start]);

  useEffect(() => {
    if (phase === 'ready') void loadOverview();
  }, [phase, loadOverview]);

  // The push alert service worker (alerts only, no cache). Registering again is harmless; a failure only shows in the
  // alert switches in 설정, which register again when alerts are turned on.
  useEffect(() => {
    if (phase !== 'ready' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register(SERVICE_WORKER_URL, { scope: SERVICE_WORKER_SCOPE }).catch(() => undefined);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'ready') return;
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      setNowMs(Date.now());
      if (Date.now() - loadedAtRef.current >= RELOAD_AFTER_MS) void loadOverview();
    };
    document.addEventListener('visibilitychange', onVisible);
    const clock = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(clock);
    };
  }, [phase, loadOverview]);

  const tabs = useMemo(() => {
    const permissions = user?.permissions || [];
    return visibleMobileTabs({
      sites: permissions.includes('sites'),
      dashboard: permissions.includes('dashboard'),
      consultations: permissions.includes('consultations'),
    });
  }, [user]);

  // 새 상담 and 대화 alerts on this phone. After a new login (every 30 days) the ones that were on are turned on again.
  const userId = user?.id || '';
  const alerts = useMemo(
    () => createPhoneAlerts({ request: authedFetch, credentials: () => mobile?.deviceCredentials() ?? null, userId, storage: safeLocalStorage() }),
    [authedFetch, mobile, userId],
  );
  const alertTopics = useMemo(() => tabs.filter((item): item is PushTopic & MobileTab => item === 'consultations' || item === 'chat'), [tabs]);
  useEffect(() => {
    if (phase !== 'ready' || !userId) return;
    void alerts.keepOn(alertTopics);
  }, [phase, userId, alertTopics, alerts]);

  // A tapped alert opens /manager-weve-7519/m?tab=consultations, ?tab=today, ?tab=chat or ?chat=<room>: go there once, then drop the
  // parameter. The history state is passed on unchanged so the back guard and Next's own entries stay as they are.
  const deepLinkReadRef = useRef(false);
  useEffect(() => {
    if (phase !== 'ready' || tabs.length === 0 || deepLinkReadRef.current) return;
    deepLinkReadRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const linkedRoom = params.get('chat');
    const linkedTab = linkedRoom ? 'chat' : tabs.find((item) => item === params.get('tab') && (item === 'consultations' || item === 'today' || item === 'chat'));
    if (!linkedRoom && !params.has('tab')) return;
    if (linkedTab && tabs.includes(linkedTab)) {
      setTab(linkedTab);
      if (linkedRoom) setChatRoomId(linkedRoom);
    }
    params.delete('tab');
    params.delete('chat');
    const query = params.toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
  }, [phase, tabs]);

  useEffect(() => {
    if (tabs.length > 0 && !tabs.includes(tab)) setTab(tabs[0]);
  }, [tabs, tab]);

  // The estimate and the 실측 도면 are levels on top of the site detail; another site always opens on its detail.
  const [siteView, setSiteView] = useState<SiteView>('detail');
  const [siteViewFor, setSiteViewFor] = useState(siteId);
  if (siteViewFor !== siteId) {
    setSiteViewFor(siteId);
    setSiteView('detail');
  }
  const siteViewRef = useRef(siteView);
  siteViewRef.current = siteView;

  // The Android back button closes the top level (estimate or 실측, then site detail) instead of the app (see createBackGuard). A
  // detail opened from 오늘 or 일정 goes back to that tab; the on-screen "현장 목록" button still goes to the site list.
  const detailOpen = phase === 'ready' && tab === 'sites' && Boolean(siteId && overview?.sites.some((site) => site.id === siteId));
  // The top level is closed first: a photo of a 대화방, the room (a tapped alert can open it over anything), 설정, the receipt sheet.
  const levelOpen = siteView === 'measure' || (siteView === 'estimate' && Boolean(overview?.canViewEstimates));
  const backDepth = (detailOpen ? (levelOpen ? 2 : 1) : 0) + (receiptOpen ? 1 : 0) + (settingsOpen ? 1 : 0) + (chatRoomId ? 1 : 0) + (chatPhotos ? 1 : 0);
  const receiptOpenRef = useRef(receiptOpen);
  receiptOpenRef.current = receiptOpen;
  const settingsOpenRef = useRef(settingsOpen);
  settingsOpenRef.current = settingsOpen;
  const chatLevelRef = useRef({ room: false, photos: false });
  chatLevelRef.current = { room: chatRoomId !== null, photos: chatPhotos !== null };
  const backDepthRef = useRef(backDepth);
  backDepthRef.current = backDepth;
  const backGuardRef = useRef<ReturnType<typeof createBackGuard> | null>(null);
  useEffect(() => {
    const guard = createBackGuard(window.history);
    backGuardRef.current = guard;
    const onPopState = () => {
      if (!guard.onPopState()) return;
      if (chatLevelRef.current.photos) {
        setChatPhotos(null);
        return;
      }
      if (chatLevelRef.current.room) {
        setChatRoomId(null);
        return;
      }
      if (settingsOpenRef.current) {
        setSettingsOpen(false);
        return;
      }
      if (receiptOpenRef.current) {
        // While photos go up the sheet stays; with unsaved input it asks first. Staying takes the history entry back.
        const { busy, dirty } = receiptStateRef.current;
        if (busy || (dirty && !window.confirm(LEAVE_RECEIPT_CONFIRM))) {
          guard.sync(backDepthRef.current);
          return;
        }
        setReceiptOpen(false);
        return;
      }
      if (siteViewRef.current !== 'detail') {
        setSiteView('detail');
        return;
      }
      if (!leavePlanOk(planDraftRef.current)) {
        guard.sync(backDepthRef.current);
        return;
      }
      const origin = siteOriginRef.current;
      siteOriginRef.current = null;
      setSiteId(null);
      if (origin === 'today' || origin === 'schedule') setTab(origin);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  useEffect(() => {
    backGuardRef.current?.sync(backDepth);
  }, [backDepth]);

  const progressApi = useMemo(() => createProgressApi(() => mobile?.authHeaders() || {}), [mobile]);
  const loadReports = useCallback(
    async (id: string) => {
      await ensureSession();
      const state = await progressApi.load(id);
      return [...state.updates].sort(newestFirst);
    },
    [ensureSession, progressApi],
  );

  // Leaving the report tab drops its photos and text, so it asks first; while photos go up it does not leave at all.
  const leaveReportOk = () => {
    const decision = reportLeaveDecision({ tab, reportDirty, reportBusy });
    if (decision === 'blocked') window.alert(REPORT_BUSY_NOTICE);
    return decision === 'go' || (decision === 'ask' && window.confirm(LEAVE_REPORT_CONFIRM));
  };

  const changeTab = (next: MobileTab) => {
    setMenuOpen(false);
    if (next !== tab && !leaveReportOk()) return;
    if (!leavePlanOk(planDraftRef.current)) return;
    if (next === tab && next === 'sites') setSiteId(null);
    siteOriginRef.current = null;
    setSiteView('detail');
    if (next === 'report' && next !== tab) setReportSiteId(null);
    setTab(next);
    window.scrollTo({ top: 0 });
  };

  // Alerts while the app is open: the service worker tells the page instead of reloading it, so the usual tab change (and its
  // check before leaving a report being written) applies. A 대화방 opens over what is there, which loses nothing.
  const onAlertRef = useRef<(message: { type?: unknown; room?: unknown }) => void>(() => undefined);
  onAlertRef.current = ({ type, room }) => {
    const goTo = type === 'weve-open-consultations' ? 'consultations' : type === 'weve-open-chat-list' ? 'chat' : type === 'weve-open-today' ? 'today' : null;
    if (goTo && tabs.includes(goTo)) {
      setChatPhotos(null);
      setChatRoomId(null);
      changeTab(goTo);
      // The 할 일 the alert is about came after the last load.
      if (goTo === 'today') void loadOverview();
    }
    if (type === 'weve-todo-alert') void loadOverview();
    if (typeof room !== 'string' || !tabs.includes('chat')) return;
    if (type === 'weve-open-chat') {
      setMenuOpen(false);
      setChatPhotos(null);
      setChatRoomId(room);
    }
    if (type === 'weve-chat-alert') {
      chat.alertArrived(room);
      if (room === chatRoomId && !document.hidden) window.setTimeout(() => void clearChatAlert(room), ALERT_SHOWN_MS);
    }
  };
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      if (typeof event.data === 'object' && event.data !== null) onAlertRef.current(event.data as { type?: unknown; room?: unknown });
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);

  const openSite = (id: string, from: MobileTab | null = null) => {
    siteOriginRef.current = openSiteFrom(id, from).origin;
    setSiteId(id);
    setTab('sites');
    window.scrollTo({ top: 0 });
  };

  const openReport = (id: string) => {
    if (!leavePlanOk(planDraftRef.current)) return;
    setReportSiteId(id);
    setTab('report');
    window.scrollTo({ top: 0 });
  };

  const onReportPosted = useCallback(() => void loadOverview(), [loadOverview]);

  // 할 일·현장 기록 go through authedFetch, so they get the same refresh and one retry on 401.
  const notesApi = useMemo(() => createSiteNotesApi(authedFetch), [authedFetch]);
  const chat = useChatClient(authedFetch, user?.id || '');
  const chatState = useChatState(chat);
  const chatOn = phase === 'ready' && tabs.includes('chat');
  // The unread total: on starting, on coming back to the app, and every minute while it is on screen.
  useEffect(() => {
    if (!chatOn) return;
    const load = () => {
      if (!document.hidden) void chat.loadRooms();
    };
    load();
    const timer = window.setInterval(load, CHAT_TOTAL_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [chat, chatOn]);
  // Reading a room clears its alert.
  useEffect(() => {
    if (!chatOn || !chatRoomId) return;
    const clear = () => {
      if (!document.hidden) void clearChatAlert(chatRoomId);
    };
    clear();
    document.addEventListener('visibilitychange', clear);
    return () => document.removeEventListener('visibilitychange', clear);
  }, [chatOn, chatRoomId]);
  const closeChatPhotos = useCallback(() => setChatPhotos(null), []);
  const receiptApi = useMemo(() => createReceiptApi(authedFetch), [authedFetch]);
  const workLineApi = useMemo(() => createPhoneWorkLineApi(authedFetch), [authedFetch]);
  const measureApi = useMemo(() => createSiteMeasureApi(authedFetch), [authedFetch]);
  const plansApi = useMemo(() => createSitePlansApi(authedFetch), [authedFetch]);
  const onReceiptDirty = useCallback((dirty: boolean) => {
    receiptStateRef.current.dirty = dirty;
  }, []);
  const onReceiptBusy = useCallback((busy: boolean) => {
    receiptStateRef.current.busy = busy;
  }, []);
  const onPlanDraftChange = useCallback((draft: { dirty: boolean; busy: boolean }) => {
    planDraftRef.current = draft;
  }, []);
  const loadEstimate = useCallback(
    async (id: string) =>
      ((await authedFetch(`/api/manager/mobile/estimate?siteId=${encodeURIComponent(id)}`)).estimate as CustomerEstimateView | null) ?? null,
    [authedFetch],
  );
  // A tick or a new 할 일 on a site shows on 오늘 at once, without reloading the overview.
  const onNotesChange = useCallback((id: string, notes: SiteNote[], me: string) => {
    setOverview((current) => current && withSiteTodos(current, id, notes, me));
  }, []);
  // The tick shows at once and is undone if the server refuses it.
  const onTodoDone = useCallback(
    async (id: string, done: boolean) => {
      const show = (value: boolean) => setOverview((current) => current && withTodoDone(current, id, value));
      show(done);
      ticksRef.current.set(id, { done });
      try {
        await notesApi.setDone(id, done);
        ticksRef.current.set(id, { done, savedAt: Date.now() });
      } catch (error) {
        ticksRef.current.delete(id);
        show(!done);
        throw error;
      }
    },
    [notesApi],
  );
  // A message of a 대화방 was sent to a site's 할 일.
  useEffect(() => onSiteNotesChanged(() => void loadOverview()), [loadOverview]);

  const saveConsultation = async (id: string, change: ConsultationChange) => {
    const data = (await authedFetch('/api/manager/mobile/consultation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...change }),
    })) as { consultation: MobileConsultation };
    setOverview((current) =>
      current?.consultations
        ? { ...current, consultations: current.consultations.map((item) => (item.id === id ? data.consultation : item)) }
        : current,
    );
  };

  const login = async (loginId: string, password: string) => {
    if (!mobile) return;
    const session = await mobile.login(loginId, password);
    setUser(session.user);
    setLoginNotice('');
    setPhase('ready');
  };

  const logout = async () => {
    if (!mobile) return;
    if (reportBusy) {
      setMenuOpen(false);
      window.alert(REPORT_BUSY_NOTICE);
      return;
    }
    if (!leavePlanOk(planDraftRef.current)) return;
    if (!window.confirm(chat.hasUnsent() ? '보내지 않은 대화 메시지가 있어요. 로그아웃하면 사라져요. 로그아웃할까요?' : '이 휴대폰에서 로그아웃할까요?')) return;
    setMenuOpen(false);
    void alerts.forget();
    await mobile.logout();
    signedOut('');
  };

  const onTouchStart = (event: TouchEvent) => {
    // Inside a room a pull down is a scroll through its messages; 설정 has nothing to reload.
    pullStartRef.current = window.scrollY <= 0 && !chatRoomId && !settingsOpen ? event.touches[0].clientY : null;
  };
  const onTouchMove = (event: TouchEvent) => {
    if (pullStartRef.current === null) return;
    setPull(Math.max(0, Math.min(110, event.touches[0].clientY - pullStartRef.current)));
  };
  const onTouchEnd = () => {
    if (pull >= PULL_TRIGGER_PX && !loading) void loadOverview();
    pullStartRef.current = null;
    setPull(0);
  };

  if (phase === 'starting' || !mobile) {
    return <main className="flex min-h-[100dvh] items-center justify-center text-sm text-[#8b8276]">불러오는 중…</main>;
  }
  if (phase === 'login') return <LoginScreen onLogin={login} notice={loginNotice} />;
  if (phase === 'offline') {
    return (
      <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col justify-center px-6">
        <Notice onRetry={() => void start()}>{startError || NETWORK_ERROR}</Notice>
      </main>
    );
  }

  const newCount = (overview?.consultations || []).filter((item) => item.status === '신규').length;
  // Anyone who sees sites may leave a receipt; the button waits for the site list.
  const showReceiptButton = phase === 'ready' && tabs.includes('sites') && Boolean(overview) && tab !== 'chat';

  return (
    <div onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} className="min-h-[100dvh]">
      <header
        className="sticky top-0 z-10 flex items-center justify-between border-b border-[#f1ebe0] bg-[#fffdf8]/95 px-4 backdrop-blur"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <span className="flex h-12 items-center text-sm font-bold tracking-wide text-[#8f6f43]">WEVE Staff</span>
        <div className="relative flex items-center">
          <button type="button" onClick={() => setMenuOpen((open) => !open)} className="flex h-10 items-center gap-1 rounded-full px-3 text-sm text-[#514c43]" aria-expanded={menuOpen}>
            {user?.name}
          </button>
          {alertTopics.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setSettingsOpen(true);
              }}
              aria-label="설정"
              className="-mr-3 flex h-11 w-11 items-center justify-center rounded-full text-[#514c43] active:bg-[#f1ebe0]"
            >
              <Settings className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
          {menuOpen && (
            <div className="absolute right-0 top-11 w-40 overflow-hidden rounded-xl border border-[#eadfcd] bg-white text-sm shadow-lg">
              <button type="button" onClick={() => { setMenuOpen(false); void loadOverview(); }} className="flex h-11 w-full items-center gap-2 px-4 text-left">
                <RefreshCw className="h-4 w-4" aria-hidden="true" /> 새로고침
              </button>
              <button type="button" onClick={() => void logout()} className="flex h-11 w-full items-center gap-2 border-t border-[#f1ebe0] px-4 text-left text-[#8a1f17]">
                <LogOut className="h-4 w-4" aria-hidden="true" /> 로그아웃
              </button>
            </div>
          )}
        </div>
      </header>

      {(pull > 0 || loading) && (
        <div className="flex justify-center text-xs text-[#8b8276]" style={{ height: loading ? 28 : pull / 2 }}>
          <span className="flex items-center gap-1">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            {loading ? '새로 불러오는 중' : pull >= PULL_TRIGGER_PX ? '놓으면 새로고침' : '당겨서 새로고침'}
          </span>
        </div>
      )}

      <main className="mx-auto max-w-md space-y-3 px-4 pt-3" style={{ paddingBottom: `calc(${showReceiptButton ? 152 : 88}px + env(safe-area-inset-bottom))` }}>
        {loadError && (
          <Notice onRetry={() => void loadOverview()}>
            <p>{loadError === NETWORK_ERROR ? NETWORK_ERROR : loadError}</p>
          </Notice>
        )}
        {tabs.length === 0 ? (
          <Notice tone="warn">휴대폰에서 볼 수 있는 권한이 없습니다. 관리자에게 권한을 요청해 주세요.</Notice>
        ) : !overview ? (
          !loadError && <p className="py-10 text-center text-sm text-[#8b8276]">불러오는 중…</p>
        ) : (
          <>
            {tab === 'today' && (
              <TodayTab
                overview={overview}
                userName={user?.name || ''}
                nowMs={nowMs}
                onOpenSite={(id) => openSite(id, 'today')}
                onTodoDone={onTodoDone}
                onOpenConsultations={tabs.includes('consultations') ? () => changeTab('consultations') : undefined}
              />
            )}
            {tab === 'schedule' && <ScheduleTab overview={overview} onOpenSite={(id) => openSite(id, 'schedule')} />}
            {tab === 'sites' && (
              <SitesTab
                overview={overview}
                selectedId={siteId}
                onSelect={(id) => {
                  if (!leavePlanOk(planDraftRef.current)) return;
                  // Chosen in the 현장 tab itself (or "현장 목록"): back goes to the site list from now on.
                  siteOriginRef.current = selectSite(id).origin;
                  setSiteId(id);
                }}
                onOpenReport={tabs.includes('report') ? openReport : undefined}
                loadReports={loadReports}
                notesApi={notesApi}
                viewer={user || { loginId: '', role: 'staff' }}
                onNotesChange={onNotesChange}
                view={siteView}
                onViewChange={(next) => {
                  if (leavePlanOk(planDraftRef.current)) setSiteView(next);
                }}
                loadEstimate={loadEstimate}
                measureApi={measureApi}
                plansApi={plansApi}
                onOpenPhotos={(photos, index) => setChatPhotos({ photos, index })}
                onPlanDraftChange={onPlanDraftChange}
                siteChat={(id) => chatState.rooms?.find((room) => room.id === id) ?? { unread: 0, lastLine: '' }}
                onOpenChat={setChatRoomId}
              />
            )}
            {tab === 'chat' && <ChatTab client={chat} sites={overview.sites} onOpen={setChatRoomId} />}
            {tab === 'report' && (
              <ReportTab
                sites={overview.sites}
                initialSiteId={reportSiteId}
                today={overview.today}
                designer={user?.name || ''}
                api={progressApi}
                ensureSession={ensureSession}
                onDirtyChange={setReportDirty}
                onBusyChange={setReportBusy}
                onPosted={onReportPosted}
              />
            )}
            {tab === 'consultations' && (
              <ConsultationsTab
                consultations={overview.consultations || []}
                nowMs={nowMs}
                onSave={saveConsultation}
              />
            )}
          </>
        )}
      </main>

      {showReceiptButton && !receiptOpen && (
        <button
          type="button"
          onClick={() => setReceiptOpen(true)}
          className="fixed right-4 z-20 flex h-14 items-center gap-2 rounded-full bg-[#171512] px-5 text-sm font-bold text-[#f1c76a] shadow-lg active:scale-95"
          style={{ bottom: 'calc(68px + env(safe-area-inset-bottom))' }}
        >
          <ClipboardPlus className="h-5 w-5" aria-hidden="true" /> 실행내역서 등록
        </button>
      )}
      {chatRoomId && chatOn && (
        <ChatRoomScreen
          key={chatRoomId}
          client={chat}
          roomId={chatRoomId}
          role={user?.role || 'staff'}
          onBack={() => setChatRoomId(null)}
          onOpenSite={
            // Not over the receipt sheet, which would stay on top of the site.
            !receiptOpen && overview?.sites.some((site) => site.id === chatRoomId)
              ? () => {
                  const here = tab === 'sites' && siteId === chatRoomId;
                  if (!here && !(leaveReportOk() && leavePlanOk(planDraftRef.current))) return;
                  setChatRoomId(null);
                  if (!here) openSite(chatRoomId);
                }
              : undefined
          }
          onOpenPhotos={(photos, index) => setChatPhotos({ photos, index })}
        />
      )}
      {chatPhotos && <ChatPhotoViewer viewed={chatPhotos} onClose={closeChatPhotos} />}
      {settingsOpen && <SettingsScreen alerts={alerts} topics={alertTopics} onClose={() => setSettingsOpen(false)} />}
      {receiptOpen && overview && (
        <WorkLineSheet
          sites={overview.sites}
          receiptApi={receiptApi}
          workLineApi={workLineApi}
          onClose={() => setReceiptOpen(false)}
          onDirtyChange={onReceiptDirty}
          onBusyChange={onReceiptBusy}
        />
      )}

      {tabs.length > 0 && <TabBar tabs={tabs} active={tab} onChange={changeTab} badges={{ consultations: newCount, chat: chatState.total }} />}
    </div>
  );
}
