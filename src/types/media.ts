export type MediaKind = 'video' | 'audio';

export type DriveColor = 'blue' | 'emerald' | 'amber' | 'violet' | 'rose' | 'slate';

export interface DriveAccount {
  id: string; // emailAddress lowercase
  email: string;
  displayName: string;
  photoUrl?: string;
  label: string;
  color: DriveColor;
  quotaUsedBytes?: number;
  quotaLimitBytes?: number;
  lastSyncedAt?: number;
}

export interface MediaFile {
  id: string;
  accountId: string;
  name: string;
  mimeType: string;
  kind: MediaKind;
  sizeBytes: number;
  modifiedTime: string;
  thumbnailLink?: string;
  durationMillis?: number;
  width?: number;
  height?: number;
  parentFolderIds: string[];
  folderName: string;
}

export interface DriveFolder {
  id: string;
  accountId: string;
  name: string;
}

export interface MediaCategory {
  id: string;
  name: string;
  color: DriveColor;
}

export interface PlaybackProgress {
  fileId: string;
  accountId: string;
  positionSeconds: number;
  durationSeconds: number;
  updatedAt: number;
}

export type ThemeMode = 'light' | 'dark' | 'system';
export type ViewMode = 'grid' | 'list';

export interface AppSettings {
  theme: ThemeMode;
  defaultView: ViewMode;
  defaultPlaybackRate: number;
  autoPlayNext: boolean;
  rememberProgress: boolean;
  showStorageMeters: boolean;
}
