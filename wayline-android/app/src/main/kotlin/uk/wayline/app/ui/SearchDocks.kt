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
import androidx.compose.foundation.layout.widthIn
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
import uk.wayline.app.ui.components.RouteFindingProgressStrip
import uk.wayline.app.ui.components.VerticalTubeSpine
import uk.wayline.app.ui.components.waylineTactileClick
import uk.wayline.app.ui.map.LondonMapCanvas
import uk.wayline.app.ui.theme.LiveGpsBlue
import uk.wayline.app.ui.theme.LocalWaylinePalette
import uk.wayline.app.ui.theme.StatusClear
import uk.wayline.app.ui.theme.StatusClosed
import uk.wayline.app.ui.theme.StatusWarn


/**
 * STATE 1: Solid Opaque Floating Idle Dock with deduplicated quick recent chips & WCAG touch targets.
 */
@Composable
internal fun IdleMapDock(
  state: WaylineUiState,
  onTapSearch: () -> Unit,
  onTapNearby: () -> Unit,
  onTapSlot: (SavedSlot) -> Unit,
  onTapRecent: (uk.wayline.app.domain.RecentTripModel) -> Unit
) {
  val palette = LocalWaylinePalette.current
  val uniqueRecents = remember(state.recentTrips) {
    state.recentTrips.distinctBy { it.destination.name.lowercase() }.take(3)
  }

  Surface(
    modifier = Modifier.fillMaxWidth(),
    shape = RoundedCornerShape(26.dp),
    color = palette.sheet,
    border = BorderStroke(1.dp, palette.hairline),
    shadowElevation = 14.dp
  ) {
    Column(
      modifier = Modifier.padding(16.dp),
      verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
      Row(
        modifier = Modifier
          .fillMaxWidth()
          .height(52.dp)
          .clip(RoundedCornerShape(16.dp))
          .background(palette.elevated)
          .waylineTactileClick(onClick = onTapSearch)
          .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
      ) {
        Row(
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
          Icon(
            imageVector = Icons.Rounded.Search,
            contentDescription = null,
            tint = palette.subtle,
            modifier = Modifier.size(20.dp)
          )
          Text(
            text = "Where to?",
            style = MaterialTheme.typography.titleMedium,
            color = palette.text
          )
        }

        if (state.isPlanning) {
          CircularProgressIndicator(
            modifier = Modifier.size(18.dp),
            strokeWidth = 2.dp,
            color = palette.text
          )
        } else if (state.hasLiveLondonOrigin) {
          Row(
            modifier = Modifier
              .clip(RoundedCornerShape(10.dp))
              .background(palette.gpsSurface)
              .padding(horizontal = 9.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp)
          ) {
            Box(
              modifier = Modifier
                .size(6.dp)
                .clip(CircleShape)
                .background(LiveGpsBlue)
            )
            Text(
              text = "From here",
              style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
              color = LiveGpsBlue
            )
          }
        }
      }

      AnimatedVisibility(visible = state.isPlanning) {
        RouteFindingProgressStrip(label = "Finding best London route…")
      }

      Row(
        modifier = Modifier
          .fillMaxWidth()
          .horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(8.dp)
      ) {
        Row(
          modifier = Modifier
            .height(40.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(palette.gpsSurface)
            .waylineTactileClick(onClick = onTapNearby)
            .padding(horizontal = 12.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(5.dp)
        ) {
          Icon(
            imageVector = Icons.Rounded.LocationOn,
            contentDescription = null,
            tint = LiveGpsBlue,
            modifier = Modifier.size(15.dp)
          )
          Text(
            text = "Nearby",
            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
            color = LiveGpsBlue
          )
        }
        QuickSlotChip(icon = Icons.Rounded.Home, label = "Home") { onTapSlot(SavedSlot.HOME) }
        QuickSlotChip(icon = Icons.Rounded.School, label = "Uni") { onTapSlot(SavedSlot.UNI) }
        QuickSlotChip(icon = Icons.Rounded.WorkOutline, label = "Work") { onTapSlot(SavedSlot.WORK) }

        uniqueRecents.forEach { trip ->
          Row(
            modifier = Modifier
              .height(40.dp)
              .clip(RoundedCornerShape(12.dp))
              .background(palette.elevated)
              .clickable { onTapRecent(trip) }
              .padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically
          ) {
            Text(
              text = trip.destination.name,
              style = MaterialTheme.typography.labelMedium,
              color = palette.subtle,
              maxLines = 1
            )
          }
        }
      }
    }
  }
}

@Composable
private fun QuickSlotChip(icon: ImageVector, label: String, onClick: () -> Unit) {
  val palette = LocalWaylinePalette.current
  Row(
    modifier = Modifier
      .height(40.dp)
      .clip(RoundedCornerShape(12.dp))
      .background(palette.elevated)
      .waylineTactileClick(onClick = onClick)
      .padding(horizontal = 12.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(5.dp)
  ) {
    Icon(
      imageVector = icon,
      contentDescription = null,
      tint = palette.text,
      modifier = Modifier.size(15.dp)
    )
    Text(
      text = label,
      style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
      color = palette.text
    )
  }
}

/**
 * STATE 2: Solid Opaque Destination-First Search Panel expanding cleanly between status bar and IME.
 */
@Composable
internal fun SearchDockSheet(
  state: WaylineUiState,
  maxResultsHeight: Dp,
  initialShowSchedule: Boolean = false,
  onBack: () -> Unit,
  onFocusField: (SearchField) -> Unit,
  onQueryChange: (SearchField, String) -> Unit,
  onEnableOriginEdit: () -> Unit,
  onUseLiveGps: () -> Unit,
  onSwap: () -> Unit,
  onSelectFilter: (RouteFilter) -> Unit,
  onSetSchedule: (DepartureMode, String?, String?) -> Unit,
  onSelectPlace: (PlaceItem) -> Unit,
  onSubmit: () -> Unit
) {
  val palette = LocalWaylinePalette.current
  val context = LocalContext.current
  val focusManager = LocalFocusManager.current
  val destFocusRequester = remember { FocusRequester() }
  var showSchedulePanel by remember(initialShowSchedule) { mutableStateOf(initialShowSchedule) }

  LaunchedEffect(state.editingOrigin) {
    if (!state.editingOrigin) {
      runCatching { destFocusRequester.requestFocus() }
    }
  }

  Surface(
    modifier = Modifier.fillMaxWidth(),
    shape = RoundedCornerShape(26.dp),
    color = palette.sheet,
    border = BorderStroke(1.dp, palette.hairline),
    shadowElevation = 18.dp
  ) {
    Column(
      modifier = Modifier.padding(16.dp),
      verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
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
              contentDescription = "Back",
              tint = palette.text,
              modifier = Modifier.size(19.dp)
            )
          }

          if (state.pendingSaveSlot != null) {
            Text(
              text = "Set ${state.pendingSaveSlot.title}",
              style = MaterialTheme.typography.titleMedium,
              color = palette.text
            )
          } else if (!state.editingOrigin && state.origin != null) {
            Row(
              modifier = Modifier
                .heightIn(min = 38.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(if (state.origin.isGps) palette.gpsSurface else palette.elevated)
                .clickable(onClick = onEnableOriginEdit)
                .padding(horizontal = 11.dp, vertical = 7.dp),
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
              Box(
                modifier = Modifier
                  .size(7.dp)
                  .clip(CircleShape)
                  .background(if (state.origin.isGps) LiveGpsBlue else palette.subtle)
              )
              Text(
                text = if (state.origin.isGps) "From current location" else "From ${state.origin.name}",
                style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                color = if (state.origin.isGps) LiveGpsBlue else palette.text,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f, fill = false)
              )
              Icon(
                imageVector = Icons.Rounded.Edit,
                contentDescription = "Change start location",
                tint = palette.subtle,
                modifier = Modifier.size(14.dp)
              )
            }
          }
        }

        Row(
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
          if (state.isSearching || state.isPlanning) {
            CircularProgressIndicator(
              modifier = Modifier.size(18.dp),
              strokeWidth = 2.dp,
              color = palette.text
            )
          }

          if (state.editingOrigin || state.customOriginOverride) {
            Row(
              modifier = Modifier
                .height(38.dp)
                .clip(CircleShape)
                .background(palette.gpsSurface)
                .clickable(onClick = onUseLiveGps)
                .padding(horizontal = 12.dp),
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.spacedBy(5.dp)
            ) {
              Icon(
                imageVector = Icons.Rounded.MyLocation,
                contentDescription = null,
                tint = LiveGpsBlue,
                modifier = Modifier.size(14.dp)
              )
              Text(
                text = "Live GPS",
                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                color = LiveGpsBlue
              )
            }
          }
        }
      }

      if (state.pendingSaveSlot != null || (!state.editingOrigin && state.origin != null)) {
        Row(
          modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(palette.elevated)
            .border(1.dp, palette.hairline, RoundedCornerShape(16.dp))
            .padding(start = 14.dp, end = 6.dp, top = 8.dp, bottom = 8.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
          Icon(
            imageVector = Icons.Rounded.Search,
            contentDescription = null,
            tint = palette.subtle,
            modifier = Modifier.size(18.dp)
          )
          MinimalSearchInput(
            value = state.destinationText,
            placeholder = if (state.pendingSaveSlot != null) "Station, venue or postcode" else "Where to? (station, venue, postcode)",
            onFocus = { onFocusField(SearchField.DESTINATION) },
            onValueChange = { onQueryChange(SearchField.DESTINATION, it) },
            onDone = {
              focusManager.clearFocus()
              onSubmit()
            },
            modifier = Modifier
              .weight(1f)
              .focusRequester(destFocusRequester)
          )
          if (state.destinationText.isNotEmpty()) {
            Box(
              modifier = Modifier
                .size(36.dp)
                .clip(CircleShape)
                .clickable { onQueryChange(SearchField.DESTINATION, "") }
                .semantics { contentDescription = "Clear destination" },
              contentAlignment = Alignment.Center
            ) {
              Icon(
                imageVector = Icons.Rounded.Close,
                contentDescription = null,
                tint = palette.subtle,
                modifier = Modifier.size(18.dp)
              )
            }
          }
        }
      } else {
        Row(
          modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(palette.elevated)
            .border(1.dp, palette.hairline, RoundedCornerShape(18.dp))
            .padding(horizontal = 12.dp, vertical = 10.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
          Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(3.dp)
          ) {
            Box(
              modifier = Modifier
                .size(8.dp)
                .clip(CircleShape)
                .border(2.dp, LiveGpsBlue, CircleShape)
            )
            Box(
              modifier = Modifier
                .width(1.5.dp)
                .height(20.dp)
                .background(palette.hairline)
            )
            Box(
              modifier = Modifier
                .size(8.dp)
                .background(palette.text)
            )
          }

          Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            MinimalSearchInput(
              value = state.originText,
              placeholder = "Start station or postcode",
              onFocus = { onFocusField(SearchField.ORIGIN) },
              onValueChange = { onQueryChange(SearchField.ORIGIN, it) },
              onDone = {
                focusManager.clearFocus()
                onSubmit()
              }
            )
            Box(modifier = Modifier.fillMaxWidth().height(1.dp).background(palette.hairline))
            MinimalSearchInput(
              value = state.destinationText,
              placeholder = "Where to?",
              onFocus = { onFocusField(SearchField.DESTINATION) },
              onValueChange = { onQueryChange(SearchField.DESTINATION, it) },
              onDone = {
                focusManager.clearFocus()
                onSubmit()
              },
              modifier = Modifier.focusRequester(destFocusRequester)
            )
          }

          Box(
            modifier = Modifier
              .size(40.dp)
              .clip(CircleShape)
              .clickable(onClick = onSwap)
              .semantics { contentDescription = "Swap stops" },
            contentAlignment = Alignment.Center
          ) {
            Icon(
              imageVector = Icons.Rounded.SwapVert,
              contentDescription = null,
              tint = palette.subtle,
              modifier = Modifier.size(20.dp)
            )
          }
        }
      }

      if (state.pendingSaveSlot == null) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Row(
            modifier = Modifier
              .fillMaxWidth()
              .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
          ) {
            val isScheduled = state.departureMode != DepartureMode.NOW
            Row(
              modifier = Modifier
                .height(38.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(if (isScheduled) palette.gpsSurface else palette.elevated)
                .border(
                  width = 1.dp,
                  color = if (isScheduled || showSchedulePanel) LiveGpsBlue else androidx.compose.ui.graphics.Color.Transparent,
                  shape = RoundedCornerShape(10.dp)
                )
                .clickable { showSchedulePanel = !showSchedulePanel }
                .padding(horizontal = 11.dp),
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.spacedBy(5.dp)
            ) {
              Icon(
                imageVector = Icons.Rounded.Schedule,
                contentDescription = null,
                tint = if (isScheduled) LiveGpsBlue else palette.text,
                modifier = Modifier.size(14.dp)
              )
              Text(
                text = state.scheduleChipLabel,
                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                color = if (isScheduled) LiveGpsBlue else palette.text
              )
            }

            RouteFilter.entries.forEach { filt ->
              val selected = state.filter == filt
              Box(
                modifier = Modifier
                  .height(38.dp)
                  .clip(RoundedCornerShape(10.dp))
                  .background(if (selected) palette.primaryActionBg else palette.elevated)
                  .clickable { onSelectFilter(filt) }
                  .padding(horizontal = 13.dp),
                contentAlignment = Alignment.Center
              ) {
                Text(
                  text = filt.shortLabel,
                  style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                  color = if (selected) palette.primaryActionText else palette.subtle
                )
              }
            }
          }

          AnimatedVisibility(visible = showSchedulePanel) {
            val londonZone = ZoneId.of("Europe/London")
            val curDate = state.scheduleDate?.let { runCatching { LocalDate.parse(it) }.getOrNull() }
              ?: ZonedDateTime.now(londonZone).toLocalDate()
            val curTime = state.scheduleTime?.let { runCatching { LocalTime.parse(it) }.getOrNull() }
              ?: ZonedDateTime.now(londonZone).plusMinutes(15).toLocalTime()

            Column(
              modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(palette.elevated)
                .border(1.dp, palette.hairline, RoundedCornerShape(16.dp))
                .padding(10.dp),
              verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
              Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
              ) {
                DepartureMode.entries.forEach { mode ->
                  val active = state.departureMode == mode
                  Box(
                    modifier = Modifier
                      .weight(1f)
                      .height(34.dp)
                      .clip(RoundedCornerShape(10.dp))
                      .background(if (active) palette.primaryActionBg else palette.sheet)
                      .clickable {
                        onSetSchedule(mode, state.scheduleDate, state.scheduleTime)
                        if (mode == DepartureMode.NOW) showSchedulePanel = false
                      },
                    contentAlignment = Alignment.Center
                  ) {
                    Text(
                      text = mode.shortLabel,
                      style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                      color = if (active) palette.primaryActionText else palette.subtle
                    )
                  }
                }
              }

              if (state.departureMode != DepartureMode.NOW) {
                Row(
                  modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                  horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                  val fmtTime = DateTimeFormatter.ofPattern("HH:mm", Locale.ROOT)
                  listOf(
                    "+15m" to { ZonedDateTime.now(londonZone).plusMinutes(15) },
                    "+30m" to { ZonedDateTime.now(londonZone).plusMinutes(30) },
                    "+1h" to { ZonedDateTime.now(londonZone).plusHours(1) }
                  ).forEach { (lbl, fn) ->
                    Box(
                      modifier = Modifier
                        .height(36.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(palette.sheet)
                        .clickable {
                          val t = fn()
                          onSetSchedule(state.departureMode, t.toLocalDate().toString(), t.format(fmtTime))
                        }
                        .padding(horizontal = 12.dp),
                      contentAlignment = Alignment.Center
                    ) {
                      Text(lbl, style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold), color = palette.text)
                    }
                  }
                  Box(
                    modifier = Modifier
                      .height(36.dp)
                      .clip(RoundedCornerShape(10.dp))
                      .background(palette.sheet)
                      .clickable {
                        val tom = ZonedDateTime.now(londonZone).toLocalDate().plusDays(1).toString()
                        onSetSchedule(state.departureMode, tom, "08:30")
                      }
                      .padding(horizontal = 12.dp),
                    contentAlignment = Alignment.Center
                  ) {
                    Text("Tom 08:30", style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold), color = palette.text)
                  }
                }

                Row(
                  modifier = Modifier.fillMaxWidth(),
                  horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                  Box(
                    modifier = Modifier
                      .weight(1f)
                      .height(38.dp)
                      .clip(RoundedCornerShape(10.dp))
                      .background(palette.sheet)
                      .border(1.dp, palette.hairline, RoundedCornerShape(10.dp))
                      .clickable {
                        DatePickerDialog(
                          context,
                          { _, y, m, d ->
                            val picked = LocalDate.of(y, m + 1, d).toString()
                            onSetSchedule(state.departureMode, picked, state.scheduleTime)
                          },
                          curDate.year,
                          curDate.monthValue - 1,
                          curDate.dayOfMonth
                        ).show()
                      }
                      .padding(horizontal = 10.dp),
                    contentAlignment = Alignment.CenterStart
                  ) {
                    Text(
                      text = curDate.toString(),
                      style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                      color = palette.text
                    )
                  }

                  Box(
                    modifier = Modifier
                      .weight(1f)
                      .height(38.dp)
                      .clip(RoundedCornerShape(10.dp))
                      .background(palette.sheet)
                      .border(1.dp, palette.hairline, RoundedCornerShape(10.dp))
                      .clickable {
                        TimePickerDialog(
                          context,
                          { _, h, min ->
                            val picked = TransitEngine.formatTimeHHmm(h, min)
                            onSetSchedule(state.departureMode, state.scheduleDate, picked)
                          },
                          curTime.hour,
                          curTime.minute,
                          true
                        ).show()
                      }
                      .padding(horizontal = 10.dp),
                    contentAlignment = Alignment.CenterStart
                  ) {
                    Text(
                      text = TransitEngine.formatTimeHHmm(curTime.hour, curTime.minute),
                      style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                      color = palette.text
                    )
                  }
                }
              }
            }
          }
        }
      }

      state.errorToast?.let { err ->
        Row(
          modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(palette.closedSurface)
            .padding(horizontal = 10.dp, vertical = 8.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
          Icon(
            imageVector = Icons.Rounded.ErrorOutline,
            contentDescription = null,
            tint = StatusClosed,
            modifier = Modifier.size(15.dp)
          )
          Text(
            text = err,
            style = MaterialTheme.typography.labelMedium,
            color = StatusClosed
          )
        }
      }

      AnimatedVisibility(visible = state.isPlanning) {
        RouteFindingProgressStrip(label = "Calculating route & checking stops…")
      }

      val activeDisambig = if (state.originDisambig.isNotEmpty()) state.originDisambig else state.destDisambig
      val listToShow = if (activeDisambig.isNotEmpty()) activeDisambig else state.suggestions

      if (listToShow.isNotEmpty()) {
        LazyColumn(
          modifier = Modifier
            .fillMaxWidth()
            .heightIn(max = maxResultsHeight)
        ) {
          items(listToShow, key = { it.id }) { item ->
            Row(
              modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp)
                .clip(RoundedCornerShape(12.dp))
                .clickable {
                  if (state.originDisambig.isNotEmpty()) {
                    onFocusField(SearchField.ORIGIN)
                  } else if (state.destDisambig.isNotEmpty()) {
                    onFocusField(SearchField.DESTINATION)
                  }
                  focusManager.clearFocus()
                  onSelectPlace(item)
                }
                .padding(horizontal = 10.dp, vertical = 10.dp),
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.SpaceBetween
            ) {
              Row(
                modifier = Modifier.weight(1f),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
              ) {
                item.stopLetter?.let { LondonStopDisc(letter = it) }
                Text(
                  text = item.name,
                  style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
                  color = palette.text,
                  maxLines = 1,
                  overflow = TextOverflow.Ellipsis
                )
              }

              Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
              ) {
                if (item.modes.isNotEmpty()) {
                  ModeColorDots(modes = item.modes)
                }
                if (item.subtitle.isNotBlank()) {
                  Text(
                    text = item.subtitle,
                    style = MaterialTheme.typography.labelSmall,
                    color = palette.subtle,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.widthIn(max = 112.dp)
                  )
                }
              }
            }
          }
        }
      } else if (
        state.pendingSaveSlot == null &&
        !state.isSearching &&
        (state.origin != null || state.originText.trim().length >= 2) &&
        (state.destination != null || state.destinationText.trim().length >= 2)
      ) {
        Row(
          modifier = Modifier
            .fillMaxWidth()
            .height(48.dp)
            .clip(RoundedCornerShape(15.dp))
            .background(palette.primaryActionBg)
            .waylineTactileClick(enabled = !state.isPlanning) {
              focusManager.clearFocus()
              onSubmit()
            },
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.Center
        ) {
          if (state.isPlanning) {
            CircularProgressIndicator(
              modifier = Modifier.size(16.dp),
              strokeWidth = 2.dp,
              color = palette.primaryActionText
            )
            Spacer(modifier = Modifier.width(8.dp))
          }
          Text(
            text = if (state.isPlanning) "Finding route…" else "Find route",
            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
            color = palette.primaryActionText
          )
        }
      } else if (
        state.pendingSaveSlot != null &&
        !state.isSearching &&
        state.destinationText.trim().length >= 3
      ) {
        Text(
          text = "No matching London stops found. Try a station name or postcode.",
          style = MaterialTheme.typography.labelMedium,
          color = palette.subtle,
          modifier = Modifier.padding(horizontal = 4.dp, vertical = 6.dp)
        )
      }
    }
  }
}

@Composable
private fun MinimalSearchInput(
  value: String,
  placeholder: String,
  onFocus: () -> Unit,
  onValueChange: (String) -> Unit,
  onDone: () -> Unit,
  modifier: Modifier = Modifier
) {
  val palette = LocalWaylinePalette.current
  Box(
    modifier = modifier
      .fillMaxWidth()
      .heightIn(min = 38.dp)
      .padding(vertical = 4.dp),
    contentAlignment = Alignment.CenterStart
  ) {
    if (value.isEmpty()) {
      Text(
        text = placeholder,
        style = MaterialTheme.typography.bodyMedium,
        color = palette.subtle,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis
      )
    }
    BasicTextField(
      value = value,
      onValueChange = onValueChange,
      singleLine = true,
      textStyle = MaterialTheme.typography.bodyMedium.copy(
        color = palette.text,
        fontWeight = FontWeight.Medium
      ),
      cursorBrush = SolidColor(palette.text),
      keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
      keyboardActions = KeyboardActions(onSearch = { onDone() }),
      modifier = Modifier
        .fillMaxWidth()
        .onFocusChanged { if (it.isFocused) onFocus() }
    )
  }
}

