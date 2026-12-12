// 일일 보고서 창 닫기 (brief F3): closing the window by the backdrop, 닫기 or Esc asks first while the report has
// unsaved input: 상세 작업 내역 typed or photos attached, and not yet made into a report image or posted.

export const REPORT_CLOSE_CONFIRM = '작성 중인 내용이 있습니다. 닫으면 사라집니다. 닫을까요?';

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

// Which question closing asks first. A running post has its own (PROGRESS_BUSY_CLOSE_CONFIRM); one question is enough.
export function reportCloseCheck({ busy, unsaved }: { busy: boolean; unsaved: boolean }): 'busy' | 'unsaved' | null {
  if (busy) return 'busy';
  if (unsaved) return 'unsaved';
  return null;
}
