import React, { useState } from 'react';
import {
  Check,
  Edit3,
  HardDrive,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { DriveAccount, DriveColor, MediaFile } from '../types/media';
import { getInMemoryAccountToken } from '../services/googleAuth';
import { DRIVE_COLOR_SWATCH, formatBytes, isSafeHttpsUrl } from '../utils/format';

interface DrivesViewProps {
  accounts: DriveAccount[];
  mediaFiles: MediaFile[];
  showStorageMeters: boolean;
  isSyncing: boolean;
  onAddDrive: () => void;
  onReconnectDrive: (email: string) => Promise<void>;
  onSyncDrive: (email: string) => Promise<void>;
  onUpdateAccount: (email: string, patch: Partial<DriveAccount>) => void;
  onDisconnectDrive: (email: string) => void;
  onBrowseAccount: (email: string) => void;
}

const COLORS: DriveColor[] = ['blue', 'emerald', 'amber', 'violet', 'rose', 'slate'];

export const DrivesView: React.FC<DrivesViewProps> = ({
  accounts,
  mediaFiles,
  showStorageMeters,
  isSyncing,
  onAddDrive,
  onReconnectDrive,
  onSyncDrive,
  onUpdateAccount,
  onDisconnectDrive,
  onBrowseAccount,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [labelDraft, setLabelDraft] = useState('');
  const [confirmDisconnectId, setConfirmDisconnectId] = useState<string | null>(null);

  const startEdit = (acc: DriveAccount) => {
    setEditingId(acc.id);
    setLabelDraft(acc.label);
  };

  const saveEdit = (acc: DriveAccount) => {
    const trimmed = labelDraft.trim();
    if (trimmed) {
      onUpdateAccount(acc.id, { label: trimmed });
    }
    setEditingId(null);
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Connected Drives
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Link multiple Google Drive accounts on one device. All video and audio files sync into
            one unified library.
          </p>
        </div>

        <button
          type="button"
          onClick={onAddDrive}
          disabled={isSyncing}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>Add Google Drive</span>
        </button>
      </div>

      {accounts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 bg-white dark:bg-[#181B1F] p-10 text-center">
          <HardDrive className="mx-auto h-9 w-9 text-zinc-400" />
          <h2 className="mt-3 text-base font-medium text-zinc-900 dark:text-zinc-100">
            No Google Drive connected yet
          </h2>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Connect your first Google account to organize your videos and audio in one place.
          </p>
          <button
            type="button"
            onClick={onAddDrive}
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            <span>Connect Google Drive</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {accounts.map((acc) => {
            const hasToken = !!getInMemoryAccountToken(acc.id);
            const accFiles = mediaFiles.filter((f) => f.accountId === acc.id);
            const videoCount = accFiles.filter((f) => f.kind === 'video').length;
            const audioCount = accFiles.filter((f) => f.kind === 'audio').length;
            const swatch = DRIVE_COLOR_SWATCH[acc.color] || DRIVE_COLOR_SWATCH.blue;

            const used = acc.quotaUsedBytes ?? 0;
            const limit = acc.quotaLimitBytes ?? 0;
            const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;

            return (
              <div
                key={acc.id}
                className="flex flex-col justify-between rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#181B1F] p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {isSafeHttpsUrl(acc.photoUrl) ? (
                        <img
                          src={acc.photoUrl}
                          alt={acc.displayName}
                          referrerPolicy="no-referrer"
                          className="h-11 w-11 rounded-full object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                        />
                      ) : (
                        <div
                          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${swatch.bg} ${swatch.text}`}
                        >
                          {acc.label.slice(0, 2).toUpperCase()}
                        </div>
                      )}

                      <div className="min-w-0">
                        {editingId === acc.id ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={labelDraft}
                              onChange={(e) => setLabelDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveEdit(acc);
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              className="h-8 w-36 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-blue-600"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => saveEdit(acc)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white"
                              aria-label="Save drive label"
                            >
                              <Check className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <h2 className="truncate text-base font-semibold text-zinc-900 dark:text-zinc-100">
                              {acc.label}
                            </h2>
                            <button
                              type="button"
                              onClick={() => startEdit(acc)}
                              className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                              aria-label={`Rename ${acc.label}`}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                        <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                          {acc.email}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`text-xs font-medium shrink-0 ${
                        hasToken
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {hasToken ? 'Connected' : 'Reconnect needed'}
                    </span>
                  </div>

                  {/* Color Accent Picker */}
                  <div className="mt-4 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                    <span>
                      <strong className="font-mono-tabular text-zinc-800 dark:text-zinc-200">
                        {videoCount}
                      </strong>{' '}
                      videos ·{' '}
                      <strong className="font-mono-tabular text-zinc-800 dark:text-zinc-200">
                        {audioCount}
                      </strong>{' '}
                      audio
                    </span>

                    <div className="flex items-center gap-1.5" role="group" aria-label="Account color">
                      {COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => onUpdateAccount(acc.id, { color: c })}
                          className={`h-4 w-4 rounded-full ${DRIVE_COLOR_SWATCH[c].bar} ${
                            acc.color === c
                              ? 'ring-2 ring-offset-2 ring-zinc-900 dark:ring-white dark:ring-offset-[#181B1F]'
                              : 'opacity-50 hover:opacity-100'
                          }`}
                          aria-label={`Set ${c} color`}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Real Drive Storage Quota */}
                  {showStorageMeters && limit > 0 && (
                    <div className="mt-4">
                      <div className="flex justify-between text-xs text-zinc-500 dark:text-zinc-400 mb-1.5">
                        <span>Drive Storage</span>
                        <span className="font-mono-tabular">
                          {formatBytes(used)} / {formatBytes(limit)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                        <div className={`h-full ${swatch.bar}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )}
                </div>

                {/* Card Actions */}
                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                  <div className="flex items-center gap-2">
                    {hasToken ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onBrowseAccount(acc.id)}
                          className="inline-flex min-h-[38px] items-center rounded-lg border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                        >
                          Open Media
                        </button>
                        <button
                          type="button"
                          onClick={() => onSyncDrive(acc.id)}
                          disabled={isSyncing}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-50"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                          <span>Sync</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onReconnectDrive(acc.id)}
                        disabled={isSyncing}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Reconnect</span>
                      </button>
                    )}
                  </div>

                  {confirmDisconnectId === acc.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onDisconnectDrive(acc.id);
                          setConfirmDisconnectId(null);
                        }}
                        className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDisconnectId(null)}
                        className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDisconnectId(acc.id)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                      aria-label={`Disconnect ${acc.label}`}
                      title="Disconnect account"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
