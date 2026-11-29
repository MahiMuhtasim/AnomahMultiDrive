import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  Film,
  FolderKanban,
  HardDrive,
  Heart,
  LayoutGrid,
  List,
  Loader2,
  Music,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  AppSettings,
  DriveAccount,
  DriveFolder,
  MediaCategory,
  MediaFile,
  PlaybackProgress,
  ViewMode,
} from './types/media';
import {
  auth,
  completeGoogleAccessTokenSignIn,
  consumePendingOAuthRedirect,
  getInMemoryAccountToken,
  initAuth,
  isCapacitorNative,
  isEmbeddedIframe,
  linkGoogleDriveAccount,
  listenForApkAuthCallback,
  openInAppAuthBrowser,
  removeInMemoryAccountToken,
  setInMemoryAccountToken,
  shouldPreferRedirectAuth,
  signInWithGooglePrimary,
  signOutAll,
  startGoogleOAuthRedirect,
} from './services/googleAuth';
import {
  fetchDriveAccountProfile,
  fetchDriveMediaAndFolders,
} from './services/driveApi';
import {
  deleteLinkedDriveFromCloud,
  deleteUserCategoryFromCloud,
  saveLinkedDriveToCloud,
  saveUserCategoryToCloud,
  saveUserPreferencesToCloud,
  subscribeLinkedDrives,
  subscribeUserCategories,
  subscribeUserPreferences,
} from './services/firestoreSync';
import {
  clearAllSessionDeviceData,
  clearLocalLibraryCache,
  DEFAULT_CATEGORIES,
  loadCategories,
  loadFavorites,
  loadFileCategoryMap,
  loadFolderCategoryMap,
  loadProgressMap,
  loadSavedAccounts,
  loadSettings,
  saveAccounts,
  saveCategories,
  saveFavorites,
  saveFileCategoryMap,
  saveFolderCategoryMap,
  saveProgressMap,
  saveSettings,
} from './services/storage';
import { TopBar, type AppTab } from './components/TopBar';
import { BottomNav } from './components/BottomNav';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { MediaCard } from './components/MediaCard';
import { VideoPlayerModal } from './components/VideoPlayerModal';
import { AudioMiniPlayer } from './components/AudioMiniPlayer';
import { DrivesView } from './components/DrivesView';
import { CategoriesModal } from './components/CategoriesModal';
import { SettingsView } from './components/SettingsView';

type MediaTypeFilter = 'all' | 'video' | 'audio' | 'favorites';
type SortOrder = 'newest' | 'name' | 'size';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [accounts, setAccounts] = useState<DriveAccount[]>(() => loadSavedAccounts());
  const [mediaFiles, setMediaFiles] = useState<MediaFile[]>([]);
  const [, setFolders] = useState<DriveFolder[]>([]);
  const [categories, setCategories] = useState<MediaCategory[]>(() => loadCategories());
  const [fileCategoryMap, setFileCategoryMap] = useState<Record<string, string>>(() =>
    loadFileCategoryMap()
  );
  const [folderCategoryMap, setFolderCategoryMap] = useState<Record<string, string>>(() =>
    loadFolderCategoryMap()
  );
  const [favorites, setFavorites] = useState<string[]>(() => loadFavorites());
  const [progressMap, setProgressMap] = useState<Record<string, PlaybackProgress>>(() =>
    loadProgressMap()
  );
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const isFirebaseUserActive = Boolean(firebaseUser);
  const [isSyncing, setIsSyncing] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [apkReturnUrl, setApkReturnUrl] = useState<string | null>(null);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const favoritesRef = useRef(favorites);
  favoritesRef.current = favorites;
  const categoriesRef = useRef(categories);
  categoriesRef.current = categories;
  const seededUidRef = useRef<string | null>(null);

  // Library filtering & search
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<MediaTypeFilter>('all');
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [viewMode, setViewMode] = useState<ViewMode>(() => loadSettings().defaultView);

  // Modals & Players
  const [activeVideo, setActiveVideo] = useState<MediaFile | null>(null);
  const [activeAudio, setActiveAudio] = useState<MediaFile | null>(null);
  const [audioShuffle, setAudioShuffle] = useState(false);
  const [audioRepeat, setAudioRepeat] = useState(false);
  const [categoryModalTarget, setCategoryModalTarget] = useState<{
    open: boolean;
    file: MediaFile | null;
  }>({ open: false, file: null });

  // Apply Light / Dark theme cleanly on <html>
  useEffect(() => {
    const root = document.documentElement;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const shouldBeDark =
        settings.theme === 'dark' || (settings.theme === 'system' && mediaQuery.matches);
      root.classList.toggle('dark', shouldBeDark);
      const themeMeta = document.getElementById('theme-color-meta');
      if (themeMeta) {
        themeMeta.setAttribute('content', shouldBeDark ? '#111315' : '#FAFAFA');
      }
    };

    applyTheme();
    mediaQuery.addEventListener('change', applyTheme);
    return () => mediaQuery.removeEventListener('change', applyTheme);
  }, [settings.theme]);

  // Listen to Firebase auth state
  useEffect(() => {
    return initAuth(
      (user) => {
        setFirebaseUser(user);
      },
      () => {
        setFirebaseUser(null);
        seededUidRef.current = null;
      }
    );
  }, []);

  // Subscribe to Firestore user collections once authenticated & email-verified
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    const uid = firebaseUser.uid;

    const handleSyncError = (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Cloud sync permission error.';
      try {
        const parsed = JSON.parse(msg) as { error?: string };
        setAuthError(parsed.error || msg);
      } catch {
        setAuthError(msg);
      }
    };

    const unsubPrefs = subscribeUserPreferences(
      uid,
      (cloudPrefs, fromCache) => {
        if (!cloudPrefs) {
          if (!fromCache && seededUidRef.current !== uid) {
            seededUidRef.current = uid;
            void saveUserPreferencesToCloud(
              uid,
              settingsRef.current,
              favoritesRef.current
            ).catch(handleSyncError);
          }
          return;
        }
        setSettings(cloudPrefs.settings);
        saveSettings(cloudPrefs.settings);
        setViewMode(cloudPrefs.settings.defaultView);
        setFavorites(cloudPrefs.favoriteIds);
        saveFavorites(cloudPrefs.favoriteIds);
      },
      handleSyncError
    );

    let seededCats = false;
    const unsubCats = subscribeUserCategories(
      uid,
      (cloudCats, fromCache) => {
        if (cloudCats.length === 0) {
          if (!fromCache && !seededCats) {
            seededCats = true;
            const initialCats =
              categoriesRef.current.length > 0 ? categoriesRef.current : DEFAULT_CATEGORIES;
            for (const cat of initialCats) {
              void saveUserCategoryToCloud(uid, cat).catch(handleSyncError);
            }
          }
          return;
        }
        seededCats = true;
        setCategories(cloudCats);
        saveCategories(cloudCats);
      },
      handleSyncError
    );

    const unsubDrives = subscribeLinkedDrives(
      uid,
      (cloudDrives) => {
        if (cloudDrives.length === 0) return;
        setAccounts((prev) => {
          const merged = new Map<string, DriveAccount>();
          for (const local of prev) {
            merged.set(local.id, local);
          }
          for (const cloud of cloudDrives) {
            const existing = merged.get(cloud.id);
            merged.set(cloud.id, {
              ...(existing || {}),
              ...cloud,
            });
          }
          const next = Array.from(merged.values());
          saveAccounts(next);
          return next;
        });
      },
      handleSyncError
    );

    return () => {
      unsubPrefs();
      unsubCats();
      unsubDrives();
    };
  }, [firebaseUser]);

  const syncSingleDrive = useCallback(
    async (accountId: string, accessToken: string, currentAccounts?: DriveAccount[]) => {
      const list = currentAccounts || accounts;
      const existing = accountId ? list.find((a) => a.id === accountId) : undefined;
      const profile = await fetchDriveAccountProfile(
        accessToken,
        existing,
        list.length
      );
      setInMemoryAccountToken(profile.id, accessToken);
      const { files, folders: driveFolders } = await fetchDriveMediaAndFolders(
        profile.id,
        accessToken
      );

      setAccounts((prev) => {
        const exists = prev.some((a) => a.id === profile.id);
        const next = exists
          ? prev.map((a) => (a.id === profile.id ? { ...a, ...profile } : a))
          : [...prev, profile];
        saveAccounts(next);
        return next;
      });

      const currentUser = auth.currentUser;
      if (currentUser?.uid && currentUser.emailVerified) {
        void saveLinkedDriveToCloud(currentUser.uid, profile).catch((err) => {
          console.error('Could not sync drive metadata:', err);
        });
      }

      setMediaFiles((prev) => [
        ...prev.filter((f) => f.accountId !== profile.id),
        ...files,
      ]);
      setFolders((prev) => [
        ...prev.filter((fld) => fld.accountId !== profile.id),
        ...driveFolders,
      ]);
    },
    [accounts]
  );

  const syncSingleDriveRef = useRef(syncSingleDrive);
  syncSingleDriveRef.current = syncSingleDrive;

  // Complete OAuth redirect callbacks (mobile browser / PWA) and APK deep-link callbacks
  useEffect(() => {
    let active = true;

    const processRedirect = async () => {
      setIsSyncing(true);
      try {
        const outcome = await consumePendingOAuthRedirect();
        if (!active) return;

        if (outcome.type === 'apk-handoff') {
          setApkReturnUrl(outcome.returnUrl);
          return;
        }
        if (outcome.type === 'error') {
          setAuthError(outcome.message);
          return;
        }
        if (outcome.type === 'authenticated') {
          setFirebaseUser(outcome.result.user);
          await syncSingleDriveRef.current(
            outcome.result.email,
            outcome.result.accessToken
          );
        }
      } catch (err) {
        if (active) {
          setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
        }
      } finally {
        if (active) {
          setIsSyncing(false);
        }
      }
    };

    void processRedirect();

    const unsubApk = listenForApkAuthCallback(async ({ accessToken, mode, error }) => {
      if (!active) return;
      if (error) {
        setAuthError(error);
        return;
      }
      if (!accessToken) return;

      setAuthError(null);
      setIsSyncing(true);
      try {
        const res = await completeGoogleAccessTokenSignIn(accessToken, mode);
        if (!active) return;
        setFirebaseUser(res.user);
        await syncSingleDriveRef.current(res.email, res.accessToken);
      } catch (err) {
        if (active) {
          setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
        }
      } finally {
        if (active) {
          setIsSyncing(false);
        }
      }
    });

    return () => {
      active = false;
      unsubApk();
    };
  }, []);

  const handlePrimarySignIn = async (forceMethod?: 'popup' | 'redirect') => {
    setAuthError(null);
    if (isCapacitorNative()) {
      const opened = await openInAppAuthBrowser('primary');
      if (!opened) {
        setAuthError(
          'In-app browser plugin is missing in this APK build. Please rebuild and install the latest APK.'
        );
      }
      return;
    }
    if (
      forceMethod === 'redirect' ||
      (forceMethod !== 'popup' && shouldPreferRedirectAuth())
    ) {
      startGoogleOAuthRedirect({ mode: 'primary' });
      return;
    }
    setIsSyncing(true);
    try {
      const res = await signInWithGooglePrimary();
      setFirebaseUser(res.user);
      await syncSingleDrive(res.email, res.accessToken);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleAddDrive = async (forceMethod?: 'popup' | 'redirect') => {
    setAuthError(null);
    const mode = accounts.length === 0 ? 'primary' : 'link';
    if (isCapacitorNative()) {
      const opened = await openInAppAuthBrowser(mode);
      if (!opened) {
        setAuthError(
          'In-app browser plugin is missing in this APK build. Please rebuild and install the latest APK.'
        );
      }
      return;
    }
    if (
      forceMethod === 'redirect' ||
      (forceMethod !== 'popup' && shouldPreferRedirectAuth())
    ) {
      startGoogleOAuthRedirect({ mode });
      return;
    }
    setIsSyncing(true);
    try {
      const res = await linkGoogleDriveAccount();
      setFirebaseUser(res.user);
      await syncSingleDrive(res.email, res.accessToken);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not link Google Drive.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleReconnectDrive = async (email: string) => {
    setAuthError(null);
    if (isCapacitorNative()) {
      const opened = await openInAppAuthBrowser('link', email);
      if (!opened) {
        setAuthError(
          'In-app browser plugin is missing in this APK build. Please rebuild and install the latest APK.'
        );
      }
      return;
    }
    if (shouldPreferRedirectAuth()) {
      startGoogleOAuthRedirect({ mode: 'link', loginHint: email });
      return;
    }
    setIsSyncing(true);
    try {
      const res = await linkGoogleDriveAccount(email);
      await syncSingleDrive(res.email, res.accessToken);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not reconnect Drive.');
      throw err;
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSyncDrive = async (email: string) => {
    const token = getInMemoryAccountToken(email);
    if (!token) {
      await handleReconnectDrive(email);
      return;
    }
    setIsSyncing(true);
    setAuthError(null);
    try {
      await syncSingleDrive(email, token);
    } catch (err) {
      if (err instanceof Error && err.message === 'TOKEN_EXPIRED') {
        removeInMemoryAccountToken(email);
        await handleReconnectDrive(email);
      } else {
        setAuthError(err instanceof Error ? err.message : 'Sync failed.');
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const handleRefreshAllDrives = async () => {
    setIsSyncing(true);
    setAuthError(null);
    try {
      for (const acc of accounts) {
        const token = getInMemoryAccountToken(acc.id);
        if (token) {
          await syncSingleDrive(acc.id, token, accounts);
        }
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Some drives could not sync.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleUpdateAccount = (email: string, patch: Partial<DriveAccount>) => {
    setAccounts((prev) => {
      const next = prev.map((a) => (a.id === email ? { ...a, ...patch } : a));
      saveAccounts(next);
      const updated = next.find((a) => a.id === email);
      if (updated && firebaseUser?.uid && firebaseUser.emailVerified) {
        void saveLinkedDriveToCloud(firebaseUser.uid, updated).catch((err) => {
          console.error('Could not update drive label:', err);
        });
      }
      return next;
    });
  };

  const handleDisconnectDrive = (email: string) => {
    removeInMemoryAccountToken(email);
    setAccounts((prev) => {
      const next = prev.filter((a) => a.id !== email);
      saveAccounts(next);
      return next;
    });
    if (firebaseUser?.uid && firebaseUser.emailVerified) {
      void deleteLinkedDriveFromCloud(firebaseUser.uid, email).catch((err) => {
        console.error('Could not remove drive from cloud:', err);
      });
    }
    setMediaFiles((prev) => prev.filter((f) => f.accountId !== email));
    setFolders((prev) => prev.filter((fld) => fld.accountId !== email));
    if (accountFilter === email) setAccountFilter('all');
  };

  const handleSignOutAll = async () => {
    await signOutAll();
    clearAllSessionDeviceData();
    setAccounts([]);
    setFirebaseUser(null);
    seededUidRef.current = null;
    setMediaFiles([]);
    setFolders([]);
    setFileCategoryMap({});
    setFolderCategoryMap({});
    setFavorites([]);
    setProgressMap({});
    setAccountFilter('all');
    setActiveVideo(null);
    setActiveAudio(null);
    setActiveTab('home');
  };

  // Category resolution for any file (file override > folder override > undefined)
  const getFileCategoryId = useCallback(
    (file: MediaFile): string | undefined => {
      if (fileCategoryMap[file.id]) return fileCategoryMap[file.id];
      for (const pid of file.parentFolderIds) {
        const key = `${file.accountId}:${pid}`;
        if (folderCategoryMap[key]) return folderCategoryMap[key];
      }
      return undefined;
    },
    [fileCategoryMap, folderCategoryMap]
  );

  const categoryById = useMemo(() => {
    const map = new Map<string, MediaCategory>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const accountById = useMemo(() => {
    const map = new Map<string, DriveAccount>();
    for (const a of accounts) map.set(a.id, a);
    return map;
  }, [accounts]);

  const handleAddCategory = (name: string) => {
    const newCat: MediaCategory = {
      id: `cat_${Date.now()}`,
      name,
      color: 'blue',
    };
    setCategories((prev) => {
      const next = [...prev, newCat];
      saveCategories(next);
      return next;
    });
    if (firebaseUser?.uid && firebaseUser.emailVerified) {
      void saveUserCategoryToCloud(firebaseUser.uid, newCat).catch((err) => {
        console.error('Could not save category to cloud:', err);
      });
    }
  };

  const handleDeleteCategory = (categoryId: string) => {
    setCategories((prev) => {
      const next = prev.filter((c) => c.id !== categoryId);
      saveCategories(next);
      return next;
    });
    if (firebaseUser?.uid && firebaseUser.emailVerified) {
      void deleteUserCategoryFromCloud(firebaseUser.uid, categoryId).catch((err) => {
        console.error('Could not delete category from cloud:', err);
      });
    }
    if (categoryFilter === categoryId) setCategoryFilter('all');
  };

  const handleAssignFileCategory = (fileId: string, categoryId: string | null) => {
    setFileCategoryMap((prev) => {
      const next = { ...prev };
      if (categoryId) next[fileId] = categoryId;
      else delete next[fileId];
      saveFileCategoryMap(next);
      return next;
    });
  };

  const handleAssignFolderCategory = (
    accountId: string,
    folderId: string,
    categoryId: string | null
  ) => {
    const key = `${accountId}:${folderId}`;
    setFolderCategoryMap((prev) => {
      const next = { ...prev };
      if (categoryId) next[key] = categoryId;
      else delete next[key];
      saveFolderCategoryMap(next);
      return next;
    });
  };

  const handleToggleFavorite = (fileId: string) => {
    setFavorites((prev) => {
      const exists = prev.includes(fileId);
      const next = exists ? prev.filter((id) => id !== fileId) : [...prev, fileId];
      saveFavorites(next);
      if (firebaseUser?.uid && firebaseUser.emailVerified) {
        void saveUserPreferencesToCloud(firebaseUser.uid, settingsRef.current, next).catch(
          (err) => {
            console.error('Could not save favorites to cloud:', err);
          }
        );
      }
      return next;
    });
  };

  const handleSaveProgress = useCallback(
    (fileId: string, accountId: string, positionSeconds: number, durationSeconds: number) => {
      setProgressMap((prev) => {
        const next = {
          ...prev,
          [fileId]: {
            fileId,
            accountId,
            positionSeconds,
            durationSeconds,
            updatedAt: Date.now(),
          },
        };
        saveProgressMap(next);
        return next;
      });
    },
    []
  );

  const handleUpdateSettings = (patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      if (patch.defaultView) setViewMode(patch.defaultView);
      if (firebaseUser?.uid && firebaseUser.emailVerified) {
        void saveUserPreferencesToCloud(firebaseUser.uid, next, favoritesRef.current).catch(
          (err) => {
            console.error('Could not save settings to cloud:', err);
          }
        );
      }
      return next;
    });
  };

  const handleClearCache = () => {
    clearLocalLibraryCache();
    setFileCategoryMap({});
    setFolderCategoryMap({});
    setFavorites([]);
    setProgressMap({});
    if (firebaseUser?.uid && firebaseUser.emailVerified) {
      void saveUserPreferencesToCloud(firebaseUser.uid, settingsRef.current, []).catch((err) => {
        console.error('Could not clear cloud favorites:', err);
      });
    }
  };

  // Discovered Drive folder names for quick category filtering
  const discoveredFolderNames = useMemo(() => {
    const set = new Set<string>();
    for (const f of mediaFiles) {
      if (f.folderName && f.folderName !== 'My Drive') {
        set.add(f.folderName);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [mediaFiles]);

  // Filtered & sorted media list
  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = mediaFiles.filter((file) => {
      if (typeFilter === 'video' && file.kind !== 'video') return false;
      if (typeFilter === 'audio' && file.kind !== 'audio') return false;
      if (typeFilter === 'favorites' && !favorites.includes(file.id)) return false;
      if (accountFilter !== 'all' && file.accountId !== accountFilter) return false;

      if (categoryFilter !== 'all') {
        if (categoryFilter.startsWith('folder:')) {
          const targetFolder = categoryFilter.replace('folder:', '');
          if (file.folderName !== targetFolder) return false;
        } else {
          if (getFileCategoryId(file) !== categoryFilter) return false;
        }
      }

      if (q) {
        const matchesName = file.name.toLowerCase().includes(q);
        const matchesFolder = file.folderName.toLowerCase().includes(q);
        const catId = getFileCategoryId(file);
        const matchesCat = catId ? categoryById.get(catId)?.name.toLowerCase().includes(q) : false;
        if (!matchesName && !matchesFolder && !matchesCat) return false;
      }

      return true;
    });

    return [...list].sort((a, b) => {
      if (sortOrder === 'name') return a.name.localeCompare(b.name);
      if (sortOrder === 'size') return b.sizeBytes - a.sizeBytes;
      return Date.parse(b.modifiedTime) - Date.parse(a.modifiedTime);
    });
  }, [
    mediaFiles,
    searchQuery,
    typeFilter,
    accountFilter,
    categoryFilter,
    favorites,
    sortOrder,
    getFileCategoryId,
    categoryById,
  ]);

  // Separate queues for video & audio playback navigation
  const videoQueue = useMemo(
    () => filteredFiles.filter((f) => f.kind === 'video'),
    [filteredFiles]
  );
  const audioQueue = useMemo(
    () => filteredFiles.filter((f) => f.kind === 'audio'),
    [filteredFiles]
  );

  const handlePlayMedia = (file: MediaFile) => {
    if (file.kind === 'video') {
      setActiveVideo(file);
    } else {
      setActiveAudio(file);
    }
  };

  const stepQueue = (
    queue: MediaFile[],
    current: MediaFile | null,
    direction: 1 | -1,
    shuffle = false
  ): MediaFile | null => {
    if (!current || queue.length === 0) return null;
    if (shuffle && queue.length > 1) {
      const others = queue.filter((q) => q.id !== current.id);
      return others[Math.floor(Math.random() * others.length)] || null;
    }
    const idx = queue.findIndex((item) => item.id === current.id);
    if (idx === -1) return queue[0] || null;
    const nextIdx = idx + direction;
    if (nextIdx < 0 || nextIdx >= queue.length) return null;
    return queue[nextIdx];
  };

  const continueWatchingItems = useMemo(() => {
    return Object.values(progressMap)
      .filter((p) => p.positionSeconds > 3 && p.durationSeconds > 10)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((p) => mediaFiles.find((f) => f.id === p.fileId))
      .filter((f): f is MediaFile => !!f)
      .slice(0, 6);
  }, [progressMap, mediaFiles]);

  const pausedAccounts = useMemo(
    () => accounts.filter((acc) => !getInMemoryAccountToken(acc.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [accounts, isSyncing, isFirebaseUserActive]
  );

  const totalVideos = useMemo(
    () => mediaFiles.filter((f) => f.kind === 'video').length,
    [mediaFiles]
  );
  const totalAudio = useMemo(
    () => mediaFiles.filter((f) => f.kind === 'audio').length,
    [mediaFiles]
  );

  const showOnboarding = accounts.length === 0;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-[#111315] dark:bg-[#111315] dark:text-[#F4F5F7]">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onPrimaryAction={() =>
          void (accounts.length === 0 ? handlePrimarySignIn() : handleAddDrive())
        }
        isSignedIn={accounts.length > 0}
        isSyncing={isSyncing}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-safe">
        <div className="px-4 sm:px-6 pt-6 pb-main-safe">
        {apkReturnUrl && (
          <div className="mb-6 rounded-2xl border border-blue-200 dark:border-blue-900/60 bg-blue-50 dark:bg-blue-950/30 p-6 text-center">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Sign-in complete — returning to Anomah Multi Drive
            </h2>
            <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-300">
              If the app does not reopen automatically, tap the button below.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <a
                href={apkReturnUrl}
                className="inline-flex min-h-[44px] items-center rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
              >
                Open Anomah Multi Drive App
              </a>
              <button
                type="button"
                onClick={() => setApkReturnUrl(null)}
                className="text-xs font-medium text-zinc-500 underline"
              >
                Stay in Browser
              </button>
            </div>
          </div>
        )}

        {authError && (
          <div
            role="alert"
            className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-800 dark:text-rose-200"
          >
            <span>{authError}</span>
            <div className="flex items-center gap-3 shrink-0">
              {!isCapacitorNative() && !isEmbeddedIframe() && (
                <button
                  type="button"
                  onClick={() =>
                    void (accounts.length === 0
                      ? handlePrimarySignIn('redirect')
                      : handleAddDrive('redirect'))
                  }
                  className="text-xs font-semibold underline"
                >
                  Use redirect sign-in
                </button>
              )}
              <button
                type="button"
                onClick={() => setAuthError(null)}
                className="text-xs font-medium underline"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Onboarding Screen when no Drives are connected */}
        {showOnboarding && activeTab === 'home' ? (
          <div className="py-6 sm:py-12">
            <div className="mx-auto max-w-2xl text-center">
              <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-900 dark:text-white [text-wrap:balance]">
                All your Google Drive videos and audio, in one calm player.
              </h1>
              <p className="mt-4 text-base text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Sign in with Google and link as many Drive accounts as you need on one device.
                Your media appears organized by category with a built-in video and audio player.
              </p>

              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                <GoogleSignInButton
                  onClick={() => void handlePrimarySignIn()}
                  disabled={isSyncing}
                  label={isSyncing ? 'Connecting Google Drive...' : 'Sign in with Google'}
                />
                <PWAInstallButton variant="subtle" />
              </div>

              {!isCapacitorNative() && !isEmbeddedIframe() && (
                <div className="mt-3">
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() =>
                      void handlePrimarySignIn(
                        shouldPreferRedirectAuth() ? 'popup' : 'redirect'
                      )
                    }
                    className="text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 underline disabled:opacity-50"
                  >
                    {shouldPreferRedirectAuth()
                      ? 'Trouble redirecting? Try popup sign-in'
                      : 'Popup blocked? Use redirect sign-in'}
                  </button>
                </div>
              )}
            </div>

            <div className="mt-14 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#181B1F] p-6">
                <HardDrive className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <h2 className="mt-4 text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  Multiple Drives, One Hub
                </h2>
                <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Connect personal, movies, and study Google accounts together without switching
                  apps.
                </p>
              </div>

              <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#181B1F] p-6">
                <FolderKanban className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <h2 className="mt-4 text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  Organized by Category
                </h2>
                <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Browse automatically by video, audio, Drive folders, or your own custom
                  categories.
                </p>
              </div>

              <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#181B1F] p-6">
                <Film className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <h2 className="mt-4 text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  Stream &amp; Resume Anywhere
                </h2>
                <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Watch with speed controls and Picture-in-Picture, or listen via the floating
                  audio player.
                </p>
              </div>
            </div>
          </div>
        ) : activeTab === 'home' ? (
          <div className="space-y-8">
            {/* Paused accounts banner (after reload, tokens must be re-granted in memory) */}
            {pausedAccounts.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 px-4 py-3.5">
                <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-200">
                  Reconnect {pausedAccounts.map((a) => a.label).join(', ')} to load and stream
                  files for this session.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {pausedAccounts.map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => handleReconnectDrive(acc.id)}
                      disabled={isSyncing}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-60"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                      <span>Reconnect {acc.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Home Header & Quick Search */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                  Your Media Hub
                </h1>
                <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                  <span className="font-mono-tabular">{totalVideos}</span> videos ·{' '}
                  <span className="font-mono-tabular">{totalAudio}</span> audio across{' '}
                  <span className="font-mono-tabular">{accounts.length}</span> Drive
                  {accounts.length === 1 ? '' : 's'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      if (e.target.value.trim()) setActiveTab('library');
                    }}
                    placeholder="Search all drives..."
                    className="h-10 w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#181B1F] pl-9 pr-3 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleRefreshAllDrives}
                  disabled={isSyncing}
                  aria-label="Sync all connected drives"
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#181B1F] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                >
                  <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Categories Quick Strip */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Browse by Category
                </h2>
                <button
                  type="button"
                  onClick={() => setCategoryModalTarget({ open: true, file: null })}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Manage categories
                </button>
              </div>

              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => {
                    setTypeFilter('video');
                    setCategoryFilter('all');
                    setActiveTab('library');
                  }}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#181B1F] px-3.5 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-zinc-300 dark:hover:border-zinc-700 whitespace-nowrap shrink-0"
                >
                  <Film className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Videos ({totalVideos})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTypeFilter('audio');
                    setCategoryFilter('all');
                    setActiveTab('library');
                  }}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#181B1F] px-3.5 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-zinc-300 dark:hover:border-zinc-700 whitespace-nowrap shrink-0"
                >
                  <Music className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Audio ({totalAudio})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTypeFilter('favorites');
                    setCategoryFilter('all');
                    setActiveTab('library');
                  }}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#181B1F] px-3.5 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-zinc-300 dark:hover:border-zinc-700 whitespace-nowrap shrink-0"
                >
                  <Heart className="h-3.5 w-3.5 text-rose-500" />
                  <span>Favorites ({favorites.length})</span>
                </button>

                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setTypeFilter('all');
                      setCategoryFilter(cat.id);
                      setActiveTab('library');
                    }}
                    className="inline-flex min-h-[40px] items-center rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#181B1F] px-3.5 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-zinc-700 whitespace-nowrap shrink-0"
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Continue Watching / Listening */}
            {continueWatchingItems.length > 0 && (
              <div className="space-y-3">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Continue Watching &amp; Listening
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {continueWatchingItems.map((file) => {
                    const catId = getFileCategoryId(file);
                    return (
                      <MediaCard
                        key={file.id}
                        file={file}
                        account={accountById.get(file.accountId)}
                        category={catId ? categoryById.get(catId) : undefined}
                        progress={progressMap[file.id]}
                        isFavorite={favorites.includes(file.id)}
                        isActivePlaying={
                          activeVideo?.id === file.id || activeAudio?.id === file.id
                        }
                        viewMode="grid"
                        onPlay={handlePlayMedia}
                        onToggleFavorite={handleToggleFavorite}
                        onAssignCategory={(target) =>
                          setCategoryModalTarget({ open: true, file: target })
                        }
                      />
                    );
                  })}
                </div>
              </div>
            )}

            {/* Recent Media Across All Drives */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Recent Media
                </h2>
                {mediaFiles.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('library')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    <span>Open full library</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {isSyncing && mediaFiles.length === 0 ? (
                <div className="flex items-center justify-center rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#181B1F] py-16">
                  <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
                  <span className="ml-3 text-sm text-zinc-500 dark:text-zinc-400">
                    Loading your Google Drive media...
                  </span>
                </div>
              ) : mediaFiles.length === 0 ? (
                <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#181B1F] p-8 text-center">
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    No media files loaded yet. Reconnect or sync a Drive to see your videos and
                    audio here.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {mediaFiles.slice(0, 9).map((file) => {
                    const catId = getFileCategoryId(file);
                    return (
                      <MediaCard
                        key={file.id}
                        file={file}
                        account={accountById.get(file.accountId)}
                        category={catId ? categoryById.get(catId) : undefined}
                        progress={progressMap[file.id]}
                        isFavorite={favorites.includes(file.id)}
                        isActivePlaying={
                          activeVideo?.id === file.id || activeAudio?.id === file.id
                        }
                        viewMode="grid"
                        onPlay={handlePlayMedia}
                        onToggleFavorite={handleToggleFavorite}
                        onAssignCategory={(target) =>
                          setCategoryModalTarget({ open: true, file: target })
                        }
                      />
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : activeTab === 'library' ? (
          <section className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                  Media Library
                </h1>
                <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                  <span className="font-mono-tabular">{filteredFiles.length}</span> item
                  {filteredFiles.length === 1 ? '' : 's'} organized across your Drives
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCategoryModalTarget({ open: true, file: null })}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#181B1F] px-3.5 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>Categories</span>
                </button>
                <div className="flex rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#181B1F] p-0.5">
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    aria-label="Grid view"
                    className={`flex h-9 w-9 items-center justify-center rounded-lg ${
                      viewMode === 'grid'
                        ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-white'
                        : 'text-zinc-400'
                    }`}
                  >
                    <LayoutGrid className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    aria-label="List view"
                    className={`flex h-9 w-9 items-center justify-center rounded-lg ${
                      viewMode === 'list'
                        ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-white'
                        : 'text-zinc-400'
                    }`}
                  >
                    <List className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Search & Filters */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="relative md:col-span-5">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search videos, audio, folders..."
                  className="h-11 w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#181B1F] pl-9 pr-3 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-blue-600"
                />
              </div>

              <select
                value={accountFilter}
                onChange={(e) => setAccountFilter(e.target.value)}
                aria-label="Filter by Google Drive account"
                className="h-11 md:col-span-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#181B1F] px-3 text-sm text-zinc-800 dark:text-zinc-200"
              >
                <option value="all">All Drives ({accounts.length})</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.label} ({acc.email})
                  </option>
                ))}
              </select>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
                className="h-11 md:col-span-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#181B1F] px-3 text-sm text-zinc-800 dark:text-zinc-200"
              >
                <option value="all">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
                {discoveredFolderNames.length > 0 && (
                  <optgroup label="Drive Folders">
                    {discoveredFolderNames.map((fld) => (
                      <option key={fld} value={`folder:${fld}`}>
                        Folder: {fld}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>

              <select
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                aria-label="Sort media"
                className="h-11 md:col-span-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#181B1F] px-3 text-sm text-zinc-800 dark:text-zinc-200"
              >
                <option value="newest">Newest first</option>
                <option value="name">Name (A–Z)</option>
                <option value="size">Largest first</option>
              </select>
            </div>

            {/* Segmented Media Type Tabs */}
            <div className="inline-flex items-center gap-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 p-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'video', label: 'Videos' },
                  { id: 'audio', label: 'Audio' },
                  { id: 'favorites', label: 'Favorites' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTypeFilter(tab.id)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    typeFilter === tab.id
                      ? 'bg-white dark:bg-[#23272D] text-zinc-900 dark:text-white shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Media Results */}
            {filteredFiles.length === 0 ? (
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#181B1F] p-12 text-center">
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  No matching video or audio files found.
                </p>
                {(searchQuery || typeFilter !== 'all' || categoryFilter !== 'all' || accountFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setTypeFilter('all');
                      setCategoryFilter('all');
                      setAccountFilter('all');
                    }}
                    className="mt-3 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Clear all filters
                  </button>
                )}
              </div>
            ) : viewMode === 'list' ? (
              <div className="space-y-2.5">
                {filteredFiles.map((file) => {
                  const catId = getFileCategoryId(file);
                  return (
                    <MediaCard
                      key={file.id}
                      file={file}
                      account={accountById.get(file.accountId)}
                      category={catId ? categoryById.get(catId) : undefined}
                      progress={progressMap[file.id]}
                      isFavorite={favorites.includes(file.id)}
                      isActivePlaying={
                        activeVideo?.id === file.id || activeAudio?.id === file.id
                      }
                      viewMode="list"
                      onPlay={handlePlayMedia}
                      onToggleFavorite={handleToggleFavorite}
                      onAssignCategory={(target) =>
                        setCategoryModalTarget({ open: true, file: target })
                      }
                    />
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredFiles.map((file) => {
                  const catId = getFileCategoryId(file);
                  return (
                    <MediaCard
                      key={file.id}
                      file={file}
                      account={accountById.get(file.accountId)}
                      category={catId ? categoryById.get(catId) : undefined}
                      progress={progressMap[file.id]}
                      isFavorite={favorites.includes(file.id)}
                      isActivePlaying={
                        activeVideo?.id === file.id || activeAudio?.id === file.id
                      }
                      viewMode="grid"
                      onPlay={handlePlayMedia}
                      onToggleFavorite={handleToggleFavorite}
                      onAssignCategory={(target) =>
                        setCategoryModalTarget({ open: true, file: target })
                      }
                    />
                  );
                })}
              </div>
            )}
          </section>
        ) : activeTab === 'drives' ? (
          <DrivesView
            accounts={accounts}
            mediaFiles={mediaFiles}
            showStorageMeters={settings.showStorageMeters}
            isSyncing={isSyncing}
            onAddDrive={() =>
              void (accounts.length === 0 ? handlePrimarySignIn() : handleAddDrive())
            }
            onReconnectDrive={handleReconnectDrive}
            onSyncDrive={handleSyncDrive}
            onUpdateAccount={handleUpdateAccount}
            onDisconnectDrive={handleDisconnectDrive}
            onBrowseAccount={(email) => {
              setAccountFilter(email);
              setActiveTab('library');
            }}
          />
        ) : (
          <SettingsView
            settings={settings}
            accountsCount={accounts.length}
            categoriesCount={categories.length}
            isSyncing={isSyncing}
            isSignedIn={isFirebaseUserActive || accounts.length > 0}
            onUpdateSettings={handleUpdateSettings}
            onOpenCategories={() => setCategoryModalTarget({ open: true, file: null })}
            onOpenDrives={() => setActiveTab('drives')}
            onRefreshAll={handleRefreshAllDrives}
            onClearCache={handleClearCache}
            onSignOutAll={handleSignOutAll}
          />
        )}
        </div>
      </main>

      <footer className="border-t border-zinc-200/70 dark:border-zinc-800/70 px-safe py-5 pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))] md:pb-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
        Anomah Multi Drive · Build by Mahi Muhtasim
      </footer>

      <BottomNav activeTab={activeTab} onSelectTab={setActiveTab} />
      <OfflineIndicator />

      {activeVideo && (
        <VideoPlayerModal
          file={activeVideo}
          account={accountById.get(activeVideo.accountId)}
          category={
            getFileCategoryId(activeVideo)
              ? categoryById.get(getFileCategoryId(activeVideo)!)
              : undefined
          }
          initialProgress={progressMap[activeVideo.id]}
          defaultPlaybackRate={settings.defaultPlaybackRate}
          autoPlayNext={settings.autoPlayNext}
          rememberProgress={settings.rememberProgress}
          isFavorite={favorites.includes(activeVideo.id)}
          hasPrev={!!stepQueue(videoQueue, activeVideo, -1)}
          hasNext={!!stepQueue(videoQueue, activeVideo, 1)}
          onPrev={() => {
            const prev = stepQueue(videoQueue, activeVideo, -1);
            if (prev) setActiveVideo(prev);
          }}
          onNext={() => {
            const next = stepQueue(videoQueue, activeVideo, 1);
            if (next) setActiveVideo(next);
          }}
          onClose={() => setActiveVideo(null)}
          onReconnectAccount={handleReconnectDrive}
          onSaveProgress={handleSaveProgress}
          onToggleFavorite={handleToggleFavorite}
          onAssignCategory={(target) => setCategoryModalTarget({ open: true, file: target })}
        />
      )}

      {activeAudio && (
        <AudioMiniPlayer
          file={activeAudio}
          account={accountById.get(activeAudio.accountId)}
          initialProgress={progressMap[activeAudio.id]}
          defaultPlaybackRate={settings.defaultPlaybackRate}
          autoPlayNext={settings.autoPlayNext}
          rememberProgress={settings.rememberProgress}
          hasPrev={audioQueue.length > 1 || !!stepQueue(audioQueue, activeAudio, -1)}
          hasNext={audioQueue.length > 1 || !!stepQueue(audioQueue, activeAudio, 1)}
          shuffle={audioShuffle}
          repeat={audioRepeat}
          onToggleShuffle={() => setAudioShuffle((s) => !s)}
          onToggleRepeat={() => setAudioRepeat((r) => !r)}
          onPrev={() => {
            const prev = stepQueue(audioQueue, activeAudio, -1, audioShuffle);
            if (prev) setActiveAudio(prev);
          }}
          onNext={() => {
            const next = stepQueue(audioQueue, activeAudio, 1, audioShuffle);
            if (next) setActiveAudio(next);
          }}
          onClose={() => setActiveAudio(null)}
          onReconnectAccount={handleReconnectDrive}
          onSaveProgress={handleSaveProgress}
        />
      )}

      {categoryModalTarget.open && (
        <CategoriesModal
          categories={categories}
          targetFile={categoryModalTarget.file}
          currentCategoryId={
            categoryModalTarget.file ? getFileCategoryId(categoryModalTarget.file) : undefined
          }
          onClose={() => setCategoryModalTarget({ open: false, file: null })}
          onAddCategory={handleAddCategory}
          onDeleteCategory={handleDeleteCategory}
          onAssignFileCategory={handleAssignFileCategory}
          onAssignFolderCategory={handleAssignFolderCategory}
        />
      )}
    </div>
  );
}
