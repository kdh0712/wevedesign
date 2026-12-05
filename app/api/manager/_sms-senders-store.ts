import { normalizeSenderPhone, type SmsSender } from '../../lib/sms-senders';
import { canUseFirestoreOnServer, getFirestoreDocument, saveFirestoreDocument } from './firestore';

// 문자 보내는 담당자 list: Firestore managerSettings/smsSenders, server service account only, edited by the 총괄 관리자.
const SETTINGS_COLLECTION = 'managerSettings';
const SETTINGS_ID = 'smsSenders';

export const isSmsSenderStoreReady = () => canUseFirestoreOnServer();

export async function readSmsSenders(): Promise<SmsSender[]> {
  if (!isSmsSenderStoreReady()) return [];
  const record = await getFirestoreDocument<{ senders?: unknown }>(SETTINGS_COLLECTION, SETTINGS_ID);
  if (!record || !Array.isArray(record.senders)) return [];
  return record.senders.flatMap((item) => {
    const entry = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const id = typeof entry.id === 'string' ? entry.id : '';
    const label = typeof entry.label === 'string' ? entry.label : '';
    const phone = normalizeSenderPhone(typeof entry.phone === 'string' ? entry.phone : '');
    return id && label && phone ? [{ id, label, phone }] : [];
  });
}

export async function saveSmsSenders(senders: SmsSender[], updatedBy: string) {
  await saveFirestoreDocument(SETTINGS_COLLECTION, { senders, updatedAt: new Date().toISOString(), updatedBy }, undefined, SETTINGS_ID);
}
