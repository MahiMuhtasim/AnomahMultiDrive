import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { AppSettings, DriveAccount, DriveColor, MediaCategory } from '../types/media';
import { auth, db } from './googleAuth';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

const VALID_COLORS: readonly DriveColor[] = [
  'blue',
  'emerald',
  'amber',
  'violet',
  'rose',
  'slate',
];

const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const knownCloudCategoryIds = new Set<string>();

function sanitizeColor(color: string | undefined): DriveColor {
  if (color && (VALID_COLORS as readonly string[]).includes(color)) {
    return color as DriveColor;
  }
  return 'blue';
}

export function sanitizeFirestoreId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  if (cleaned.length >= 1 && ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}_${Date.now()}`.slice(0, 128);
}

export function toSafeAccountKey(email: string): string {
  const normalized = email.trim().toLowerCase();
  const bytes = new TextEncoder().encode(normalized);
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  const base64Url = btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  if (base64Url.length >= 1 && base64Url.length <= 128 && ID_REGEX.test(base64Url)) {
    return base64Url;
  }

  let hash = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
  }
  return `${base64Url.slice(0, 118)}_${hash.toString(16)}`.slice(0, 128);
}

function clampPlaybackRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1;
  return Math.min(3.0, Math.max(0.5, rate));
}

function sanitizeFavorites(ids: string[]): string[] {
  return ids
    .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    .map((id) => id.trim().slice(0, 128))
    .slice(0, 200);
}

export interface CloudPreferencesPayload {
  settings: AppSettings;
  favoriteIds: string[];
}

export function subscribeUserPreferences(
  uid: string,
  onData: (data: CloudPreferencesPayload | null, fromCache: boolean) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const path = `users/${uid}/preferences/main`;
  const ref = doc(db, 'users', uid, 'preferences', 'main');
  return onSnapshot(
    ref,
    (snapshot) => {
      const fromCache = snapshot.metadata.fromCache;
      if (!snapshot.exists()) {
        onData(null, fromCache);
        return;
      }
      const d = snapshot.data();
      onData(
        {
          settings: {
            theme:
              d.theme === 'light' || d.theme === 'dark' || d.theme === 'system'
                ? d.theme
                : 'system',
            defaultView: d.defaultView === 'list' ? 'list' : 'grid',
            defaultPlaybackRate: clampPlaybackRate(Number(d.defaultPlaybackRate ?? 1)),
            autoPlayNext: Boolean(d.autoPlayNext ?? true),
            rememberProgress: Boolean(d.rememberProgress ?? true),
            showStorageMeters: Boolean(d.showStorageMeters ?? true),
          },
          favoriteIds: Array.isArray(d.favoriteIds) ? sanitizeFavorites(d.favoriteIds) : [],
        },
        fromCache
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError?.(wrapped);
      }
    }
  );
}

export function subscribeUserCategories(
  uid: string,
  onData: (categories: MediaCategory[], fromCache: boolean) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const path = `users/${uid}/categories`;
  const q = query(collection(db, 'users', uid, 'categories'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const fromCache = snapshot.metadata.fromCache;
      const list: MediaCategory[] = snapshot.docs.map((docSnap) => {
        knownCloudCategoryIds.add(`${uid}:${docSnap.id}`);
        const d = docSnap.data();
        return {
          id: docSnap.id,
          name: typeof d.name === 'string' ? d.name : 'Category',
          color: sanitizeColor(d.color),
        };
      });
      onData(list, fromCache);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped);
      }
    }
  );
}

export function subscribeLinkedDrives(
  uid: string,
  onData: (accounts: DriveAccount[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const path = `users/${uid}/driveAccounts`;
  const q = query(collection(db, 'users', uid, 'driveAccounts'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: DriveAccount[] = snapshot.docs
        .map((docSnap) => {
          const d = docSnap.data();
          const email = typeof d.email === 'string' ? d.email.trim().toLowerCase() : '';
          if (!email) return null;
          return {
            id: email,
            email,
            displayName: typeof d.displayName === 'string' ? d.displayName : email,
            label: typeof d.label === 'string' ? d.label : 'Drive',
            color: sanitizeColor(d.color),
          } satisfies DriveAccount;
        })
        .filter((acc): acc is DriveAccount => acc !== null);
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped);
      }
    }
  );
}

export async function saveUserPreferencesToCloud(
  uid: string,
  settings: AppSettings,
  favoriteIds: string[]
): Promise<void> {
  const path = `users/${uid}/preferences/main`;
  const ref = doc(db, 'users', uid, 'preferences', 'main');
  try {
    await setDoc(ref, {
      ownerId: uid.slice(0, 128),
      theme: settings.theme,
      defaultView: settings.defaultView,
      defaultPlaybackRate: clampPlaybackRate(settings.defaultPlaybackRate),
      autoPlayNext: Boolean(settings.autoPlayNext),
      rememberProgress: Boolean(settings.rememberProgress),
      showStorageMeters: Boolean(settings.showStorageMeters),
      favoriteIds: sanitizeFavorites(favoriteIds),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveUserCategoryToCloud(
  uid: string,
  category: MediaCategory
): Promise<void> {
  const safeId = sanitizeFirestoreId(category.id, 'cat');
  const safeName = category.name.trim().slice(0, 64) || 'Category';
  const safeColor = sanitizeColor(category.color);
  const path = `users/${uid}/categories/${safeId}`;
  const ref = doc(db, 'users', uid, 'categories', safeId);
  const cacheKey = `${uid}:${safeId}`;

  try {
    if (knownCloudCategoryIds.has(cacheKey)) {
      await updateDoc(ref, {
        name: safeName,
        color: safeColor,
        updatedAt: serverTimestamp(),
      });
    } else {
      knownCloudCategoryIds.add(cacheKey);
      await setDoc(ref, {
        ownerId: uid.slice(0, 128),
        name: safeName,
        color: safeColor,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteUserCategoryFromCloud(
  uid: string,
  categoryId: string
): Promise<void> {
  const safeId = sanitizeFirestoreId(categoryId, 'cat');
  const path = `users/${uid}/categories/${safeId}`;
  knownCloudCategoryIds.delete(`${uid}:${safeId}`);
  try {
    await deleteDoc(doc(db, 'users', uid, 'categories', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveLinkedDriveToCloud(
  uid: string,
  account: DriveAccount
): Promise<void> {
  const email = account.email.trim().toLowerCase().slice(0, 160);
  if (email.length < 3) return;
  const accountKey = toSafeAccountKey(email);
  const safeDisplayName = (account.displayName || email).trim().slice(0, 120) || email.slice(0, 120);
  const safeLabel = (account.label || 'Drive').trim().slice(0, 64) || 'Drive';
  const safeColor = sanitizeColor(account.color);

  const path = `users/${uid}/driveAccounts/${accountKey}`;
  const ref = doc(db, 'users', uid, 'driveAccounts', accountKey);

  try {
    await setDoc(ref, {
      ownerId: uid.slice(0, 128),
      email,
      displayName: safeDisplayName,
      label: safeLabel,
      color: safeColor,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteLinkedDriveFromCloud(uid: string, email: string): Promise<void> {
  const normalized = email.trim().toLowerCase().slice(0, 160);
  if (normalized.length < 3) return;
  const accountKey = toSafeAccountKey(normalized);
  const path = `users/${uid}/driveAccounts/${accountKey}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'driveAccounts', accountKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
