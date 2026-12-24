package uk.wayline.app.ui

import android.Manifest
import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.DirectionsWalk
import androidx.compose.material.icons.automirrored.rounded.HelpOutline
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckCircleOutline
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.CloudOff
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.MyLocation
import androidx.compose.material.icons.rounded.Navigation
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.School
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SwapVert
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material.icons.rounded.WorkOutline
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import java.text.SimpleDateFormat
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Date
import java.util.Locale
import uk.wayline.app.domain.ActiveTripState
import uk.wayline.app.domain.DepartureMode
import uk.wayline.app.domain.JourneyModel
import uk.wayline.app.domain.Navigation3DEngine
import uk.wayline.app.domain.NearbyStopModel
import uk.wayline.app.domain.PlaceItem
import uk.wayline.app.domain.PositionSource
import uk.wayline.app.domain.RouteFilter
import uk.wayline.app.domain.SavedSlot
import uk.wayline.app.domain.StopBoardModel
import uk.wayline.app.domain.StopHealth
import uk.wayline.app.domain.ThemeMode
import uk.wayline.app.domain.TransitEngine
import uk.wayline.app.domain.TransportMode
import uk.wayline.app.domain.TripPhase
import uk.wayline.app.ui.components.ActiveWalkTurnStrip
import uk.wayline.app.ui.components.ClosureDetourStrip
import uk.wayline.app.ui.components.FareBadge
import uk.wayline.app.ui.components.LineColorPill
import uk.wayline.app.ui.components.LondonStopDisc
import uk.wayline.app.ui.components.ModeColorDots
import uk.wayline.app.ui.components.ProportionalJourneyBar
import uk.wayline.app.ui.components.VerticalTubeSpine
import uk.wayline.app.ui.map.LondonMapCanvas
import uk.wayline.app.ui.theme.LiveGpsBlue
import uk.wayline.app.ui.theme.LocalWaylinePalette
import uk.wayline.app.ui.theme.StatusClear
import uk.wayline.app.ui.theme.StatusClosed
import uk.wayline.app.ui.theme.StatusWarn


/**
 * Reusable swipe-up / swipe-down + tap drag handle for expandable cards (44dp accessible hit area).
 */
@Composable
private fun ExpandableCardHandle(
  expanded: Boolean,
  onSetExpanded: (Boolean) -> Unit,
  onToggle: () -> Unit
) {
  val palette = LocalWaylinePalette.current
  var dragAccum by remember { mutableFloatStateOf(0f) }

  Box(
    modifier = Modifier
      .fillMaxWidth()
      .height(26.dp)
      .clickable(onClick = onToggle)
      .pointerInput(expanded) {
        detectVerticalDragGestures(
          onDragStart = { dragAccum = 0f },
          onVerticalDrag = { _, dragAmount -> dragAccum += dragAmount },
          onDragEnd = {
            if (dragAccum < -28f) onSetExpanded(true)
            else if (dragAccum > 28f) onSetExpanded(false)
          }
        )
      }
      .semantics {
        contentDescription = if (expanded) "Collapse route details" else "Expand full route details"
      },
    contentAlignment = Alignment.Center
  ) {
    Box(
      modifier = Modifier
        .width(42.dp)
        .height(4.dp)
        .clip(CircleShape)
        .background(palette.hairline)
    )
  }
}

/**
 * STATE 3: Fully Expandable Solid Opaque Route Preview Dock (expands up to 54% height + drag gesture!).
 */
@Composable
internal fun RoutePreviewDock(
  journey: JourneyModel,
  scheduleLabel: String?,
  alternativesCount: Int,
  spineExpanded: Boolean,
  expandedMaxHeight: Dp,
  onBack: () -> Unit,
  onSetExpanded: (Boolean) -> Unit,
  onToggleSpine: () -> Unit,
  onReplay: () -> Unit,
  onOpenAlternatives: () -> Unit,
  onStart: () -> Unit
) {
  val palette = LocalWaylinePalette.current

  Surface(
    modifier = Modifier.fillMaxWidth(),
    shape = RoundedCornerShape(26.dp),
    color = palette.sheet,
    border = BorderStroke(1.dp, palette.hairline),
    shadowElevation = 16.dp
  ) {
    Column(
      modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 6.dp, bottom = 16.dp),
      verticalArrangement = Arrangement.spacedBy(11.dp)
    ) {
      ExpandableCardHandle(
        expanded = spineExpanded,
        onSetExpanded = onSetExpanded,
        onToggle = onToggleSpine
      )

      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
      ) {
        Row(
          verticalAlignment = Alignment.Bottom,
          horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
          Box(
            modifier = Modifier
              .size(40.dp)
              .clip(CircleShape)
              .background(palette.elevated)
              .clickable(onClick = onBack),
            contentAlignment = Alignment.Center
          ) {
            Icon(
              imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
              contentDescription = "Edit route",
              tint = palette.text,
              modifier = Modifier.size(19.dp)
            )
          }

          Row(verticalAlignment = Alignment.Bottom) {
            Text(
              text = "${journey.durationMinutes}",
              style = MaterialTheme.typography.displayMedium,
              color = palette.text
            )
            Text(
              text = " min",
              style = MaterialTheme.typography.titleMedium,
              color = palette.subtle
            )
          }

          Text(
            text = "· ${TransitEngine.formatClockTime(journey.arriveTime)}",
            style = MaterialTheme.typography.titleMedium,
            color = palette.subtle,
            modifier = Modifier.padding(bottom = 3.dp)
          )
        }

        Row(
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
          scheduleLabel?.let { sched ->
            Row(
              modifier = Modifier
                .clip(RoundedCornerShape(9.dp))
                .background(palette.gpsSurface)
                .clickable(onClick = onBack)
                .padding(horizontal = 8.dp, vertical = 5.dp),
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
                color = LiveGpsBlue
              )
            }
          }
          FareBadge(fare = journey.fare, compact = true)

          Box(
            modifier = Modifier
              .clip(RoundedCornerShape(9.dp))
              .background(palette.elevated)
              .border(1.dp, palette.hairline, RoundedCornerShape(9.dp))
              .padding(horizontal = 9.dp, vertical = 5.dp)
          ) {
            Text(
              text = journey.tag,
              style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
              color = palette.text
            )
          }

          Box(
            modifier = Modifier
              .size(38.dp)
              .clip(CircleShape)
              .background(palette.elevated)
              .clickable(onClick = onReplay)
              .semantics { contentDescription = "Replay route preview" },
            contentAlignment = Alignment.Center
          ) {
            Icon(
              imageVector = Icons.Rounded.Replay,
              contentDescription = null,
              tint = palette.subtle,
              modifier = Modifier.size(16.dp)
            )
          }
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

      if (journey.primaryReplacement == null) {
        journey.primaryAlert?.let { alert ->
          Row(
            modifier = Modifier
              .fillMaxWidth()
              .clip(RoundedCornerShape(11.dp))
              .background(palette.warnSurface)
              .border(1.dp, StatusWarn, RoundedCornerShape(11.dp))
              .padding(horizontal = 10.dp, vertical = 8.dp),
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
              color = StatusWarn
            )
            Text(
              text = alert.summary,
              style = MaterialTheme.typography.labelSmall,
              color = palette.text,
              maxLines = 1,
              overflow = TextOverflow.Ellipsis,
              modifier = Modifier.weight(1f)
            )
          }
        }
      }

      // Explicit uncertainty indicator when live stop disruption feed could not confirm open status
      if (journey.hasUnverifiedStops) {
        Row(
          modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(palette.elevated)
            .padding(horizontal = 10.dp, vertical = 6.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
          Icon(
            imageVector = Icons.AutoMirrored.Rounded.HelpOutline,
            contentDescription = null,
            tint = palette.subtle,
            modifier = Modifier.size(14.dp)
          )
          Text(
            text = "Live stop status unverified · check stop signage",
            style = MaterialTheme.typography.labelSmall,
            color = palette.subtle
          )
        }
      }

      // Fully Expandable Tube-Style Journey Spine (up to 54% screen height!)
      AnimatedVisibility(visible = spineExpanded) {
        Column(
          modifier = Modifier
            .fillMaxWidth()
            .heightIn(max = expandedMaxHeight)
            .verticalScroll(rememberScrollState())
            .padding(vertical = 4.dp)
        ) {
          VerticalTubeSpine(legs = journey.legs)
        }
      }

      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically
      ) {
        Row(
          modifier = Modifier
            .height(48.dp)
            .clip(RoundedCornerShape(15.dp))
            .background(palette.elevated)
            .clickable(onClick = onToggleSpine)
            .padding(horizontal = 14.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(4.dp)
        ) {
          Icon(
            imageVector = if (spineExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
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
              .clickable(onClick = onOpenAlternatives)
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
            .clickable(onClick = onStart),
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
  }
}

/**
 * STATE 4: Fully Expandable Solid Opaque Active Turn-by-Turn HUD
 * Drag up or tap handle to inspect full upcoming legs, intermediate stops, live arrivals & disruptions!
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

  val primaryTitle = when (trip.phase) {
    TripPhase.WALKING -> leg.toName
    TripPhase.AT_STOP -> leg.fromName
    TripPhase.ON_BOARD -> leg.toName
    TripPhase.ARRIVED -> trip.journey.destination.name
  }

  val liveMetres = trip.liveRemainingLegMetres ?: leg.distanceMetres
  val liveStops = trip.liveRemainingStops ?: (leg.intermediateStops.size + 1)

  val metricSub = when (trip.phase) {
    TripPhase.WALKING -> {
      val distLabel = liveMetres?.let { TransitEngine.formatDistance(it) }
      if (distLabel != null) "$distLabel remaining · Live GPS" else "${leg.durationMinutes}′ walk"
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

  Surface(
    modifier = Modifier.fillMaxWidth(),
    shape = RoundedCornerShape(26.dp),
    color = palette.sheet,
    border = BorderStroke(1.dp, palette.hairline),
    shadowElevation = 16.dp
  ) {
    Column(
      modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 6.dp, bottom = 16.dp),
      verticalArrangement = Arrangement.spacedBy(11.dp)
    ) {
      ExpandableCardHandle(
        expanded = expanded,
        onSetExpanded = onSetExpanded,
        onToggle = onToggleExpanded
      )

      // Actionable Reroute / Disruption Recovery Panel
      trip.rerouteNotice?.let { notice ->
        val bg = if (notice.isFailure) palette.warnSurface else palette.clearSurface
        val accent = if (notice.isFailure) StatusWarn else StatusClear
        Column(
          modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(bg)
            .border(1.dp, accent, RoundedCornerShape(12.dp))
            .padding(10.dp),
          verticalArrangement = Arrangement.spacedBy(6.dp)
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
                color = palette.text
              )
            }
            Box(
              modifier = Modifier
                .size(28.dp)
                .clip(CircleShape)
                .clickable(onClick = onDismissNotice)
                .semantics { contentDescription = "Dismiss route notice" },
              contentAlignment = Alignment.Center
            ) {
              Icon(
                imageVector = Icons.Rounded.Close,
                contentDescription = null,
                tint = palette.subtle,
                modifier = Modifier.size(15.dp)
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
                .padding(8.dp)
            ) {
              ProportionalJourneyBar(journey = notice.replacementJourney)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
              Box(
                modifier = Modifier
                  .clip(RoundedCornerShape(9.dp))
                  .background(StatusClear)
                  .clickable(onClick = onDismissNotice)
                  .padding(horizontal = 12.dp, vertical = 7.dp)
              ) {
                Text(
                  "Use new route",
                  style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                  color = androidx.compose.ui.graphics.Color.White
                )
              }
              if (notice.previousJourney != null && !notice.wasBlocking) {
                Box(
                  modifier = Modifier
                    .clip(RoundedCornerShape(9.dp))
                    .background(palette.sheet)
                    .clickable(onClick = onRevertReroute)
                    .padding(horizontal = 12.dp, vertical = 7.dp)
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
                  .clip(RoundedCornerShape(8.dp))
                  .background(palette.sheet)
                  .clickable(onClick = onReroute)
                  .padding(horizontal = 10.dp, vertical = 6.dp)
              ) {
                Text("Retry", style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold), color = palette.text)
              }
              if (hasAlternatives) {
                Box(
                  modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .background(palette.sheet)
                    .clickable(onClick = onOpenAlternatives)
                    .padding(horizontal = 10.dp, vertical = 6.dp)
                ) {
                  Text("Alternatives", style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold), color = palette.text)
                }
              }
            }
          }
        }
      }

      Row(
        modifier = Modifier
          .fillMaxWidth()
          .clickable(onClick = onToggleExpanded),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
      ) {
        Row(
          modifier = Modifier.weight(1f),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
          val relevantLetter = if (trip.phase == TripPhase.AT_STOP) leg.fromStopLetter else leg.toStopLetter
          if (relevantLetter != null) {
            LondonStopDisc(letter = relevantLetter, modifier = Modifier.size(34.dp))
          } else {
            LineColorPill(label = leg.lineLabel, mode = leg.mode, colorHex = leg.colorHex)
          }

          Column(modifier = Modifier.weight(1f)) {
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
              color = if (trip.liveGps != null) LiveGpsBlue else palette.subtle,
              maxLines = 1,
              overflow = TextOverflow.Ellipsis
            )
          }
        }

        Spacer(modifier = Modifier.width(8.dp))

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

      // Live street-level walking turn-by-turn banner
      if (leg.mode == TransportMode.WALK && leg.walkSteps.isNotEmpty()) {
        val stepIdx = (trip.activeWalkStepIndex ?: 0).coerceIn(0, leg.walkSteps.lastIndex)
        ActiveWalkTurnStrip(
          step = leg.walkSteps[stepIdx],
          nextStep = leg.walkSteps.getOrNull(stepIdx + 1)
        )
      }

      // Honest Underground Tube Estimate + 1-Tap Station Sync Strip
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
            .padding(horizontal = 10.dp, vertical = 7.dp),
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
                .clip(RoundedCornerShape(8.dp))
                .background(LiveGpsBlue)
                .clickable { onSyncStop(nextIdx) }
                .padding(horizontal = 9.dp, vertical = 5.dp)
            ) {
              Text(
                text = "At $nextName",
                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                color = androidx.compose.ui.graphics.Color.White,
                maxLines = 1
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
            .padding(horizontal = 10.dp, vertical = 6.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
          Icon(
            imageVector = Icons.Rounded.WarningAmber,
            contentDescription = null,
            tint = StatusWarn,
            modifier = Modifier.size(14.dp)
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

      // Expandable Full Active Journey & Live Arrivals Drawer (up to 54% screen height!)
      AnimatedVisibility(visible = expanded) {
        Column(
          modifier = Modifier
            .fillMaxWidth()
            .heightIn(max = expandedMaxHeight)
            .verticalScroll(rememberScrollState()),
          verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
          // Live Arrivals section with freshness timestamp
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
        }
      }

      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically
      ) {
        Box(
          modifier = Modifier
            .size(48.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(palette.elevated)
            .clickable(onClick = onRequestExit)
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
            .clickable(onClick = onReroute)
            .semantics { contentDescription = "Recalculate route" },
          contentAlignment = Alignment.Center
        ) {
          Icon(
            imageVector = Icons.Rounded.Refresh,
            contentDescription = null,
            tint = palette.text,
            modifier = Modifier.size(19.dp)
          )
        }

        Box(
          modifier = Modifier
            .size(48.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(palette.elevated)
            .clickable(onClick = onToggleExpanded)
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
            .background(palette.primaryActionBg)
            .clickable(onClick = onAdvance),
          contentAlignment = Alignment.Center
        ) {
          Text(
            text = actionWord,
            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
            color = palette.primaryActionText
          )
        }
      }
    }
  }
}

@Composable
internal fun ArrivedMinimalCard(
  destinationName: String,
  minutes: Int,
  onSaveSlot: (SavedSlot) -> Unit,
  onDone: () -> Unit
) {
  val palette = LocalWaylinePalette.current
  var savedSlot by remember { mutableStateOf<SavedSlot?>(null) }

  Surface(
    modifier = Modifier.fillMaxWidth(),
    shape = RoundedCornerShape(26.dp),
    color = palette.sheet,
    border = BorderStroke(1.dp, palette.hairline),
    shadowElevation = 16.dp
  ) {
    Column(
      modifier = Modifier.padding(18.dp),
      verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
      Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
      ) {
        Row(
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(10.dp),
          modifier = Modifier.weight(1f)
        ) {
          Box(
            modifier = Modifier
              .size(32.dp)
              .clip(CircleShape)
              .background(palette.clearSurface),
            contentAlignment = Alignment.Center
          ) {
            Icon(
              imageVector = Icons.Rounded.Check,
              contentDescription = null,
              tint = StatusClear,
              modifier = Modifier.size(18.dp)
            )
          }
          Text(
            text = destinationName,
            style = MaterialTheme.typography.headlineSmall,
            color = palette.text,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
          )
        }
        Text(
          text = "${minutes}m",
          style = MaterialTheme.typography.titleMedium,
          color = palette.subtle
        )
      }

      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp)
      ) {
        listOf(
          SavedSlot.HOME to "Home",
          SavedSlot.UNI to "Uni",
          SavedSlot.WORK to "Work",
          SavedSlot.CUSTOM to "Save"
        ).forEach { (slot, label) ->
          val active = savedSlot == slot
          Row(
            modifier = Modifier
              .height(40.dp)
              .clip(RoundedCornerShape(10.dp))
              .background(if (active) palette.clearSurface else palette.elevated)
              .clickable {
                savedSlot = slot
                onSaveSlot(slot)
              }
              .padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp)
          ) {
            Icon(
              imageVector = if (active) Icons.Rounded.Check else Icons.Rounded.BookmarkBorder,
              contentDescription = null,
              tint = if (active) StatusClear else palette.subtle,
              modifier = Modifier.size(14.dp)
            )
            Text(
              text = label,
              style = MaterialTheme.typography.labelSmall,
              color = if (active) StatusClear else palette.text
            )
          }
        }
      }

      Box(
        modifier = Modifier
          .fillMaxWidth()
          .height(48.dp)
          .clip(RoundedCornerShape(14.dp))
          .background(palette.primaryActionBg)
          .clickable(onClick = onDone),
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
