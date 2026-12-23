'use client';

import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  Compass,
  Navigation,
  Settings,
} from 'lucide-react';
import { buildNextActionInstruction } from '@/domain/rerouting';
import { formatLondonTime } from '@/lib/time';
import { useWaylineStore, type NavTab } from '@/store/wayline-store';

/**
 * Mobile-first Bottom Navigation Bar + Persistent Active Journey Mini-Banner (Section 35).
 */
export function BottomNavBar() {
  const activeTab = useWaylineStore((s) => s.activeTab);
  const screen = useWaylineStore((s) => s.screen);
  const activeSession = useWaylineStore((s) => s.activeSession);
  const setActiveTab = useWaylineStore((s) => s.setActiveTab);
  const setScreen = useWaylineStore((s) => s.setScreen);

  const showFloatingActivePill =
    Boolean(activeSession?.isActive) &&
    !(activeTab === 'explore' && (screen === 'active' || screen === 'recovery'));

  const tabs: Array<{ id: NavTab; label: string; Icon: typeof Compass }> = [
    { id: 'explore', label: 'Explore', Icon: Compass },
    { id: 'disruptions', label: 'Disruptions', Icon: AlertTriangle },
    { id: 'saved', label: 'Saved', Icon: Bookmark },
    { id: 'settings', label: 'Settings', Icon: Settings },
  ];

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 pointer-events-none">
      <div className="mx-auto max-w-5xl px-3 pb-3">
        {/* Persistent Active Journey floating shortcut across every screen (Section 35) */}
        {showFloatingActivePill && activeSession && (
          <div className="pointer-events-auto mb-2">
            <button
              type="button"
              onClick={() =>
                setScreen(activeSession.activeRerouteAlert ? 'recovery' : 'active')
              }
              className="flex w-full items-center justify-between gap-3 rounded-2xl border border-cyan-400/50 bg-slate-950/90 px-4 py-3 text-left text-xs text-white shadow-xl backdrop-blur-md"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-cyan-400 text-slate-950">
                  <Navigation className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="truncate font-bold text-cyan-300">
                    Active trip to {activeSession.journey.destination.name} ·
                    Est. {formatLondonTime(activeSession.journey.estimatedArrivalTime)}
                  </div>
                  <div className="truncate text-slate-200">
                    {
                      buildNextActionInstruction(
                        activeSession.journey,
                        activeSession.progress
                      ).headline
                    }
                  </div>
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 font-bold text-cyan-300">
                <span>Resume</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </button>
          </div>
        )}

        {/* Primary 4-item Bottom Navigation Bar */}
        <nav
          aria-label="Primary"
          className="pointer-events-auto mx-auto max-w-lg rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface)]/95 p-1.5 shadow-2xl backdrop-blur-lg"
        >
          <ul role="list" className="grid grid-cols-4 gap-1">
            {tabs.map(({ id, label, Icon }) => {
              const selected = activeTab === id;
              return (
                <li key={id}>
                  <button
                    type="button"
                    aria-current={selected ? 'page' : undefined}
                    onClick={() => setActiveTab(id)}
                    className={`flex min-h-12 w-full flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 text-[11px] font-bold transition-colors ${
                      selected
                        ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300'
                        : 'text-[var(--wl-muted)] hover:text-[var(--wl-text)]'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </div>
  );
}
