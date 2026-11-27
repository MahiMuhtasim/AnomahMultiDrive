import React, { useState } from 'react';
import { Film, Heart, Music, Play, Tag } from 'lucide-react';
import type { DriveAccount, MediaCategory, MediaFile, PlaybackProgress, ViewMode } from '../types/media';
import { formatBytes, formatDurationMs, formatRelativeDate, isSafeHttpsUrl } from '../utils/format';

interface MediaCardProps {
  file: MediaFile;
  account?: DriveAccount;
  category?: MediaCategory;
  progress?: PlaybackProgress;
  isFavorite: boolean;
  isActivePlaying?: boolean;
  viewMode: ViewMode;
  onPlay: (file: MediaFile) => void;
  onToggleFavorite: (fileId: string) => void;
  onAssignCategory: (file: MediaFile) => void;
}

export const MediaCard: React.FC<MediaCardProps> = ({
  file,
  account,
  category,
  progress,
  isFavorite,
  isActivePlaying = false,
  viewMode,
  onPlay,
  onToggleFavorite,
  onAssignCategory,
}) => {
  const [imgError, setImgError] = useState(false);

  const durationText = formatDurationMs(file.durationMillis);
  const sizeText = formatBytes(file.sizeBytes);
  const dateText = formatRelativeDate(file.modifiedTime);
  const progressRatio =
    progress && progress.durationSeconds > 0
      ? Math.min(100, Math.round((progress.positionSeconds / progress.durationSeconds) * 100))
      : 0;

  const accountLabel = account?.label || account?.email.split('@')[0] || 'Drive';
  const categoryLabel = category?.name || file.folderName;

  if (viewMode === 'list') {
    return (
      <div
        className={`group flex items-center justify-between gap-3 rounded-xl border p-2.5 sm:p-3 transition-colors ${
          isActivePlaying
            ? 'border-blue-600/50 bg-blue-50/50 dark:border-blue-500/40 dark:bg-blue-950/20'
            : 'border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#181B1F] hover:border-zinc-300 dark:hover:border-zinc-700'
        }`}
      >
        <button
          type="button"
          onClick={() => onPlay(file)}
          className="flex min-w-0 flex-1 items-center gap-3.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 rounded-lg"
        >
          <div className="relative h-14 w-20 sm:h-16 sm:w-24 shrink-0 overflow-hidden rounded-lg bg-zinc-100 dark:bg-zinc-800">
            {file.kind === 'video' && isSafeHttpsUrl(file.thumbnailLink) && !imgError ? (
              <img
                src={file.thumbnailLink}
                alt={file.name}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-zinc-100 to-zinc-200 dark:from-zinc-800 dark:to-zinc-900">
                {file.kind === 'video' ? (
                  <Film className="h-5 w-5 text-zinc-500 dark:text-zinc-400" />
                ) : (
                  <Music className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                )}
              </div>
            )}
            {progressRatio > 2 && (
              <div className="absolute bottom-0 inset-x-0 h-1 bg-black/30">
                <div className="h-full bg-blue-600" style={{ width: `${progressRatio}%` }} />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
              {file.name}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="truncate max-w-[120px] font-medium text-zinc-700 dark:text-zinc-300">
                {accountLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate max-w-[120px]">{categoryLabel}</span>
              {durationText && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">{durationText}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{sizeText}</span>
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onAssignCategory(file)}
            title="Set category"
            aria-label={`Categorize ${file.name}`}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 transition-colors"
          >
            <Tag className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onToggleFavorite(file.id)}
            title={isFavorite ? 'Remove favorite' : 'Add to favorites'}
            aria-label={isFavorite ? `Unfavorite ${file.name}` : `Favorite ${file.name}`}
            className={`flex h-10 w-10 items-center justify-center rounded-lg transition-colors ${
              isFavorite
                ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                : 'text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            <Heart className={`h-4 w-4 ${isFavorite ? 'fill-current' : ''}`} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <article
      className={`group flex flex-col overflow-hidden rounded-2xl border transition-colors ${
        isActivePlaying
          ? 'border-blue-600/60 bg-blue-50/30 dark:border-blue-500/50 dark:bg-blue-950/15'
          : 'border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#181B1F] hover:border-zinc-300 dark:hover:border-zinc-700'
      }`}
    >
      <button
        type="button"
        onClick={() => onPlay(file)}
        className="relative aspect-video w-full overflow-hidden bg-zinc-100 dark:bg-zinc-900 text-left focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        {file.kind === 'video' && isSafeHttpsUrl(file.thumbnailLink) && !imgError ? (
          <img
            src={file.thumbnailLink}
            alt={file.name}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-zinc-100 via-zinc-50 to-zinc-200 dark:from-zinc-900 dark:via-[#181B1F] dark:to-zinc-800">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/80 dark:bg-zinc-800/90 shadow-xs">
              {file.kind === 'video' ? (
                <Film className="h-5 w-5 text-zinc-600 dark:text-zinc-300" />
              ) : (
                <Music className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              )}
            </div>
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              {file.kind === 'video' ? 'Video' : 'Audio Track'}
            </span>
          </div>
        )}

        {/* Measured scrim for legible duration overlay */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />

        <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-xs text-white">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>{file.kind === 'video' ? 'Play' : 'Listen'}</span>
          </span>
          {durationText && <span className="font-mono-tabular font-medium">{durationText}</span>}
        </div>

        {progressRatio > 2 && (
          <div className="absolute bottom-0 inset-x-0 h-1 bg-white/25">
            <div className="h-full bg-blue-500" style={{ width: `${progressRatio}%` }} />
          </div>
        )}
      </button>

      <div className="flex flex-1 flex-col justify-between p-3.5">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => onPlay(file)}
            className="min-w-0 flex-1 text-left"
          >
            <h3 className="line-clamp-2 text-sm font-medium leading-snug text-zinc-900 dark:text-zinc-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
              {file.name}
            </h3>
          </button>

          <div className="flex items-center shrink-0 -mr-1.5 -mt-1">
            <button
              type="button"
              onClick={() => onAssignCategory(file)}
              title="Set category"
              aria-label={`Categorize ${file.name}`}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 transition-colors"
            >
              <Tag className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onToggleFavorite(file.id)}
              title={isFavorite ? 'Remove favorite' : 'Add to favorites'}
              aria-label={isFavorite ? `Unfavorite ${file.name}` : `Favorite ${file.name}`}
              className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                isFavorite
                  ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                  : 'text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              <Heart className={`h-4 w-4 ${isFavorite ? 'fill-current' : ''}`} />
            </button>
          </div>
        </div>

        {/* Zero-pill clean unboxed metadata */}
        <div className="mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
          <span className="truncate max-w-[110px] font-medium text-zinc-700 dark:text-zinc-300">
            {accountLabel}
          </span>
          <span aria-hidden="true">·</span>
          <span className="truncate max-w-[110px]">{categoryLabel}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">{sizeText}</span>
          {dateText && (
            <>
              <span aria-hidden="true">·</span>
              <span>{dateText}</span>
            </>
          )}
        </div>
      </div>
    </article>
  );
};
