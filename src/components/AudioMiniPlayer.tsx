import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronUp,
  Loader2,
  Music,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import type { DriveAccount, MediaFile, PlaybackProgress } from '../types/media';
import { streamDriveMediaBlob } from '../services/driveApi';
import { getInMemoryAccountToken } from '../services/googleAuth';
import { formatSeconds } from '../utils/format';

interface AudioMiniPlayerProps {
  file: MediaFile;
  account?: DriveAccount;
  initialProgress?: PlaybackProgress;
  defaultPlaybackRate: number;
  autoPlayNext: boolean;
  rememberProgress: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  shuffle: boolean;
  repeat: boolean;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onReconnectAccount: (email: string) => Promise<void>;
  onSaveProgress: (fileId: string, accountId: string, pos: number, dur: number) => void;
}

export const AudioMiniPlayer: React.FC<AudioMiniPlayerProps> = ({
  file,
  account,
  initialProgress,
  defaultPlaybackRate,
  autoPlayNext,
  rememberProgress,
  hasPrev,
  hasNext,
  shuffle,
  repeat,
  onToggleShuffle,
  onToggleRepeat,
  onPrev,
  onNext,
  onClose,
  onReconnectAccount,
  onSaveProgress,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(defaultPlaybackRate);
  const [expanded, setExpanded] = useState(false);
  const [needsReconnect, setNeedsReconnect] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAudio = async (controller: AbortController) => {
    setIsLoading(true);
    setError(null);
    setNeedsReconnect(false);

    const token = getInMemoryAccountToken(file.accountId);
    if (!token) {
      setIsLoading(false);
      setNeedsReconnect(true);
      return;
    }

    try {
      const url = await streamDriveMediaBlob(file.id, token, controller.signal);
      if (!controller.signal.aborted) {
        setBlobUrl(url);
        setIsLoading(false);
      } else {
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      const msg = err instanceof Error ? err.message : 'Unable to stream audio.';
      if (msg === 'TOKEN_EXPIRED') {
        setNeedsReconnect(true);
      } else {
        setError(msg);
      }
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    loadAudio(controller);
    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id, file.accountId]);

  useEffect(() => {
    return () => {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [blobUrl]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, blobUrl]);

  // Register Android/Desktop MediaSession controls
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: file.name,
      artist: account?.label || file.accountId,
      album: file.folderName,
    });
    navigator.mediaSession.setActionHandler('play', () => audioRef.current?.play());
    navigator.mediaSession.setActionHandler('pause', () => audioRef.current?.pause());
    navigator.mediaSession.setActionHandler('previoustrack', hasPrev ? onPrev : null);
    navigator.mediaSession.setActionHandler('nexttrack', hasNext ? onNext : null);
  }, [file, account, hasPrev, hasNext, onPrev, onNext]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const handleSeek = (val: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = val;
    setCurrentTime(val);
  };

  const cycleSpeed = () => {
    const speeds = [1, 1.25, 1.5, 2, 0.75];
    const nextIdx = (speeds.indexOf(playbackRate) + 1) % speeds.length;
    setPlaybackRate(speeds[nextIdx]);
  };

  return (
    <>
      {blobUrl && (
        <audio
          ref={audioRef}
          src={blobUrl}
          autoPlay
          loop={repeat}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onLoadedMetadata={() => {
            const el = audioRef.current;
            if (!el) return;
            el.playbackRate = playbackRate;
            setDuration(el.duration || 0);
            if (
              rememberProgress &&
              initialProgress &&
              initialProgress.positionSeconds > 3 &&
              initialProgress.positionSeconds < el.duration - 5
            ) {
              el.currentTime = initialProgress.positionSeconds;
            }
          }}
          onTimeUpdate={() => {
            const el = audioRef.current;
            if (!el) return;
            setCurrentTime(el.currentTime);
            if (rememberProgress && Number.isFinite(el.duration) && Math.floor(el.currentTime) % 4 === 0) {
              onSaveProgress(file.id, file.accountId, el.currentTime, el.duration);
            }
          }}
          onEnded={() => {
            if (!repeat && autoPlayNext && hasNext) {
              onNext();
            }
          }}
        />
      )}

      {/* Expanded Audio Sheet */}
      {expanded && (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-between bg-[#FAFAFA] dark:bg-[#111315] pt-safe pb-safe px-safe"
          role="dialog"
          aria-modal="true"
          aria-label="Audio Player"
        >
          <div className="flex flex-1 flex-col justify-between p-6">
          <div className="mx-auto flex w-full max-w-md items-center justify-between">
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800"
              aria-label="Minimize player"
            >
              <ChevronUp className="h-5 w-5 rotate-180" />
            </button>
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              {account?.label || file.accountId}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800"
              aria-label="Close audio player"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mx-auto flex w-full max-w-md flex-col items-center text-center">
            <div className="flex h-52 w-52 sm:h-64 sm:w-64 items-center justify-center rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#181B1F] shadow-sm">
              <Music className="h-20 w-20 text-blue-600 dark:text-blue-400" />
            </div>

            <h2 className="mt-7 line-clamp-2 text-lg sm:text-xl font-semibold text-zinc-900 dark:text-zinc-100">
              {file.name}
            </h2>
            <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
              {file.folderName} · {account?.email}
            </p>
          </div>

          <div className="mx-auto w-full max-w-md space-y-5 pb-4">
            {needsReconnect ? (
              <button
                type="button"
                onClick={async () => {
                  await onReconnectAccount(file.accountId);
                  loadAudio(new AbortController());
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-medium text-white"
              >
                <RefreshCw className="h-4 w-4" />
                <span>Reconnect Drive to play</span>
              </button>
            ) : error ? (
              <p className="text-center text-sm text-rose-600 dark:text-rose-400">{error}</p>
            ) : (
              <>
                <div>
                  <input
                    type="range"
                    min={0}
                    max={duration || 1}
                    value={currentTime}
                    onChange={(e) => handleSeek(Number(e.target.value))}
                    className="w-full accent-blue-600 cursor-pointer"
                    aria-label="Seek audio position"
                  />
                  <div className="mt-1.5 flex justify-between text-xs font-mono-tabular text-zinc-500 dark:text-zinc-400">
                    <span>{formatSeconds(currentTime)}</span>
                    <span>{formatSeconds(duration)}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={onToggleShuffle}
                    className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                      shuffle
                        ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40'
                        : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                    aria-label="Toggle shuffle"
                  >
                    <Shuffle className="h-4 w-4" />
                  </button>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={onPrev}
                      disabled={!hasPrev}
                      className="flex h-12 w-12 items-center justify-center rounded-xl text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35"
                      aria-label="Previous track"
                    >
                      <SkipBack className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={togglePlay}
                      disabled={isLoading}
                      className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm hover:bg-blue-700"
                      aria-label={isPlaying ? 'Pause' : 'Play'}
                    >
                      {isLoading ? (
                        <Loader2 className="h-6 w-6 animate-spin" />
                      ) : isPlaying ? (
                        <Pause className="h-6 w-6 fill-current" />
                      ) : (
                        <Play className="h-6 w-6 fill-current ml-0.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={onNext}
                      disabled={!hasNext}
                      className="flex h-12 w-12 items-center justify-center rounded-xl text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35"
                      aria-label="Next track"
                    >
                      <SkipForward className="h-5 w-5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={onToggleRepeat}
                      className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                        repeat
                          ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40'
                          : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                      aria-label="Toggle repeat"
                    >
                      <Repeat className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={cycleSpeed}
                      className="h-9 px-2 rounded-lg text-xs font-mono-tabular font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      {playbackRate}x
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
          </div>
        </div>
      )}

      {/* Compact Floating Mini-Player */}
      {!expanded && (
        <div className="fixed bottom-mini-safe left-3 right-3 md:left-auto md:right-5 md:w-96 z-40 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-[#191C20]/95 backdrop-blur-md shadow-lg p-2.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600/10 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400"
              aria-label="Expand audio player"
            >
              <Music className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="min-w-0 flex-1 text-left"
            >
              <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                {file.name}
              </p>
              <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                {needsReconnect
                  ? 'Tap to reconnect Drive'
                  : error
                    ? 'Playback error'
                    : `${account?.label || 'Drive'} · ${formatSeconds(currentTime)} / ${formatSeconds(duration)}`}
              </p>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              {needsReconnect ? (
                <button
                  type="button"
                  onClick={async () => {
                    await onReconnectAccount(file.accountId);
                    loadAudio(new AbortController());
                  }}
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white"
                  aria-label="Reconnect Drive"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={togglePlay}
                  disabled={isLoading}
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white hover:bg-blue-700"
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                >
                  {isLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : isPlaying ? (
                    <Pause className="h-4 w-4 fill-current" />
                  ) : (
                    <Play className="h-4 w-4 fill-current ml-0.5" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                aria-label="Close mini player"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {duration > 0 && (
            <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
              <div
                className="h-full bg-blue-600 transition-all"
                style={{ width: `${Math.min(100, (currentTime / duration) * 100)}%` }}
              />
            </div>
          )}
        </div>
      )}
    </>
  );
};
