// 일일 보고서 창 닫기 (brief F3): closing the window by the backdrop, 닫기 or Esc asks first while the report has
// unsaved input: 상세 작업 내역 typed or photos attached, and not yet made into a report image or posted.

export const REPORT_CLOSE_CONFIRM = '작성 중인 내용이 있습니다. 닫으면 사라집니다. 닫을까요?';

// Asked when the window is closed while a post to the customer progress page is still running (moved here from
// daily-report-progress.tsx, unchanged, so the combined question below can be built and tested).
const PROGRESS_BUSY_LINES = [
  '고객 진행 현황에 보내는 중입니다.',
  '지금 닫아도 요청은 멈추지 않고 결과만 볼 수 없습니다. 다시 열면 기록 목록에서 결과를 먼저 확인해 주세요.',
];
const CLOSE_QUESTION = '창을 닫을까요?';
export const PROGRESS_BUSY_CLOSE_CONFIRM = [...PROGRESS_BUSY_LINES, CLOSE_QUESTION].join('\n');

export type ReportInputSnapshot = { workDetail: string; photoIds: string[] };

export function reportInputSnapshot(workDetail: string, photos: readonly { id: string }[]): ReportInputSnapshot {
  return { workDetail, photoIds: photos.map((photo) => photo.id) };
}

// saved: the input the last report image was made from (or posted), null before that.
export function reportInputUnsaved(current: ReportInputSnapshot, saved: ReportInputSnapshot | null) {
  if (!current.workDetail.trim() && current.photoIds.length === 0) return false;
  if (!saved) return true;
  return current.workDetail !== saved.workDetail || current.photoIds.join('\n') !== saved.photoIds.join('\n');
}

// The one question closing asks, or null to close at once. A running post asks its own question; with unsaved input as
// well, that question also says the input goes.
export function reportCloseQuestion({ busy, unsaved }: { busy: boolean; unsaved: boolean }): string | null {
  if (busy) return unsaved ? [...PROGRESS_BUSY_LINES, '작성 중인 내용도 사라집니다.', CLOSE_QUESTION].join('\n') : PROGRESS_BUSY_CLOSE_CONFIRM;
  return unsaved ? REPORT_CLOSE_CONFIRM : null;
}
