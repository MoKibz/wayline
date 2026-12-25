package uk.wayline.app.domain

import java.util.Locale
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

data class PolylineSample(
  val point: GeoPoint,
  val bearingDeg: Double,
  val distanceFromStartM: Double,
  val totalLengthM: Double,
  val fraction: Float
)

data class ActiveVehiclePose(
  val point: GeoPoint,
  val bearingDeg: Double,
  val fraction: Float,
  val distanceFromStartM: Double,
  val totalLengthM: Double,
  val source: PositionSource,
  val nextStopIndex: Int?,
  val nextStopName: String?,
  val remainingStops: Int?
)

data class ChaseCameraTarget(
  val center: GeoPoint,
  val zoom: Double,
  val tilt: Double,
  val bearing: Double,
  val leadMetres: Double
)

data class ExtrudedBoxSpec(
  val ring: List<GeoPoint>,
  val baseM: Float,
  val heightM: Float,
  val colorHex: String,
  val part: String,
  val role: String? = null,
  val bearingDeg: Double? = null
)

data class ShadowSpec(
  val ring: List<GeoPoint>
)

data class ExtrusionSceneSpec(
  val vehicles: List<ExtrudedBoxSpec>,
  val shadows: List<ShadowSpec>,
  val stations: List<ExtrudedBoxSpec>
)

data class PolylineSplit(
  val travelled: List<GeoPoint>,
  val remaining: List<GeoPoint>,
  val snapped: GeoPoint
)

/**
 * Pure deterministic 3D vehicle geometry, polyline curve-bending sampler,
 * damped rear-top chase camera, and honest underground Tube progress estimator.
 * Exact Kotlin mirror of wayline-vercel/src/domain/navigation-3d.ts.
 */
object Navigation3DEngine {

  private const val METRES_PER_DEG_LAT = 111_320.0
  private const val MIN_UNDERGROUND_FRACTION = 0.03f
  private const val MAX_UNDERGROUND_FRACTION = 0.96f
  private const val FRESH_GPS_MAX_AGE_MS = 20_000L
  private const val ACCURATE_GPS_MAX_M = 45
  private const val RAIL_CORRIDOR_MAX_DIST_M = 180.0

  private val RAIL_MODES = setOf(
    TransportMode.TUBE,
    TransportMode.ELIZABETH,
    TransportMode.OVERGROUND,
    TransportMode.DLR,
    TransportMode.TRAM,
    TransportMode.RAIL
  )

  fun isRailMode(mode: TransportMode): Boolean = mode in RAIL_MODES

  /**
   * Returns true on the exact transition into ON_BOARD for any bus, Tube, or rail mode,
   * so the 3D rear-top chase view activates automatically as default without overriding later user pans/toggles.
   */
  fun shouldAutoEngageOnBoardChaseView(
    prevPhase: TripPhase,
    nextPhase: TripPhase,
    mode: TransportMode
  ): Boolean = prevPhase != TripPhase.ON_BOARD && nextPhase == TripPhase.ON_BOARD && mode.isTransit

  fun shouldUseXRayMode(
    is3D: Boolean,
    phase: TripPhase,
    mode: TransportMode,
    source: PositionSource
  ): Boolean {
    if (!is3D || phase != TripPhase.ON_BOARD) return false
    if (mode == TransportMode.TUBE || mode == TransportMode.ELIZABETH) return true
    return isRailMode(mode) && source == PositionSource.ESTIMATED_UNDERGROUND
  }

  fun normalizeBearingDeg(deg: Double): Double {
    val m = deg % 360.0
    return if (m < 0.0) m + 360.0 else m
  }

  fun shortestAngleDeltaDeg(fromDeg: Double, toDeg: Double): Double {
    var delta = ((toDeg - fromDeg) % 360.0 + 540.0) % 360.0 - 180.0
    if (delta <= -180.0) delta += 360.0
    return delta
  }

  fun dampBearingDeg(
    currentDeg: Double?,
    targetDeg: Double,
    alpha: Double = 0.18,
    deadzoneDeg: Double = 4.0
  ): Double {
    val target = normalizeBearingDeg(targetDeg)
    if (currentDeg == null || !currentDeg.isFinite()) return target
    val current = normalizeBearingDeg(currentDeg)
    val delta = shortestAngleDeltaDeg(current, target)
    if (kotlin.math.abs(delta) < deadzoneDeg) return current
    return normalizeBearingDeg(current + delta * alpha.coerceIn(0.0, 1.0))
  }

  fun computeSegmentBearingDeg(a: GeoPoint, b: GeoPoint): Double {
    val cosLat = max(0.2, cos(Math.toRadians((a.lat + b.lat) / 2.0)))
    val dEast = (b.lon - a.lon) * cosLat
    val dNorth = b.lat - a.lat
    if (kotlin.math.abs(dEast) < 1e-12 && kotlin.math.abs(dNorth) < 1e-12) return 0.0
    return normalizeBearingDeg(Math.toDegrees(atan2(dEast, dNorth)))
  }

  fun offsetPointMetres(origin: GeoPoint, bearingDeg: Double, distanceM: Double): GeoPoint {
    if (kotlin.math.abs(distanceM) < 1e-6) return origin
    val rad = Math.toRadians(normalizeBearingDeg(bearingDeg))
    val northM = cos(rad) * distanceM
    val eastM = sin(rad) * distanceM
    val cosLat = max(0.2, cos(Math.toRadians(origin.lat)))
    return GeoPoint(
      lat = origin.lat + northM / METRES_PER_DEG_LAT,
      lon = origin.lon + eastM / (METRES_PER_DEG_LAT * cosLat)
    )
  }

  private fun isValidPoint(pt: GeoPoint?): Boolean {
    if (pt == null) return false
    return pt.lat.isFinite() && pt.lon.isFinite() && pt.lat in -90.0..90.0 && pt.lon in -180.0..180.0 && !(pt.lat == 0.0 && pt.lon == 0.0)
  }

  private fun segmentLengthMetres(a: GeoPoint, b: GeoPoint): Double {
    val cosLat = max(0.2, cos(Math.toRadians((a.lat + b.lat) / 2.0)))
    val dx = (b.lon - a.lon) * METRES_PER_DEG_LAT * cosLat
    val dy = (b.lat - a.lat) * METRES_PER_DEG_LAT
    val d = hypot(dx, dy)
    return if (d.isFinite()) d else 0.0
  }

  private fun buildCumulativeLengths(points: List<GeoPoint>): DoubleArray {
    val cum = DoubleArray(points.size)
    for (i in 1 until points.size) {
      cum[i] = cum[i - 1] + segmentLengthMetres(points[i - 1], points[i])
    }
    return cum
  }

  fun samplePolylineAtDistance(points: List<GeoPoint>, distanceM: Double): PolylineSample? {
    if (points.size < 2) return null
    val cum = buildCumulativeLengths(points)
    val totalLengthM = cum.last()
    if (!totalLengthM.isFinite() || totalLengthM <= 0.01) {
      return PolylineSample(
        point = points.first(),
        bearingDeg = computeSegmentBearingDeg(points.first(), points.last()),
        distanceFromStartM = 0.0,
        totalLengthM = 0.0,
        fraction = 0f
      )
    }

    val targetD = (if (distanceM.isFinite()) distanceM else 0.0).coerceIn(0.0, totalLengthM)
    var segIdx = 0
    while (segIdx < cum.size - 2 && cum[segIdx + 1] < targetD) {
      segIdx++
    }
    val segLen = max(1e-6, cum[segIdx + 1] - cum[segIdx])
    val t = ((targetD - cum[segIdx]) / segLen).coerceIn(0.0, 1.0)

    val a = points[segIdx]
    val b = points[segIdx + 1]
    val pt = GeoPoint(
      lat = a.lat + (b.lat - a.lat) * t,
      lon = a.lon + (b.lon - a.lon) * t
    )

    var bearing = computeSegmentBearingDeg(a, b)
    val lookAheadD = min(totalLengthM, targetD + 12.0)
    if (lookAheadD > targetD + 0.5) {
      var aheadIdx = segIdx
      while (aheadIdx < cum.size - 2 && cum[aheadIdx + 1] < lookAheadD) {
        aheadIdx++
      }
      val aLen = max(1e-6, cum[aheadIdx + 1] - cum[aheadIdx])
      val aT = ((lookAheadD - cum[aheadIdx]) / aLen).coerceIn(0.0, 1.0)
      val aheadPt = GeoPoint(
        lat = points[aheadIdx].lat + (points[aheadIdx + 1].lat - points[aheadIdx].lat) * aT,
        lon = points[aheadIdx].lon + (points[aheadIdx + 1].lon - points[aheadIdx].lon) * aT
      )
      if (segmentLengthMetres(pt, aheadPt) >= 0.5) {
        bearing = computeSegmentBearingDeg(pt, aheadPt)
      }
    }

    return PolylineSample(
      point = pt,
      bearingDeg = bearing,
      distanceFromStartM = targetD,
      totalLengthM = totalLengthM,
      fraction = (targetD / totalLengthM).toFloat().coerceIn(0f, 1f)
    )
  }

  fun samplePolylineByFraction(points: List<GeoPoint>, fraction: Float): PolylineSample? {
    if (points.size < 2) return null
    val cum = buildCumulativeLengths(points)
    val totalLengthM = cum.last()
    val clamped = (if (fraction.isFinite()) fraction else 0f).coerceIn(0f, 1f)
    return samplePolylineAtDistance(points, totalLengthM * clamped.toDouble())
  }

  fun splitPolylineByFraction(points: List<GeoPoint>, fraction: Float): PolylineSplit? {
    if (points.size < 2) return null
    val cum = buildCumulativeLengths(points)
    val total = cum.last()
    val clamped = (if (fraction.isFinite()) fraction else 0f).coerceIn(0f, 1f)
    val targetD = total * clamped.toDouble()

    var segIdx = 0
    while (segIdx < cum.size - 2 && cum[segIdx + 1] < targetD) {
      segIdx++
    }
    val segLen = max(1e-6, cum[segIdx + 1] - cum[segIdx])
    val t = ((targetD - cum[segIdx]) / segLen).coerceIn(0.0, 1.0)
    val splitPt = GeoPoint(
      lat = points[segIdx].lat + (points[segIdx + 1].lat - points[segIdx].lat) * t,
      lon = points[segIdx].lon + (points[segIdx + 1].lon - points[segIdx].lon) * t
    )
    return PolylineSplit(
      travelled = points.take(segIdx + 1) + splitPt,
      remaining = listOf(splitPt) + points.drop(segIdx + 1),
      snapped = splitPt
    )
  }

  private data class Projection(
    val distanceFromPolylineM: Double,
    val distanceAlongM: Double,
    val totalLengthM: Double,
    val fraction: Float
  )

  private fun projectPointOntoPolyline(points: List<GeoPoint>, target: GeoPoint): Projection? {
    if (points.size < 2 || !isValidPoint(target)) return null
    val cum = buildCumulativeLengths(points)
    val totalLengthM = cum.last()
    val cosLat = max(0.2, cos(Math.toRadians(target.lat)))

    var bestDist = Double.POSITIVE_INFINITY
    var bestAlong = 0.0

    for (i in 0 until points.size - 1) {
      val ax = (points[i].lon - target.lon) * METRES_PER_DEG_LAT * cosLat
      val ay = (points[i].lat - target.lat) * METRES_PER_DEG_LAT
      val bx = (points[i + 1].lon - target.lon) * METRES_PER_DEG_LAT * cosLat
      val by = (points[i + 1].lat - target.lat) * METRES_PER_DEG_LAT
      val dx = bx - ax
      val dy = by - ay
      val lenSq = dx * dx + dy * dy
      val t = if (lenSq > 1e-6) (-(ax * dx + ay * dy) / lenSq).coerceIn(0.0, 1.0) else 0.0
      val dist = hypot(ax + dx * t, ay + dy * t)
      if (dist < bestDist) {
        bestDist = dist
        bestAlong = cum[i] + (cum[i + 1] - cum[i]) * t
      }
    }

    return Projection(
      distanceFromPolylineM = bestDist,
      distanceAlongM = bestAlong,
      totalLengthM = totalLengthM,
      fraction = if (totalLengthM > 0.01) (bestAlong / totalLengthM).toFloat().coerceIn(0f, 1f) else 0f
    )
  }

  fun projectStopFractionOnLeg(leg: JourneyLegModel, stopIndex: Int): Float {
    val totalStops = leg.intermediateStops.size
    if (totalStops == 0) return 0.5f
    val clampedIdx = stopIndex.coerceIn(0, totalStops - 1)
    val stop = leg.intermediateStops[clampedIdx]
    val stopPt = stop.point
    if (stopPt != null && isValidPoint(stopPt) && leg.path.size >= 2) {
      val proj = projectPointOntoPolyline(leg.path, stopPt)
      if (proj != null && proj.totalLengthM > 1.0) {
        return proj.fraction.coerceIn(MIN_UNDERGROUND_FRACTION, MAX_UNDERGROUND_FRACTION)
      }
    }
    val fallback = (clampedIdx + 1).toFloat() / (totalStops + 1).toFloat()
    return fallback.coerceIn(MIN_UNDERGROUND_FRACTION, MAX_UNDERGROUND_FRACTION)
  }

  fun resolveActiveVehiclePose(
    leg: JourneyLegModel,
    trip: ActiveTripState,
    nowMs: Long
  ): ActiveVehiclePose? {
    val points = leg.path
    if (points.size < 2) return null

    val rail = isRailMode(leg.mode)
    val inTransit = trip.phase == TripPhase.ON_BOARD

    var source = PositionSource.GPS
    var fraction = trip.legProgressFraction

    val gpsAgeMs = trip.lastGpsAtMs?.let { max(0L, nowMs - it) } ?: Long.MAX_VALUE
    val gpsAccurate = trip.gpsAccuracyMetres?.let { it <= ACCURATE_GPS_MAX_M } ?: true

    if (rail && inTransit) {
      val gpsNewerThanSync =
        trip.confirmedStopAtMs == null ||
          (trip.lastGpsAtMs != null && trip.lastGpsAtMs > trip.confirmedStopAtMs)
      val live = trip.liveGps
      val proj = if (gpsNewerThanSync && live != null && isValidPoint(live)) {
        projectPointOntoPolyline(points, live)
      } else {
        null
      }
      val hasFreshCorridorGps =
        proj != null &&
          gpsAccurate &&
          gpsAgeMs <= FRESH_GPS_MAX_AGE_MS &&
          proj.distanceFromPolylineM <= RAIL_CORRIDOR_MAX_DIST_M

      if (hasFreshCorridorGps) {
        source = PositionSource.GPS
        fraction = proj.fraction.coerceIn(0f, 1f)
      } else {
        source = PositionSource.ESTIMATED_UNDERGROUND
        val totalDurMs = max(60_000L, leg.durationMinutes.coerceAtLeast(1) * 60_000L)
        val syncIdx = trip.confirmedStopIndex
        if (syncIdx != null && syncIdx in leg.intermediateStops.indices) {
          val anchorFrac = projectStopFractionOnLeg(leg, syncIdx)
          val anchorAt = trip.confirmedStopAtMs ?: trip.legBoardedAtMs ?: nowMs
          val elapsedSinceSync = max(0L, nowMs - anchorAt).toDouble()
          val remainingEst = max(30_000.0, totalDurMs.toDouble() * max(0.08, 1.0 - anchorFrac.toDouble()))
          val raw = anchorFrac + (1f - anchorFrac) * (elapsedSinceSync / remainingEst).toFloat()
          fraction = raw.coerceIn(MIN_UNDERGROUND_FRACTION, MAX_UNDERGROUND_FRACTION)
        } else {
          val boardedAt = trip.legBoardedAtMs ?: trip.startedAtMs
          val elapsed = max(0L, nowMs - boardedAt).toDouble()
          val raw = (elapsed / totalDurMs.toDouble()).toFloat()
          fraction = raw.coerceIn(MIN_UNDERGROUND_FRACTION, MAX_UNDERGROUND_FRACTION)
        }
      }
    } else if (trip.phase == TripPhase.AT_STOP) {
      source = PositionSource.GPS
      fraction = 0f
    } else {
      source = PositionSource.GPS
      val live = trip.liveGps
      if (live != null && isValidPoint(live)) {
        val proj = projectPointOntoPolyline(points, live)
        if (proj != null) fraction = proj.fraction.coerceIn(0f, 1f)
      }
    }

    val sampled = samplePolylineByFraction(points, fraction) ?: return null

    var nextStopIndex: Int? = null
    var nextStopName: String? = null
    var remainingStops: Int? = null

    if (leg.mode != TransportMode.WALK) {
      val inter = leg.intermediateStops
      var foundIdx: Int? = null
      for (i in inter.indices) {
        val stopFrac = projectStopFractionOnLeg(leg, i)
        val passedBySync = trip.confirmedStopIndex != null && i <= trip.confirmedStopIndex
        if (!passedBySync && stopFrac > sampled.fraction + 0.015f) {
          foundIdx = i
          break
        }
      }
      if (foundIdx != null) {
        nextStopIndex = foundIdx
        nextStopName = inter[foundIdx].name
        remainingStops = inter.size - foundIdx + 1
      } else {
        nextStopIndex = null
        nextStopName = leg.toName
        remainingStops = 1
      }
    }

    return ActiveVehiclePose(
      point = sampled.point,
      bearingDeg = sampled.bearingDeg,
      fraction = sampled.fraction,
      distanceFromStartM = sampled.distanceFromStartM,
      totalLengthM = sampled.totalLengthM,
      source = source,
      nextStopIndex = nextStopIndex,
      nextStopName = nextStopName,
      remainingStops = remainingStops
    )
  }

  fun applyUndergroundTick(trip: ActiveTripState, nowMs: Long): ActiveTripState {
    val leg = trip.currentLeg ?: return trip
    if (trip.phase != TripPhase.ON_BOARD || !isRailMode(leg.mode)) return trip
    val pose = resolveActiveVehiclePose(leg, trip, nowMs) ?: return trip
    if (pose.source != PositionSource.ESTIMATED_UNDERGROUND) {
      return if (trip.positionSource != PositionSource.GPS) {
        trip.copy(positionSource = PositionSource.GPS)
      } else {
        trip
      }
    }
    val split = splitPolylineByFraction(leg.path, pose.fraction)
    return trip.copy(
      snappedPoint = split?.snapped ?: pose.point,
      travelledLegPath = split?.travelled ?: trip.travelledLegPath,
      remainingLegPath = split?.remaining ?: trip.remainingLegPath,
      legProgressFraction = pose.fraction,
      liveRemainingStops = pose.remainingStops ?: trip.liveRemainingStops,
      positionSource = PositionSource.ESTIMATED_UNDERGROUND
    )
  }

  fun applyManualStopSync(trip: ActiveTripState, stopIndex: Int, nowMs: Long): ActiveTripState {
    val leg = trip.currentLeg ?: return trip
    if (trip.phase != TripPhase.ON_BOARD || !isRailMode(leg.mode)) return trip
    if (stopIndex !in leg.intermediateStops.indices) return trip

    val anchored = trip.copy(
      confirmedStopIndex = stopIndex,
      confirmedStopAtMs = nowMs,
      legBoardedAtMs = trip.legBoardedAtMs ?: nowMs,
      // Explicitly resolve underground anchor even if an old GPS dot lingered
      lastGpsAtMs = null
    )
    val pose = resolveActiveVehiclePose(leg, anchored, nowMs) ?: return trip
    val split = splitPolylineByFraction(leg.path, pose.fraction)
    return anchored.copy(
      snappedPoint = split?.snapped ?: pose.point,
      travelledLegPath = split?.travelled ?: trip.travelledLegPath,
      remainingLegPath = split?.remaining ?: trip.remainingLegPath,
      legProgressFraction = pose.fraction,
      liveRemainingStops = pose.remainingStops ?: trip.liveRemainingStops,
      positionSource = PositionSource.ESTIMATED_UNDERGROUND
    )
  }

  /**
   * Shifts camera center backward along -bearing so the tracked vehicle / look-ahead point
   * appears cleanly inside the open viewport above the bottom dock at ANY heading (0°..360°).
   */
  fun shiftTargetForViewportPads(
    center: GeoPoint,
    zoom: Double,
    bearingDeg: Double,
    topPadPx: Int,
    bottomPadPx: Int,
    mapHeightPx: Int
  ): GeoPoint {
    val h = mapHeightPx.takeIf { it > 400 } ?: 2340
    val netBottomBias = ((bottomPadPx - topPadPx).coerceIn(-400, 1400).toDouble() / h) * 0.52
    val visibleSpanMetres = (0.42 / Math.pow(2.0, zoom - 10.0)) * METRES_PER_DEG_LAT
    val biasMetres = visibleSpanMetres * netBottomBias
    return offsetPointMetres(center, bearingDeg + 180.0, biasMetres)
  }

  fun computeChaseCamera(
    pose: ActiveVehiclePose,
    mode: TransportMode,
    phase: TripPhase,
    is3D: Boolean,
    compassHeadingDeg: Double?,
    previousBearingDeg: Double?,
    isStationary: Boolean
  ): ChaseCameraTarget {
    if (!is3D) {
      return ChaseCameraTarget(
        center = pose.point,
        zoom = if (mode == TransportMode.WALK) 16.2 else 14.8,
        tilt = 0.0,
        bearing = 0.0,
        leadMetres = 0.0
      )
    }

    val zoom: Double
    val tilt: Double
    val leadMetres: Double

    when {
      phase == TripPhase.AT_STOP -> {
        zoom = 16.8
        tilt = 54.0
        leadMetres = 14.0
      }
      mode == TransportMode.WALK -> {
        zoom = 17.4
        tilt = 58.0
        leadMetres = 24.0
      }
      else -> {
        // Unified signature rear-top 3rd-person chase view for Bus, Tube, Elizabeth, Overground, DLR, Tram & Rail
        zoom = 16.6
        tilt = 60.0
        leadMetres = 52.0
      }
    }

    var desiredBearing = pose.bearingDeg
    if (mode == TransportMode.WALK && compassHeadingDeg != null && compassHeadingDeg.isFinite()) {
      desiredBearing = if (isStationary) {
        normalizeBearingDeg(compassHeadingDeg)
      } else {
        val diff = shortestAngleDeltaDeg(pose.bearingDeg, compassHeadingDeg)
        normalizeBearingDeg(pose.bearingDeg + diff * 0.35)
      }
    }

    val bearing = dampBearingDeg(previousBearingDeg, desiredBearing, 0.18, 4.0)
    val center = offsetPointMetres(pose.point, bearing, leadMetres)

    return ChaseCameraTarget(
      center = center,
      zoom = zoom,
      tilt = min(60.0, tilt),
      bearing = bearing,
      leadMetres = leadMetres
    )
  }

  fun buildRotatedBoxRing(
    center: GeoPoint,
    bearingDeg: Double,
    widthM: Double,
    lengthM: Double,
    forwardOffsetM: Double = 0.0,
    rightOffsetM: Double = 0.0
  ): List<GeoPoint> {
    val rad = Math.toRadians(normalizeBearingDeg(bearingDeg))
    val fEast = sin(rad)
    val fNorth = cos(rad)
    val rEast = cos(rad)
    val rNorth = -sin(rad)
    val cosLat = max(0.2, cos(Math.toRadians(center.lat)))
    val hw = widthM / 2.0
    val hl = lengthM / 2.0

    val corners = listOf(
      Pair(forwardOffsetM + hl, rightOffsetM - hw),
      Pair(forwardOffsetM + hl, rightOffsetM + hw),
      Pair(forwardOffsetM - hl, rightOffsetM + hw),
      Pair(forwardOffsetM - hl, rightOffsetM - hw)
    )
    val ring = corners.map { (f, r) ->
      val eastM = f * fEast + r * rEast
      val northM = f * fNorth + r * rNorth
      GeoPoint(
        lat = center.lat + northM / METRES_PER_DEG_LAT,
        lon = center.lon + eastM / (METRES_PER_DEG_LAT * cosLat)
      )
    }
    return ring + ring.first()
  }

  fun buildOctagonRing(center: GeoPoint, radiusM: Double): List<GeoPoint> {
    val cosLat = max(0.2, cos(Math.toRadians(center.lat)))
    val ring = (0 until 8).map { i ->
      val angle = i * (PI / 4.0) + (PI / 8.0)
      val eastM = sin(angle) * radiusM
      val northM = cos(angle) * radiusM
      GeoPoint(
        lat = center.lat + northM / METRES_PER_DEG_LAT,
        lon = center.lon + eastM / (METRES_PER_DEG_LAT * cosLat)
      )
    }
    return ring + ring.first()
  }

  private fun hexColorString(argb: Long): String {
    val rgb = (argb and 0x00FFFFFFL).toInt()
    return String.format(Locale.ROOT, "#%06X", rgb)
  }

  fun buildExtrusionScene(
    leg: JourneyLegModel,
    pose: ActiveVehiclePose,
    phase: TripPhase,
    is3D: Boolean
  ): ExtrusionSceneSpec {
    if (!is3D) return ExtrusionSceneSpec(emptyList(), emptyList(), emptyList())

    val vehicles = mutableListOf<ExtrudedBoxSpec>()
    val shadows = mutableListOf<ShadowSpec>()
    val stations = mutableListOf<ExtrudedBoxSpec>()

    if (leg.mode == TransportMode.WALK || phase == TripPhase.AT_STOP) {
      shadows += ShadowSpec(buildOctagonRing(pose.point, 3.2))
      vehicles += ExtrudedBoxSpec(buildOctagonRing(pose.point, 2.5), 0.4f, 2.8f, "#0EA5E9", "walk-puck")
      vehicles += ExtrudedBoxSpec(buildOctagonRing(pose.point, 1.9), 2.8f, 3.3f, "#FFFFFF", "walk-crown")
    } else if (leg.mode == TransportMode.BUS) {
      val b = pose.bearingDeg
      shadows += ShadowSpec(buildRotatedBoxRing(pose.point, b, 4.1, 14.8))
      vehicles += ExtrudedBoxSpec(buildRotatedBoxRing(pose.point, b, 3.4, 14.0), 0.45f, 2.35f, "#DC241F", "bus-lower")
      vehicles += ExtrudedBoxSpec(buildRotatedBoxRing(pose.point, b, 3.48, 12.2, 0.2), 1.35f, 2.15f, "#111827", "bus-lower-windows")
      vehicles += ExtrudedBoxSpec(buildRotatedBoxRing(pose.point, b, 3.36, 13.8), 2.35f, 4.45f, "#E1251B", "bus-upper")
      vehicles += ExtrudedBoxSpec(buildRotatedBoxRing(pose.point, b, 3.44, 12.6, 0.2), 2.85f, 3.85f, "#111827", "bus-upper-windows")
      vehicles += ExtrudedBoxSpec(buildRotatedBoxRing(pose.point, b, 3.0, 12.8), 4.45f, 4.70f, "#F87171", "bus-roof")
      vehicles += ExtrudedBoxSpec(buildRotatedBoxRing(pose.point, b, 2.8, 0.7, 6.75), 1.40f, 2.10f, "#FFFFFF", "bus-nose")
    } else if (isRailMode(leg.mode)) {
      val livery = hexColorString(leg.colorHex)
      val carOffsets = listOf(0.0, 16.5, 33.0)

      carOffsets.forEachIndexed { carIdx, backOffset ->
        val carDist = max(0.0, pose.distanceFromStartM - backOffset)
        val carSample = samplePolylineAtDistance(leg.path, carDist)
        val pt = carSample?.point ?: pose.point
        val cb = carSample?.bearingDeg ?: pose.bearingDeg

        shadows += ShadowSpec(buildRotatedBoxRing(pt, cb, 4.2, 15.2))
        vehicles += ExtrudedBoxSpec(
          ring = buildRotatedBoxRing(pt, cb, 3.4, 14.5),
          baseM = 0.4f,
          heightM = 3.1f,
          colorHex = "#E2E8F0",
          part = "train-body",
          bearingDeg = cb
        )
        vehicles += ExtrudedBoxSpec(
          ring = buildRotatedBoxRing(pt, cb, 3.5, 13.9),
          baseM = 2.35f,
          heightM = 2.85f,
          colorHex = livery,
          part = "train-livery"
        )
        if (carIdx == 0) {
          vehicles += ExtrudedBoxSpec(buildRotatedBoxRing(pt, cb, 3.1, 1.8, 6.45), 1.4f, 2.95f, "#0F172A", "train-cab")
          vehicles += ExtrudedBoxSpec(buildRotatedBoxRing(pt, cb, 2.5, 0.6, 7.1), 0.7f, 1.25f, "#FFFFFF", "train-headlight")
        }
        if (carIdx == carOffsets.lastIndex) {
          vehicles += ExtrudedBoxSpec(buildRotatedBoxRing(pt, cb, 2.5, 0.55, -7.05), 0.9f, 1.45f, "#EF4444", "train-taillight")
        }
      }

      fun addPortal(pt: GeoPoint?, role: String) {
        if (!isValidPoint(pt) || pt == null) return
        val color = when (role) {
          "alighting" -> "#16A34A"
          "next", "upcoming" -> livery
          else -> "#64748B"
        }
        val height = when (role) {
          "alighting" -> 20f
          "next" -> 18f
          "upcoming" -> 12f
          else -> 6f
        }
        val radius = if (role == "next" || role == "alighting") 7.5 else 6.0
        stations += ExtrudedBoxSpec(buildOctagonRing(pt, radius), 0f, height, color, "station-pillar", role)
        if (role == "next" || role == "alighting") {
          stations += ExtrudedBoxSpec(buildOctagonRing(pt, radius * 0.72), height, height + 1.4f, "#FFFFFF", "station-cap", role)
        }
      }

      addPortal(leg.path.firstOrNull(), "boarding")
      leg.intermediateStops.forEachIndexed { idx, stop ->
        val stopPt = stop.point ?: return@forEachIndexed
        val role = when {
          pose.nextStopIndex == idx -> "next"
          pose.nextStopIndex != null && idx < pose.nextStopIndex -> "passed"
          pose.nextStopIndex == null -> "passed"
          else -> "upcoming"
        }
        addPortal(stopPt, role)
      }
      addPortal(leg.path.lastOrNull(), "alighting")
    }

    return ExtrusionSceneSpec(vehicles, shadows, stations)
  }
}
