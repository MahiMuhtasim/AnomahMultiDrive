import type {
  AppSettings,
  DriveAccount,
  MediaCategory,
  PlaybackProgress,
} from '../types/media';

const KEYS = {
  ACCOUNTS: 'anomah_drive_accounts_v1',
  CATEGORIES: 'anomah_categories_v1',
  FILE_CATEGORY_MAP: 'anomah_file_category_map_v1',
  FOLDER_CATEGORY_MAP: 'anomah_folder_category_map_v1',
  FAVORITES: 'anomah_favorites_v1',
  PROGRESS: 'anomah_playback_progress_v1',
  SETTINGS: 'anomah_settings_v1',
} as const;

export const DEFAULT_CATEGORIES: MediaCategory[] = [
  { id: 'cat_movies', name: 'Movies & Clips', color: 'blue' },
  { id: 'cat_music', name: 'Music & Audio', color: 'emerald' },
  { id: 'cat_study', name: 'Study & Courses', color: 'amber' },
  { id: 'cat_personal', name: 'Personal', color: 'violet' },
];

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  defaultView: 'grid',
  defaultPlaybackRate: 1,
  autoPlayNext: true,
  rememberProgress: true,
  showStorageMeters: true,
};

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadSavedAccounts(): DriveAccount[] {
  return safeParse<DriveAccount[]>(localStorage.getItem(KEYS.ACCOUNTS), []);
}

export function saveAccounts(accounts: DriveAccount[]) {
  localStorage.setItem(KEYS.ACCOUNTS, JSON.stringify(accounts));
}

export function loadCategories(): MediaCategory[] {
  const stored = safeParse<MediaCategory[] | null>(localStorage.getItem(KEYS.CATEGORIES), null);
  return stored ?? DEFAULT_CATEGORIES;
}

export function saveCategories(categories: MediaCategory[]) {
  localStorage.setItem(KEYS.CATEGORIES, JSON.stringify(categories));
}

export function loadFileCategoryMap(): Record<string, string> {
  return safeParse<Record<string, string>>(localStorage.getItem(KEYS.FILE_CATEGORY_MAP), {});
}

export function saveFileCategoryMap(map: Record<string, string>) {
  localStorage.setItem(KEYS.FILE_CATEGORY_MAP, JSON.stringify(map));
}

export function loadFolderCategoryMap(): Record<string, string> {
  return safeParse<Record<string, string>>(localStorage.getItem(KEYS.FOLDER_CATEGORY_MAP), {});
}

export function saveFolderCategoryMap(map: Record<string, string>) {
  localStorage.setItem(KEYS.FOLDER_CATEGORY_MAP, JSON.stringify(map));
}

export function loadFavorites(): string[] {
  return safeParse<string[]>(localStorage.getItem(KEYS.FAVORITES), []);
}

export function saveFavorites(ids: string[]) {
  localStorage.setItem(KEYS.FAVORITES, JSON.stringify(ids));
}

export function loadProgressMap(): Record<string, PlaybackProgress> {
  return safeParse<Record<string, PlaybackProgress>>(localStorage.getItem(KEYS.PROGRESS), {});
}

export function saveProgressMap(map: Record<string, PlaybackProgress>) {
  localStorage.setItem(KEYS.PROGRESS, JSON.stringify(map));
}

export function loadSettings(): AppSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...safeParse<Partial<AppSettings>>(localStorage.getItem(KEYS.SETTINGS), {}),
  };
}

export function saveSettings(settings: AppSettings) {
  localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
}

export function clearLocalLibraryCache() {
  localStorage.removeItem(KEYS.FILE_CATEGORY_MAP);
  localStorage.removeItem(KEYS.FOLDER_CATEGORY_MAP);
  localStorage.removeItem(KEYS.FAVORITES);
  localStorage.removeItem(KEYS.PROGRESS);
}

export function clearAllSessionDeviceData() {
  localStorage.removeItem(KEYS.ACCOUNTS);
  clearLocalLibraryCache();
}
