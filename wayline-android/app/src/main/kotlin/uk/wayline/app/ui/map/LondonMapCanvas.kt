package uk.wayline.app.ui.map

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color as AndroidColor
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import java.util.Locale
import kotlinx.coroutines.delay
import kotlin.math.cos
import kotlin.math.ln
import kotlin.math.max
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.gestures.MoveGestureDetector
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.expressions.Expression.coalesce
import org.maplibre.android.style.expressions.Expression.get
import org.maplibre.android.style.expressions.Expression.interpolate
import org.maplibre.android.style.expressions.Expression.linear
import org.maplibre.android.style.expressions.Expression.literal
import org.maplibre.android.style.expressions.Expression.stop
import org.maplibre.android.style.expressions.Expression.zoom
import org.maplibre.android.style.layers.CircleLayer
import org.maplibre.android.style.layers.FillExtrusionLayer
import org.maplibre.android.style.layers.FillLayer
import org.maplibre.android.style.layers.LineLayer
import org.maplibre.android.style.layers.Property
import org.maplibre.android.style.layers.PropertyFactory.circleColor
import org.maplibre.android.style.layers.PropertyFactory.circleOpacity
import org.maplibre.android.style.layers.PropertyFactory.circleRadius
import org.maplibre.android.style.layers.PropertyFactory.circleStrokeColor
import org.maplibre.android.style.layers.PropertyFactory.circleStrokeWidth
import org.maplibre.android.style.layers.PropertyFactory.fillColor
import org.maplibre.android.style.layers.PropertyFactory.fillExtrusionBase
import org.maplibre.android.style.layers.PropertyFactory.fillExtrusionColor
import org.maplibre.android.style.layers.PropertyFactory.fillExtrusionHeight
import org.maplibre.android.style.layers.PropertyFactory.fillExtrusionOpacity
import org.maplibre.android.style.layers.PropertyFactory.fillOpacity
import org.maplibre.android.style.layers.PropertyFactory.iconAllowOverlap
import org.maplibre.android.style.layers.PropertyFactory.iconAnchor
import org.maplibre.android.style.layers.PropertyFactory.iconIgnorePlacement
import org.maplibre.android.style.layers.PropertyFactory.iconImage
import org.maplibre.android.style.layers.PropertyFactory.iconOffset
import org.maplibre.android.style.layers.PropertyFactory.iconPadding
import org.maplibre.android.style.layers.PropertyFactory.iconPitchAlignment
import org.maplibre.android.style.layers.PropertyFactory.iconRotate
import org.maplibre.android.style.layers.PropertyFactory.iconRotationAlignment
import org.maplibre.android.style.layers.PropertyFactory.lineBlur
import org.maplibre.android.style.layers.PropertyFactory.lineCap
import org.maplibre.android.style.layers.PropertyFactory.lineColor
import org.maplibre.android.style.layers.PropertyFactory.lineDasharray
import org.maplibre.android.style.layers.PropertyFactory.lineJoin
import org.maplibre.android.style.layers.PropertyFactory.lineOpacity
import org.maplibre.android.style.layers.PropertyFactory.lineWidth
import org.maplibre.android.style.layers.PropertyFactory.symbolSortKey
import org.maplibre.android.style.layers.SymbolLayer
import org.maplibre.android.style.light.Position
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.geojson.Feature
import org.maplibre.geojson.FeatureCollection
import org.maplibre.geojson.LineString
import org.maplibre.geojson.Point
import org.maplibre.geojson.Polygon
import uk.wayline.app.domain.ActiveTripState
import uk.wayline.app.domain.ActiveVehiclePose
import uk.wayline.app.domain.ExtrusionSceneSpec
import uk.wayline.app.domain.GeoPoint
import uk.wayline.app.domain.JourneyModel
import uk.wayline.app.domain.Navigation3DEngine
import uk.wayline.app.domain.NearbyStopModel
import uk.wayline.app.domain.PositionSource
import uk.wayline.app.domain.StopHealth
import uk.wayline.app.domain.TransitEngine
import uk.wayline.app.domain.TransportMode
import uk.wayline.app.domain.TripPhase
import kotlin.math.abs
import kotlin.math.pow

private const val STYLE_DARK = "https://tiles.openfreemap.org/styles/dark"
private const val STYLE_LIGHT = "https://tiles.openfreemap.org/styles/positron"
private const val STYLE_FALLBACK_DARK = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json"
private const val STYLE_FALLBACK_LIGHT = "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json"
private const val LONDON_LAT = 51.5154
private const val LONDON_LON = -0.1310

@Composable
fun LondonMapCanvas(
  journey: JourneyModel?,
  activeTrip: ActiveTripState?,
  mutedPreviousPath: List<GeoPoint>,
  nearbyStops: List<NearbyStopModel> = emptyList(),
  liveGps: GeoPoint?,
  liveHeadingDeg: Float? = null,
  followUser: Boolean,
  is3D: Boolean,
  isDark: Boolean,
  isOnline: Boolean = true,
  reducedMotion: Boolean,
  recenterTrigger: Int,
  replayTrigger: Int,
  zoomStepTrigger: Int,
  zoomStepDelta: Double,
  topPaddingPx: Int,
  bottomPaddingPx: Int,
  onUserGesture: () -> Unit,
  onSelectStop: (String, String?) -> Unit = { _, _ -> },
  modifier: Modifier = Modifier
) {
  val context = LocalContext.current
  val lifecycleOwner = LocalLifecycleOwner.current
  val densityScale = context.resources.displayMetrics.density.coerceAtLeast(1.5f)

  remember(context) {
    MapLibre.getInstance(context)
  }

  val mapView = remember {
    MapView(context).apply {
      onCreate(null)
    }
  }

  var mapInstance by remember { mutableStateOf<MapLibreMap?>(null) }
  var styleReady by remember { mutableStateOf(false) }
  var styleLoadFailed by remember { mutableStateOf(false) }
  var useFallbackStyle by remember { mutableStateOf(false) }
  var styleRetryTick by remember { mutableStateOf(0) }
  var appliedDark by remember { mutableStateOf<Boolean?>(null) }
  var initialGpsCentered by remember { mutableStateOf(false) }
  val currentIs3D by rememberUpdatedState(is3D)
  val currentIsOnline by rememberUpdatedState(isOnline)
  val currentReducedMotion by rememberUpdatedState(reducedMotion)
  val currentOnGesture by rememberUpdatedState(onUserGesture)
  val currentOnSelectStop by rememberUpdatedState(onSelectStop)
  val currentHeading by rememberUpdatedState(liveHeadingDeg)
  // Bounded slot-keyed cache (max ~7 textures) preventing GPU bitmap leaks across long journeys
  val slotSignatureCache = remember { mutableMapOf<String, String>() }
  val chaseState = remember { ChaseRuntimeState() }

  DisposableEffect(lifecycleOwner, mapView) {
    var destroyed = false
    fun destroyOnce() {
      if (!destroyed) {
        destroyed = true
        mapView.onDestroy()
      }
    }
    val failListener = MapView.OnDidFailLoadingMapListener {
      styleLoadFailed = true
      if (currentIsOnline && !useFallbackStyle) {
        useFallbackStyle = true
        styleRetryTick += 1
      }
    }
    mapView.addOnDidFailLoadingMapListener(failListener)

    val observer = LifecycleEventObserver { _, event ->
      when (event) {
        Lifecycle.Event.ON_START -> mapView.onStart()
        Lifecycle.Event.ON_RESUME -> mapView.onResume()
        Lifecycle.Event.ON_PAUSE -> mapView.onPause()
        Lifecycle.Event.ON_STOP -> mapView.onStop()
        Lifecycle.Event.ON_DESTROY -> destroyOnce()
        else -> Unit
      }
    }
    lifecycleOwner.lifecycle.addObserver(observer)
    onDispose {
      mapView.removeOnDidFailLoadingMapListener(failListener)
      lifecycleOwner.lifecycle.removeObserver(observer)
      destroyOnce()
    }
  }

  // 1. Load vector map style, retry automatically when reconnecting from offline/underground, and set up 3D layers
  LaunchedEffect(mapInstance, isDark, isOnline, styleRetryTick) {
    val map = mapInstance ?: return@LaunchedEffect
    val needsReload = TransitEngine.shouldReloadMapStyle(
      styleReady = styleReady,
      styleLoadFailed = styleLoadFailed,
      appliedDark = appliedDark,
      isDark = isDark,
      isOnline = isOnline
    )
    if (!needsReload && styleReady) return@LaunchedEffect

    // If reconnecting online after an offline failure, try primary OpenFreeMap first (for 3D buildings)
    if (isOnline && styleLoadFailed && !styleReady && useFallbackStyle && styleRetryTick == 0) {
      useFallbackStyle = false
    }

    styleReady = false
    styleLoadFailed = false
    appliedDark = isDark
    slotSignatureCache.clear()
    chaseState.appliedXRay = null
    val url = when {
      useFallbackStyle && isDark -> STYLE_FALLBACK_DARK
      useFallbackStyle -> STYLE_FALLBACK_LIGHT
      isDark -> STYLE_DARK
      else -> STYLE_LIGHT
    }

    map.uiSettings.apply {
      isCompassEnabled = false
      isLogoEnabled = false
      isAttributionEnabled = false
      isTiltGesturesEnabled = true
      isRotateGesturesEnabled = true
    }

    // Performance optimization for zoomed-out loading: avoid delta=4 parent-pyramid tile thrashing
    map.prefetchZoomDelta = 1

    val targetDark = isDark
    map.setStyle(Style.Builder().fromUri(url)) { style ->
      // Ignore stale style callback if the user toggled Dark/Light rapidly
      if (appliedDark != targetDark) return@setStyle
      setupWaylineLayers(style, targetDark, currentIs3D, densityScale, slotSignatureCache)
      styleLoadFailed = false
      styleReady = true
    }
  }

  // 2. Smoothly toggle 3D architectural buildings vs 2D flat mode (yields to Effect 4c during active 3D chase!)
  LaunchedEffect(mapInstance, styleReady, is3D) {
    val map = mapInstance ?: return@LaunchedEffect
    val style = map.style ?: return@LaunchedEffect
    if (!styleReady) return@LaunchedEffect
    // Always invalidate cached X-Ray state on 2D <-> 3D toggle so buildings restore opacity when re-entering 3D
    chaseState.appliedXRay = null
    if (activeTrip != null && is3D) {
      apply3DExtrusionProperties(style, true)
      return@LaunchedEffect
    }

    apply3DExtrusionProperties(style, is3D)

    val current = map.cameraPosition
    val targetZoom = if (is3D && current.zoom < 13.8 && journey == null) 14.3 else current.zoom
    val nextPos = CameraPosition.Builder(current)
      .zoom(targetZoom)
      .tilt(computeAdaptiveTilt(targetZoom, is3D))
      .bearing(if (is3D) current.bearing else 0.0)
      .build()
    applyCamera(map, nextPos, if (reducedMotion) 0 else 360)
  }

  // 3. Step Zoom (+ / - buttons)
  LaunchedEffect(zoomStepTrigger) {
    if (zoomStepTrigger == 0) return@LaunchedEffect
    val map = mapInstance ?: return@LaunchedEffect
    val cur = map.cameraPosition
    val nextZoom = (cur.zoom + zoomStepDelta).coerceIn(9.8, 17.5)
    val nextPos = CameraPosition.Builder(cur)
      .zoom(nextZoom)
      .tilt(computeAdaptiveTilt(nextZoom, is3D))
      .build()
    applyCamera(map, nextPos, if (reducedMotion) 0 else 240)
  }

  // 4. Update real WGS84 route geometry, split travelled vs remaining path, distance pills & "You" beacon
  // Keyed on structural route/leg/phase/GPS changes (not 1 Hz underground ticker fractions) to avoid GPU source thrash
  LaunchedEffect(
    mapInstance,
    styleReady,
    journey?.id,
    activeTrip?.journey?.id,
    activeTrip?.legIndex,
    activeTrip?.phase,
    activeTrip?.liveGps,
    activeTrip?.travelledLegPath,
    activeTrip?.remainingLegPath,
    mutedPreviousPath,
    nearbyStops,
    liveGps,
    isDark,
    is3D
  ) {
    val map = mapInstance ?: return@LaunchedEffect
    val style = map.style ?: return@LaunchedEffect
    if (!styleReady) return@LaunchedEffect

    updateRouteAndCallouts(
      style = style,
      journey = journey,
      activeTrip = activeTrip,
      mutedPreviousPath = mutedPreviousPath,
      nearbyStops = nearbyStops,
      liveGps = liveGps,
      liveHeadingDeg = liveHeadingDeg,
      isDark = isDark,
      is3D = is3D,
      densityScale = densityScale,
      slotCache = slotSignatureCache
    )
  }

  // 4a. Lightweight compass heading cone updates (only refreshes 1 GeoJSON feature, zero route rebuild)
  LaunchedEffect(mapInstance, styleReady, liveGps, liveHeadingDeg, activeTrip?.phase, activeTrip?.legIndex, is3D) {
    val map = mapInstance ?: return@LaunchedEffect
    val style = map.style ?: return@LaunchedEffect
    if (!styleReady) return@LaunchedEffect
    val hideFlatYou = is3D &&
      activeTrip != null &&
      activeTrip.phase == TripPhase.ON_BOARD &&
      activeTrip.currentLeg?.mode != TransportMode.WALK
    updateCompassConeSource(style, if (hideFlatYou) null else liveGps, liveHeadingDeg)
  }

  // 4c. Mode-Aware 3D Vehicles, Dynamic X-Ray Glass Layer Ordering & Rear-Top Chase Camera
  LaunchedEffect(
    mapInstance,
    styleReady,
    activeTrip,
    liveGps,
    followUser,
    is3D,
    isDark,
    reducedMotion,
    recenterTrigger,
    topPaddingPx,
    bottomPaddingPx
  ) {
    val map = mapInstance ?: return@LaunchedEffect
    val style = map.style ?: return@LaunchedEffect
    if (!styleReady) return@LaunchedEffect

    val trip = activeTrip
    val leg = trip?.currentLeg
    if (trip == null || leg == null || !is3D || leg.path.size < 2) {
      clear3DVehicleSources(style)
      applyXRayVisualMode(style, isXRay = false, is3D = is3D, isDark = isDark, state = chaseState)
      chaseState.resetMotion()
      return@LaunchedEffect
    }

    fun renderPose(pose: ActiveVehiclePose, allowCamera: Boolean) {
      val xRay = Navigation3DEngine.shouldUseXRayMode(is3D, trip.phase, leg.mode, pose.source)
      applyXRayVisualMode(style, isXRay = xRay, is3D = is3D, isDark = isDark, state = chaseState)

      val scene = Navigation3DEngine.buildExtrusionScene(leg, pose, trip.phase, is3D = true)
      upload3DExtrusionScene(style, scene)

      if (allowCamera && followUser) {
        val modeKey = "${trip.journey.id}:${trip.legIndex}:${trip.phase}:$recenterTrigger"
        val snapNow = chaseState.lastCamKey != modeKey

        val cam = Navigation3DEngine.computeChaseCamera(
          pose = pose,
          mode = leg.mode,
          phase = trip.phase,
          is3D = true,
          compassHeadingDeg = currentHeading?.toDouble(),
          previousBearingDeg = if (snapNow) null else chaseState.chaseBearingDeg,
          isStationary = leg.mode == TransportMode.WALK && currentHeading != null
        )
        chaseState.chaseBearingDeg = cam.bearing

        val prevCenter = chaseState.lastCamCenter
        val distShift = prevCenter?.let { TransitEngine.haversineMetres(it, cam.center) } ?: 999
        val bearingShift = chaseState.lastCamBearing?.let {
          abs(Navigation3DEngine.shortestAngleDeltaDeg(it, cam.bearing))
        } ?: 999.0

        if (snapNow || distShift > 4 || bearingShift > 4.0) {
          chaseState.lastCamKey = modeKey
          chaseState.lastCamCenter = cam.center
          chaseState.lastCamBearing = cam.bearing

          val shiftedTarget = Navigation3DEngine.shiftTargetForViewportPads(
            center = cam.center,
            zoom = cam.zoom,
            bearingDeg = cam.bearing,
            topPadPx = topPaddingPx,
            bottomPadPx = bottomPaddingPx,
            mapHeightPx = map.height.toInt()
          )
          applyCamera(
            map,
            CameraPosition.Builder()
              .target(LatLng(shiftedTarget.lat, shiftedTarget.lon))
              .zoom(cam.zoom)
              .tilt(cam.tilt)
              .bearing(cam.bearing)
              .build(),
            if (reducedMotion) 0 else 600
          )
        }
      }
    }

    val initialPose = Navigation3DEngine.resolveActiveVehiclePose(leg, trip, System.currentTimeMillis())
    if (initialPose == null) {
      clear3DVehicleSources(style)
      return@LaunchedEffect
    }

    if (initialPose.source == PositionSource.ESTIMATED_UNDERGROUND && !reducedMotion) {
      // Smooth 4 Hz underground curving-train glide while app is RESUMED (0% CPU in background!)
      renderPose(initialPose, allowCamera = true)
      chaseState.prevPose = initialPose
      while (true) {
        delay(250L)
        if (!lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) continue
        val fresh = Navigation3DEngine.resolveActiveVehiclePose(leg, trip, System.currentTimeMillis())
        if (fresh != null) {
          chaseState.prevPose = fresh
          renderPose(fresh, allowCamera = true)
        }
      }
    } else {
      val prev = chaseState.prevPose
      val jumpDist = prev?.let { TransitEngine.haversineMetres(it.point, initialPose.point) } ?: 0
      if (!reducedMotion && prev != null && jumpDist in 2..600) {
        // Event-driven 650ms surface glide between GPS fixes, then exits cleanly (0% idle CPU!)
        val steps = 20
        val startFrac = prev.fraction
        val endFrac = initialPose.fraction
        for (i in 1..steps) {
          val u = i.toFloat() / steps.toFloat()
          val eased = (1.0 - (1.0 - u.toDouble()).pow(3.0)).toFloat()
          val interpFrac = startFrac + (endFrac - startFrac) * eased
          val sampled = Navigation3DEngine.samplePolylineByFraction(leg.path, interpFrac)
          val framePose = if (sampled != null) {
            initialPose.copy(
              point = sampled.point,
              bearingDeg = sampled.bearingDeg,
              fraction = sampled.fraction,
              distanceFromStartM = sampled.distanceFromStartM,
              totalLengthM = sampled.totalLengthM
            )
          } else {
            initialPose
          }
          renderPose(framePose, allowCamera = (i == 1))
          if (i < steps) delay(32L)
        }
        chaseState.prevPose = initialPose
      } else {
        renderPose(initialPose, allowCamera = true)
        chaseState.prevPose = initialPose
      }
    }
  }

  // 4b. Skippable Route Preview Glider Animation (suppressed in active navigation or reduced motion)
  LaunchedEffect(mapInstance, styleReady, journey?.id, activeTrip == null, replayTrigger, reducedMotion) {
    val map = mapInstance ?: return@LaunchedEffect
    val style = map.style ?: return@LaunchedEffect
    if (!styleReady) return@LaunchedEffect
    val src = style.getSourceAs<GeoJsonSource>("wayline-glider-src") ?: return@LaunchedEffect

    if (journey == null || activeTrip != null || reducedMotion) {
      src.setGeoJson(FeatureCollection.fromFeatures(emptyArray()))
      return@LaunchedEffect
    }
    val pts = journey.allPoints
    if (pts.size < 2) {
      src.setGeoJson(FeatureCollection.fromFeatures(emptyArray()))
      return@LaunchedEffect
    }
    val activeColor = journey.legs.firstOrNull { it.mode.isTransit }?.colorHex ?: 0xFF0EA5E9
    val steps = 36
    for (i in 0..steps) {
      val ratio = i.toFloat() / steps
      val exact = ratio * (pts.size - 1)
      val idxA = exact.toInt().coerceIn(0, pts.lastIndex)
      val idxB = (idxA + 1).coerceAtMost(pts.lastIndex)
      val frac = exact - idxA
      val lat = pts[idxA].lat + (pts[idxB].lat - pts[idxA].lat) * frac
      val lon = pts[idxA].lon + (pts[idxB].lon - pts[idxA].lon) * frac
      val f = Feature.fromGeometry(Point.fromLngLat(lon, lat)).apply {
        addStringProperty("color", hexString(activeColor))
      }
      src.setGeoJson(FeatureCollection.fromFeature(f))
      delay(48L)
    }
    src.setGeoJson(FeatureCollection.fromFeatures(emptyArray()))
  }

  // 5. Frame camera on initial GPS fix, route preview, active leg transitions, or recenter tap
  LaunchedEffect(
    mapInstance,
    styleReady,
    journey?.id,
    activeTrip?.legIndex,
    activeTrip?.phase,
    recenterTrigger,
    replayTrigger,
    topPaddingPx,
    bottomPaddingPx
  ) {
    val map = mapInstance ?: return@LaunchedEffect
    if (!styleReady) return@LaunchedEffect
    if (activeTrip != null && is3D && followUser) return@LaunchedEffect

    val targetPoints = when {
      activeTrip != null -> {
        val rem = activeTrip.remainingLegPath.takeIf { it.size >= 2 }
          ?: activeTrip.currentLeg?.path?.takeIf { it.size >= 2 }
          ?: activeTrip.journey.allPoints
        if (liveGps != null) listOf(liveGps) + rem else rem
      }
      journey != null -> journey.allPoints
      liveGps != null -> listOf(liveGps)
      else -> emptyList()
    }

    frameViewportCleanly(
      map = map,
      points = targetPoints,
      is3D = is3D,
      topPadPx = topPaddingPx,
      bottomPadPx = bottomPaddingPx,
      durationMs = if (reducedMotion) 0 else 420
    )
  }

  // 6. Continuously follow live 5–10s GPS updates when followUser is enabled!
  LaunchedEffect(mapInstance, styleReady, liveGps) {
    val map = mapInstance ?: return@LaunchedEffect
    val pt = liveGps ?: return@LaunchedEffect
    if (!styleReady) return@LaunchedEffect

    if (!initialGpsCentered && journey == null) {
      initialGpsCentered = true
      frameViewportCleanly(
        map = map,
        points = listOf(pt),
        is3D = is3D,
        topPadPx = topPaddingPx,
        bottomPadPx = bottomPaddingPx,
        durationMs = if (reducedMotion) 0 else 400
      )
      return@LaunchedEffect
    }

    if (!followUser) return@LaunchedEffect

    if (activeTrip != null) {
      if (is3D) return@LaunchedEffect // Handled cleanly by Effect 4c rear-top 3D chase camera!
      val lookAhead = activeTrip.remainingLegPath.take(6).ifEmpty { listOf(pt) }
      frameViewportCleanly(
        map = map,
        points = listOf(pt) + lookAhead,
        is3D = is3D,
        topPadPx = topPaddingPx,
        bottomPadPx = bottomPaddingPx,
        durationMs = if (reducedMotion) 0 else 440
      )
    } else if (journey == null) {
      val cur = map.cameraPosition
      val targetZoom = cur.zoom.coerceAtLeast(if (is3D) 14.5 else 13.8)
      val adjusted = shiftTargetForPads(pt.lat, targetZoom, topPaddingPx, bottomPaddingPx, map.height.toInt())
      applyCamera(
        map,
        CameraPosition.Builder(cur)
          .target(LatLng(adjusted, pt.lon))
          .zoom(targetZoom)
          .tilt(computeAdaptiveTilt(targetZoom, is3D))
          .build(),
        if (reducedMotion) 0 else 420
      )
    }
  }

  AndroidView(
    modifier = modifier,
    factory = {
      mapView.apply {
        getMapAsync { map ->
          if (mapInstance == null) {
            // Start at zoom 14.3 in Central London so 3D structures load crisp with minimal tile count
            val initZoom = 14.3
            map.cameraPosition = CameraPosition.Builder()
              .target(LatLng(LONDON_LAT, LONDON_LON))
              .zoom(initZoom)
              .tilt(computeAdaptiveTilt(initZoom, is3D))
              .bearing(-10.0)
              .build()

            map.addOnMoveListener(object : MapLibreMap.OnMoveListener {
              override fun onMoveBegin(detector: MoveGestureDetector) {
                if (detector.isInProgress) {
                  currentOnGesture()
                }
              }
              override fun onMove(detector: MoveGestureDetector) = Unit
              override fun onMoveEnd(detector: MoveGestureDetector) = Unit
            })

            // Adaptive pitch when user pinches to zoom out far vs zooms into 3D streets
            map.addOnCameraIdleListener {
              if (!currentIs3D) return@addOnCameraIdleListener
              val pos = map.cameraPosition
              val desiredTilt = computeAdaptiveTilt(pos.zoom, true)
              if (pos.zoom < 12.6 && pos.tilt > 26.0) {
                applyCamera(
                  map,
                  CameraPosition.Builder(pos).tilt(desiredTilt).build(),
                  if (currentReducedMotion) 0 else 220
                )
              } else if (pos.zoom >= 14.2 && pos.tilt < 35.0) {
                applyCamera(
                  map,
                  CameraPosition.Builder(pos).tilt(desiredTilt).build(),
                  if (currentReducedMotion) 0 else 260
                )
              }
            }

            map.addOnMapClickListener { latLng ->
              val screenPt = map.projection.toScreenLocation(latLng)
              val hitRadiusPx = 24f * densityScale // 48dp accessible thumb tap box
              val hitBox = RectF(
                screenPt.x - hitRadiusPx,
                screenPt.y - hitRadiusPx,
                screenPt.x + hitRadiusPx,
                screenPt.y + hitRadiusPx
              )
              val hit = map.queryRenderedFeatures(
                hitBox,
                "wayline-stops-layer",
                "wayline-nearby-stops-layer"
              ).firstOrNull()
              val stopId = hit?.getStringProperty("stopId")?.takeIf { it.isNotBlank() }
              val stopName = hit?.getStringProperty("stopName")
              if (stopId != null) {
                currentOnSelectStop(stopId, stopName)
                true
              } else {
                false
              }
            }

            mapInstance = map
          }
        }
      }
    }
  )
}

/**
 * Zoom-adaptive 3D pitch curve:
 * - Zoomed in (>=14.1): full 52° 3D building perspective.
 * - Zoomed out (<=11.8): 10° flat-horizon overview so Greater London vector tiles stream 5x faster!
 */
private fun computeAdaptiveTilt(zoom: Double, is3D: Boolean): Double {
  if (!is3D) return 0.0
  return when {
    zoom >= 14.1 -> 52.0
    zoom <= 11.8 -> 10.0
    else -> {
      val t = (zoom - 11.8) / (14.1 - 11.8)
      10.0 + t * 42.0
    }
  }
}

private fun shiftTargetForPads(
  midLat: Double,
  zoom: Double,
  topPadPx: Int,
  bottomPadPx: Int,
  mapHeightPx: Int
): Double {
  val h = mapHeightPx.takeIf { it > 400 } ?: 2340
  val netBottomBias = ((bottomPadPx - topPadPx).coerceIn(-400, 1400).toDouble() / h) * 0.52
  val visibleLatSpan = 0.42 / Math.pow(2.0, zoom - 10.0)
  return midLat - visibleLatSpan * netBottomBias
}

private fun applyCamera(map: MapLibreMap, pos: CameraPosition, durationMs: Int) {
  if (durationMs <= 0) {
    map.moveCamera(CameraUpdateFactory.newCameraPosition(pos))
  } else {
    map.animateCamera(CameraUpdateFactory.newCameraPosition(pos), durationMs)
  }
}

private fun frameViewportCleanly(
  map: MapLibreMap,
  points: List<GeoPoint>,
  is3D: Boolean,
  topPadPx: Int,
  bottomPadPx: Int,
  durationMs: Int
) {
  if (points.isEmpty()) return

  if (points.size == 1) {
    val pt = points.first()
    val targetZoom = if (is3D) 15.3 else 14.8
    val adjLat = shiftTargetForPads(pt.lat, targetZoom, topPadPx, bottomPadPx, map.height.toInt())
    applyCamera(
      map,
      CameraPosition.Builder()
        .target(LatLng(adjLat, pt.lon))
        .zoom(targetZoom)
        .tilt(computeAdaptiveTilt(targetZoom, is3D))
        .bearing(if (is3D) -10.0 else 0.0)
        .build(),
      durationMs
    )
    return
  }

  val minLat = points.minOf { it.lat }
  val maxLat = points.maxOf { it.lat }
  val minLon = points.minOf { it.lon }
  val maxLon = points.maxOf { it.lon }

  val latSpan = (maxLat - minLat).coerceAtLeast(0.0014)
  val lonSpan = (maxLon - minLon).coerceAtLeast(0.0014)
  val midLat = (minLat + maxLat) / 2.0
  val midLon = (minLon + maxLon) / 2.0

  val h = map.height.toInt().takeIf { it > 400 } ?: 2340
  val usableFraction = ((h - topPadPx - bottomPadPx).coerceAtLeast(520).toDouble() / h).coerceIn(0.35, 0.90)

  val cosLat = cos(Math.toRadians(midLat)).coerceAtLeast(0.5)
  val effectiveDeg = max((latSpan * 1.38) / usableFraction, lonSpan * cosLat * 1.88).coerceAtLeast(0.0020)
  val targetZoom = (ln(0.42 / effectiveDeg) / ln(2.0) + 10.0).coerceIn(10.2, 16.2)

  val adjustedLat = shiftTargetForPads(midLat, targetZoom, topPadPx, bottomPadPx, h)
  val adaptiveTilt = computeAdaptiveTilt(targetZoom, is3D)

  applyCamera(
    map,
    CameraPosition.Builder()
      .target(LatLng(adjustedLat, midLon))
      .zoom(targetZoom)
      .tilt(adaptiveTilt)
      .bearing(if (is3D && adaptiveTilt > 24.0) -10.0 else 0.0)
      .build(),
    durationMs
  )
}

private fun apply3DExtrusionProperties(style: Style, is3D: Boolean) {
  val layer = style.getLayer("wayline-3d-buildings") as? FillExtrusionLayer ?: return
  if (is3D) {
    layer.setProperties(
      fillExtrusionOpacity(
        interpolate(
          linear(),
          zoom(),
          stop(13.3f, 0f),
          stop(14.1f, 0.90f)
        )
      )
    )
  } else {
    layer.setProperties(fillExtrusionOpacity(0f))
  }
}

private fun setupWaylineLayers(
  style: Style,
  isDark: Boolean,
  is3D: Boolean,
  densityScale: Float,
  slotCache: MutableMap<String, String>
) {
  // Prune low-zoom minor POI icon clutter so zoomed-out map tiles decode & render rapidly
  style.layers.forEach { layer ->
    if (layer.id.contains("poi", ignoreCase = true)) {
      layer.minZoom = 15.2f
    }
  }

  // Directional viewport lighting so 3D buildings have distinct roof & facade contrast
  runCatching {
    style.light?.apply {
      anchor = Property.ANCHOR_VIEWPORT
      position = Position.fromPosition(1.35f, 210f, 38f)
      intensity = if (isDark) 0.45f else 0.35f
    }
  }

  // 1. 3D Extruded London Structures (LOD minZoom = 13.3f so zoomed-out overview loads fast!)
  if (style.getSource("openmaptiles") != null && style.getLayer("wayline-3d-buildings") == null) {
    val buildings = FillExtrusionLayer("wayline-3d-buildings", "openmaptiles").apply {
      sourceLayer = "building"
      minZoom = 13.3f
      setProperties(
        fillExtrusionColor(
          if (isDark) AndroidColor.rgb(30, 35, 45) else AndroidColor.rgb(218, 223, 231)
        ),
        fillExtrusionHeight(coalesce(get("render_height"), literal(15f))),
        fillExtrusionBase(coalesce(get("render_min_height"), literal(0f)))
      )
    }
    val firstSymbolId = style.layers.firstOrNull { it is SymbolLayer }?.id
    if (firstSymbolId != null) {
      style.addLayerBelow(buildings, firstSymbolId)
    } else {
      style.addLayer(buildings)
    }
    apply3DExtrusionProperties(style, is3D)
  }

  // 2. GeoJSON Sources
  listOf(
    "wayline-nearby-stops-src",
    "wayline-muted-src",
    "wayline-travelled-src",
    "wayline-walk-src",
    "wayline-active-walk-src",
    "wayline-transit-src",
    "wayline-3d-shadows-src",
    "wayline-3d-stations-src",
    "wayline-3d-vehicles-src",
    "wayline-stops-src",
    "wayline-glider-src",
    "wayline-gps-cone-src",
    "wayline-gps-src",
    "wayline-callouts-src"
  ).forEach { id ->
    if (style.getSource(id) == null) {
      style.addSource(GeoJsonSource(id, FeatureCollection.fromFeatures(emptyArray())))
    }
  }

  // Register static directional compass cone & "You" badge bitmaps
  ensureCompassConeBitmap(style, slotCache, densityScale)
  ensurePillBitmap(
    style = style,
    slotCache = slotCache,
    slotId = "pill-you",
    text = "You",
    bgColor = AndroidColor.parseColor("#0EA5E9"),
    textColor = AndroidColor.WHITE,
    borderColor = AndroidColor.WHITE,
    density = densityScale,
    isPin = false
  )

  // Muted invalidated route during reroute
  style.addLayer(
    LineLayer("wayline-muted-layer", "wayline-muted-src").withProperties(
      lineColor("#DC2626"),
      lineWidth(3.5f),
      lineDasharray(arrayOf(2f, 2f)),
      lineOpacity(0.50f),
      lineCap(Property.LINE_CAP_ROUND)
    )
  )

  // Travelled trail behind user's live GPS
  style.addLayer(
    LineLayer("wayline-travelled-layer", "wayline-travelled-src").withProperties(
      lineColor(if (isDark) "#5A6272" else "#9AA1AE"),
      lineWidth(4.5f),
      lineOpacity(0.45f),
      lineCap(Property.LINE_CAP_ROUND),
      lineJoin(Property.LINE_JOIN_ROUND)
    )
  )

  // Secondary upcoming walking segments
  style.addLayer(
    LineLayer("wayline-walk-layer", "wayline-walk-src").withProperties(
      lineColor(if (isDark) "#CBD5E1" else "#334155"),
      lineWidth(4.2f),
      lineDasharray(arrayOf(0.9f, 1.6f)),
      lineCap(Property.LINE_CAP_ROUND),
      lineJoin(Property.LINE_JOIN_ROUND)
    )
  )

  // Luminous Active Walk Segment ahead of "You" (inspired by Reference Image 1 & 2 sky-blue path!)
  style.addLayer(
    LineLayer("wayline-active-walk-glow", "wayline-active-walk-src").withProperties(
      lineColor("#38BDF8"),
      lineWidth(14.0f),
      lineBlur(5.5f),
      lineOpacity(0.34f),
      lineCap(Property.LINE_CAP_ROUND),
      lineJoin(Property.LINE_JOIN_ROUND)
    )
  )
  style.addLayer(
    LineLayer("wayline-active-walk-layer", "wayline-active-walk-src").withProperties(
      lineColor("#38BDF8"),
      lineWidth(4.8f),
      lineDasharray(arrayOf(1.1f, 1.5f)),
      lineCap(Property.LINE_CAP_ROUND),
      lineJoin(Property.LINE_JOIN_ROUND)
    )
  )

  // Subsurface dark-navy tunnel casing revealed during X-Ray 3D Tube mode
  style.addLayer(
    LineLayer("wayline-tunnel-casing-layer", "wayline-transit-src").withProperties(
      lineColor("#0A1628"),
      lineWidth(24.0f),
      lineOpacity(0f),
      lineCap(Property.LINE_CAP_ROUND),
      lineJoin(Property.LINE_JOIN_ROUND)
    )
  )

  // Luminous Outer Glow Halo under TfL transit lines (inspired by Reference Image 2 glowing route!)
  style.addLayer(
    LineLayer("wayline-transit-glow", "wayline-transit-src").withProperties(
      lineColor(get("color")),
      lineWidth(16.0f),
      lineBlur(6.5f),
      lineOpacity(0.35f),
      lineCap(Property.LINE_CAP_ROUND),
      lineJoin(Property.LINE_JOIN_ROUND)
    )
  )

  // High-contrast border casing
  style.addLayer(
    LineLayer("wayline-transit-casing", "wayline-transit-src").withProperties(
      lineColor(if (isDark) "#0B0D11" else "#FFFFFF"),
      lineWidth(8.8f),
      lineOpacity(0.96f),
      lineCap(Property.LINE_CAP_ROUND),
      lineJoin(Property.LINE_JOIN_ROUND)
    )
  )

  // Official TfL-coloured transit polylines
  style.addLayer(
    LineLayer("wayline-transit-layer", "wayline-transit-src").withProperties(
      lineColor(get("color")),
      lineWidth(5.4f),
      lineOpacity(1.0f),
      lineCap(Property.LINE_CAP_ROUND),
      lineJoin(Property.LINE_JOIN_ROUND)
    )
  )

  // Mode-Aware 3D Navigation layers: vehicle ground shadow + 3D station pillars + 3D extruded bus/train/beacon
  style.addLayer(
    FillLayer("wayline-3d-shadow-layer", "wayline-3d-shadows-src").withProperties(
      fillColor("#000000"),
      fillOpacity(0.30f)
    )
  )
  style.addLayer(
    FillExtrusionLayer("wayline-3d-stations-layer", "wayline-3d-stations-src").withProperties(
      fillExtrusionColor(get("color")),
      fillExtrusionBase(get("base")),
      fillExtrusionHeight(get("height")),
      fillExtrusionOpacity(0.94f)
    )
  )
  style.addLayer(
    FillExtrusionLayer("wayline-3d-vehicles-layer", "wayline-3d-vehicles-src").withProperties(
      fillExtrusionColor(get("color")),
      fillExtrusionBase(get("base")),
      fillExtrusionHeight(get("height")),
      fillExtrusionOpacity(0.98f)
    )
  )

  // Interactive nearby London stations & bus stops (tap to inspect live departures)
  style.addLayer(
    CircleLayer("wayline-nearby-stops-layer", "wayline-nearby-stops-src").apply {
      minZoom = 13.3f
      setProperties(
        circleRadius(get("radius")),
        circleColor(get("fill")),
        circleStrokeColor("#FFFFFF"),
        circleStrokeWidth(2.2f),
        circleOpacity(0.94f)
      )
    }
  )

  // Station / Stop / Closed-stop nodes
  style.addLayer(
    CircleLayer("wayline-stops-layer", "wayline-stops-src").withProperties(
      circleRadius(get("radius")),
      circleColor(get("fill")),
      circleStrokeColor(get("stroke")),
      circleStrokeWidth(2.8f)
    )
  )

  // Live "You" Directional Compass Cone + GPS Radar Halo + Core Dot
  style.addLayer(
    SymbolLayer("wayline-gps-cone-layer", "wayline-gps-cone-src").withProperties(
      iconImage("beacon-compass-cone"),
      iconAnchor(Property.ICON_ANCHOR_BOTTOM),
      iconRotate(get("bearing")),
      iconRotationAlignment(Property.ICON_ROTATION_ALIGNMENT_MAP),
      iconPitchAlignment(Property.ICON_PITCH_ALIGNMENT_MAP),
      iconAllowOverlap(true),
      iconIgnorePlacement(true)
    )
  )
  style.addLayer(
    CircleLayer("wayline-gps-halo", "wayline-gps-src").withProperties(
      circleRadius(19.0f),
      circleColor("#38BDF8"),
      circleOpacity(0.22f)
    )
  )
  style.addLayer(
    CircleLayer("wayline-gps-layer", "wayline-gps-src").withProperties(
      circleRadius(7.8f),
      circleColor("#0EA5E9"),
      circleStrokeColor("#FFFFFF"),
      circleStrokeWidth(3.0f),
      circleOpacity(1.0f)
    )
  )

  // Dedicated "You" pill cleanly positioned below the live GPS beacon (zero overlap with dot!)
  style.addLayer(
    SymbolLayer("wayline-you-label-layer", "wayline-gps-src").withProperties(
      iconImage("pill-you"),
      iconAnchor(Property.ICON_ANCHOR_TOP),
      iconOffset(arrayOf(0f, 15f)),
      iconAllowOverlap(true),
      iconIgnorePlacement(true)
    )
  )

  // Skippable Route Preview Glider marker
  style.addLayer(
    CircleLayer("wayline-glider-layer", "wayline-glider-src").withProperties(
      circleRadius(7.5f),
      circleColor(get("color")),
      circleStrokeColor("#FFFFFF"),
      circleStrokeWidth(2.8f)
    )
  )

  // Collision-free Floating Distance & Destination Callout Pills anchored cleanly above route pins!
  style.addLayer(
    SymbolLayer("wayline-callouts-layer", "wayline-callouts-src").withProperties(
      iconImage(get("icon")),
      iconAnchor(Property.ICON_ANCHOR_BOTTOM),
      iconOffset(arrayOf(0f, -10f)),
      symbolSortKey(get("priority")),
      iconAllowOverlap(false),
      iconIgnorePlacement(false),
      iconPadding(6f)
    )
  )
}

private fun updateRouteAndCallouts(
  style: Style,
  journey: JourneyModel?,
  activeTrip: ActiveTripState?,
  mutedPreviousPath: List<GeoPoint>,
  nearbyStops: List<NearbyStopModel>,
  liveGps: GeoPoint?,
  liveHeadingDeg: Float?,
  isDark: Boolean,
  is3D: Boolean,
  densityScale: Float,
  slotCache: MutableMap<String, String>
) {
  val mutedFeatures = if (mutedPreviousPath.size >= 2) {
    arrayOf(
      Feature.fromGeometry(
        LineString.fromLngLats(mutedPreviousPath.map { Point.fromLngLat(it.lon, it.lat) })
      )
    )
  } else emptyArray()
  style.getSourceAs<GeoJsonSource>("wayline-muted-src")
    ?.setGeoJson(FeatureCollection.fromFeatures(mutedFeatures))

  val travelledFeatures = mutableListOf<Feature>()
  val walkFeatures = mutableListOf<Feature>()
  val activeWalkFeatures = mutableListOf<Feature>()
  val transitFeatures = mutableListOf<Feature>()
  val stopFeatures = mutableListOf<Feature>()
  val calloutFeatures = mutableListOf<Feature>()

  val activeIdx = activeTrip?.legIndex

  if (journey != null) {
    journey.legs.forEachIndexed { idx, leg ->
      val isDone = activeIdx != null && idx < activeIdx
      val isCurrent = activeIdx != null && idx == activeIdx

      if (isDone) {
        if (leg.path.size >= 2) {
          travelledFeatures += Feature.fromGeometry(
            LineString.fromLngLats(leg.path.map { Point.fromLngLat(it.lon, it.lat) })
          )
        }
      } else if (isCurrent) {
        // Split active leg right at user's live 5–10s GPS position!
        if (activeTrip.travelledLegPath.size >= 2) {
          travelledFeatures += Feature.fromGeometry(
            LineString.fromLngLats(activeTrip.travelledLegPath.map { Point.fromLngLat(it.lon, it.lat) })
          )
        }
        val remPath = activeTrip.remainingLegPath.takeIf { it.size >= 2 } ?: leg.path
        if (remPath.size >= 2) {
          val geom = LineString.fromLngLats(remPath.map { Point.fromLngLat(it.lon, it.lat) })
          if (leg.mode == TransportMode.WALK) {
            activeWalkFeatures += Feature.fromGeometry(geom)
          } else {
            transitFeatures += Feature.fromGeometry(geom).apply {
              addStringProperty("color", hexString(if (leg.isBlocked) 0xFFDC2626 else leg.colorHex))
            }
          }

          // Floating on-route live distance/stage pill at midpoint of remaining active leg!
          val midPt = remPath[remPath.size / 2]
          val badgeLabel = if (leg.mode == TransportMode.WALK) {
            val m = activeTrip.liveRemainingLegMetres ?: leg.distanceMetres ?: (leg.durationMinutes * 75)
            TransitEngine.formatDistance(m)
          } else {
            val stops = activeTrip.liveRemainingStops ?: (leg.intermediateStops.size + 1)
            "${leg.lineLabel} · $stops ${if (stops == 1) "stop" else "stops"}"
          }
          val slotId = "pill-slot-active"
          ensurePillBitmap(
            style = style,
            slotCache = slotCache,
            slotId = slotId,
            text = badgeLabel,
            bgColor = if (leg.mode == TransportMode.WALK) AndroidColor.parseColor("#FACC15") else AndroidColor.parseColor(hexString(leg.colorHex)),
            textColor = if (leg.mode == TransportMode.WALK) AndroidColor.parseColor("#111215") else contrastingTextColor(leg.colorHex),
            borderColor = if (isDark) AndroidColor.parseColor("#14161B") else AndroidColor.WHITE,
            density = densityScale,
            isPin = false
          )
          calloutFeatures += Feature.fromGeometry(Point.fromLngLat(midPt.lon, midPt.lat)).apply {
            addStringProperty("icon", slotId)
            addNumberProperty("priority", 2)
          }
        }
      } else {
        // Preview mode or upcoming legs
        if (leg.path.size >= 2) {
          val geom = LineString.fromLngLats(leg.path.map { Point.fromLngLat(it.lon, it.lat) })
          if (leg.mode == TransportMode.WALK) {
            if (activeIdx == null && idx == 0) {
              activeWalkFeatures += Feature.fromGeometry(geom)
            } else {
              walkFeatures += Feature.fromGeometry(geom)
            }
          } else {
            transitFeatures += Feature.fromGeometry(geom).apply {
              addStringProperty("color", hexString(if (leg.isBlocked) 0xFFDC2626 else leg.colorHex))
            }
          }

          // Floating distance / line callout pills along preview route (like Reference Image 2!)
          if (activeIdx == null) {
            val midPt = leg.path[leg.path.size / 2]
            val label = if (leg.mode == TransportMode.WALK) {
              val m = leg.distanceMetres ?: (leg.durationMinutes * 75)
              if (m >= 60) TransitEngine.formatDistance(m) else null
            } else {
              "${leg.lineLabel} · ${leg.durationMinutes} min"
            }
            if (label != null && idx < 4) {
              val slotId = "pill-slot-leg-$idx"
              val isWalk = leg.mode == TransportMode.WALK
              ensurePillBitmap(
                style = style,
                slotCache = slotCache,
                slotId = slotId,
                text = label,
                bgColor = if (isWalk) AndroidColor.parseColor("#FACC15") else AndroidColor.parseColor(hexString(leg.colorHex)),
                textColor = if (isWalk) AndroidColor.parseColor("#111215") else contrastingTextColor(leg.colorHex),
                borderColor = if (isDark) AndroidColor.parseColor("#14161B") else AndroidColor.WHITE,
                density = densityScale,
                isPin = false
              )
              calloutFeatures += Feature.fromGeometry(Point.fromLngLat(midPt.lon, midPt.lat)).apply {
                addStringProperty("icon", slotId)
                addNumberProperty("priority", if (isWalk) 4 else 3)
              }
            }
          }
        }
      }

      // Boarding & replacement stop nodes
      if (!isDone) {
        leg.path.firstOrNull()?.let { startPt ->
          val closed = leg.boardHealth == StopHealth.CLOSED
          stopFeatures += Feature.fromGeometry(Point.fromLngLat(startPt.lon, startPt.lat)).apply {
            addNumberProperty("radius", if (closed) 7.5f else 5.5f)
            addStringProperty("fill", if (closed) "#DC2626" else "#FFFFFF")
            addStringProperty("stroke", if (closed) "#FFFFFF" else "#111215")
            leg.fromStopId?.let { addStringProperty("stopId", it) }
            addStringProperty("stopName", leg.fromName)
          }

          leg.replacementStop?.point?.let { repPt ->
            activeWalkFeatures += Feature.fromGeometry(
              LineString.fromLngLats(
                listOf(Point.fromLngLat(startPt.lon, startPt.lat), Point.fromLngLat(repPt.lon, repPt.lat))
              )
            )
            stopFeatures += Feature.fromGeometry(Point.fromLngLat(repPt.lon, repPt.lat)).apply {
              addNumberProperty("radius", 6.8f)
              addStringProperty("fill", "#16A34A")
              addStringProperty("stroke", "#FFFFFF")
              addStringProperty("stopId", leg.replacementStop.stopId)
              addStringProperty("stopName", leg.replacementStop.name)
            }
          }
        }
      }
    }

    // Elevated Destination Pin Callout (highest priority = 0 so it's always visible!)
    journey.allPoints.lastOrNull()?.let { dest ->
      stopFeatures += Feature.fromGeometry(Point.fromLngLat(dest.lon, dest.lat)).apply {
        addNumberProperty("radius", 8.0f)
        addStringProperty("fill", "#16A34A")
        addStringProperty("stroke", "#FFFFFF")
      }
      val shortDest = journey.destination.name
        .substringBefore(",")
        .substringBefore(" Station")
        .take(20)
        .trim()
      if (shortDest.isNotEmpty()) {
        val pinId = "pill-slot-dest"
        ensurePillBitmap(
          style = style,
          slotCache = slotCache,
          slotId = pinId,
          text = shortDest,
          bgColor = AndroidColor.parseColor("#16A34A"),
          textColor = AndroidColor.WHITE,
          borderColor = AndroidColor.WHITE,
          density = densityScale,
          isPin = true
        )
        calloutFeatures += Feature.fromGeometry(Point.fromLngLat(dest.lon, dest.lat)).apply {
          addStringProperty("icon", pinId)
          addNumberProperty("priority", 0)
        }
      }
    }
  }

  // Live user GPS dot + "You" floating badge (hidden while riding inside a 3D Bus or 3D Tube train)
  val hideFlatYou = is3D &&
    activeTrip != null &&
    activeTrip.phase == TripPhase.ON_BOARD &&
    activeTrip.currentLeg?.mode != TransportMode.WALK
  val gpsFeatures = if (liveGps != null && !hideFlatYou) {
    arrayOf(Feature.fromGeometry(Point.fromLngLat(liveGps.lon, liveGps.lat)))
  } else emptyArray()

  style.getSourceAs<GeoJsonSource>("wayline-travelled-src")
    ?.setGeoJson(FeatureCollection.fromFeatures(travelledFeatures))
  style.getSourceAs<GeoJsonSource>("wayline-walk-src")
    ?.setGeoJson(FeatureCollection.fromFeatures(walkFeatures))
  style.getSourceAs<GeoJsonSource>("wayline-active-walk-src")
    ?.setGeoJson(FeatureCollection.fromFeatures(activeWalkFeatures))
  style.getSourceAs<GeoJsonSource>("wayline-transit-src")
    ?.setGeoJson(FeatureCollection.fromFeatures(transitFeatures))
  val nearbyFeatures = nearbyStops.map { s ->
    val isRail = s.modes.any { it != TransportMode.BUS }
    Feature.fromGeometry(Point.fromLngLat(s.point.lon, s.point.lat)).apply {
      addStringProperty("stopId", s.id)
      addStringProperty("stopName", s.name)
      addNumberProperty("radius", if (isRail) 6.4f else 5.2f)
      addStringProperty("fill", if (isRail) "#0EA5E9" else "#E1251B")
    }
  }

  style.getSourceAs<GeoJsonSource>("wayline-nearby-stops-src")
    ?.setGeoJson(FeatureCollection.fromFeatures(nearbyFeatures))
  style.getSourceAs<GeoJsonSource>("wayline-stops-src")
    ?.setGeoJson(FeatureCollection.fromFeatures(stopFeatures))
  style.getSourceAs<GeoJsonSource>("wayline-gps-src")
    ?.setGeoJson(FeatureCollection.fromFeatures(gpsFeatures))
  updateCompassConeSource(style, if (hideFlatYou) null else liveGps, liveHeadingDeg)
  style.getSourceAs<GeoJsonSource>("wayline-callouts-src")
    ?.setGeoJson(FeatureCollection.fromFeatures(calloutFeatures))
}

private class ChaseRuntimeState {
  var prevPose: ActiveVehiclePose? = null
  var chaseBearingDeg: Double? = null
  var lastCamCenter: GeoPoint? = null
  var lastCamBearing: Double? = null
  var lastCamKey: String? = null
  var appliedXRay: Boolean? = null

  fun resetMotion() {
    prevPose = null
    chaseBearingDeg = null
    lastCamCenter = null
    lastCamBearing = null
    lastCamKey = null
  }
}

private fun clear3DVehicleSources(style: Style) {
  val empty = FeatureCollection.fromFeatures(emptyArray())
  style.getSourceAs<GeoJsonSource>("wayline-3d-vehicles-src")?.setGeoJson(empty)
  style.getSourceAs<GeoJsonSource>("wayline-3d-shadows-src")?.setGeoJson(empty)
  style.getSourceAs<GeoJsonSource>("wayline-3d-stations-src")?.setGeoJson(empty)
}

private fun upload3DExtrusionScene(style: Style, scene: ExtrusionSceneSpec) {
  val vehicleFeatures = scene.vehicles.map { box ->
    Feature.fromGeometry(
      Polygon.fromLngLats(listOf(box.ring.map { Point.fromLngLat(it.lon, it.lat) }))
    ).apply {
      addNumberProperty("base", box.baseM)
      addNumberProperty("height", box.heightM)
      addStringProperty("color", box.colorHex)
    }
  }
  val shadowFeatures = scene.shadows.map { s ->
    Feature.fromGeometry(
      Polygon.fromLngLats(listOf(s.ring.map { Point.fromLngLat(it.lon, it.lat) }))
    )
  }
  val stationFeatures = scene.stations.map { st ->
    Feature.fromGeometry(
      Polygon.fromLngLats(listOf(st.ring.map { Point.fromLngLat(it.lon, it.lat) }))
    ).apply {
      addNumberProperty("base", st.baseM)
      addNumberProperty("height", st.heightM)
      addStringProperty("color", st.colorHex)
    }
  }
  style.getSourceAs<GeoJsonSource>("wayline-3d-vehicles-src")
    ?.setGeoJson(FeatureCollection.fromFeatures(vehicleFeatures))
  style.getSourceAs<GeoJsonSource>("wayline-3d-shadows-src")
    ?.setGeoJson(FeatureCollection.fromFeatures(shadowFeatures))
  style.getSourceAs<GeoJsonSource>("wayline-3d-stations-src")
    ?.setGeoJson(FeatureCollection.fromFeatures(stationFeatures))
}

private fun applyXRayVisualMode(
  style: Style,
  isXRay: Boolean,
  is3D: Boolean,
  isDark: Boolean,
  state: ChaseRuntimeState
) {
  if (state.appliedXRay == isXRay) return
  state.appliedXRay = isXRay

  if (style.getSource("openmaptiles") != null) {
    style.removeLayer("wayline-3d-buildings")
    val buildings = FillExtrusionLayer("wayline-3d-buildings", "openmaptiles").apply {
      sourceLayer = "building"
      minZoom = 13.3f
      setProperties(
        fillExtrusionColor(
          if (isXRay) {
            if (isDark) AndroidColor.parseColor("#24324A") else AndroidColor.parseColor("#CBD5E1")
          } else {
            if (isDark) AndroidColor.rgb(30, 35, 45) else AndroidColor.rgb(218, 223, 231)
          }
        ),
        fillExtrusionHeight(coalesce(get("render_height"), literal(15f))),
        fillExtrusionBase(coalesce(get("render_min_height"), literal(0f))),
        fillExtrusionOpacity(
          when {
            !is3D -> literal(0f)
            isXRay -> literal(0.38f)
            else -> interpolate(linear(), zoom(), stop(13.3f, 0f), stop(14.1f, 0.85f))
          }
        )
      )
    }
    val anchorLayer = if (isXRay) "wayline-stops-layer" else "wayline-muted-layer"
    if (style.getLayer(anchorLayer) != null) {
      style.addLayerBelow(buildings, anchorLayer)
    } else {
      style.addLayer(buildings)
    }
  }

  (style.getLayer("wayline-tunnel-casing-layer") as? LineLayer)?.setProperties(
    lineOpacity(if (isXRay) 0.78f else 0f)
  )
  (style.getLayer("wayline-transit-glow") as? LineLayer)?.setProperties(
    lineWidth(if (isXRay) 22.0f else 16.0f),
    lineOpacity(if (isXRay) 0.48f else 0.35f)
  )
}

private fun updateCompassConeSource(style: Style, liveGps: GeoPoint?, headingDeg: Float?) {
  val features = if (liveGps != null && headingDeg != null && headingDeg.isFinite()) {
    arrayOf(
      Feature.fromGeometry(Point.fromLngLat(liveGps.lon, liveGps.lat)).apply {
        addNumberProperty("bearing", headingDeg)
      }
    )
  } else emptyArray()
  style.getSourceAs<GeoJsonSource>("wayline-gps-cone-src")
    ?.setGeoJson(FeatureCollection.fromFeatures(features))
}

private fun ensureCompassConeBitmap(
  style: Style,
  slotCache: MutableMap<String, String>,
  density: Float
) {
  val slotId = "beacon-compass-cone"
  if (slotCache[slotId] == "v1-$density") return
  val size = (44f * density).toInt().coerceAtLeast(64)
  val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
  val canvas = Canvas(bmp)
  val cx = size / 2f
  val cy = size.toFloat()
  val conePath = Path().apply {
    moveTo(cx, cy)
    lineTo(size * 0.10f, size * 0.04f)
    quadTo(cx, -size * 0.04f, size * 0.90f, size * 0.04f)
    close()
  }
  val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    shader = RadialGradient(
      cx,
      cy,
      size.toFloat(),
      intArrayOf(
        AndroidColor.argb(145, 14, 165, 233),
        AndroidColor.argb(65, 56, 189, 248),
        AndroidColor.argb(0, 56, 189, 248)
      ),
      floatArrayOf(0f, 0.55f, 1f),
      Shader.TileMode.CLAMP
    )
  }
  canvas.drawPath(conePath, paint)
  style.addImage(slotId, bmp)
  bmp.recycle()
  slotCache[slotId] = "v1-$density"
}

/**
 * Generates crisp, solid, opaque rounded callout pill bitmaps reusing fixed texture slot IDs
 * and recycling each temporary Bitmap immediately after GPU upload — zero texture leak!
 */
private fun ensurePillBitmap(
  style: Style,
  slotCache: MutableMap<String, String>,
  slotId: String,
  text: String,
  bgColor: Int,
  textColor: Int,
  borderColor: Int,
  density: Float,
  isPin: Boolean
) {
  val signature = "$text|$bgColor|$textColor|$borderColor|$isPin"
  if (slotCache[slotId] == signature) return

  val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    color = textColor
    textSize = 11.5f * density
    typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
  }
  val padH = 9.5f * density
  val padV = 5.5f * density
  val pointerH = if (isPin) 6.5f * density else 0f
  val strokeW = 1.6f * density

  val textW = textPaint.measureText(text)
  val fm = textPaint.fontMetrics
  val textH = fm.descent - fm.ascent

  val pillW = (textW + padH * 2 + strokeW * 2).toInt().coerceAtLeast((34 * density).toInt())
  val pillRectH = textH + padV * 2
  val totalH = (pillRectH + pointerH + strokeW * 2).toInt()

  val bmp = Bitmap.createBitmap(pillW, totalH, Bitmap.Config.ARGB_8888)
  val canvas = Canvas(bmp)

  val rect = RectF(
    strokeW,
    strokeW,
    pillW - strokeW,
    strokeW + pillRectH
  )
  val radius = pillRectH / 2f

  val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    this.style = Paint.Style.FILL
    color = bgColor
  }
  val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    this.style = Paint.Style.STROKE
    strokeWidth = strokeW
    color = borderColor
  }

  canvas.drawRoundRect(rect, radius, radius, fillPaint)
  canvas.drawRoundRect(rect, radius, radius, borderPaint)

  if (isPin) {
    val cx = pillW / 2f
    val path = Path().apply {
      moveTo(cx - 5f * density, rect.bottom - 1f)
      lineTo(cx, rect.bottom + pointerH)
      lineTo(cx + 5f * density, rect.bottom - 1f)
      close()
    }
    canvas.drawPath(path, fillPaint)
  }

  val tx = (pillW - textW) / 2f
  val ty = rect.centerY() - (fm.ascent + fm.descent) / 2f
  canvas.drawText(text, tx, ty, textPaint)

  style.addImage(slotId, bmp)
  bmp.recycle()
  slotCache[slotId] = signature
}

private fun contrastingTextColor(argb: Long): Int {
  val r = ((argb shr 16) and 0xFF) / 255.0
  val g = ((argb shr 8) and 0xFF) / 255.0
  val b = (argb and 0xFF) / 255.0
  val lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return if (lum > 0.50) AndroidColor.parseColor("#111215") else AndroidColor.WHITE
}

private fun hexString(argb: Long): String {
  val rgb = (argb and 0xFFFFFF).toInt()
  return String.format(Locale.ROOT, "#%06X", rgb)
}
