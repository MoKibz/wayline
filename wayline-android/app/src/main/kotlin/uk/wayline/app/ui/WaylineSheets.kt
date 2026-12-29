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
import androidx.compose.foundation.interaction.MutableInteractionSource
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
import uk.wayline.app.domain.NearbyStopModel
import uk.wayline.app.domain.PlaceItem
import uk.wayline.app.domain.RewardLiveConfig
import uk.wayline.app.domain.RewardZoneEngine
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
 * OVERLAY 1: Fully Scrollable Alternatives Comparison Sheet (expands up to 80% height!).
 */
@Composable
internal fun AlternativesSheet(
  alternatives: List<JourneyModel>,
  maxHeight: Dp,
  onPick: (JourneyModel) -> Unit
) {
  val palette = LocalWaylinePalette.current
  Column(
    modifier = Modifier
      .fillMaxWidth()
      .heightIn(max = maxHeight)
      .navigationBarsPadding()
  ) {
    Text(
      text = "Alternative routes",
      style = MaterialTheme.typography.titleLarge,
      color = palette.text,
      modifier = Modifier.padding(horizontal = 18.dp, vertical = 6.dp)
    )

    LazyColumn(
      modifier = Modifier.fillMaxWidth(),
      contentPadding = PaddingValues(horizontal = 18.dp, vertical = 10.dp),
      verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
      items(alternatives, key = { it.id }) { alt ->
        Column(
          modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(palette.elevated)
            .border(1.dp, palette.hairline, RoundedCornerShape(18.dp))
            .clickable { onPick(alt) }
            .padding(14.dp),
          verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
          Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
          ) {
            Row(
              modifier = Modifier.weight(1f),
              verticalAlignment = Alignment.Bottom,
              horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
              Text(
                text = "${alt.durationMinutes} min",
                style = MaterialTheme.typography.headlineSmall,
                color = palette.text,
                maxLines = 1
              )
              Text(
                text = "· ${TransitEngine.formatClockTime(alt.arriveTime)}",
                style = MaterialTheme.typography.labelMedium,
                color = palette.subtle,
                maxLines = 1
              )
            }
            Spacer(modifier = Modifier.width(8.dp))
            Row(
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
              FareBadge(fare = alt.fare, compact = true)
              Text(
                text = alt.deltaLabel.ifBlank { alt.tag },
                style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
                color = palette.text,
                maxLines = 1
              )
            }
          }

          Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            val changeStr = if (alt.changes == 0) "Direct" else "${alt.changes} ${if (alt.changes == 1) "change" else "changes"}"
            Text(text = changeStr, style = MaterialTheme.typography.labelSmall, color = palette.subtle)
            Text(text = "· ${alt.walkMinutes}m walk", style = MaterialTheme.typography.labelSmall, color = palette.subtle)
            alt.primaryAlert?.let { alert ->
              Text(
                text = "· ${alert.shortTag}",
                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                color = StatusWarn
              )
            }
          }

          ProportionalJourneyBar(journey = alt)
        }
      }
    }
  }
}

private enum class DisruptionBoardTab(val label: String) {
  ALL("All"),
  ALERTS("Disrupted"),
  TUBE("Tube"),
  RAIL("Rail"),
  BUS("Bus")
}

/**
 * OVERLAY 2: Full-Expansion Live Disruption Explorer with Mode Filters + WCAG Status Icons!
 */
@Composable
internal fun LineBoardSheet(
  state: WaylineUiState,
  maxHeight: Dp,
  onRefresh: () -> Unit
) {
  val palette = LocalWaylinePalette.current
  var selectedTab by remember { mutableStateOf(DisruptionBoardTab.ALL) }
  var expandedId by remember { mutableStateOf<String?>(null) }

  val filtered = remember(state.lineBoard, selectedTab) {
    when (selectedTab) {
      DisruptionBoardTab.ALL -> state.lineBoard
      DisruptionBoardTab.ALERTS -> state.lineBoard.filter { !it.isGoodService }
      DisruptionBoardTab.TUBE -> state.lineBoard.filter { it.mode == TransportMode.TUBE }
      DisruptionBoardTab.RAIL -> state.lineBoard.filter {
        it.mode == TransportMode.ELIZABETH || it.mode == TransportMode.OVERGROUND ||
          it.mode == TransportMode.DLR || it.mode == TransportMode.TRAM || it.mode == TransportMode.RAIL
      }
      DisruptionBoardTab.BUS -> state.lineBoard.filter { it.mode == TransportMode.BUS }
    }
  }

  Column(
    modifier = Modifier
      .fillMaxWidth()
      .heightIn(min = 340.dp, max = maxHeight)
      .navigationBarsPadding(),
    verticalArrangement = Arrangement.spacedBy(10.dp)
  ) {
    Row(
      modifier = Modifier
        .fillMaxWidth()
        .padding(horizontal = 18.dp),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.CenterVertically
    ) {
      Column {
        Text(
          text = "London status",
          style = MaterialTheme.typography.titleLarge,
          color = palette.text
        )
        val freshLabel = when {
          !state.isOnline -> "Offline · showing last snapshot"
          state.lineBoardUpdatedAtMs > 0L -> "Updated ${formatEpochClock(state.lineBoardUpdatedAtMs)}"
          else -> "Live TfL network"
        }
        Text(
          text = freshLabel,
          style = MaterialTheme.typography.labelSmall,
          color = if (state.isOnline) palette.subtle else StatusWarn
        )
      }

      Box(
        modifier = Modifier
          .size(40.dp)
          .clip(CircleShape)
          .background(palette.elevated)
          .clickable(onClick = onRefresh)
          .semantics { contentDescription = "Refresh London line status" },
        contentAlignment = Alignment.Center
      ) {
        Icon(
          imageVector = Icons.Rounded.Refresh,
          contentDescription = null,
          tint = palette.text,
          modifier = Modifier.size(18.dp)
        )
      }
    }

    Row(
      modifier = Modifier
        .fillMaxWidth()
        .horizontalScroll(rememberScrollState())
        .padding(horizontal = 18.dp),
      horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
      DisruptionBoardTab.entries.forEach { tab ->
        val selected = selectedTab == tab
        Box(
          modifier = Modifier
            .height(36.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(if (selected) palette.primaryActionBg else palette.elevated)
            .clickable { selectedTab = tab }
            .padding(horizontal = 12.dp),
          contentAlignment = Alignment.Center
        ) {
          Text(
            text = tab.label,
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
            color = if (selected) palette.primaryActionText else palette.subtle
          )
        }
      }
    }

    if (filtered.isEmpty()) {
      Box(
        modifier = Modifier
          .fillMaxWidth()
          .padding(24.dp),
        contentAlignment = Alignment.Center
      ) {
        Text(
          text = if (selectedTab == DisruptionBoardTab.ALERTS) "No active disruptions reported" else "No status items for this mode",
          style = MaterialTheme.typography.bodyMedium,
          color = palette.subtle
        )
      }
    } else {
      LazyColumn(
        modifier = Modifier.fillMaxWidth(),
        contentPadding = PaddingValues(start = 18.dp, end = 18.dp, bottom = 20.dp),
        verticalArrangement = Arrangement.spacedBy(7.dp)
      ) {
        items(filtered, key = { it.id }) { line ->
          Column(
            modifier = Modifier
              .fillMaxWidth()
              .clip(RoundedCornerShape(14.dp))
              .background(palette.elevated)
              .clickable(enabled = !line.detail.isNullOrBlank()) {
                expandedId = if (expandedId == line.id) null else line.id
              }
              .padding(horizontal = 12.dp, vertical = 12.dp)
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
                    .width(5.dp)
                    .height(22.dp)
                    .clip(CircleShape)
                    .background(androidx.compose.ui.graphics.Color(line.colorHex))
                )
                Column(modifier = Modifier.weight(1f)) {
                  Text(
                    text = line.name,
                    style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = palette.text,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                  )
                  if (line.affectsCurrentRoute && !line.isGoodService) {
                    Text(
                      text = "Affects your current route",
                      style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                      color = StatusWarn
                    )
                  }
                }
              }

              Spacer(modifier = Modifier.width(8.dp))

              Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp)
              ) {
                Icon(
                  imageVector = when {
                    line.isGoodService -> Icons.Rounded.CheckCircleOutline
                    line.severity <= 4 -> Icons.Rounded.ErrorOutline
                    else -> Icons.Rounded.WarningAmber
                  },
                  contentDescription = null,
                  tint = when {
                    line.isGoodService -> StatusClear
                    line.severity <= 4 -> StatusClosed
                    else -> StatusWarn
                  },
                  modifier = Modifier.size(14.dp)
                )
                Text(
                  text = line.statusTag,
                  style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                  color = when {
                    line.isGoodService -> StatusClear
                    line.severity <= 4 -> StatusClosed
                    else -> StatusWarn
                  }
                )
              }
            }

            if (expandedId == line.id && !line.detail.isNullOrBlank()) {
              Text(
                text = line.detail,
                style = MaterialTheme.typography.labelMedium,
                color = palette.subtle,
                modifier = Modifier.padding(top = 8.dp)
              )
            }
          }
        }
      }
    }
  }
}

/**
 * OVERLAY 3: Fully Scrollable Saved Places, Default Preferences, Accessibility & Privacy Sheet.
 */
@Composable
internal fun SavedAndSettingsSheet(
  state: WaylineUiState,
  maxHeight: Dp,
  onSetTheme: (ThemeMode) -> Unit,
  onToggle3D: () -> Unit,
  onSetReducedMotion: (Boolean) -> Unit,
  onSetDefaultFilter: (RouteFilter) -> Unit,
  onEditSlot: (SavedSlot) -> Unit,
  onRequestLocation: () -> Unit,
  onRepeatTrip: (uk.wayline.app.domain.RecentTripModel) -> Unit,
  onSelectSavedPlace: (PlaceItem) -> Unit,
  onDeleteSaved: (String) -> Unit,
  onDeleteRecent: (String) -> Unit,
  onWipeData: () -> Unit,
  onOpenCreatorMenu: () -> Unit = {}
) {
  val palette = LocalWaylinePalette.current
  var attributionTapCount by remember { mutableIntStateOf(0) }
  var lastAttributionTapMs by remember { mutableStateOf(0L) }
  Column(
    modifier = Modifier
      .fillMaxWidth()
      .heightIn(max = maxHeight)
      .verticalScroll(rememberScrollState())
      .navigationBarsPadding()
      .padding(horizontal = 18.dp)
      .padding(bottom = 28.dp),
    verticalArrangement = Arrangement.spacedBy(16.dp)
  ) {
    Text(
      text = "Settings & saved",
      style = MaterialTheme.typography.titleLarge,
      color = palette.text
    )

    // Appearance
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
      Text("Appearance", style = MaterialTheme.typography.labelSmall, color = palette.subtle)
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp)
      ) {
        ThemeMode.entries.forEach { m ->
          val selected = state.themeMode == m
          Box(
            modifier = Modifier
              .weight(1f)
              .height(42.dp)
              .clip(RoundedCornerShape(12.dp))
              .background(if (selected) palette.primaryActionBg else palette.elevated)
              .clickable { onSetTheme(m) },
            contentAlignment = Alignment.Center
          ) {
            Text(
              text = m.label,
              style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
              color = if (selected) palette.primaryActionText else palette.subtle
            )
          }
        }
      }
    }

    // Map & Accessibility Toggles
    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
      Box(
        modifier = Modifier
          .weight(1f)
          .height(42.dp)
          .clip(RoundedCornerShape(12.dp))
          .background(if (state.is3D) palette.primaryActionBg else palette.elevated)
          .clickable(onClick = onToggle3D),
        contentAlignment = Alignment.Center
      ) {
        Text(
          text = if (state.is3D) "3D Buildings: On" else "3D Buildings: Off",
          style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
          color = if (state.is3D) palette.primaryActionText else palette.subtle
        )
      }

      Box(
        modifier = Modifier
          .weight(1f)
          .height(42.dp)
          .clip(RoundedCornerShape(12.dp))
          .background(if (state.reducedMotion) palette.primaryActionBg else palette.elevated)
          .clickable { onSetReducedMotion(!state.reducedMotion) },
        contentAlignment = Alignment.Center
      ) {
        Text(
          text = if (state.reducedMotion) "Reduced motion: On" else "Reduced motion: Off",
          style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
          color = if (state.reducedMotion) palette.primaryActionText else palette.subtle
        )
      }
    }

    // Default transport preference
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
      Text("Default route preference", style = MaterialTheme.typography.labelSmall, color = palette.subtle)
      Row(
        modifier = Modifier
          .fillMaxWidth()
          .horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(6.dp)
      ) {
        RouteFilter.entries.forEach { f ->
          val selected = state.defaultFilter == f
          Box(
            modifier = Modifier
              .height(38.dp)
              .clip(RoundedCornerShape(10.dp))
              .background(if (selected) palette.primaryActionBg else palette.elevated)
              .clickable { onSetDefaultFilter(f) }
              .padding(horizontal = 12.dp),
            contentAlignment = Alignment.Center
          ) {
            Text(
              text = f.shortLabel,
              style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
              color = if (selected) palette.primaryActionText else palette.subtle
            )
          }
        }
      }
    }

    // Location permission status
    Row(
      modifier = Modifier
        .fillMaxWidth()
        .clip(RoundedCornerShape(12.dp))
        .background(palette.elevated)
        .clickable(enabled = !state.hasLocationPermission, onClick = onRequestLocation)
        .padding(horizontal = 12.dp, vertical = 12.dp),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.CenterVertically
    ) {
      Column {
        Text("Location tracking", style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium), color = palette.text)
        Text(
          text = when {
            !state.hasLocationPermission -> "Permission needed · tap to enable"
            state.gpsOutsideLondon -> "Active · currently outside Greater London"
            state.liveGps != null -> "Live GPS active (5–10s updates)"
            else -> "Waiting for GPS lock"
          },
          style = MaterialTheme.typography.labelSmall,
          color = palette.subtle
        )
      }
      Box(
        modifier = Modifier
          .size(10.dp)
          .clip(CircleShape)
          .background(if (state.hasLocationPermission && !state.gpsOutsideLondon) LiveGpsBlue else StatusWarn)
      )
    }

    // Quick Saved Slots (Home, Uni, Work) + Custom Places
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
      Text("Saved places", style = MaterialTheme.typography.labelSmall, color = palette.subtle)
      listOf(SavedSlot.HOME, SavedSlot.UNI, SavedSlot.WORK).forEach { slot ->
        val existing = state.savedPlaces.firstOrNull { it.slot == slot }
        Row(
          modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(palette.elevated)
            .clickable { onEditSlot(slot) }
            .padding(start = 12.dp, end = 6.dp, top = 8.dp, bottom = 8.dp),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically
        ) {
          Column(modifier = Modifier.weight(1f)) {
            Text(text = slot.title, style = MaterialTheme.typography.labelSmall, color = palette.subtle)
            Text(
              text = existing?.place?.name ?: "Tap to set",
              style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
              color = if (existing != null) palette.text else palette.subtle,
              maxLines = 1,
              overflow = TextOverflow.Ellipsis
            )
          }
          if (existing != null) {
            Box(
              modifier = Modifier
                .size(40.dp)
                .clip(CircleShape)
                .clickable { onDeleteSaved(existing.id) }
                .semantics { contentDescription = "Remove ${slot.title}" },
              contentAlignment = Alignment.Center
            ) {
              Icon(
                imageVector = Icons.Rounded.DeleteOutline,
                contentDescription = null,
                tint = palette.subtle,
                modifier = Modifier.size(18.dp)
              )
            }
          }
        }
      }

      state.savedPlaces.filter { it.slot == SavedSlot.CUSTOM }.forEach { sp ->
        Row(
          modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(palette.elevated)
            .clickable { onSelectSavedPlace(sp.place) }
            .padding(start = 12.dp, end = 6.dp, top = 8.dp, bottom = 8.dp),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically
        ) {
          Column(modifier = Modifier.weight(1f)) {
            Text(
              text = sp.place.name,
              style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
              color = palette.text,
              maxLines = 1,
              overflow = TextOverflow.Ellipsis
            )
            Text(
              text = "Tap to route here",
              style = MaterialTheme.typography.labelSmall,
              color = palette.subtle
            )
          }
          Box(
            modifier = Modifier
              .size(40.dp)
              .clip(CircleShape)
              .clickable { onDeleteSaved(sp.id) }
              .semantics { contentDescription = "Remove ${sp.place.name}" },
            contentAlignment = Alignment.Center
          ) {
            Icon(
              imageVector = Icons.Rounded.DeleteOutline,
              contentDescription = null,
              tint = palette.subtle,
              modifier = Modifier.size(18.dp)
            )
          }
        }
      }
    }

    if (state.recentTrips.isNotEmpty()) {
      Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text("Recent trips", style = MaterialTheme.typography.labelSmall, color = palette.subtle)
        state.recentTrips.take(6).forEach { trip ->
          Row(
            modifier = Modifier
              .fillMaxWidth()
              .clip(RoundedCornerShape(12.dp))
              .background(palette.elevated)
              .clickable { onRepeatTrip(trip) }
              .padding(start = 12.dp, end = 6.dp, top = 8.dp, bottom = 8.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
          ) {
            Column(modifier = Modifier.weight(1f)) {
              Text(
                text = trip.destination.name,
                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
                color = palette.text,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
              )
              Text(
                text = "From ${trip.origin.name} · ${trip.durationMinutes}m · ${trip.filter.shortLabel}",
                style = MaterialTheme.typography.labelSmall,
                color = palette.subtle,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
              )
            }
            Box(
              modifier = Modifier
                .size(40.dp)
                .clip(CircleShape)
                .clickable { onDeleteRecent(trip.id) }
                .semantics { contentDescription = "Delete recent trip to ${trip.destination.name}" },
              contentAlignment = Alignment.Center
            ) {
              Icon(
                imageVector = Icons.Rounded.DeleteOutline,
                contentDescription = null,
                tint = palette.subtle,
                modifier = Modifier.size(18.dp)
              )
            }
          }
        }
      }
    }

    // Privacy clear + TfL Open Data attribution
    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.CenterVertically
    ) {
      Text(
        text = "Powered by TfL Open Data · OpenFreeMap",
        style = MaterialTheme.typography.labelSmall,
        color = palette.subtle,
        modifier = Modifier.clickable(
          interactionSource = remember { MutableInteractionSource() },
          indication = null
        ) {
          val now = System.currentTimeMillis()
          if (now - lastAttributionTapMs > 2500L) {
            attributionTapCount = 1
          } else {
            attributionTapCount += 1
          }
          lastAttributionTapMs = now
          if (attributionTapCount >= 5) {
            attributionTapCount = 0
            onOpenCreatorMenu()
          }
        }
      )

      if (state.savedPlaces.isNotEmpty() || state.recentTrips.isNotEmpty()) {
        Row(
          modifier = Modifier
            .heightIn(min = 40.dp)
            .clip(RoundedCornerShape(10.dp))
            .clickable(onClick = onWipeData)
            .padding(horizontal = 10.dp, vertical = 6.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(4.dp)
        ) {
          Icon(
            imageVector = Icons.Rounded.DeleteOutline,
            contentDescription = null,
            tint = StatusClosed,
            modifier = Modifier.size(16.dp)
          )
          Text(
            text = "Clear data",
            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
            color = StatusClosed
          )
        }
      }
    }
  }
}

/**
 * OVERLAY 4: Nearby London Stops Sheet sorted by walking distance.
 */
@Composable
internal fun NearbyStopsSheet(
  stops: List<NearbyStopModel>,
  isLoading: Boolean,
  hasLiveLondonGps: Boolean,
  maxHeight: Dp,
  onRefresh: () -> Unit,
  onSelectStop: (NearbyStopModel) -> Unit
) {
  val palette = LocalWaylinePalette.current
  Column(
    modifier = Modifier
      .fillMaxWidth()
      .heightIn(min = 280.dp, max = maxHeight)
      .navigationBarsPadding(),
    verticalArrangement = Arrangement.spacedBy(10.dp)
  ) {
    Row(
      modifier = Modifier
        .fillMaxWidth()
        .padding(horizontal = 18.dp, vertical = 4.dp),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.CenterVertically
    ) {
      Column(modifier = Modifier.weight(1f)) {
        Text(text = "Nearby stops", style = MaterialTheme.typography.titleLarge, color = palette.text)
        Text(
          text = if (hasLiveLondonGps) "Sorted by walking distance from live GPS" else "Central London stops · enable GPS for stops near you",
          style = MaterialTheme.typography.labelSmall,
          color = palette.subtle
        )
      }
      SolidCircleButton(icon = Icons.Rounded.Refresh, description = "Refresh nearby stops", onClick = onRefresh)
    }

    if (isLoading && stops.isEmpty()) {
      Box(modifier = Modifier.fillMaxWidth().padding(28.dp), contentAlignment = Alignment.Center) {
        CircularProgressIndicator(modifier = Modifier.size(22.dp), strokeWidth = 2.dp, color = palette.text)
      }
    } else if (stops.isEmpty()) {
      Text(
        text = "No London stops found within 450m.",
        style = MaterialTheme.typography.bodyMedium,
        color = palette.subtle,
        modifier = Modifier.padding(horizontal = 18.dp, vertical = 20.dp)
      )
    } else {
      LazyColumn(
        modifier = Modifier.fillMaxWidth(),
        contentPadding = PaddingValues(horizontal = 18.dp, vertical = 6.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
      ) {
        items(stops, key = { it.id }) { stop ->
          Row(
            modifier = Modifier
              .fillMaxWidth()
              .clip(RoundedCornerShape(16.dp))
              .background(palette.elevated)
              .clickable { onSelectStop(stop) }
              .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
          ) {
            Row(
              modifier = Modifier.weight(1f),
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
              if (stop.stopLetter != null) {
                LondonStopDisc(letter = stop.stopLetter)
              } else {
                ModeColorDots(modes = stop.modes)
              }
              Column(modifier = Modifier.weight(1f)) {
                Text(
                  text = stop.name,
                  style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                  color = palette.text,
                  maxLines = 1,
                  overflow = TextOverflow.Ellipsis
                )
                val sub = stop.towards?.let { "→ $it" } ?: stop.lines.take(5).joinToString(" · ").ifBlank { "Tap for live board" }
                Text(
                  text = sub,
                  style = MaterialTheme.typography.labelSmall,
                  color = palette.subtle,
                  maxLines = 1,
                  overflow = TextOverflow.Ellipsis
                )
              }
            }
            Spacer(modifier = Modifier.width(8.dp))
            Text(
              text = TransitEngine.formatDistance(stop.distanceMetres),
              style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
              color = palette.subtle
            )
          }
        }
      }
    }
  }
}

/**
 * OVERLAY 5: Live Tap-a-Stop Departure Board (5-state closure health, replacement detour, line filter & 15s countdowns).
 */
@Composable
internal fun StopBoardSheet(
  board: StopBoardModel?,
  fallbackName: String,
  isLoading: Boolean,
  isOnline: Boolean,
  maxHeight: Dp,
  onRefresh: () -> Unit,
  onRouteHere: (StopBoardModel) -> Unit
) {
  val palette = LocalWaylinePalette.current
  var lineFilter by remember(board?.stopId) { mutableStateOf("ALL") }

  Column(
    modifier = Modifier
      .fillMaxWidth()
      .heightIn(min = 280.dp, max = maxHeight)
      .navigationBarsPadding()
      .verticalScroll(rememberScrollState())
      .padding(horizontal = 18.dp, vertical = 6.dp),
    verticalArrangement = Arrangement.spacedBy(12.dp)
  ) {
    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.CenterVertically
    ) {
      Column(modifier = Modifier.weight(1f)) {
        Text(
          text = board?.name ?: fallbackName.ifBlank { "Live departures" },
          style = MaterialTheme.typography.titleLarge,
          color = palette.text,
          maxLines = 2,
          overflow = TextOverflow.Ellipsis
        )
        Text(
          text = when {
            !isOnline -> "Offline · reconnect for live countdowns"
            board != null -> "Live TfL board · updated ${formatEpochClock(board.checkedAtMs)}"
            else -> "Checking live departures…"
          },
          style = MaterialTheme.typography.labelSmall,
          color = if (isOnline) palette.subtle else StatusWarn
        )
      }
      SolidCircleButton(icon = Icons.Rounded.Refresh, description = "Refresh departure board", onClick = onRefresh)
    }

    if (isLoading && board == null) {
      Box(modifier = Modifier.fillMaxWidth().padding(28.dp), contentAlignment = Alignment.Center) {
        CircularProgressIndicator(modifier = Modifier.size(22.dp), strokeWidth = 2.dp, color = palette.text)
      }
    } else if (board == null) {
      Text(
        text = "Could not load live departures for this stop right now.",
        style = MaterialTheme.typography.bodyMedium,
        color = palette.subtle
      )
    } else {
      val isClosed = board.health == StopHealth.CLOSED
      val isWarn = board.health == StopHealth.DIVERTED || board.health == StopHealth.RESTRICTED
      val isUnknown = board.health == StopHealth.UNKNOWN
      val pillBg = when {
        isClosed -> palette.closedSurface
        isWarn -> palette.warnSurface
        isUnknown -> palette.elevated
        else -> palette.clearSurface
      }
      val pillFg = when {
        isClosed -> StatusClosed
        isWarn -> StatusWarn
        isUnknown -> palette.subtle
        else -> StatusClear
      }

      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
      ) {
        Row(
          modifier = Modifier.weight(1f),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
          board.stopLetter?.let { LondonStopDisc(letter = it, isClosed = isClosed, minHeight = 30.dp) }
          Row(
            modifier = Modifier
              .clip(CircleShape)
              .background(pillBg)
              .padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp)
          ) {
            Icon(
              imageVector = when {
                isClosed -> Icons.Rounded.ErrorOutline
                isWarn -> Icons.Rounded.WarningAmber
                isUnknown -> Icons.AutoMirrored.Rounded.HelpOutline
                else -> Icons.Rounded.CheckCircleOutline
              },
              contentDescription = null,
              tint = pillFg,
              modifier = Modifier.size(14.dp)
            )
            Text(
              text = board.statusLabel,
              style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
              color = pillFg,
              maxLines = 1,
              overflow = TextOverflow.Ellipsis
            )
          }
        }

        Spacer(modifier = Modifier.width(8.dp))

        Row(
          modifier = Modifier
            .height(40.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(palette.primaryActionBg)
            .clickable { onRouteHere(board) }
            .padding(horizontal = 14.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(5.dp)
        ) {
          Icon(
            imageVector = Icons.Rounded.Navigation,
            contentDescription = null,
            tint = palette.primaryActionText,
            modifier = Modifier.size(14.dp)
          )
          Text(
            text = "Route here",
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
            color = palette.primaryActionText
          )
        }
      }

      board.replacementStop?.let { rep ->
        ClosureDetourStrip(
          closedStopLetter = board.stopLetter,
          closedName = board.name,
          replacement = rep
        )
      }

      if (board.replacementStop == null && !board.disruptionSummary.isNullOrBlank()) {
        Column(
          modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(palette.warnSurface)
            .border(1.dp, StatusWarn, RoundedCornerShape(12.dp))
            .padding(10.dp),
          verticalArrangement = Arrangement.spacedBy(3.dp)
        ) {
          board.disruptionTitle?.let {
            Text(it, style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold), color = StatusWarn)
          }
          Text(board.disruptionSummary, style = MaterialTheme.typography.labelSmall, color = palette.text)
        }
      }

      val distinctLines = remember(board.arrivals) {
        board.arrivals.map { it.lineName }.distinct().take(8)
      }
      if (distinctLines.size > 1) {
        Row(
          modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState()),
          horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
          listOf("ALL" to "All")
            .plus(distinctLines.map { it to it })
            .forEach { (key, label) ->
              val sel = lineFilter == key
              Box(
                modifier = Modifier
                  .height(36.dp)
                  .clip(RoundedCornerShape(10.dp))
                  .background(if (sel) palette.primaryActionBg else palette.elevated)
                  .clickable { lineFilter = key }
                  .padding(horizontal = 12.dp),
                contentAlignment = Alignment.Center
              ) {
                Text(
                  text = label,
                  style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                  color = if (sel) palette.primaryActionText else palette.subtle
                )
              }
            }
        }
      }

      val visibleArrivals = if (lineFilter == "ALL") board.arrivals else board.arrivals.filter { it.lineName == lineFilter }
      if (visibleArrivals.isEmpty()) {
        Text(
          text = "No live departures predicted right now. Empty countdowns do not confirm stop closure.",
          style = MaterialTheme.typography.labelMedium,
          color = palette.subtle,
          modifier = Modifier.padding(vertical = 8.dp)
        )
      } else {
        Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
          visibleArrivals.forEach { arr ->
            Row(
              modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(13.dp))
                .background(palette.elevated)
                .padding(horizontal = 12.dp, vertical = 10.dp),
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.SpaceBetween
            ) {
              Row(
                modifier = Modifier.weight(1f),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(9.dp)
              ) {
                LineColorPill(label = arr.lineName, mode = arr.mode, colorHex = arr.colorHex)
                Column(modifier = Modifier.weight(1f)) {
                  Text(
                    text = arr.destination,
                    style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = palette.text,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                  )
                  arr.platform?.takeIf { it.isNotBlank() }?.let { plat ->
                    Text(text = plat, style = MaterialTheme.typography.labelSmall, color = palette.subtle, maxLines = 1)
                  }
                }
              }
              Spacer(modifier = Modifier.width(8.dp))
              Text(
                text = arr.countdownLabel,
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.ExtraBold),
                color = StatusClear
              )
            }
          }
        }
      }
    }
  }
}
