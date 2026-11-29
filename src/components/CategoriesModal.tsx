import React, { useState } from 'react';
import { Check, FolderPlus, Trash2, X } from 'lucide-react';
import type { MediaCategory, MediaFile } from '../types/media';

interface CategoriesModalProps {
  categories: MediaCategory[];
  targetFile?: MediaFile | null;
  currentCategoryId?: string;
  onClose: () => void;
  onAddCategory: (name: string) => void;
  onDeleteCategory: (categoryId: string) => void;
  onAssignFileCategory?: (fileId: string, categoryId: string | null) => void;
  onAssignFolderCategory?: (accountId: string, folderId: string, categoryId: string | null) => void;
}

export const CategoriesModal: React.FC<CategoriesModalProps> = ({
  categories,
  targetFile,
  currentCategoryId,
  onClose,
  onAddCategory,
  onDeleteCategory,
  onAssignFileCategory,
  onAssignFolderCategory,
}) => {
  const [newName, setNewName] = useState('');
  const [applyToFolder, setApplyToFolder] = useState(false);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onAddCategory(trimmed);
    setNewName('');
  };

  const handleSelect = (categoryId: string | null) => {
    if (!targetFile) return;
    if (applyToFolder && targetFile.parentFolderIds[0] && onAssignFolderCategory) {
      onAssignFolderCategory(targetFile.accountId, targetFile.parentFolderIds[0], categoryId);
    } else if (onAssignFileCategory) {
      onAssignFileCategory(targetFile.id, categoryId);
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4 px-safe"
      role="dialog"
      aria-modal="true"
      aria-labelledby="categories-modal-title"
    >
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#191C20] p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:pb-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="categories-modal-title"
              className="text-base font-semibold text-zinc-900 dark:text-zinc-100"
            >
              {targetFile ? 'Assign Category' : 'Manage Categories'}
            </h2>
            {targetFile && (
              <p className="mt-1 truncate max-w-[280px] text-xs text-zinc-500 dark:text-zinc-400">
                {targetFile.name}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Folder Batch Toggle */}
        {targetFile && targetFile.parentFolderIds[0] && (
          <label className="mt-4 flex items-center gap-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 px-3.5 py-2.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={applyToFolder}
              onChange={(e) => setApplyToFolder(e.target.checked)}
              className="h-4 w-4 rounded accent-blue-600"
            />
            <span>
              Apply to all media in folder <strong>{targetFile.folderName}</strong>
            </span>
          </label>
        )}

        {/* Categories List */}
        <div className="mt-4 max-h-60 space-y-1.5 overflow-y-auto pr-1">
          {targetFile && (
            <button
              type="button"
              onClick={() => handleSelect(null)}
              className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm transition-colors ${
                !currentCategoryId
                  ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium'
                  : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/70'
              }`}
            >
              <span>Use Drive Folder ({targetFile.folderName})</span>
              {!currentCategoryId && <Check className="h-4 w-4" />}
            </button>
          )}

          {categories.map((cat) => {
            const active = currentCategoryId === cat.id;
            return (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-2 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
              >
                <button
                  type="button"
                  onClick={() => (targetFile ? handleSelect(cat.id) : undefined)}
                  className={`flex flex-1 items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-sm transition-colors ${
                    active
                      ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium'
                      : 'text-zinc-800 dark:text-zinc-200'
                  }`}
                >
                  <span>{cat.name}</span>
                  {active && <Check className="h-4 w-4" />}
                </button>
                {!targetFile && (
                  <button
                    type="button"
                    onClick={() => onDeleteCategory(cat.id)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400"
                    aria-label={`Delete category ${cat.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Create New Category */}
        <form onSubmit={handleCreate} className="mt-4 flex items-center gap-2 pt-4 border-t border-zinc-100 dark:border-zinc-800">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New category name (e.g. Documentaries)"
            className="h-11 flex-1 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-transparent px-3.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-blue-600"
          />
          <button
            type="submit"
            disabled={!newName.trim()}
            className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 px-4 text-sm font-medium text-white dark:text-zinc-900 hover:opacity-90 disabled:opacity-40"
          >
            <FolderPlus className="h-4 w-4" />
            <span>Add</span>
          </button>
        </form>
      </div>
    </div>
  );
};
