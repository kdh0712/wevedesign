// 서비스 항목: things given to the customer free, typed in 서류 출력 → 세부내역서 and listed after the 세부내역서's 총합계
// without any amount (spec docs/superpowers/specs/2026-12-16-detail-service-items-design.md). Saved with the estimate
// version as serviceItemsJson; they never touch an amount. Pure, with no imports, so the PC editor, the estimate API and
// the tests share one rule.

export type ServiceItem = { id: string; name: string; spec: string; unit: string; quantity: number };

const MAX_ITEMS = 50;
const MAX_TEXT = 100;

export function emptyServiceItem(id: string): ServiceItem {
  return { id, name: '', spec: '', unit: '식', quantity: 1 };
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, MAX_TEXT) : '');

// The items as saved and printed: those with a 품명, trimmed; a missing id or quantity filled (식 · 1 is the new-row
// default; a quantity of 0 prints blank). Accepts the saved JSON string as well; anything else is no items.
export function normalizeServiceItems(value: unknown): ServiceItem[] {
  let source = value;
  if (typeof source === 'string') {
    try {
      source = JSON.parse(source);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(source)) return [];
  const items: ServiceItem[] = [];
  source.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object') return;
    const record = raw as Record<string, unknown>;
    const name = text(record.name);
    if (!name || items.length >= MAX_ITEMS) return;
    const quantity = Number(record.quantity);
    items.push({
      id: text(record.id) || `service-${index + 1}`,
      name,
      spec: text(record.spec),
      unit: text(record.unit),
      quantity: Number.isFinite(quantity) && quantity >= 0 && record.quantity !== undefined && record.quantity !== null ? quantity : 1,
    });
  });
  return items;
}
