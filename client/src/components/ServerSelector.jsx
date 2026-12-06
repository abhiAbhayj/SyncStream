import React from 'react';
import { Server, ChevronDown, ChevronUp } from 'lucide-react';

const PRIMARY_COUNT = 5;

/**
 * Responsive, neat streaming server selector panel shared by MediaDetail and WatchParty.
 * Displays 5 primary mirrors cleanly first (balanced 3x2 grid with expand tile on mobile,
 * single 5-column row on desktop) and expands smoothly to all 10 verified mirrors.
 */
export default function ServerSelector({
  servers = [],
  activeServer,
  onSelectServer,
  showAllServers = false,
  onToggleAllServers,
  isParty = false
}) {
  const primaryServers = servers.slice(0, PRIMARY_COUNT);
  const remainingCount = Math.max(0, servers.length - PRIMARY_COUNT);
  const visibleServers = showAllServers ? servers : primaryServers;
  const activeObj = servers.find((s) => s.key === activeServer);

  return (
    <div className="rounded-2xl border border-white/10 bg-darkCard/90 p-3 sm:p-4 shadow-lg space-y-3">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="w-7 h-7 rounded-lg bg-accentCyan/10 border border-accentCyan/20 flex items-center justify-center shrink-0">
            <Server className="w-3.5 h-3.5 text-accentCyan" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-extrabold text-white uppercase tracking-wider shrink-0">
                Servers
              </span>
              <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/25 text-[10px] font-mono font-semibold text-emerald-400 shrink-0">
                {servers.length} Online
              </span>
              {isParty && (
                <span className="hidden sm:inline-block px-1.5 py-0.5 rounded-md bg-accentPurple/15 border border-accentPurple/25 text-[10px] font-mono font-medium text-accentPurple shrink-0">
                  Party Sync
                </span>
              )}
            </div>
            <p className="text-[11px] text-gray-400 truncate mt-0.5">
              Active:{' '}
              <span className="text-gray-200 font-semibold">
                {activeObj ? `#${activeObj.num} ${activeObj.name}` : activeServer}
              </span>
            </p>
          </div>
        </div>

        {remainingCount > 0 && typeof onToggleAllServers === 'function' && (
          <button
            type="button"
            onClick={onToggleAllServers}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.09] hover:border-accentCyan/40 text-[11px] font-bold text-gray-200 hover:text-white transition cursor-pointer shrink-0"
          >
            <span>{showAllServers ? 'Primary 5' : `All ${servers.length}`}</span>
            {showAllServers ? (
              <ChevronUp className="w-3.5 h-3.5 text-accentPurple" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-accentCyan" />
            )}
          </button>
        )}
      </div>

      {/* Balanced Responsive Grid: 2 columns on mobile/tablet, 5 columns on desktop */}
      <div className="grid gap-2 grid-cols-2 md:grid-cols-5">
        {visibleServers.map((server, idx) => {
          const isActive = activeServer === server.key;
          const isExtended = idx >= PRIMARY_COUNT;
          const activeClass = isExtended
            ? 'border-accentPurple/70 bg-accentPurple/15 text-white shadow-[0_0_16px_rgba(var(--accent-purple),0.22)]'
            : 'border-accentCyan/70 bg-accentCyan/15 text-white shadow-[0_0_16px_rgba(var(--accent-cyan),0.22)]';
          const idleClass =
            'border-white/10 bg-white/[0.03] text-gray-300 hover:bg-white/[0.07] hover:border-white/20 hover:text-white';
          const dotClass = isActive
            ? isExtended
              ? 'bg-accentPurple shadow-[0_0_8px_rgba(var(--accent-purple),0.9)]'
              : 'bg-accentCyan shadow-[0_0_8px_rgba(var(--accent-cyan),0.9)]'
            : 'bg-emerald-400/70';

          return (
            <button
              key={server.key}
              type="button"
              onClick={() => onSelectServer(server.key)}
              title={server.description || server.label}
              className={`group flex flex-col justify-between text-left px-3 py-2.5 rounded-xl border transition-all duration-150 cursor-pointer min-w-0 ${
                isActive ? activeClass : idleClass
              }`}
            >
              <div className="flex items-center justify-between gap-2 w-full min-w-0">
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold shrink-0 ${
                    isActive
                      ? isExtended
                        ? 'bg-accentPurple/25 text-accentPurple'
                        : 'bg-accentCyan/25 text-accentCyan'
                      : 'bg-white/[0.06] text-gray-400 group-hover:text-gray-200'
                  }`}
                >
                  #{server.num}
                </span>

                <span className="inline-flex items-center gap-1 min-w-0 shrink-0">
                  {isActive && (
                    <span
                      className={`text-[9px] font-bold uppercase tracking-wider ${
                        isExtended ? 'text-accentPurple' : 'text-accentCyan'
                      }`}
                    >
                      Active
                    </span>
                  )}
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} />
                </span>
              </div>

              <div className="mt-1.5 min-w-0">
                <div className="text-xs sm:text-[13px] font-bold text-white truncate leading-snug">
                  {server.name}
                </div>
                <div className="text-[10px] text-gray-400 truncate mt-0.5 leading-tight">
                  {server.badge}
                </div>
              </div>
            </button>
          );
        })}

        {/* Mobile/Tablet grid balancer: completes 3x2 grid when collapsed to 5 primary mirrors */}
        {!showAllServers && remainingCount > 0 && typeof onToggleAllServers === 'function' && (
          <button
            type="button"
            onClick={onToggleAllServers}
            className="flex md:hidden flex-col items-center justify-center gap-1 px-3 py-2.5 rounded-xl border border-dashed border-white/15 bg-white/[0.02] hover:bg-white/[0.06] hover:border-accentCyan/40 text-gray-300 hover:text-white transition cursor-pointer"
          >
            <span className="inline-flex items-center gap-1 text-xs font-bold text-accentCyan">
              <span>+{remainingCount} More</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </span>
            <span className="text-[10px] text-gray-400">View all {servers.length}</span>
          </button>
        )}
      </div>
    </div>
  );
}
