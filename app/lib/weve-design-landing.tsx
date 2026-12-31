'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Script from 'next/script';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Home,
  Instagram,
  MapPin,
  Menu,
  MessageCircle,
  Phone,
  Ruler,
  Search,
  Calculator,
  CalendarClock,
  ClipboardCheck,
  Handshake,
  HardHat,
  Images,
  KeyRound,
  MessagesSquare,
  PenTool,
  UserRound,
  Share2,
  Pause,
  Play,
  ShieldCheck,
  X,
} from 'lucide-react';
import { projectPath } from '@/app/lib/seo-utils';
import { homepageFaqItems, siteUrl } from '@/app/lib/site-content';
import { AboutShowcase } from '@/app/lib/about-showcase';
import { ABOUT_CARD_TITLES, aboutSlots } from '@/app/lib/about-showcase-rules';
import { consultationSpaceForCategory, contactBarVisible, detailPhotosView, projectConsultationSpace, projectListState, siteLabel, withInterestNote } from '@/app/lib/home-design-rules';
import {
  CONSULTATION_PRIVACY_TEXT,
  consultationComplete,
  consultationContactComplete,
  consultationContactProblems,
  consultationNotice,
  emailSuggestions,
  type ConsultationContactProblem,
} from '@/app/lib/consultation-guard';
import { DEFAULT_WORKS, WORK_SCOPES, WORK_SCOPE_PARTIAL, countPicks, readWorks, togglePick, workDetailText, workPartsFor, type WorkPicks, type WorksConfig } from '@/app/lib/consultation-works';
import { ConsultationWorksDialog, WorkScopeQuestion, type WorksDialogEnd } from '@/app/lib/consultation-works-view';
import { HistoryWall } from '@/app/lib/history-wall';
import { FlowingRow } from '@/app/lib/flowing-row';
import type { LiveSite } from '@/app/lib/live-sites';
import { LiveSitesBoard, LiveSitesStrip, hasLiveStrip } from '@/app/lib/live-sites-view';
import { PhotoLightbox, isPhotoViewerEntry, pushPhotoViewerEntry, type LightboxPhoto } from '@/app/lib/photo-lightbox';
import { historyLatestYear, readHistoryItems, splitBarTitle } from '@/app/lib/history-wall-rules';

type Category = {
  title: string;
  value: string;
};

type GalleryImage = {
  url?: string;
  roomType?: string;
  caption?: string;
  displayOrder?: number;
  alt?: string;
};

type GalleryGroup = {
  roomType?: string;
  title?: string;
  displayOrder?: number;
  images?: GalleryImage[];
};

export type Project = {
  id: string;
  title: string;
  category?: string;
  categoryTitle?: string;
  description?: string;
  area?: number;
  location?: string;
  year?: string;
  materials?: string;
  blogUrl?: string;
  featured?: boolean;
  mainImagePosition?: string;
  mainImagePositionX?: number;
  mainImagePositionY?: number;
  mainImage?: string;
  mainImageAlt?: string;
  beforeImage?: string;
  galleryGroups?: GalleryGroup[];
  gallery?: GalleryImage[];
  // Set on the projects of the first HTML, which come without their detail photos (app/lib/portfolio-data.ts).
  detailPhotosLeftOut?: boolean;
};

type HomepagePopupItem = {
  _key?: string;
  enabled?: string;
  layout?: string;
  position?: string;
  width?: string;
  imageFit?: string;
  startDate?: string;
  endDate?: string;
  title?: string;
  body?: string;
  buttonLabel?: string;
  buttonUrl?: string;
  image?: string;
  imageUrl?: string;
  elements?: PopupCanvasElement[];
};

type PopupCanvasElement = {
  _key?: string;
  type?: 'button' | 'box' | 'image';
  label?: string;
  url?: string;
  src?: string;
  x?: string;
  y?: string;
  width?: string;
  height?: string;
  background?: string;
  color?: string;
  borderColor?: string;
  borderRadius?: string;
  fontSize?: string;
  opacity?: string;
};

type SiteSettings = {
  heroImage?: string;
  heroImage2?: string;
  heroImage3?: string;
  heroImageAlt?: string;
  heroImage2Alt?: string;
  heroImage3Alt?: string;
  heroLabel?: string;
  heroTitle?: string;
  heroDescription?: string;
  primaryButtonLabel?: string;
  secondaryButtonLabel?: string;
  statementLabel?: string;
  statementTitle?: string;
  statementBody?: string;
  projectSectionTitle?: string;
  projectButtonLabel?: string;
  portfolioTitle?: string;
  aboutLabel?: string;
  aboutTitle?: string;
  aboutBody?: string;
  aboutImage1?: string;
  aboutImage2?: string;
  aboutImage3?: string;
  aboutImage1Caption?: string;
  aboutImage2Caption?: string;
  aboutImage3Caption?: string;
  historyTitle?: string;
  historyBody?: string;
  historyStartYear?: string;
  historyStartText?: string;
  historyEndYear?: string;
  historyEndText?: string;
  historyItems?: unknown;
  processLabel?: string;
  processTitle?: string;
  locationLabel?: string;
  locationTitle?: string;
  address?: string;
  lotAddress?: string;
  mapLocation?: {
    lat?: number;
    lng?: number;
  };
  phone?: string;
  safePhone?: string;
  companyPhone?: string;
  mapLat?: number;
  mapLng?: number;
  contactLabel?: string;
  contactTitle?: string;
  contactBody?: string;
  consultationEmail?: string;
  representativeName?: string;
  businessNumber?: string;
  companyStartYear?: string;
  consultationPropertyQuestion?: string;
  consultationPropertyOptions?: string;
  consultationAreaQuestion?: string;
  consultationAreaOptions?: string;
  consultationStatusQuestion?: string;
  consultationStatusOptions?: string;
  consultationReasonQuestion?: string;
  consultationReasonOptions?: string;
  consultationBudgetQuestion?: string;
  consultationBudgetOptions?: string;
  consultationTimelineQuestion?: string;
  consultationTimelineOptions?: string;
  consultationPrivacyText?: string;
  consultationSurveyConfig?: string;
  kakaoUrl?: string;
  kakaoChannelManagerUrl?: string;
  instagramUrl?: string;
  blogUrl?: string;
  popupEnabled?: string;
  popupLayout?: string;
  popupPosition?: string;
  popupWidth?: string;
  popupImageFit?: string;
  popupStartDate?: string;
  popupEndDate?: string;
  popupTitle?: string;
  popupBody?: string;
  popupButtonLabel?: string;
  popupButtonUrl?: string;
  popupImage?: string;
  popups?: HomepagePopupItem[];
};

type DaumPostcodeData = {
  zonecode?: string;
  roadAddress?: string;
  jibunAddress?: string;
  buildingName?: string;
  apartment?: 'Y' | 'N';
};

type ConsultationData = {
  propertyType: string;
  areaRange: string;
  homeStatus: string;
  reason: string;
  workScope: string;
  budget: string;
  timeline: string;
  name: string;
  phone: string;
  email: string;
  postcode: string;
  address: string;
  detailAddress: string;
  message: string;
  privacyAgreed: boolean;
};

type ConsultationStepKey = 'propertyType' | 'areaRange' | 'homeStatus' | 'reason' | 'workScope' | 'budget' | 'timeline';

type ConsultationStep = {
  key: ConsultationStepKey;
  title: string;
  description?: string;
  options: string[];
};

type ConsultationAreaGroup = {
  id: string;
  label: string;
  propertyOptions: string[];
  step?: ConsultationStep;
  steps?: ConsultationStep[];
};

type ConsultationSurveyConfig = {
  propertyStep: ConsultationStep;
  areaGroups: ConsultationAreaGroup[];
  // The question after the group's own ones: 어떤 공사, and the parts its popup offers.
  works: WorksConfig;
  commonSteps: ConsultationStep[];
};

declare global {
  interface Window {
    daum?: {
      Postcode: new (options: { oncomplete: (data: DaumPostcodeData) => void }) => { open: () => void };
    };
  }
}

const defaultSettings: Required<SiteSettings> = {
  heroImage: '/hero-living-bright.webp',
  heroImage2: '/hero-kitchen-bright.webp',
  heroImage3: '/main-bg.webp',
  heroImageAlt: 'WEVE DESIGN 거실 인테리어',
  heroImage2Alt: 'WEVE DESIGN 주방 인테리어',
  heroImage3Alt: 'WEVE DESIGN 공간 인테리어',
  heroLabel: 'RESIDENTIAL REMODELING',
  heroTitle: '오래 보아도 편안한 공간을 만듭니다.',
  heroDescription: '상담, 설계, 시공, 마감 확인까지 한 흐름으로 관리하며 오래 쓰기 편한 공간을 제안합니다.',
  primaryButtonLabel: '상담 신청',
  secondaryButtonLabel: '시공 사례 보기',
  statementLabel: 'WEVE STANDARD',
  statementTitle: '보여주기 위한 디자인보다, 매일의 생활이 편해지는 완성도를 먼저 생각합니다.',
  statementBody: '공간의 분위기, 동선, 수납, 빛의 방향을 함께 검토해 시간이 지나도 부담스럽지 않은 균형을 제안합니다.',
  projectSectionTitle: '시공 사례',
  projectButtonLabel: '시공 사례 전체 보기',
  portfolioTitle: '시공 사례를 둘러보세요.',
  aboutLabel: 'About WEVE',
  aboutTitle: '현장의 조건과 생활 방식을 함께 읽습니다.',
  aboutBody:
    'WEVE DESIGN은 자재의 분위기, 동선, 수납, 빛의 방향을 함께 검토합니다. 공간을 예쁘게 바꾸는 것에서 멈추지 않고, 시간이 지나도 부담스럽지 않은 균형을 제안합니다.',
  aboutImage1: '',
  aboutImage2: '',
  aboutImage3: '',
  aboutImage1Caption: '',
  aboutImage2Caption: '',
  aboutImage3Caption: '',
  historyTitle: '위브디자인 연혁',
  historyBody: '',
  historyStartYear: '',
  historyStartText: '의왕·안양에서\n위브디자인 시작',
  historyEndYear: '',
  historyEndText: '지금도 현장에서',
  historyItems: [],
  processLabel: 'Process',
  processTitle: '상담부터 마감까지 흐름이 보이게 진행합니다.',
  locationLabel: 'Location',
  locationTitle: '전문 인테리어 상담을 시작합니다.',
  address: '경기도 의왕시 오리나무1길 12, 1층',
  lotAddress: '경기도 의왕시 내손동 810-3',
  mapLocation: {
    lat: 37.38104,
    lng: 126.97482,
  },
  phone: '0507-1381-0489',
  safePhone: '0507-1381-0489',
  companyPhone: '031-381-0489',
  mapLat: 37.38104,
  mapLng: 126.97482,
  contactLabel: 'Consultation',
  contactTitle: '공간 이야기를 남겨주세요.',
  contactBody: '이름, 연락처, 현장 주소, 원하는 시공 범위를 보내주시면 확인 후 연락드립니다.',
  consultationEmail: 'ehogh1@gmail.com',
  representativeName: '김현종',
  businessNumber: '',
  companyStartYear: '2026',
  consultationPropertyQuestion: '반갑습니다. 고객님! 인테리어가 필요한 공간은 어디인가요?',
  consultationPropertyOptions: '아파트\n빌라\n단독주택\n오피스텔\n상가\n오피스',
  consultationAreaQuestion: '인테리어 공간의 평수를 선택해주세요.',
  consultationAreaOptions: '10~20평대\n30평대\n40평대\n50평대 이상',
  consultationStatusQuestion: '인테리어 할 집은 어떤 상태인가요?',
  consultationStatusOptions: '집보관 후 살면서 공사예정\n현재 공실\n시공 시 공실 예정\n신축입주\n기타 (부동산 미계약 상태)',
  consultationReasonQuestion: '인테리어를 고려하시게 된 주요 이유를 선택해주세요.',
  consultationReasonOptions: '집을 구매하여 리모델링 계획 중\n사는 집을 새롭게 바꾸기 위해\n매매나 임대를 위한 리모델링\n기타',
  consultationBudgetQuestion: '인테리어 예산은 총 얼마를 생각하시나요?',
  consultationBudgetOptions: '5백만원 이하\n1천만원 이하\n2천만원 이하\n3천만원 이하\n4천만원 이하\n5천만원 이하\n6천만원 이하\n7천만원 이하\n1억원 이하\n1억원 이상\n아직 미정이에요',
  consultationTimelineQuestion: '인테리어가 언제 시작되길 희망하시나요?',
  consultationTimelineOptions: '1개월 이내\n2개월 이내\n3개월 이내\n3개월 이후\n6개월 이후',
  consultationPrivacyText: CONSULTATION_PRIVACY_TEXT,
  consultationSurveyConfig: '',
  kakaoUrl: '',
  kakaoChannelManagerUrl: '',
  instagramUrl: '',
  blogUrl: '',
  popupEnabled: 'false',
  popupLayout: 'imageTop',
  popupPosition: 'center',
  popupWidth: '520',
  popupImageFit: 'cover',
  popupStartDate: '',
  popupEndDate: '',
  popupTitle: '',
  popupBody: '',
  popupButtonLabel: '',
  popupButtonUrl: '',
  popupImage: '',
  popups: [],
};

const fallbackHeroSlides = [
  {
    image: '/hero-living-bright.webp',
    label: 'RESIDENTIAL REMODELING',
    title: '오래 보아도 편안한 공간을 만듭니다.',
  },
  {
    image: '/hero-kitchen-bright.webp',
    label: 'KITCHEN & DINING',
    title: '생활의 중심을 더 밝고 실용적으로 설계합니다.',
  },
  {
    image: '/main-bg.webp',
    label: 'WEVE DESIGN STUDIO',
    title: '현장의 조건에 맞는 균형을 제안합니다.',
  },
];

const serviceLines = ['아파트 전체 리모델링', '주거 공간 부분 시공', '상업 공간 인테리어', '자재 제안 및 현장 관리'];

const initialConsultationData: ConsultationData = {
  propertyType: '',
  areaRange: '',
  homeStatus: '',
  reason: '',
  workScope: '',
  budget: '',
  timeline: '',
  name: '',
  phone: '',
  email: '',
  postcode: '',
  address: '',
  detailAddress: '',
  message: '',
  privacyAgreed: false,
};

const defaultConsultationSteps: ConsultationStep[] = [
  {
    key: 'propertyType',
    title: '반갑습니다. 고객님! 인테리어가 필요한 공간은 어디인가요?',
    options: ['아파트', '빌라', '단독주택', '오피스텔', '상가', '오피스'],
  },
  {
    key: 'areaRange',
    title: '인테리어 공간의 평수를 선택해주세요.',
    options: ['10~20평대', '30평대', '40평대', '50평대 이상'],
  },
  {
    key: 'homeStatus',
    title: '인테리어 할 집은 어떤 상태인가요?',
    options: ['집보관 후 살면서 공사예정', '현재 공실', '시공 시 공실 예정', '신축입주', '기타 (부동산 미계약 상태)'],
  },
  {
    key: 'reason',
    title: '인테리어를 고려하시게 된 주요 이유를 선택해주세요.',
    options: ['집을 구매하여 리모델링 계획 중', '사는 집을 새롭게 바꾸기 위해', '매매나 임대를 위한 리모델링', '기타'],
  },
  {
    key: 'budget',
    title: '인테리어 예산은 총 얼마를 생각하시나요?',
    description: '예산 선택 시 더 정확한 상담이 가능하며, 상담 중 변경할 수 있습니다.',
    options: ['5백만원 이하', '1천만원 이하', '2천만원 이하', '3천만원 이하', '4천만원 이하', '5천만원 이하', '6천만원 이하', '7천만원 이하', '1억원 이하', '1억원 이상', '아직 미정이에요'],
  },
  {
    key: 'timeline',
    title: '인테리어가 언제 시작되길 희망하시나요?',
    description: '신청일 기준으로 가장 가까운 일정을 골라주세요.',
    options: ['1개월 이내', '2개월 이내', '3개월 이내', '3개월 이후', '6개월 이후'],
  },
] as const;

const defaultConsultationSurveyConfig: ConsultationSurveyConfig = {
  propertyStep: defaultConsultationSteps[0],
  areaGroups: [
    {
      id: 'residential',
      label: '주거 공간',
      propertyOptions: ['아파트', '빌라', '단독주택', '오피스텔'],
      steps: defaultConsultationSteps.slice(1, 4),
    },
    {
      id: 'commercial',
      label: '상업 공간',
      propertyOptions: ['상가', '오피스'],
      steps: [
        {
          key: 'areaRange',
          title: '인테리어 공간의 규모를 선택해주세요.',
          options: ['10평 이하', '10~20평대', '30평대', '40평대', '50평대 이상', '100평 이상'],
        },
        {
          key: 'homeStatus',
          title: '상업 공간은 현재 어떤 상태인가요?',
          options: ['영업 중', '공실', '오픈 준비 중', '계약 전 검토 중', '기타'],
        },
        {
          key: 'reason',
          title: '상업 공간 인테리어를 진행하는 이유를 선택해주세요.',
          options: ['신규 매장 오픈', '기존 매장 리뉴얼', '사무실 이전/확장', '임대/매매를 위한 정비', '기타'],
        },
      ],
    },
  ],
  works: DEFAULT_WORKS,
  commonSteps: defaultConsultationSteps.slice(4),
};

const settingOptions = (value: string | undefined, fallback: string[]) => {
  const options = (value || '')
    .split(/\r?\n|,/)
    .map((item) => item.trim())
    .filter(Boolean);

  return options.length > 0 ? options : fallback;
};

const parseConsultationSurveyConfig = (settings: SiteSettings): ConsultationSurveyConfig => {
  if (settings.consultationSurveyConfig) {
    try {
      const parsed = JSON.parse(settings.consultationSurveyConfig) as Partial<ConsultationSurveyConfig>;
      if (parsed.propertyStep?.options?.length && parsed.areaGroups?.length && parsed.commonSteps?.length) {
        const parsedCommonSteps = parsed.commonSteps.length > 2 ? parsed.commonSteps.slice(2) : parsed.commonSteps;
        return {
          propertyStep: {
            ...defaultConsultationSurveyConfig.propertyStep,
            ...parsed.propertyStep,
            key: 'propertyType',
          },
          areaGroups: parsed.areaGroups.map((group, index) => ({
            id: group.id || `group-${index + 1}`,
            label: group.label || `묶음 ${index + 1}`,
            propertyOptions: group.propertyOptions?.filter(Boolean) || [],
            steps: (group.steps?.length ? group.steps : [group.step, parsed.commonSteps?.[0], parsed.commonSteps?.[1]])
              .filter(Boolean)
              .slice(0, 3)
              .map((step, stepIndex) => ({
                ...defaultConsultationSteps[stepIndex + 1],
                ...step,
              })) as ConsultationStep[],
          })),
          works: readWorks(parsed.works),
          commonSteps: parsedCommonSteps.map((step, index) => ({
            ...defaultConsultationSurveyConfig.commonSteps[index],
            ...step,
          })) as ConsultationStep[],
        };
      }
    } catch {
      // 관리자 설정이 손상되면 기존 개별 필드 설정으로 안전하게 돌아갑니다.
    }
  }

  return {
    propertyStep: {
      key: 'propertyType',
      title: settings.consultationPropertyQuestion || defaultConsultationSurveyConfig.propertyStep.title,
      options: settingOptions(settings.consultationPropertyOptions, defaultConsultationSurveyConfig.propertyStep.options),
    },
    areaGroups: [
      {
        ...defaultConsultationSurveyConfig.areaGroups[0],
        steps: [
          {
            ...defaultConsultationSteps[1],
            title: settings.consultationAreaQuestion || defaultConsultationSteps[1].title,
            options: settingOptions(settings.consultationAreaOptions, defaultConsultationSteps[1].options),
          },
          {
            ...defaultConsultationSteps[2],
            title: settings.consultationStatusQuestion || defaultConsultationSteps[2].title,
            options: settingOptions(settings.consultationStatusOptions, defaultConsultationSteps[2].options),
          },
          {
            ...defaultConsultationSteps[3],
            title: settings.consultationReasonQuestion || defaultConsultationSteps[3].title,
            options: settingOptions(settings.consultationReasonOptions, defaultConsultationSteps[3].options),
          },
        ],
      },
      defaultConsultationSurveyConfig.areaGroups[1],
    ],
    works: DEFAULT_WORKS,
    commonSteps: [
      {
        key: 'budget',
        title: settings.consultationBudgetQuestion || defaultConsultationSteps[4].title,
        description: defaultConsultationSteps[4].description,
        options: settingOptions(settings.consultationBudgetOptions, defaultConsultationSteps[4].options),
      },
      {
        key: 'timeline',
        title: settings.consultationTimelineQuestion || defaultConsultationSteps[5].title,
        description: defaultConsultationSteps[5].description,
        options: settingOptions(settings.consultationTimelineOptions, defaultConsultationSteps[5].options),
      },
    ],
  };
};

const strengths = [
  {
    title: ABOUT_CARD_TITLES[0],
    body: '상담부터 마감 확인까지 한 흐름으로 관리해 결정이 빠르고 결과가 일관됩니다.',
    icon: ShieldCheck,
  },
  {
    title: ABOUT_CARD_TITLES[1],
    body: '공사하는 동안 현장 상황을 사진과 함께 링크로 알려 드려, 언제든 확인하실 수 있습니다.',
    icon: Camera,
  },
  {
    title: ABOUT_CARD_TITLES[2],
    body: '보기 좋은 장면보다 오래 쓰기 편한 구조와 수납, 빛의 방향을 먼저 봅니다.',
    icon: Home,
  },
];

const processSteps = [
  {
    number: '01',
    title: '상담',
    body: '원하는 분위기, 예산, 현장 위치를 확인하고 필요한 범위를 정리합니다.',
  },
  {
    number: '02',
    title: '현장 확인',
    body: '구조, 동선, 기존 마감 상태를 보고 실제 가능한 방향을 검토합니다.',
  },
  {
    number: '03',
    title: '제안과 견적',
    body: '우선순위에 맞춰 시공 범위와 자재, 마감 방향을 제안합니다.',
  },
  {
    number: '04',
    title: '시공 관리',
    body: '공정별 체크와 마감 확인으로 완성도를 끝까지 관리합니다.',
  },
];

const constructionModels = [
  {
    id: 'cm',
    label: 'CM 방식',
    eyebrow: 'Construction Management',
    title: '디자인은 고객이 정하고, WEVE는 현장을 관리합니다.',
    summary:
      '원하는 디자인 자료, 레퍼런스, 자재 방향이 이미 있는 고객에게 맞는 방식입니다. 고객이 큰 디자인 방향과 주요 선택을 잡고, WEVE DESIGN은 공정 일정, 현장 소통, 품질 체크, 마감 확인을 맡아 공사가 흔들리지 않도록 중심을 잡습니다. 여러 공정이 동시에 움직이는 리모델링 현장에서 순서와 품질을 놓치지 않게 관리하는 방식입니다.',
    bestFor: '원하는 스타일이 분명하고, 직접 선택해 총 공사 금액을 조정하고 싶은 경우',
    roles: [
      { area: '디자인 방향', who: 'customer' },
      { area: '자재·색감 고르기', who: 'customer' },
      { area: '견적·일정', who: 'weve' },
      { area: '공정·현장 관리', who: 'weve' },
      { area: '품질·마감 확인', who: 'weve' },
      { area: '입주 후 A/S', who: 'together', note: '사전 확인' },
    ],
    workflow: [
      { title: '레퍼런스 정리', lead: 'customer', Icon: Images, body: '고객이 준비한 이미지, 도면, 자재 방향을 확인하고 구현 가능한 범위를 나눕니다.' },
      { title: '시공 범위 확정', lead: 'weve', Icon: Ruler, body: '철거, 목공, 전기, 타일, 필름 등 필요한 공정을 분리해 일정과 우선순위를 정합니다.' },
      { title: '현장 조율', lead: 'weve', Icon: CalendarClock, body: '공정 간 충돌을 줄이고 현장 상황에 맞춰 순서, 인원, 자재 반입을 조율합니다.' },
      { title: '품질 체크', lead: 'weve', Icon: ClipboardCheck, body: '마감선, 수평·수직, 자재 적용 상태를 확인해 문제를 빠르게 잡습니다.' },
      { title: '마감 확인', lead: 'together', Icon: KeyRound, body: '고객이 선택한 디자인 의도와 실제 결과가 맞는지 최종 점검합니다.' },
    ],
    customerRole: [
      '원하는 디자인 이미지와 분위기 자료를 준비합니다.',
      '자재, 색감, 가구, 조명 등 주요 디자인 선택을 직접 결정합니다.',
      '예산 우선순위와 꼭 지키고 싶은 부분을 명확히 정합니다.',
      '공사 중 변경하고 싶은 부분이 생기면 빠르게 의사결정합니다.',
    ],
    pros: [
      '디자인 선택권이 큽니다.',
      '공사 현장 관리 부담을 줄일 수 있습니다.',
      '필요한 범위만 맡겨 예산 조정이 유연합니다.',
      '디자인 제안과 통합 관리 범위가 줄어 턴키 방식보다 총 공사 금액이 낮아질 수 있습니다.',
    ],
    cons: ['디자인과 자재 결정은 고객의 판단이 더 많이 필요합니다.', '디자인 책임과 A/S 범위는 참여 주체별로 사전 확인이 필요합니다.'],
  },
  {
    id: 'turnkey',
    label: '턴키 방식',
    eyebrow: 'Turnkey Remodeling',
    title: '디자인 제안부터 마감, 이후 A/S까지 한 흐름으로 맡깁니다.',
    summary:
      '무엇부터 결정해야 할지 막막하거나, 디자인과 시공을 한 회사에서 책임 있게 관리받고 싶은 고객에게 맞는 방식입니다. 생활 방식 상담부터 디자인 제안, 자재 선택, 견적, 공정 관리, 마감 확인, 추후 A/S까지 WEVE DESIGN이 한 흐름으로 관리합니다. 고객은 중요한 취향과 예산 기준을 정하고, 복잡한 실행 과정은 회사가 책임지는 구조입니다.',
    bestFor: '디자인 제안부터 시공 관리와 추후 A/S까지 한 번에 맡기고 싶은 경우',
    roles: [
      { area: '디자인 방향', who: 'weve' },
      { area: '자재·색감 고르기', who: 'together' },
      { area: '견적·일정', who: 'weve' },
      { area: '공정·현장 관리', who: 'weve' },
      { area: '품질·마감 확인', who: 'weve' },
      { area: '입주 후 A/S', who: 'weve' },
    ],
    workflow: [
      { title: '생활 방식 상담', lead: 'together', Icon: MessagesSquare, body: '가족 구성, 수납, 동선, 취향, 예산을 확인해 공간의 방향을 잡습니다.' },
      { title: '디자인 제안', lead: 'weve', Icon: PenTool, body: '톤앤매너, 자재, 조명, 가구 배치까지 전체 분위기를 함께 제안합니다.' },
      { title: '견적·일정 확정', lead: 'together', Icon: Calculator, body: '선택된 디자인을 기준으로 공사 범위, 예산, 공정표를 정리합니다.' },
      { title: '통합 시공 관리', lead: 'weve', Icon: HardHat, body: '현장 공정과 품질을 한 곳에서 관리해 디자인 의도가 흔들리지 않게 합니다.' },
      { title: '마감·A/S 관리', lead: 'weve', Icon: ShieldCheck, body: '마감 상태를 확인하고 입주 후 필요한 보완까지 연결해 관리합니다.' },
    ],
    customerRole: [
      '생활 방식, 취향, 예산 범위를 알려줍니다.',
      '제안받은 디자인과 자재 중 마음에 드는 방향을 선택합니다.',
      '공사 전 최종 견적과 일정을 확인합니다.',
      '완료 후 사용 중 불편한 부분을 A/S 기준에 맞춰 공유합니다.',
    ],
    pros: ['결정 과정이 단순해집니다.', '디자인과 시공의 책임 주체가 명확합니다.', '마감 이후 A/S까지 연결해 관리합니다.'],
    cons: ['CM 방식보다 초기 상담과 제안 과정이 더 깊게 진행됩니다.', '전체 범위를 맡기는 만큼 예산 계획을 초기에 더 꼼꼼히 잡아야 합니다.'],
  },
] as const;

// The consultation contact fields share one look: 10px corners like the rest of the page, readable placeholders.
const contactInputClass =
  'w-full rounded-[10px] border bg-white px-5 py-4 font-medium transition placeholder:text-[#6f675c] focus:border-[#171512]';

// The message under a contact field the customer still has to fill (consultationContactProblems).
function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-sm font-semibold text-[#b3261e]">
      {message}
    </p>
  );
}

type MethodRole = 'customer' | 'together' | 'weve';
const METHOD_ROLE_COLUMNS: Array<{ who: MethodRole; label: string; Icon: typeof UserRound }> = [
  { who: 'customer', label: '고객', Icon: UserRound },
  { who: 'together', label: '함께', Icon: Handshake },
  { who: 'weve', label: 'WEVE', Icon: HardHat },
];
const METHOD_ROLE_CHIP: Record<MethodRole, string> = {
  customer: 'bg-[#efe9df] text-[#3d3830]',
  together: 'border border-dashed border-[#bfb3a0] bg-white text-[#514c43]',
  weve: 'bg-[#f6e3b4] text-[#5c4318]',
};
const methodRoleLabel = (who: MethodRole) => METHOD_ROLE_COLUMNS.find((column) => column.who === who)?.label || '';

const optimizedImage = (src: string | undefined, width: number, quality = 88) => {
  if (!src) return '';
  if (!src.includes('cdn.sanity.io')) return src;

  const separator = src.includes('?') ? '&' : '?';
  return `${src}${separator}auto=format&w=${width}&q=${quality}&fit=max`;
};

const responsiveImageSrcSet = (src: string | undefined, widths: number[], quality = 82) => {
  if (!src?.includes('cdn.sanity.io')) return undefined;
  return widths.map((width) => `${optimizedImage(src, width, quality)} ${width}w`).join(', ');
};

const formatPhoneNumber = (value: string) => {
  const digits = value.replace(/\D/g, '').slice(0, 11);

  if (digits.length <= 3) return digits;
  if (digits.length <= 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
};

const locationTitleText = (value?: string) => {
  if (!value || value.includes('안양')) return '전문 인테리어 상담을 시작합니다.';
  return value;
};

const imageObjectPosition = (value?: string, x?: number, y?: number) => {
  if (typeof x === 'number' || typeof y === 'number') {
    return `${Math.round(x ?? 50)}% ${Math.round(y ?? 50)}%`;
  }

  const positions: Record<string, string> = {
    top: 'center top',
    bottom: 'center bottom',
    left: 'left center',
    right: 'right center',
    center: 'center center',
  };

  return positions[value || 'center'] || positions.center;
};

type LandingSection = 'home' | 'portfolio-preview' | 'about' | 'work-method' | 'process' | 'location' | 'faq' | 'contact';

// Projects and categories the server page loaded for the first HTML (without detail photos). null or missing when it
// could not load them; the browser then loads them, as it also does to refresh them.
export type InitialPortfolio = { projects: Project[]; categories: Category[]; liveSites: LiveSite[] };

type WeveDesignLandingProps = {
  initialProject?: Project;
  initialPortfolio?: InitialPortfolio | null;
  initialSection?: LandingSection;
  initialViewMode?: 'main' | 'portfolio';
};

// The list to start with: the server's list, with a project page's own project (which has its photos) in its place.
const firstProjects = (list: Project[] | undefined, project: Project | undefined): Project[] => {
  if (!list) return project ? [project] : [];
  if (!project) return list;
  return list.some((item) => item.id === project.id) ? list.map((item) => (item.id === project.id ? project : item)) : [project, ...list];
};

/** Where the header menu can go on the homepage. */
type MenuSection = 'home' | 'about' | 'history' | 'work-method' | 'faq' | 'location' | 'contact';

const sectionPaths: Record<LandingSection, string> = {
  home: '/',
  'portfolio-preview': '/projects',
  about: '/about',
  'work-method': '/work-method',
  process: '/process',
  location: '/location',
  faq: '/faq',
  contact: '/consultation',
};

const sectionBreadcrumbNames: Record<LandingSection, string> = {
  home: '위브디자인',
  'portfolio-preview': '시공 사례',
  about: '회사 소개',
  'work-method': '공사 방식',
  process: '진행 절차',
  location: '오시는 길',
  faq: '자주 묻는 질문',
  contact: '상담 신청',
};

export default function WeveDesignLanding({
  initialProject,
  initialPortfolio,
  initialSection = 'home',
  initialViewMode = 'main',
}: WeveDesignLandingProps = {}) {
  const isDirectConsultation = initialSection === 'contact';
  const [viewMode, setViewMode] = useState<'main' | 'portfolio'>(initialViewMode);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(initialProject?.id || null);
  const [projects, setProjects] = useState<Project[]>(() => firstProjects(initialPortfolio?.projects, initialProject));
  // True once the project list has really arrived: from the server page, or from the browser's own load below.
  const [projectsLoaded, setProjectsLoaded] = useState(Boolean(initialPortfolio));
  const [isDataLoaded, setIsDataLoaded] = useState(false);
  const [sectionNavigationReady, setSectionNavigationReady] = useState(initialSection === 'home' || initialViewMode === 'portfolio');
  const [categories, setCategories] = useState<Category[]>(initialPortfolio?.categories || []);
  // 공사 안내문: the sites staff put on the homepage. None: no strip and no section.
  const [liveSites, setLiveSites] = useState<LiveSite[]>(initialPortfolio?.liveSites || []);
  const [filter, setFilter] = useState('all');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<'home' | 'about' | 'portfolio' | 'location' | 'contact'>('home');
  const [activeHeroIndex, setActiveHeroIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);
  const [showContactProblems, setShowContactProblems] = useState(false);
  const [consultationStep, setConsultationStep] = useState(0);
  const [formData, setFormData] = useState<ConsultationData>(initialConsultationData);
  // 부분 공사: what is picked in the popup. Kept while the customer looks at the other answers; sent only with 부분 공사.
  const [workPicks, setWorkPicks] = useState<WorkPicks>({});
  const [showWorksDialog, setShowWorksDialog] = useState(false);
  // The 공간 종류 that '이 사례처럼 상담 신청' filled in, '' once the customer picks one themselves.
  const autoFilledSpaceRef = useRef('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [submitStatus, setSubmitStatus] = useState('');
  const [submitErrorMessage, setSubmitErrorMessage] = useState('');
  const [showPrivacyPolicy, setShowPrivacyPolicy] = useState(false);
  const [settings, setSettings] = useState<SiteSettings>(defaultSettings);
  const [hiddenHomepagePopupKeys, setHiddenHomepagePopupKeys] = useState<string[]>([]);
  const [isHeaderScrolled, setIsHeaderScrolled] = useState(false);
  const [showTopButton, setShowTopButton] = useState(false);
  const [socialMenuOpen, setSocialMenuOpen] = useState(false);
  const [mapStatus, setMapStatus] = useState('');
  const [shouldLoadMap, setShouldLoadMap] = useState(false);
  const [shouldLoadConsultationTools, setShouldLoadConsultationTools] = useState(false);
  const [activeConstructionModel, setActiveConstructionModel] = useState<(typeof constructionModels)[number]['id']>('cm');
  const entrySourceRef = useRef('');
  // Spam checks sent with the form: the hidden honeypot field and when the page (and so the form) was opened.
  const honeypotRef = useRef<HTMLInputElement>(null);
  const consultationAdvanceTimerRef = useRef<number | undefined>(undefined);
  // The contact step's fields, so a failed send can move focus to the first one that needs attention.
  const contactFieldRefs = useRef<Partial<Record<ConsultationContactProblem['field'], HTMLElement | null>>>({});
  const formOpenedAtRef = useRef(0);
  useEffect(() => {
    formOpenedAtRef.current = Date.now();
  }, []);
  const methodSectionRef = useRef<HTMLElement | null>(null);
  // The hero's 상담 신청 / 시공 사례 buttons: while they are on screen the phone contact bar stays hidden.
  const heroButtonsRef = useRef<HTMLDivElement | null>(null);
  const [heroButtonsOnScreen, setHeroButtonsOnScreen] = useState(initialViewMode === 'main');
  const heroSlides = useMemo(
    () => [
      {
        image: settings.heroImage || defaultSettings.heroImage,
        alt: settings.heroImageAlt || defaultSettings.heroImageAlt,
        label: settings.heroLabel || fallbackHeroSlides[0].label,
        title: settings.heroTitle || fallbackHeroSlides[0].title,
      },
      {
        image: settings.heroImage2 || defaultSettings.heroImage2,
        alt: settings.heroImage2Alt || defaultSettings.heroImage2Alt,
        label: fallbackHeroSlides[1].label,
        title: fallbackHeroSlides[1].title,
      },
      {
        image: settings.heroImage3 || defaultSettings.heroImage3,
        alt: settings.heroImage3Alt || defaultSettings.heroImage3Alt,
        label: fallbackHeroSlides[2].label,
        title: fallbackHeroSlides[2].title,
      },
    ],
    [
      settings.heroImage,
      settings.heroImage2,
      settings.heroImage3,
      settings.heroImageAlt,
      settings.heroImage2Alt,
      settings.heroImage3Alt,
      settings.heroLabel,
      settings.heroTitle,
    ],
  );
  const activeHero = heroSlides[activeHeroIndex] || heroSlides[0];
  const naverMapClientId = process.env.NEXT_PUBLIC_NAVER_MAP_CLIENT_ID || '';
  const consultationSurveyConfig = useMemo(() => parseConsultationSurveyConfig(settings), [settings]);
  // 연혁 벽: shown only once the manager has written at least one year (홈페이지 관리 > 연혁).
  const historyItems = useMemo(() => readHistoryItems(settings.historyItems), [settings.historyItems]);
  const historyStartYear = settings.historyStartYear || settings.companyStartYear || '2006';
  const historyTitle = splitBarTitle(settings.historyTitle || defaultSettings.historyTitle || '');
  const historyEndYear = settings.historyEndYear || historyLatestYear(historyItems, String(new Date().getFullYear()));
  const homepagePopups = useMemo(() => normalizeHomepagePopups(settings), [settings]);
  const visibleHomepagePopups = useMemo(
    () => homepagePopups.filter((popup) => popup.enabled === 'true' && isPopupWithinDateRange(popup.startDate, popup.endDate) && !hiddenHomepagePopupKeys.includes(popup._key || '')),
    [homepagePopups, hiddenHomepagePopupKeys],
  );
  const { consultationSteps, workParts } = useMemo(() => {
    const selectedAreaGroup =
      consultationSurveyConfig.areaGroups.find((group) => group.propertyOptions.includes(formData.propertyType)) ||
      consultationSurveyConfig.areaGroups[0];
    const { works } = consultationSurveyConfig;
    const workStep: ConsultationStep = { key: 'workScope', title: works.title, options: WORK_SCOPES.map((scope) => scope.value) };
    const steps: ConsultationStep[] = [consultationSurveyConfig.propertyStep, ...(selectedAreaGroup.steps || []).slice(0, 3), workStep, ...consultationSurveyConfig.commonSteps];

    return { consultationSteps: steps, workParts: workPartsFor(works, selectedAreaGroup.id) };
  }, [consultationSurveyConfig, formData.propertyType]);
  const consultationTotalSteps = consultationSteps.length + 1;
  const homepageFaqJsonLd = useMemo(
    () => ({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: homepageFaqItems.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: { '@type': 'Answer', text: item.answer },
      })),
    }),
    [],
  );
  const breadcrumbJsonLd = useMemo(() => {
    if (initialProject) return null;
    const routeName = initialViewMode === 'portfolio' ? '시공 사례' : sectionBreadcrumbNames[initialSection];
    const routePath = initialViewMode === 'portfolio' ? '/portfolio' : sectionPaths[initialSection];
    const itemListElement = [
      { '@type': 'ListItem', position: 1, name: '위브디자인', item: siteUrl },
    ];

    if (routePath !== '/') {
      itemListElement.push({ '@type': 'ListItem', position: 2, name: routeName, item: `${siteUrl}${routePath}` });
    }

    return { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement };
  }, [initialProject, initialSection, initialViewMode]);

  useEffect(() => {
    entrySourceRef.current = new URLSearchParams(window.location.search).get('source') || '';
  }, []);

  useEffect(() => {
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const storageKey = `weve-visit-tracked-${today}`;

    if (window.localStorage.getItem(storageKey)) return;

    window.localStorage.setItem(storageKey, '1');
    fetch('/api/track-visit', { method: 'POST', keepalive: true }).catch(() => {
      window.localStorage.removeItem(storageKey);
    });
  }, []);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) entry.target.classList.add('reveal');
        });
      },
      { threshold: 0.12 },
    );

    document.querySelectorAll('.fade-up').forEach((element) => {
      observer.observe(element);
    });

    return () => observer.disconnect();
  }, [viewMode, filter, projects]);

  useEffect(() => {
    if (heroPaused || heroSlides.length < 2) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      setActiveHeroIndex((current) => (current + 1) % heroSlides.length);
    }, 5600);

    return () => window.clearInterval(timer);
  }, [heroPaused, heroSlides.length]);

  useEffect(() => () => window.clearTimeout(consultationAdvanceTimerRef.current), []);

  useEffect(() => {
    if (activeHeroIndex >= heroSlides.length) setActiveHeroIndex(0);
  }, [activeHeroIndex, heroSlides.length]);

  useEffect(() => {
    const updateHeaderTone = () => {
      setIsHeaderScrolled(window.scrollY > 32);
      setShowTopButton(window.scrollY > Math.max(360, window.innerHeight * 0.55));
    };

    updateHeaderTone();
    window.addEventListener('scroll', updateHeaderTone, { passive: true });

    return () => window.removeEventListener('scroll', updateHeaderTone);
  }, []);

  useEffect(() => {
    const buttons = heroButtonsRef.current;
    if (viewMode !== 'main' || !buttons) {
      setHeroButtonsOnScreen(false);
      return;
    }

    const observer = new IntersectionObserver(([entry]) => setHeroButtonsOnScreen(entry.isIntersecting));
    observer.observe(buttons);
    return () => observer.disconnect();
  }, [viewMode]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const response = await fetch('/api/portfolio', { cache: 'no-store' });
        const data = (await response.json()) as {
          projects?: Project[];
          categories?: Category[];
          liveSites?: LiveSite[];
          settings?: SiteSettings | null;
          error?: string;
        };

        if (!response.ok) throw new Error(data.error || 'Portfolio request failed.');
        setProjects(data.projects || (initialProject ? [initialProject] : []));
        setProjectsLoaded(true);
        setCategories(data.categories || []);
        setLiveSites(data.liveSites || []);
        setSettings({ ...defaultSettings, ...(data.settings || {}) });
      } catch (error) {
        console.warn('포트폴리오 데이터를 불러오지 못했습니다.', error);
      } finally {
        setIsDataLoaded(true);
      }
    };

    fetchData();
  }, [initialProject]);

  useEffect(() => {
    if (initialViewMode !== 'main' || initialSection === 'home' || !isDataLoaded) return;

    const timer = window.setTimeout(() => {
      const section = document.getElementById(initialSection);
      if (section) window.scrollTo({ top: Math.max(0, section.offsetTop - 72), behavior: 'auto' });
      window.setTimeout(() => setSectionNavigationReady(true), 120);
    }, 120);

    return () => window.clearTimeout(timer);
  }, [initialSection, initialViewMode, isDataLoaded]);

  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      const projectId = event.state?.projectId;
      if (projectId) {
        setSelectedProjectId(projectId);
      } else if (!window.location.pathname.startsWith('/portfolio/')) {
        setSelectedProjectId(null);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (viewMode !== 'main') return;

    const mapElement = document.getElementById('location');
    const consultationElement = document.getElementById('contact');
    const observers: IntersectionObserver[] = [];

    if (mapElement && !shouldLoadMap) {
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting) return;
          setShouldLoadMap(true);
          observer.disconnect();
        },
        { rootMargin: '500px 0px' },
      );
      observer.observe(mapElement);
      observers.push(observer);
    }

    if (consultationElement && !shouldLoadConsultationTools) {
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting) return;
          setShouldLoadConsultationTools(true);
          observer.disconnect();
        },
        { rootMargin: '600px 0px' },
      );
      observer.observe(consultationElement);
      observers.push(observer);
    }

    return () => observers.forEach((observer) => observer.disconnect());
  }, [shouldLoadConsultationTools, shouldLoadMap, viewMode]);

  useEffect(() => {
    const todayKey = new Date().toLocaleDateString('sv-SE');
    const hiddenKeys = homepagePopups
      .filter((popup) => window.localStorage.getItem(`weve-popup-hidden-${todayKey}-${popup._key}`) === 'true')
      .map((popup) => popup._key || '')
      .filter(Boolean);

    setHiddenHomepagePopupKeys(hiddenKeys);
  }, [homepagePopups]);

  useEffect(() => {
    if (!naverMapClientId && viewMode === 'main') {
      setMapStatus('네이버 지도 API 키가 설정되지 않았습니다. Vercel 환경변수와 네이버 클라우드 도메인 등록을 확인해주세요.');
    }
  }, [naverMapClientId, viewMode]);

  useEffect(() => {
    if (viewMode === 'portfolio') {
      setActiveSection('portfolio');
      return;
    }
    if (!sectionNavigationReady) return;

    const sectionIds: LandingSection[] = ['home', 'portfolio-preview', 'about', 'work-method', 'process', 'location', 'faq', 'contact'];
    const updateActiveSection = () => {
      // The address belongs to the open photo viewer: writing over its history entry would break the back button.
      if (isPhotoViewerEntry()) return;
      const marker = window.innerHeight * 0.38;
      let id: LandingSection = 'home';

      for (const sectionId of sectionIds) {
        const section = document.getElementById(sectionId);
        if (section && section.getBoundingClientRect().top <= marker) id = sectionId;
      }

        setActiveSection(id === 'portfolio-preview' ? 'portfolio' : id === 'work-method' || id === 'process' || id === 'faq' ? 'about' : (id as typeof activeSection));
        const nextPath = sectionPaths[id];
        const nextUrl = id === 'contact' && entrySourceRef.current
          ? `${nextPath}?source=${encodeURIComponent(entrySourceRef.current)}`
          : nextPath;
        const currentUrl = `${window.location.pathname}${window.location.search}`;
        if (!selectedProjectId && currentUrl !== nextUrl) {
          window.history.replaceState(null, '', nextUrl);
        }
    };

    updateActiveSection();
    window.addEventListener('scroll', updateActiveSection, { passive: true });
    window.addEventListener('resize', updateActiveSection);

    return () => {
      window.removeEventListener('scroll', updateActiveSection);
      window.removeEventListener('resize', updateActiveSection);
    };
  }, [sectionNavigationReady, selectedProjectId, viewMode]);

  const filteredProjects = useMemo(() => {
    if (filter === 'all') return projects;
    return projects.filter((project) => project.category === filter);
  }, [filter, projects]);

  const featuredProjects = useMemo(() => {
    const featured = projects.filter((project) => project.featured);
    return featured.length > 0 ? featured : projects;
  }, [projects]);
  const portfolioListState = projectListState({ loaded: projectsLoaded, count: filteredProjects.length });
  const featuredListState = projectListState({ loaded: projectsLoaded, count: featuredProjects.length });
  const categoriesWithCounts = useMemo(
    () =>
      categories.map((category) => ({
        ...category,
        count: projects.filter((project) => project.category === category.value).length,
      })),
    [categories, projects],
  );

  const showLiveStrip = hasLiveStrip(liveSites);
  const selectedProject = projects.find((project) => project.id === selectedProjectId);
  const PageHeading = selectedProject ? 'h2' : 'h1';
  const openProject = (project: Project) => {
    setSelectedProjectId(project.id);
    window.history.pushState({ projectId: project.id }, '', projectPath(project));
  };
  const closeProject = () => {
    setSelectedProjectId(null);
    const currentSection = activeSection === 'portfolio' ? 'portfolio-preview' : activeSection;
    const fallbackPath = viewMode === 'portfolio' ? '/portfolio' : sectionPaths[currentSection];
    window.history.pushState(null, '', fallbackPath);
  };
  const roadAddress = settings.address || defaultSettings.address;
  const lotAddress = settings.lotAddress || defaultSettings.lotAddress;
  const safePhone = settings.safePhone || defaultSettings.safePhone;
  const companyPhone = settings.companyPhone || defaultSettings.companyPhone;
  const legacyRepresentativeName = String.fromCharCode(44608, 46041, 54840);
  const representativeName =
    settings.representativeName === legacyRepresentativeName
      ? '김현종'
      : settings.representativeName || defaultSettings.representativeName;
  const socialLinks = [
    { key: 'kakao', label: '카카오톡', href: settings.kakaoUrl, icon: MessageCircle, className: 'bg-[#FEE500] text-[#3c1e1e]' },
    { key: 'instagram', label: '인스타그램', href: settings.instagramUrl, icon: Instagram, className: 'bg-gradient-to-br from-[#f58529] via-[#dd2a7b] to-[#515bd4] text-white' },
    { key: 'blog', label: '블로그', href: settings.blogUrl, icon: BookOpen, className: 'bg-[#03C75A] text-white' },
  ].filter((link) => link.href);
  const mapSearchAddress = lotAddress || roadAddress;
  const pickedMapLocation = settings.mapLocation?.lat && settings.mapLocation?.lng ? settings.mapLocation : defaultSettings.mapLocation;
  const selectedConstructionModel =
    constructionModels.find((model) => model.id === activeConstructionModel) || constructionModels[0];
  const methodSupportNote =
    selectedConstructionModel.id === 'cm'
      ? {
          title: '예산 메모',
          body: '고객이 디자인 선택과 일부 의사결정을 직접 가져가면, 턴키 방식보다 총 공사 금액을 조정할 여지가 있습니다.',
        }
      : {
          title: '관리 메모',
          body: '디자인, 자재, 공정 결정을 한 흐름으로 묶어 일정과 책임 주체를 명확하게 관리합니다.',
        };
  // Shown once a send was refused, and kept up to date while the customer fixes each field.
  const contactProblems = showContactProblems ? consultationContactProblems(formData) : [];
  const contactProblem = (field: ConsultationContactProblem['field']) => contactProblems.find((problem) => problem.field === field)?.message;
  const methodLists = [
    { title: '고객이 준비할 것', items: selectedConstructionModel.customerRole.slice(0, 3) },
    { title: '좋은 점', items: selectedConstructionModel.pros.slice(0, 3) },
    { title: '미리 확인할 점', items: selectedConstructionModel.cons },
  ];
  const handleLogoClick = () => {
    setViewMode('main');
    setSelectedProjectId(null);
    setFilter('all');
    setMobileNavOpen(false);
    setActiveSection('home');
    window.history.pushState(null, '', '/');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const showPortfolio = () => {
    setViewMode('portfolio');
    setSelectedProjectId(null);
    setMobileNavOpen(false);
    setActiveSection('portfolio');
    window.history.pushState(null, '', '/portfolio');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const scrollToSection = (sectionId: MenuSection) => {
    setViewMode('main');
    setSelectedProjectId(null);
    setMobileNavOpen(false);
    setActiveSection(sectionId === 'history' || sectionId === 'work-method' || sectionId === 'faq' ? 'about' : sectionId);
    // 연혁 has no page of its own: it is part of 회사 소개, as it is when scrolled past.
    window.history.pushState(null, '', sectionPaths[sectionId === 'history' ? 'about' : sectionId]);

    window.setTimeout(() => {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, viewMode === 'portfolio' ? 80 : 0);
  };

  const findAddressByOpenSearch = async (address: string) => {
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=ko&q=${encodeURIComponent(address)}`,
      );
      const [result] = (await response.json()) as Array<{ lat?: string; lon?: string }>;

      if (!result?.lat || !result?.lon) return null;

      return {
        lat: Number(result.lat),
        lng: Number(result.lon),
      };
    } catch {
      return null;
    }
  };

  const getMapAddressQueries = (address: string) => {
    const normalized = address
      .replace(/\s*,\s*/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^경기\s/, '경기도 ')
      .trim();
    const withoutFloor = normalized
      .replace(/\s*\d+\s*층\s*$/g, '')
      .replace(/\s*[지하]?\d+\s*F\s*$/gi, '')
      .trim();
    const withoutUnit = withoutFloor
      .replace(/\s*\d+\s*호\s*$/g, '')
      .replace(/\s*\([^)]*\)\s*$/g, '')
      .trim();

    return Array.from(new Set([normalized, withoutFloor, withoutUnit].filter(Boolean)));
  };

  const knownAddressLocation = (address: string) => {
    const normalized = address.replace(/\s+/g, '').replace(/,/g, '');

    if (
      normalized.includes('의왕시') &&
      (normalized.includes('오리나무1길12') || normalized.includes('내손동810-3'))
    ) {
      return { lat: 37.38104, lng: 126.97482 };
    }

    return null;
  };

  const getNaverDirectionsUrl = () =>
    'https://map.naver.com/p/search/%EC%9C%84%EB%B8%8C%EB%94%94%EC%9E%90%EC%9D%B8/place/11883947?placePath=/home?bk_query=%EC%9C%84%EB%B8%8C%EB%94%94%EC%9E%90%EC%9D%B8&entry=pll&from=map&fromNxList=true&fromPanelNum=2&timestamp=202606051356&locale=ko&svcName=map_pcv5&searchText=%EC%9C%84%EB%B8%8C%EB%94%94%EC%9E%90%EC%9D%B8&searchType=place';

  const initMap = () => {
    if (typeof window === 'undefined' || !window.naver || viewMode !== 'main') return;
    const mapElement = document.getElementById('map');
    if (!mapElement) return;

    const address = roadAddress;
    const searchAddress = mapSearchAddress;
    setMapStatus('');
    const addressQueries = getMapAddressQueries(searchAddress);
    const pickedLocation =
      pickedMapLocation?.lat && pickedMapLocation?.lng
        ? {
            lat: pickedMapLocation.lat,
            lng: pickedMapLocation.lng,
          }
        : null;
    const verifiedLocation = knownAddressLocation(searchAddress) || knownAddressLocation(roadAddress);
    const fallbackLat = settings.mapLat || defaultSettings.mapLat;
    const fallbackLng = settings.mapLng || defaultSettings.mapLng;

    const drawMap = (lat: number, lng: number) => {
      const location = new window.naver!.maps.LatLng(lat, lng);
      const directionsUrl = getNaverDirectionsUrl();
      const map = new window.naver!.maps.Map(mapElement, {
        center: location,
        zoom: 17,
        zoomControl: true,
      });
      const marker = new window.naver!.maps.Marker({ position: location, map, title: 'WEVE DESIGN', cursor: 'pointer' });
      const infoWindow = new window.naver!.maps.InfoWindow({
        content: `<div style="padding:14px 16px 16px; min-width:250px; line-height:1.5; color:#222; background:#fff;"><div style="display:flex; align-items:center; gap:8px; margin-bottom:6px;"><img src="/weve-mark.webp" alt="" width="22" height="22" style="width:22px; height:22px; object-fit:contain;"/><strong style="display:block;">WEVE DESIGN</strong></div><span style="display:block; font-size:13px;">도로명: ${roadAddress}<br/>지번: ${lotAddress}<br/>인테리어 리모델링 상담</span><div style="margin-top:12px;"><a href="${directionsUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-flex; align-items:center; padding:5px 8px; border-radius:6px; background:#171512; color:#fff; font-size:11px; line-height:1.2; font-weight:700; text-decoration:none; white-space:nowrap;">네이버 지도 길찾기</a></div></div>`,
      });

      window.naver!.maps.Event.addListener(marker, 'click', () => {
        window.open(directionsUrl, '_blank', 'noopener,noreferrer');
      });
      infoWindow.open(map, marker);
    };

    if (pickedLocation) {
      drawMap(pickedLocation.lat, pickedLocation.lng);
      return;
    }

    if (verifiedLocation) {
      drawMap(verifiedLocation.lat, verifiedLocation.lng);
      return;
    }

    const drawKnownOrFallback = () => {
      const knownLocation = knownAddressLocation(searchAddress);

      if (knownLocation) {
        drawMap(knownLocation.lat, knownLocation.lng);
        setMapStatus('');
        return;
      }

      setMapStatus('주소를 찾지 못해 기본 위치를 표시하고 있습니다. 주소를 도로명까지 자세히 입력해 주세요.');
      drawMap(fallbackLat, fallbackLng);
    };

    const geocodeByNaver = (queryIndex = 0) => {
      if (!window.naver?.maps.Service?.geocode || !addressQueries[queryIndex]) {
        return false;
      }

      window.naver.maps.Service.geocode({ query: addressQueries[queryIndex] }, async (status, response) => {
        const result = response?.v2?.addresses?.[0];

        if (status === window.naver!.maps.Service?.Status.OK && result) {
          drawMap(Number(result.y), Number(result.x));
          return;
        }

        if (addressQueries[queryIndex + 1]) {
          geocodeByNaver(queryIndex + 1);
          return;
        }

        const searchedLocation = await findAddressByOpenSearch(addressQueries[addressQueries.length - 1] || searchAddress);
        if (searchedLocation) {
          drawMap(searchedLocation.lat, searchedLocation.lng);
          return;
        }

        drawKnownOrFallback();
      });

      return true;
    };

    if (geocodeByNaver()) return;

    findAddressByOpenSearch(addressQueries[addressQueries.length - 1] || searchAddress).then((searchedLocation) => {
      if (searchedLocation) {
        drawMap(searchedLocation.lat, searchedLocation.lng);
        return;
      }

      drawKnownOrFallback();
    });
  };

  useEffect(() => {
    initMap();
  }, [mapSearchAddress, roadAddress, lotAddress, pickedMapLocation?.lat, pickedMapLocation?.lng, settings.mapLat, settings.mapLng, viewMode]);

  const currentConsultationStep = consultationSteps[consultationStep];
  const consultationProgress = ((consultationStep + 1) / consultationTotalSteps) * 100;

  const resetSubmitMessage = () => {
    setSubmitStatus('');
    setSubmitErrorMessage('');
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value, type } = event.target;
    const nextValue =
      type === 'checkbox' && event.target instanceof HTMLInputElement
        ? event.target.checked
        : name === 'phone'
          ? formatPhoneNumber(value)
          : name === 'email'
            ? value.replace(/\s/g, '')
            : value;

    setFormData((current) => ({ ...current, [name]: nextValue }));
    resetSubmitMessage();
  };

  const selectConsultationOption = (key: ConsultationStepKey, value: string) => {
    // A space the customer picks is theirs: no later project clears it (projectConsultationSpace).
    if (key === 'propertyType') autoFilledSpaceRef.current = '';
    if (key === 'propertyType' && formData.propertyType !== value) setWorkPicks({});
    setFormData((current) => {
      if (key === 'propertyType' && current.propertyType !== value) {
        return {
          ...current,
          propertyType: value,
          areaRange: '',
          homeStatus: '',
          reason: '',
          workScope: '',
          budget: '',
          timeline: '',
        };
      }

      return { ...current, [key]: value };
    });
    resetSubmitMessage();
  };

  // 사례 상세의 '이 사례처럼 상담 신청': close the detail, go to the form, and fill what the project tells us. The space
  // (공간 종류) only when the category maps to it for certain; the note '관심 사례: …' in 요청사항, where it can be edited.
  // A space a project filled in, unlike one the customer picked, goes again when a project without a space comes next.
  const consultAboutProject = (project: Project) => {
    const mapped = consultationSpaceForCategory(project, consultationSurveyConfig.propertyStep.options);
    const { space, autoFilled } = projectConsultationSpace(formData.propertyType, autoFilledSpaceRef.current, mapped);
    autoFilledSpaceRef.current = autoFilled;
    const spaceChanged = formData.propertyType !== space;
    setFormData((current) => ({
      ...current,
      // A different space changes the questions that follow, so its answers start over, as when the customer picks it.
      ...(spaceChanged ? { propertyType: space, areaRange: '', homeStatus: '', reason: '', workScope: '', budget: '', timeline: '' } : {}),
      message: withInterestNote(current.message, project.title),
    }));
    if (spaceChanged) {
      setWorkPicks({});
      setConsultationStep(0);
    }
    setIsSubmitted(false);
    resetSubmitMessage();
    scrollToSection('contact');
  };

  const isCurrentStepComplete = () => {
    // 상세 주소 (동·호수) is optional; the base address from the postcode search is not.
    if (consultationStep === consultationTotalSteps - 1) return consultationContactComplete(formData);

    return Boolean(formData[currentConsultationStep.key]);
  };

  // A choice answers the question, so the form moves on by itself after a short beat that shows the pick.
  const chooseConsultationOption = (key: ConsultationStepKey, value: string) => {
    selectConsultationOption(key, value);
    const answeredStep = consultationStep;
    window.clearTimeout(consultationAdvanceTimerRef.current);
    consultationAdvanceTimerRef.current = window.setTimeout(() => setConsultationStep(answeredStep + 1), 240);
  };

  // 부분 공사 opens the popup and is the answer only once it is left with something picked, or skipped on purpose.
  const chooseWorkScope = (scope: string) => {
    if (scope !== WORK_SCOPE_PARTIAL || workParts.length === 0) {
      chooseConsultationOption('workScope', scope);
      return;
    }
    window.clearTimeout(consultationAdvanceTimerRef.current);
    resetSubmitMessage();
    setShowWorksDialog(true);
  };

  const endWorksDialog = (end: WorksDialogEnd) => {
    setShowWorksDialog(false);
    if (end === 'skip') chooseConsultationOption('workScope', WORK_SCOPE_PARTIAL);
    else if (countPicks(workParts, workPicks) > 0) selectConsultationOption('workScope', WORK_SCOPE_PARTIAL);
    else if (formData.workScope === WORK_SCOPE_PARTIAL) selectConsultationOption('workScope', '');
  };

  const goToNextConsultationStep = () => {
    if (!isCurrentStepComplete()) {
      setSubmitStatus('missing');
      return;
    }

    setConsultationStep((step) => Math.min(step + 1, consultationTotalSteps - 1));
    resetSubmitMessage();
  };

  const goToPreviousConsultationStep = () => {
    window.clearTimeout(consultationAdvanceTimerRef.current);
    setShowContactProblems(false);
    setConsultationStep((step) => Math.max(step - 1, 0));
    resetSubmitMessage();
  };

  const openPostcodeSearch = () => {
    if (!window.daum?.Postcode) {
      setSubmitStatus('server');
      setSubmitErrorMessage('우편번호 검색을 불러오는 중입니다. 잠시 후 다시 눌러주세요.');
      return;
    }

    new window.daum.Postcode({
      oncomplete: (data) => {
        const baseAddress = data.roadAddress || data.jibunAddress || '';
        const buildingName = data.buildingName && data.apartment === 'Y' ? ` (${data.buildingName})` : '';

        setFormData((current) => ({
          ...current,
          postcode: data.zonecode || '',
          address: `${baseAddress}${buildingName}`.trim(),
          detailAddress: '',
        }));
        resetSubmitMessage();
      },
    }).open();
  };

  const handleSubmit = async () => {
    const payload = {
      name: formData.name.trim(),
      phone: formData.phone.trim(),
      email: formData.email.trim(),
      siteType: formData.propertyType.trim(),
      propertyType: formData.propertyType.trim(),
      areaRange: formData.areaRange.trim(),
      homeStatus: formData.homeStatus.trim(),
      reason: formData.reason.trim(),
      workScope: formData.workScope,
      workDetail: formData.workScope === WORK_SCOPE_PARTIAL ? workDetailText(workParts, workPicks) : '',
      budget: formData.budget.trim(),
      timeline: formData.timeline.trim(),
      postcode: formData.postcode.trim(),
      detailAddress: formData.detailAddress.trim(),
      privacyAgreed: formData.privacyAgreed,
      address: formData.address.trim(),
      message: formData.message.trim(),
      source: entrySourceRef.current,
      website: honeypotRef.current?.value || '',
      startedAt: formOpenedAtRef.current,
    };

    const firstProblem = consultationContactProblems(formData)[0];
    if (firstProblem || !consultationComplete(payload)) {
      setSubmitStatus('missing');
      setShowContactProblems(true);
      if (firstProblem) window.requestAnimationFrame(() => contactFieldRefs.current[firstProblem.field]?.focus());
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch('/api/send-consultation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (response.ok) {
        setIsSubmitted(true);
        setShowContactProblems(false);
        setConsultationStep(0);
        setFormData(initialConsultationData);
        setWorkPicks({});
        setSubmitStatus('');
        setSubmitErrorMessage('');
      } else {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        setSubmitErrorMessage(data?.error || '상담 신청 전송 설정을 확인해야 합니다.');
        setSubmitStatus('server');
      }
    } catch {
      setSubmitErrorMessage('네트워크 문제로 전송하지 못했습니다. 잠시 후 다시 시도해 주세요.');
      setSubmitStatus('server');
    } finally {
      setIsSubmitting(false);
    }
  };

  const closeHomepagePopup = (popupKey: string, hideToday = false) => {
    if (hideToday) {
      const todayKey = new Date().toLocaleDateString('sv-SE');
      window.localStorage.setItem(`weve-popup-hidden-${todayKey}-${popupKey}`, 'true');
    }
    setHiddenHomepagePopupKeys((current) => (current.includes(popupKey) ? current : [...current, popupKey]));
  };
  const closeAllHomepagePopups = (hideToday = false) => {
    const popupKeys = homepagePopups.map((popup) => popup._key || '').filter(Boolean);
    if (hideToday) {
      const todayKey = new Date().toLocaleDateString('sv-SE');
      popupKeys.forEach((popupKey) => window.localStorage.setItem(`weve-popup-hidden-${todayKey}-${popupKey}`, 'true'));
    }
    setHiddenHomepagePopupKeys((current) => Array.from(new Set([...current, ...popupKeys])));
  };

  if (viewMode === 'portfolio') {
    return (
      <div className="min-h-screen bg-[#fffdf8] text-[#171512]">
        <Header
          mobileNavOpen={mobileNavOpen}
          activeSection={activeSection}
          phone={safePhone}
          socialLinks={socialLinks}
          overlay={false}
          scrolled={isHeaderScrolled}
          hasHistory={historyItems.length > 0}
          onLogoClick={handleLogoClick}
          onPortfolioClick={showPortfolio}
          onSectionClick={scrollToSection}
          onMenuChange={setMobileNavOpen}
        />
        <main className="pb-24">
          <section className="relative flex min-h-[420px] items-center justify-center overflow-hidden px-5 pt-28 text-center text-white md:px-8">
            <img
              src={optimizedImage(settings.heroImage || defaultSettings.heroImage, 1800, 80)}
              srcSet={responsiveImageSrcSet(settings.heroImage || defaultSettings.heroImage, [640, 960, 1400, 1800], 78)}
              sizes="100vw"
              width={1800}
              height={1125}
              alt={settings.heroImageAlt || defaultSettings.heroImageAlt}
              className="absolute inset-0 h-full w-full object-cover"
              fetchPriority="high"
            />
            <div className="absolute inset-0 bg-[#171512]/60" />
            <div className="absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-[#171512]/65 to-transparent" />
            <div className="relative z-10 fade-up">
              <PageHeading data-preview-target="portfolioTitle" className="text-5xl font-semibold leading-tight tracking-normal md:text-7xl">
                {siteLabel(settings.portfolioTitle, defaultSettings.portfolioTitle)}
              </PageHeading>
              <button
                onClick={handleLogoClick}
                className="mx-auto mt-8 inline-flex items-center gap-2 text-sm font-semibold text-white/82 transition hover:text-white"
              >
                <ArrowLeft size={18} />
                홈으로 돌아가기
              </button>
            </div>
          </section>

          <div className="mx-auto max-w-7xl px-5 md:px-8">
            <div className="fade-up -mt-8 relative z-10 mx-auto flex max-w-5xl flex-wrap justify-center gap-2 rounded-[10px] border border-[#eadfcd] bg-[#fffdf8]/96 px-4 py-4 shadow-[0_18px_55px_rgba(57,46,31,0.11)] backdrop-blur">
              <FilterButton active={filter === 'all'} count={projects.length} onClick={() => setFilter('all')}>
                전체
              </FilterButton>
              {categoriesWithCounts.map((category) => (
                <FilterButton
                  key={category.value}
                  active={filter === category.value}
                  count={category.count}
                  onClick={() => setFilter(category.value)}
                >
                  {category.title}
                </FilterButton>
              ))}
            </div>

            {/* Phones: two compact cards a row, so a screen shows several projects. From md up: as before. */}
            <section
              className="mt-10 grid grid-cols-2 gap-x-3 gap-y-6 md:mt-16 md:gap-x-7 md:gap-y-12 lg:grid-cols-3"
              aria-busy={portfolioListState === 'loading' || undefined}
            >
              {filteredProjects.map((project) => (
                <PortfolioGalleryCard key={project.id} project={project} onClick={() => openProject(project)} />
              ))}
              {portfolioListState === 'loading' &&
                Array.from({ length: 6 }, (_, index) => <PortfolioGalleryCardSkeleton key={index} />)}
              {portfolioListState === 'empty' && (
                <div className="col-span-full border border-dashed border-[#cfc6b8] bg-white p-10 text-center text-[#625d54]">
                  준비 중인 시공 사례가 없습니다.
                </div>
              )}
            </section>
          </div>
        </main>

        <MobileContactBar
          phone={safePhone}
          kakaoUrl={settings.kakaoUrl}
          visible={contactBarVisible({ heroButtonsOnScreen: false, inConsultation: false, projectOpen: Boolean(selectedProject) })}
          onContactClick={() => scrollToSection('contact')}
        />
        {selectedProject && (
          <ProjectModal project={selectedProject} phone={safePhone} listLoading={!isDataLoaded} onClose={closeProject} onConsult={() => consultAboutProject(selectedProject)} />
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#fffdf8] text-[#171512]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(homepageFaqJsonLd) }} />
      {breadcrumbJsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />}
      {naverMapClientId && shouldLoadMap && (
        <Script
          strategy="afterInteractive"
          src={`https://openapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${encodeURIComponent(naverMapClientId)}&submodules=geocoder`}
          onReady={initMap}
          onError={() => setMapStatus('네이버 지도 API를 불러오지 못했습니다. API 키와 허용 도메인을 확인해주세요.')}
        />
      )}
      {shouldLoadConsultationTools && (
        <Script strategy="afterInteractive" src="https://t1.daumcdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js" />
      )}

      {/* Floating SNS and back-to-top buttons: desktop only. On phones they covered the text; MobileContactBar replaces them. */}
      <div className="fixed bottom-5 right-5 z-40 hidden flex-col items-end gap-2 md:flex">
        {socialLinks.length > 0 && socialMenuOpen && (
          <div className="grid gap-2 rounded-2xl border border-[#eadfcd] bg-white/95 p-2 shadow-[0_18px_48px_rgba(23,21,18,0.18)] backdrop-blur">
            {socialLinks.map((link) => {
              const Icon = link.icon;
              return (
                <a
                  key={link.key}
                  href={link.href}
                  target="_blank"
                  rel="noreferrer"
                  className="group flex items-center gap-2 rounded-xl px-2 py-1.5 text-sm font-bold text-[#171512] transition hover:bg-[#fff7df]"
                  onClick={() => setSocialMenuOpen(false)}
                >
                  <span className={`inline-flex h-10 w-10 items-center justify-center rounded-full shadow-sm ${link.className}`}>
                    <Icon size={20} />
                  </span>
                  <span className="min-w-[74px] pr-2">{link.label}</span>
                </a>
              );
            })}
          </div>
        )}
        <div className="flex items-center gap-2">
        {showTopButton && (
          <button
            type="button"
            onClick={scrollToTop}
            aria-label="맨 위로 가기"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#d8d1c5] bg-white text-[#171512] shadow-lg transition hover:-translate-y-0.5 hover:bg-[#fff7df]"
          >
            <ArrowUp size={20} />
          </button>
        )}
        {socialLinks.length > 0 && (
          <button
            type="button"
            onClick={() => setSocialMenuOpen((value) => !value)}
            aria-expanded={socialMenuOpen}
            aria-label="SNS 링크 열기"
            className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#171512] text-white shadow-xl transition hover:-translate-y-0.5 hover:bg-[#2d2922]"
          >
            {socialMenuOpen ? <X size={22} /> : <Share2 size={22} />}
          </button>
        )}
        </div>
      </div>

      <Header
          mobileNavOpen={mobileNavOpen}
          activeSection={activeSection}
          phone={safePhone}
          socialLinks={socialLinks}
          overlay={viewMode === 'main'}
          scrolled={isHeaderScrolled}
          hasHistory={historyItems.length > 0}
          onLogoClick={handleLogoClick}
          onPortfolioClick={showPortfolio}
          onSectionClick={scrollToSection}
          onMenuChange={setMobileNavOpen}
      />
      {initialSection === 'home' && !selectedProject && (
        <HomepagePopupWindows popups={visibleHomepagePopups} onClose={closeHomepagePopup} onCloseAll={closeAllHomepagePopups} onPortfolioClick={showPortfolio} onContactClick={() => scrollToSection('contact')} />
      )}
      <MobileContactBar
        phone={safePhone}
        kakaoUrl={settings.kakaoUrl}
        visible={contactBarVisible({
          heroButtonsOnScreen,
          inConsultation: isDirectConsultation || activeSection === 'contact',
          projectOpen: Boolean(selectedProject),
        })}
        onContactClick={() => scrollToSection('contact')}
      />

      <main>
        {/* With the 공사 안내문 strip the first screen is exactly the visible height, so the strip sits at its bottom edge. */}
        <section id="home" className={`relative overflow-hidden ${showLiveStrip ? 'flex min-h-[100svh] flex-col' : 'min-h-screen'}`}>
          <div className="absolute inset-0">
            <img
              key={`${activeHero.image}-${activeHeroIndex}`}
              src={optimizedImage(activeHero.image, 1800, 80)}
              srcSet={responsiveImageSrcSet(activeHero.image, [640, 960, 1400, 1800], 78)}
              sizes="100vw"
              width={1800}
              height={1125}
              alt={activeHero.alt}
              className="absolute inset-0 h-full w-full object-cover"
              loading="eager"
              fetchPriority="high"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#18130d]/86 via-[#2a2118]/38 to-[#17120c]/10" />
            <div className="absolute inset-y-0 left-0 w-[64%] bg-gradient-to-r from-[#1d1710]/74 via-[#2b2117]/34 to-transparent" />
            <div className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-[#17120d]/74 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 h-52 bg-gradient-to-t from-[#17120d]/42 to-transparent" />
          </div>

          <div
            className={`relative z-10 mx-auto flex w-full max-w-[1600px] items-center px-5 pt-24 sm:px-8 md:px-10 md:pt-28 lg:px-12 xl:px-16 ${
              showLiveStrip ? 'flex-1 pb-6 md:pb-10' : 'min-h-[100svh] pb-14 md:pb-16'
            }`}
          >
            <div className="fade-up w-full max-w-[680px]">
              <PageHeading data-preview-target="heroTitle" className="hero-title max-w-[660px] text-[2.18rem] font-semibold leading-[1.12] tracking-[-0.01em] text-balance sm:text-[3.25rem] md:text-[4.1rem] md:leading-[1.08] lg:text-[4.55rem]">
                {settings.heroTitle || activeHero.title}
              </PageHeading>
              <p data-preview-target="heroDescription" className="mt-5 max-w-[610px] text-[15px] leading-7 text-white md:mt-6 md:text-base md:leading-7">
                {settings.heroDescription || defaultSettings.heroDescription}
              </p>
              <ul className="mt-4 flex max-w-[700px] flex-wrap gap-x-4 gap-y-1 text-xs font-semibold leading-6 text-white md:mt-5 md:gap-x-5 md:text-sm">
                {serviceLines.map((service) => (
                  <li key={service}>{service}</li>
                ))}
              </ul>
              {/* Side by side on phones when the strip is there, so both fit on the first screen. */}
              <div ref={heroButtonsRef} className={`mt-7 gap-3 sm:flex sm:flex-row ${showLiveStrip ? 'grid grid-cols-2' : 'flex flex-col'}`}>
                <a
                  href="#contact"
                  data-preview-target="primaryButtonLabel"
                  className="btn btn-primary px-3 py-3 text-sm shadow-[0_14px_34px_rgba(191,143,51,0.25)] sm:px-5"
                >
                  {settings.primaryButtonLabel || defaultSettings.primaryButtonLabel}
                  <ChevronRight size={18} />
                </a>
                {/* A link like 상담 신청 beside it, so the two get the same size and weight: on a <button> the global
                    font reset in globals.css overrides text-sm and the .btn weight. */}
                <a
                  href="/portfolio"
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                    event.preventDefault();
                    showPortfolio();
                  }}
                  data-preview-target="secondaryButtonLabel"
                  className="btn btn-secondary border-white px-3 py-3 text-sm shadow-[0_14px_34px_rgba(0,0,0,0.14)] sm:px-5"
                >
                  {siteLabel(settings.secondaryButtonLabel, defaultSettings.secondaryButtonLabel)}
                  <ArrowUpRight size={18} />
                </a>
              </div>
              {heroSlides.length > 1 && (
                <div className="-ml-2 mt-6 flex items-center">
                  {heroSlides.map((slide, index) => (
                    <button
                      key={slide.image}
                      type="button"
                      onClick={() => setActiveHeroIndex(index)}
                      aria-label={`${index + 1}번째 사진 보기`}
                      aria-current={index === activeHeroIndex ? 'true' : undefined}
                      className="group flex h-8 w-8 items-center justify-center rounded-full"
                    >
                      <span
                        className={`h-2 rounded-full transition-all duration-300 ${
                          index === activeHeroIndex ? 'w-5 bg-[#f1c76a]' : 'w-2 bg-white/70 group-hover:bg-white'
                        }`}
                      />
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setHeroPaused((paused) => !paused)}
                    aria-label={heroPaused ? '사진 자동 넘김 다시 시작' : '사진 자동 넘김 멈추기'}
                    className="ml-1 flex h-8 w-8 items-center justify-center rounded-full text-white/85 transition hover:bg-white/15 hover:text-white"
                  >
                    {heroPaused ? <Play size={14} fill="currentColor" /> : <Pause size={14} fill="currentColor" />}
                  </button>
                </div>
              )}
            </div>
          </div>
          {showLiveStrip && (
            <LiveSitesStrip sites={liveSites} onOpen={() => document.getElementById('live-sites')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
          )}
        </section>

        {liveSites.length > 0 && <LiveSitesBoard sites={liveSites} phone={companyPhone} />}

        <section id="portfolio-preview" className="scroll-mt-8 bg-[#fffaf0] px-4 py-16 md:px-8 md:py-24">
          <div className="mx-auto max-w-7xl">
            <div className="mb-7 flex flex-col justify-between gap-4 md:mb-10 md:flex-row md:items-end md:gap-6">
              <h2 data-preview-target="projectSectionTitle" className="text-3xl font-semibold tracking-normal text-balance md:text-[44px] md:leading-tight">
                {siteLabel(settings.projectSectionTitle, defaultSettings.projectSectionTitle)}
              </h2>
              <button
                onClick={showPortfolio}
                data-preview-target="projectButtonLabel"
                className="btn btn-secondary self-start px-5 py-3 md:self-auto"
              >
                {siteLabel(settings.projectButtonLabel, defaultSettings.projectButtonLabel)}
                <ArrowUpRight size={18} />
              </button>
            </div>

            {featuredProjects.length > 0 && (
              <FlowingRow
                items={featuredProjects}
                itemKey={(project) => project.id}
                renderItem={(project, copy) => <ProjectCard project={project} copy={copy} onClick={() => openProject(project)} />}
                itemClassName="w-[78vw] max-w-[320px] shrink-0 sm:w-[340px] sm:max-w-none lg:w-[390px]"
                name="시공 사례"
                held={Boolean(selectedProject)}
              />
            )}
            {featuredListState === 'loading' && (
              <div className="-mx-4 flex items-stretch gap-5 overflow-hidden px-4 pb-5 md:-mx-8 md:px-8" aria-busy="true">
                {Array.from({ length: 3 }, (_, index) => (
                  <div key={index} className="w-[78vw] max-w-[320px] shrink-0 sm:w-[340px] sm:max-w-none lg:w-[390px]">
                    <ProjectCardSkeleton />
                  </div>
                ))}
              </div>
            )}
            {featuredListState === 'empty' && (
              <div className="rounded-[10px] border border-dashed border-[#cfc6b8] bg-white p-10 text-[#625d54]">준비 중인 시공 사례가 없습니다.</div>
            )}
          </div>
        </section>

        <section id="about" className="scroll-mt-8 bg-white px-4 py-16 md:px-8 md:py-24">
          <div className="mx-auto max-w-7xl">
            <AboutShowcase
              slots={aboutSlots(settings)}
              cards={strengths}
              photoSrc={(src) => optimizedImage(src, 1200, 84) || src}
              head={
                <>
                  <h2 data-preview-target="aboutTitle" className="text-3xl font-semibold leading-tight tracking-normal text-balance md:text-[44px]">
                    {settings.aboutTitle || defaultSettings.aboutTitle}
                  </h2>
                  <p data-preview-target="aboutBody" className="mt-4 text-base leading-7 text-[#625d54] md:mt-7 md:text-lg md:leading-8">
                    {settings.aboutBody || defaultSettings.aboutBody}
                  </p>
                  <p className="mt-4 rounded-[10px] border border-[#eadfcd] bg-[#fffaf0] p-4 text-sm leading-6 text-[#625d54] md:mt-5 md:p-5 md:text-base md:leading-8">
                    위브디자인은 의왕과 안양 생활권을 중심으로 아파트, 주거 공간, 상업 공간 인테리어 리모델링을 상담하고 현장 중심으로 관리합니다.
                  </p>
                </>
              }
            />
          </div>
        </section>

        {historyItems.length > 0 && (
          <section id="history" className="scroll-mt-8 bg-[#f7f4ee] px-4 py-16 md:px-8 md:py-24">
            <div className="mx-auto max-w-7xl">
              <h2 data-preview-target="historyTitle" className="text-3xl font-semibold leading-tight tracking-normal text-balance md:text-[44px]">
                {historyTitle.lead && <span className="hidden sm:inline">{historyTitle.lead}</span>}
                {historyTitle.main}
              </h2>
              <p data-preview-target="historyBody" className="mt-4 max-w-3xl text-base leading-7 text-[#625d54] md:text-lg md:leading-8">
                {settings.historyBody || `${historyStartYear}년부터 지금까지, 해마다 시공한 현장을 한 줄 위에 놓았습니다.`}
              </p>
              <div className="mt-10 md:mt-14">
                <HistoryWall
                  responsive
                  items={historyItems}
                  startYear={historyStartYear}
                  startText={settings.historyStartText || defaultSettings.historyStartText}
                  endYear={historyEndYear}
                  endText={settings.historyEndText || defaultSettings.historyEndText}
                  photoSrc={(src) => optimizedImage(src, 400, 80) || src}
                />
              </div>
            </div>
          </section>
        )}

        <section ref={methodSectionRef} id="work-method" className="scroll-mt-8 bg-[#fffaf2] px-4 py-16 text-[#171512] md:px-8 md:py-24">
          <div className="mx-auto max-w-7xl">
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:items-end lg:gap-12">
              <div>
                <h2 className="text-3xl font-semibold leading-tight tracking-normal text-balance md:text-[44px]">
                  공사 범위와 결정 방식에 맞춰 진행 흐름을 정합니다.
                </h2>
                <p className="mt-4 max-w-2xl text-base leading-7 text-[#625d54] md:mt-5 md:text-lg md:leading-8">
                  디자인을 직접 준비하고 현장 관리를 맡길지, 디자인 제안부터 마감 이후 관리까지 한 흐름으로 맡길지에 따라 상담과
                  견적 방식이 달라집니다.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-1 rounded-full border border-[#eadfcd] bg-white p-1" role="group" aria-label="진행 방식 고르기">
                {constructionModels.map((model) => {
                  const active = selectedConstructionModel.id === model.id;
                  return (
                    <button
                      key={model.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setActiveConstructionModel(model.id)}
                      className={`h-12 rounded-full px-4 text-base font-semibold transition md:h-14 md:text-lg ${
                        active ? 'bg-[#171512] text-white' : 'text-[#514c43] hover:bg-[#f8f4ec] hover:text-[#171512]'
                      }`}
                    >
                      {model.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-8 rounded-[10px] border border-[#eadfcd] bg-white md:mt-12">
              <div className="grid gap-8 p-5 md:p-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-12 lg:p-10">
                <div>
                  <h3 className="text-[1.45rem] font-semibold leading-tight text-balance sm:text-2xl md:text-3xl">{selectedConstructionModel.title}</h3>
                  <p className="mt-4 text-sm font-semibold text-[#7a5c34]">이런 분께 맞습니다</p>
                  <p className="mt-1 text-base font-semibold leading-7">{selectedConstructionModel.bestFor}</p>
                  <p className="mt-4 hidden text-[15px] leading-7 text-[#625d54] lg:block">{methodSupportNote.body}</p>
                </div>

                {/* Who does what: the one difference between the two ways of working, readable at a glance. */}
                <div>
                  <h4 className="sr-only">누가 무엇을 맡나요</h4>
                  <table className="w-full table-fixed border-collapse text-left">
                    <thead>
                      <tr className="text-sm text-[#6f675c]">
                        <th className="w-[38%] pb-2 font-normal sm:w-[40%]">
                          <span className="sr-only">일</span>
                        </th>
                        {METHOD_ROLE_COLUMNS.map(({ who, label, Icon }) => (
                          <th key={who} scope="col" className="pb-2 text-center font-semibold">
                            <span className="inline-flex items-center gap-1.5">
                              <Icon size={15} aria-hidden="true" />
                              {label}
                            </span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {selectedConstructionModel.roles.map((role) => (
                        <tr key={role.area} className="border-t border-[#eee6da]">
                          <th scope="row" className="py-3 pr-2 text-[15px] font-medium leading-snug text-[#171512]">
                            {role.area}
                          </th>
                          {METHOD_ROLE_COLUMNS.map(({ who }) => (
                            <td key={who} className="py-3 text-center">
                              {role.who === who ? (
                                <span className={`inline-flex min-w-[3.25rem] justify-center rounded-full px-2.5 py-1 text-[13px] font-semibold sm:px-3 ${METHOD_ROLE_CHIP[who]}`}>
                                  {'note' in role ? role.note : methodRoleLabel(who)}
                                </span>
                              ) : (
                                <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#e3dbcd]" aria-hidden="true" />
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="border-t border-[#eadfcd] p-5 md:p-8">
                <h4 className="text-base font-semibold">진행 순서</h4>
                <ol className="relative mt-5 grid gap-4 sm:grid-cols-5 sm:gap-3">
                  <span className="absolute left-[10%] right-[10%] top-6 hidden h-px bg-[#e3dbcd] sm:block" aria-hidden="true" />
                  {selectedConstructionModel.workflow.map(({ title, body, lead, Icon }, index) => (
                    <li key={title} className="relative flex items-center gap-3 sm:flex-col sm:items-center sm:gap-0 sm:text-center">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#d8d1c5] bg-white text-[#171512] sm:h-12 sm:w-12">
                        <Icon size={20} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1 sm:mt-3 sm:flex-none">
                        <span className="block text-xs font-semibold tabular-nums text-[#7a5c34]">{index + 1}단계</span>
                        <span className="mt-0.5 block text-base font-semibold leading-snug">{title}</span>
                        <span className="sr-only"> · {body}</span>
                      </span>
                      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold sm:mt-2 ${METHOD_ROLE_CHIP[lead]}`}>
                        {methodRoleLabel(lead)}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>

              <details className="group border-t border-[#eadfcd]">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 marker:content-none md:px-8">
                  <span className="text-base font-semibold">자세히 보기 · 준비할 것, 좋은 점, 확인할 점</span>
                  <ChevronDown size={18} className="shrink-0 text-[#7a5c34] transition group-open:rotate-180" aria-hidden="true" />
                </summary>
                <div className="px-5 pb-6 md:px-8 md:pb-8">
                  <p className="max-w-3xl text-[15px] leading-7 text-[#625d54]">{selectedConstructionModel.summary}</p>
                  <div className="mt-6 grid gap-6 md:grid-cols-3">
                    {methodLists.map(({ title, items }) => (
                      <div key={title}>
                        <h5 className="text-[15px] font-semibold">{title}</h5>
                        <ul className="mt-2 grid gap-2 text-[15px] leading-7 text-[#625d54]">
                          {items.map((item) => (
                            <li key={item} className="flex gap-2.5">
                              <Check className="mt-1.5 shrink-0 text-[#8f6f43]" size={15} aria-hidden="true" />
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                  <ol className="mt-6 grid gap-3 text-sm leading-6 text-[#625d54] sm:grid-cols-2 lg:grid-cols-5">
                    {selectedConstructionModel.workflow.map((step, index) => (
                      <li key={step.title}>
                        <span className="font-semibold text-[#171512]">
                          {index + 1}. {step.title}
                        </span>
                        <br />
                        {step.body}
                      </li>
                    ))}
                  </ol>
                </div>
              </details>
            </div>
          </div>
        </section>

        <section id="process" className="scroll-mt-8 bg-[#fffaf0] px-4 py-16 md:px-8 md:py-24">
          <div className="mx-auto max-w-7xl">
            <h2 data-preview-target="processTitle" className="mb-8 max-w-3xl text-3xl font-semibold tracking-normal text-balance md:mb-12 md:text-[44px] md:leading-tight">
              {settings.processTitle || defaultSettings.processTitle}
            </h2>
            <ol className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
              {processSteps.map((step) => (
                <li key={step.number} className="rounded-[10px] border border-[#eadfcd] bg-white p-4 md:p-6">
                  <span className="text-sm font-semibold tabular-nums text-[#7a5c34]">{step.number}</span>
                  <h3 className="mt-4 text-[19px] font-semibold md:mt-8 md:text-[22px]">{step.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-[#625d54] md:mt-4 md:text-base md:leading-7">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="location" className="scroll-mt-8 bg-white px-4 py-16 md:px-8 md:py-24">
          <div className="mx-auto grid max-w-7xl gap-8 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <h2 data-preview-target="locationTitle" className="text-3xl font-semibold tracking-normal text-balance md:text-[44px] md:leading-tight">
                {locationTitleText(settings.locationTitle || defaultSettings.locationTitle)}
              </h2>
              <div className="mt-6 space-y-4 text-sm text-[#625d54] md:mt-8 md:space-y-5 md:text-base">
                <p className="flex gap-3">
                  <MapPin className="mt-1 shrink-0 text-[#8f6f43]" size={20} />
                  <span>
                    <span data-preview-target="address" className="block">도로명: {roadAddress}</span>
                    <span data-preview-target="lotAddress" className="mt-1 block text-sm text-[#6f675c]">지번: {lotAddress}</span>
                  </span>
                </p>
                <p className="flex gap-3">
                  <Phone className="mt-1 shrink-0 text-[#8f6f43]" size={20} />
                  <a href={`tel:${safePhone}`} data-preview-target="safePhone" className="-my-3 inline-block py-3 underline-offset-4 hover:underline">
                    {safePhone}
                  </a>
                </p>
              </div>
              <p className="mt-6 rounded-[10px] border border-[#eadfcd] bg-[#fffaf0] p-4 text-sm leading-6 text-[#625d54] md:mt-10 md:p-5 md:text-base md:leading-7">
                방문 상담은 일정 확인이 필요하니 오시기 전에 연락 부탁드립니다.
              </p>
              {/* Phones and tablets: the two things people do here, without hunting for the small link on the map. */}
              <div className="mt-4 grid max-w-md grid-cols-2 gap-2.5 lg:hidden">
                <a href={`tel:${safePhone}`} className="btn btn-secondary h-[50px] border-[#d8d1c5] text-[15px] font-bold">
                  <Phone size={18} />
                  전화하기
                </a>
                <a href={getNaverDirectionsUrl()} target="_blank" rel="noreferrer" className="btn btn-secondary h-[50px] border-[#d8d1c5] text-[15px] font-bold">
                  <MapPin size={18} />
                  길찾기
                </a>
              </div>
            </div>
            <div className="relative">
              <div id="map" className="h-[300px] overflow-hidden rounded-[10px] border border-[#eadfcd] bg-[#f3ecdf] md:h-[440px]" />
              {mapStatus && (
                <div className="absolute bottom-4 left-4 right-4 rounded-[10px] bg-white/92 px-4 py-3 text-sm font-semibold text-[#625d54] shadow-lg backdrop-blur">
                  {mapStatus}
                </div>
              )}
            </div>
          </div>
        </section>

        <section id="faq" className="scroll-mt-8 bg-[#fffdf8] px-4 py-16 md:px-8 md:py-24">
          <div className="mx-auto max-w-7xl">
            <div className="grid gap-4 lg:grid-cols-[0.48fr_1fr] lg:items-end lg:gap-10">
              <div>
                <h2 className="text-3xl font-semibold leading-tight tracking-normal text-balance md:text-[44px]">
                  상담 전에 자주 묻는 질문을 정리했습니다.
                </h2>
              </div>
              <p className="max-w-2xl text-sm leading-7 text-[#625d54] md:text-base md:leading-8">
                예산, 일정, 공사 범위처럼 상담 전 가장 많이 확인하는 내용을 먼저 살펴볼 수 있습니다.
                상세 조건은 현장 상황을 확인한 뒤 더 정확하게 안내드립니다.
              </p>
            </div>
            <div className="mt-8 overflow-hidden rounded-[10px] border border-[#eadfcd] bg-white shadow-[0_18px_45px_rgba(57,46,31,0.06)] md:mt-12">
              {homepageFaqItems.map((item) => (
                <details key={item.question} className="group border-b border-[#eadfcd] last:border-b-0">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-5 marker:content-none md:px-7 md:py-6">
                    <h3 className="min-w-0 text-base font-semibold leading-7 text-[#171512] md:text-lg">{item.question}</h3>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#eadfcd] text-lg font-light text-[#8f6f43] transition group-open:rotate-45 group-open:bg-[#f1c76a] group-open:text-[#171512]" aria-hidden="true">
                      +
                    </span>
                  </summary>
                  <p className="max-w-3xl px-5 pb-6 text-sm leading-7 text-[#625d54] md:px-7 md:pb-7 md:text-base md:leading-8">
                    {item.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section
          id="contact"
          className={`scroll-mt-[72px] bg-white px-4 pb-16 md:px-8 md:pb-24 ${isDirectConsultation ? 'pt-7 md:pt-14 lg:pt-28' : 'pt-10 md:pt-28'}`}
        >
          <div className="mx-auto grid max-w-7xl gap-7 lg:grid-cols-[0.72fr_1.28fr] lg:items-start lg:gap-12">
            {/* What the form costs and what happens next, on every screen size: phone visitors are most of the visitors. */}
            <div>
              <h2 data-preview-target="contactTitle" className="text-2xl font-semibold tracking-normal text-balance sm:text-3xl md:text-[44px] md:leading-tight">
                {settings.contactTitle || defaultSettings.contactTitle}
              </h2>
              <p data-preview-target="contactBody" className="mt-4 hidden text-base leading-7 text-[#625d54] md:mt-6 md:text-lg md:leading-8 lg:block">
                {settings.contactBody || defaultSettings.contactBody}
              </p>
              <ul className="mt-4 grid gap-1.5 text-[15px] font-medium leading-6 text-[#3d3830] md:mt-6 md:gap-2 md:text-base">
                {['상담·방문 실측·견적은 무료입니다.', `약 1분이면 신청할 수 있습니다. (${consultationTotalSteps}단계)`, '담당자가 확인한 뒤 연락드립니다.'].map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <Check className="mt-1 shrink-0 text-[#8f6f43]" size={16} aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
              <div className="mt-10 hidden border-t border-[#eadfcd] pt-7 lg:block">
                <h3 className="text-base font-semibold text-[#171512]">미리 알려 주시면 더 정확해요</h3>
                <dl className="mt-4 grid gap-4">
                  {[
                    ['시공 주소', '우편번호 검색으로 현장 위치를 정확히 남겨주세요.'],
                    ['공간 상태', '현재 거주 여부와 공사 희망 시기를 알려주세요.'],
                    ['예산 방향', '대략적인 예산만 선택해도 상담 중 조정할 수 있습니다.'],
                  ].map(([title, body]) => (
                    <div key={title}>
                      <dt className="text-[15px] font-semibold text-[#171512]">{title}</dt>
                      <dd className="mt-0.5 text-sm leading-6 text-[#625d54]">{body}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>

            <div className="flex min-h-0 flex-col justify-between py-0 lg:min-h-[560px] lg:py-6">
              {isSubmitted ? (
                <div className="flex min-h-[460px] flex-col items-center justify-center rounded-[10px] border border-[#eadfcd] bg-[#fffdf8] p-8 text-center md:p-12" role="status">
                  <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-[#e9f7ed] text-[#2f8f50]">
                    <Check size={34} aria-hidden="true" />
                  </div>
                  <h3 className="text-2xl font-semibold md:text-3xl">상담 신청이 접수되었습니다.</h3>
                  <p className="mt-4 max-w-md leading-7 text-[#625d54]">
                    담당자가 확인한 뒤 연락드리겠습니다.
                    <br />
                    급하신 일은{' '}
                    <a href={`tel:${safePhone.replace(/[^\d+]/g, '')}`} className="font-semibold text-[#171512] underline underline-offset-4">
                      {safePhone}
                    </a>
                    로 전화 주세요.
                  </p>
                  <a
                    href="/portfolio"
                    onClick={(event) => {
                      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                      event.preventDefault();
                      showPortfolio();
                    }}
                    className="btn btn-primary mt-8 px-6 py-3"
                  >
                    기다리는 동안 시공 사례 보기
                    <ArrowUpRight size={18} />
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setIsSubmitted(false);
                      setConsultationStep(0);
                    }}
                    className="mt-4 text-sm font-semibold text-[#625d54] underline underline-offset-4 transition hover:text-[#171512]"
                  >
                    새 상담 작성
                  </button>
                </div>
              ) : consultationStep < consultationTotalSteps - 1 ? (
                <>
                  <div>
                    <div className="flex items-end justify-between gap-3 md:gap-4">
                      <h3 className="max-w-3xl text-[1.6rem] font-semibold leading-[1.25] tracking-normal text-balance sm:text-3xl md:text-4xl">
                        {currentConsultationStep.title}
                      </h3>
                      <span className="shrink-0 text-sm font-semibold tabular-nums text-[#6f675c]">{consultationStep + 1} / {consultationTotalSteps}</span>
                    </div>
                    {'description' in currentConsultationStep && currentConsultationStep.description && (
                      <p className="mt-3 text-sm leading-6 text-[#625d54]">{currentConsultationStep.description}</p>
                    )}
                    <div className="mt-5 h-px w-full bg-[#ece6dc] md:mt-8">
                      <div className="h-px bg-[#171512] transition-all duration-300" style={{ width: `${consultationProgress}%` }} />
                    </div>

                    {currentConsultationStep.key === 'workScope' ? (
                      <WorkScopeQuestion scope={formData.workScope} parts={workParts} picks={workPicks} onChoose={chooseWorkScope} onEditPicks={() => setShowWorksDialog(true)} />
                    ) : (
                    <div className="mt-6 grid grid-cols-2 gap-3 md:mt-12 md:gap-5">
                      {currentConsultationStep.options.map((option) => {
                        const selected = formData[currentConsultationStep.key] === option;

                        return (
                          <button
                            key={option}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => chooseConsultationOption(currentConsultationStep.key, option)}
                            className={`flex min-h-[56px] items-center justify-center gap-2 rounded-[10px] border px-3 py-2 text-sm font-semibold leading-5 transition md:min-h-[68px] md:px-5 md:text-base ${
                              selected
                                ? 'border-[#171512] bg-[#171512] text-white'
                                : 'border-[#ece4d6] bg-[#faf7f1] text-[#171512] hover:border-[#bfb3a0] hover:bg-white'
                            }`}
                          >
                            {selected && <Check size={16} className="shrink-0" aria-hidden="true" />}
                            {option}
                          </button>
                        );
                      })}
                    </div>
                    )}

                    {currentConsultationStep.key === 'timeline' && (
                      <div className="mt-8 border-t border-[#ece6dc] pt-5 text-sm leading-7 text-[#625d54]">
                        <p>주문량이 몰리는 경우 시공 일정이 다소 지연될 수 있습니다.</p>
                        <p>담당자가 상담 후 가능한 일정과 진행 방식을 함께 안내드립니다.</p>
                      </div>
                    )}

                    {submitStatus === 'missing' && (
                      <p role="alert" className="mt-5 text-sm font-semibold text-[#b3261e]">
                        답을 하나 골라 주세요.
                      </p>
                    )}
                  </div>

                  <div className="mt-8 flex items-center justify-center gap-2 md:mt-12 md:gap-3">
                    {consultationStep > 0 && (
                      <button
                        type="button"
                        onClick={goToPreviousConsultationStep}
                        className="h-12 min-w-0 flex-1 rounded-full border border-[#171512] px-5 font-semibold transition hover:bg-[#171512] hover:text-white sm:max-w-[180px] md:h-14 md:min-w-[130px] md:flex-none md:px-8"
                      >
                        이전
                      </button>
                    )}
                    {/* Choosing moves on by itself; 다음 is there for a question answered earlier (after 이전). */}
                    {isCurrentStepComplete() ? (
                      <button
                        type="button"
                        onClick={goToNextConsultationStep}
                        className="h-12 w-full max-w-[260px] rounded-full bg-[#171512] px-8 font-semibold text-white transition hover:bg-[#2f2a23] md:h-14 md:min-w-[220px] md:w-auto md:px-10"
                      >
                        다음
                      </button>
                    ) : (
                      <p className="flex-1 text-center text-sm text-[#6f675c] sm:flex-none">고르면 다음 질문으로 넘어갑니다.</p>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <div className="flex items-end justify-between gap-3 md:gap-4">
                      <h3 className="text-[1.6rem] font-semibold leading-[1.25] tracking-normal sm:text-3xl md:text-4xl">연락받으실 정보를 남겨주세요</h3>
                      <span className="shrink-0 text-sm font-semibold tabular-nums text-[#6f675c]">{consultationTotalSteps} / {consultationTotalSteps}</span>
                    </div>
                    <p className="mt-3 text-sm leading-6 text-[#625d54]">남겨 주신 정보는 상담 목적으로만 사용합니다.</p>
                    <div className="mt-5 h-px w-full bg-[#171512] md:mt-8" />

                    <div className="mt-6 grid gap-5 md:mt-8 md:gap-6">
                      <label className="grid gap-2">
                        <span className="font-semibold">이름 <span className="text-[#b3261e]">*</span></span>
                        <input
                          ref={(element) => {
                            contactFieldRefs.current.name = element;
                          }}
                          type="text"
                          name="name"
                          autoComplete="name"
                          enterKeyHint="next"
                          value={formData.name}
                          onChange={handleChange}
                          aria-invalid={Boolean(contactProblem('name')) || undefined}
                          aria-describedby={contactProblem('name') ? 'contact-name-error' : undefined}
                          className={`${contactInputClass} ${contactProblem('name') ? 'border-[#b3261e]' : 'border-[#d8d1c5]'}`}
                          placeholder="이름 입력"
                        />
                        <FieldError id="contact-name-error" message={contactProblem('name')} />
                      </label>
                      <label className="grid gap-2">
                        <span className="font-semibold">휴대폰번호 <span className="text-[#b3261e]">*</span></span>
                        <input
                          ref={(element) => {
                            contactFieldRefs.current.phone = element;
                          }}
                          type="tel"
                          name="phone"
                          autoComplete="tel"
                          enterKeyHint="next"
                          value={formData.phone}
                          onChange={handleChange}
                          inputMode="numeric"
                          maxLength={13}
                          aria-invalid={Boolean(contactProblem('phone')) || undefined}
                          aria-describedby={contactProblem('phone') ? 'contact-phone-error' : undefined}
                          className={`${contactInputClass} ${contactProblem('phone') ? 'border-[#b3261e]' : 'border-[#d8d1c5]'}`}
                          placeholder="숫자만 입력"
                        />
                        <FieldError id="contact-phone-error" message={contactProblem('phone')} />
                      </label>
                      <div className="grid gap-2">
                        <label htmlFor="contact-email" className="font-semibold">
                          이메일 <span className="text-[#b3261e]">*</span>
                        </label>
                        <p id="contact-email-note" className="text-sm text-[#6f675c]">견적서를 보내 드릴 주소예요.</p>
                        <input
                          ref={(element) => {
                            contactFieldRefs.current.email = element;
                          }}
                          id="contact-email"
                          type="email"
                          name="email"
                          autoComplete="email"
                          autoCapitalize="none"
                          spellCheck={false}
                          enterKeyHint="next"
                          value={formData.email}
                          onChange={handleChange}
                          maxLength={100}
                          aria-invalid={Boolean(contactProblem('email')) || undefined}
                          aria-describedby={contactProblem('email') ? 'contact-email-note contact-email-error' : 'contact-email-note'}
                          className={`${contactInputClass} ${contactProblem('email') ? 'border-[#b3261e]' : 'border-[#d8d1c5]'}`}
                          placeholder="이메일 입력"
                        />
                        {/* The endings most customers have, one tap each, until the address is complete. */}
                        {emailSuggestions(formData.email).length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {emailSuggestions(formData.email).map((email) => (
                              <button
                                key={email}
                                type="button"
                                aria-label={email}
                                onClick={(event) => {
                                  setFormData((current) => ({ ...current, email }));
                                  resetSubmitMessage();
                                  // These buttons go away: a keyboard user stays at the field, a tap does not reopen the phone keyboard.
                                  if (event.detail === 0) contactFieldRefs.current.email?.focus();
                                }}
                                className="min-h-11 rounded-full border border-[#ddd3c2] bg-[#faf7f1] px-3.5 text-sm! font-medium transition hover:border-[#bfb3a0]"
                              >
                                {email.slice(email.indexOf('@'))}
                              </button>
                            ))}
                          </div>
                        )}
                        <FieldError id="contact-email-error" message={contactProblem('email')} />
                      </div>
                      <div className="grid gap-3">
                        <span className="font-semibold">시공 주소 <span className="text-[#b3261e]">*</span></span>
                        <p className="text-sm text-[#6f675c]">우편번호 검색으로 주소를 찾아주세요. 동·호수가 있으면 상세 주소에 적어주세요.</p>
                        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                          {/* Shows the postcode the search filled in; a click opens the same search. Keyboard users have
                              the 우편번호 검색 button right beside it, so this one stays out of the tab order. */}
                          <input
                            type="text"
                            name="postcode"
                            value={formData.postcode}
                            readOnly
                            tabIndex={-1}
                            onClick={openPostcodeSearch}
                            aria-label="우편번호"
                            className={`${contactInputClass} cursor-pointer border-[#d8d1c5] text-[#171512] hover:border-[#171512]`}
                            placeholder="우편번호"
                          />
                          <button
                            type="button"
                            onClick={openPostcodeSearch}
                            className="inline-flex items-center justify-center gap-2 rounded-[10px] border border-[#d8d1c5] bg-white px-5 py-4 font-semibold transition hover:border-[#171512]"
                          >
                            <Search size={18} aria-hidden="true" />
                            우편번호 검색
                          </button>
                        </div>
                        {/* The address comes only from the postcode search, so it is a button that opens it, not a dead input. */}
                        <button
                          ref={(element) => {
                            contactFieldRefs.current.address = element;
                          }}
                          type="button"
                          onClick={openPostcodeSearch}
                          aria-label={formData.address ? `시공 주소 ${formData.address}, 눌러서 주소 다시 검색` : '주소 검색'}
                          aria-describedby={contactProblem('address') ? 'contact-address-error' : undefined}
                          className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-[10px] border bg-white px-5 py-4 text-left font-medium transition hover:border-[#171512] ${
                            contactProblem('address') ? 'border-[#b3261e]' : 'border-[#d8d1c5]'
                          }`}
                        >
                          <span className={formData.address ? 'text-[#171512]' : 'text-[#6f675c]'}>{formData.address || '주소 검색'}</span>
                          <Search size={18} className="shrink-0 text-[#625d54]" aria-hidden="true" />
                        </button>
                        <FieldError id="contact-address-error" message={contactProblem('address')} />
                        <input
                          type="text"
                          name="detailAddress"
                          value={formData.detailAddress}
                          onChange={handleChange}
                          maxLength={120}
                          aria-label="상세 주소 (선택)"
                          className={`${contactInputClass} border-[#d8d1c5]`}
                          placeholder="상세 주소 (선택)"
                        />
                      </div>
                      <label className="grid gap-2">
                        <span className="font-semibold">요청사항 <span className="font-normal text-[#6f675c]">(선택)</span></span>
                        <textarea
                          name="message"
                          value={formData.message}
                          onChange={handleChange}
                          rows={4}
                          maxLength={300}
                          className={`${contactInputClass} resize-none border-[#d8d1c5]`}
                          placeholder="예) 5인 가족이라 짐이 많아요. 수납공간을 넉넉하게 배치하고 싶어요."
                        />
                        <span className="text-right text-xs tabular-nums text-[#6f675c]">({formData.message.length} / 300)</span>
                      </label>
                      {/* Spam trap: hidden from people and screen readers; only form-filling bots put a value in it. */}
                      <input
                        ref={honeypotRef}
                        type="text"
                        name="website"
                        tabIndex={-1}
                        autoComplete="off"
                        aria-hidden="true"
                        defaultValue=""
                        className="absolute -left-[9999px] h-px w-px opacity-0"
                      />
                      <div className="grid gap-2 border-t border-[#ece6dc] pt-5">
                        <div className="flex flex-wrap items-center justify-between gap-3 text-sm font-semibold">
                          <label className="flex min-h-11 items-center gap-3">
                            <input
                              ref={(element) => {
                                contactFieldRefs.current.privacyAgreed = element;
                              }}
                              type="checkbox"
                              name="privacyAgreed"
                              checked={formData.privacyAgreed}
                              onChange={handleChange}
                              aria-invalid={Boolean(contactProblem('privacyAgreed')) || undefined}
                              aria-describedby={contactProblem('privacyAgreed') ? 'contact-privacy-error' : undefined}
                              className="h-5 w-5 accent-[#171512]"
                            />
                            <span>
                              <span className="text-[#b3261e]">(필수)</span> 개인정보 수집·이용 동의
                            </span>
                          </label>
                          <button
                            type="button"
                            onClick={() => setShowPrivacyPolicy(true)}
                            className="rounded-full border border-[#d8d1c5] px-4 py-2 text-xs font-semibold text-[#625d54] transition hover:border-[#171512] hover:text-[#171512]"
                          >
                            내용 보기
                          </button>
                        </div>
                        <FieldError id="contact-privacy-error" message={contactProblem('privacyAgreed')} />
                      </div>
                    </div>

                    {submitStatus === 'missing' && (
                      <p role="alert" className="mt-5 text-sm font-semibold text-[#b3261e]">
                        {contactProblems.length > 0 ? '표시한 칸을 확인해 주세요.' : '앞 단계에서 빠진 답이 있습니다. 이전 버튼으로 확인해 주세요.'}
                      </p>
                    )}
                    {submitStatus === 'server' && (
                      <p role="alert" className="mt-5 text-sm font-semibold text-[#b3261e]">
                        {submitErrorMessage || '상담 신청 전송 설정을 확인해야 합니다.'}
                      </p>
                    )}
                  </div>

                  <div className="mt-8 flex justify-center gap-2 md:mt-10 md:gap-3">
                    <button
                      type="button"
                      onClick={goToPreviousConsultationStep}
                      className="h-12 min-w-0 flex-1 rounded-full border border-[#171512] px-5 font-semibold transition hover:bg-[#171512] hover:text-white md:h-14 md:min-w-[130px] md:flex-none md:px-8"
                    >
                      이전
                    </button>
                    <button
                      type="button"
                      onClick={handleSubmit}
                      disabled={isSubmitting}
                      className="h-12 min-w-0 flex-[1.4] rounded-full bg-[#171512] px-6 font-semibold text-white transition hover:bg-[#2f2a23] disabled:cursor-not-allowed disabled:bg-[#ececec] disabled:text-[#b8b0a3] md:h-14 md:min-w-[220px] md:flex-none md:px-10"
                    >
                      {isSubmitting ? '보내는 중…' : '상담 신청'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </section>
      </main>

      {showWorksDialog && <ConsultationWorksDialog parts={workParts} picks={workPicks} onToggle={(part, work) => setWorkPicks((current) => togglePick(current, part, work))} onEnd={endWorksDialog} />}

      {showPrivacyPolicy && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#171512]/55 px-4 py-6 backdrop-blur-sm" onClick={() => setShowPrivacyPolicy(false)}>
          <div className="max-h-[82vh] w-full max-w-xl overflow-y-auto rounded-[10px] bg-white p-6 shadow-2xl md:p-8" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-4">
              <h3 className="text-2xl font-semibold">개인정보 수집·이용 동의</h3>
              <button
                type="button"
                onClick={() => setShowPrivacyPolicy(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] bg-[#f3efe7] text-xl"
                aria-label="개인정보 동의 내용 닫기"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <div className="mt-6 whitespace-pre-wrap rounded-[10px] border border-[#eadfcd] bg-[#fffdf8] p-5 text-sm leading-7 text-[#625d54]">
              {consultationNotice(settings.consultationPrivacyText)}
            </div>
            <button
              type="button"
              onClick={() => setShowPrivacyPolicy(false)}
              className="btn btn-primary mt-6 w-full px-5 py-3"
            >
              확인
            </button>
          </div>
        </div>
      )}

      <footer id="footer" className="bg-[#171512] px-4 py-10 text-[#b8b0a3] md:px-8 md:py-14">
        <div className="mx-auto grid max-w-7xl gap-8 lg:grid-cols-[1fr_1.2fr] lg:items-end">
          <div className="max-w-xl">
            <button onClick={handleLogoClick} className="inline-flex" aria-label="WEVE DESIGN 홈으로 이동">
              <img src="/weve-mark.webp" width={176} height={145} alt="WEVE DESIGN" className="brand-mark-on-dark h-16 w-auto" />
            </button>
            <p data-preview-target="heroDescription" className="mt-4 max-w-xl leading-7">{settings.heroDescription || defaultSettings.heroDescription}</p>
            {socialLinks.length > 0 && (
              <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-[#d9d1c4]">
                {socialLinks.map((link) => (
                  <a key={link.key} href={link.href} target="_blank" rel="noreferrer" className="btn-link decoration-white/30 transition hover:text-white">
                    {link.label}
                  </a>
                ))}
              </div>
            )}
            <p data-preview-target="companyStartYear" className="mt-6 text-xs uppercase tracking-[0.2em] text-[#a39a8c]">
              © {settings.companyStartYear || defaultSettings.companyStartYear} WEVE DESIGN. All rights reserved.
            </p>
          </div>
          <div className="grid gap-6 text-sm sm:grid-cols-2 lg:justify-self-end">
            <div className="space-y-2">
              <p className="pb-1 text-xs font-bold tracking-[0.02em] text-[#d4bd91]">사업자 정보</p>
              <p>
                <span>상호 위브디자인</span>
                {' | '}
                <span data-preview-target="representativeName">대표자 {representativeName}</span>
              </p>
              <p data-preview-target="companyPhone">
                대표전화{' '}
                <a href={`tel:${companyPhone}`} className="-my-3 inline-block py-3 transition hover:text-white">
                  {companyPhone}
                </a>
              </p>
              {(settings.businessNumber || defaultSettings.businessNumber) && (
                <p data-preview-target="businessNumber">사업자등록번호 {settings.businessNumber || defaultSettings.businessNumber}</p>
              )}
            </div>
            <div className="space-y-2">
              <p className="pb-1 text-xs font-bold tracking-[0.02em] text-[#d4bd91]">오시는 길</p>
              <p data-preview-target="address">도로명 {roadAddress}</p>
              <p data-preview-target="lotAddress">지번 {lotAddress}</p>
              <div className="flex flex-wrap gap-x-4 gap-y-2 pt-3 text-xs">
                <a href="/privacy" className="transition hover:text-white">개인정보처리방침</a>
                <a href="/terms" className="transition hover:text-white">이용약관</a>
              </div>
            </div>
          </div>
        </div>
      </footer>

      {selectedProject && (
        <ProjectModal project={selectedProject} phone={safePhone} listLoading={!isDataLoaded} onClose={closeProject} onConsult={() => consultAboutProject(selectedProject)} />
      )}
    </div>
  );
}

function normalizeHomepagePopups(settings: SiteSettings): Required<HomepagePopupItem>[] {
  const hasManagedPopupList = Array.isArray(settings.popups);
  const hasLegacyPopupContent = Boolean(settings.popupTitle || settings.popupBody || settings.popupImage);
  const source =
    hasManagedPopupList
      ? settings.popups || []
      : settings.popupEnabled === 'true' && hasLegacyPopupContent
        ? [
            {
              _key: 'popup-main',
              enabled: settings.popupEnabled || 'false',
              layout: settings.popupLayout || 'imageTop',
              position: settings.popupPosition || 'center',
              width: settings.popupWidth || '520',
              imageFit: settings.popupImageFit || 'cover',
              startDate: settings.popupStartDate || '',
              endDate: settings.popupEndDate || '',
              title: settings.popupTitle || '',
              body: settings.popupBody || '',
              buttonLabel: settings.popupButtonLabel || '',
              buttonUrl: settings.popupButtonUrl || '',
              image: settings.popupImage || '',
              imageUrl: settings.popupImage || '',
            },
          ]
        : [];

  return source.map((popup, index) => ({
    _key: popup._key || `popup-${index + 1}`,
    enabled: String(popup.enabled || 'false').trim(),
    layout: popup.layout || 'imageTop',
    position: settings.popupPosition || popup.position || 'center',
    width: popup.width || '520',
    imageFit: popup.imageFit || 'cover',
    startDate: popup.startDate || '',
    endDate: popup.endDate || '',
    title: popup.title || '',
    body: popup.body || '',
    buttonLabel: popup.buttonLabel || '',
    buttonUrl: popup.buttonUrl || '',
    image: popup.image || popup.imageUrl || '',
    imageUrl: popup.imageUrl || popup.image || '',
    elements: Array.isArray(popup.elements) ? popup.elements : [],
  }));
}

function HomepagePopupWindows({
  popups,
  onClose,
  onCloseAll,
  onPortfolioClick,
  onContactClick,
}: {
  popups: Required<HomepagePopupItem>[];
  onClose: (popupKey: string, hideToday?: boolean) => void;
  onCloseAll: (hideToday?: boolean) => void;
  onPortfolioClick: () => void;
  onContactClick: () => void;
}) {
  const [isMobilePopupLayout, setIsMobilePopupLayout] = useState(false);
  const [popupLayoutReady, setPopupLayoutReady] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const update = () => {
      setIsMobilePopupLayout(media.matches);
      setPopupLayoutReady(true);
    };
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  if (popups.length === 0 || !popupLayoutReady) return null;
  const sharedWidth = Math.max(...popups.map((popup) => popupRenderedWidth(popup)));
  const displayWidth = isMobilePopupLayout ? Math.min(sharedWidth, 420) : sharedWidth;
  const sharedHeight = Math.min(isMobilePopupLayout ? 360 : 520, Math.max(isMobilePopupLayout ? 210 : 300, Math.round((displayWidth * 9) / 16 + 30)));

  return (
    <div data-nosnippet className={`pointer-events-none fixed inset-0 z-[90] ${isMobilePopupLayout ? 'grid content-start justify-items-center gap-2 overflow-y-auto px-3 pb-3 pt-[84px]' : ''}`}>
      {popups.map((popup, index) => (
        <HomepagePopupWindow
          key={popup._key}
          popup={popup}
          index={index}
          total={popups.length}
          sharedWidth={displayWidth}
          sharedHeight={sharedHeight}
          isMobileLayout={isMobilePopupLayout}
          onClose={onClose}
          onCloseAll={onCloseAll}
          onPortfolioClick={onPortfolioClick}
          onContactClick={onContactClick}
        />
      ))}
    </div>
  );
}

function HomepagePopupWindow({
  popup,
  index,
  total,
  sharedWidth,
  sharedHeight,
  isMobileLayout,
  onClose,
  onCloseAll,
  onPortfolioClick,
  onContactClick,
}: {
  popup: Required<HomepagePopupItem>;
  index: number;
  total: number;
  sharedWidth: number;
  sharedHeight?: number;
  isMobileLayout: boolean;
  onClose: (popupKey: string, hideToday?: boolean) => void;
  onCloseAll: (hideToday?: boolean) => void;
  onPortfolioClick: () => void;
  onContactClick: () => void;
}) {
  const [hideToday, setHideToday] = useState(false);
  const layout = popup.layout || 'imageTop';
  const image = popup.imageUrl || popup.image || '';
  const hasImage = Boolean(image);
  const title = popup.title || 'WEVE DESIGN';
  const body = popup.body || '';
  const buttonLabel = popup.buttonLabel || '';
  const buttonUrl = popup.buttonUrl || '';
  const imageFitClass = popup.imageFit === 'contain' ? 'object-contain' : 'object-cover';

  const handlePopupLink = (url?: string) => {
    if (!url) return;
    if (url === '__close') {
      onClose(popup._key, hideToday);
      return;
    }

    onCloseAll(hideToday);
    if (url === '#portfolio-preview' || url === '/portfolio' || url === 'portfolio') {
      onPortfolioClick();
      return;
    }
    if (url === '#contact') {
      onContactClick();
      return;
    }
    if (url.startsWith('#')) {
      window.setTimeout(() => document.querySelector(url)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleButtonClick = () => {
    handlePopupLink(buttonUrl);
  };

  const handleElementClick = (url?: string) => {
    handlePopupLink(url);
  };

  const imageNode = hasImage ? (
    <img
      src={optimizedImage(image, 720, 76)}
      srcSet={responsiveImageSrcSet(image, [420, 720, 900], 76)}
      sizes="(max-width: 767px) calc(100vw - 24px), 760px"
      width={900}
      height={506}
      alt={title}
      className={`h-full w-full bg-[#ded7cc] ${imageFitClass}`}
    />
  ) : null;

  return (
    <div className={`pointer-events-auto max-w-[calc(100vw-24px)] md:max-w-[calc(100vw-32px)] ${isMobileLayout ? 'relative mx-auto' : 'fixed'}`} style={popupWindowStyle(popup.position, index, sharedWidth, total, isMobileLayout)}>
      <div
        className="relative flex max-h-[calc(100vh-36px)] w-full flex-col overflow-hidden rounded-[10px] bg-[#fffdf8] shadow-[0_18px_60px_rgba(23,21,18,0.28)] ring-1 ring-[#eadfcd]"
        style={{ height: sharedHeight ? `min(${sharedHeight}px, calc(100vh - 36px))` : undefined }}
      >
        <button
          type="button"
          onClick={() => onClose(popup._key, hideToday)}
          className="absolute right-3 top-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-[10px] bg-transparent text-[#171512] drop-shadow-[0_1px_2px_rgba(255,255,255,0.9)] transition hover:text-[#8f6f43]"
          aria-label="팝업 닫기"
        >
          <X size={20} />
        </button>

        <div className="relative min-h-0 flex-1">
          {layout === 'imageOnly' ? (
            hasImage ? <div className="h-full bg-[#ded7cc]">{imageNode}</div> : <div className="flex h-full min-h-[260px] items-center justify-center bg-[#ded7cc] text-sm font-bold text-[#625d54]">이미지 없음</div>
          ) : layout === 'split' ? (
            <div className="grid h-full md:grid-cols-[0.92fr_1fr]">
              {hasImage && <div className="min-h-[260px] bg-[#ded7cc]">{imageNode}</div>}
              <PopupContent title={title} body={body} buttonLabel={buttonLabel} buttonUrl={buttonUrl} onButtonClick={handleButtonClick} />
            </div>
          ) : (
            <>
              {layout !== 'textOnly' && hasImage && <div className="aspect-video bg-[#ded7cc]">{imageNode}</div>}
              <PopupContent title={title} body={body} buttonLabel={buttonLabel} buttonUrl={buttonUrl} onButtonClick={handleButtonClick} centered={layout === 'textOnly'} />
            </>
          )}
          <PopupCanvasElements elements={popup.elements} onElementClick={handleElementClick} />
        </div>

        <div className="relative z-10 flex shrink-0 items-center justify-between gap-3 border-t border-[#eadfcd]/80 bg-[linear-gradient(135deg,#fffaf0_0%,#f8ead0_46%,#f3d89d_100%)] px-4 py-1.5 text-[11px] shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]">
          <label className="inline-flex items-center gap-2 font-semibold text-[#625d54]">
            <input type="checkbox" checked={hideToday} onChange={(event) => setHideToday(event.target.checked)} className="h-3.5 w-3.5" />
            오늘 하루 보지 않기
          </label>
          <button type="button" onClick={() => onClose(popup._key, hideToday)} className="font-bold text-[#8f6f43] hover:text-[#171512]">
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}

function popupRenderedWidth(popup: Required<HomepagePopupItem>) {
  const width = Math.min(760, Math.max(320, Number(popup.width || 520) || 520));
  return popup.layout === 'split' ? Math.max(width, 720) : width;
}

function popupWindowStyle(position: string, index: number, width: number, total = 1, isMobile = false): React.CSSProperties {
  const maxWidth = Math.min(width, 760);
  const base: React.CSSProperties = { width: `min(${maxWidth}px, calc(100vw - ${isMobile ? 24 : 32}px))` };
  if (isMobile) return base;
  const offset = index * maxWidth;

  if (position === 'topLeft') return { ...base, left: 24 + offset, top: 96 };
  if (position === 'topRight') return { ...base, right: 24 + offset, top: 96 };
  if (position === 'bottomLeft') return { ...base, left: 24 + offset, bottom: 24 };
  if (position === 'bottomRight') return { ...base, right: 24 + offset, bottom: 24 };
  const centeredOffset = (index - (total - 1) / 2) * maxWidth;
  return { ...base, left: '50%', top: '50%', transform: `translate(calc(-50% + ${centeredOffset}px), -50%)` };
}

function PopupCanvasElements({
  elements,
  onElementClick,
}: {
  elements?: PopupCanvasElement[];
  onElementClick: (url?: string) => void;
}) {
  if (!elements?.length) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-[8]">
      {elements.map((element, index) => {
        const style: React.CSSProperties = {
          left: `${Number(element.x || 50)}%`,
          top: `${Number(element.y || 50)}%`,
          width: `${Number(element.width || 28)}%`,
          height: `${Number(element.height || 12)}%`,
          transform: 'translate(-50%, -50%)',
          background: element.type === 'image' ? 'transparent' : element.background || '#f1c76a',
          color: element.color || '#171512',
          borderColor: element.borderColor || 'rgba(255,255,255,0.45)',
          borderRadius: `${Number(element.borderRadius || 8)}px`,
          fontSize: `${Number(element.fontSize || 14)}px`,
          opacity: Math.max(0, Math.min(100, Number(element.opacity || 100))) / 100,
        };
        const clickable = Boolean(element.url);

        return (
          <button
            key={element._key || index}
            type="button"
            onClick={() => onElementClick(element.url)}
            disabled={!clickable}
            className={`pointer-events-auto absolute flex items-center justify-center overflow-hidden border border-white/45 px-3 text-center font-bold shadow-[0_10px_24px_rgba(23,21,18,0.16)] ${clickable ? 'cursor-pointer transition hover:shadow-[0_14px_30px_rgba(23,21,18,0.22)]' : 'cursor-default'}`}
            style={style}
          >
            {element.type === 'image' && element.src ? (
              <img src={optimizedImage(element.src, 600, 78)} width={600} height={338} alt={element.label || '팝업 이미지 요소'} className="h-full w-full object-contain" />
            ) : (
              <span className="line-clamp-2">{element.label || (element.type === 'button' ? '상담 신청' : '')}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function HomepagePopup({
  settings,
  visible,
  onClose,
}: {
  settings: SiteSettings;
  visible: boolean;
  onClose: (hideToday?: boolean) => void;
}) {
  const [hideToday, setHideToday] = useState(false);
  if (!visible) return null;

  const layout = settings.popupLayout || 'imageTop';
  const hasImage = Boolean(settings.popupImage);
  const title = settings.popupTitle || 'WEVE DESIGN';
  const body = settings.popupBody || '';
  const buttonLabel = settings.popupButtonLabel || '';
  const buttonUrl = settings.popupButtonUrl || '';
  const width = Math.min(760, Math.max(320, Number(settings.popupWidth || 520) || 520));
  const positionClass = popupPositionClass(settings.popupPosition || 'center');
  const imageFitClass = settings.popupImageFit === 'contain' ? 'object-contain' : 'object-cover';

  const handleButtonClick = () => {
    if (!buttonUrl) return;
    onClose(hideToday);
    if (buttonUrl.startsWith('#')) {
      window.setTimeout(() => document.querySelector(buttonUrl)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
      return;
    }
    window.open(buttonUrl, '_blank', 'noopener,noreferrer');
  };

  const image = hasImage ? (
    <img src={optimizedImage(settings.popupImage || '', 720, 76)} width={900} height={506} alt={title} className={`h-full w-full bg-[#ded7cc] ${imageFitClass}`} />
  ) : null;

  return (
    <div className={`fixed inset-0 z-[90] bg-[#171512]/58 px-4 py-6 backdrop-blur-sm ${positionClass}`}>
      <div className="relative max-h-[calc(100vh-48px)] w-full overflow-y-auto rounded-[10px] bg-[#fffdf8] shadow-2xl" style={{ maxWidth: `${layout === 'split' ? Math.max(width, 720) : width}px` }}>
        <button
          type="button"
          onClick={() => onClose(hideToday)}
          className="absolute right-3 top-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-[10px] bg-transparent text-[#171512] drop-shadow-[0_1px_2px_rgba(255,255,255,0.9)] transition hover:text-[#8f6f43]"
          aria-label="팝업 닫기"
        >
          <X size={20} />
        </button>

        {layout === 'split' ? (
          <div className="grid md:grid-cols-[0.92fr_1fr]">
            {hasImage && <div className="min-h-[260px] bg-[#ded7cc]">{image}</div>}
            <PopupContent title={title} body={body} buttonLabel={buttonLabel} buttonUrl={buttonUrl} onButtonClick={handleButtonClick} />
          </div>
        ) : (
          <>
            {layout !== 'textOnly' && hasImage && <div className="aspect-[16/10] bg-[#ded7cc]">{image}</div>}
            <PopupContent title={title} body={body} buttonLabel={buttonLabel} buttonUrl={buttonUrl} onButtonClick={handleButtonClick} centered={layout === 'textOnly'} />
          </>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-[#eadfcd]/80 bg-[linear-gradient(135deg,#fffaf0_0%,#f8ead0_46%,#f3d89d_100%)] px-4 py-2 text-xs shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]">
          <label className="inline-flex items-center gap-2 font-semibold text-[#625d54]">
            <input type="checkbox" checked={hideToday} onChange={(event) => setHideToday(event.target.checked)} className="h-3.5 w-3.5" />
            오늘 하루 보지 않기
          </label>
          <button type="button" onClick={() => onClose(hideToday)} className="font-bold text-[#8f6f43] hover:text-[#171512]">
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}

function isPopupWithinDateRange(start?: string, end?: string) {
  const today = new Date().toLocaleDateString('sv-SE');
  if (start && today < start) return false;
  if (end && today > end) return false;
  return true;
}

function popupPositionClass(value: string) {
  const positions: Record<string, string> = {
    topLeft: 'flex items-start justify-start',
    topRight: 'flex items-start justify-end',
    bottomLeft: 'flex items-end justify-start',
    bottomRight: 'flex items-end justify-end',
    center: 'flex items-center justify-center',
  };
  return positions[value] || positions.center;
}

function PopupContent({
  title,
  body,
  buttonLabel,
  buttonUrl,
  onButtonClick,
  centered = false,
}: {
  title: string;
  body: string;
  buttonLabel: string;
  buttonUrl: string;
  onButtonClick: () => void;
  centered?: boolean;
}) {
  return (
    <div className={`grid gap-4 px-6 py-7 md:px-8 md:py-8 ${centered ? 'text-center' : ''}`}>
      <h2 className="text-2xl font-semibold leading-tight md:text-3xl">{title}</h2>
      {body && <p className="whitespace-pre-line text-base leading-7 text-[#514c43]">{body}</p>}
      {buttonLabel && buttonUrl && (
        <button
          type="button"
          onClick={onButtonClick}
          className={`btn btn-primary mt-1 px-5 py-3 text-sm font-bold shadow-[0_12px_26px_rgba(191,143,51,0.2)] ${centered ? 'mx-auto' : 'self-start'}`}
        >
          {buttonLabel}
          <ArrowUpRight size={16} />
        </button>
      )}
    </div>
  );
}

function Header({
  mobileNavOpen,
  activeSection,
  phone,
  socialLinks,
  overlay,
  scrolled,
  hasHistory,
  onLogoClick,
  onPortfolioClick,
  onSectionClick,
  onMenuChange,
}: {
  mobileNavOpen: boolean;
  activeSection: 'home' | 'about' | 'portfolio' | 'location' | 'contact';
  phone: string;
  socialLinks: { key: string; label: string; href?: string }[];
  overlay: boolean;
  scrolled: boolean;
  /** 연혁 is in the menu only while the homepage has the section (it stays out until a year is saved in the manager). */
  hasHistory: boolean;
  onLogoClick: () => void;
  onPortfolioClick: () => void;
  onSectionClick: (sectionId: MenuSection) => void;
  onMenuChange: (open: boolean) => void;
}) {
  // The open phone menu covers the screen: the page behind stays put, Esc closes it, and so does turning to a wide screen.
  useEffect(() => {
    if (!mobileNavOpen) return;
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = 'hidden';
    const wide = window.matchMedia('(min-width: 768px)');
    const closeWhenWide = () => {
      if (wide.matches) onMenuChange(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onMenuChange(false);
    };
    wide.addEventListener('change', closeWhenWide);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      root.style.overflow = previousOverflow;
      wide.removeEventListener('change', closeWhenWide);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [mobileNavOpen, onMenuChange]);

  const onDarkHeader = overlay;
  const solidOverlay = overlay && scrolled;
  const navClass = (section: 'home' | 'about' | 'portfolio' | 'location') =>
    `nav-link ${onDarkHeader ? 'nav-link-on-dark' : ''} ${activeSection === section ? 'nav-link-active' : ''}`;
  const headerTone = mobileNavOpen
    ? overlay
      ? 'border-white/12 bg-[#171512] text-white'
      : 'border-[#eadfcd] bg-[#fffdf8] text-[#171512]'
    : overlay
    ? solidOverlay
      ? 'border-white/12 bg-[#171512]/84 text-white shadow-[0_16px_45px_rgba(23,21,18,0.18)] backdrop-blur-xl'
      : 'border-white/20 bg-transparent text-white'
    : 'border-[#eadfcd] bg-[#fffdf8]/92 text-[#171512] backdrop-blur';
  const mutedTone = onDarkHeader ? 'text-white/84' : 'text-[#514c43]';
  const activeContact = activeSection === 'contact';
  const mobileMenuLine = onDarkHeader ? 'border-white/14' : 'border-[#eadfcd]';
  const mobileMenuRowClass = `flex min-h-[54px] w-full items-center border-b text-left ${mobileMenuLine}`;
  const introMenuItemClass = `w-full rounded px-3 py-2.5 text-left text-sm font-semibold transition ${
    onDarkHeader ? 'text-white/86 hover:bg-white/12 hover:text-white' : 'text-[#514c43] hover:bg-[#fff6e3] hover:text-[#171512]'
  }`;

  return (
    <header className={`fixed top-0 z-50 w-full border-b px-5 transition-colors duration-300 sm:px-8 md:px-10 lg:px-12 xl:px-16 ${headerTone}`}>
      <div className="mx-auto flex h-[72px] max-w-[1600px] items-center justify-between md:h-20">
        <button onClick={onLogoClick} className="inline-flex items-center" aria-label="WEVE DESIGN 홈으로 이동">
          <img
            src="/weve-mark.webp"
            width={176}
            height={145}
            alt="WEVE DESIGN"
            className={`h-11 w-auto transition md:h-12 ${onDarkHeader ? 'brand-mark-on-dark' : ''}`}
          />
        </button>
        <nav className={`hidden items-center gap-5 text-[15px] font-semibold md:flex lg:gap-7 xl:gap-8 ${mutedTone}`}>
          <button onClick={() => onSectionClick('home')} className={navClass('home')}>
            홈
          </button>
          <div className="group relative">
            <button onClick={() => onSectionClick('about')} className={`${navClass('about')} inline-flex items-center gap-1.5`}>
              소개
              <ChevronDown size={15} className="transition group-hover:rotate-180 group-focus-within:rotate-180" />
            </button>
            <div
              className={`pointer-events-none absolute left-1/2 top-full z-50 mt-4 w-44 -translate-x-1/2 rounded-[10px] border p-2 opacity-0 shadow-[0_18px_45px_rgba(23,21,18,0.16)] transition group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 ${
                onDarkHeader ? 'border-white/16 bg-[#171512]/94 backdrop-blur-xl' : 'border-[#eadfcd] bg-white'
              }`}
            >
              <button onClick={() => onSectionClick('about')} className={introMenuItemClass}>
                회사 소개
              </button>
              {hasHistory && (
                <button onClick={() => onSectionClick('history')} className={introMenuItemClass}>
                  연혁
                </button>
              )}
              <button onClick={() => onSectionClick('work-method')} className={introMenuItemClass}>
                진행 방식
              </button>
              <button onClick={() => onSectionClick('faq')} className={introMenuItemClass}>
                FAQ
              </button>
            </div>
          </div>
          <button onClick={onPortfolioClick} className={navClass('portfolio')}>
            시공 사례
          </button>
          <button onClick={() => onSectionClick('location')} className={navClass('location')}>
            오시는 길
          </button>
          <button
            onClick={() => onSectionClick('contact')}
            className={`rounded-[10px] px-4 py-2.5 shadow-[0_10px_24px_rgba(191,143,51,0.16)] transition lg:px-5 lg:py-3 ${
              activeContact
                ? 'bg-[#ffd879] text-[#171512]'
                : onDarkHeader
                  ? 'bg-white/16 text-white ring-1 ring-white/38 backdrop-blur hover:bg-[#f1c76a] hover:text-[#171512]'
                  : 'bg-[#f1c76a] text-[#171512] hover:bg-[#ffd879]'
            }`}
          >
            상담 문의
          </button>
          <a href={`tel:${phone}`} className={`inline-flex items-center gap-2 ${onDarkHeader ? 'text-white' : 'text-[#171512]'}`}>
            <Phone size={17} />
            {phone}
          </a>
        </nav>
        <button
          onClick={() => onMenuChange(!mobileNavOpen)}
          className={`inline-flex h-11 w-11 items-center justify-center rounded-[10px] border md:hidden ${
            overlay ? 'border-white/34 text-white' : 'border-[#d8d1c5] text-[#171512]'
          }`}
          aria-label={mobileNavOpen ? '메뉴 닫기' : '메뉴 열기'}
          aria-expanded={mobileNavOpen}
          aria-controls="mobile-menu"
        >
          {mobileNavOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>
      {/* absolute, not fixed: the header's backdrop blur makes a fixed child measure from the header anyway.
          Text sizes sit on the wrappers because globals.css makes every <button> inherit its font. */}
      {mobileNavOpen && (
        <nav
          id="mobile-menu"
          aria-label="메뉴"
          className={`absolute inset-x-0 top-full h-[calc(100dvh-72px)] overflow-y-auto overscroll-contain px-5 pb-[calc(2rem+env(safe-area-inset-bottom))] text-lg font-semibold sm:px-8 md:hidden ${
            onDarkHeader ? 'bg-[#171512] text-white' : 'bg-[#fffdf8] text-[#171512]'
          }`}
        >
          <button onClick={() => onSectionClick('home')} className={mobileMenuRowClass}>
            홈
          </button>
          <div className={`border-b pb-2 ${mobileMenuLine}`}>
            <button onClick={() => onSectionClick('about')} className="flex min-h-[52px] w-full items-center text-left">
              소개
            </button>
            <div className="grid grid-cols-2 text-[15px] font-medium opacity-85">
              <button onClick={() => onSectionClick('about')} className="min-h-11 text-left">
                회사 소개
              </button>
              {hasHistory && (
                <button onClick={() => onSectionClick('history')} className="min-h-11 text-left">
                  연혁
                </button>
              )}
              <button onClick={() => onSectionClick('work-method')} className="min-h-11 text-left">
                진행 방식
              </button>
              <button onClick={() => onSectionClick('faq')} className="min-h-11 text-left">
                FAQ
              </button>
            </div>
          </div>
          <button onClick={onPortfolioClick} className={mobileMenuRowClass}>
            시공 사례
          </button>
          <button onClick={() => onSectionClick('location')} className={mobileMenuRowClass}>
            오시는 길
          </button>
          <button onClick={() => onSectionClick('contact')} className={mobileMenuRowClass}>
            상담 문의
          </button>
          <a href={`tel:${phone}`} className="mt-5 inline-flex min-h-11 items-center gap-2.5 text-xl">
            <Phone size={19} />
            {phone}
          </a>
          {socialLinks.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-x-6 text-[15px] font-medium opacity-85">
              {socialLinks.map((link) => (
                <a key={link.key} href={link.href} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center">
                  {link.label}
                </a>
              ))}
            </div>
          )}
        </nav>
      )}
    </header>
  );
}

// Phones only: 전화 · 카톡 · 상담 신청 fixed at the bottom of the screen (contactBarVisible decides when it shows).
function MobileContactBar({
  phone,
  kakaoUrl,
  visible,
  onContactClick,
}: {
  phone: string;
  kakaoUrl?: string;
  visible: boolean;
  onContactClick: () => void;
}) {
  return (
    <nav
      aria-label="빠른 상담 연결"
      inert={!visible}
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-[#eadfcd] bg-[#fffdf8]/96 px-3 pb-[calc(0.625rem+env(safe-area-inset-bottom))] pt-2.5 shadow-[0_-10px_30px_rgba(23,21,18,0.08)] backdrop-blur transition duration-300 motion-reduce:transition-none md:hidden ${
        visible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-full opacity-0'
      }`}
    >
      <div className={`grid gap-2 ${kakaoUrl ? 'grid-cols-[1fr_1fr_1.35fr]' : 'grid-cols-[1fr_1.35fr]'}`}>
        <a href={`tel:${phone}`} aria-label={`전화 ${phone}`} className="btn btn-secondary h-[50px] border-[#d8d1c5] text-[15px] font-bold">
          <Phone size={18} />
          전화
        </a>
        {kakaoUrl && (
          <a href={kakaoUrl} target="_blank" rel="noreferrer" className="btn btn-secondary h-[50px] border-[#d8d1c5] text-[15px] font-bold">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#FEE500] text-[#3c1e1e]" aria-hidden="true">
              <MessageCircle size={14} fill="currentColor" />
            </span>
            카톡
          </a>
        )}
        {/* A link like 전화 and 카톡, so all three get the same size and weight (globals.css resets the font on <button>).
            A plain click goes to the form on this page; a click with a modifier key opens /consultation as usual. */}
        <a
          href="/consultation"
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onContactClick();
          }}
          className="btn btn-primary h-[50px] text-[15px] font-bold"
        >
          상담 신청
          <ArrowRight size={18} />
        </a>
      </div>
    </nav>
  );
}

function FilterButton({
  active,
  count,
  onClick,
  children,
}: {
  active: boolean;
  count?: number;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`shrink-0 rounded-full px-5 py-3 text-sm font-semibold transition ${
        active
          ? 'bg-[#f1c76a] text-[#171512] shadow-[0_10px_24px_rgba(191,143,51,0.18)]'
          : 'border border-[#d8d1c5] bg-white text-[#625d54] hover:text-[#171512]'
      }`}
    >
      {children}
      {typeof count === 'number' && <span className="ml-2 text-xs opacity-65">{count}</span>}
    </button>
  );
}

function PortfolioGalleryCard({ project, onClick }: { project: Project; onClick: () => void }) {
  const handleClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onClick();
  };

  return (
    <a href={projectPath(project)} onClick={handleClick} className="gallery-card fade-up group block w-full text-left">
      <div className="relative aspect-[4/3] overflow-hidden bg-[#ded7cc]">
        {project.mainImage ? (
          <img
            src={optimizedImage(project.mainImage, 900, 82)}
            srcSet={responsiveImageSrcSet(project.mainImage, [480, 900, 1400], 82)}
            sizes="(max-width: 767px) 50vw, 33vw"
            width={1400}
            height={1050}
            alt={project.mainImageAlt || project.title}
            className="h-full w-full object-cover transition duration-700 group-hover:scale-108"
            loading="lazy"
            style={{ objectPosition: imageObjectPosition(project.mainImagePosition, project.mainImagePositionX, project.mainImagePositionY) }}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[#8d8578]">
            <Camera size={44} />
          </div>
        )}
        <div className="absolute inset-0 flex items-center justify-center bg-[#171512]/0 opacity-0 transition duration-300 group-hover:bg-[#171512]/42 group-hover:opacity-100">
          <span className="rounded-full border border-white/50 px-5 py-2 text-sm font-semibold text-white backdrop-blur">
            자세히 보기
          </span>
        </div>
      </div>
      {/* Phones (two a row): a category chip, the title on at most two lines, smaller details. From md up: as before. */}
      <div className="border-b border-[#d8d1c5] bg-[#fffdf8] px-0.5 py-3 transition group-hover:border-[#8f6f43] md:px-1 md:py-5">
        <p className="inline-block rounded-full bg-[#fff7df] px-2 py-0.5 text-xs font-semibold text-[#8f6f43] md:block md:rounded-none md:bg-transparent md:p-0 md:text-sm">
          {project.categoryTitle || '시공 사례'}
        </p>
        <h3 className="mt-1.5 line-clamp-2 text-[15px] font-semibold leading-snug tracking-normal text-[#171512] wrap-anywhere md:mt-2 md:line-clamp-none md:text-[22px] md:leading-normal">
          {project.title}
        </h3>
        <div className="mt-2 flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-[#625d54] wrap-anywhere md:mt-3 md:gap-3 md:text-sm">
          {Number(project.area) > 0 && (
            <span className="inline-flex items-center gap-1">
              <Ruler size={15} />
              {project.area}평
            </span>
          )}
          {project.location && (
            <span className="inline-flex items-center gap-1">
              <MapPin size={15} />
              {project.location}
            </span>
          )}
        </div>
      </div>
    </a>
  );
}

// Placeholders the size of the cards, shown only while a list that the server could not send is loading (projectListState).
function PortfolioGalleryCardSkeleton() {
  return (
    <div aria-hidden="true" className="block w-full animate-pulse motion-reduce:animate-none">
      <div className="aspect-[4/3] bg-[#ede6da]" />
      <div className="border-b border-[#d8d1c5] bg-[#fffdf8] px-0.5 py-3 md:px-1 md:py-5">
        <div className="h-5 w-14 rounded bg-[#ede6da] md:w-16" />
        <div className="mt-1.5 h-10 w-full rounded bg-[#ede6da] md:mt-2 md:h-7 md:w-2/3" />
        <div className="mt-2 h-4 w-1/2 rounded bg-[#f3eee6] md:mt-3 md:h-5 md:w-1/3" />
      </div>
    </div>
  );
}

function ProjectCardSkeleton() {
  return (
    <div aria-hidden="true" className="flex h-full w-full animate-pulse flex-col overflow-hidden rounded-[10px] bg-white motion-reduce:animate-none">
      <div className="aspect-[4/3] bg-[#ede6da]" />
      <div className="flex min-h-32 flex-1 flex-col justify-between p-5">
        <div className="h-7 w-2/3 rounded bg-[#ede6da]" />
        <div className="mt-4 h-5 w-1/3 rounded bg-[#f3eee6]" />
      </div>
    </div>
  );
}

// copy: a repeat of the card in the flowing row, which the Tab key passes over.
function ProjectCard({ project, copy = false, onClick }: { project: Project; copy?: boolean; onClick: () => void }) {
  const handleClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onClick();
  };

  return (
    <a
      href={projectPath(project)}
      onClick={handleClick}
      tabIndex={copy ? -1 : undefined}
      className="project-card-3d group flex h-full w-full flex-col overflow-hidden rounded-[10px] bg-white text-left transition-shadow"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-[#ded7cc]">
        {project.mainImage ? (
          <img
            src={optimizedImage(project.mainImage, 900, 82)}
            srcSet={responsiveImageSrcSet(project.mainImage, [480, 900, 1400], 82)}
            sizes="(max-width: 767px) 78vw, 390px"
            width={1400}
            height={1050}
            alt={project.mainImageAlt || project.title}
            className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
            loading="lazy"
            style={{ objectPosition: imageObjectPosition(project.mainImagePosition, project.mainImagePositionX, project.mainImagePositionY) }}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[#8d8578]">
            <Camera size={44} />
          </div>
        )}
        <div className="absolute left-4 top-4 rounded-full bg-white/88 px-3 py-1 text-xs font-bold text-[#171512] backdrop-blur">
          {project.categoryTitle || '시공 사례'}
        </div>
      </div>
      <div className="flex min-h-32 flex-1 flex-col justify-between p-5">
        <h3 className="text-[19px] font-semibold tracking-normal md:text-[22px]">{project.title}</h3>
        <div className="mt-4 flex flex-wrap gap-3 text-sm text-[#625d54]">
          {Number(project.area) > 0 && (
            <span className="inline-flex items-center gap-1">
              <Ruler size={15} />
              {project.area}평
            </span>
          )}
          {project.location && (
            <span className="inline-flex items-center gap-1">
              <MapPin size={15} />
              {project.location}
            </span>
          )}
        </div>
      </div>
    </a>
  );
}

function ProjectModal({
  project,
  phone,
  listLoading,
  onClose,
  onConsult,
}: {
  project: Project;
  phone: string;
  // The browser's own load of the projects (with their detail photos) has not finished yet.
  listLoading: boolean;
  onClose: () => void;
  onConsult: () => void;
}) {
  const modalScrollRef = useRef<HTMLDivElement | null>(null);
  const legacyImages =
    project.gallery
      ?.filter((image) => image.url)
      .sort((a, b) => (a.displayOrder ?? 9999) - (b.displayOrder ?? 9999)) || [];
  const groupedImages =
    project.galleryGroups
      ?.filter((group) => group.images?.some((image) => image.url))
      .sort((a, b) => (a.displayOrder ?? 9999) - (b.displayOrder ?? 9999))
      .map((group) => ({
        roomType: group.roomType || '상세',
        title: group.title || group.roomType || '상세',
        images: (group.images || [])
          .filter((image) => image.url)
          .sort((a, b) => (a.displayOrder ?? 9999) - (b.displayOrder ?? 9999)),
      })) || [];
  const imageGroups =
    groupedImages.length > 0
      ? groupedImages
      : legacyImages.reduce<Array<{ roomType: string; title: string; images: GalleryImage[] }>>((groups, image) => {
          const roomType = image.roomType || '상세';
          const existing = groups.find((group) => group.roomType === roomType);

          if (existing) {
            existing.images.push(image);
          } else {
            groups.push({ roomType, title: roomType, images: [image] });
          }

          return groups;
        }, []);
  const detailImageCount = imageGroups.reduce((count, group) => count + group.images.length, 0);
  const detailPhotos = detailPhotosView({ photoCount: detailImageCount, photosLeftOut: project.detailPhotosLeftOut, listLoading });
  const defaultProjectIntro = '공간의 분위기와 시공 포인트를 사진으로 확인해 보세요.';
  // A click that both starts and ends on the dark backdrop (not on the panel, not a drag out of it) closes the detail.
  const pressedOnBackdropRef = useRef(false);

  // 사진 크게 보기: every photo of the detail in the order it shows them (대표 사진, 시공 전, then each space's photos).
  const viewerPhotoSrc = (url: string) => optimizedImage(url, 1600, 85);
  const viewerPhotos: LightboxPhoto[] = [
    ...(project.mainImage ? [{ src: viewerPhotoSrc(project.mainImage), alt: project.mainImageAlt || project.title, caption: '대표 사진' }] : []),
    ...(project.beforeImage ? [{ src: viewerPhotoSrc(project.beforeImage), alt: `${project.title} 시공 전`, caption: '시공 전' }] : []),
    ...imageGroups.flatMap((group) =>
      group.images.map((image) => ({ src: viewerPhotoSrc(image.url || ''), alt: image.alt || project.title, caption: group.title })),
    ),
  ];
  const beforeViewerIndex = project.mainImage ? 1 : 0;
  const groupViewerStarts = imageGroups.reduce<number[]>(
    (starts, group, groupIndex) => [...starts, groupIndex === 0 ? beforeViewerIndex + (project.beforeImage ? 1 : 0) : starts[groupIndex - 1] + imageGroups[groupIndex - 1].images.length],
    [],
  );
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const viewerOpenerRef = useRef<HTMLElement | null>(null);
  const openViewer = (index: number, opener: HTMLElement) => {
    if (!viewerPhotos[index]) return;
    viewerOpenerRef.current = opener;
    pushPhotoViewerEntry();
    setViewerIndex(index);
  };
  const viewerClosed = () => {
    setViewerIndex(null);
    viewerOpenerRef.current?.focus();
  };
  // 이 사례처럼 상담 신청 is a link to /consultation (so it renders like 전화 상담 beside it, see globals.css on <button>),
  // but a plain click fills the form on this page instead. A click with a modifier key opens the link as usual.
  const consultClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onConsult();
  };

  // Esc closes the detail wherever it is scrolled to; while a photo is open full screen, Esc closes only that.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && viewerIndex === null) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, viewerIndex]);

  return (
    <div
      ref={modalScrollRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-modal-title"
      className="fixed inset-0 z-[80] overflow-y-auto overscroll-contain bg-[#171512]/72 px-4 py-6 backdrop-blur-sm md:px-8"
      onMouseDown={(event) => {
        pressedOnBackdropRef.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pressedOnBackdropRef.current && event.target === event.currentTarget) onClose();
        pressedOnBackdropRef.current = false;
      }}
    >
      {/* overflow-clip, not overflow-hidden: hidden makes this box a scroll container, and then the sticky header
          (with the close button) scrolled away with the photos instead of staying at the top. */}
      <div className="mx-auto w-full max-w-6xl overflow-clip bg-[#fffdf8] shadow-2xl">
        <div className="sticky -top-6 z-10 flex items-center justify-between border-b border-[#d8d1c5] bg-[#fffdf8]/95 p-5 backdrop-blur">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.02em] text-[#8f6f43]">
              {project.categoryTitle || '시공 사례'}
            </p>
            <h1 id="project-modal-title" className="mt-1 text-2xl font-semibold">{project.title}</h1>
          </div>
          <button
            onClick={onClose}
            className="btn btn-secondary h-11 w-11 border-[#d8d1c5]"
            aria-label="상세 보기 닫기"
          >
            <X size={22} />
          </button>
        </div>

        <div className="grid gap-8 p-5 md:p-8">
          <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
            <div className="min-w-0 overflow-hidden rounded-[10px] bg-[#ded7cc]">
              {/* The photo buttons show keyboard focus as an outline drawn inside them, over the photo: a ring around them would be
                  cut off by the rounded frame, and one painted inside them would sit under the photo. */}
              {project.mainImage ? (
                <button
                  type="button"
                  onClick={(event) => openViewer(0, event.currentTarget)}
                  aria-label="대표 사진 크게 보기"
                  className="block w-full cursor-zoom-in rounded-[10px] focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-[#171512]"
                >
                  <img
                    src={optimizedImage(project.mainImage, 1200, 84)}
                    srcSet={responsiveImageSrcSet(project.mainImage, [640, 960, 1200], 84)}
                    sizes="(max-width: 1023px) 100vw, 60vw"
                    width={1500}
                    height={844}
                    alt={project.mainImageAlt || project.title}
                    className="block aspect-video w-full object-cover"
                    style={{ objectPosition: imageObjectPosition(project.mainImagePosition, project.mainImagePositionX, project.mainImagePositionY) }}
                  />
                </button>
              ) : (
                <div className="flex aspect-video items-center justify-center text-[#8d8578]">
                  <Camera size={48} />
                </div>
              )}
            </div>
            <aside className="min-w-0 space-y-6">
              <p className="text-lg leading-8 text-[#514c43]">
                {defaultProjectIntro}
              </p>
              <div className="grid gap-3 border-y border-[#d8d1c5] py-5 text-sm">
                {project.location && <InfoRow label="지역" value={project.location} />}
                {Number(project.area) > 0 && <InfoRow label="면적" value={`${project.area}평`} />}
                {project.year && <InfoRow label="연도" value={project.year} />}
                {project.materials && <InfoRow label="주요 자재" value={project.materials} />}
              </div>
              {project.blogUrl && (
                <div className="grid gap-3">
                  <p className="text-base font-semibold leading-7 text-[#514c43]">
                    자세한 시공 현장을 보고 싶으시다면 블로그를 확인해주세요
                  </p>
                  <a
                    href={project.blogUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-link self-start text-sm text-[#514c43] transition hover:text-[#171512]"
                  >
                    블로그에서 자세히 보기
                    <ArrowUpRight size={16} className="shrink-0" />
                  </a>
                </div>
              )}
              {project.description && (
                <p className="whitespace-pre-line text-lg leading-8 text-[#514c43]">
                  {project.description}
                </p>
              )}
            </aside>
          </div>

          {project.beforeImage && (
            <section>
              <h3 className="mb-4 text-xl font-semibold">시공 전 사진</h3>
              <div className="overflow-hidden rounded-[10px] bg-[#ded7cc]">
                <button
                  type="button"
                  onClick={(event) => openViewer(beforeViewerIndex, event.currentTarget)}
                  aria-label="시공 전 사진 크게 보기"
                  className="block w-full cursor-zoom-in rounded-[10px] focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-[#171512]"
                >
                  <img src={optimizedImage(project.beforeImage, 1200, 84)} width={1500} height={1000} alt={`${project.title} 시공 전`} className="max-h-[72vh] w-full object-contain" loading="lazy" />
                </button>
              </div>
            </section>
          )}

          {/* Opened from the first HTML before the browser's load has brought the detail photos: a note in their place. */}
          {detailPhotos === 'loading' && (
            <section aria-busy="true">
              <h3 className="mb-4 text-xl font-semibold">상세 사진</h3>
              <p role="status" className="rounded-[10px] bg-[#f3eee6] px-5 py-10 text-center text-sm text-[#625d54]">
                사진을 불러오는 중입니다
              </p>
            </section>
          )}

          {detailPhotos === 'photos' && (
            <section>
              <h3 className="mb-4 text-xl font-semibold">상세 사진</h3>
              <div className="grid gap-8">
                {imageGroups.map((group, groupIndex) => (
                  <div key={group.roomType} className="min-w-0">
                    <div className="mb-4 flex items-center gap-3">
                      <span className="h-px flex-1 bg-[#d8d1c5]" />
                      <h4 className="rounded-full bg-[#fff7df] px-4 py-2 text-sm font-bold text-[#8f6f43]">
                        {group.title}
                        <span className="ml-2 text-xs tabular-nums text-[#7a5c34]">{group.images.length}</span>
                      </h4>
                      <span className="h-px flex-1 bg-[#d8d1c5]" />
                    </div>
                    <ProjectImageSlider
                      group={group}
                      projectTitle={project.title}
                      onOpen={(imageIndex, opener) => openViewer(groupViewerStarts[groupIndex] + imageIndex, opener)}
                    />
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Desktop: the consultation block at the end of the detail. Phones get the bar below instead. */}
          <section
            aria-labelledby="project-consult-title"
            className="hidden flex-wrap items-center justify-between gap-6 rounded-[10px] border border-[#eadfcd] bg-[#fffaf0] p-8 md:flex"
          >
            <div className="min-w-0">
              <h3 id="project-consult-title" className="text-xl font-semibold">이 사례처럼 진행하고 싶으신가요?</h3>
              <p className="mt-2 leading-7 text-[#625d54]">상담 신청서에 이 사례를 미리 적어 드립니다.</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <a href={`tel:${phone}`} className="btn btn-secondary px-5 py-3">
                <Phone size={18} />
                전화 상담
                <span className="font-medium text-[#625d54]">{phone}</span>
              </a>
              <a href="/consultation" onClick={consultClick} className="btn btn-primary px-6 py-3">
                이 사례처럼 상담 신청
                <ArrowRight size={18} />
              </a>
            </div>
          </section>
        </div>

        {/* Phones: a consultation bar that stays at the bottom of the screen while the detail scrolls. It is sticky inside
            the panel, like the header with the close button at the top, so it ends with the panel. */}
        <div className="sticky -bottom-6 z-10 border-t border-[#eadfcd] bg-[#fffdf8]/96 px-3 pb-[calc(0.625rem+env(safe-area-inset-bottom))] pt-2.5 shadow-[0_-10px_30px_rgba(23,21,18,0.08)] backdrop-blur md:hidden">
          <div className="grid grid-cols-[auto_1fr] gap-2">
            <a href={`tel:${phone}`} aria-label={`전화 상담 ${phone}`} className="btn btn-secondary h-[50px] border-[#d8d1c5] px-4 text-[15px] font-bold">
              <Phone size={18} />
              전화 상담
            </a>
            <a href="/consultation" onClick={consultClick} className="btn btn-primary h-[50px] px-3 text-[15px] font-bold">
              이 사례처럼 상담 신청
            </a>
          </div>
        </div>
      </div>

      {viewerIndex !== null && <PhotoLightbox photos={viewerPhotos} startIndex={viewerIndex} onClosed={viewerClosed} />}
    </div>
  );
}

function ProjectImageSlider({
  group,
  projectTitle,
  onOpen,
}: {
  group: { roomType: string; title: string; images: GalleryImage[] };
  projectTitle: string;
  // Opens 사진 크게 보기 at this space's photo; the opener gets focus back when it closes.
  onOpen: (imageIndex: number, opener: HTMLElement) => void;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const activeImage = group.images[Math.min(activeIndex, group.images.length - 1)];
  const canSlide = group.images.length > 1;

  useEffect(() => {
    setActiveIndex((current) => Math.min(current, Math.max(0, group.images.length - 1)));
  }, [group.images.length]);

  if (!activeImage?.url) return null;

  const goPrevious = () => {
    setActiveIndex((current) => (current === 0 ? group.images.length - 1 : current - 1));
  };

  const goNext = () => {
    setActiveIndex((current) => (current + 1) % group.images.length);
  };

  return (
    <figure className="overflow-hidden rounded-[10px] bg-white shadow-sm">
      <div className="relative flex aspect-[4/3] items-center justify-center bg-[#f6f1e8]">
        {/* The photo opens 사진 크게 보기; the ‹ › strips and the dots on top of it still move within this space. */}
        <button
          type="button"
          onClick={(event) => onOpen(Math.min(activeIndex, group.images.length - 1), event.currentTarget)}
          aria-label={`${group.title} 사진 크게 보기`}
          className="block h-full w-full cursor-zoom-in rounded-[10px] focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-[#171512]"
        >
          <img
            src={optimizedImage(activeImage.url, 1200, 84)}
            srcSet={responsiveImageSrcSet(activeImage.url, [640, 960, 1200], 84)}
            sizes="(max-width: 767px) 100vw, 1100px"
            width={1400}
            height={1050}
            alt={activeImage.alt || projectTitle}
            className="block h-full w-full object-contain"
            loading="lazy"
          />
        </button>
        {canSlide && (
          <>
            <button
              type="button"
              onClick={goPrevious}
              className="absolute inset-y-0 left-0 inline-flex w-16 items-center justify-start pl-3 text-[#171512] transition hover:bg-gradient-to-r hover:from-white/35 hover:to-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#171512] md:w-20 md:pl-5"
              aria-label="이전 사진"
            >
              <ChevronLeft size={38} strokeWidth={1.35} />
            </button>
            <button
              type="button"
              onClick={goNext}
              className="absolute inset-y-0 right-0 inline-flex w-16 items-center justify-end pr-3 text-[#171512] transition hover:bg-gradient-to-l hover:from-white/35 hover:to-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#171512] md:w-20 md:pr-5"
              aria-label="다음 사진"
            >
              <ChevronRight size={38} strokeWidth={1.35} />
            </button>
            <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 px-2 py-2 md:bottom-4">
              {group.images.map((image, index) => (
                <button
                  key={`${image.url}-${index}`}
                  type="button"
                  onClick={() => setActiveIndex(index)}
                  className={`h-2 w-2 rounded-full shadow-[0_0_0_1px_rgba(255,255,255,0.35)] transition-colors ${activeIndex === index ? 'bg-[#171512]' : 'bg-[#9d968c] hover:bg-[#625d54]'}`}
                  aria-label={`${index + 1}번째 사진 보기`}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </figure>
  );
}
function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[76px_1fr] gap-4">
      <span className="font-semibold text-[#8f6f43]">{label}</span>
      <span className="text-[#514c43]">{value}</span>
    </div>
  );
}
