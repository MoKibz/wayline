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
import uk.wayline.app.ui.components.VerticalTubeSpine
import uk.wayline.app.ui.map.LondonMapCanvas
import uk.wayline.app.ui.theme.LiveGpsBlue
import uk.wayline.app.ui.theme.LocalWaylinePalette
import uk.wayline.app.ui.theme.StatusClear
import uk.wayline.app.ui.theme.StatusClosed
import uk.wayline.app.ui.theme.StatusWarn

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WaylineScreen(viewModel: WaylineViewModel) {
  val state by viewModel.state.collectAsStateWithLifecycle()
  val palette = LocalWaylinePalette.current
  val context = LocalContext.current
  val density = LocalDensity.current
  val lifecycleOwner = LocalLifecycleOwner.current
  val screenHeightDp = LocalConfiguration.current.screenHeightDp

  var topHudHeightPx by remember { mutableIntStateOf(0) }
  var bottomDockHeightPx by remember { mutableIntStateOf(0) }

  // Foreground/background battery & quota lifecycle sync
  DisposableEffect(lifecycleOwner) {
    val observer = LifecycleEventObserver { _, event ->
      when (event) {
        Lifecycle.Event.ON_START -> viewModel.setAppForeground(true)
        Lifecycle.Event.ON_STOP -> viewModel.setAppForeground(false)
        else -> Unit
      }
    }
    lifecycleOwner.lifecycle.addObserver(observer)
    onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
  }

  val gpsPermissionLauncher = rememberLauncherForActivityResult(
    ActivityResultContracts.RequestMultiplePermissions()
  ) { grants ->
    val fineGranted = grants[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
      ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
    val coarseGranted = grants[Manifest.permission.ACCESS_COARSE_LOCATION] == true ||
      ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
    viewModel.onLocationPermissionResult(fineGranted || coarseGranted)
  }

  LaunchedEffect(Unit) {
    val fine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) ==
      PackageManager.PERMISSION_GRANTED
    val coarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) ==
      PackageManager.PERMISSION_GRANTED
    val needsNotif = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
      ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
      PackageManager.PERMISSION_GRANTED

    if (fine || coarse) {
      viewModel.onLocationPermissionResult(true)
      if (needsNotif && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        gpsPermissionLauncher.launch(arrayOf(Manifest.permission.POST_NOTIFICATIONS))
      }
    } else {
      val perms = buildList {
        add(Manifest.permission.ACCESS_FINE_LOCATION)
        add(Manifest.permission.ACCESS_COARSE_LOCATION)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          add(Manifest.permission.POST_NOTIFICATIONS)
        }
      }.toTypedArray()
      gpsPermissionLauncher.launch(perms)
    }
  }

  // Smart Back handling: collapse expanded drawers first, confirm before ending active trip
  BackHandler(enabled = state.surface != DockSurface.IDLE || state.overlay != OverlaySheet.NONE) {
    when {
      state.overlay != OverlaySheet.NONE -> viewModel.closeOverlay()
      state.surface == DockSurface.ACTIVE_TRIP && state.activeExpanded -> viewModel.setActiveExpanded(false)
      state.surface == DockSurface.ACTIVE_TRIP -> viewModel.requestEndTripConfirm()
      state.surface == DockSurface.PREVIEW && state.spineExpanded -> viewModel.setSpineExpanded(false)
      state.surface == DockSurface.PREVIEW -> viewModel.openSearch(SearchField.DESTINATION)
      else -> viewModel.backToIdle()
    }
  }

  val displayedJourney = state.activeTrip?.journey
    ?: state.recommended.takeIf { state.surface == DockSurface.PREVIEW || state.surface == DockSurface.ARRIVED }

  val fallbackTopPx = with(density) { 88.dp.roundToPx() }
  val fallbackBottomPx = with(density) { 210.dp.roundToPx() }
  val effectiveTopPadPx = (topHudHeightPx.takeIf { it > 0 } ?: fallbackTopPx) + with(density) { 18.dp.roundToPx() }
  val effectiveBottomPadPx = (bottomDockHeightPx.takeIf { it > 0 } ?: fallbackBottomPx) + with(density) { 20.dp.roundToPx() }

  val bottomDockDp = with(density) {
    (bottomDockHeightPx.takeIf { it > 0 } ?: fallbackBottomPx).toDp()
  }
  val isCardExpandedTall =
    (state.surface == DockSurface.PREVIEW && state.spineExpanded) ||
      (state.surface == DockSurface.ACTIVE_TRIP && state.activeExpanded)
  val expandedDrawerMaxHeight = (screenHeightDp * 0.54f).coerceIn(280f, 520f).dp
  val modalSheetMaxHeight = (screenHeightDp * 0.80f).coerceIn(420f, 760f).dp

  Box(modifier = Modifier.fillMaxSize().background(palette.bg)) {
    // 1. FULL-SCREEN 3D/2D LONDON CANVAS
    LondonMapCanvas(
      journey = displayedJourney,
      activeTrip = state.activeTrip,
      mutedPreviousPath = state.activeTrip?.previousMutedPath.orEmpty(),
      nearbyStops = state.nearbyStops,
      liveGps = state.liveGps,
      liveHeadingDeg = state.liveHeadingDeg,
      followUser = state.followUser,
      is3D = state.is3D,
      isDark = palette.isDark,
      reducedMotion = state.reducedMotion,
      recenterTrigger = state.recenterTick,
      replayTrigger = state.replayTick,
      zoomStepTrigger = state.zoomStepTick,
      zoomStepDelta = state.zoomStepDelta,
      topPaddingPx = effectiveTopPadPx,
      bottomPaddingPx = effectiveBottomPadPx,
      onUserGesture = viewModel::onUserDraggedMap,
      onSelectStop = viewModel::openStopBoard,
      modifier = Modifier.fillMaxSize()
    )

    // 2. TOP SOLID HEADER BAR + GLOBAL ERROR RECOVERY BANNER (Hidden during Search)
    if (state.surface != DockSurface.SEARCH) {
      Column(
        modifier = Modifier
          .align(Alignment.TopCenter)
          .onSizeChanged { topHudHeightPx = it.height }
          .statusBarsPadding()
          .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
      ) {
        TopMapHud(
          state = state,
          onOpenLines = { viewModel.openOverlay(OverlaySheet.LINE_BOARD) },
          onEditRoute = { viewModel.openSearch(SearchField.DESTINATION) },
          onOpenSettings = { viewModel.openOverlay(OverlaySheet.SAVED_AND_SETTINGS) }
        )

        // Global solid error banner with 1-tap Retry so errors never fail silently on IDLE/PREVIEW
        state.errorToast?.let { err ->
          GlobalErrorBanner(
            message = err,
            canRetry = state.destination != null && state.origin != null,
            onRetry = viewModel::planCurrentRoute,
            onDismiss = viewModel::dismissErrorToast
          )
        }
      }

      // 3. RIGHT-EDGE VERTICAL MAP CONTROLS (hidden when bottom card expands tall so zero top collision!)
      if (!isCardExpandedTall) {
        RightMapControlRail(
          is3D = state.is3D,
          followUser = state.followUser,
          hasGps = state.liveGps != null && !state.gpsOutsideLondon,
          onToggle3D = viewModel::toggle3D,
          onZoomIn = { viewModel.stepZoom(+1.1) },
          onZoomOut = { viewModel.stepZoom(-1.1) },
          onRecenter = {
            if (!state.hasLocationPermission) {
              gpsPermissionLauncher.launch(
                arrayOf(
                  Manifest.permission.ACCESS_FINE_LOCATION,
                  Manifest.permission.ACCESS_COARSE_LOCATION
                )
              )
            } else {
              viewModel.recenterMap()
            }
          },
          modifier = Modifier
            .align(Alignment.BottomEnd)
            .padding(end = 14.dp, bottom = bottomDockDp + 6.dp)
        )
      }
    }

    // 4. BOTTOM SOLID OPAQUE DOCK (or Dedicated Non-Overlapping Search Panel)
    Box(
      modifier = Modifier
        .align(
          if (state.surface == DockSurface.SEARCH) Alignment.TopCenter else Alignment.BottomCenter
        )
        .fillMaxWidth()
        .then(
          if (state.surface == DockSurface.SEARCH) {
            Modifier.statusBarsPadding().imePadding().padding(horizontal = 12.dp, vertical = 10.dp)
          } else {
            Modifier
              .onSizeChanged { bottomDockHeightPx = it.height }
              .navigationBarsPadding()
              .padding(horizontal = 12.dp, vertical = 10.dp)
          }
        )
    ) {
      AnimatedContent(
        targetState = state.surface,
        transitionSpec = {
          if (state.reducedMotion) {
            EnterTransition.None togetherWith ExitTransition.None
          } else {
            fadeIn() togetherWith fadeOut()
          }
        },
        label = "wayline_dock"
      ) { surface ->
        when (surface) {
          DockSurface.IDLE -> IdleMapDock(
            state = state,
            onTapSearch = { viewModel.openSearch(SearchField.DESTINATION) },
            onTapNearby = { viewModel.openOverlay(OverlaySheet.NEARBY_STOPS) },
            onTapSlot = viewModel::tapQuickSlot,
            onTapRecent = viewModel::repeatTrip
          )
          DockSurface.SEARCH -> SearchDockSheet(
            state = state,
            maxResultsHeight = (screenHeightDp * 0.42f).coerceIn(200f, 380f).dp,
            onBack = viewModel::backToIdle,
            onFocusField = viewModel::focusSearchField,
            onQueryChange = viewModel::onSearchQueryChanged,
            onEnableOriginEdit = viewModel::enableOriginOverride,
            onUseLiveGps = {
              if (!state.hasLocationPermission) {
                gpsPermissionLauncher.launch(
                  arrayOf(
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION
                  )
                )
              } else {
                viewModel.useLiveOrigin()
              }
            },
            onSwap = viewModel::swapOriginAndDestination,
            onSelectFilter = viewModel::selectFilter,
            onSetSchedule = viewModel::setSchedule,
            onSelectPlace = viewModel::selectSuggestion,
            onSubmit = viewModel::planCurrentRoute
          )
          DockSurface.PREVIEW -> state.recommended?.let { journey ->
            RoutePreviewDock(
              journey = journey,
              scheduleLabel = if (state.departureMode != DepartureMode.NOW) state.scheduleChipLabel else null,
              alternativesCount = state.alternatives.size,
              spineExpanded = state.spineExpanded,
              expandedMaxHeight = expandedDrawerMaxHeight,
              onBack = { viewModel.openSearch(SearchField.DESTINATION) },
              onSetExpanded = viewModel::setSpineExpanded,
              onToggleSpine = viewModel::toggleSpineExpanded,
              onReplay = viewModel::replayRoute,
              onOpenAlternatives = { viewModel.openOverlay(OverlaySheet.ALTERNATIVES) },
              onStart = viewModel::startActiveTrip
            )
          }
          DockSurface.ACTIVE_TRIP -> state.activeTrip?.let { trip ->
            ActiveTurnHud(
              trip = trip,
              isOnline = state.isOnline,
              expanded = state.activeExpanded,
              expandedMaxHeight = expandedDrawerMaxHeight,
              hasAlternatives = state.alternatives.isNotEmpty(),
              onSetExpanded = viewModel::setActiveExpanded,
              onToggleExpanded = viewModel::toggleActiveExpanded,
              onAdvance = viewModel::advanceTripStep,
              onReroute = viewModel::manualRerouteNow,
              onOpenAlternatives = { viewModel.openOverlay(OverlaySheet.ALTERNATIVES) },
              onDismissNotice = viewModel::dismissRerouteNotice,
              onRevertReroute = viewModel::revertRerouteToPrevious,
              onRequestExit = viewModel::requestEndTripConfirm
            )
          }
          DockSurface.ARRIVED -> ArrivedMinimalCard(
            destinationName = state.recommended?.destination?.name ?: "Destination",
            minutes = state.completedMinutes ?: state.recommended?.durationMinutes ?: 1,
            onSaveSlot = viewModel::saveDestinationToSlot,
            onDone = viewModel::backToIdle
          )
        }
      }
    }

    // 5. FULL-EXPANSION SCROLLABLE MODAL SHEETS (Alternatives, Line Board, Saved & Settings)
    if (state.overlay != OverlaySheet.NONE) {
      val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
      ModalBottomSheet(
        onDismissRequest = viewModel::closeOverlay,
        sheetState = sheetState,
        containerColor = palette.sheet,
        contentColor = palette.text
      ) {
        when (state.overlay) {
          OverlaySheet.ALTERNATIVES -> AlternativesSheet(
            alternatives = state.alternatives,
            maxHeight = modalSheetMaxHeight,
            onPick = viewModel::chooseAlternative
          )
          OverlaySheet.LINE_BOARD -> LineBoardSheet(
            state = state,
            maxHeight = modalSheetMaxHeight,
            onRefresh = viewModel::refreshLineBoard
          )
          OverlaySheet.SAVED_AND_SETTINGS -> SavedAndSettingsSheet(
            state = state,
            maxHeight = modalSheetMaxHeight,
            onSetTheme = viewModel::setTheme,
            onToggle3D = viewModel::toggle3D,
            onSetReducedMotion = viewModel::setReducedMotion,
            onSetDefaultFilter = viewModel::setDefaultFilter,
            onEditSlot = { slot -> viewModel.openSearch(SearchField.DESTINATION, saveForSlot = slot) },
            onRequestLocation = {
              gpsPermissionLauncher.launch(
                arrayOf(
                  Manifest.permission.ACCESS_FINE_LOCATION,
                  Manifest.permission.ACCESS_COARSE_LOCATION
                )
              )
            },
            onRepeatTrip = viewModel::repeatTrip,
            onDeleteSaved = viewModel::deleteSavedPlace,
            onDeleteRecent = viewModel::deleteRecentTrip,
            onWipeData = viewModel::wipePrivacyData
          )
          OverlaySheet.NEARBY_STOPS -> NearbyStopsSheet(
            stops = state.nearbyStops,
            isLoading = state.isLoadingNearby,
            hasLiveLondonGps = state.hasLiveLondonOrigin,
            maxHeight = modalSheetMaxHeight,
            onRefresh = { viewModel.refreshNearbyStops(force = true) },
            onSelectStop = { stop -> viewModel.openStopBoard(stop.id, stop.name) }
          )
          OverlaySheet.STOP_BOARD -> StopBoardSheet(
            board = state.stopBoard,
            fallbackName = state.selectedStopFallbackName,
            isLoading = state.isLoadingStopBoard,
            isOnline = state.isOnline,
            maxHeight = modalSheetMaxHeight,
            onRefresh = { viewModel.refreshSelectedStopBoard(startLoop = false) },
            onRouteHere = viewModel::routeToStopFromBoard
          )
          OverlaySheet.NONE -> Unit
        }
      }
    }

    // 6. END ACTIVE TRIP CONFIRMATION DIALOG (Prevents accidental edge-swipe aborts)
    if (state.showEndTripConfirm) {
      AlertDialog(
        onDismissRequest = viewModel::cancelEndTripConfirm,
        containerColor = palette.sheet,
        titleContentColor = palette.text,
        textContentColor = palette.subtle,
        title = { Text("End active journey?", style = MaterialTheme.typography.titleLarge) },
        text = { Text("Live tracking and turn-by-turn updates for this trip will stop.") },
        confirmButton = {
          TextButton(onClick = viewModel::backToIdle) {
            Text("End trip", color = StatusClosed, fontWeight = FontWeight.Bold)
          }
        },
        dismissButton = {
          TextButton(onClick = viewModel::cancelEndTripConfirm) {
            Text("Keep going", color = palette.text, fontWeight = FontWeight.SemiBold)
          }
        }
      )
    }
  }
}

@Composable
private fun GlobalErrorBanner(
  message: String,
  canRetry: Boolean,
  onRetry: () -> Unit,
  onDismiss: () -> Unit
) {
  val palette = LocalWaylinePalette.current
  Surface(
    modifier = Modifier.fillMaxWidth(),
    shape = RoundedCornerShape(16.dp),
    color = palette.closedSurface,
    border = BorderStroke(1.dp, StatusClosed),
    shadowElevation = 10.dp
  ) {
    Row(
      modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
      Icon(
        imageVector = Icons.Rounded.ErrorOutline,
        contentDescription = null,
        tint = StatusClosed,
        modifier = Modifier.size(18.dp)
      )
      Text(
        text = message,
        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
        color = palette.text,
        modifier = Modifier.weight(1f),
        maxLines = 2,
        overflow = TextOverflow.Ellipsis
      )
      if (canRetry) {
        Box(
          modifier = Modifier
            .clip(RoundedCornerShape(9.dp))
            .background(StatusClosed)
            .clickable(onClick = onRetry)
            .padding(horizontal = 10.dp, vertical = 6.dp)
        ) {
          Text(
            text = "Retry",
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
            color = androidx.compose.ui.graphics.Color.White
          )
        }
      }
      Box(
        modifier = Modifier
          .size(32.dp)
          .clip(CircleShape)
          .clickable(onClick = onDismiss)
          .semantics { contentDescription = "Dismiss error" },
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
  }
}

@Composable
private fun TopMapHud(
  state: WaylineUiState,
  onOpenLines: () -> Unit,
  onEditRoute: () -> Unit,
  onOpenSettings: () -> Unit,
  modifier: Modifier = Modifier
) {
  val palette = LocalWaylinePalette.current
  val trip = state.activeTrip

  Row(
    modifier = modifier.fillMaxWidth(),
    horizontalArrangement = Arrangement.SpaceBetween,
    verticalAlignment = Alignment.CenterVertically
  ) {
    when {
      trip != null -> {
        val leg = trip.currentLeg
        Surface(
          modifier = Modifier.weight(1f, fill = false),
          shape = RoundedCornerShape(22.dp),
          color = palette.sheet,
          border = BorderStroke(1.dp, palette.hairline),
          shadowElevation = 10.dp
        ) {
          Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
          ) {
            if (leg != null && leg.mode.isTransit) {
              LineColorPill(label = leg.lineLabel, mode = leg.mode, colorHex = leg.colorHex)
              Text(
                text = leg.towards ?: leg.toName,
                style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                color = palette.text,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f, fill = false)
              )
            } else {
              Icon(
                imageVector = Icons.AutoMirrored.Rounded.DirectionsWalk,
                contentDescription = null,
                tint = LiveGpsBlue,
                modifier = Modifier.size(16.dp)
              )
              Text(
                text = leg?.toName ?: trip.journey.destination.name,
                style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                color = palette.text,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f, fill = false)
              )
            }

            if (!state.isOnline) {
              Row(
                modifier = Modifier
                  .clip(RoundedCornerShape(10.dp))
                  .background(palette.warnSurface)
                  .padding(horizontal = 7.dp, vertical = 3.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
                verticalAlignment = Alignment.CenterVertically
              ) {
                Icon(
                  imageVector = Icons.Rounded.CloudOff,
                  contentDescription = "Offline",
                  tint = StatusWarn,
                  modifier = Modifier.size(12.dp)
                )
                Text(
                  text = "Offline",
                  style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                  color = StatusWarn
                )
              }
            } else if (trip.liveArrivals.isNotEmpty()) {
              Row(
                modifier = Modifier
                  .clip(RoundedCornerShape(10.dp))
                  .background(palette.clearSurface)
                  .padding(horizontal = 8.dp, vertical = 3.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
                verticalAlignment = Alignment.CenterVertically
              ) {
                Box(
                  modifier = Modifier
                    .size(6.dp)
                    .clip(CircleShape)
                    .background(StatusClear)
                )
                Text(
                  text = trip.liveArrivals.take(2).joinToString(" · ") { it.countdownLabel },
                  style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                  color = StatusClear
                )
              }
            }
          }
        }
      }

      state.surface == DockSurface.PREVIEW && state.recommended != null -> {
        val j = state.recommended
        Surface(
          modifier = Modifier
            .weight(1f, fill = false)
            .clickable(onClick = onEditRoute),
          shape = RoundedCornerShape(22.dp),
          color = palette.sheet,
          border = BorderStroke(1.dp, palette.hairline),
          shadowElevation = 10.dp
        ) {
          Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
          ) {
            Box(
              modifier = Modifier
                .size(8.dp)
                .clip(CircleShape)
                .background(if (j.origin.isGps) LiveGpsBlue else palette.subtle)
            )
            Text(
              text = "${j.origin.name.substringBefore(",")} → ${j.destination.name.substringBefore(",")}",
              style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
              color = palette.text,
              maxLines = 1,
              overflow = TextOverflow.Ellipsis
            )
          }
        }
      }

      else -> {
        Row(
          horizontalArrangement = Arrangement.spacedBy(8.dp),
          verticalAlignment = Alignment.CenterVertically
        ) {
          val count = state.disruptedLinesCount
          val dotColor = if (count == 0) StatusClear else StatusWarn
          Surface(
            modifier = Modifier
              .sizeIn(minHeight = 44.dp)
              .clickable(onClick = onOpenLines)
              .semantics { contentDescription = "London line status and disruptions" },
            shape = CircleShape,
            color = palette.sheet,
            border = BorderStroke(1.dp, palette.hairline),
            shadowElevation = 10.dp
          ) {
            Row(
              modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
              Icon(
                imageVector = if (count == 0) Icons.Rounded.CheckCircleOutline else Icons.Rounded.WarningAmber,
                contentDescription = null,
                tint = dotColor,
                modifier = Modifier.size(14.dp)
              )
              Text(
                text = if (count == 0) "TfL" else "$count",
                style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
                color = palette.text
              )
            }
          }

          if (!state.isOnline) {
            Surface(
              shape = CircleShape,
              color = palette.warnSurface,
              border = BorderStroke(1.dp, StatusWarn),
              shadowElevation = 10.dp
            ) {
              Row(
                modifier = Modifier.padding(horizontal = 11.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp)
              ) {
                Icon(
                  imageVector = Icons.Rounded.CloudOff,
                  contentDescription = "Offline",
                  tint = StatusWarn,
                  modifier = Modifier.size(14.dp)
                )
                Text(
                  text = "Offline",
                  style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                  color = StatusWarn
                )
              }
            }
          } else if (state.liveGps != null && !state.gpsOutsideLondon) {
            Surface(
              shape = CircleShape,
              color = palette.sheet,
              border = BorderStroke(1.dp, palette.hairline),
              shadowElevation = 10.dp
            ) {
              Row(
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp)
              ) {
                Box(
                  modifier = Modifier
                    .size(7.dp)
                    .clip(CircleShape)
                    .background(LiveGpsBlue)
                )
                Text(
                  text = "Live",
                  style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                  color = palette.text
                )
              }
            }
          }
        }
      }
    }

    Spacer(modifier = Modifier.width(10.dp))

    SolidCircleButton(
      icon = Icons.Rounded.Tune,
      description = "Saved places and settings",
      onClick = onOpenSettings
    )
  }
}

@Composable
private fun RightMapControlRail(
  is3D: Boolean,
  followUser: Boolean,
  hasGps: Boolean,
  onToggle3D: () -> Unit,
  onZoomIn: () -> Unit,
  onZoomOut: () -> Unit,
  onRecenter: () -> Unit,
  modifier: Modifier = Modifier
) {
  val palette = LocalWaylinePalette.current
  Column(
    modifier = modifier,
    verticalArrangement = Arrangement.spacedBy(8.dp),
    horizontalAlignment = Alignment.CenterHorizontally
  ) {
    Surface(
      modifier = Modifier
        .size(44.dp)
        .clickable(onClick = onToggle3D)
        .semantics { contentDescription = if (is3D) "Switch to 2D map" else "Switch to 3D map" },
      shape = CircleShape,
      color = palette.sheet,
      border = BorderStroke(1.dp, palette.hairline),
      shadowElevation = 10.dp
    ) {
      Box(contentAlignment = Alignment.Center) {
        Text(
          text = if (is3D) "3D" else "2D",
          style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.ExtraBold),
          color = palette.text
        )
      }
    }

    Surface(
      shape = RoundedCornerShape(22.dp),
      color = palette.sheet,
      border = BorderStroke(1.dp, palette.hairline),
      shadowElevation = 10.dp
    ) {
      Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Box(
          modifier = Modifier
            .size(44.dp)
            .clickable(onClick = onZoomIn)
            .semantics { contentDescription = "Zoom in" },
          contentAlignment = Alignment.Center
        ) {
          Icon(
            imageVector = Icons.Rounded.Add,
            contentDescription = null,
            tint = palette.text,
            modifier = Modifier.size(19.dp)
          )
        }
        Box(
          modifier = Modifier
            .width(24.dp)
            .height(1.dp)
            .background(palette.hairline)
        )
        Box(
          modifier = Modifier
            .size(44.dp)
            .clickable(onClick = onZoomOut)
            .semantics { contentDescription = "Zoom out" },
          contentAlignment = Alignment.Center
        ) {
          Icon(
            imageVector = Icons.Rounded.Remove,
            contentDescription = null,
            tint = palette.text,
            modifier = Modifier.size(19.dp)
          )
        }
      }
    }

    Surface(
      modifier = Modifier
        .size(44.dp)
        .clickable(onClick = onRecenter)
        .semantics { contentDescription = "Follow my location" },
      shape = CircleShape,
      color = if (followUser && hasGps) palette.gpsSurface else palette.sheet,
      border = BorderStroke(1.dp, if (followUser && hasGps) LiveGpsBlue else palette.hairline),
      shadowElevation = 10.dp
    ) {
      Box(contentAlignment = Alignment.Center) {
        Icon(
          imageVector = Icons.Rounded.MyLocation,
          contentDescription = null,
          tint = if (followUser && hasGps) LiveGpsBlue else palette.text,
          modifier = Modifier.size(19.dp)
        )
      }
    }
  }
}

@Composable
private fun SolidCircleButton(
  icon: ImageVector,
  description: String,
  onClick: () -> Unit
) {
  val palette = LocalWaylinePalette.current
  Surface(
    modifier = Modifier
      .size(44.dp)
      .clickable(onClick = onClick)
      .semantics { contentDescription = description },
    shape = CircleShape,
    color = palette.sheet,
    border = BorderStroke(1.dp, palette.hairline),
    shadowElevation = 10.dp
  ) {
    Box(contentAlignment = Alignment.Center) {
      Icon(
        imageVector = icon,
        contentDescription = null,
        tint = palette.text,
        modifier = Modifier.size(19.dp)
      )
    }
  }
}

/**
 * STATE 1: Solid Opaque Floating Idle Dock with deduplicated quick recent chips & WCAG touch targets.
 */
@Composable
private fun IdleMapDock(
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
      modifier = Modifier.padding(14.dp),
      verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
      Row(
        modifier = Modifier
          .fillMaxWidth()
          .height(52.dp)
          .clip(RoundedCornerShape(16.dp))
          .background(palette.elevated)
          .clickable(onClick = onTapSearch)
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
            .clickable(onClick = onTapNearby)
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
      .clickable(onClick = onClick)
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
private fun SearchDockSheet(
  state: WaylineUiState,
  maxResultsHeight: Dp,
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
  var showSchedulePanel by remember { mutableStateOf(false) }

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
      modifier = Modifier.padding(14.dp),
      verticalArrangement = Arrangement.spacedBy(10.dp)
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
                  val fmtTime = DateTimeFormatter.ofPattern("HH:mm")
                  listOf(
                    "+15m" to { ZonedDateTime.now(londonZone).plusMinutes(15) },
                    "+30m" to { ZonedDateTime.now(londonZone).plusMinutes(30) },
                    "+1h" to { ZonedDateTime.now(londonZone).plusHours(1) }
                  ).forEach { (lbl, fn) ->
                    Box(
                      modifier = Modifier
                        .height(30.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .background(palette.sheet)
                        .clickable {
                          val t = fn()
                          onSetSchedule(state.departureMode, t.toLocalDate().toString(), t.format(fmtTime))
                        }
                        .padding(horizontal = 10.dp),
                      contentAlignment = Alignment.Center
                    ) {
                      Text(lbl, style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold), color = palette.text)
                    }
                  }
                  Box(
                    modifier = Modifier
                      .height(30.dp)
                      .clip(RoundedCornerShape(8.dp))
                      .background(palette.sheet)
                      .clickable {
                        val tom = ZonedDateTime.now(londonZone).toLocalDate().plusDays(1).toString()
                        onSetSchedule(state.departureMode, tom, "08:30")
                      }
                      .padding(horizontal = 10.dp),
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
                            val picked = "%02d:%02d".format(h, min)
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
                      text = "%02d:%02d".format(curTime.hour, curTime.minute),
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
                    color = palette.subtle
                  )
                }
              }
            }
          }
        }
      } else if (state.pendingSaveSlot == null && state.origin != null && state.destination != null) {
        Box(
          modifier = Modifier
            .fillMaxWidth()
            .height(48.dp)
            .clip(RoundedCornerShape(15.dp))
            .background(palette.primaryActionBg)
            .clickable {
              focusManager.clearFocus()
              onSubmit()
            },
          contentAlignment = Alignment.Center
        ) {
          Text(
            text = "Find route",
            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
            color = palette.primaryActionText
          )
        }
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
  Box(modifier = modifier.fillMaxWidth().height(28.dp), contentAlignment = Alignment.CenterStart) {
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
private fun RoutePreviewDock(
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
private fun ActiveTurnHud(
  trip: ActiveTripState,
  isOnline: Boolean,
  expanded: Boolean,
  expandedMaxHeight: Dp,
  hasAlternatives: Boolean,
  onSetExpanded: (Boolean) -> Unit,
  onToggleExpanded: () -> Unit,
  onAdvance: () -> Unit,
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
            activeWalkStepIndex = trip.activeWalkStepIndex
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
private fun ArrivedMinimalCard(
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

/**
 * OVERLAY 1: Fully Scrollable Alternatives Comparison Sheet (expands up to 80% height!).
 */
@Composable
private fun AlternativesSheet(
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
              verticalAlignment = Alignment.Bottom,
              horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
              Text(
                text = "${alt.durationMinutes} min",
                style = MaterialTheme.typography.headlineSmall,
                color = palette.text
              )
              Text(
                text = "· ${TransitEngine.formatClockTime(alt.arriveTime)}",
                style = MaterialTheme.typography.labelMedium,
                color = palette.subtle
              )
            }
            Row(
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
              FareBadge(fare = alt.fare, compact = true)
              Text(
                text = alt.deltaLabel.ifBlank { alt.tag },
                style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
                color = palette.text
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
private fun LineBoardSheet(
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
private fun SavedAndSettingsSheet(
  state: WaylineUiState,
  maxHeight: Dp,
  onSetTheme: (ThemeMode) -> Unit,
  onToggle3D: () -> Unit,
  onSetReducedMotion: (Boolean) -> Unit,
  onSetDefaultFilter: (RouteFilter) -> Unit,
  onEditSlot: (SavedSlot) -> Unit,
  onRequestLocation: () -> Unit,
  onRepeatTrip: (uk.wayline.app.domain.RecentTripModel) -> Unit,
  onDeleteSaved: (String) -> Unit,
  onDeleteRecent: (String) -> Unit,
  onWipeData: () -> Unit
) {
  val palette = LocalWaylinePalette.current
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
            .padding(start = 12.dp, end = 6.dp, top = 8.dp, bottom = 8.dp),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically
        ) {
          Text(
            text = sp.place.name,
            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
            color = palette.text,
            modifier = Modifier.weight(1f),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
          )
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
        color = palette.subtle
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
private fun NearbyStopsSheet(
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
private fun StopBoardSheet(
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
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
          board.stopLetter?.let { LondonStopDisc(letter = it, isClosed = isClosed, modifier = Modifier.size(30.dp)) }
          Row(
            modifier = Modifier
              .clip(CircleShape)
              .background(pillBg)
              .padding(horizontal = 10.dp, vertical = 5.dp),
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
              color = pillFg
            )
          }
        }

        Row(
          modifier = Modifier
            .height(38.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(palette.primaryActionBg)
            .clickable { onRouteHere(board) }
            .padding(horizontal = 12.dp),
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
                  .height(32.dp)
                  .clip(RoundedCornerShape(9.dp))
                  .background(if (sel) palette.primaryActionBg else palette.elevated)
                  .clickable { lineFilter = key }
                  .padding(horizontal = 11.dp),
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

private fun formatEpochClock(epochMs: Long): String {
  return runCatching {
    SimpleDateFormat("HH:mm", Locale.UK).format(Date(epochMs))
  }.getOrDefault("now")
}
