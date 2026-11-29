import type { DriveAccount, DriveColor, DriveFolder, MediaFile } from '../types/media';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';

interface DriveAboutResponse {
  user?: {
    displayName?: string;
    emailAddress?: string;
    photoLink?: string;
  };
  storageQuota?: {
    limit?: string;
    usage?: string;
  };
}

interface RawDriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  thumbnailLink?: string;
  modifiedTime?: string;
  parents?: string[];
  videoMediaMetadata?: {
    width?: number;
    height?: number;
    durationMillis?: string;
  };
}

interface DriveFilesListResponse {
  nextPageToken?: string;
  files?: RawDriveFile[];
}

const DEFAULT_COLORS: DriveColor[] = ['blue', 'emerald', 'amber', 'violet', 'rose', 'slate'];

export function pickDriveColor(index: number): DriveColor {
  return DEFAULT_COLORS[index % DEFAULT_COLORS.length];
}

export async function fetchDriveAccountProfile(
  accessToken: string,
  existing?: Partial<DriveAccount>,
  colorIndex = 0
): Promise<DriveAccount> {
  const res = await fetch(
    `${DRIVE_API_BASE}/about?fields=user(displayName,emailAddress,photoLink),storageQuota(limit,usage)`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (
      res.status === 403 &&
      /has not been used in project|is disabled|accessNotConfigured/i.test(errText)
    ) {
      throw new Error(
        'Google Drive API is not enabled in your Google Cloud project (gen-lang-client-0454069377). Enable "Google Drive API" in Google Cloud Console → APIs & Services → Library.'
      );
    }
    if (res.status === 403 && /insufficient|scope/i.test(errText)) {
      throw new Error(
        'Google Drive access permission was not granted. Please sign in again and allow Google Drive access.'
      );
    }
    throw new Error(`Google Drive profile error (${res.status}): ${errText || res.statusText}`);
  }

  const data = (await res.json()) as DriveAboutResponse;
  const email = (data.user?.emailAddress || existing?.email || '').toLowerCase();
  if (!email) {
    throw new Error('Google Drive did not return an account email.');
  }

  const displayName = data.user?.displayName || existing?.displayName || email.split('@')[0];
  const defaultLabel = existing?.label || displayName.split(' ')[0] || 'My Drive';

  return {
    id: email,
    email,
    displayName,
    photoUrl: data.user?.photoLink || existing?.photoUrl,
    label: defaultLabel,
    color: existing?.color || pickDriveColor(colorIndex),
    quotaUsedBytes: data.storageQuota?.usage ? Number(data.storageQuota.usage) : undefined,
    quotaLimitBytes: data.storageQuota?.limit ? Number(data.storageQuota.limit) : undefined,
    lastSyncedAt: Date.now(),
  };
}

export async function fetchDriveMediaAndFolders(
  accountId: string,
  accessToken: string
): Promise<{ files: MediaFile[]; folders: DriveFolder[] }> {
  // 1. Fetch folders to resolve clean folder category names
  const foldersMap = new Map<string, string>();
  const folders: DriveFolder[] = [];

  const folderParams = new URLSearchParams({
    q: "mimeType = 'application/vnd.google-apps.folder' and trashed = false",
    fields: 'files(id, name)',
    pageSize: '200',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });

  const folderRes = await fetch(`${DRIVE_API_BASE}/files?${folderParams.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (folderRes.ok) {
    const folderData = (await folderRes.json()) as DriveFilesListResponse;
    for (const f of folderData.files || []) {
      foldersMap.set(f.id, f.name);
      folders.push({ id: f.id, accountId, name: f.name });
    }
  }

  // 2. Fetch video & audio files (paginated up to 3 pages = 600 files per drive)
  const collected: MediaFile[] = [];
  let pageToken: string | undefined;
  let pageCount = 0;

  do {
    const params = new URLSearchParams({
      q: "(mimeType contains 'video/' or mimeType contains 'audio/') and trashed = false",
      fields:
        'nextPageToken, files(id, name, mimeType, size, thumbnailLink, modifiedTime, parents, videoMediaMetadata(width, height, durationMillis))',
      orderBy: 'modifiedTime desc',
      pageSize: '200',
      includeItemsFromAllDrives: 'true',
      supportsAllDrives: 'true',
    });

    if (pageToken) {
      params.set('pageToken', pageToken);
    }

    const res = await fetch(`${DRIVE_API_BASE}/files?${params.toString()}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!res.ok) {
      if (res.status === 401) {
        throw new Error('TOKEN_EXPIRED');
      }
      throw new Error(`Drive sync failed (${res.status})`);
    }

    const data = (await res.json()) as DriveFilesListResponse;
    for (const raw of data.files || []) {
      const isVideo = raw.mimeType.startsWith('video/');
      const parentIds = raw.parents || [];
      const resolvedFolder =
        parentIds.map((pid) => foldersMap.get(pid)).find(Boolean) || 'My Drive';

      collected.push({
        id: raw.id,
        accountId,
        name: raw.name,
        mimeType: raw.mimeType,
        kind: isVideo ? 'video' : 'audio',
        sizeBytes: raw.size ? Number(raw.size) : 0,
        modifiedTime: raw.modifiedTime || new Date().toISOString(),
        thumbnailLink: raw.thumbnailLink,
        durationMillis: raw.videoMediaMetadata?.durationMillis
          ? Number(raw.videoMediaMetadata.durationMillis)
          : undefined,
        width: raw.videoMediaMetadata?.width,
        height: raw.videoMediaMetadata?.height,
        parentFolderIds: parentIds,
        folderName: resolvedFolder,
      });
    }

    pageToken = data.nextPageToken;
    pageCount += 1;
  } while (pageToken && pageCount < 3);

  return { files: collected, folders };
}

export async function streamDriveMediaBlob(
  fileId: string,
  accessToken: string,
  signal: AbortSignal,
  onProgress?: (percent: number) => void
): Promise<string> {
  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    signal,
  });

  if (!res.ok) {
    if (res.status === 401) {
      throw new Error('TOKEN_EXPIRED');
    }
    throw new Error(`Unable to stream media file (${res.status})`);
  }

  const contentLength = Number(res.headers.get('Content-Length') || 0);
  if (!res.body || !contentLength) {
    const blob = await res.blob();
    onProgress?.(100);
    return URL.createObjectURL(blob);
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.length;
      const pct = Math.min(99, Math.round((received / contentLength) * 100));
      onProgress?.(pct);
    }
  }

  const totalBlob = new Blob(chunks as BlobPart[], {
    type: res.headers.get('Content-Type') || 'application/octet-stream',
  });
  onProgress?.(100);
  return URL.createObjectURL(totalBlob);
}

export function getDriveCloudPreviewUrl(fileId: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;
}
