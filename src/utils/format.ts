import type { DriveColor } from '../types/media';

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, exp);
  return `${val >= 100 || exp === 0 ? Math.round(val) : val.toFixed(1)} ${units[exp]}`;
}

export function formatDurationMs(ms?: number): string {
  if (!ms || ms <= 0) return '';
  return formatSeconds(Math.floor(ms / 1000));
}

export function formatSeconds(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0:00';
  const s = Math.floor(totalSeconds);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatRelativeDate(isoDate: string): string {
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return '';
  const diffDays = Math.floor((Date.now() - ts) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export const DRIVE_COLOR_SWATCH: Record<DriveColor, { bg: string; text: string; bar: string }> = {
  blue: {
    bg: 'bg-blue-600/10 dark:bg-blue-500/15',
    text: 'text-blue-600 dark:text-blue-400',
    bar: 'bg-blue-600 dark:bg-blue-500',
  },
  emerald: {
    bg: 'bg-emerald-600/10 dark:bg-emerald-500/15',
    text: 'text-emerald-700 dark:text-emerald-400',
    bar: 'bg-emerald-600 dark:bg-emerald-500',
  },
  amber: {
    bg: 'bg-amber-600/10 dark:bg-amber-500/15',
    text: 'text-amber-700 dark:text-amber-400',
    bar: 'bg-amber-600 dark:bg-amber-500',
  },
  violet: {
    bg: 'bg-violet-600/10 dark:bg-violet-500/15',
    text: 'text-violet-700 dark:text-violet-400',
    bar: 'bg-violet-600 dark:bg-violet-500',
  },
  rose: {
    bg: 'bg-rose-600/10 dark:bg-rose-500/15',
    text: 'text-rose-700 dark:text-rose-400',
    bar: 'bg-rose-600 dark:bg-rose-500',
  },
  slate: {
    bg: 'bg-zinc-600/10 dark:bg-zinc-500/15',
    text: 'text-zinc-700 dark:text-zinc-300',
    bar: 'bg-zinc-700 dark:bg-zinc-400',
  },
};

export function isSafeHttpsUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
