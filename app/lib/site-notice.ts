// 공사안내문 (서류 출력 → 공사안내문): the notice put up for the neighbours, made from the company's form (공사안내문.docx)
// with its yellow blanks filled from the site and the 공정표. 공사 내용 and 소음이 심한 날 start from the 공정표 and can be
// typed over on the 서류 출력 tab (saved on the estimate version as noticeJson). Pure, so the tests load it directly.

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const dateParts = (key: string) => {
  const match = DATE.exec(key);
  return match ? { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) } : null;
};

// The 동·호 of the site name for the heading ('105동 2402호') and the 호 alone for the 세대 lines ('2402호'); a name without
// them (a house, a shop) is used whole for both.
export function siteUnitParts(siteName: unknown): { unit: string; ho: string } {
  const name = typeof siteName === 'string' ? siteName.trim() : '';
  const both = /(\d+)\s*동\s*(\d+)\s*호/.exec(name);
  if (both) return { unit: `${both[1]}동 ${both[2]}호`, ho: `${both[2]}호` };
  const hoOnly = /(\d+)\s*호/.exec(name);
  if (hoOnly) return { unit: `${hoOnly[1]}호`, ho: `${hoOnly[1]}호` };
  return { unit: name, ho: name };
}

// 2026년 12월 3일~27년 1월 2일, as the form writes it: the second date drops the century when the year changes and the
// year when it does not.
export function noticePeriodText(start: string, end: string): string {
  const from = dateParts(start);
  if (!from) return '';
  const head = `${from.year}년 ${from.month}월 ${from.day}일~`;
  const to = dateParts(end);
  if (!to) return head;
  return to.year === from.year ? `${head}${to.month}월 ${to.day}일` : `${head}${String(to.year).slice(-2)}년 ${to.month}월 ${to.day}일`;
}

export type NoticeTask = { name?: unknown; startDate?: unknown; endDate?: unknown };

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

// 공사 내용: the 공정표 task names in the order they start, each once.
export function noticeWorkNames(tasks: readonly NoticeTask[]): string {
  const named = tasks
    .map((task, index) => ({ name: text(task.name), start: text(task.startDate), index }))
    .filter((task) => task.name)
    .sort((a, b) => (a.start === b.start ? a.index - b.index : a.start < b.start ? -1 : 1));
  return [...new Set(named.map((task) => task.name))].join(',');
}

const nextDay = (key: string) => {
  const parts = dateParts(key)!;
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1));
  return date.toISOString().slice(0, 10);
};

// 소음이 심한 날: every day of a 공정표 task whose name holds 철거, without the 공정표 holidays (the days the work skips).
// tasks carry their end as the 공정표 draws it (moved past holidays).
export function demolitionDays(tasks: readonly NoticeTask[], holidays: Iterable<string>): string[] {
  const skipped = new Set(holidays);
  const days = new Set<string>();
  for (const task of tasks) {
    if (!text(task.name).includes('철거')) continue;
    const start = text(task.startDate);
    if (!dateParts(start)) continue;
    const end = dateParts(text(task.endDate)) && text(task.endDate) >= start ? text(task.endDate) : start;
    for (let day = start, guard = 0; day <= end && guard < 366; day = nextDay(day), guard += 1) {
      if (!skipped.has(day)) days.add(day);
    }
  }
  return [...days].sort();
}

// 12월 3, 4, 7일 — month by month: 12월 30, 31일, 1월 2일.
export function formatNoticeDays(days: readonly string[]): string {
  const months: Array<{ month: number; days: number[] }> = [];
  for (const key of [...days].sort()) {
    const parts = dateParts(key);
    if (!parts) continue;
    const last = months[months.length - 1];
    if (last && last.month === parts.month) last.days.push(parts.day);
    else months.push({ month: parts.month, days: [parts.day] });
  }
  return months.map((group) => `${group.month}월 ${group.days.join(', ')}일`).join(', ');
}

// The 소음이 심한 날 text in pieces, the day numbers (before 일) bold as on the form.
export function noisyDaysParts(value: string): Array<{ text: string; bold: boolean }> {
  const parts: Array<{ text: string; bold: boolean }> = [];
  let rest = value;
  const pattern = /(\d[\d,\s]*?)(?=일)/;
  for (let match = pattern.exec(rest); match; match = pattern.exec(rest)) {
    if (match.index > 0) parts.push({ text: rest.slice(0, match.index), bold: false });
    parts.push({ text: match[1], bold: true });
    rest = rest.slice(match.index + match[1].length);
    // The 일 itself (and what follows up to the next number) is plain.
    const plain = /^일[^\d]*/.exec(rest);
    if (plain) {
      parts.push({ text: plain[0], bold: false });
      rest = rest.slice(plain[0].length);
    }
  }
  if (rest) parts.push({ text: rest, bold: false });
  // Neighbouring plain pieces are one.
  return parts.reduce<Array<{ text: string; bold: boolean }>>((merged, part) => {
    const last = merged[merged.length - 1];
    if (last && !last.bold && !part.bold) last.text += part.text;
    else merged.push({ ...part });
    return merged;
  }, []);
}

// What was typed over the 공정표 on the 서류 출력 tab; null follows the 공정표.
export type NoticeTerms = { works: string | null; noisyDays: string | null };

export function emptyNoticeTerms(): NoticeTerms {
  return { works: null, noisyDays: null };
}

export function normalizeNoticeTerms(value: unknown): NoticeTerms {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const typed = (field: unknown) => (typeof field === 'string' && field.trim() ? field.trim().slice(0, 200) : null);
  return { works: typed(source.works), noisyDays: typed(source.noisyDays) };
}

export type NoticeFields = { unit: string; ho: string; period: string; works: string; noisyDays: string };

export function noticeFields({
  siteName,
  scheduleStart,
  scheduleEnd,
  tasks,
  holidays,
  terms,
}: {
  siteName: string;
  // 공사 기간: the 공사 시작일 (or the first task) to the last task's end.
  scheduleStart: string;
  scheduleEnd: string;
  tasks: readonly NoticeTask[];
  holidays: Iterable<string>;
  terms: NoticeTerms;
}): NoticeFields {
  const { unit, ho } = siteUnitParts(siteName);
  return {
    unit,
    ho,
    period: noticePeriodText(scheduleStart, scheduleEnd),
    works: terms.works ?? noticeWorkNames(tasks),
    noisyDays: terms.noisyDays ?? formatNoticeDays(demolitionDays(tasks, holidays)),
  };
}
