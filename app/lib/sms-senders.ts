// 문자 보내는 번호 (spec docs/superpowers/specs/2026-12-05-schedule-sms-share-design.md, "Sender per vendor"): the numbers the
// 총괄 관리자 lists (each must be a 발신번호 registered in Aligo), and the one each 협력업체 saves (`smsSenderId`). A vendor
// with none, or with one that was taken off the list, gets the default number. Shared by the screens and the server.
import { maskPhone } from './alert-phones.ts';

export type SmsSender = { id: string; label: string; phone: string };
export type SmsSenderOption = { value: string; label: string };

export const MAX_SMS_SENDERS = 10;
const MAX_LABEL = 20;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;

// A Korean phone number that can be a 발신번호: a mobile or a landline (area code included), as digits.
export function normalizeSenderPhone(value: string): string | null {
  const digits = String(value || '').replace(/\D/g, '');
  return /^0\d{8,10}$/.test(digits) ? digits : null;
}

export function parseSmsSenderList(value: unknown, newId: () => string): { ok: true; senders: SmsSender[] } | { ok: false; error: string } {
  if (!Array.isArray(value)) return { ok: false, error: '번호 목록 형식이 올바르지 않습니다.' };
  if (value.length > MAX_SMS_SENDERS) return { ok: false, error: `보내는 번호는 ${MAX_SMS_SENDERS}개까지 등록할 수 있습니다.` };
  const senders: SmsSender[] = [];
  for (const raw of value) {
    const item = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const label = typeof item.label === 'string' ? item.label.trim() : '';
    if (!label || label.length > MAX_LABEL) return { ok: false, error: `이름은 1~${MAX_LABEL}자로 적어 주세요.` };
    const phone = normalizeSenderPhone(typeof item.phone === 'string' ? item.phone : '');
    if (!phone) return { ok: false, error: `${label}: 올바른 전화번호가 아닙니다.` };
    if (senders.some((sender) => sender.phone === phone)) return { ok: false, error: `${label}: 이미 등록된 번호입니다.` };
    const givenId = typeof item.id === 'string' ? item.id.trim() : '';
    const id = ID_PATTERN.test(givenId) ? givenId : newId();
    if (senders.some((sender) => sender.id === id)) return { ok: false, error: '번호 목록이 올바르지 않습니다. 다시 열어 주세요.' };
    senders.push({ id, label, phone });
  }
  return { ok: true, senders };
}

// The vendor's saved number when it is still on the list; null means the default number.
export function resolveSmsSender(senderId: string | undefined, senders: SmsSender[]): SmsSender | null {
  const id = String(senderId || '').trim();
  return (id && senders.find((sender) => sender.id === id)) || null;
}

// What the screens get for each 담당자: the name and the number masked (the full number stays on the server).
export type MaskedSmsSender = { id: string; label: string; masked: string };
export const maskSmsSender = (sender: SmsSender): MaskedSmsSender => ({ id: sender.id, label: sender.label, masked: maskPhone(sender.phone) });

// Choices for the 협력업체 form: the default first, then each 담당자.
export function smsSenderOptions(senders: MaskedSmsSender[], defaultMasked: string): SmsSenderOption[] {
  return [
    { value: '', label: defaultMasked ? `기본 번호 (${defaultMasked})` : '기본 번호' },
    ...senders.map((sender) => ({ value: sender.id, label: `${sender.label} (${sender.masked})` })),
  ];
}
