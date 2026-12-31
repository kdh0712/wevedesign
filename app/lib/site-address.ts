// 주소 찾기 for a site (spec docs/superpowers/specs/2026-12-31-site-address-search-design.md): what Kakao's address search
// hands back, turned into the address, the building's name and the lot the 건축물대장 is asked by. Pure, no imports, so Node
// tests load it directly.

// The fields used from Kakao's answer (postcode.map.kakao.com/guide). All are strings, '' when they do not apply.
export type PostcodeData = {
  roadAddress?: string;
  jibunAddress?: string;
  // The first lot when a road address stands on several.
  autoJibunAddress?: string;
  // 법정동코드 (10 digits).
  bcode?: string;
  bname?: string;
  buildingName?: string;
  // 건물관리번호 (25 digits): 법정동코드, 1 대지 or 2 산, 본번 and 부번 of 4 digits each, a serial.
  buildingCode?: string;
};

export type BuildingLot = { bcode: string; mountain: boolean; bun: string; ji: string };
export type PickedAddress = { address: string; building: string; lot: BuildingLot | null };

const clean = (value: unknown) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '');

function lotOf(data: PostcodeData): BuildingLot | null {
  const bcode = clean(data.bcode);
  if (!/^\d{10}$/.test(bcode)) return null;
  // '… 행복동 120', '… 행복동 825-34', '… 행복동 산 12-3': the first word that is only a number.
  const written = /\s(산\s?)?(\d{1,4})(?:-(\d{1,4}))?(?=\s|$)/.exec(clean(data.jibunAddress) || clean(data.autoJibunAddress));
  if (written) return { bcode, mountain: Boolean(written[1]), bun: written[2], ji: written[3] || '0' };
  const code = /^\d{10}([12])(\d{4})(\d{4})\d{6}$/.exec(clean(data.buildingCode));
  return code ? { bcode, mountain: code[1] === '2', bun: String(Number(code[2])), ji: String(Number(code[3])) } : null;
}

export function pickedAddress(data: PostcodeData): PickedAddress {
  const building = clean(data.buildingName);
  const road = clean(data.roadAddress);
  // The 동 goes first in the parentheses, as a road-name address writes it; a 리 is already in the address.
  const neighbourhood = /[동로가]$/.test(clean(data.bname)) ? clean(data.bname) : '';
  const extra = [neighbourhood, building].filter(Boolean).join(', ');
  const address = road ? `${road}${extra ? ` (${extra})` : ''}` : [clean(data.jibunAddress), building].filter(Boolean).join(' ');
  return { address, building, lot: lotOf(data) };
}

// '101', '101동' and '제101동' are all '101동'; a 호 may be a floor ('2층').
export function unitText(dong: string, ho: string): string {
  const wing = dong.replace(/\s+/g, '').replace(/^제(?=\d)/, '').replace(/동$/, '');
  const door = ho.replace(/\s+/g, '').replace(/^제(?=\d)/, '');
  return [wing && `${wing}동`, door && (/[호층]$/.test(door) ? door : `${door}호`)].filter(Boolean).join(' ');
}

export const withUnit = (name: string, unit: string) => (name ? [name, unit].filter(Boolean).join(' ') : '');

// What staff added after the words the search put in 주소 (filled), or null when those words no longer head it: the address was
// rewritten by hand and is another place as far as the form knows. '행복로 365' is not '행복로 36' with something added.
export function addressTail(address: string, filled: string): string | null {
  if (!filled || !address.startsWith(filled)) return null;
  const tail = address.slice(filled.length);
  return /^(?:$|[\s,(])/.test(tail) ? tail : null;
}

// What a field holds after the form wants to put next in it: only an empty field, or one that still holds what the form put
// there before (ours), takes it. What staff typed stays.
export function fillIfOurs(current: string, ours: string, next: string): string {
  const held = current.trim();
  return !held || held === ours.trim() ? next : current;
}
