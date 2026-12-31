// The real progress photo store: the Firebase Storage bucket, reached with the Firebase service account the server already
// uses for Firestore. Server only (the route and the customer page import it); the rules live in _progress-photos.ts.
import { Storage, type Bucket } from '@google-cloud/storage';
import { createProgressPhotoStore, progressPhotoStorageConfig } from './_progress-photos';
import { firebaseServiceAccount, firestoreProjectId } from './firestore';

const storageConfig = () =>
  progressPhotoStorageConfig({ account: firebaseServiceAccount(), projectId: firestoreProjectId(), env: process.env });

// "Configured": a service account and a bucket name. Whether the account may use the bucket shows only on the first
// upload (a 403 answers PHOTO_STORE_PERMISSION_MESSAGE).
export const isProgressPhotoStoreConfigured = () => storageConfig() !== null;

// One client per server instance, made on first use.
let bucketCache: Bucket | null = null;

function progressPhotoBucket(): Bucket {
  if (bucketCache) return bucketCache;
  const config = storageConfig();
  if (!config) throw new Error('Firebase Storage is not configured (service account or bucket name missing).');
  const storage = new Storage({ projectId: config.projectId || undefined, credentials: config.credentials });
  bucketCache = storage.bucket(config.bucketName);
  return bucketCache;
}

const store = createProgressPhotoStore({ bucket: progressPhotoBucket });

export const uploadProgressPhoto = store.upload;
export const signProgressPhotoUrls = store.sign;
export const signProgressUpdatePhotos = store.signUpdates;
export const deleteProgressPhotos = store.remove;

// 현장 영수증함 photos: the same bucket, under receipts/.
const receiptStore = createProgressPhotoStore({ bucket: progressPhotoBucket, folder: 'receipts' });

export const uploadReceiptPhoto = receiptStore.upload;
export const signReceiptPhotos = receiptStore.sign;
export const deleteReceiptPhotos = receiptStore.remove;

// 현장 대화방 photos: the same bucket, under chat/.
const chatStore = createProgressPhotoStore({ bucket: progressPhotoBucket, folder: 'chat' });

export const uploadChatPhoto = chatStore.upload;
export const signChatPhotos = chatStore.sign;
export const deleteChatPhotos = chatStore.remove;

// 홈페이지 공사 안내문 photos: the same bucket, under homepage/. Visitors get them redrawn (api/live-sites/photo), never a URL.
const liveSiteStore = createProgressPhotoStore({ bucket: progressPhotoBucket, folder: 'homepage' });

export const uploadLiveSitePhoto = liveSiteStore.upload;
export const signLiveSitePhotos = liveSiteStore.sign;
export const deleteLiveSitePhotos = liveSiteStore.remove;

// 현장 도면 그림 (api/manager/site-plans): the same bucket, under plans/. Staff only.
const planStore = createProgressPhotoStore({ bucket: progressPhotoBucket, folder: 'plans' });

export const uploadPlanPhoto = planStore.upload;
export const signPlanPhotos = planStore.sign;
export const deletePlanPhotos = planStore.remove;
