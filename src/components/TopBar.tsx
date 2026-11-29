import React from 'react';
import { Plus } from 'lucide-react';

export type AppTab = 'home' | 'library' | 'drives' | 'settings';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onPrimaryAction: () => void;
  isSignedIn: boolean;
  isSyncing?: boolean;
}

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'library', label: 'Library' },
  { id: 'drives', label: 'Drives' },
  { id: 'settings', label: 'Settings' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onPrimaryAction,
  isSignedIn,
  isSyncing = false,
}) => {
  return (
    <header className="sticky top-0 z-30 pt-safe px-safe border-b border-zinc-200/80 dark:border-zinc-800/80 bg-[#FAFAFA]/90 dark:bg-[#111315]/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 md:h-16 max-w-6xl items-center justify-between gap-3 sm:gap-8 px-4 sm:px-6">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="text-left text-[15px] sm:text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 rounded-md"
        >
          Anomah Multi Drive
        </button>

        {/* Zone 2: 4 Single-line Navigation Links (Desktop) */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 rounded-sm ${
                  active
                    ? 'text-zinc-900 dark:text-white'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-[19px] h-0.5 bg-blue-600 dark:bg-blue-500" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onPrimaryAction}
            disabled={isSyncing}
            className="inline-flex min-h-[38px] sm:min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <Plus className="h-4 w-4" />
            <span>{isSignedIn ? 'Add Drive' : 'Connect Google'}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
