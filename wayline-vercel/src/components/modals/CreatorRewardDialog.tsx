'use client';

import { useEffect, useState } from 'react';
import { Check, Clock, Eye, Loader2, Lock, Sparkles, X } from 'lucide-react';
import {
  getLondonTimePlusMinutes,
  isValidWaitUntilTime,
  type RewardLiveConfig,
} from '@/domain/reward-zone';
import { ApiClientError, waylineApi } from '@/lib/api-client';
import { NativeModalDialog } from '@/components/common/NativeDialog';

export function CreatorRewardDialog({
  open,
  currentConfig,
  onConfigUpdated,
  onPreviewPopup,
  onClose,
}: {
  open: boolean;
  currentConfig: RewardLiveConfig;
  onConfigUpdated: (config: RewardLiveConfig) => void;
  onPreviewPopup: () => void;
  onClose: () => void;
}) {
  const [pin, setPin] = useState('');
  const [unlockedPin, setUnlockedPin] = useState<string | null>(null);
  const [waitEnabled, setWaitEnabled] = useState(Boolean(currentConfig.waitUntil));
  const [waitUntil, setWaitUntil] = useState(
    currentConfig.waitUntil || getLondonTimePlusMinutes(15)
  );
  const [customText, setCustomText] = useState(currentConfig.customText || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setError(null);
      setSavedBanner(null);
      return;
    }
    setWaitEnabled(Boolean(currentConfig.waitUntil));
    setWaitUntil(currentConfig.waitUntil || getLondonTimePlusMinutes(15));
    setCustomText(currentConfig.customText || '');
  }, [open, currentConfig]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pin.trim();
    if (!cleaned) {
      setError('Enter your creator passcode.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await waylineApi.saveRewardConfig({ pin: cleaned, verifyOnly: true });
      setUnlockedPin(cleaned);
      onConfigUpdated(res.config);
      setWaitEnabled(Boolean(res.config.waitUntil));
      setWaitUntil(res.config.waitUntil || getLondonTimePlusMinutes(15));
      setCustomText(res.config.customText || '');
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Could not verify passcode right now.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockedPin) return;
    const targetTime = waitEnabled ? waitUntil.trim() : null;
    if (waitEnabled && !isValidWaitUntilTime(targetTime)) {
      setError('Please enter a valid 24-hour time (HH:mm, e.g. 15:30).');
      return;
    }
    setBusy(true);
    setError(null);
    setSavedBanner(null);
    try {
      const res = await waylineApi.saveRewardConfig({
        pin: unlockedPin,
        waitUntil: targetTime,
        customText: customText.trim(),
      });
      onConfigUpdated(res.config);
      setSavedBanner('Saved & live on your partner’s app ✓');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to save right now.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <NativeModalDialog
      open={open}
      onClose={onClose}
      title="Creator message control"
      subtitle="Live timer & custom note synced to your partner’s arrival card"
    >
      {!unlockedPin ? (
        <form onSubmit={handleUnlock} className="flex flex-col gap-3">
          <div className="flex items-center gap-2 rounded-xl bg-[var(--wl-surface-subtle)] px-3 py-2.5">
            <Lock className="h-4 w-4 shrink-0 text-[var(--wl-muted)]" aria-hidden="true" />
            <input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              placeholder="Enter creator passcode"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              data-testid="creator-pin-input"
              className="w-full bg-transparent text-sm font-medium text-[var(--wl-text)] placeholder:text-[var(--wl-muted)] focus:outline-none"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-[var(--wl-closed-surface)] px-3 py-2 text-xs font-semibold text-[#dc2626]"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            data-testid="creator-unlock-btn"
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#db2777] text-xs font-bold text-white shadow-sm hover:bg-[#be185d] disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            <span>{busy ? 'Checking…' : 'Unlock creator menu'}</span>
          </button>
        </form>
      ) : (
        <form onSubmit={handleSave} className="flex flex-col gap-4">
          {/* Wait until HH:mm toggle + time selector */}
          <div className="flex flex-col gap-2 rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#db2777]" aria-hidden="true" />
                <span className="text-xs font-bold text-[var(--wl-text)]">
                  Show &quot;wait until hh:mm&quot; timer
                </span>
              </div>
              <button
                type="button"
                onClick={() => setWaitEnabled((v) => !v)}
                className="rounded-full px-3 py-1 text-[11px] font-bold transition-colors"
                style={{
                  backgroundColor: waitEnabled ? '#db2777' : 'var(--wl-surface)',
                  color: waitEnabled ? '#ffffff' : 'var(--wl-muted)',
                }}
              >
                {waitEnabled ? 'On' : 'Off'}
              </button>
            </div>

            {waitEnabled && (
              <>
                <div className="flex items-center gap-2">
                  <input
                    type="time"
                    value={waitUntil}
                    onChange={(e) => setWaitUntil(e.target.value)}
                    data-testid="creator-wait-input"
                    className="h-11 flex-1 rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface)] px-3 text-sm font-bold text-[var(--wl-text)]"
                  />
                  <button
                    type="button"
                    onClick={() => setWaitEnabled(false)}
                    aria-label="Clear timer"
                    className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface)] text-[var(--wl-muted)] hover:text-[#dc2626]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[5, 10, 15, 30, 45].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setWaitUntil(getLondonTimePlusMinutes(mins))}
                      className="rounded-lg border border-[var(--wl-border)] bg-[var(--wl-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--wl-text)] hover:border-[#db2777]"
                    >
                      +{mins}m ({getLondonTimePlusMinutes(mins)})
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Custom text beneath timer */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="creator-custom-note"
                className="text-xs font-bold text-[var(--wl-text)]"
              >
                Custom message beneath timer
              </label>
              <span className="text-[11px] text-[var(--wl-muted)]">
                {customText.length}/280
              </span>
            </div>
            <textarea
              id="creator-custom-note"
              rows={3}
              maxLength={280}
              placeholder="Write a personal note to appear right beneath the timer…"
              value={customText}
              onChange={(e) => setCustomText(e.target.value)}
              data-testid="creator-custom-text-input"
              className="w-full resize-none rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] p-3 text-sm text-[var(--wl-text)] placeholder:text-[var(--wl-muted)] focus:border-[#db2777] focus:outline-none"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-[var(--wl-closed-surface)] px-3 py-2 text-xs font-semibold text-[#dc2626]"
            >
              {error}
            </div>
          )}

          {savedBanner && (
            <div
              role="status"
              className="flex items-center gap-1.5 rounded-xl bg-[var(--wl-clear-surface)] px-3 py-2 text-xs font-semibold text-[#16a34a]"
            >
              <Check className="h-4 w-4 shrink-0" />
              <span>{savedBanner}</span>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onPreviewPopup();
              }}
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-3.5 text-xs font-bold text-[var(--wl-text)] hover:bg-[var(--wl-surface-elevated)]"
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              Preview
            </button>

            <button
              type="submit"
              disabled={busy}
              data-testid="creator-save-btn"
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#db2777] px-4 text-xs font-bold text-white shadow-sm hover:bg-[#be185d] disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              <span>{busy ? 'Saving…' : 'Save & push live'}</span>
            </button>
          </div>
        </form>
      )}
    </NativeModalDialog>
  );
}
