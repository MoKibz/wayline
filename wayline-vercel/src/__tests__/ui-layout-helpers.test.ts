import { describe, expect, it } from 'vitest';
import {
  capMapBottomPaddingPx,
  computeInvariantSlideHeightPx,
  formatStopBadgeText,
  isSameTransferStop,
  resolveSheetSnapExpanded,
  stripRedundantStopSuffix,
} from '@/domain/disruptions';

describe('UI layout & interactive sheet gesture helpers', () => {
  it('normalizes stop badge arrows and strips Stop prefix without clipping ->E1', () => {
    expect(formatStopBadgeText('c')).toBe('C');
    expect(formatStopBadgeText('->E1')).toBe('→E1');
    expect(formatStopBadgeText('<-n2')).toBe('←N2');
    expect(formatStopBadgeText('Stop B2')).toBe('B2');
    expect(formatStopBadgeText(' GA ')).toBe('GA');
    expect(formatStopBadgeText('   ')).toBe('');
  });

  it('strips redundant (Stop X) suffix only when matching stop badge is shown', () => {
    expect(stripRedundantStopSuffix('Bourne Road (Stop C)', 'C')).toBe('Bourne Road');
    expect(stripRedundantStopSuffix('Heron Quays (Stop ->E1)', '->E1')).toBe('Heron Quays');
    expect(stripRedundantStopSuffix('Heron Quays (Stop ->E1)', '→E1')).toBe('Heron Quays');
    expect(stripRedundantStopSuffix('Drapers Field (Stop N)', undefined)).toBe(
      'Drapers Field (Stop N)'
    );
    expect(stripRedundantStopSuffix('Drapers Field (Stop N)', 'G')).toBe(
      'Drapers Field (Stop N)'
    );
  });

  it('dedupes identical consecutive transfer stops while keeping cross-bay transfers visible', () => {
    expect(
      isSameTransferStop('Bourne Road (Stop C)', 'C', 'Bourne Road (Stop C)', undefined)
    ).toBe(true);
    expect(
      isSameTransferStop('Heron Quays (Stop ->E1)', '->E1', 'Heron Quays (Stop ->E1)', '->E1')
    ).toBe(true);
    expect(
      isSameTransferStop('Drapers Field (Stop N)', 'N', 'Drapers Field (Stop G)', 'G')
    ).toBe(false);
    expect(
      isSameTransferStop(
        'Stratford Bus Station (Stop P)',
        undefined,
        'Stratford Bus Station (Stop E)',
        undefined
      )
    ).toBe(false);
  });

  it('resolves live slide-up and slide-down sheet snaps using velocity and height thresholds', () => {
    // Fast flick up expands
    expect(resolveSheetSnapExpanded(false, 30, 400, -700)).toBe(true);
    // Fast flick down collapses
    expect(resolveSheetSnapExpanded(true, 360, 400, 700)).toBe(false);
    // Slow drag past 25% opens
    expect(resolveSheetSnapExpanded(false, 120, 400, -40)).toBe(true);
    // Small tap/nudge stays closed
    expect(resolveSheetSnapExpanded(false, 40, 400, 0)).toBe(false);
    // Dragging down past 28% closes
    expect(resolveSheetSnapExpanded(true, 260, 400, 50)).toBe(false);
    // Tiny wiggle while open stays open
    expect(resolveSheetSnapExpanded(true, 350, 400, 10)).toBe(true);
  });

  it('caps map bottom padding when sheet expands tall to prevent Top HUD pill overlap', () => {
    expect(capMapBottomPaddingPx(680, 800, true, 22)).toBe(368);
    expect(capMapBottomPaddingPx(220, 800, false, 22)).toBe(242);
  });

  it('tracks bottom-anchored slide height smoothly with zero oscillation or out-of-bounds clamping', () => {
    expect(computeInvariantSlideHeightPx(0, 190, 210, 360)).toBe(20);
    expect(computeInvariantSlideHeightPx(0, 190, 700, 360)).toBe(360);
    expect(computeInvariantSlideHeightPx(120, 300, 50, 360)).toBe(0);
  });
});
