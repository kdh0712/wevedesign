// 협력업체의 업무 분야 (spec docs/superpowers/specs/2026-12-06-schedule-weekends-vendor-fields-design.md): which vendors fit
// a 공사 on the 공정표, and the 협력업체 list grouped by field. Shared by the estimate page and the manager page.

type ServiceVendor = { service?: string };

// Also the marks Korean users type between fields: ㆍ (U+318D), •, full-width ，, 、, + and &.
const SEPARATORS = /[,/·ㆍ•，、+&|\n]+/;
const NO_FIELD = '업무 분야 없음';

const normalize = (value: string) => value.replace(/\s+/g, '').toLowerCase();

// The fields written in one 업무 분야 ('도배/장판', '도배, 장판'), spaces removed, each once.
export function vendorServiceParts(service: string | undefined): string[] {
  const parts = String(service || '')
    .split(SEPARATORS)
    .map((part) => part.replace(/\s+/g, ''))
    .filter(Boolean);
  return Array.from(new Set(parts));
}

// One name inside the other is the same field (목공 ↔ 목공사, 전기 ↔ 전기공사). A one-letter field only matches exactly,
// so a stray '공' does not match every 공사.
function partMatches(part: string, work: string): boolean {
  const a = normalize(part);
  const b = normalize(work);
  if (!a || !b) return false;
  if (a === b) return true;
  return a.length >= 2 && b.length >= 2 && (a.includes(b) || b.includes(a));
}

export function vendorMatchesWork(service: string | undefined, workName: string): boolean {
  return vendorServiceParts(service).some((part) => partMatches(part, workName));
}

// The vendors whose field fits the 공사 first (for the 담당 작업자 list), then the others, each in the given order.
export function splitVendorsForWork<V extends ServiceVendor>(vendors: readonly V[], workName: string): { matching: V[]; others: V[] } {
  const matching: V[] = [];
  const others: V[] = [];
  for (const vendor of vendors) (vendorMatchesWork(vendor.service, workName) ? matching : others).push(vendor);
  return { matching, others };
}

// The 협력업체 list by field: a vendor with several fields is under each, fields in 가나다 order, the vendors without a
// field last.
export function groupVendorsByService<V extends ServiceVendor>(vendors: readonly V[]): Array<{ field: string; vendors: V[] }> {
  const groups = new Map<string, { field: string; vendors: V[] }>();
  const none: V[] = [];
  for (const vendor of vendors) {
    const parts = vendorServiceParts(vendor.service);
    if (parts.length === 0) none.push(vendor);
    for (const part of parts) {
      const key = normalize(part);
      const group = groups.get(key) || { field: part, vendors: [] };
      group.vendors.push(vendor);
      groups.set(key, group);
    }
  }
  const sorted = Array.from(groups.values()).sort((a, b) => a.field.localeCompare(b.field, 'ko'));
  return none.length > 0 ? [...sorted, { field: NO_FIELD, vendors: none }] : sorted;
}

// The fields already in use, for the 업무 분야 input's suggestions.
export function vendorServiceSuggestions(vendors: readonly ServiceVendor[]): string[] {
  return groupVendorsByService(vendors)
    .map((group) => group.field)
    .filter((field) => field !== NO_FIELD);
}
