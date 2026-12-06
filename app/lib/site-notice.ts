// 공사안내문 (서류 출력 → 공사안내문): the notice put up for the neighbours, made from the company's form (공사안내문.docx)
// with its yellow blanks filled from the site and the 공정표. 공사 내용 is picked from the 견적서's 공사 (and typed on after
// them) and 소음이 심한 날 starts from the 공정표 and can be typed over, on the 서류 출력 tab (saved on the estimate version
// as noticeJson). Pure, so the tests load it directly.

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

// skipWeekends: the task does not work on Saturday or Sunday (spec 2026-12-06-schedule-weekends-vendor-fields).
export type NoticeTask = { name?: unknown; startDate?: unknown; endDate?: unknown; skipWeekends?: boolean };

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

// A 견적서 공사 as the notice names it: 철거공사 → 철거. One letter left is the trade (목공사 → 목공).
export function noticeWorkName(category: unknown): string {
  const name = text(category);
  const stripped = name.replace(/\s*공사$/, '').trim();
  if (!stripped) return name;
  return stripped.length === 1 ? `${stripped}공` : stripped;
}

export type NoticeEstimateLine = { category?: unknown; process?: unknown; name?: unknown };

// The 공사 to pick 공사 내용 from: those of the 견적서 갑지 (lines with a 품명, by 카테고리 or else 공정), in order, each once.
export function estimateWorkNames(lines: readonly NoticeEstimateLine[]): string[] {
  const names = lines
    .filter((line) => text(line.name))
    .map((line) => noticeWorkName(text(line.category) || text(line.process) || '기타 공사'))
    .filter(Boolean);
  return [...new Set(names)];
}

// A click on a 공사 in the picker: added at the end, or taken out when it is in.
export function toggleWorkPick(picks: readonly string[], name: string): string[] {
  return picks.includes(name) ? picks.filter((pick) => pick !== name) : [...picks, name];
}

// 공사 내용 as printed: the picked 공사, then what was typed after them, a comma and a space between.
export function noticeWorksText({ workPicks, workExtra }: { workPicks: readonly string[]; workExtra: string }): string {
  const extra = workExtra.replace(/^[\s,]+/, '').trim();
  return [...workPicks, extra].filter(Boolean).join(', ');
}

const nextDay = (key: string) => {
  const parts = dateParts(key)!;
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1));
  return date.toISOString().slice(0, 10);
};

const isWeekendKey = (key: string) => {
  const parts = dateParts(key)!;
  const weekday = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
  return weekday === 0 || weekday === 6;
};

// 소음이 심한 날: every day of a 공정표 task whose name holds 철거, without the 공정표 holidays (the days the work skips)
// and, for a task that skips weekends, without Saturdays and Sundays.
// tasks carry their end as the 공정표 draws it (moved past holidays and skipped weekends).
export function demolitionDays(tasks: readonly NoticeTask[], holidays: Iterable<string>): string[] {
  const skipped = new Set(holidays);
  const days = new Set<string>();
  for (const task of tasks) {
    if (!text(task.name).includes('철거')) continue;
    const start = text(task.startDate);
    if (!dateParts(start)) continue;
    const end = dateParts(text(task.endDate)) && text(task.endDate) >= start ? text(task.endDate) : start;
    for (let day = start, guard = 0; day <= end && guard < 366; day = nextDay(day), guard += 1) {
      if (skipped.has(day) || (task.skipWeekends === true && isWeekendKey(day))) continue;
      days.add(day);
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

// Set on the 서류 출력 tab: the 공사 picked for 공사 내용 (in the order picked) and what was typed after them, and the
// 소음이 심한 날 typed over the 공정표 (null follows the 공정표).
export type NoticeTerms = { workPicks: string[]; workExtra: string; noisyDays: string | null };

export function emptyNoticeTerms(): NoticeTerms {
  return { workPicks: [], workExtra: '', noisyDays: null };
}

export function normalizeNoticeTerms(value: unknown): NoticeTerms {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const typed = (field: unknown) => (typeof field === 'string' && field.trim() ? field.trim().slice(0, 200) : null);
  const picks = Array.isArray(source.workPicks)
    ? [...new Set(source.workPicks.map((pick) => text(pick).slice(0, 40)).filter(Boolean))].slice(0, 40)
    : [];
  // Saved before the picks (a typed 공사 내용 as works): kept as the typed part.
  const extra = typed(source.workExtra) ?? (Array.isArray(source.workPicks) ? null : typed(source.works));
  return { workPicks: picks, workExtra: extra ?? '', noisyDays: typed(source.noisyDays) };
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
    works: noticeWorksText(terms),
    noisyDays: terms.noisyDays ?? formatNoticeDays(demolitionDays(tasks, holidays)),
  };
}
