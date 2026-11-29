import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = ['https://www.googleapis.com/auth/drive.readonly'] as const;

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

function createFirestoreClient(): Firestore {
  try {
    return initializeFirestore(
      app,
      { experimentalForceLongPolling: true },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreClient();

let isSigningIn = false;

// Strictly in-memory token map keyed by normalized account email.
// Tokens are never persisted to localStorage or sessionStorage.
const accountTokenMap = new Map<string, string>();
let activePrimaryToken: string | null = null;

function createGoogleProvider(options?: { selectAccount?: boolean; loginHint?: string }) {
  const provider = new GoogleAuthProvider();
  for (const scope of SCOPES) {
    provider.addScope(scope);
  }
  const params: Record<string, string> = {};
  if (options?.selectAccount) {
    params.prompt = 'select_account';
  }
  if (options?.loginHint) {
    params.login_hint = options.loginHint;
  }
  if (Object.keys(params).length > 0) {
    provider.setCustomParameters(params);
  }
  return provider;
}

export function initAuth(
  onAuthUser: (user: User, hasAnyToken: boolean) => void,
  onSignedOut: () => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (user.email && activePrimaryToken && !accountTokenMap.has(user.email.toLowerCase())) {
        accountTokenMap.set(user.email.toLowerCase(), activePrimaryToken);
      }
      onAuthUser(user, accountTokenMap.size > 0 || !!activePrimaryToken);
    } else if (!isSigningIn) {
      accountTokenMap.clear();
      activePrimaryToken = null;
      onSignedOut();
    }
  });
}

export interface GoogleLinkResult {
  user: User;
  accessToken: string;
  email: string;
}

export const PWA_LIVE_URL = 'https://mahimuhtasim.github.io/AnomahMultiDrive/';

interface CapacitorRuntime {
  isNativePlatform?: () => boolean;
  Plugins?: {
    Browser?: {
      open: (options: { url: string; toolbarColor?: string }) => Promise<void>;
    };
  };
}

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: CapacitorRuntime }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export async function openInAppAuthBrowser(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: CapacitorRuntime }).Capacitor;
  const browser = cap?.Plugins?.Browser;
  if (!browser?.open) return false;
  await browser.open({
    url: PWA_LIVE_URL,
    toolbarColor: '#111315',
  });
  return true;
}

function formatFirebaseAuthError(err: unknown, fallback: string): Error {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code?: unknown }).code || '');
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
      return new Error(
        `Domain "${host}" is not authorized in Firebase Authentication. Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains.`
      );
    }
    if (code === 'auth/popup-blocked') {
      return new Error('Sign-in popup was blocked. Allow popups or open the app in Chrome.');
    }
    if (code === 'auth/popup-closed-by-user') {
      return new Error('Sign-in was cancelled before completion.');
    }
  }
  return err instanceof Error ? err : new Error(fallback);
}

export async function signInWithGooglePrimary(): Promise<GoogleLinkResult> {
  isSigningIn = true;
  try {
    const provider = createGoogleProvider({ selectAccount: true });
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Drive access permission. Please try again.');
    }

    const email = (result.user.email || '').toLowerCase();
    activePrimaryToken = credential.accessToken;
    if (email) {
      accountTokenMap.set(email, credential.accessToken);
    }

    return {
      user: result.user,
      accessToken: credential.accessToken,
      email,
    };
  } catch (err) {
    throw formatFirebaseAuthError(err, 'Google Sign-In failed.');
  } finally {
    isSigningIn = false;
  }
}

export async function linkGoogleDriveAccount(loginHint?: string): Promise<GoogleLinkResult> {
  isSigningIn = true;
  try {
    const provider = createGoogleProvider({
      selectAccount: !loginHint,
      loginHint,
    });
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain access token for this Google Drive account.');
    }

    const email = (result.user.email || '').toLowerCase();
    if (email) {
      accountTokenMap.set(email, credential.accessToken);
    }

    return {
      user: result.user,
      accessToken: credential.accessToken,
      email,
    };
  } catch (err) {
    throw formatFirebaseAuthError(err, 'Could not link Google Drive account.');
  } finally {
    isSigningIn = false;
  }
}

export function setInMemoryAccountToken(email: string, accessToken: string) {
  if (!email || !accessToken) return;
  accountTokenMap.set(email.toLowerCase(), accessToken);
}

export function getInMemoryAccountToken(email: string): string | null {
  return accountTokenMap.get(email.toLowerCase()) ?? null;
}

export function removeInMemoryAccountToken(email: string) {
  accountTokenMap.delete(email.toLowerCase());
}

export function getActiveTokenCount(): number {
  return accountTokenMap.size;
}

export async function signOutAll() {
  accountTokenMap.clear();
  activePrimaryToken = null;
  await auth.signOut();
}
