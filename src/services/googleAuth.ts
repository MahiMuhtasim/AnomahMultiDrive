import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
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
const REDIRECT_OAUTH_SCOPES = 'openid email profile https://www.googleapis.com/auth/drive.readonly';

const STORAGE_KEYS = {
  STATE: 'anomah_oauth_state',
  MODE: 'anomah_oauth_mode',
  APK_AUTH: 'anomah_apk_auth_pending',
} as const;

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

export type AuthFlowMode = 'primary' | 'link';

export const PWA_LIVE_URL = 'https://mahimuhtasim.github.io/AnomahMultiDrive/';
export const APK_CALLBACK_SCHEME = 'anomahdrive://auth';

interface CapacitorPluginListenerHandle {
  remove: () => Promise<void>;
}

interface CapacitorRuntime {
  isNativePlatform?: () => boolean;
  Plugins?: {
    Browser?: {
      open: (options: { url: string; toolbarColor?: string }) => Promise<void>;
      close?: () => Promise<void>;
    };
    App?: {
      addListener: (
        eventName: 'appUrlOpen',
        listenerFunc: (data: { url: string }) => void
      ) => Promise<CapacitorPluginListenerHandle> | CapacitorPluginListenerHandle;
    };
  };
}

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: CapacitorRuntime }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function shouldPreferRedirectAuth(): boolean {
  if (typeof window === 'undefined') return false;
  if (isCapacitorNative() || isEmbeddedIframe()) return false;
  const nav = window.navigator;
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (nav as Navigator & { standalone?: boolean }).standalone === true;
  const isMobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent || '');
  return isStandalone || isMobileUa;
}

export function getOAuthRedirectUri(): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  if (url.pathname === '/AnomahMultiDrive') {
    url.pathname = '/AnomahMultiDrive/';
  }
  return url.toString();
}

function generateOAuthState(mode: AuthFlowMode, apkAuth: boolean): string {
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  const nonce = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${apkAuth ? 'apk' : 'web'}.${mode}.${nonce}`;
}

export function startGoogleOAuthRedirect(options?: {
  mode?: AuthFlowMode;
  loginHint?: string;
  apkAuth?: boolean;
}) {
  const mode: AuthFlowMode = options?.mode ?? 'primary';
  const apkAuth = Boolean(options?.apkAuth);
  const state = generateOAuthState(mode, apkAuth);

  try {
    sessionStorage.setItem(STORAGE_KEYS.STATE, state);
    sessionStorage.setItem(STORAGE_KEYS.MODE, mode);
    sessionStorage.setItem(STORAGE_KEYS.APK_AUTH, apkAuth ? '1' : '0');
  } catch {
    // Ignore storage restriction if private browsing blocks sessionStorage
  }

  const params = new URLSearchParams({
    client_id: firebaseConfig.oAuthClientId,
    redirect_uri: getOAuthRedirectUri(),
    response_type: 'token',
    scope: REDIRECT_OAUTH_SCOPES,
    include_granted_scopes: 'true',
    prompt: options?.loginHint ? 'consent' : 'select_account',
    state,
  });

  if (options?.loginHint) {
    params.set('login_hint', options.loginHint);
  }

  window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
}

export async function completeGoogleAccessTokenSignIn(
  accessToken: string,
  mode: AuthFlowMode = 'primary'
): Promise<GoogleLinkResult> {
  if (mode === 'link' && auth.currentUser) {
    return {
      user: auth.currentUser,
      accessToken,
      email: '',
    };
  }

  isSigningIn = true;
  try {
    activePrimaryToken = accessToken;
    const credential = GoogleAuthProvider.credential(null, accessToken);
    const result = await signInWithCredential(auth, credential);
    const email = (result.user.email || '').toLowerCase();
    if (email) {
      accountTokenMap.set(email, accessToken);
    }
    return {
      user: result.user,
      accessToken,
      email,
    };
  } catch (err) {
    activePrimaryToken = null;
    throw formatFirebaseAuthError(err, 'Google Sign-In failed.');
  } finally {
    isSigningIn = false;
  }
}

export type PendingRedirectOutcome =
  | { type: 'none' }
  | { type: 'redirecting' }
  | { type: 'apk-handoff'; returnUrl: string }
  | { type: 'authenticated'; result: GoogleLinkResult; mode: AuthFlowMode }
  | { type: 'error'; message: string };

function formatOAuthError(errorCode: string, errorDescription?: string | null): string {
  if (errorCode === 'access_denied') {
    return 'Google Sign-In was cancelled or permission was denied.';
  }
  if (errorCode === 'redirect_uri_mismatch') {
    return `Add "${getOAuthRedirectUri()}" to Authorized redirect URIs in Google Cloud Console → Clients.`;
  }
  return errorDescription || `Google Sign-In failed (${errorCode}).`;
}

export async function consumePendingOAuthRedirect(): Promise<PendingRedirectOutcome> {
  if (typeof window === 'undefined') return { type: 'none' };

  const searchParams = new URLSearchParams(window.location.search);
  const hashRaw = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashParams = new URLSearchParams(hashRaw);

  const hasHashResult = hashParams.has('access_token') || hashParams.has('error');

  // Step 1: APK opened Chrome Custom Tabs with ?apk_auth=1 -> start Google OAuth immediately
  if (!hasHashResult && searchParams.get('apk_auth') === '1') {
    const modeParam: AuthFlowMode = searchParams.get('mode') === 'link' ? 'link' : 'primary';
    const loginHint = searchParams.get('login_hint') || undefined;
    window.history.replaceState(null, '', getOAuthRedirectUri());
    startGoogleOAuthRedirect({ mode: modeParam, loginHint, apkAuth: true });
    return { type: 'redirecting' };
  }

  // Step 2: Handle OAuth 2.0 implicit redirect return (#access_token=... or #error=...)
  if (hasHashResult) {
    const accessToken = hashParams.get('access_token');
    const returnedState = hashParams.get('state');
    const returnedScope = hashParams.get('scope') || '';
    const oauthError = hashParams.get('error');
    const oauthErrorDesc = hashParams.get('error_description');

    let expectedState: string | null = null;
    const stateParts = (returnedState || '').split('.');
    let isApkAuth = stateParts[0] === 'apk';
    let mode: AuthFlowMode = stateParts[1] === 'link' ? 'link' : 'primary';

    try {
      expectedState = sessionStorage.getItem(STORAGE_KEYS.STATE);
      if (sessionStorage.getItem(STORAGE_KEYS.MODE) === 'link') mode = 'link';
      if (sessionStorage.getItem(STORAGE_KEYS.APK_AUTH) === '1') isApkAuth = true;
      sessionStorage.removeItem(STORAGE_KEYS.STATE);
      sessionStorage.removeItem(STORAGE_KEYS.MODE);
      sessionStorage.removeItem(STORAGE_KEYS.APK_AUTH);
    } catch {
      // Ignore storage access errors
    }

    // Always scrub access token from browser address bar immediately
    window.history.replaceState(null, '', getOAuthRedirectUri());

    if (expectedState && returnedState !== expectedState) {
      const msg = 'Sign-in verification state mismatch. Please try signing in again.';
      if (isApkAuth) {
        const returnUrl = `${APK_CALLBACK_SCHEME}#error=${encodeURIComponent(msg)}`;
        window.location.href = returnUrl;
        return { type: 'apk-handoff', returnUrl };
      }
      return { type: 'error', message: msg };
    }

    if (oauthError) {
      const msg = formatOAuthError(oauthError, oauthErrorDesc);
      if (isApkAuth) {
        const returnUrl = `${APK_CALLBACK_SCHEME}#error=${encodeURIComponent(msg)}`;
        window.location.href = returnUrl;
        return { type: 'apk-handoff', returnUrl };
      }
      return { type: 'error', message: msg };
    }

    if (accessToken) {
      if (returnedScope && !returnedScope.includes('drive')) {
        const msg =
          'Google Drive access permission was not granted. Please try again and check the Google Drive permission box.';
        if (isApkAuth) {
          const returnUrl = `${APK_CALLBACK_SCHEME}#error=${encodeURIComponent(msg)}`;
          window.location.href = returnUrl;
          return { type: 'apk-handoff', returnUrl };
        }
        return { type: 'error', message: msg };
      }

      if (isApkAuth) {
        const returnUrl = `${APK_CALLBACK_SCHEME}#access_token=${encodeURIComponent(accessToken)}&mode=${encodeURIComponent(mode)}`;
        window.location.href = returnUrl;
        return { type: 'apk-handoff', returnUrl };
      }

      try {
        const result = await completeGoogleAccessTokenSignIn(accessToken, mode);
        return { type: 'authenticated', result, mode };
      } catch (err) {
        return {
          type: 'error',
          message: err instanceof Error ? err.message : 'Google Sign-In failed.',
        };
      }
    }
  }

  // Step 3: Fallback check for Firebase Auth redirect result if any
  try {
    const firebaseRedirect = await getRedirectResult(auth);
    if (firebaseRedirect) {
      const credential = GoogleAuthProvider.credentialFromResult(firebaseRedirect);
      if (credential?.accessToken) {
        const email = (firebaseRedirect.user.email || '').toLowerCase();
        activePrimaryToken = credential.accessToken;
        if (email) {
          accountTokenMap.set(email, credential.accessToken);
        }
        return {
          type: 'authenticated',
          result: {
            user: firebaseRedirect.user,
            accessToken: credential.accessToken,
            email,
          },
          mode: 'primary',
        };
      }
    }
  } catch (err) {
    return {
      type: 'error',
      message: formatFirebaseAuthError(err, 'Google Sign-In redirect failed.').message,
    };
  }

  return { type: 'none' };
}

export async function openInAppAuthBrowser(
  mode: AuthFlowMode = 'primary',
  loginHint?: string
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: CapacitorRuntime }).Capacitor;
  const browser = cap?.Plugins?.Browser;
  if (!browser?.open) return false;

  const url = new URL(PWA_LIVE_URL);
  url.searchParams.set('apk_auth', '1');
  url.searchParams.set('mode', mode);
  if (loginHint) {
    url.searchParams.set('login_hint', loginHint);
  }

  await browser.open({
    url: url.toString(),
    toolbarColor: '#111315',
  });
  return true;
}

export async function closeInAppAuthBrowser(): Promise<void> {
  if (typeof window === 'undefined') return;
  const cap = (window as unknown as { Capacitor?: CapacitorRuntime }).Capacitor;
  try {
    await cap?.Plugins?.Browser?.close?.();
  } catch {
    // Browser may already be closed
  }
}

export function listenForApkAuthCallback(
  onCallback: (payload: { accessToken?: string; mode: AuthFlowMode; error?: string }) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const cap = (window as unknown as { Capacitor?: CapacitorRuntime }).Capacitor;
  const appPlugin = cap?.Plugins?.App;
  if (!appPlugin?.addListener) return () => {};

  let handle: CapacitorPluginListenerHandle | null = null;
  let cancelled = false;

  const listenerResult = appPlugin.addListener('appUrlOpen', ({ url }) => {
    if (!url || !url.startsWith(APK_CALLBACK_SCHEME)) return;
    void closeInAppAuthBrowser();

    const hashIdx = url.indexOf('#');
    const fragment = hashIdx >= 0 ? url.slice(hashIdx + 1) : '';
    const params = new URLSearchParams(fragment);
    const accessToken = params.get('access_token') || undefined;
    const mode: AuthFlowMode = params.get('mode') === 'link' ? 'link' : 'primary';
    const error = params.get('error') || undefined;

    onCallback({ accessToken, mode, error });
  });

  if (listenerResult && typeof (listenerResult as Promise<CapacitorPluginListenerHandle>).then === 'function') {
    void (listenerResult as Promise<CapacitorPluginListenerHandle>).then((resolved) => {
      if (cancelled) {
        void resolved.remove();
      } else {
        handle = resolved;
      }
    });
  } else {
    handle = listenerResult as CapacitorPluginListenerHandle;
  }

  return () => {
    cancelled = true;
    if (handle) {
      void handle.remove();
    }
  };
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
      return new Error('Sign-in popup was blocked by your browser. Please use redirect sign-in below.');
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return new Error(
        'Popup sign-in closed before finishing. On mobile browsers, please use redirect sign-in below.'
      );
    }
    if (code === 'auth/network-request-failed') {
      return new Error('Network error during Google Sign-In. Check your internet connection.');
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
