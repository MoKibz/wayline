package uk.wayline.app.ui

import android.annotation.SuppressLint
import android.app.Application
import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Build
import android.os.Looper
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.util.Locale
import kotlin.math.abs
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import uk.wayline.app.data.LocalStore
import uk.wayline.app.data.PlanOutcome
import uk.wayline.app.data.TflRepository
import uk.wayline.app.domain.ActiveTripState
import uk.wayline.app.domain.DepartureMode
import uk.wayline.app.domain.GeoPoint
import uk.wayline.app.domain.JourneyModel
import uk.wayline.app.domain.LineStatusItem
import uk.wayline.app.domain.Navigation3DEngine
import uk.wayline.app.domain.NearbyStopModel
import uk.wayline.app.domain.PlaceItem
import uk.wayline.app.domain.PositionSource
import uk.wayline.app.domain.RecentTripModel
import uk.wayline.app.domain.RerouteNotice
import uk.wayline.app.domain.RewardLiveConfig
import uk.wayline.app.domain.RewardZoneEngine
import uk.wayline.app.domain.RouteFilter
import uk.wayline.app.domain.SavedPlaceModel
import uk.wayline.app.domain.SavedSlot
import uk.wayline.app.domain.StopBoardModel
import uk.wayline.app.domain.ThemeMode
import uk.wayline.app.domain.TransitEngine
import uk.wayline.app.domain.TransportMode
import uk.wayline.app.domain.TripPhase
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import uk.wayline.app.service.TripServiceBridge
import uk.wayline.app.service.WaylineTripService

enum class DockSurface {
  IDLE,
  SEARCH,
  PREVIEW,
  ACTIVE_TRIP,
  ARRIVED
}

enum class SearchField {
  ORIGIN,
  DESTINATION
}

enum class OverlaySheet {
  NONE,
  ALTERNATIVES,
  LINE_BOARD,
  SAVED_AND_SETTINGS,
  NEARBY_STOPS,
  STOP_BOARD
}

data class WaylineUiState(
  val surface: DockSurface = DockSurface.IDLE,
  val overlay: OverlaySheet = OverlaySheet.NONE,
  val themeMode: ThemeMode = ThemeMode.LIGHT,
  val is3D: Boolean = true,
  val reducedMotion: Boolean = false,
  val defaultFilter: RouteFilter = RouteFilter.FASTEST,
  val isOnline: Boolean = true,
  val followUser: Boolean = true,
  val recenterTick: Int = 0,
  val replayTick: Int = 0,
  val zoomStepTick: Int = 0,
  val zoomStepDelta: Double = 0.0,

  // Live GPS & Zero-Origin-Input state
  val hasLocationPermission: Boolean = false,
  val liveGps: GeoPoint? = null,
  val liveHeadingDeg: Float? = null,
  val gpsOutsideLondon: Boolean = false,
  val customOriginOverride: Boolean = false,
  val editingOrigin: Boolean = false,

  // Search & filters
  val activeField: SearchField = SearchField.DESTINATION,
  val originText: String = "",
  val destinationText: String = "",
  val origin: PlaceItem? = null,
  val destination: PlaceItem? = null,
  val filter: RouteFilter = RouteFilter.FASTEST,
  val departureMode: DepartureMode = DepartureMode.NOW,
  val scheduleDate: String? = null,
  val scheduleTime: String? = null,
  val suggestions: List<PlaceItem> = emptyList(),
  val isSearching: Boolean = false,
  val isPlanning: Boolean = false,
  val errorToast: String? = null,
  val originDisambig: List<PlaceItem> = emptyList(),
  val destDisambig: List<PlaceItem> = emptyList(),
  val pendingSaveSlot: SavedSlot? = null,
  val openScheduleOnSearch: Boolean = false,

  // Planned route & expandable cards
  val recommended: JourneyModel? = null,
  val alternatives: List<JourneyModel> = emptyList(),
  val spineExpanded: Boolean = false,

  // Active turn-by-turn trip & completion
  val activeTrip: ActiveTripState? = null,
  val activeExpanded: Boolean = false,
  val showEndTripConfirm: Boolean = false,
  val completedMinutes: Int? = null,

  // Network, nearby stops, live stop board & persistence
  val lineBoard: List<LineStatusItem> = emptyList(),
  val lineBoardUpdatedAtMs: Long = 0L,
  val nearbyStops: List<NearbyStopModel> = emptyList(),
  val isLoadingNearby: Boolean = false,
  val selectedStopId: String? = null,
  val selectedStopFallbackName: String = "",
  val stopBoard: StopBoardModel? = null,
  val isLoadingStopBoard: Boolean = false,
  val savedPlaces: List<SavedPlaceModel> = emptyList(),
  val recentTrips: List<RecentTripModel> = emptyList(),

  // Special British Library / E7 9DY arrival reward state
  val rewardUnlockedZoneIds: Set<String> = emptySet(),
  val rewardActiveZoneId: String? = null,
  val rewardPopupVisible: Boolean = false,
  val rewardConfig: RewardLiveConfig = RewardLiveConfig(),
  val showCreatorDialog: Boolean = false,
  val creatorUnlockedPin: String? = null,
  val creatorBusy: Boolean = false,
  val creatorError: String? = null,
  val creatorSavedNotice: String? = null
) {
  val rewardUnlocked: Boolean
    get() = rewardUnlockedZoneIds.isNotEmpty()

  val rewardZoneLabel: String?
    get() = RewardZoneEngine.zoneById(rewardActiveZoneId)?.label
      ?: RewardZoneEngine.zoneById(rewardUnlockedZoneIds.lastOrNull())?.label
  val scheduleChipLabel: String
    get() {
      if (departureMode == DepartureMode.NOW || scheduleTime.isNullOrBlank()) return "Leave now"
      val london = ZoneId.of("Europe/London")
      val today = ZonedDateTime.now(london).toLocalDate().toString()
      val tomorrow = ZonedDateTime.now(london).toLocalDate().plusDays(1).toString()
      val dayPrefix = when (scheduleDate) {
        null, today -> ""
        tomorrow -> "Tom "
        else -> "${scheduleDate.takeLast(5)} "
      }
      return "${departureMode.shortLabel} $dayPrefix$scheduleTime"
    }
  val disruptedLinesCount: Int
    get() = lineBoard.count { it.mode != TransportMode.BUS && !it.isGoodService }

  val hasLiveLondonOrigin: Boolean
    get() = liveGps != null && !gpsOutsideLondon && !customOriginOverride
}

class WaylineViewModel(application: Application) : AndroidViewModel(application) {

  private val store = LocalStore(application)
  private val repo = TflRepository()
  private val connectivityManager =
    application.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
  private val sensorManager =
    application.getSystemService(Context.SENSOR_SERVICE) as? SensorManager

  private val initialFilter = store.loadDefaultFilter()

  private val _state = MutableStateFlow(
    WaylineUiState(
      themeMode = store.loadTheme(),
      is3D = store.loadIs3D(),
      reducedMotion = store.loadReducedMotion(),
      defaultFilter = initialFilter,
      filter = initialFilter,
      isOnline = checkCurrentlyOnline(),
      savedPlaces = store.loadSavedPlaces(),
      recentTrips = store.loadRecentTrips(),
      rewardUnlockedZoneIds = store.loadRewardUnlockedZones()
    )
  )
  val state: StateFlow<WaylineUiState> = _state.asStateFlow()

  private var searchJob: Job? = null
  private var planJob: Job? = null
  private var monitorJob: Job? = null
  private var undergroundTickerJob: Job? = null
  private var networkLoopJob: Job? = null
  private var gpsLoopJob: Job? = null
  private var stopBoardLoopJob: Job? = null
  private var rewardConfigLoopJob: Job? = null
  private var lastNearbyAnchor: GeoPoint? = null
  private var listenerRegistered = false
  private var compassRegistered = false
  private var smoothedHeadingDeg: Float? = null
  private var lastCompassEmitMs = 0L
  private val rotMatrix = FloatArray(9)
  private val orientAngles = FloatArray(3)
  private var isInForeground = true
  private var lastPreviewReplanAtMs = 0L
  private var lastProcessedLocationTimeMs = 0L
  private var lastGpsAccuracyMetres: Float? = null
  private var lastSavedTripSignature: String? = null

  private val liveLocationListener = LocationListener { location ->
    handleIncomingAndroidLocation(location)
  }

  private val compassSensorListener = object : SensorEventListener {
    override fun onSensorChanged(event: SensorEvent) {
      if (event.sensor.type != Sensor.TYPE_ROTATION_VECTOR) return
      SensorManager.getRotationMatrixFromVector(rotMatrix, event.values)
      SensorManager.getOrientation(rotMatrix, orientAngles)
      val rawDeg = ((Math.toDegrees(orientAngles[0].toDouble()).toFloat()) + 360f) % 360f
      val prev = smoothedHeadingDeg
      val next = if (prev == null) {
        rawDeg
      } else {
        var delta = rawDeg - prev
        if (delta > 180f) delta -= 360f
        if (delta < -180f) delta += 360f
        (prev + delta * 0.25f + 360f) % 360f
      }
      smoothedHeadingDeg = next
      val now = System.currentTimeMillis()
      val prevEmitted = _state.value.liveHeadingDeg
      if (now - lastCompassEmitMs >= 140L && (prevEmitted == null || abs(next - prevEmitted) >= 2.5f)) {
        lastCompassEmitMs = now
        _state.update { it.copy(liveHeadingDeg = next) }
      }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
  }

  private val networkCallback = object : ConnectivityManager.NetworkCallback() {
    override fun onAvailable(network: Network) {
      val wasOffline = !_state.value.isOnline
      _state.update { it.copy(isOnline = true, errorToast = if (wasOffline) null else it.errorToast) }
      if (wasOffline && isInForeground) {
        refreshLineBoard()
        if (_state.value.surface == DockSurface.ACTIVE_TRIP) {
          fetchArrivalsForCurrentStopIfNeeded()
        }
      }
    }

    override fun onLost(network: Network) {
      _state.update { it.copy(isOnline = checkCurrentlyOnline()) }
    }
  }

  init {
    TripServiceBridge.onEndTripFromNotification = {
      backToIdle()
    }
    registerConnectivityMonitor()
    startCompassUpdates()
    refreshLineBoard()
    refreshNearbyStops(force = true)
    refreshRewardConfig()
    startBackgroundNetworkLoop()
    // Restore active journey after OS process kill / offline tunnel restart (6-hour TTL)
    store.loadActiveTrip()?.let { restored ->
      _state.update {
        it.copy(
          origin = restored.journey.origin,
          originText = restored.journey.origin.name,
          destination = restored.journey.destination,
          destinationText = restored.journey.destination.name,
          recommended = restored.journey,
          activeTrip = restored,
          surface = DockSurface.ACTIVE_TRIP,
          followUser = true
        )
      }
      syncTripNotification(restored)
      startActiveTripMonitor()
      ensureUndergroundTicker()
    }
  }

  override fun onCleared() {
    TripServiceBridge.onEndTripFromNotification = null
    stopCompassUpdates()
    stopLocationUpdates()
    WaylineTripService.stop(getApplication())
    networkLoopJob?.cancel()
    monitorJob?.cancel()
    undergroundTickerJob?.cancel()
    stopBoardLoopJob?.cancel()
    rewardConfigLoopJob?.cancel()
    runCatching { connectivityManager?.unregisterNetworkCallback(networkCallback) }
    super.onCleared()
  }

  private fun checkCurrentlyOnline(): Boolean {
    val cm = connectivityManager ?: return true
    val active = cm.activeNetwork ?: return false
    val caps = cm.getNetworkCapabilities(active) ?: return false
    // Require NET_CAPABILITY_VALIDATED so Tube Wi-Fi captive portals aren't misread as live internet
    return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
      caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
  }

  private fun registerConnectivityMonitor() {
    runCatching {
      connectivityManager?.registerDefaultNetworkCallback(networkCallback)
    }
  }

  /**
   * Keeps GPS and active-trip disruption monitoring alive in background when a trip is active
   * (backed by WaylineTripService foreground notification), while pausing sensors/radio cleanly
   * when idle to eliminate battery drain.
   */
  fun setAppForeground(foreground: Boolean) {
    if (isInForeground == foreground) return
    isInForeground = foreground
    val hasActiveTrip = _state.value.activeTrip != null && _state.value.surface == DockSurface.ACTIVE_TRIP
    if (foreground) {
      _state.update { it.copy(isOnline = checkCurrentlyOnline()) }
      startCompassUpdates()
      if (_state.value.hasLocationPermission) {
        startLocationUpdatesInternal()
      }
      refreshLineBoard()
      startBackgroundNetworkLoop()
      if (hasActiveTrip && monitorJob?.isActive != true) {
        startActiveTripMonitor()
      }
      if (hasActiveTrip) {
        ensureUndergroundTicker()
      }
    } else {
      stopCompassUpdates()
      networkLoopJob?.cancel()
      undergroundTickerJob?.cancel()
      if (!hasActiveTrip) {
        stopLocationUpdates()
        monitorJob?.cancel()
      }
    }
  }

  private fun startCompassUpdates() {
    if (compassRegistered) return
    val sm = sensorManager ?: return
    val rot = sm.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR) ?: return
    runCatching {
      sm.registerListener(compassSensorListener, rot, SensorManager.SENSOR_DELAY_UI)
      compassRegistered = true
    }
  }

  private fun stopCompassUpdates() {
    if (!compassRegistered) return
    runCatching { sensorManager?.unregisterListener(compassSensorListener) }
    compassRegistered = false
  }

  private fun startBackgroundNetworkLoop() {
    networkLoopJob?.cancel()
    networkLoopJob = viewModelScope.launch {
      var backoffMs = 75_000L
      while (isActive && isInForeground) {
        delay(backoffMs)
        if (!_state.value.isOnline) continue
        val ok = refreshLineBoardSuspend()
        backoffMs = if (ok) 75_000L else (backoffMs * 2).coerceAtMost(240_000L)
      }
    }
  }

  fun refreshLineBoard() {
    if (!_state.value.isOnline) return
    viewModelScope.launch {
      refreshLineBoardSuspend()
    }
  }

  private suspend fun refreshLineBoardSuspend(): Boolean {
    val currentJourney = _state.value.activeTrip?.journey ?: _state.value.recommended
    val activeLines = currentJourney?.legs
      ?.mapNotNull { it.lineId.lowercase().takeIf(String::isNotBlank) }
      ?.toSet()
      .orEmpty()
    val res = repo.fetchLineBoardResult(activeLines)
    if (res.isSuccess) {
      val lines = res.getOrDefault(emptyList())
      if (lines.isNotEmpty()) {
        _state.update { it.copy(lineBoard = lines, lineBoardUpdatedAtMs = System.currentTimeMillis()) }
      }
      return true
    }
    return false
  }

  fun onLocationPermissionResult(hasPermission: Boolean) {
    _state.update { it.copy(hasLocationPermission = hasPermission) }
    if (!hasPermission) {
      _state.update { it.copy(editingOrigin = true) }
      return
    }
    if (isInForeground) {
      startLocationUpdatesInternal()
    }
  }

  @SuppressLint("MissingPermission")
  private fun startLocationUpdatesInternal() {
    val lm = getApplication<Application>().getSystemService(Context.LOCATION_SERVICE) as? LocationManager
      ?: return

    if (!listenerRegistered) {
      val providers = buildList {
        add(LocationManager.GPS_PROVIDER)
        add(LocationManager.NETWORK_PROVIDER)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          add(LocationManager.FUSED_PROVIDER)
        }
      }
      providers.forEach { provider ->
        runCatching {
          if (lm.isProviderEnabled(provider)) {
            lm.requestLocationUpdates(
              provider,
              5_000L,
              3f,
              liveLocationListener,
              Looper.getMainLooper()
            )
          }
        }
      }
      listenerRegistered = true
    }

    pollBestKnownLocation(lm)
    if (gpsLoopJob?.isActive != true) {
      gpsLoopJob = viewModelScope.launch {
        while (isActive && (isInForeground || (_state.value.activeTrip != null && _state.value.surface == DockSurface.ACTIVE_TRIP))) {
          delay(6_000L)
          pollBestKnownLocation(lm)
        }
      }
    }
  }

  @SuppressLint("MissingPermission")
  private fun pollBestKnownLocation(lm: LocationManager) {
    val candidates = buildList {
      runCatching { lm.getLastKnownLocation(LocationManager.GPS_PROVIDER) }.getOrNull()?.let(::add)
      runCatching { lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER) }.getOrNull()?.let(::add)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        runCatching { lm.getLastKnownLocation(LocationManager.FUSED_PROVIDER) }.getOrNull()?.let(::add)
      }
    }
    val freshest = candidates.maxByOrNull { it.time }
    if (freshest != null) {
      handleIncomingAndroidLocation(freshest)
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      val ageMs = freshest?.let { System.currentTimeMillis() - it.time } ?: Long.MAX_VALUE
      if (ageMs > 5_000L) {
        val provider = when {
          runCatching { lm.isProviderEnabled(LocationManager.GPS_PROVIDER) }.getOrDefault(false) ->
            LocationManager.GPS_PROVIDER
          Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            runCatching { lm.isProviderEnabled(LocationManager.FUSED_PROVIDER) }.getOrDefault(false) ->
            LocationManager.FUSED_PROVIDER
          else -> LocationManager.NETWORK_PROVIDER
        }
        runCatching {
          lm.getCurrentLocation(provider, null, getApplication<Application>().mainExecutor) { loc ->
            if (loc != null) handleIncomingAndroidLocation(loc)
          }
        }
      }
    }
  }

  @SuppressLint("MissingPermission")
  private fun stopLocationUpdates() {
    gpsLoopJob?.cancel()
    if (listenerRegistered) {
      val lm = getApplication<Application>().getSystemService(Context.LOCATION_SERVICE) as? LocationManager
      runCatching { lm?.removeUpdates(liveLocationListener) }
      listenerRegistered = false
    }
  }

  private fun handleIncomingAndroidLocation(loc: Location) {
    // Deduplicate stale fixes returned repeatedly by getLastKnownLocation() so offRouteStrikes never double-fire
    if (!TransitEngine.isFreshLocationFix(loc.time, lastProcessedLocationTimeMs)) return
    lastProcessedLocationTimeMs = loc.time

    val accuracy = if (loc.hasAccuracy() && loc.accuracy > 0f) loc.accuracy else null
    lastGpsAccuracyMetres = accuracy
    val speed = if (loc.hasSpeed() && loc.speed >= 0f) loc.speed else null
    if (loc.hasBearing() && (speed ?: 0f) >= 0.8f && smoothedHeadingDeg == null) {
      _state.update { it.copy(liveHeadingDeg = loc.bearing) }
    }
    onLiveGpsCoordinate(
      pt = GeoPoint(loc.latitude, loc.longitude),
      accuracyMetres = accuracy,
      speedMps = speed
    )
  }

  fun onLiveGpsCoordinate(
    pt: GeoPoint,
    accuracyMetres: Float? = null,
    speedMps: Float? = null
  ) {
    val inLondon = TransitEngine.isInsideLondonNetwork(pt.lat, pt.lon)
    if (!inLondon) {
      _state.update { s ->
        s.copy(
          gpsOutsideLondon = true,
          editingOrigin = s.origin == null
        )
      }
      return
    }

    val gpsPlace = buildGpsPlace(pt)
    val before = _state.value
    val shouldAutoSetOrigin = !before.customOriginOverride
    val rewardEval = RewardZoneEngine.evaluateUpdate(
      point = pt,
      accuracyMetres = accuracyMetres,
      unlockedZoneIds = before.rewardUnlockedZoneIds,
      popupVisible = before.rewardPopupVisible
    )
    if (rewardEval.newlyTriggered) {
      store.saveRewardUnlockedZones(rewardEval.unlockedZoneIds)
      refreshRewardConfig()
      ensureRewardConfigPolling()
    }

    _state.update { s ->
      s.copy(
        liveGps = pt,
        gpsOutsideLondon = false,
        origin = if (shouldAutoSetOrigin) gpsPlace else s.origin,
        originText = if (shouldAutoSetOrigin) gpsPlace.name else s.originText,
        editingOrigin = if (shouldAutoSetOrigin) false else s.editingOrigin,
        activeField = if (shouldAutoSetOrigin && s.activeField == SearchField.ORIGIN) SearchField.DESTINATION else s.activeField,
        rewardUnlockedZoneIds = rewardEval.unlockedZoneIds,
        rewardActiveZoneId = rewardEval.activeZone?.id ?: s.rewardActiveZoneId,
        rewardPopupVisible = rewardEval.popupVisible
      )
    }

    val cur = _state.value

    val prevNearby = lastNearbyAnchor
    if (cur.isOnline && (prevNearby == null || TransitEngine.haversineMetres(prevNearby, pt) >= 140)) {
      refreshNearbyStops(force = false)
    }

    if (
      TransitEngine.shouldAutoPlanSearchOnGps(
        surfaceIsSearch = cur.surface == DockSurface.SEARCH,
        confirmedDestinationName = cur.destination?.name,
        destinationText = cur.destinationText,
        hasOrigin = cur.origin != null,
        isPlanning = cur.isPlanning,
        hasPendingSaveSlot = cur.pendingSaveSlot != null,
        hasSuggestionsOrDisambig = cur.suggestions.isNotEmpty() || cur.destDisambig.isNotEmpty(),
        isOnline = cur.isOnline
      )
    ) {
      planCurrentRoute()
      return
    }

    if (cur.surface == DockSurface.PREVIEW && !cur.customOriginOverride && cur.recommended != null && !cur.isPlanning && cur.isOnline) {
      val prevStart = cur.recommended.origin.point ?: cur.recommended.allPoints.firstOrNull()
      val now = System.currentTimeMillis()
      val trustedFix = accuracyMetres == null || accuracyMetres <= TransitEngine.GPS_HIGH_CONFIDENCE_ACCURACY_METRES
      if (trustedFix && prevStart != null && TransitEngine.haversineMetres(pt, prevStart) > 150 && now - lastPreviewReplanAtMs > 20_000L) {
        lastPreviewReplanAtMs = now
        planCurrentRoute()
        return
      }
    }

    val trip = cur.activeTrip
    if (cur.surface == DockSurface.ACTIVE_TRIP && trip != null) {
      val nowGpsMs = System.currentTimeMillis()
      val decision = TransitEngine.evaluateLiveGpsUpdate(trip, pt, accuracyMetres, speedMps)
      val candidateWithGps = decision.updatedTrip.copy(lastGpsAtMs = nowGpsMs)
      val curLeg = candidateWithGps.currentLeg
      val enrichedTrip = if (
        curLeg != null &&
        candidateWithGps.phase == TripPhase.ON_BOARD &&
        Navigation3DEngine.isRailMode(curLeg.mode)
      ) {
        val pose = Navigation3DEngine.resolveActiveVehiclePose(curLeg, candidateWithGps, nowGpsMs)
        if (pose?.source == PositionSource.ESTIMATED_UNDERGROUND) {
          // Build from candidateWithGps (preserving alertedApproachingLegIndex!) so approaching alerts don't re-fire every 5s
          Navigation3DEngine.applyUndergroundTick(
            candidateWithGps.copy(liveGps = pt, lastGpsAtMs = nowGpsMs),
            nowGpsMs
          )
        } else {
          candidateWithGps.copy(positionSource = PositionSource.GPS)
        }
      } else {
        candidateWithGps.copy(
          positionSource = if (accuracyMetres == null || accuracyMetres <= 45f) {
            PositionSource.GPS
          } else {
            candidateWithGps.positionSource
          }
        )
      }
      if (decision.autoFinished) {
        _state.update { it.copy(activeTrip = enrichedTrip) }
        WaylineTripService.sendAlert(
          getApplication(),
          title = "Arrived at ${trip.journey.destination.name}",
          detail = "Your Wayline trip is complete."
        )
        finishTrip()
        return
      }

      val enteredOnBoard = Navigation3DEngine.shouldAutoEngageOnBoardChaseView(
        prevPhase = trip.phase,
        nextPhase = enrichedTrip.phase,
        mode = enrichedTrip.currentLeg?.mode ?: TransportMode.WALK
      )
      _state.update { s ->
        s.copy(
          activeTrip = enrichedTrip,
          is3D = if (enteredOnBoard) true else s.is3D,
          followUser = if (enteredOnBoard) true else s.followUser,
          activeExpanded = if (enteredOnBoard) false else s.activeExpanded,
          recenterTick = if (enteredOnBoard) s.recenterTick + 1 else s.recenterTick
        )
      }
      syncTripNotification(enrichedTrip)

      if (decision.approachingAlightAlert) {
        val alightName = enrichedTrip.currentLeg?.toName ?: trip.journey.destination.name
        WaylineTripService.sendAlert(
          getApplication(),
          title = "Get off at next stop: $alightName",
          detail = "Prepare to alight from ${enrichedTrip.currentLeg?.lineLabel ?: "your service"}."
        )
      }

      if (decision.phaseOrLegChanged) {
        ensureUndergroundTicker()
        if (cur.isOnline) fetchArrivalsForCurrentStopIfNeeded()
      }

      val now = System.currentTimeMillis()
      if (decision.triggerOffRouteReplan && cur.isOnline && now - decision.updatedTrip.lastRerouteAtMs >= 25_000L) {
        viewModelScope.launch {
          replanFromLivePosition(pt, reasonPrefix = "Updated from your location")
        }
      }
    }
  }

  private fun syncTripNotification(trip: ActiveTripState) {
    val sig = "${trip.journey.id}:${trip.legIndex}:${trip.phase}:${trip.confirmedStopIndex}:${trip.lastRerouteAtMs}"
    if (sig != lastSavedTripSignature) {
      lastSavedTripSignature = sig
      store.saveActiveTrip(trip)
    }
    val leg = trip.currentLeg ?: return
    val eta = "${trip.remainingMinutes} min · ${TransitEngine.formatClockTime(trip.journey.arriveTime)}"
    val title = when (trip.phase) {
      TripPhase.WALKING -> {
        val turn = trip.activeWalkStepIndex?.let { leg.walkSteps.getOrNull(it) }
        turn?.description ?: "Walk to ${leg.toName}"
      }
      TripPhase.AT_STOP -> "Board ${leg.lineLabel} at ${leg.fromName}"
      TripPhase.ON_BOARD -> "Get off at ${leg.toName}"
      TripPhase.ARRIVED -> "Arrived at ${trip.journey.destination.name}"
    }
    val subtitle = when (trip.phase) {
      TripPhase.WALKING -> {
        val m = trip.liveRemainingLegMetres ?: leg.distanceMetres
        if (m != null) "${TransitEngine.formatDistance(m)} left to ${leg.toName}" else "${leg.durationMinutes} min walk"
      }
      TripPhase.AT_STOP -> {
        val nextDue = trip.liveArrivals.firstOrNull()?.countdownLabel
        if (nextDue != null) "Next ${leg.lineLabel}: $nextDue${leg.towards?.let { " → $it" }.orEmpty()}"
        else leg.towards?.let { "Towards $it" } ?: "Waiting at ${leg.fromName}"
      }
      TripPhase.ON_BOARD -> {
        val stops = trip.liveRemainingStops ?: (leg.intermediateStops.size + 1)
        val estTag = if (trip.positionSource == PositionSource.ESTIMATED_UNDERGROUND) "Tunnel est. · " else ""
        "$estTag$stops ${if (stops == 1) "stop" else "stops"} remaining on ${leg.lineLabel}"
      }
      TripPhase.ARRIVED -> "Journey complete"
    }
    WaylineTripService.startOrUpdate(getApplication(), title = title, subtitle = subtitle, eta = eta)
  }

  private fun buildGpsPlace(pt: GeoPoint): PlaceItem = PlaceItem(
    id = TransitEngine.formatCoordPair(pt),
    name = "Current location",
    subtitle = "Live GPS",
    point = pt,
    isGps = true
  )

  fun toggle3D() {
    val next = !_state.value.is3D
    store.saveIs3D(next)
    _state.update { it.copy(is3D = next) }
  }

  fun setTheme(mode: ThemeMode) {
    store.saveTheme(mode)
    _state.update { it.copy(themeMode = mode) }
  }

  fun setDefaultFilter(filter: RouteFilter) {
    store.saveDefaultFilter(filter)
    _state.update { it.copy(defaultFilter = filter, filter = filter) }
  }

  fun setReducedMotion(enabled: Boolean) {
    store.saveReducedMotion(enabled)
    _state.update { it.copy(reducedMotion = enabled) }
  }

  fun dismissErrorToast() {
    _state.update { it.copy(errorToast = null) }
  }

  fun dismissRerouteNotice() {
    _state.update { s ->
      s.copy(
        activeTrip = s.activeTrip?.copy(
          previousMutedPath = emptyList(),
          rerouteBanner = null,
          rerouteNotice = null
        )
      )
    }
  }

  fun revertRerouteToPrevious() {
    val trip = _state.value.activeTrip ?: return
    val notice = trip.rerouteNotice
    val prevJourney = notice?.previousJourney
    if (prevJourney == null) {
      dismissRerouteNotice()
      return
    }
    val restoredIdx = (notice.previousLegIndex ?: 0).coerceIn(0, (prevJourney.legs.size - 1).coerceAtLeast(0))
    val restoredLeg = prevJourney.legs.getOrNull(restoredIdx)
    val restoredPhase = notice.previousPhase
      ?: if (restoredLeg?.mode?.isTransit == true) TripPhase.AT_STOP else TripPhase.WALKING
    val restored = trip.copy(
      journey = prevJourney,
      legIndex = restoredIdx,
      phase = restoredPhase,
      travelledLegPath = emptyList(),
      remainingLegPath = restoredLeg?.path.orEmpty(),
      liveRemainingLegMetres = notice.previousRemainingMetres ?: restoredLeg?.distanceMetres,
      liveRemainingStops = notice.previousRemainingStops
        ?: if (restoredLeg?.mode?.isTransit == true) restoredLeg.intermediateStops.size + 1 else null,
      legProgressFraction = notice.previousProgressFraction ?: 0f,
      legBoardedAtMs = notice.previousBoardedAtMs,
      confirmedStopIndex = notice.previousConfirmedStopIndex,
      previousMutedPath = emptyList(),
      rerouteBanner = null,
      rerouteNotice = null
    )
    _state.update {
      it.copy(
        recommended = prevJourney,
        activeTrip = restored
      )
    }
    syncTripNotification(restored)
    ensureUndergroundTicker()
  }

  fun setSchedule(mode: DepartureMode, date: String? = null, time: String? = null) {
    val london = ZoneId.of("Europe/London")
    val defZdt = ZonedDateTime.now(london).plusMinutes(15)
    val nextDate = if (mode == DepartureMode.NOW) null else (date ?: _state.value.scheduleDate ?: defZdt.toLocalDate().toString())
    val nextTime = if (mode == DepartureMode.NOW) null else (time ?: _state.value.scheduleTime ?: defZdt.format(DateTimeFormatter.ofPattern("HH:mm", Locale.ROOT)))
    _state.update {
      it.copy(
        departureMode = mode,
        scheduleDate = nextDate,
        scheduleTime = nextTime
      )
    }
    if (_state.value.surface == DockSurface.PREVIEW && _state.value.origin != null && _state.value.destination != null) {
      planCurrentRoute()
    }
  }

  fun refreshNearbyStops(force: Boolean = false) {
    if (!_state.value.isOnline) return
    val anchor = _state.value.liveGps?.takeIf { !_state.value.gpsOutsideLondon }
      ?: GeoPoint(51.5154, -0.1310)
    if (!force && lastNearbyAnchor != null && TransitEngine.haversineMetres(lastNearbyAnchor!!, anchor) < 120 && _state.value.nearbyStops.isNotEmpty()) {
      return
    }
    lastNearbyAnchor = anchor
    viewModelScope.launch {
      _state.update { it.copy(isLoadingNearby = true) }
      val res = repo.fetchNearbyStopsResult(anchor.lat, anchor.lon, radius = 450)
      _state.update {
        it.copy(
          nearbyStops = res.getOrDefault(it.nearbyStops),
          isLoadingNearby = false
        )
      }
    }
  }

  fun openStopBoard(stopId: String, fallbackName: String? = null) {
    if (stopId.isBlank()) return
    _state.update {
      it.copy(
        overlay = OverlaySheet.STOP_BOARD,
        selectedStopId = stopId,
        selectedStopFallbackName = fallbackName.orEmpty(),
        stopBoard = if (it.selectedStopId == stopId) it.stopBoard else null,
        isLoadingStopBoard = true
      )
    }
    refreshSelectedStopBoard(startLoop = true)
  }

  fun refreshSelectedStopBoard(startLoop: Boolean = false) {
    val stopId = _state.value.selectedStopId ?: return
    if (!_state.value.isOnline) {
      _state.update { it.copy(isLoadingStopBoard = false) }
      return
    }
    if (startLoop) {
      stopBoardLoopJob?.cancel()
      stopBoardLoopJob = viewModelScope.launch {
        while (isActive && _state.value.overlay == OverlaySheet.STOP_BOARD && _state.value.selectedStopId == stopId) {
          val res = repo.fetchStopBoardResult(stopId)
          _state.update { s ->
            if (s.selectedStopId != stopId) s
            else s.copy(
              stopBoard = res.getOrNull() ?: s.stopBoard,
              isLoadingStopBoard = false
            )
          }
          delay(15_000L)
        }
      }
    } else {
      viewModelScope.launch {
        _state.update { it.copy(isLoadingStopBoard = true) }
        val res = repo.fetchStopBoardResult(stopId)
        _state.update { s ->
          if (s.selectedStopId != stopId) s
          else s.copy(
            stopBoard = res.getOrNull() ?: s.stopBoard,
            isLoadingStopBoard = false
          )
        }
      }
    }
  }

  fun routeToStopFromBoard(board: StopBoardModel) {
    val target = PlaceItem(
      id = board.stopId,
      name = board.name,
      stopLetter = board.stopLetter,
      modes = board.modes,
      point = board.point
    )
    stopBoardLoopJob?.cancel()
    _state.update {
      it.copy(
        overlay = OverlaySheet.NONE,
        destination = target,
        destinationText = target.name,
        suggestions = emptyList()
      )
    }
    if (_state.value.origin != null) {
      planCurrentRoute()
    } else {
      openSearch(SearchField.ORIGIN)
    }
  }

  fun onUserDraggedMap() {
    if (_state.value.followUser) {
      _state.update { it.copy(followUser = false) }
    }
  }

  fun recenterMap() {
    _state.update {
      it.copy(
        followUser = true,
        recenterTick = it.recenterTick + 1
      )
    }
  }

  fun stepZoom(delta: Double) {
    _state.update {
      it.copy(
        zoomStepDelta = delta,
        zoomStepTick = it.zoomStepTick + 1
      )
    }
  }

  fun replayRoute() {
    _state.update { it.copy(replayTick = it.replayTick + 1) }
  }

  fun openOverlay(sheet: OverlaySheet) {
    if (sheet == OverlaySheet.LINE_BOARD) refreshLineBoard()
    if (sheet == OverlaySheet.NEARBY_STOPS) refreshNearbyStops(force = true)
    _state.update { it.copy(overlay = sheet) }
  }

  fun closeOverlay() {
    stopBoardLoopJob?.cancel()
    _state.update { it.copy(overlay = OverlaySheet.NONE) }
  }

  fun enableOriginOverride() {
    _state.update {
      it.copy(
        editingOrigin = true,
        activeField = SearchField.ORIGIN,
        originText = if (it.origin?.isGps == true) "" else it.originText,
        suggestions = emptyList()
      )
    }
  }

  fun useLiveOrigin() {
    val pt = _state.value.liveGps
    if (pt != null && !_state.value.gpsOutsideLondon) {
      val gpsPlace = buildGpsPlace(pt)
      _state.update {
        it.copy(
          customOriginOverride = false,
          editingOrigin = false,
          origin = gpsPlace,
          originText = gpsPlace.name,
          activeField = SearchField.DESTINATION,
          originDisambig = emptyList(),
          errorToast = null
        )
      }
      if (_state.value.destination != null) planCurrentRoute()
    } else {
      _state.update {
        it.copy(
          customOriginOverride = false,
          editingOrigin = true,
          activeField = SearchField.ORIGIN,
          errorToast = if (it.gpsOutsideLondon) "GPS outside London · pick start stop" else "Waiting for GPS · or pick start stop"
        )
      }
    }
  }

  fun openSearch(
    focusField: SearchField = SearchField.DESTINATION,
    saveForSlot: SavedSlot? = null,
    openSchedule: Boolean = false
  ) {
    _state.update { s ->
      val needsOriginInput = s.origin == null && saveForSlot == null
      s.copy(
        surface = DockSurface.SEARCH,
        overlay = OverlaySheet.NONE,
        editingOrigin = s.editingOrigin || needsOriginInput,
        activeField = if (saveForSlot != null) SearchField.DESTINATION else if (needsOriginInput && focusField == SearchField.ORIGIN) SearchField.ORIGIN else focusField,
        pendingSaveSlot = saveForSlot,
        openScheduleOnSearch = openSchedule,
        suggestions = emptyList(),
        errorToast = null
      )
    }
  }

  fun closeSearch() {
    searchJob?.cancel()
    val s = _state.value
    if (s.recommended != null && s.pendingSaveSlot == null) {
      _state.update {
        it.copy(
          surface = DockSurface.PREVIEW,
          pendingSaveSlot = null,
          openScheduleOnSearch = false,
          suggestions = emptyList(),
          originDisambig = emptyList(),
          destDisambig = emptyList(),
          errorToast = null
        )
      }
    } else {
      backToIdle()
    }
  }

  fun routeToSavedPlace(place: PlaceItem) {
    _state.update {
      it.copy(
        overlay = OverlaySheet.NONE,
        destination = place,
        destinationText = place.name,
        suggestions = emptyList(),
        errorToast = null
      )
    }
    if (_state.value.origin != null) {
      planCurrentRoute()
    } else {
      openSearch(SearchField.ORIGIN)
    }
  }

  fun requestEndTripConfirm() {
    _state.update { it.copy(showEndTripConfirm = true) }
  }

  fun cancelEndTripConfirm() {
    _state.update { it.copy(showEndTripConfirm = false) }
  }

  fun backToIdle() {
    monitorJob?.cancel()
    undergroundTickerJob?.cancel()
    planJob?.cancel()
    searchJob?.cancel()
    WaylineTripService.stop(getApplication())
    lastSavedTripSignature = null
    store.saveActiveTrip(null)
    _state.update {
      it.copy(
        surface = DockSurface.IDLE,
        overlay = OverlaySheet.NONE,
        activeTrip = null,
        activeExpanded = false,
        showEndTripConfirm = false,
        pendingSaveSlot = null,
        openScheduleOnSearch = false,
        departureMode = DepartureMode.NOW,
        scheduleDate = null,
        scheduleTime = null,
        errorToast = null,
        spineExpanded = false,
        followUser = true
      )
    }
  }

  fun focusSearchField(field: SearchField) {
    _state.update { it.copy(activeField = field, suggestions = emptyList()) }
    val currentQuery = if (field == SearchField.ORIGIN) _state.value.originText else _state.value.destinationText
    if (currentQuery.length >= 2 && !(field == SearchField.ORIGIN && _state.value.origin?.isGps == true)) {
      triggerPlaceSearch(currentQuery)
    }
  }

  fun onSearchQueryChanged(field: SearchField, text: String) {
    _state.update {
      if (field == SearchField.ORIGIN) {
        it.copy(
          activeField = SearchField.ORIGIN,
          customOriginOverride = text.isNotBlank(),
          editingOrigin = true,
          originText = text,
          // Keep confirmed origin null while typing a draft so GPS ticks never hijack mid-search
          origin = null,
          originDisambig = emptyList(),
          errorToast = null
        )
      } else {
        it.copy(
          activeField = SearchField.DESTINATION,
          destinationText = text,
          // Keep confirmed destination null while typing a draft so GPS ticks never auto-plan partial text
          destination = null,
          destDisambig = emptyList(),
          errorToast = null
        )
      }
    }
    triggerPlaceSearch(text)
  }

  private fun triggerPlaceSearch(query: String) {
    searchJob?.cancel()
    val trimmed = query.trim()
    if (trimmed.length < 2) {
      _state.update { it.copy(suggestions = emptyList(), isSearching = false) }
      return
    }
    if (!_state.value.isOnline) {
      _state.update { it.copy(isSearching = false, errorToast = "Offline · connect to search London stops") }
      return
    }
    searchJob = viewModelScope.launch {
      _state.update { it.copy(isSearching = true) }
      delay(180L)
      val results = repo.searchPlaces(trimmed)
      _state.update { it.copy(suggestions = results, isSearching = false) }
    }
  }

  fun swapOriginAndDestination() {
    _state.update {
      it.copy(
        customOriginOverride = true,
        editingOrigin = true,
        origin = it.destination,
        destination = it.origin,
        originText = it.destinationText,
        destinationText = it.originText,
        originDisambig = emptyList(),
        destDisambig = emptyList(),
        errorToast = null
      )
    }
    if (_state.value.origin != null && _state.value.destination != null) {
      planCurrentRoute()
    }
  }

  fun selectSuggestion(place: PlaceItem) {
    val slotToSave = _state.value.pendingSaveSlot
    if (slotToSave != null) {
      val updated = store.upsertSavedPlace(slotToSave, place)
      _state.update {
        it.copy(
          savedPlaces = updated,
          pendingSaveSlot = null,
          destination = place,
          destinationText = place.name,
          suggestions = emptyList()
        )
      }
      if (_state.value.origin != null) {
        planCurrentRoute()
      } else {
        _state.update { it.copy(editingOrigin = true, activeField = SearchField.ORIGIN) }
      }
      return
    }

    if (_state.value.activeField == SearchField.ORIGIN) {
      _state.update {
        it.copy(
          customOriginOverride = true,
          editingOrigin = false,
          origin = place,
          originText = place.name,
          suggestions = emptyList(),
          originDisambig = emptyList(),
          activeField = SearchField.DESTINATION
        )
      }
      if (_state.value.destination != null) planCurrentRoute()
    } else {
      _state.update {
        it.copy(
          destination = place,
          destinationText = place.name,
          suggestions = emptyList(),
          destDisambig = emptyList()
        )
      }
      if (_state.value.origin != null) {
        planCurrentRoute()
      } else {
        _state.update { it.copy(editingOrigin = true, activeField = SearchField.ORIGIN) }
      }
    }
  }

  fun selectFilter(filter: RouteFilter) {
    _state.update { it.copy(filter = filter, errorToast = null) }
    if (_state.value.origin != null && _state.value.destination != null) {
      planCurrentRoute()
    }
  }

  fun tapQuickSlot(slot: SavedSlot) {
    val saved = _state.value.savedPlaces.firstOrNull { it.slot == slot }
    if (saved == null) {
      openSearch(focusField = SearchField.DESTINATION, saveForSlot = slot)
      return
    }
    _state.update {
      it.copy(
        destination = saved.place,
        destinationText = saved.place.name,
        surface = DockSurface.SEARCH,
        editingOrigin = it.origin == null,
        activeField = if (it.origin == null) SearchField.ORIGIN else SearchField.DESTINATION
      )
    }
    if (_state.value.origin != null) planCurrentRoute()
  }

  fun repeatTrip(trip: RecentTripModel) {
    val liveOrigin = _state.value.liveGps?.takeIf { !_state.value.gpsOutsideLondon }?.let(::buildGpsPlace)
    val effectiveOrigin = liveOrigin ?: trip.origin
    _state.update {
      it.copy(
        customOriginOverride = liveOrigin == null && !trip.origin.isGps,
        origin = effectiveOrigin,
        originText = effectiveOrigin.name,
        destination = trip.destination,
        destinationText = trip.destination.name,
        filter = trip.filter,
        overlay = OverlaySheet.NONE
      )
    }
    planCurrentRoute()
  }

  fun planCurrentRoute() {
    if (!_state.value.isOnline) {
      _state.update { it.copy(isPlanning = false, errorToast = "Offline · connect to plan a new route") }
      return
    }
    val liveOrig = _state.value.liveGps
      ?.takeIf { !_state.value.gpsOutsideLondon && !_state.value.customOriginOverride }
      ?.let(::buildGpsPlace)
    val typedOrig = _state.value.originText.trim().takeIf { it.isNotBlank() && _state.value.customOriginOverride }
      ?.let { PlaceItem(id = it, name = it) }
    val typedDest = _state.value.destinationText.trim().takeIf { it.isNotBlank() }
      ?.let { PlaceItem(id = it, name = it) }
    val orig = liveOrig ?: _state.value.origin ?: typedOrig
    val dest = _state.value.destination ?: typedDest
    val filt = _state.value.filter
    if (orig == null || dest == null) {
      _state.update {
        it.copy(
          editingOrigin = orig == null,
          errorToast = if (orig == null) "Pick start station" else "Pick destination"
        )
      }
      return
    }
    if (orig.id.equals(dest.id, true) && orig.name.equals(dest.name, true)) {
      _state.update { it.copy(errorToast = "Already at destination") }
      return
    }

    planJob?.cancel()
    planJob = viewModelScope.launch {
      _state.update { it.copy(isPlanning = true, errorToast = null, suggestions = emptyList()) }
      val depMode = _state.value.departureMode
      val sDate = _state.value.scheduleDate
      val sTime = _state.value.scheduleTime
      when (val res = repo.planJourney(orig, dest, filt, depMode, sDate, sTime)) {
        is PlanOutcome.Success -> {
          val updatedRecents = store.recordTrip(
            RecentTripModel(
              id = "trip-${System.currentTimeMillis()}",
              origin = res.recommended.origin,
              destination = res.recommended.destination,
              durationMinutes = res.recommended.durationMinutes,
              filter = filt,
              timestampMs = System.currentTimeMillis()
            )
          )
          _state.update {
            it.copy(
              isPlanning = false,
              recommended = res.recommended,
              alternatives = res.alternatives,
              recentTrips = updatedRecents,
              originDisambig = emptyList(),
              destDisambig = emptyList(),
              spineExpanded = false,
              followUser = true,
              surface = DockSurface.PREVIEW
            )
          }
          refreshLineBoard()
        }
        is PlanOutcome.Disambiguation -> {
          _state.update {
            it.copy(
              isPlanning = false,
              editingOrigin = res.originChoices.isNotEmpty() || it.editingOrigin,
              originDisambig = res.originChoices,
              destDisambig = res.destinationChoices,
              surface = DockSurface.SEARCH
            )
          }
        }
        is PlanOutcome.Empty -> {
          _state.update { it.copy(isPlanning = false, errorToast = res.reason) }
        }
        is PlanOutcome.Error -> {
          _state.update { it.copy(isPlanning = false, errorToast = res.message) }
        }
      }
    }
  }

  fun toggleSpineExpanded() {
    _state.update { it.copy(spineExpanded = !it.spineExpanded) }
  }

  fun setSpineExpanded(expanded: Boolean) {
    _state.update { it.copy(spineExpanded = expanded) }
  }

  fun toggleActiveExpanded() {
    _state.update { it.copy(activeExpanded = !it.activeExpanded) }
  }

  fun setActiveExpanded(expanded: Boolean) {
    _state.update { it.copy(activeExpanded = expanded) }
  }

  fun chooseAlternative(alt: JourneyModel) {
    val cur = _state.value.recommended
    val pool = listOfNotNull(cur) + _state.value.alternatives
    val inActive = _state.value.surface == DockSurface.ACTIVE_TRIP && _state.value.activeTrip != null
    if (inActive) {
      val prev = _state.value.activeTrip!!
      val first = alt.legs.firstOrNull()
      val base = ActiveTripState(
        journey = alt,
        previousMutedPath = prev.journey.allPoints,
        legIndex = 0,
        phase = if (first?.mode?.isTransit == true) TripPhase.AT_STOP else TripPhase.WALKING,
        startedAtMs = prev.startedAtMs,
        lastRerouteAtMs = System.currentTimeMillis(),
        rerouteBanner = "Switched route",
        rerouteNotice = RerouteNotice(
          isFailure = false,
          headline = "Route switched",
          detail = "${alt.durationMinutes} min · ${alt.tag}",
          timeDelta = alt.deltaLabel.takeIf { it.isNotBlank() }
        ),
        liveGps = _state.value.liveGps,
        remainingLegPath = first?.path.orEmpty(),
        liveRemainingLegMetres = first?.distanceMetres,
        liveRemainingStops = if (first?.mode?.isTransit == true) first.intermediateStops.size + 1 else null
      )
      _state.update {
        it.copy(
          recommended = alt,
          alternatives = pool.filterNot { item -> item.id == alt.id },
          activeTrip = base,
          overlay = OverlaySheet.NONE
        )
      }
      syncTripNotification(base)
      ensureUndergroundTicker()
      fetchArrivalsForCurrentStopIfNeeded()
    } else {
      _state.update {
        it.copy(
          recommended = alt,
          alternatives = pool.filterNot { item -> item.id == alt.id },
          overlay = OverlaySheet.NONE,
          spineExpanded = false,
          surface = DockSurface.PREVIEW
        )
      }
    }
  }

  fun startActiveTrip() {
    val journey = _state.value.recommended ?: return
    val firstLeg = journey.legs.firstOrNull() ?: return
    val initialPhase = if (firstLeg.mode.isTransit) TripPhase.AT_STOP else TripPhase.WALKING
    val currentGps = _state.value.liveGps

    val baseTrip = ActiveTripState(
      journey = journey,
      legIndex = 0,
      phase = initialPhase,
      startedAtMs = System.currentTimeMillis(),
      liveGps = currentGps,
      remainingLegPath = firstLeg.path,
      liveRemainingLegMetres = firstLeg.distanceMetres,
      liveRemainingStops = if (firstLeg.mode.isTransit) firstLeg.intermediateStops.size + 1 else null
    )
    val hydrated = if (currentGps != null && !_state.value.gpsOutsideLondon) {
      TransitEngine.evaluateLiveGpsUpdate(baseTrip, currentGps, accuracyMetres = lastGpsAccuracyMetres).updatedTrip
    } else baseTrip

    store.saveActiveTrip(hydrated)
    _state.update {
      it.copy(
        activeTrip = hydrated,
        activeExpanded = false,
        showEndTripConfirm = false,
        surface = DockSurface.ACTIVE_TRIP,
        overlay = OverlaySheet.NONE,
        spineExpanded = false,
        followUser = true
      )
    }
    syncTripNotification(hydrated)
    startActiveTripMonitor()
    ensureUndergroundTicker()
  }

  private fun fetchArrivalsForCurrentStopIfNeeded() {
    if (!_state.value.isOnline) return
    viewModelScope.launch {
      fetchArrivalsSuspend()
    }
  }

  private suspend fun fetchArrivalsSuspend(): Boolean {
    val trip = _state.value.activeTrip ?: return true
    val leg = trip.currentLeg ?: return true
    if (!leg.mode.isTransit || leg.fromStopId == null || trip.phase == TripPhase.ON_BOARD) return true
    val res = repo.fetchArrivalsResult(leg.fromStopId, leg.lineId, leg.direction, leg.towards)
    if (res.isSuccess) {
      _state.update { s ->
        s.copy(
          activeTrip = s.activeTrip?.copy(
            liveArrivals = res.getOrDefault(emptyList()),
            arrivalsUpdatedAtMs = System.currentTimeMillis()
          )
        )
      }
      return true
    }
    return false
  }

  private fun startActiveTripMonitor() {
    monitorJob?.cancel()
    monitorJob = viewModelScope.launch {
      var ticks = 0
      var backoffMs = 15_000L
      while (isActive) {
        val active = _state.value.activeTrip ?: break
        if (_state.value.surface != DockSurface.ACTIVE_TRIP) break
        if (_state.value.isOnline) {
          val ok = fetchArrivalsSuspend()
          _state.value.activeTrip?.let(::syncTripNotification)
          backoffMs = if (ok) 15_000L else (backoffMs * 2).coerceAtMost(120_000L)
        }
        delay(backoffMs)
        ticks++

        if (ticks % 3 == 0 && _state.value.isOnline) {
          checkActiveDisruptionsAndReroute(manual = false)
        }
      }
    }
  }

  fun syncUndergroundStop(stopIndex: Int) {
    val trip = _state.value.activeTrip ?: return
    val updated = Navigation3DEngine.applyManualStopSync(trip, stopIndex, System.currentTimeMillis())
    if (updated === trip) return
    _state.update { it.copy(activeTrip = updated) }
    syncTripNotification(updated)
  }

  private fun ensureUndergroundTicker() {
    val active = _state.value.activeTrip
    val leg = active?.currentLeg
    val shouldRun = isInForeground &&
      _state.value.surface == DockSurface.ACTIVE_TRIP &&
      active != null &&
      active.phase == TripPhase.ON_BOARD &&
      leg != null &&
      Navigation3DEngine.isRailMode(leg.mode)
    if (!shouldRun) {
      undergroundTickerJob?.cancel()
      return
    }
    if (undergroundTickerJob?.isActive == true) return
    undergroundTickerJob = viewModelScope.launch {
      var lastNotifMs = 0L
      var lastStops: Int? = null
      while (isActive && isInForeground) {
        val cur = _state.value.activeTrip ?: break
        val curLeg = cur.currentLeg ?: break
        if (_state.value.surface != DockSurface.ACTIVE_TRIP || cur.phase != TripPhase.ON_BOARD || !Navigation3DEngine.isRailMode(curLeg.mode)) {
          break
        }
        val now = System.currentTimeMillis()
        val ticked = Navigation3DEngine.applyUndergroundTick(cur, now)
        if (ticked != cur) {
          _state.update { it.copy(activeTrip = ticked) }
          if (now - lastNotifMs >= 10_000L || ticked.liveRemainingStops != lastStops) {
            lastNotifMs = now
            lastStops = ticked.liveRemainingStops
            syncTripNotification(ticked)
          }
        }
        delay(1_000L)
      }
    }
  }

  fun advanceTripStep() {
    val trip = _state.value.activeTrip ?: return
    val nextLeg = trip.nextLeg

    when (trip.phase) {
      TripPhase.WALKING -> {
        if (nextLeg == null) {
          finishTrip()
        } else {
          val updated = trip.copy(
            legIndex = trip.legIndex + 1,
            phase = if (nextLeg.mode.isTransit) TripPhase.AT_STOP else TripPhase.WALKING,
            travelledLegPath = emptyList(),
            remainingLegPath = nextLeg.path,
            liveRemainingLegMetres = nextLeg.distanceMetres,
            liveRemainingStops = if (nextLeg.mode.isTransit) nextLeg.intermediateStops.size + 1 else null,
            legProgressFraction = 0f,
            liveArrivals = emptyList(),
            rerouteBanner = null,
            rerouteNotice = null,
            offRouteStrikes = 0,
            legBoardedAtMs = null,
            confirmedStopIndex = null,
            confirmedStopAtMs = null,
            positionSource = PositionSource.GPS
          )
          _state.update { it.copy(activeTrip = updated) }
          syncTripNotification(updated)
          startActiveTripMonitor()
          ensureUndergroundTicker()
        }
      }
      TripPhase.AT_STOP -> {
        val now = System.currentTimeMillis()
        val boarded = trip.copy(
          phase = TripPhase.ON_BOARD,
          legBoardedAtMs = now,
          confirmedStopIndex = null,
          confirmedStopAtMs = null,
          rerouteBanner = null,
          rerouteNotice = null,
          offRouteStrikes = 0
        )
        val engageChase = Navigation3DEngine.shouldAutoEngageOnBoardChaseView(
          prevPhase = trip.phase,
          nextPhase = boarded.phase,
          mode = boarded.currentLeg?.mode ?: TransportMode.WALK
        )
        _state.update { s ->
          s.copy(
            activeTrip = boarded,
            is3D = if (engageChase) true else s.is3D,
            followUser = if (engageChase) true else s.followUser,
            activeExpanded = if (engageChase) false else s.activeExpanded,
            recenterTick = if (engageChase) s.recenterTick + 1 else s.recenterTick
          )
        }
        syncTripNotification(boarded)
        ensureUndergroundTicker()
      }
      TripPhase.ON_BOARD -> {
        if (nextLeg == null) {
          finishTrip()
        } else {
          val updated = trip.copy(
            legIndex = trip.legIndex + 1,
            phase = if (nextLeg.mode.isTransit) TripPhase.AT_STOP else TripPhase.WALKING,
            travelledLegPath = emptyList(),
            remainingLegPath = nextLeg.path,
            liveRemainingLegMetres = nextLeg.distanceMetres,
            liveRemainingStops = if (nextLeg.mode.isTransit) nextLeg.intermediateStops.size + 1 else null,
            activeWalkStepIndex = if (nextLeg.mode == TransportMode.WALK && nextLeg.walkSteps.isNotEmpty()) 0 else null,
            legProgressFraction = 0f,
            liveArrivals = emptyList(),
            rerouteBanner = null,
            rerouteNotice = null,
            offRouteStrikes = 0,
            legBoardedAtMs = null,
            confirmedStopIndex = null,
            confirmedStopAtMs = null,
            positionSource = PositionSource.GPS
          )
          _state.update { it.copy(activeTrip = updated) }
          syncTripNotification(updated)
          startActiveTripMonitor()
          ensureUndergroundTicker()
        }
      }
      TripPhase.ARRIVED -> finishTrip()
    }
  }

  fun manualRerouteNow() {
    if (!_state.value.isOnline) {
      _state.update { s ->
        s.copy(
          activeTrip = s.activeTrip?.copy(
            rerouteNotice = RerouteNotice(
              isFailure = true,
              headline = "Offline — keeping current route",
              detail = "Reconnect to check live alternatives"
            )
          )
        )
      }
      return
    }
    viewModelScope.launch {
      val pt = _state.value.liveGps?.takeIf { !_state.value.gpsOutsideLondon }
      if (pt != null && _state.value.activeTrip?.phase != TripPhase.ON_BOARD) {
        replanFromLivePosition(pt, reasonPrefix = "Updated from your location")
      } else {
        checkActiveDisruptionsAndReroute(manual = true)
      }
    }
  }

  private suspend fun replanFromLivePosition(pt: GeoPoint, reasonPrefix: String) {
    val trip = _state.value.activeTrip ?: return
    val now = System.currentTimeMillis()
    val origin = if (trip.phase == TripPhase.ON_BOARD) {
      TransitEngine.resolveMidTransitOrigin(trip.copy(liveGps = pt))
    } else {
      buildGpsPlace(pt)
    }

    when (val res = repo.planJourney(origin, trip.journey.destination, _state.value.filter)) {
      is PlanOutcome.Success -> {
        val candidate = res.recommended
        val first = candidate.legs.firstOrNull()
        val viaLabel = candidate.legs.firstOrNull { it.mode.isTransit }?.lineLabel ?: "Walk"
        val diff = candidate.durationMinutes - trip.remainingMinutes
        val diffStr = when {
          diff > 0 -> "+${diff}m"
          diff < 0 -> "${diff}m"
          else -> "Same ETA"
        }
        val base = ActiveTripState(
          journey = candidate,
          previousMutedPath = trip.journey.allPoints,
          legIndex = 0,
          phase = if (first?.mode?.isTransit == true) TripPhase.AT_STOP else TripPhase.WALKING,
          startedAtMs = trip.startedAtMs,
          lastRerouteAtMs = now,
          rerouteBanner = "$reasonPrefix · via $viaLabel",
          rerouteNotice = RerouteNotice(
            isFailure = false,
            headline = "$reasonPrefix · via $viaLabel",
            detail = "${candidate.durationMinutes} min · ${candidate.tag}",
            timeDelta = diffStr,
            previousJourney = trip.journey,
            replacementJourney = candidate,
            wasBlocking = trip.journey.isBlocked,
            previousLegIndex = trip.legIndex,
            previousPhase = trip.phase,
            previousProgressFraction = trip.legProgressFraction,
            previousRemainingMetres = trip.liveRemainingLegMetres,
            previousRemainingStops = trip.liveRemainingStops,
            previousBoardedAtMs = trip.legBoardedAtMs,
            previousConfirmedStopIndex = trip.confirmedStopIndex
          ),
          liveArrivals = emptyList(),
          liveGps = pt,
          remainingLegPath = first?.path.orEmpty(),
          liveRemainingLegMetres = first?.distanceMetres,
          liveRemainingStops = if (first?.mode?.isTransit == true) first.intermediateStops.size + 1 else null
        )
        val hydrated = TransitEngine.evaluateLiveGpsUpdate(base, pt).updatedTrip
        _state.update {
          it.copy(
            recommended = candidate,
            alternatives = res.alternatives,
            activeTrip = hydrated
          )
        }
        syncTripNotification(hydrated)
        WaylineTripService.sendAlert(
          getApplication(),
          title = "Route updated · via $viaLabel",
          detail = "${candidate.durationMinutes} min ($diffStr) · ${candidate.tag}"
        )
        fetchArrivalsForCurrentStopIfNeeded()
      }
      is PlanOutcome.Empty -> {
        _state.update { s ->
          s.copy(
            activeTrip = s.activeTrip?.copy(
              lastRerouteAtMs = now,
              rerouteNotice = RerouteNotice(
                isFailure = true,
                headline = "No replacement route found",
                detail = res.reason
              )
            )
          )
        }
      }
      is PlanOutcome.Error -> {
        _state.update { s ->
          s.copy(
            activeTrip = s.activeTrip?.copy(
              lastRerouteAtMs = now,
              rerouteNotice = RerouteNotice(
                isFailure = true,
                headline = "Could not recalculate route",
                detail = res.message
              )
            )
          )
        }
      }
      is PlanOutcome.Disambiguation -> Unit
    }
  }

  private suspend fun checkActiveDisruptionsAndReroute(manual: Boolean) {
    val trip = _state.value.activeTrip ?: return
    val now = System.currentTimeMillis()
    if (!manual && now - trip.lastRerouteAtMs < 90_000L) return

    val origin = TransitEngine.resolveMidTransitOrigin(trip)
    when (val res = repo.planJourney(origin, trip.journey.destination, _state.value.filter)) {
      is PlanOutcome.Success -> {
        val candidate = res.recommended
        val sameRoute = candidate.id == trip.journey.id
        if (manual && sameRoute && !trip.journey.isBlocked) {
          _state.update { s ->
            s.copy(
              activeTrip = s.activeTrip?.copy(
                lastRerouteAtMs = now,
                rerouteNotice = RerouteNotice(
                  isFailure = false,
                  headline = "Route is up to date",
                  detail = "Your current route is still the best option right now."
                )
              )
            )
          }
        } else if (manual || (!sameRoute && (trip.journey.isBlocked || candidate.durationMinutes + 4 <= trip.remainingMinutes))) {
          val first = candidate.legs.firstOrNull()
          val diff = candidate.durationMinutes - trip.remainingMinutes
          val diffTag = if (diff > 0) "+${diff}m" else "${diff}m"
          val viaLabel = candidate.legs.firstOrNull { it.mode.isTransit }?.lineLabel ?: "Walk"
          val reasonText = if (trip.journey.isBlocked) "Avoids reported disruption" else "Faster route found"
          val updatedTrip = trip.copy(
            journey = candidate,
            previousMutedPath = trip.journey.allPoints,
            legIndex = 0,
            phase = if (first?.mode?.isTransit == true) TripPhase.AT_STOP else TripPhase.WALKING,
            travelledLegPath = emptyList(),
            remainingLegPath = first?.path.orEmpty(),
            liveRemainingLegMetres = first?.distanceMetres,
            liveRemainingStops = if (first?.mode?.isTransit == true) first.intermediateStops.size + 1 else null,
            legProgressFraction = 0f,
            legBoardedAtMs = null,
            confirmedStopIndex = null,
            confirmedStopAtMs = null,
            positionSource = PositionSource.GPS,
            activeWalkStepIndex = if (first?.mode == TransportMode.WALK && first.walkSteps.isNotEmpty()) 0 else null,
            lastRerouteAtMs = now,
            rerouteBanner = "Rerouted via $viaLabel ($diffTag)",
            rerouteNotice = RerouteNotice(
              isFailure = false,
              headline = "Route changed · via $viaLabel",
              detail = reasonText,
              timeDelta = diffTag,
              previousJourney = trip.journey,
              replacementJourney = candidate,
              wasBlocking = trip.journey.isBlocked,
              previousLegIndex = trip.legIndex,
              previousPhase = trip.phase,
              previousProgressFraction = trip.legProgressFraction,
              previousRemainingMetres = trip.liveRemainingLegMetres,
              previousRemainingStops = trip.liveRemainingStops,
              previousBoardedAtMs = trip.legBoardedAtMs,
              previousConfirmedStopIndex = trip.confirmedStopIndex
            ),
            liveArrivals = emptyList(),
            offRouteStrikes = 0,
            alertedApproachingLegIndex = null
          )
          _state.update {
            it.copy(
              recommended = candidate,
              alternatives = res.alternatives,
              activeTrip = updatedTrip
            )
          }
          syncTripNotification(updatedTrip)
          WaylineTripService.sendAlert(
            getApplication(),
            title = "Route changed · via $viaLabel",
            detail = "$reasonText ($diffTag)"
          )
          fetchArrivalsForCurrentStopIfNeeded()
        }
      }
      is PlanOutcome.Empty -> if (manual || trip.journey.isBlocked) {
        _state.update { s ->
          s.copy(
            activeTrip = s.activeTrip?.copy(
              lastRerouteAtMs = now,
              rerouteNotice = RerouteNotice(
                isFailure = true,
                headline = "No replacement route available",
                detail = res.reason
              )
            )
          )
        }
      }
      is PlanOutcome.Error -> if (manual) {
        _state.update { s ->
          s.copy(
            activeTrip = s.activeTrip?.copy(
              lastRerouteAtMs = now,
              rerouteNotice = RerouteNotice(
                isFailure = true,
                headline = "Live check failed",
                detail = res.message
              )
            )
          )
        }
      }
      is PlanOutcome.Disambiguation -> Unit
    }
  }

  fun finishTrip() {
    monitorJob?.cancel()
    undergroundTickerJob?.cancel()
    WaylineTripService.stop(getApplication())
    lastSavedTripSignature = null
    store.saveActiveTrip(null)
    val trip = _state.value.activeTrip ?: return
    val mins = ((System.currentTimeMillis() - trip.startedAtMs) / 60_000L).toInt().coerceAtLeast(1)
    _state.update {
      it.copy(
        activeTrip = null,
        activeExpanded = false,
        showEndTripConfirm = false,
        departureMode = DepartureMode.NOW,
        scheduleDate = null,
        scheduleTime = null,
        completedMinutes = mins,
        surface = DockSurface.ARRIVED
      )
    }
  }

  fun saveDestinationToSlot(slot: SavedSlot) {
    val dest = _state.value.recommended?.destination ?: _state.value.destination ?: return
    val updated = store.upsertSavedPlace(slot, dest)
    _state.update { it.copy(savedPlaces = updated) }
  }

  fun deleteSavedPlace(id: String) {
    _state.update { it.copy(savedPlaces = store.removeSavedPlace(id)) }
  }

  fun deleteRecentTrip(id: String) {
    _state.update { it.copy(recentTrips = store.removeRecentTrip(id)) }
  }

  fun openRewardPopup() {
    _state.update { if (it.rewardUnlocked) it.copy(rewardPopupVisible = true) else it }
    refreshRewardConfig()
    ensureRewardConfigPolling()
  }

  fun previewRewardPopup() {
    _state.update { it.copy(showCreatorDialog = false, rewardPopupVisible = true) }
    refreshRewardConfig()
    ensureRewardConfigPolling()
  }

  fun dismissRewardPopup() {
    rewardConfigLoopJob?.cancel()
    _state.update { it.copy(rewardPopupVisible = false) }
  }

  fun refreshRewardConfig() {
    if (!_state.value.isOnline) return
    viewModelScope.launch {
      repo.fetchRewardConfig().onSuccess { cfg ->
        _state.update { it.copy(rewardConfig = cfg) }
      }
    }
  }

  private fun ensureRewardConfigPolling() {
    rewardConfigLoopJob?.cancel()
    rewardConfigLoopJob = viewModelScope.launch {
      while (isActive && _state.value.rewardPopupVisible) {
        delay(12_000L)
        if (!isInForeground || !_state.value.isOnline) continue
        repo.fetchRewardConfig().onSuccess { cfg ->
          _state.update { it.copy(rewardConfig = cfg) }
        }
      }
    }
  }

  fun openCreatorDialog() {
    _state.update {
      it.copy(
        overlay = OverlaySheet.NONE,
        showCreatorDialog = true,
        creatorError = null,
        creatorSavedNotice = null
      )
    }
    refreshRewardConfig()
  }

  fun closeCreatorDialog() {
    _state.update {
      it.copy(
        showCreatorDialog = false,
        creatorError = null,
        creatorSavedNotice = null
      )
    }
  }

  fun unlockCreatorDialog(pin: String) {
    val cleaned = pin.trim()
    if (cleaned.length < 4) {
      _state.update { it.copy(creatorError = "Enter your creator passcode.") }
      return
    }
    viewModelScope.launch {
      _state.update { it.copy(creatorBusy = true, creatorError = null) }
      val res = repo.saveRewardConfig(pin = cleaned, verifyOnly = true)
      res.onSuccess { cfg ->
        _state.update {
          it.copy(
            creatorBusy = false,
            creatorUnlockedPin = cleaned,
            rewardConfig = cfg,
            creatorError = null
          )
        }
      }.onFailure { err ->
        _state.update {
          it.copy(
            creatorBusy = false,
            creatorError = err.message ?: "Incorrect passcode."
          )
        }
      }
    }
  }

  fun saveCreatorRewardConfig(waitUntil: String?, customText: String) {
    val pin = _state.value.creatorUnlockedPin ?: return
    val cleanedWait = waitUntil?.trim()?.takeIf { it.isNotEmpty() }
    if (cleanedWait != null && !RewardZoneEngine.isValidWaitUntilTime(cleanedWait)) {
      _state.update { it.copy(creatorError = "Time must be 24-hour HH:mm (e.g. 15:30).") }
      return
    }
    viewModelScope.launch {
      _state.update { it.copy(creatorBusy = true, creatorError = null, creatorSavedNotice = null) }
      val res = repo.saveRewardConfig(
        pin = pin,
        waitUntil = cleanedWait,
        customText = customText.trim().take(280),
        verifyOnly = false
      )
      res.onSuccess { cfg ->
        _state.update {
          it.copy(
            creatorBusy = false,
            rewardConfig = cfg,
            creatorError = null,
            creatorSavedNotice = "Saved & live on your partner's app ✓"
          )
        }
      }.onFailure { err ->
        _state.update {
          it.copy(
            creatorBusy = false,
            creatorError = err.message ?: "Unable to save right now."
          )
        }
      }
    }
  }

  fun wipePrivacyData() {
    store.wipeAllUserData()
    _state.update {
      it.copy(
        savedPlaces = emptyList(),
        recentTrips = emptyList(),
        rewardUnlockedZoneIds = emptySet(),
        rewardActiveZoneId = null,
        rewardPopupVisible = false
      )
    }
  }
}
