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
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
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
import uk.wayline.app.ui.components.CreatorRewardDialog
import uk.wayline.app.ui.components.FareBadge
import uk.wayline.app.ui.components.LineColorPill
import uk.wayline.app.ui.components.LondonStopDisc
import uk.wayline.app.ui.components.ModeColorDots
import uk.wayline.app.ui.components.ProportionalJourneyBar
import uk.wayline.app.ui.components.RewardFloralPopup
import uk.wayline.app.ui.components.RewardTopReopenPill
import uk.wayline.app.ui.components.VerticalTubeSpine
import uk.wayline.app.ui.components.waylineTactileClick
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
  var isSheetDragging by remember { mutableStateOf(false) }

  LaunchedEffect(state.surface) {
    isSheetDragging = false
  }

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

  // Smart Back handling: dismiss reward popup first, collapse drawers, confirm before ending active trip
  BackHandler(enabled = state.rewardPopupVisible || state.surface != DockSurface.IDLE || state.overlay != OverlaySheet.NONE) {
    when {
      state.rewardPopupVisible -> viewModel.dismissRewardPopup()
      state.overlay != OverlaySheet.NONE -> viewModel.closeOverlay()
      state.surface == DockSurface.ACTIVE_TRIP && state.activeExpanded -> viewModel.setActiveExpanded(false)
      state.surface == DockSurface.ACTIVE_TRIP -> viewModel.requestEndTripConfirm()
      state.surface == DockSurface.PREVIEW && state.spineExpanded -> viewModel.setSpineExpanded(false)
      state.surface == DockSurface.PREVIEW -> viewModel.openSearch(SearchField.DESTINATION)
      state.surface == DockSurface.SEARCH -> viewModel.closeSearch()
      else -> viewModel.backToIdle()
    }
  }

  val displayedJourney = state.activeTrip?.journey
    ?: state.recommended.takeIf { state.surface == DockSurface.PREVIEW || state.surface == DockSurface.ARRIVED }

  val fallbackTopPx = with(density) { 88.dp.roundToPx() }
  val fallbackBottomPx = with(density) { 210.dp.roundToPx() }
  val viewportHeightPx = with(density) { screenHeightDp.dp.roundToPx() }
  val isCardExpandedTall =
    (state.surface == DockSurface.PREVIEW && state.spineExpanded) ||
      (state.surface == DockSurface.ACTIVE_TRIP && state.activeExpanded)
  val effectiveTopPadPx = (topHudHeightPx.takeIf { it > 0 } ?: fallbackTopPx) + with(density) { 28.dp.roundToPx() }
  val effectiveBottomPadPx = TransitEngine.capMapBottomPaddingPx(
    dockHeightPx = bottomDockHeightPx.takeIf { it > 0 } ?: fallbackBottomPx,
    viewportHeightPx = viewportHeightPx,
    isCardExpandedTall = isCardExpandedTall,
    extraPaddingPx = with(density) { 20.dp.roundToPx() }
  )

  val bottomDockDp = with(density) {
    (bottomDockHeightPx.takeIf { it > 0 } ?: fallbackBottomPx).toDp()
  }
  val expandedDrawerMaxHeight = (screenHeightDp * 0.50f).coerceIn(260f, 480f).dp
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
      isOnline = state.isOnline,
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

    // 2. TOP SOLID HEADER BAR + PERSISTENT REWARD PILL + GLOBAL ERROR BANNER (Hidden during Search)
    if (state.surface != DockSurface.SEARCH) {
      Column(
        modifier = Modifier
          .align(Alignment.TopCenter)
          .onSizeChanged { topHudHeightPx = it.height }
          .statusBarsPadding()
          .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
      ) {
        // Persistent decorated top banner once unlocked (reopens floral popup anytime!)
        AnimatedVisibility(
          visible = state.rewardUnlocked && !state.rewardPopupVisible,
          enter = if (state.reducedMotion) EnterTransition.None else fadeIn(tween(220)) + slideInVertically(tween(240)) { -it / 2 },
          exit = if (state.reducedMotion) ExitTransition.None else fadeOut(tween(150)) + slideOutVertically(tween(180)) { -it / 2 }
        ) {
          RewardTopReopenPill(
            isDark = palette.isDark,
            reducedMotion = state.reducedMotion,
            onClick = viewModel::openRewardPopup
          )
        }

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

      // 3. RIGHT-EDGE VERTICAL MAP CONTROLS (smoothly fade/scale away when bottom card expands or slides)
      AnimatedVisibility(
        visible = !isCardExpandedTall && !isSheetDragging,
        enter = if (state.reducedMotion) EnterTransition.None else fadeIn(tween(180)) + scaleIn(initialScale = 0.92f, animationSpec = tween(180)),
        exit = if (state.reducedMotion) ExitTransition.None else fadeOut(tween(140)) + scaleOut(targetScale = 0.92f, animationSpec = tween(140)),
        modifier = Modifier
          .align(Alignment.BottomEnd)
          .padding(end = 14.dp, bottom = bottomDockDp + 8.dp)
      ) {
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
          }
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
              .onSizeChanged { if (!isSheetDragging) bottomDockHeightPx = it.height }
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
            val forward = targetState.ordinal >= initialState.ordinal
            val enterSlide = slideInVertically(
              animationSpec = spring(
                dampingRatio = 0.86f,
                stiffness = Spring.StiffnessMediumLow
              ),
              initialOffsetY = { fullH -> if (forward) fullH / 8 else -fullH / 10 }
            )
            val exitSlide = slideOutVertically(
              animationSpec = tween(170, easing = FastOutSlowInEasing),
              targetOffsetY = { fullH -> if (forward) -fullH / 12 else fullH / 10 }
            )
            (fadeIn(tween(240, easing = FastOutSlowInEasing)) +
              enterSlide +
              scaleIn(initialScale = 0.96f, animationSpec = tween(240, easing = FastOutSlowInEasing)))
              .togetherWith(
                fadeOut(tween(150, easing = FastOutSlowInEasing)) +
                  exitSlide +
                  scaleOut(targetScale = 0.97f, animationSpec = tween(150))
              )
              .using(
                SizeTransform(
                  clip = false,
                  sizeAnimationSpec = { _, _ ->
                    spring(
                      dampingRatio = 0.86f,
                      stiffness = Spring.StiffnessMediumLow
                    )
                  }
                )
              )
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
          DockSurface.SEARCH -> Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(8.dp)
          ) {
            if (state.rewardUnlocked && !state.rewardPopupVisible) {
              RewardTopReopenPill(
                isDark = palette.isDark,
                reducedMotion = state.reducedMotion,
                onClick = viewModel::openRewardPopup
              )
            }
            SearchDockSheet(
              state = state,
              maxResultsHeight = (screenHeightDp * 0.42f).coerceIn(200f, 380f).dp,
              initialShowSchedule = state.openScheduleOnSearch,
              onBack = viewModel::closeSearch,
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
          }
          DockSurface.PREVIEW -> state.recommended?.let { journey ->
            RoutePreviewDock(
              journey = journey,
              scheduleLabel = if (state.departureMode != DepartureMode.NOW) state.scheduleChipLabel else null,
              alternativesCount = state.alternatives.size,
              spineExpanded = state.spineExpanded,
              expandedMaxHeight = expandedDrawerMaxHeight,
              onBack = { viewModel.openSearch(SearchField.DESTINATION) },
              onEditSchedule = { viewModel.openSearch(SearchField.DESTINATION, openSchedule = true) },
              onSetExpanded = viewModel::setSpineExpanded,
              onToggleSpine = viewModel::toggleSpineExpanded,
              onDraggingChanged = { isSheetDragging = it },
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
              onDraggingChanged = { isSheetDragging = it },
              onAdvance = viewModel::advanceTripStep,
              onSyncStop = viewModel::syncUndergroundStop,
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
            reducedMotion = state.reducedMotion,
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
            onSelectSavedPlace = viewModel::routeToSavedPlace,
            onDeleteSaved = viewModel::deleteSavedPlace,
            onDeleteRecent = viewModel::deleteRecentTrip,
            onWipeData = viewModel::wipePrivacyData,
            onOpenCreatorMenu = viewModel::openCreatorDialog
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
    // 7. HIDDEN CREATOR-ONLY MESSAGE & TIMER CONTROL DIALOG
    if (state.showCreatorDialog) {
      CreatorRewardDialog(
        currentConfig = state.rewardConfig,
        unlockedPin = state.creatorUnlockedPin,
        busy = state.creatorBusy,
        error = state.creatorError,
        savedNotice = state.creatorSavedNotice,
        onUnlock = viewModel::unlockCreatorDialog,
        onSave = viewModel::saveCreatorRewardConfig,
        onPreview = viewModel::previewRewardPopup,
        onDismiss = viewModel::closeCreatorDialog
      )
    }

    // 8. TRUE 3D DECORATED ANIMATED ARRIVAL REWARD POPUP (Protruding Roses, Watercolor Bow, 3D Orbiting Butterflies)
    AnimatedVisibility(
      visible = state.rewardPopupVisible,
      enter = if (state.reducedMotion) EnterTransition.None else fadeIn(tween(220)),
      exit = if (state.reducedMotion) ExitTransition.None else fadeOut(tween(180))
    ) {
      RewardFloralPopup(
        config = state.rewardConfig,
        isDark = palette.isDark,
        reducedMotion = state.reducedMotion,
        onDismiss = viewModel::dismissRewardPopup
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

  val hudMode = when {
    trip != null -> 2
    state.surface == DockSurface.PREVIEW && state.recommended != null -> 1
    else -> 0
  }

  Row(
    modifier = modifier.fillMaxWidth(),
    horizontalArrangement = Arrangement.SpaceBetween,
    verticalAlignment = Alignment.CenterVertically
  ) {
    AnimatedContent(
      targetState = hudMode,
      modifier = Modifier.weight(1f, fill = false),
      transitionSpec = {
        if (state.reducedMotion) {
          EnterTransition.None togetherWith ExitTransition.None
        } else {
          (fadeIn(tween(200, easing = FastOutSlowInEasing)) +
            scaleIn(initialScale = 0.95f, animationSpec = tween(200)))
            .togetherWith(
              fadeOut(tween(140)) + scaleOut(targetScale = 0.96f, animationSpec = tween(140))
            )
            .using(
              SizeTransform(
                clip = false,
                sizeAnimationSpec = { _, _ ->
                  spring(dampingRatio = 0.85f, stiffness = Spring.StiffnessMediumLow)
                }
              )
            )
        }
      },
      label = "top_map_hud"
    ) { mode ->
      when (mode) {
        2 -> if (trip != null) {
        val leg = trip.currentLeg
        Surface(
          modifier = Modifier.heightIn(min = 44.dp),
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
            if (leg != null && leg.mode.isTransit) {
              LineColorPill(label = leg.lineLabel, mode = leg.mode, colorHex = leg.colorHex)
              Text(
                text = TransitEngine.shortenStationName(leg.towards ?: leg.toName),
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
                text = TransitEngine.shortenStationName(leg?.toName ?: trip.journey.destination.name),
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

        1 -> if (state.recommended != null) {
        val j = state.recommended
        Surface(
          modifier = Modifier
            .heightIn(min = 44.dp)
            .clip(RoundedCornerShape(22.dp))
            .waylineTactileClick(onClick = onEditRoute),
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
              text = "${TransitEngine.shortenStationName(j.origin.name.substringBefore(","))} → ${TransitEngine.shortenStationName(j.destination.name.substringBefore(","))}",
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
        .clip(CircleShape)
        .waylineTactileClick(onClick = onToggle3D)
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
        .clip(CircleShape)
        .waylineTactileClick(onClick = onRecenter)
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
internal fun SolidCircleButton(
  icon: ImageVector,
  description: String,
  onClick: () -> Unit
) {
  val palette = LocalWaylinePalette.current
  Surface(
    modifier = Modifier
      .size(44.dp)
      .clip(CircleShape)
      .waylineTactileClick(onClick = onClick)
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


internal fun formatEpochClock(epochMs: Long): String {
  return runCatching {
    SimpleDateFormat("HH:mm", Locale.UK).format(Date(epochMs))
  }.getOrDefault("now")
}
