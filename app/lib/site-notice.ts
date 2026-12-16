// 공사안내문 (서류 출력 → 공사안내문): the notice put up for the neighbours, made from the company's form (공사 안내문.docx)
// with its values filled from the site and the 공정표. 공사 범위 is picked from the 견적서's 공사 (and typed on after them)
// and 소음 예상일 starts from the 공정표 and can be typed over, on the 서류 출력 tab (saved on the estimate version as
// noticeJson). Pure, so the tests load it directly.

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const dateParts = (key: string) => {
  const match = DATE.exec(key);
  return match ? { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) } : null;
};

const pad = (value: number) => String(value).padStart(2, '0');
const dayNumber = (parts: { year: number; month: number; day: number }) => Date.UTC(parts.year, parts.month - 1, parts.day) / 86_400_000;

// 공사 기간 as the form writes it: 2026/12/22 – 2027/01/23 (실공사일 총 33일간), the days counted from the first to the
// last on the calendar, both included. Only a start: 2026/12/22 –. No start: blank.
export function noticePeriodText(start: string, end: string): string {
  const from = dateParts(start);
  if (!from) return '';
  const head = `${from.year}/${pad(from.month)}/${pad(from.day)} –`;
  const to = dateParts(end);
  if (!to) return head;
  const range = `${head} ${to.year}/${pad(to.month)}/${pad(to.day)}`;
  const days = dayNumber(to) - dayNumber(from) + 1;
  return days >= 1 ? `${range} (실공사일 총 ${days}일간)` : range;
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

// The 공사 to pick 공사 범위 from: those of the 견적서 갑지 (lines with a 품명, by 카테고리 or else 공정), in order, each once.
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

// 공사 범위 as picked and typed: the picked 공사, then what was typed after them, a comma and a space between (printed
// with 등 after it, noticeScopeText).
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

// 소음 예상일: every day of a 공정표 task whose name holds 철거, without the 공정표 holidays (the days the work skips)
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

// 소음 예상일 as the form writes it: the first to the last 철거 day, 12/22 ~12/24 철거 (강소음); one day alone, 12/22 철거
// (강소음); no 철거, blank.
export function noticeNoiseText(days: readonly string[]): string {
  const sorted = days.filter((key) => dateParts(key)).sort();
  if (!sorted.length) return '';
  const short = (key: string) => {
    const parts = dateParts(key)!;
    return `${pad(parts.month)}/${pad(parts.day)}`;
  };
  const first = short(sorted[0]);
  const last = short(sorted[sorted.length - 1]);
  return `${sorted.length > 1 && last !== first ? `${first} ~${last}` : first} 철거 (강소음)`;
}

// 공사 범위 as printed: what was picked and typed, ending with 등 (once).
export function noticeScopeText(works: string): string {
  const value = works.trim();
  if (!value) return '';
  return /등$/.test(value) ? value : `${value} 등`;
}

// Word's 자동 간격 on the form: a quarter of a letter between Korean and a number or a Latin letter written against it
// (306동 prints as 306 동). The text in pieces, the gap going between each piece and the next.
const HANGUL = /[가-힣ㄱ-ㅎㅏ-ㅣ]/;
const LATIN_OR_DIGIT = /[0-9A-Za-z]/;
export function noticeGapPieces(text: string): string[] {
  const chars = [...text];
  const pieces = [''];
  chars.forEach((char, index) => {
    pieces[pieces.length - 1] += char;
    const next = chars[index + 1];
    if (next && ((HANGUL.test(char) && LATIN_OR_DIGIT.test(next)) || (LATIN_OR_DIGIT.test(char) && HANGUL.test(next)))) pieces.push('');
  });
  return pieces;
}

// Set on the 서류 출력 tab: the 공사 picked for 공사 범위 (in the order picked) and what was typed after them, and the
// 소음 예상일 typed over the 공정표 (null follows the 공정표).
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
  // Saved before the picks (a typed 공사 범위 as works): kept as the typed part.
  const extra = typed(source.workExtra) ?? (Array.isArray(source.workPicks) ? null : typed(source.works));
  return { workPicks: picks, workExtra: extra ?? '', noisyDays: typed(source.noisyDays) };
}

// address: the site name whole (래미안슈르 306동 505호).
export type NoticeFields = { address: string; period: string; works: string; noisyDays: string };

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
  return {
    address: siteName.trim(),
    period: noticePeriodText(scheduleStart, scheduleEnd),
    works: noticeScopeText(noticeWorksText(terms)),
    noisyDays: terms.noisyDays ?? noticeNoiseText(demolitionDays(tasks, holidays)),
  };
}
