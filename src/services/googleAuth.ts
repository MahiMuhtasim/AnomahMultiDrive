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
