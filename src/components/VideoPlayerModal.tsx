import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Heart,
  Loader2,
  PictureInPicture2,
  RefreshCw,
  SkipBack,
  SkipForward,
  Tag,
  X,
} from 'lucide-react';
import type { DriveAccount, MediaCategory, MediaFile, PlaybackProgress } from '../types/media';
import { getDriveCloudPreviewUrl, streamDriveMediaBlob } from '../services/driveApi';
import { getInMemoryAccountToken } from '../services/googleAuth';
import { formatBytes } from '../utils/format';

interface VideoPlayerModalProps {
  file: MediaFile;
  account?: DriveAccount;
  category?: MediaCategory;
  initialProgress?: PlaybackProgress;
  defaultPlaybackRate: number;
  autoPlayNext: boolean;
  rememberProgress: boolean;
  isFavorite: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onReconnectAccount: (email: string) => Promise<void>;
  onSaveProgress: (fileId: string, accountId: string, pos: number, dur: number) => void;
  onToggleFavorite: (fileId: string) => void;
  onAssignCategory: (file: MediaFile) => void;
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  file,
  account,
  category,
  initialProgress,
  defaultPlaybackRate,
  autoPlayNext,
  rememberProgress,
  isFavorite,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onClose,
  onReconnectAccount,
  onSaveProgress,
  onToggleFavorite,
  onAssignCategory,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loadingPct, setLoadingPct] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [needsReconnect, setNeedsReconnect] = useState<boolean>(false);
  const [useCloudFrame, setUseCloudFrame] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<number>(defaultPlaybackRate);
  const [isReconnecting, setIsReconnecting] = useState<boolean>(false);

  const loadStream = async (controller: AbortController) => {
    setIsLoading(true);
    setError(null);
    setNeedsReconnect(false);
    setLoadingPct(0);

    const token = getInMemoryAccountToken(file.accountId);
    if (!token) {
      setIsLoading(false);
      setNeedsReconnect(true);
      return;
    }

    try {
      const url = await streamDriveMediaBlob(file.id, token, controller.signal, (pct) =>
        setLoadingPct(pct)
      );
      if (!controller.signal.aborted) {
        setBlobUrl(url);
        setIsLoading(false);
      } else {
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      const msg = err instanceof Error ? err.message : 'Unable to play video.';
      if (msg === 'TOKEN_EXPIRED') {
        setNeedsReconnect(true);
      } else {
        setError(msg);
      }
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (useCloudFrame) {
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    let createdUrl: string | null = null;

    loadStream(controller).then(() => {
      // blobUrl state cleanup handled below
    });

    return () => {
      controller.abort();
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id, file.accountId, useCloudFrame]);

  useEffect(() => {
    return () => {
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
      }
    };
  }, [blobUrl]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, blobUrl]);

  const handleLoadedMetadata = () => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.playbackRate = playbackRate;
    if (
      rememberProgress &&
      initialProgress &&
      initialProgress.positionSeconds > 3 &&
      initialProgress.positionSeconds < vid.duration - 5
    ) {
      vid.currentTime = initialProgress.positionSeconds;
    }
  };

  const handleTimeUpdate = () => {
    const vid = videoRef.current;
    if (!vid || !rememberProgress || !Number.isFinite(vid.duration)) return;
    if (Math.floor(vid.currentTime) % 4 === 0) {
      onSaveProgress(file.id, file.accountId, vid.currentTime, vid.duration);
    }
  };

  const handleEnded = () => {
    if (rememberProgress && videoRef.current && Number.isFinite(videoRef.current.duration)) {
      onSaveProgress(file.id, file.accountId, 0, videoRef.current.duration);
    }
    if (autoPlayNext && hasNext) {
      onNext();
    }
  };

  const handlePiP = async () => {
    const vid = videoRef.current;
    if (!vid || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await vid.requestPictureInPicture();
      }
    } catch {
      // Ignore browser PiP rejection
    }
  };

  const handleReconnect = async () => {
    setIsReconnecting(true);
    try {
      await onReconnectAccount(file.accountId);
      const controller = new AbortController();
      await loadStream(controller);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reconnect cancelled.');
    } finally {
      setIsReconnecting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white pt-safe pb-safe px-safe"
      role="dialog"
      aria-modal="true"
      aria-label={`Playing ${file.name}`}
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-4 px-4 sm:px-6 py-3 border-b border-white/10">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm sm:text-base font-medium text-white">{file.name}</h2>
          <p className="mt-0.5 truncate text-xs text-zinc-400">
            {account?.label || file.accountId} · {category?.name || file.folderName} ·{' '}
            <span className="font-mono-tabular">{formatBytes(file.sizeBytes)}</span>
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onAssignCategory(file)}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 transition-colors"
            title="Assign category"
            aria-label="Assign category"
          >
            <Tag className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onToggleFavorite(file.id)}
            className={`flex h-10 w-10 items-center justify-center rounded-lg hover:bg-white/10 transition-colors ${
              isFavorite ? 'text-rose-400' : 'text-zinc-300'
            }`}
            title={isFavorite ? 'Remove favorite' : 'Favorite'}
            aria-label="Toggle favorite"
          >
            <Heart className={`h-4 w-4 ${isFavorite ? 'fill-current' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 transition-colors"
            aria-label="Close player"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Main Viewport */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-2 sm:p-6">
        {useCloudFrame ? (
          <iframe
            src={getDriveCloudPreviewUrl(file.id)}
            title={file.name}
            allow="autoplay; fullscreen"
            className="h-full w-full max-w-5xl rounded-xl border border-white/10 bg-black"
          />
        ) : isLoading ? (
          <div className="flex flex-col items-center gap-3 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
            <p className="text-sm font-medium text-zinc-200">
              Loading video from Google Drive{loadingPct > 0 ? ` (${loadingPct}%)` : '...'}
            </p>
            {file.sizeBytes > 80 * 1024 * 1024 && (
              <button
                type="button"
                onClick={() => setUseCloudFrame(true)}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-white/20 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-white/10"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Switch to Instant Cloud Stream</span>
              </button>
            )}
          </div>
        ) : needsReconnect ? (
          <div className="max-w-sm rounded-2xl border border-white/10 bg-zinc-900 p-6 text-center">
            <AlertCircle className="mx-auto h-8 w-8 text-amber-400" />
            <h3 className="mt-3 text-base font-medium">Drive session paused</h3>
            <p className="mt-1.5 text-xs text-zinc-400">
              Reconnect <span className="text-zinc-200">{account?.email || file.accountId}</span> to
              resume streaming this video.
            </p>
            <button
              type="button"
              onClick={handleReconnect}
              disabled={isReconnecting}
              className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${isReconnecting ? 'animate-spin' : ''}`} />
              <span>{isReconnecting ? 'Reconnecting...' : 'Reconnect Drive'}</span>
            </button>
          </div>
        ) : error ? (
          <div className="max-w-sm rounded-2xl border border-white/10 bg-zinc-900 p-6 text-center">
            <AlertCircle className="mx-auto h-8 w-8 text-rose-400" />
            <h3 className="mt-3 text-base font-medium">Playback issue</h3>
            <p className="mt-1.5 text-xs text-zinc-400">{error}</p>
            <button
              type="button"
              onClick={() => setUseCloudFrame(true)}
              className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-white/10 px-4 py-2 text-sm font-medium text-white hover:bg-white/20"
            >
              <ExternalLink className="h-4 w-4" />
              <span>Try Drive Cloud Stream</span>
            </button>
          </div>
        ) : blobUrl ? (
          <video
            ref={videoRef}
            src={blobUrl}
            controls
            autoPlay
            playsInline
            onLoadedMetadata={handleLoadedMetadata}
            onTimeUpdate={handleTimeUpdate}
            onEnded={handleEnded}
            className="max-h-full max-w-5xl w-full rounded-xl bg-black shadow-2xl"
          />
        ) : null}
      </div>

      {/* Bottom Controls Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-4 sm:px-6 py-3 bg-zinc-950/90">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onPrev}
            disabled={!hasPrev}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-35 transition-colors"
          >
            <SkipBack className="h-4 w-4" />
            <span>Previous</span>
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={!hasNext}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-35 transition-colors"
          >
            <span>Next</span>
            <SkipForward className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          {!useCloudFrame && (
            <>
              <div className="flex items-center gap-1 rounded-lg bg-white/10 p-0.5">
                {SPEEDS.map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setPlaybackRate(spd)}
                    className={`px-2 py-1 text-xs font-mono-tabular rounded-md transition-colors ${
                      playbackRate === spd
                        ? 'bg-blue-600 text-white'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
              {typeof document !== 'undefined' && document.pictureInPictureEnabled && (
                <button
                  type="button"
                  onClick={handlePiP}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10"
                  title="Picture in Picture"
                  aria-label="Picture in Picture"
                >
                  <PictureInPicture2 className="h-4 w-4" />
                </button>
              )}
            </>
          )}
          <button
            type="button"
            onClick={() => setUseCloudFrame((prev) => !prev)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/10"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>{useCloudFrame ? 'Native Player' : 'Cloud Stream'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
