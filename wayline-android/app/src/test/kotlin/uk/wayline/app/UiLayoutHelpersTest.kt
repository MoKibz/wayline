package uk.wayline.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import uk.wayline.app.domain.TransitEngine

class UiLayoutHelpersTest {

  @Test
  fun formatStopBadgeText_normalizesArrowsAndStripsPrefix() {
    assertEquals("C", TransitEngine.formatStopBadgeText("c"))
    assertEquals("→E1", TransitEngine.formatStopBadgeText("->E1"))
    assertEquals("←N2", TransitEngine.formatStopBadgeText("<-n2"))
    assertEquals("B2", TransitEngine.formatStopBadgeText("Stop B2"))
    assertEquals("GA", TransitEngine.formatStopBadgeText(" GA "))
    assertEquals("", TransitEngine.formatStopBadgeText("   "))
  }

  @Test
  fun stripRedundantStopSuffix_removesOnlyMatchingSuffixWhenBadgeShown() {
    assertEquals(
      "Bourne Road",
      TransitEngine.stripRedundantStopSuffix("Bourne Road (Stop C)", "C")
    )
    assertEquals(
      "Heron Quays",
      TransitEngine.stripRedundantStopSuffix("Heron Quays (Stop ->E1)", "->E1")
    )
    assertEquals(
      "Heron Quays",
      TransitEngine.stripRedundantStopSuffix("Heron Quays (Stop ->E1)", "→E1")
    )
    assertEquals(
      "Drapers Field (Stop N)",
      TransitEngine.stripRedundantStopSuffix("Drapers Field (Stop N)", null)
    )
    assertEquals(
      "Drapers Field (Stop N)",
      TransitEngine.stripRedundantStopSuffix("Drapers Field (Stop N)", "G")
    )
  }

  @Test
  fun isSameTransferStop_dedupesIdenticalStopsButPreservesDifferentBays() {
    // Walk -> Bus at identical Stop C
    assertTrue(
      TransitEngine.isSameTransferStop(
        legToName = "Bourne Road (Stop C)",
        legToStopLetter = "C",
        nextFromName = "Bourne Road (Stop C)",
        nextFromStopLetter = null
      )
    )
    // Bus -> Walk at identical Stop ->E1
    assertTrue(
      TransitEngine.isSameTransferStop(
        legToName = "Heron Quays (Stop ->E1)",
        legToStopLetter = "->E1",
        nextFromName = "Heron Quays (Stop ->E1)",
        nextFromStopLetter = "->E1"
      )
    )
    // Transfer across road: Stop N -> Stop G must BOTH remain visible
    assertFalse(
      TransitEngine.isSameTransferStop(
        legToName = "Drapers Field (Stop N)",
        legToStopLetter = "N",
        nextFromName = "Drapers Field (Stop G)",
        nextFromStopLetter = "G"
      )
    )
    // Transfer between Stratford Bus Station bays P -> E must BOTH remain visible
    assertFalse(
      TransitEngine.isSameTransferStop(
        legToName = "Stratford Bus Station (Stop P)",
        legToStopLetter = null,
        nextFromName = "Stratford Bus Station (Stop E)",
        nextFromStopLetter = null
      )
    )
  }

  @Test
  fun resolveSheetSnapExpanded_respectsFlickVelocityAndDragThresholds() {
    // Fast upward flick expands even from small drag
    assertTrue(
      TransitEngine.resolveSheetSnapExpanded(
        wasExpanded = false,
        currentHeightPx = 30f,
        maxHeightPx = 400f,
        velocityPxPerSec = -700f
      )
    )
    // Fast downward flick collapses even near top
    assertFalse(
      TransitEngine.resolveSheetSnapExpanded(
        wasExpanded = true,
        currentHeightPx = 360f,
        maxHeightPx = 400f,
        velocityPxPerSec = 700f
      )
    )
    // Slow upward drag past 25% snaps open
    assertTrue(
      TransitEngine.resolveSheetSnapExpanded(
        wasExpanded = false,
        currentHeightPx = 120f,
        maxHeightPx = 400f,
        velocityPxPerSec = -40f
      )
    )
    // Tiny accidental nudge stays closed
    assertFalse(
      TransitEngine.resolveSheetSnapExpanded(
        wasExpanded = false,
        currentHeightPx = 40f,
        maxHeightPx = 400f,
        velocityPxPerSec = 0f
      )
    )
    // Slow downward drag past 28% down (below 72%) snaps closed
    assertFalse(
      TransitEngine.resolveSheetSnapExpanded(
        wasExpanded = true,
        currentHeightPx = 260f,
        maxHeightPx = 400f,
        velocityPxPerSec = 50f
      )
    )
    // Tiny downward wiggle when expanded stays open
    assertTrue(
      TransitEngine.resolveSheetSnapExpanded(
        wasExpanded = true,
        currentHeightPx = 350f,
        maxHeightPx = 400f,
        velocityPxPerSec = 10f
      )
    )
  }

  @Test
  fun capMapBottomPaddingPx_preventsTopHudCollisionWhenSheetExpandsTall() {
    // Expanded sheet occupying 680px of 800px screen must cap map bottom padding at 46% (368px)
    assertEquals(
      368,
      TransitEngine.capMapBottomPaddingPx(
        dockHeightPx = 680,
        viewportHeightPx = 800,
        isCardExpandedTall = true,
        extraPaddingPx = 20
      )
    )
    // Collapsed sheet occupying 220px keeps full 240px padding
    assertEquals(
      240,
      TransitEngine.capMapBottomPaddingPx(
        dockHeightPx = 220,
        viewportHeightPx = 800,
        isCardExpandedTall = false,
        extraPaddingPx = 20
      )
    )
  }

  @Test
  fun computeInvariantSlideHeightPx_tracksScreenFinger1to1WithZeroOscillationWhenSheetGrows() {
    // Bottom-anchored sheet starts at height 200px (drawer = 0px). Finger touches 10px from top:
    // fixedBottomDist = 200 - 10 = 190px.
    val startFixedBottom = 190f

    // Frame 1: Finger moves UP 20px on screen. Sheet grows to 220px, finger local y is still 10px ->
    // fixedBottomDist = 220 - 10 = 210px -> deltaUp = +20px -> drawer = 20px.
    assertEquals(
      20f,
      TransitEngine.computeInvariantSlideHeightPx(
        startDrawerPx = 0f,
        startFixedBottomDistPx = startFixedBottom,
        currentFixedBottomDistPx = 210f,
        maxDrawerPx = 360f
      ),
      0.01f
    )

    // Frame 2: Finger holds STILL while sheet height changed by +20px (local y became 30px, height 240px ->
    // fixedBottomDist = 240 - 30 = 210px). Height MUST stay rock-steady at 20px (zero +/- oscillation!).
    assertEquals(
      20f,
      TransitEngine.computeInvariantSlideHeightPx(
        startDrawerPx = 0f,
        startFixedBottomDistPx = startFixedBottom,
        currentFixedBottomDistPx = 210f,
        maxDrawerPx = 360f
      ),
      0.01f
    )

    // Frame 3: Over-dragging past maxDrawerPx clamps cleanly at maxDrawerPx; dragging below 0 clamps at 0.
    assertEquals(
      360f,
      TransitEngine.computeInvariantSlideHeightPx(
        startDrawerPx = 0f,
        startFixedBottomDistPx = startFixedBottom,
        currentFixedBottomDistPx = 700f,
        maxDrawerPx = 360f
      ),
      0.01f
    )
    assertEquals(
      0f,
      TransitEngine.computeInvariantSlideHeightPx(
        startDrawerPx = 120f,
        startFixedBottomDistPx = 300f,
        currentFixedBottomDistPx = 50f,
        maxDrawerPx = 360f
      ),
      0.01f
    )
  }
}
