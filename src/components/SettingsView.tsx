import React, { useState } from 'react';
import {
  FolderKanban,
  HardDrive,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
} from 'lucide-react';
import type { AppSettings, ThemeMode } from '../types/media';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  settings: AppSettings;
  accountsCount: number;
  categoriesCount: number;
  isSyncing: boolean;
  isSignedIn: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onOpenCategories: () => void;
  onOpenDrives: () => void;
  onRefreshAll: () => void;
  onClearCache: () => void;
  onSignOutAll: () => void;
}

const THEME_OPTIONS: { id: ThemeMode; label: string; Icon: React.FC<{ className?: string }> }[] = [
  { id: 'light', label: 'Light', Icon: Sun },
  { id: 'dark', label: 'Dark', Icon: Moon },
  { id: 'system', label: 'System', Icon: Monitor },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  accountsCount,
  categoriesCount,
  isSyncing,
  isSignedIn,
  onUpdateSettings,
  onOpenCategories,
  onOpenDrives,
  onRefreshAll,
  onClearCache,
  onSignOutAll,
}) => {
  const [clearedNote, setClearedNote] = useState(false);

  const handleClear = () => {
    onClearCache();
    setClearedNote(true);
    setTimeout(() => setClearedNote(false), 2500);
  };

  return (
    <section className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          Settings
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Customize appearance, playback behavior, categories, and connected drives.
        </p>
      </div>

      {/* Group 1: Appearance */}
      <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#181B1F] p-5">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Appearance</h2>
        <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
          Choose a calm light surface or cinema dark surface.
        </p>

        <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-zinc-100 dark:bg-zinc-900 p-1">
          {THEME_OPTIONS.map(({ id, label, Icon }) => {
            const active = settings.theme === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onUpdateSettings({ theme: id })}
                className={`flex min-h-[40px] items-center justify-center gap-2 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                  active
                    ? 'bg-white dark:bg-[#23272D] text-zinc-900 dark:text-white shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Group 2: Media & Playback */}
      <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#181B1F] divide-y divide-zinc-100 dark:divide-zinc-800">
        <div className="p-5">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Media &amp; Playback
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            Configure default layout and player preferences.
          </p>
        </div>

        <div className="flex items-center justify-between gap-4 px-5 py-4">
          <div>
            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              Default library view
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Display files as framed cards or compact rows
            </p>
          </div>
          <div className="flex rounded-lg bg-zinc-100 dark:bg-zinc-900 p-0.5">
            {(['grid', 'list'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onUpdateSettings({ defaultView: mode })}
                className={`px-3 py-1.5 text-xs font-medium capitalize rounded-md transition-colors ${
                  settings.defaultView === mode
                    ? 'bg-white dark:bg-[#23272D] text-zinc-900 dark:text-white shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 px-5 py-4">
          <div>
            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              Default playback speed
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Applied when starting a new video or audio track
            </p>
          </div>
          <select
            value={settings.defaultPlaybackRate}
            onChange={(e) => onUpdateSettings({ defaultPlaybackRate: Number(e.target.value) })}
            aria-label="Default playback speed"
            className="h-9 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-transparent px-2.5 text-xs font-mono-tabular text-zinc-900 dark:text-zinc-100"
          >
            {[0.75, 1, 1.25, 1.5, 2].map((spd) => (
              <option key={spd} value={spd} className="bg-white dark:bg-[#181B1F]">
                {spd}x
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center justify-between gap-4 px-5 py-4 cursor-pointer">
          <div>
            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              Auto-play next item
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Automatically continue to the next media in your category
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.autoPlayNext}
            onChange={(e) => onUpdateSettings({ autoPlayNext: e.target.checked })}
            className="h-5 w-5 rounded accent-blue-600"
          />
        </label>

        <label className="flex items-center justify-between gap-4 px-5 py-4 cursor-pointer">
          <div>
            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              Continue watching &amp; listening
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Save playback position locally on this device
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.rememberProgress}
            onChange={(e) => onUpdateSettings({ rememberProgress: e.target.checked })}
            className="h-5 w-5 rounded accent-blue-600"
          />
        </label>

        <label className="flex items-center justify-between gap-4 px-5 py-4 cursor-pointer">
          <div>
            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              Show storage meters
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Display Drive capacity bars on account cards
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.showStorageMeters}
            onChange={(e) => onUpdateSettings({ showStorageMeters: e.target.checked })}
            className="h-5 w-5 rounded accent-blue-600"
          />
        </label>
      </div>

      {/* Group 3: Organization & Drives */}
      <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#181B1F] divide-y divide-zinc-100 dark:divide-zinc-800">
        <div className="p-5">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Drives &amp; Categories
          </h2>
        </div>

        <button
          type="button"
          onClick={onOpenDrives}
          className="flex w-full items-center justify-between px-5 py-4 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors"
        >
          <div className="flex items-center gap-3">
            <HardDrive className="h-4 w-4 text-zinc-500" />
            <div>
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Connected Google Drives
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {accountsCount} account{accountsCount === 1 ? '' : 's'} linked on this device
              </p>
            </div>
          </div>
          <span className="text-xs font-medium text-blue-600 dark:text-blue-400">Manage</span>
        </button>

        <button
          type="button"
          onClick={onOpenCategories}
          className="flex w-full items-center justify-between px-5 py-4 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors"
        >
          <div className="flex items-center gap-3">
            <FolderKanban className="h-4 w-4 text-zinc-500" />
            <div>
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Custom Categories
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {categoriesCount} categories configured
              </p>
            </div>
          </div>
          <span className="text-xs font-medium text-blue-600 dark:text-blue-400">Edit</span>
        </button>

        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              Sync &amp; local data
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {clearedNote
                ? 'Local history and favorites cleared.'
                : 'Refresh all Drive libraries or reset saved local positions.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefreshAll}
              disabled={isSyncing || accountsCount === 0}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-40"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>Sync All</span>
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Reset History</span>
            </button>
          </div>
        </div>
      </div>

      {/* Group 4: PWA & Android Build */}
      <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#181B1F] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Smartphone className="h-5 w-5 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Install App (PWA) &amp; Android APK
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Install directly on Android/iOS as a standalone PWA, or push to GitHub to run the
                included Capacitor Android APK workflow.
              </p>
            </div>
          </div>
          <PWAInstallButton variant="primary" />
        </div>
      </div>

      {/* Group 5: About & Privacy */}
      <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#181B1F] p-5 space-y-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Anomah Multi Drive · Build by Mahi Muhtasim
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              Read-only Google Drive access. Your files remain in your own Google Drive accounts,
              and access tokens stay strictly in active session memory.
            </p>
          </div>
        </div>

        {isSignedIn && (
          <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800">
            <button
              type="button"
              onClick={onSignOutAll}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-rose-200 dark:border-rose-900/60 px-4 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign out of session</span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
