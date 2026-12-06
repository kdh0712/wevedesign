// 협력업체의 업무 분야 (spec docs/superpowers/specs/2026-12-06-schedule-weekends-vendor-fields-design.md): which vendors fit
// a 공사 on the 공정표, and the 협력업체 list grouped by field. Shared by the estimate page and the manager page.

type ServiceVendor = { service?: string };

// Also the marks Korean users type between fields: ㆍ (U+318D), •, full-width ，, 、, + and &.
const SEPARATORS = /[,/·ㆍ•，、+&|\n]+/;
export const NO_VENDOR_FIELD = '업무 분야 없음';
const NO_FIELD = NO_VENDOR_FIELD;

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

// 협력업체 폴더 (spec docs/superpowers/specs/2026-12-06-vendor-folders-design.md): the 협력업체 tab and the 공정 일정 수정 picker
// show the same folders. A folder is one 업무 분야 field ('' is 전체); `matches` marks a field that fits the given 공사.
export type VendorFolder<V> = { field: string; count: number; vendors: V[]; matches: boolean };

// Folders that fit the 공사 first, then by most vendors, then 가나다; 업무 분야 없음 always last. total counts each vendor once.
export function vendorFolderList<V extends ServiceVendor>(vendors: readonly V[], workName = ''): { total: number; folders: VendorFolder<V>[] } {
  const folders = groupVendorsByService(vendors).map((group) => ({
    field: group.field,
    count: group.vendors.length,
    vendors: group.vendors,
    matches: group.field !== NO_FIELD && Boolean(workName.trim()) && vendorMatchesWork(group.field, workName),
  }));
  const rank = (folder: VendorFolder<V>) => (folder.field === NO_FIELD ? 2 : folder.matches ? 0 : 1);
  folders.sort((a, b) => rank(a) - rank(b) || b.count - a.count || a.field.localeCompare(b.field, 'ko'));
  return { total: vendors.length, folders };
}

// The folder the picker opens on: the first one that fits the 공사, else 전체 ('').
export function defaultVendorFolder<V>(folders: readonly VendorFolder<V>[]): string {
  return folders.find((folder) => folder.matches)?.field || '';
}

export function vendorInFolder(vendor: ServiceVendor, folder: string): boolean {
  if (!folder) return true;
  const parts = vendorServiceParts(vendor.service);
  if (folder === NO_FIELD) return parts.length === 0;
  const key = normalize(folder);
  return parts.some((part) => normalize(part) === key);
}

// Search inside a folder: 업체명, 담당자, 업무 분야 (spaces ignored, any case) or the phone's digits.
export function vendorMatchesQuery(vendor: ServiceVendor & { name?: string; manager?: string; phone?: string }, query: string): boolean {
  const words = normalize(query);
  if (!words) return true;
  if ([vendor.name, vendor.manager, vendor.service].some((value) => normalize(String(value || '')).includes(words))) return true;
  const digits = query.replace(/\D/g, '');
  return digits.length >= 2 && String(vendor.phone || '').replace(/\D/g, '').includes(digits);
}

// A remembered folder holds only while it still exists; otherwise 전체.
export function resolveVendorFolder<V>(folder: string, folders: readonly VendorFolder<V>[]): string {
  return folder && folders.some((item) => item.field === folder) ? folder : '';
}
