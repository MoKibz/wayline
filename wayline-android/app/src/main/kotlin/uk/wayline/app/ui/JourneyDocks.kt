package uk.wayline.app.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.HelpOutline
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckCircleOutline
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Navigation
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.roundToInt
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import uk.wayline.app.domain.ActiveTripState
import uk.wayline.app.domain.JourneyModel
import uk.wayline.app.domain.Navigation3DEngine
import uk.wayline.app.domain.PositionSource
import uk.wayline.app.domain.SavedSlot
import uk.wayline.app.domain.TransitEngine
import uk.wayline.app.domain.TransportMode
import uk.wayline.app.domain.TripPhase
import uk.wayline.app.ui.components.ActiveWalkTurnStrip
import uk.wayline.app.ui.components.ClosureDetourStrip
import uk.wayline.app.ui.components.FareBadge
import uk.wayline.app.ui.components.LineColorPill
import uk.wayline.app.ui.components.LondonStopDisc
import uk.wayline.app.ui.components.ProportionalJourneyBar
import uk.wayline.app.ui.components.VerticalTubeSpine
import uk.wayline.app.ui.components.waylineTactileClick
import uk.wayline.app.ui.theme.LiveGpsBlue
import uk.wayline.app.ui.theme.LocalWaylinePalette
import uk.wayline.app.ui.theme.StatusClear
import uk.wayline.app.ui.theme.StatusWarn

/**
 * Interactive solid bottom sheet with glitch-free 120fps finger-tracking vertical slide physics:
 * - Single Animatable<Float> source of truth (zero dual-state teleport jump on release).
 * - Fixed-bottom-edge invariant coordinate tracking (size.height - touchY) eliminates moving-node
 *   oscillation when a bottom-anchored card grows upward under the user's finger.
 * - Custom Layout measures drawer content once against maxPx and smoothly clips visible height
 *   with zero 60fps re-measurement thrash or short-route deadzone.
 * - Supports sliding up/down on the grabber handle + top header AND pulling down from the top of
 *   the stops list when scrolled to 0.
 */
@Composable
private fun DraggableSheetSurface(
  expanded: Boolean,
  expandedMaxHeight: Dp,
  onSetExpanded: (Boolean) -> Unit,
  onDraggingChanged: (Boolean) -> Unit = {},
  dragHeaderContent: @Composable ColumnScope.() -> Unit,
  expandableContent: @Composable ColumnScope.(ScrollState) -> Unit,
  footerContent: @Composable ColumnScope.() -> Unit
) {
  val palette = LocalWaylinePalette.current
  val density = LocalDensity.current
  val haptics = LocalHapticFeedback.current
  val scope = rememberCoroutineScope()
  val scrollState = rememberScrollState()
  val maxPx = with(density) { expandedMaxHeight.toPx().coerceAtLeast(1f) }

  var isDragging by remember { mutableStateOf(false) }
  var headerZoneHeightPx by remember { mutableIntStateOf(0) }
  var naturalDrawerPx by remember { mutableFloatStateOf(maxPx) }
  val drawerHeightPx = remember { Animatable(if (expanded) maxPx else 0f) }
  var lastHandledExpanded by remember { mutableStateOf(expanded) }

  val latestExpanded by rememberUpdatedState(expanded)
  val latestMaxPx by rememberUpdatedState(maxPx)
  val latestOnSetExpanded by rememberUpdatedState(onSetExpanded)
  val latestOnDraggingChanged by rememberUpdatedState(onDraggingChanged)

  val settledOpenTargetPx = naturalDrawerPx.coerceIn(1f, maxPx)

  // Animate smoothly when toggled externally (Stops / Hide button or system Back)
  LaunchedEffect(expanded) {
    if (expanded != lastHandledExpanded) {
      lastHandledExpanded = expanded
      if (!isDragging) {
        val goal = if (expanded) naturalDrawerPx.coerceIn(1f, maxPx) else 0f
        drawerHeightPx.animateTo(
          targetValue = goal,
          animationSpec = spring(
            dampingRatio = Spring.DampingRatioNoBouncy,
            stiffness = Spring.StiffnessMediumLow
          )
        )
      }
    }
  }

  // Keep settled open height synced if route content height changes while expanded
  LaunchedEffect(settledOpenTargetPx) {
    if (expanded && !isDragging && !drawerHeightPx.isRunning) {
      if (abs(drawerHeightPx.value - settledOpenTargetPx) > 1f) {
        drawerHeightPx.snapTo(settledOpenTargetPx)
      }
    }
  }

  val handleWidth by animateDpAsState(
    targetValue = if (isDragging) 54.dp else 42.dp,
    animationSpec = spring(dampingRatio = 0.78f, stiffness = Spring.StiffnessMedium),
    label = "grabber_width"
  )
  val handleColor by animateColorAsState(
    targetValue = if (isDragging) LiveGpsBlue else palette.hairline,
    animationSpec = tween(150),
    label = "grabber_color"
  )

  Surface(
    modifier = Modifier
      .fillMaxWidth()
      .pointerInput(scrollState) {
        awaitEachGesture {
          val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
          val topZoneLimit = (headerZoneHeightPx.takeIf { it > 0 } ?: 160) + 18f
          val startedInHeader = down.position.y <= topZoneLimit
          val canPullDownFromList = !startedInHeader && latestExpanded && scrollState.value == 0
          if (!startedInHeader && !canPullDownFromList) return@awaitEachGesture

          val pointerId = down.id
          val startX = down.position.x
          val startFixedBottom = size.height - down.position.y
          val touchSlop = viewConfiguration.touchSlop
          val velocityTracker = VelocityTracker()
          velocityTracker.addPosition(down.uptimeMillis, Offset(0f, -startFixedBottom))

          var claimed = false
          var startDrawerPx = 0f
          var anchorFixedBottom = startFixedBottom
          var effectiveMaxPx = naturalDrawerPx.coerceIn(1f, latestMaxPx)

          while (true) {
            val event = awaitPointerEvent(PointerEventPass.Initial)
            val change = event.changes.firstOrNull { it.id == pointerId } ?: break
            if (!change.pressed) {
              if (claimed) {
                change.consume()
                val velocityY = velocityTracker.calculateVelocity().y
                val wasExpanded = latestExpanded
                val targetExpanded = TransitEngine.resolveSheetSnapExpanded(
                  wasExpanded = wasExpanded,
                  currentHeightPx = drawerHeightPx.value,
                  maxHeightPx = effectiveMaxPx,
                  velocityPxPerSec = velocityY
                )
                lastHandledExpanded = targetExpanded
                isDragging = false
                latestOnDraggingChanged(false)
                if (targetExpanded != wasExpanded) {
                  haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                }
                latestOnSetExpanded(targetExpanded)
                val goalPx = if (targetExpanded) effectiveMaxPx else 0f
                scope.launch {
                  drawerHeightPx.animateTo(
                    targetValue = goalPx,
                    initialVelocity = (-velocityY).coerceIn(-3500f, 3500f),
                    animationSpec = spring(
                      dampingRatio = Spring.DampingRatioNoBouncy,
                      stiffness = Spring.StiffnessMediumLow
                    )
                  )
                }
              }
              break
            }

            val curFixedBottom = size.height - change.position.y
            val deltaUpFromStart = curFixedBottom - startFixedBottom
            val deltaX = change.position.x - startX
            velocityTracker.addPosition(change.uptimeMillis, Offset(0f, -curFixedBottom))

            if (!claimed) {
              if (abs(deltaX) > touchSlop && abs(deltaX) > abs(deltaUpFromStart)) {
                // Horizontal swipe (e.g. scrolling mode pills) -> abort sheet drag cleanly
                break
              }
              if (abs(deltaUpFromStart) > touchSlop) {
                if (!startedInHeader && deltaUpFromStart > 0f) {
                  // Dragging upward inside expanded stops list -> let verticalScroll scroll down
                  break
                }
                claimed = true
                isDragging = true
                latestOnDraggingChanged(true)
                effectiveMaxPx = naturalDrawerPx.coerceIn(1f, latestMaxPx)
                startDrawerPx = drawerHeightPx.value.coerceIn(0f, effectiveMaxPx)
                anchorFixedBottom = curFixedBottom
                change.consume()
              }
            } else {
              val nextPx = TransitEngine.computeInvariantSlideHeightPx(
                startDrawerPx = startDrawerPx,
                startFixedBottomDistPx = anchorFixedBottom,
                currentFixedBottomDistPx = curFixedBottom,
                maxDrawerPx = effectiveMaxPx
              )
              scope.launch {
                drawerHeightPx.snapTo(nextPx)
              }
              change.consume()
            }
          }

          if (claimed && isDragging) {
            isDragging = false
            latestOnDraggingChanged(false)
          }
        }
      },
    shape = RoundedCornerShape(26.dp),
    color = palette.sheet,
    border = BorderStroke(1.dp, palette.hairline),
    shadowElevation = 16.dp
  ) {
    Column(
      modifier = Modifier
        .fillMaxWidth()
        .padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 16.dp),
      verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
      // Top slide gesture zone: grabber pill + top summary header
      Column(
        modifier = Modifier
          .fillMaxWidth()
          .onSizeChanged { headerZoneHeightPx = it.height },
        verticalArrangement = Arrangement.spacedBy(12.dp)
      ) {
        Box(
          modifier = Modifier
            .fillMaxWidth()
            .height(22.dp)
            .semantics {
              contentDescription = if (expanded) "Slide down to collapse route stops" else "Slide up to expand route stops"
            },
          contentAlignment = Alignment.Center
        ) {
          Box(
            modifier = Modifier
              .width(handleWidth)
              .height(4.5.dp)
              .clip(CircleShape)
              .background(handleColor)
          )
        }

        dragHeaderContent()
      }

      // Single-measure zero-thrash clipped collapsible drawer (never teleports on close!)
      Layout(
        content = {
          Column(
            modifier = Modifier
              .fillMaxWidth()
              .verticalScroll(scrollState, enabled = expanded && !isDragging)
              .padding(vertical = 2.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
          ) {
            expandableContent(scrollState)
          }
        },
        modifier = Modifier
          .fillMaxWidth()
          .clipToBounds()
      ) { measurables, constraints ->
        val maxDrawerInt = maxPx.roundToInt().coerceAtLeast(1)
        val placeable = measurables.first().measure(
          constraints.copy(minHeight = 0, maxHeight = maxDrawerInt)
        )
        val naturalH = placeable.height.coerceIn(1, maxDrawerInt)
        naturalDrawerPx = naturalH.toFloat()
        val visibleH = drawerHeightPx.value.roundToInt().coerceIn(0, naturalH)
        layout(constraints.maxWidth, visibleH) {
          if (visibleH > 0) {
            placeable.placeRelative(0, 0)
          }
        }
      }

      footerContent()
    }
  }
}

/**
 * STATE 3: Fully Slideable Solid Opaque Route Preview Dock.
 * Clean 2-tier non-clipping header, expandable travel notices, real slide gesture, and tactile buttons.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun RoutePreviewDock(
  journey: JourneyModel,
  scheduleLabel: String?,
  alternativesCount: Int,
  spineExpanded: Boolean,
  expandedMaxHeight: Dp,
  onBack: () -> Unit,
  onEditSchedule: () -> Unit = onBack,
  onSetExpanded: (Boolean) -> Unit,
  onToggleSpine: () -> Unit,
  onDraggingChanged: (Boolean) -> Unit = {},
  onReplay: () -> Unit,
  onOpenAlternatives: () -> Unit,
  onStart: () -> Unit
) {
  val palette = LocalWaylinePalette.current
  var noticeExpanded by remember(journey.id) { mutableStateOf(false) }
  var replaySpinCount by remember { mutableIntStateOf(0) }
  val replayRotation by animateFloatAsState(
    targetValue = replaySpinCount * -360f,
    animationSpec = tween(durationMillis = 480, easing = FastOutSlowInEasing),
    label = "replay_icon_spin"
  )

  DraggableSheetSurface(
    expanded = spineExpanded,
    expandedMaxHeight = expandedMaxHeight,
    onSetExpanded = onSetExpanded,
    onDraggingChanged = onDraggingChanged,
    dragHeaderContent = {
      // TIER 1: Back + Primary Duration & Arrival Time + Replay (zero overflow on 360dp phones!)
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically
      ) {
        Box(
          modifier = Modifier
            .size(40.dp)
            .clip(CircleShape)
            .background(palette.elevated)
            .waylineTactileClick(onClick = onBack)
            .semantics { contentDescription = "Edit route" },
          contentAlignment = Alignment.Center
        ) {
          Icon(
            imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
            contentDescription = null,
            tint = palette.text,
            modifier = Modifier.size(19.dp)
          )
        }

        Row(
          modifier = Modifier.weight(1f),
          verticalAlignment = Alignment.Bottom,
          horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
          Row(verticalAlignment = Alignment.Bottom) {
            Text(
              text = "${journey.durationMinutes}",
              style = MaterialTheme.typography.displayMedium,
              color = palette.text,
              maxLines = 1
            )
            Text(
              text = " min",
              style = MaterialTheme.typography.titleMedium,
              color = palette.subtle,
              maxLines = 1,
              modifier = Modifier.padding(bottom = 2.dp)
            )
          }

          Text(
            text = "· ${TransitEngine.formatClockTime(journey.arriveTime)}",
            style = MaterialTheme.typography.titleMedium,
            color = palette.subtle,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(bottom = 2.dp)
          )
        }

        Box(
          modifier = Modifier
            .size(40.dp)
            .clip(CircleShape)
            .background(palette.elevated)
            .waylineTactileClick {
              replaySpinCount += 1
              onReplay()
            }
            .semantics { contentDescription = "Replay route preview" },
          contentAlignment = Alignment.Center
        ) {
          Icon(
            imageVector = Icons.Rounded.Replay,
            contentDescription = null,
            tint = palette.text,
            modifier = Modifier
              .size(18.dp)
              .graphicsLayer { rotationZ = replayRotation }
          )
        }
      }

      // TIER 2: Gracefully wrapping metadata chips (Fare, Tag, Schedule, Changes & Walk summary)
      FlowRow(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp)
      ) {
        FareBadge(fare = journey.fare, compact = true)

        Box(
          modifier = Modifier
            .clip(RoundedCornerShape(9.dp))
            .background(palette.elevated)
            .border(1.dp, palette.hairline, RoundedCornerShape(9.dp))
            .padding(horizontal = 9.dp, vertical = 4.dp)
        ) {
          Text(
            text = journey.tag,
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
            color = palette.text,
            maxLines = 1
          )
        }

        scheduleLabel?.let { sched ->
          Row(
            modifier = Modifier
              .clip(RoundedCornerShape(9.dp))
              .background(palette.gpsSurface)
              .waylineTactileClick(onClick = onEditSchedule)
              .padding(horizontal = 9.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp)
          ) {
            Icon(
              imageVector = Icons.Rounded.Schedule,
              contentDescription = null,
              tint = LiveGpsBlue,
              modifier = Modifier.size(12.dp)
            )
            Text(
              text = sched,
              style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
              color = LiveGpsBlue,
              maxLines = 1
            )
          }
        }

        val summaryLabel = buildString {
          if (journey.changes == 0) append("Direct")
          else append("${journey.changes} ${if (journey.changes == 1) "change" else "changes"}")
          if (journey.walkMinutes > 0) append(" · ${journey.walkMinutes}m walk")
        }
        Box(
          modifier = Modifier
            .clip(RoundedCornerShape(9.dp))
            .background(palette.elevated)
            .padding(horizontal = 9.dp, vertical = 4.dp)
        ) {
          Text(
            text = summaryLabel,
            style = MaterialTheme.typography.labelSmall,
            color = palette.subtle,
            maxLines = 1
          )
        }
      }

      ProportionalJourneyBar(journey = journey)

      journey.primaryReplacement?.let { rep ->
        val closedLeg = journey.legs.firstOrNull { it.replacementStop != null }
        ClosureDetourStrip(
          closedStopLetter = closedLeg?.fromStopLetter,
          closedName = closedLeg?.fromName ?: "Stop",
          replacement = rep
        )
      }

      // Tappable expandable travel notice so users can read the full TfL message
      if (journey.primaryReplacement == null) {
        journey.primaryAlert?.let { alert ->
          Column(
            modifier = Modifier
              .fillMaxWidth()
              .clip(RoundedCornerShape(12.dp))
              .background(palette.warnSurface)
              .border(1.dp, StatusWarn, RoundedCornerShape(12.dp))
              .animateContentSize(
                animationSpec = spring(dampingRatio = 0.85f, stiffness = Spring.StiffnessMediumLow)
              )
              .clickable { noticeExpanded = !noticeExpanded }
              .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp)
          ) {
            Row(
              modifier = Modifier.fillMaxWidth(),
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.spacedBy(7.dp)
            ) {
              Icon(
                imageVector = Icons.Rounded.WarningAmber,
                contentDescription = null,
                tint = StatusWarn,
                modifier = Modifier.size(15.dp)
              )
              Text(
                text = "${alert.targetName} · ${alert.shortTag}",
                style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
                color = StatusWarn,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f)
              )
              Icon(
                imageVector = if (noticeExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                contentDescription = if (noticeExpanded) "Collapse notice" else "Read full notice",
                tint = StatusWarn,
                modifier = Modifier.size(16.dp)
              )
            }
            if (alert.summary.isNotBlank()) {
              Text(
                text = alert.summary,
                style = MaterialTheme.typography.labelSmall,
                color = palette.text,
                maxLines = if (noticeExpanded) Int.MAX_VALUE else 2,
                overflow = TextOverflow.Ellipsis
              )
            }
          }
        }
      }

      if (journey.hasUnverifiedStops) {
        Row(
          modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(palette.elevated)
            .padding(horizontal = 12.dp, vertical = 8.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
          Icon(
            imageVector = Icons.AutoMirrored.Rounded.HelpOutline,
            contentDescription = null,
            tint = palette.subtle,
            modifier = Modifier.size(15.dp)
          )
          Text(
            text = "Live stop status unverified · check stop signage",
            style = MaterialTheme.typography.labelSmall,
            color = palette.subtle
          )
        }
      }
    },
    expandableContent = {
      VerticalTubeSpine(legs = journey.legs)
    },
    footerContent = {
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically
      ) {
        Row(
          modifier = Modifier
            .height(48.dp)
            .clip(RoundedCornerShape(15.dp))
            .background(palette.elevated)
            .waylineTactileClick(onClick = onToggleSpine)
            .padding(horizontal = 14.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(5.dp)
        ) {
          Icon(
            imageVector = if (spineExpanded) Icons.Rounded.ExpandMore else Icons.Rounded.ExpandLess,
            contentDescription = if (spineExpanded) "Hide stops" else "Show stops",
            tint = palette.text,
            modifier = Modifier.size(18.dp)
          )
          Text(
            text = if (spineExpanded) "Hide" else "Stops",
            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
            color = palette.text
          )
        }

        if (alternativesCount > 0) {
          Box(
            modifier = Modifier
              .height(48.dp)
              .clip(RoundedCornerShape(15.dp))
              .background(palette.elevated)
              .waylineTactileClick(onClick = onOpenAlternatives)
              .padding(horizontal = 14.dp),
            contentAlignment = Alignment.Center
          ) {
            Text(
              text = "+$alternativesCount",
              style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
              color = palette.text
            )
          }
        }

        Row(
          modifier = Modifier
            .weight(1f)
            .height(48.dp)
            .clip(RoundedCornerShape(15.dp))
            .background(palette.primaryActionBg)
            .waylineTactileClick(pressedScale = 0.95f, onClick = onStart),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.Center
        ) {
          Icon(
            imageVector = Icons.Rounded.Navigation,
            contentDescription = null,
            tint = palette.primaryActionText,
            modifier = Modifier.size(18.dp)
          )
          Spacer(modifier = Modifier.width(6.dp))
          Text(
            text = "Go",
            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
            color = palette.primaryActionText
          )
        }
      }
    }
  )
}

/**
 * STATE 4: Fully Slideable Active Turn-by-Turn HUD
 * Slide up or pull down seamlessly; smooth step-to-step morph transitions and tactile confirmation!
 */
@Composable
internal fun ActiveTurnHud(
  trip: ActiveTripState,
  isOnline: Boolean,
  expanded: Boolean,
  expandedMaxHeight: Dp,
  hasAlternatives: Boolean,
  onSetExpanded: (Boolean) -> Unit,
  onToggleExpanded: () -> Unit,
  onDraggingChanged: (Boolean) -> Unit = {},
  onAdvance: () -> Unit,
  onSyncStop: (Int) -> Unit,
  onReroute: () -> Unit,
  onOpenAlternatives: () -> Unit,
  onDismissNotice: () -> Unit,
  onRevertReroute: () -> Unit,
  onRequestExit: () -> Unit
) {
  val palette = LocalWaylinePalette.current
  val leg = trip.currentLeg ?: return
  val isLast = trip.legIndex >= trip.journey.legs.lastIndex

  var rerouteSpinCount by remember { mutableIntStateOf(0) }
  val rerouteRotation by animateFloatAsState(
    targetValue = rerouteSpinCount * 360f,
    animationSpec = tween(durationMillis = 520, easing = FastOutSlowInEasing),
    label = "reroute_spin"
  )
  var stepFlashToken by remember { mutableIntStateOf(0) }
  var showStepConfirmed by remember { mutableStateOf(false) }

  LaunchedEffect(stepFlashToken) {
    if (stepFlashToken > 0) {
      showStepConfirmed = true
      delay(480L)
      showStepConfirmed = false
    }
  }

  val relevantLetter = if (trip.phase == TripPhase.AT_STOP) leg.fromStopLetter else leg.toStopLetter
  val rawPrimaryTitle = when (trip.phase) {
    TripPhase.WALKING -> leg.toName
    TripPhase.AT_STOP -> leg.fromName
    TripPhase.ON_BOARD -> leg.toName
    TripPhase.ARRIVED -> trip.journey.destination.name
  }
  val primaryTitle = TransitEngine.stripRedundantStopSuffix(
    TransitEngine.shortenStationName(rawPrimaryTitle),
    relevantLetter
  )

  val liveMetres = trip.liveRemainingLegMetres ?: leg.distanceMetres
  val liveStops = trip.liveRemainingStops ?: (leg.intermediateStops.size + 1)
  val legStartPt = leg.path.firstOrNull()
  val gpsNearActiveLeg = trip.liveGps != null &&
    (legStartPt == null || TransitEngine.haversineMetres(trip.liveGps, legStartPt) <= 2500)

  val metricSub = when (trip.phase) {
    TripPhase.WALKING -> {
      val distLabel = liveMetres?.let { TransitEngine.formatDistance(it) }
      if (distLabel != null) {
        if (gpsNearActiveLeg) "$distLabel remaining · Live GPS" else "$distLabel remaining"
      } else {
        "${leg.durationMinutes}′ walk"
      }
    }
    TripPhase.AT_STOP -> {
      val distPart = liveMetres?.takeIf { it > 35 }?.let { "${TransitEngine.formatDistance(it)} · " }.orEmpty()
      val dirPart = leg.towards?.let { "→ $it" } ?: "Board ${leg.lineLabel}"
      "$distPart$dirPart"
    }
    TripPhase.ON_BOARD -> {
      val distPart = liveMetres?.takeIf { it > 60 }?.let { " · ${TransitEngine.formatDistance(it)}" }.orEmpty()
      "$liveStops ${if (liveStops == 1) "stop" else "stops"} left$distPart"
    }
    TripPhase.ARRIVED -> "Arrived"
  }

  val actionWord = when (trip.phase) {
    TripPhase.WALKING -> if (isLast) "Arrived" else "At stop"
    TripPhase.AT_STOP -> "On board"
    TripPhase.ON_BOARD -> if (isLast) "Arrived" else "Got off"
    TripPhase.ARRIVED -> "Done"
  }

  val stepKey = "${trip.legIndex}-${trip.phase.name}"
  val ctaBg by animateColorAsState(
    targetValue = if (showStepConfirmed) StatusClear else palette.primaryActionBg,
    animationSpec = tween(220),
    label = "cta_confirm_bg"
  )
  val ctaInk by animateColorAsState(
    targetValue = if (showStepConfirmed) Color.White else palette.primaryActionText,
    animationSpec = tween(220),
    label = "cta_confirm_ink"
  )

  DraggableSheetSurface(
    expanded = expanded,
    expandedMaxHeight = expandedMaxHeight,
    onSetExpanded = onSetExpanded,
    onDraggingChanged = onDraggingChanged,
    dragHeaderContent = {
      // Actionable Reroute / Disruption Recovery Panel
      AnimatedVisibility(
        visible = trip.rerouteNotice != null,
        enter = fadeIn(tween(220)) + expandVertically(spring(dampingRatio = 0.85f)),
        exit = fadeOut(tween(150)) + shrinkVertically(tween(150))
      ) {
        trip.rerouteNotice?.let { notice ->
          val bg = if (notice.isFailure) palette.warnSurface else palette.clearSurface
          val accent = if (notice.isFailure) StatusWarn else StatusClear
          Column(
            modifier = Modifier
              .fillMaxWidth()
              .clip(RoundedCornerShape(14.dp))
              .background(bg)
              .border(1.dp, accent, RoundedCornerShape(14.dp))
              .padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
          ) {
            Row(
              modifier = Modifier.fillMaxWidth(),
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.SpaceBetween
            ) {
              Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier.weight(1f)
              ) {
                Icon(
                  imageVector = if (notice.isFailure) Icons.Rounded.WarningAmber else Icons.Rounded.CheckCircleOutline,
                  contentDescription = null,
                  tint = accent,
                  modifier = Modifier.size(16.dp)
                )
                Text(
                  text = notice.headline,
                  style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
                  color = accent,
                  maxLines = 1,
                  overflow = TextOverflow.Ellipsis
                )
              }
              notice.timeDelta?.let { td ->
                Text(
                  text = td,
                  style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                  color = palette.text,
                  modifier = Modifier.padding(horizontal = 6.dp)
                )
              }
              Box(
                modifier = Modifier
                  .size(32.dp)
                  .clip(CircleShape)
                  .waylineTactileClick(haptic = false, onClick = onDismissNotice)
                  .semantics { contentDescription = "Dismiss route notice" },
                contentAlignment = Alignment.Center
              ) {
                Icon(
                  imageVector = Icons.Rounded.Close,
                  contentDescription = null,
                  tint = palette.subtle,
                  modifier = Modifier.size(16.dp)
                )
              }
            }
            if (notice.detail.isNotBlank()) {
              Text(
                text = notice.detail,
                style = MaterialTheme.typography.labelSmall,
                color = palette.text
              )
            }
            if (!notice.isFailure && notice.replacementJourney != null) {
              Box(
                modifier = Modifier
                  .fillMaxWidth()
                  .clip(RoundedCornerShape(10.dp))
                  .background(palette.sheet)
                  .padding(10.dp)
              ) {
                ProportionalJourneyBar(journey = notice.replacementJourney)
              }
              Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(
                  modifier = Modifier
                    .heightIn(min = 36.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(StatusClear)
                    .waylineTactileClick(onClick = onDismissNotice)
                    .padding(horizontal = 14.dp, vertical = 8.dp),
                  contentAlignment = Alignment.Center
                ) {
                  Text(
                    "Use new route",
                    style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                    color = Color.White
                  )
                }
                if (notice.previousJourney != null && !notice.wasBlocking) {
                  Box(
                    modifier = Modifier
                      .heightIn(min = 36.dp)
                      .clip(RoundedCornerShape(10.dp))
                      .background(palette.sheet)
                      .waylineTactileClick(onClick = onRevertReroute)
                      .padding(horizontal = 14.dp, vertical = 8.dp),
                    contentAlignment = Alignment.Center
                  ) {
                    Text(
                      "Keep previous",
                      style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                      color = palette.text
                    )
                  }
                }
              }
            }
            if (notice.isFailure) {
              Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(
                  modifier = Modifier
                    .heightIn(min = 36.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(palette.sheet)
                    .waylineTactileClick(onClick = onReroute)
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                  contentAlignment = Alignment.Center
                ) {
                  Text("Retry", style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold), color = palette.text)
                }
                if (hasAlternatives) {
                  Box(
                    modifier = Modifier
                      .heightIn(min = 36.dp)
                      .clip(RoundedCornerShape(10.dp))
                      .background(palette.sheet)
                      .waylineTactileClick(onClick = onOpenAlternatives)
                      .padding(horizontal = 12.dp, vertical = 8.dp),
                    contentAlignment = Alignment.Center
                  ) {
                    Text("Alternatives", style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold), color = palette.text)
                  }
                }
              }
            }
          }
        }
      }

      // Morphing Next-Action Header (smoothly transitions between stages!)
      AnimatedContent(
        targetState = stepKey,
        transitionSpec = {
          (fadeIn(tween(220, easing = FastOutSlowInEasing)) +
            slideInVertically(tween(220, easing = FastOutSlowInEasing)) { it / 4 })
            .togetherWith(
              fadeOut(tween(140)) + slideOutVertically(tween(140)) { -it / 5 }
            )
            .using(SizeTransform(clip = false))
        },
        label = "active_step_header"
      ) { _ ->
        Row(
          modifier = Modifier.fillMaxWidth(),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.SpaceBetween
        ) {
          Row(
            modifier = Modifier.weight(1f),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
          ) {
            if (relevantLetter != null) {
              LondonStopDisc(letter = relevantLetter, minHeight = 32.dp)
            } else {
              LineColorPill(label = leg.lineLabel, mode = leg.mode, colorHex = leg.colorHex)
            }

            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
              Text(
                text = primaryTitle,
                style = MaterialTheme.typography.headlineSmall,
                color = palette.text,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
              )
              Text(
                text = metricSub,
                style = MaterialTheme.typography.labelMedium,
                color = if (gpsNearActiveLeg) LiveGpsBlue else palette.subtle,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
              )
            }
          }

          Spacer(modifier = Modifier.width(10.dp))

          Column(horizontalAlignment = Alignment.End) {
            Text(
              text = "${trip.remainingMinutes}′",
              style = MaterialTheme.typography.headlineSmall,
              color = palette.text
            )
            Text(
              text = TransitEngine.formatClockTime(trip.journey.arriveTime),
              style = MaterialTheme.typography.labelSmall,
              color = palette.subtle
            )
          }
        }
      }

      // Live street-level walking turn-by-turn banner
      if (leg.mode == TransportMode.WALK && leg.walkSteps.isNotEmpty()) {
        val stepIdx = (trip.activeWalkStepIndex ?: 0).coerceIn(0, leg.walkSteps.lastIndex)
        ActiveWalkTurnStrip(
          step = leg.walkSteps[stepIdx],
          nextStep = leg.walkSteps.getOrNull(stepIdx + 1)
        )
      }

      // Honest Underground Tube Estimate + 1-Tap Station Sync Strip (capped width so text never crushes!)
      if (
        trip.phase == TripPhase.ON_BOARD &&
        Navigation3DEngine.isRailMode(leg.mode) &&
        trip.positionSource == PositionSource.ESTIMATED_UNDERGROUND
      ) {
        val pose = Navigation3DEngine.resolveActiveVehiclePose(leg, trip, System.currentTimeMillis())
        val nextName = TransitEngine.shortenStationName(pose?.nextStopName ?: leg.toName)
        val nextIdx = pose?.nextStopIndex
        Row(
          modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(palette.gpsSurface)
            .border(1.dp, LiveGpsBlue.copy(alpha = 0.40f), RoundedCornerShape(12.dp))
            .padding(horizontal = 12.dp, vertical = 8.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.SpaceBetween
        ) {
          Text(
            text = "Tunnel est. · Next: $nextName",
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
            color = palette.text,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f)
          )
          if (nextIdx != null) {
            Spacer(modifier = Modifier.width(8.dp))
            Box(
              modifier = Modifier
                .widthIn(max = 148.dp)
                .heightIn(min = 34.dp)
                .clip(RoundedCornerShape(9.dp))
                .background(LiveGpsBlue)
                .waylineTactileClick { onSyncStop(nextIdx) }
                .padding(horizontal = 10.dp, vertical = 6.dp),
              contentAlignment = Alignment.Center
            ) {
              Text(
                text = "At $nextName",
                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                color = Color.White,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
              )
            }
          }
        }
      }

      // Urban-canyon weak GPS banner when accuracy > 45m
      if (trip.gpsLowAccuracy && trip.gpsAccuracyMetres != null) {
        Row(
          modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(palette.warnSurface)
            .padding(horizontal = 12.dp, vertical = 8.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
          Icon(
            imageVector = Icons.Rounded.WarningAmber,
            contentDescription = null,
            tint = StatusWarn,
            modifier = Modifier.size(15.dp)
          )
          Text(
            text = "Weak GPS (±${trip.gpsAccuracyMetres}m) · confirm steps manually if underground",
            style = MaterialTheme.typography.labelSmall,
            color = StatusWarn
          )
        }
      }

      ProportionalJourneyBar(
        journey = trip.journey,
        activeLegIndex = trip.legIndex,
        activeLegProgress = trip.legProgressFraction
      )
    },
    expandableContent = {
      if (leg.mode.isTransit && trip.phase != TripPhase.ON_BOARD) {
        Column(
          modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(palette.elevated)
            .padding(12.dp),
          verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
          Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
          ) {
            Text(
              text = "Live arrivals",
              style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
              color = palette.text
            )
            val freshText = when {
              !isOnline -> "Offline · outdated"
              trip.arrivalsUpdatedAtMs > 0L -> "Updated ${formatEpochClock(trip.arrivalsUpdatedAtMs)}"
              else -> "Checking TfL…"
            }
            Text(
              text = freshText,
              style = MaterialTheme.typography.labelSmall,
              color = if (isOnline) palette.subtle else StatusWarn
            )
          }

          if (trip.liveArrivals.isEmpty()) {
            Text(
              text = if (isOnline) "No live countdown available right now" else "Reconnect for live countdowns",
              style = MaterialTheme.typography.labelSmall,
              color = palette.subtle
            )
          } else {
            trip.liveArrivals.take(4).forEach { arr ->
              Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
              ) {
                Row(
                  verticalAlignment = Alignment.CenterVertically,
                  horizontalArrangement = Arrangement.spacedBy(8.dp),
                  modifier = Modifier.weight(1f)
                ) {
                  LineColorPill(label = arr.lineName, mode = arr.mode, colorHex = arr.colorHex)
                  Text(
                    text = arr.destination,
                    style = MaterialTheme.typography.labelMedium,
                    color = palette.text,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                  )
                }
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                  text = arr.countdownLabel,
                  style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
                  color = StatusClear
                )
              }
            }
          }
        }
      }

      VerticalTubeSpine(
        legs = trip.journey.legs,
        activeLegIndex = trip.legIndex,
        activeWalkStepIndex = trip.activeWalkStepIndex,
        confirmedStopIndex = trip.confirmedStopIndex,
        onSyncStop = if (trip.phase == TripPhase.ON_BOARD && Navigation3DEngine.isRailMode(leg.mode)) {
          onSyncStop
        } else {
          null
        }
      )
    },
    footerContent = {
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically
      ) {
        Box(
          modifier = Modifier
            .size(48.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(palette.elevated)
            .waylineTactileClick(onClick = onRequestExit)
            .semantics { contentDescription = "End trip" },
          contentAlignment = Alignment.Center
        ) {
          Icon(
            imageVector = Icons.Rounded.Close,
            contentDescription = null,
            tint = palette.subtle,
            modifier = Modifier.size(19.dp)
          )
        }

        Box(
          modifier = Modifier
            .size(48.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(palette.elevated)
            .waylineTactileClick {
              rerouteSpinCount += 1
              onReroute()
            }
            .semantics { contentDescription = "Recalculate route" },
          contentAlignment = Alignment.Center
        ) {
          Icon(
            imageVector = Icons.Rounded.Refresh,
            contentDescription = null,
            tint = palette.text,
            modifier = Modifier
              .size(19.dp)
              .graphicsLayer { rotationZ = rerouteRotation }
          )
        }

        Box(
          modifier = Modifier
            .size(48.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(palette.elevated)
            .waylineTactileClick(onClick = onToggleExpanded)
            .semantics { contentDescription = if (expanded) "Hide full journey" else "Show full journey" },
          contentAlignment = Alignment.Center
        ) {
          Icon(
            imageVector = if (expanded) Icons.Rounded.ExpandMore else Icons.Rounded.ExpandLess,
            contentDescription = null,
            tint = palette.text,
            modifier = Modifier.size(20.dp)
          )
        }

        Box(
          modifier = Modifier
            .weight(1f)
            .height(48.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(ctaBg)
            .waylineTactileClick(pressedScale = 0.95f) {
              stepFlashToken += 1
              onAdvance()
            },
          contentAlignment = Alignment.Center
        ) {
          AnimatedContent(
            targetState = actionWord,
            transitionSpec = {
              (fadeIn(tween(180)) + scaleIn(initialScale = 0.92f, animationSpec = tween(180)))
                .togetherWith(fadeOut(tween(120)) + scaleOut(targetScale = 0.95f, animationSpec = tween(120)))
            },
            label = "active_cta_label"
          ) { label ->
            Row(
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
              AnimatedVisibility(visible = showStepConfirmed) {
                Icon(
                  imageVector = Icons.Rounded.Check,
                  contentDescription = null,
                  tint = ctaInk,
                  modifier = Modifier.size(17.dp)
                )
              }
              Text(
                text = label,
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                color = ctaInk
              )
            }
          }
        }
      }
    }
  )
}

@Composable
internal fun ArrivedMinimalCard(
  destinationName: String,
  minutes: Int,
  reducedMotion: Boolean = false,
  onSaveSlot: (SavedSlot) -> Unit,
  onDone: () -> Unit
) {
  val palette = LocalWaylinePalette.current
  var savedSlots by remember { mutableStateOf(setOf<SavedSlot>()) }
  var appeared by remember { mutableStateOf(reducedMotion) }

  LaunchedEffect(Unit) {
    if (!reducedMotion) {
      appeared = true
    }
  }

  val badgeScale by animateFloatAsState(
    targetValue = if (appeared) 1f else 0.45f,
    animationSpec = spring(
      dampingRatio = 0.56f,
      stiffness = Spring.StiffnessMediumLow
    ),
    label = "arrived_badge_scale"
  )

  Surface(
    modifier = Modifier.fillMaxWidth(),
    shape = RoundedCornerShape(26.dp),
    color = palette.sheet,
    border = BorderStroke(1.dp, palette.hairline),
    shadowElevation = 16.dp
  ) {
    Column(
      modifier = Modifier.padding(16.dp),
      verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
      Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
      ) {
        Row(
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(12.dp),
          modifier = Modifier.weight(1f)
        ) {
          Box(
            modifier = Modifier
              .size(38.dp)
              .graphicsLayer {
                scaleX = badgeScale
                scaleY = badgeScale
              }
              .clip(CircleShape)
              .background(palette.clearSurface)
              .border(1.5.dp, StatusClear.copy(alpha = 0.45f), CircleShape),
            contentAlignment = Alignment.Center
          ) {
            Icon(
              imageVector = Icons.Rounded.Check,
              contentDescription = "Arrived",
              tint = StatusClear,
              modifier = Modifier.size(20.dp)
            )
          }
          Column(modifier = Modifier.weight(1f)) {
            Text(
              text = "Destination reached",
              style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
              color = StatusClear
            )
            Text(
              text = destinationName,
              style = MaterialTheme.typography.headlineSmall,
              color = palette.text,
              maxLines = 1,
              overflow = TextOverflow.Ellipsis
            )
          }
        }
        Spacer(modifier = Modifier.width(8.dp))
        Text(
          text = "$minutes min trip",
          style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
          color = palette.subtle
        )
      }

      Row(
        modifier = Modifier
          .fillMaxWidth()
          .horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(8.dp)
      ) {
        listOf(
          SavedSlot.HOME to "Home",
          SavedSlot.UNI to "Uni",
          SavedSlot.WORK to "Work",
          SavedSlot.CUSTOM to "Save"
        ).forEach { (slot, label) ->
          val active = slot in savedSlots
          val chipBg by animateColorAsState(
            targetValue = if (active) palette.clearSurface else palette.elevated,
            animationSpec = tween(200),
            label = "save_chip_bg"
          )
          Row(
            modifier = Modifier
              .height(40.dp)
              .clip(RoundedCornerShape(12.dp))
              .background(chipBg)
              .waylineTactileClick {
                savedSlots = savedSlots + slot
                onSaveSlot(slot)
              }
              .padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp)
          ) {
            Icon(
              imageVector = if (active) Icons.Rounded.Check else Icons.Rounded.BookmarkBorder,
              contentDescription = null,
              tint = if (active) StatusClear else palette.subtle,
              modifier = Modifier.size(15.dp)
            )
            Text(
              text = if (active) "Saved" else label,
              style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
              color = if (active) StatusClear else palette.text
            )
          }
        }
      }

      Box(
        modifier = Modifier
          .fillMaxWidth()
          .height(48.dp)
          .clip(RoundedCornerShape(15.dp))
          .background(palette.primaryActionBg)
          .waylineTactileClick(pressedScale = 0.95f, onClick = onDone),
        contentAlignment = Alignment.Center
      ) {
        Text(
          text = "Done",
          style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
          color = palette.primaryActionText
        )
      }
    }
  }
}
