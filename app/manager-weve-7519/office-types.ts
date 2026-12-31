// Office records as the manager screens see them (Firestore officeCustomers / officeSites, or the Sanity data source).

export type Customer = {
  _id: string;
  name?: string;
  phone?: string;
  // Where the estimate is sent (상담 신청's 이메일).
  email?: string;
  chatRoomUrl?: string;
  // Old customer-only fields: no longer read for the list (field mask) or shown, kept on stored records.
  siteType?: string;
  address?: string;
  status?: string;
  memo?: string;
  // Old per-customer record of the 계약 완료 안내 alimtalk; the record is per site now (Site.contractAlimtalkSentAt).
  contractAlimtalkSentAt?: string;
  createdAt?: string;
};

export type Site = {
  _id: string;
  title?: string;
  customerName?: string;
  customerPhone?: string;
  customerId?: string;
  consultationId?: string;
  siteType?: string;
  // 평수 as a number in text ('32', '32.5'); the 갑지 prints '평형: 32평' (app/lib/site-area.ts).
  area?: string;
  address?: string;
  status?: string;
  memo?: string;
  createdAt?: string;
  // 유입 경로 answer (server-written; see app/lib/acquisition.ts). The site form never sends it back.
  acquisition?: unknown;
  // 계약 완료 안내 alimtalk (server-written by /api/integrations/aligo-alimtalk/send). The site form never sends it back.
  contractAlimtalkSentAt?: string;
  // 현장 페이지 안내 alimtalk, the progress page link (server-written by the same route). The site form never sends it back.
  progressIntroAlimtalkSentAt?: string;
  // 매출 기준 버전: the estimate version its sales use (server-written by /api/manager/sales-estimate; app/lib/sales-estimate.ts).
  salesEstimateId?: string;
};
