'use client';

import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

export interface NativeModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Accessible native <dialog closedby="any"> modal sheet opened with showModal()
 * with Safari pointer-bounds light-dismiss fallback (Modern Web Guidance `light-dismiss-a-dialog`).
 * Expands up to 82dvh with full vertical scrolling and 100% solid opaque surfaces.
 */
export function NativeModalDialog({
  open,
  onClose,
  title,
  subtitle,
  headerAction,
  children,
}: NativeModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closingProgrammaticallyRef = useRef(false);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      closingProgrammaticallyRef.current = false;
      dialog.showModal();
    } else if (!open && dialog.open) {
      closingProgrammaticallyRef.current = true;
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      // Ignore the async native `close` event from a programmatic `open: true -> false`
      // transition so switching from one modal directly to another (e.g. Nearby -> Stop Board)
      // never calls onClose() one tick later and clobbers the newly opened modal.
      if (closingProgrammaticallyRef.current) {
        closingProgrammaticallyRef.current = false;
        return;
      }
      onClose();
    };

    dialog.addEventListener('close', handleClose);

    // Fallback light-dismiss for Safari / browsers without HTMLDialogElement.prototype.closedBy
    let cleanupFallback: (() => void) | undefined;
    if (
      typeof HTMLDialogElement !== 'undefined' &&
      !('closedBy' in HTMLDialogElement.prototype)
    ) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const rect = dialog.getBoundingClientRect();
        return (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        );
      };
      const onDown = (e: PointerEvent) => {
        pressedOutside = e.target === dialog && isOutside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && e.target === dialog && isOutside(e)) {
          dialog.close();
        }
        pressedOutside = false;
      };
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
      cleanupFallback = () => {
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      cleanupFallback?.();
    };
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby={titleId}
      className="mb-0 mt-auto w-full max-w-[34rem] rounded-t-[26px] border border-[var(--wl-border)] bg-[var(--wl-surface)] p-0 text-[var(--wl-text)] shadow-2xl sm:m-auto sm:rounded-[26px]"
    >
      <div className="flex flex-col max-h-[84dvh]">
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[var(--wl-border)]" />
        </div>
        <div className="flex items-start justify-between gap-3 border-b border-[var(--wl-border)] px-5 py-3.5">
          <div className="min-w-0">
            <h2 id={titleId} className="font-display text-lg font-bold tracking-tight">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[var(--wl-muted)]">{subtitle}</p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {headerAction}
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Close"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] text-[var(--wl-muted)] transition-colors hover:text-[var(--wl-text)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </dialog>
  );
}
