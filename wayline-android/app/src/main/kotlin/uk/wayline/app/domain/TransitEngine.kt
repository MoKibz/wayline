package uk.wayline.app.domain

import java.util.Locale
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive

object TransitEngine {

  private const val EARTH_RADIUS_M = 6_371_000.0
  private val jsonParser = Json { ignoreUnknownKeys = true }

  private val REOPENED_REGEX =
    Regex("\\b(reopened|now open|no longer closed|normal service|good service)\\b", RegexOption.IGNORE_CASE)
  private val STRIKE_REGEX =
    Regex("\\b(strike|industrial action)\\b", RegexOption.IGNORE_CASE)
  private val LIFT_REGEX =
    Regex("\\b(step[- ]?free|lift[s]?\\s+(?:out of order|unavailable|closed|failure)|no lift|wheelchair)\\b", RegexOption.IGNORE_CASE)
  private val NON_STOP_REGEX =
    Regex("\\b(non[- ]?stop|not stopping|will not stop|do not stop|not calling)\\b", RegexOption.IGNORE_CASE)
  private val EXIT_ONLY_REGEX =
    Regex("\\b(exit[- ]only|no entry)\\b", RegexOption.IGNORE_CASE)
  private val ENTRY_ONLY_REGEX =
    Regex("\\b(entry[- ]only|no exit)\\b", RegexOption.IGNORE_CASE)
  private val DIVERSION_REGEX =
    Regex("\\b(divert|diversion|on diversion|rerouted)\\b", RegexOption.IGNORE_CASE)
  private val CLOSURE_REGEX =
    Regex("\\b(station (?:is )?closed|fully closed|stop[ -]?closed|bus stop closed|temporarily closed|suspended|out[- ]of[- ]service|not served|no service|cancelled)\\b", RegexOption.IGNORE_CASE)

  fun tflLineColorHex(lineId: String?, mode: TransportMode): Long {
    return when (lineId?.lowercase()?.trim()) {
      "bakerloo" -> 0xFFB26300
      "central" -> 0xFFDC241F
      "circle" -> 0xFFF5BE00
      "district" -> 0xFF007D32
      "hammersmith-city" -> 0xFFF4A9BE
      "jubilee" -> 0xFF868F98
      "metropolitan" -> 0xFF9B0058
      "northern" -> 0xFF525866
      "piccadilly" -> 0xFF2B56C5
      "victoria" -> 0xFF0098D8
      "waterloo-city" -> 0xFF76D0BD
      "elizabeth", "elizabeth-line" -> 0xFF6950A1
      "dlr" -> 0xFF00AFAD
      "tram" -> 0xFF5FB526
      "liberty" -> 0xFF61686B
      "lioness" -> 0xFFFAA61A
      "mildmay" -> 0xFF0077AD
      "suffragette" -> 0xFF5BBD72
      "weaver" -> 0xFF9B0058
      "windrush" -> 0xFFED1B00
      else -> mode.defaultHex
    }
  }

  fun fromTflMode(rawMode: String?, lineId: String? = null): TransportMode {
    val line = lineId?.lowercase().orEmpty()
    if (line == "elizabeth" || line == "elizabeth-line" || line == "tflrail") {
      return TransportMode.ELIZABETH
    }
    return when (rawMode?.lowercase()) {
      "bus", "public-bus", "replacement-bus" -> TransportMode.BUS
      "tube" -> TransportMode.TUBE
      "elizabeth-line" -> TransportMode.ELIZABETH
      "overground" -> TransportMode.OVERGROUND
      "dlr" -> TransportMode.DLR
      "tram" -> TransportMode.TRAM
      "national-rail", "train" -> TransportMode.RAIL
      else -> TransportMode.WALK
    }
  }

  fun haversineMetres(a: GeoPoint, b: GeoPoint): Int {
    val dLat = Math.toRadians(b.lat - a.lat)
    val dLon = Math.toRadians(b.lon - a.lon)
    val lat1 = Math.toRadians(a.lat)
    val lat2 = Math.toRadians(b.lat)
    val h = sin(dLat / 2) * sin(dLat / 2) +
      cos(lat1) * cos(lat2) * sin(dLon / 2) * sin(dLon / 2)
    return (2 * EARTH_RADIUS_M * asin(min(1.0, sqrt(h)))).roundToInt()
  }

  fun isInsideLondonNetwork(lat: Double, lon: Double): Boolean {
    return lat in 51.24..51.74 && lon in -1.02..0.42 && !(lat == 0.0 && lon == 0.0)
  }

  /**
   * Parses TfL leg.path.lineString ("[[51.53,-0.12], ...]") into validated GeoPoints.
   */
  fun parseTflLineString(rawLineString: String?, fallback: List<GeoPoint>): List<GeoPoint> {
    if (!rawLineString.isNullOrBlank()) {
      runCatching {
        val elem = jsonParser.parseToJsonElement(rawLineString)
        val arr: JsonArray? = when (elem) {
          is JsonArray -> elem
          is JsonObject -> elem["coordinates"]?.jsonArray
          else -> null
        }
        val pts = arr?.mapNotNull { pairElem ->
          val pair = pairElem as? JsonArray ?: return@mapNotNull null
          if (pair.size < 2) return@mapNotNull null
          val a = pair[0].jsonPrimitive.doubleOrNull ?: return@mapNotNull null
          val b = pair[1].jsonPrimitive.doubleOrNull ?: return@mapNotNull null
          if (kotlin.math.abs(a) > 35.0 && kotlin.math.abs(b) < 15.0) {
            GeoPoint(lat = a, lon = b)
          } else {
            GeoPoint(lat = b, lon = a)
          }
        }.orEmpty()
        if (pts.size >= 2) return pts
      }
    }
    return fallback
  }

  fun cleanDisruptionText(raw: String?): String {
    if (raw.isNullOrBlank()) return ""
    return raw
      .replace("\\n", " ")
      .replace(Regex("\\s+"), " ")
      .replace(Regex("^[A-Za-z0-9 &'/-]+\\s+Line:\\s*", RegexOption.IGNORE_CASE), "")
      .trim()
  }

  fun formatClockTime(iso: String?): String {
    if (iso.isNullOrBlank()) return "—"
    val tIdx = iso.indexOf('T')
    if (tIdx >= 0 && iso.length >= tIdx + 6) {
      return iso.substring(tIdx + 1, tIdx + 6)
    }
    return iso.take(5)
  }

  fun shortenStationName(raw: String): String = raw
    .replace(
      Regex(
        "\\s+(Underground Station|Rail Station|DLR Station|Overground Station|Tram Stop|Underground)$",
        RegexOption.IGNORE_CASE
      ),
      ""
    )
    .trim()

  private val STOP_PREFIX_REGEX = Regex("^Stop\\s+", RegexOption.IGNORE_CASE)
  private val TRAILING_STOP_SUFFIX_REGEX =
    Regex("\\s*(?:\\(\\s*Stop\\s+([^)]+)\\s*\\)|,\\s*Stop\\s+([^,]+))\\s*$", RegexOption.IGNORE_CASE)

  fun formatStopBadgeText(raw: String): String {
    val cleaned = raw.trim()
      .replace(STOP_PREFIX_REGEX, "")
      .replace("->", "→")
      .replace("<-", "←")
      .trim()
      .uppercase(Locale.ROOT)
    return cleaned.take(5)
  }

  fun stripRedundantStopSuffix(stopName: String, stopLetter: String?): String {
    val trimmed = stopName.trim()
    val badge = stopLetter?.let(::formatStopBadgeText).orEmpty()
    if (badge.isEmpty()) return trimmed
    val match = TRAILING_STOP_SUFFIX_REGEX.find(trimmed) ?: return trimmed
    val suffixToken = (match.groupValues[1].ifBlank { match.groupValues[2] })
    if (formatStopBadgeText(suffixToken) == badge) {
      return trimmed.substring(0, match.range.first).trim()
    }
    return trimmed
  }

  fun isSameTransferStop(
    legToName: String,
    legToStopLetter: String?,
    nextFromName: String,
    nextFromStopLetter: String?
  ): Boolean {
    val normTo = shortenStationName(legToName).trim()
    val normFrom = shortenStationName(nextFromName).trim()
    val badgeTo = legToStopLetter?.let(::formatStopBadgeText).orEmpty()
    val badgeFrom = nextFromStopLetter?.let(::formatStopBadgeText).orEmpty()
    if (badgeTo.isNotEmpty() && badgeFrom.isNotEmpty() && badgeTo != badgeFrom) {
      return false
    }
    if (normTo.equals(normFrom, ignoreCase = true)) {
      return true
    }
    if (badgeTo.isNotEmpty() && badgeTo == badgeFrom) {
      val baseTo = stripRedundantStopSuffix(normTo, badgeTo)
      val baseFrom = stripRedundantStopSuffix(normFrom, badgeFrom)
      return baseTo.equals(baseFrom, ignoreCase = true)
    }
    return false
  }

  /**
   * Resolves snap target (expanded vs collapsed) after a live vertical slide gesture.
   * Negative velocity means sliding upward (expand); positive velocity means sliding downward (collapse).
   */
  fun resolveSheetSnapExpanded(
    wasExpanded: Boolean,
    currentHeightPx: Float,
    maxHeightPx: Float,
    velocityPxPerSec: Float
  ): Boolean {
    if (maxHeightPx <= 0f) return wasExpanded
    if (velocityPxPerSec <= -450f) return true
    if (velocityPxPerSec >= 450f) return false
    val fraction = (currentHeightPx / maxHeightPx).coerceIn(0f, 1f)
    return if (wasExpanded) fraction > 0.72f else fraction >= 0.25f
  }

  /**
   * Caps map bottom padding when bottom sheet expands tall so route markers never collide with the Top HUD.
   */
  fun capMapBottomPaddingPx(
    dockHeightPx: Int,
    viewportHeightPx: Int,
    isCardExpandedTall: Boolean,
    extraPaddingPx: Int
  ): Int {
    val raw = (dockHeightPx + extraPaddingPx).coerceAtLeast(0)
    if (viewportHeightPx <= 0) return raw
    val maxFraction = if (isCardExpandedTall) 0.46f else 0.55f
    val cap = (viewportHeightPx * maxFraction).roundToInt()
    return min(raw, cap)
  }

  /**
   * Computes bottom-anchored drawer height from fixed-bottom-edge coordinates
   * (size.height - touchY), eliminating moving-node coordinate oscillation.
   */
  fun computeInvariantSlideHeightPx(
    startDrawerPx: Float,
    startFixedBottomDistPx: Float,
    currentFixedBottomDistPx: Float,
    maxDrawerPx: Float
  ): Float {
    if (maxDrawerPx <= 0f) return 0f
    val deltaUp = currentFixedBottomDistPx - startFixedBottomDistPx
    return (startDrawerPx + deltaUp).coerceIn(0f, maxDrawerPx)
  }

  fun formatCoord5(value: Double): String = String.format(Locale.ROOT, "%.5f", value)

  fun formatCoord6(value: Double): String = String.format(Locale.ROOT, "%.6f", value)

  fun formatCoordPair(pt: GeoPoint): String = "${formatCoord6(pt.lat)},${formatCoord6(pt.lon)}"

  fun formatTimeHHmm(hour: Int, minute: Int): String =
    String.format(Locale.ROOT, "%02d:%02d", hour, minute)

  fun formatPoundsFromPence(pence: Int): String =
    String.format(Locale.UK, "£%.2f", pence / 100.0)

  fun shouldAutoPlanSearchOnGps(
    surfaceIsSearch: Boolean,
    confirmedDestinationName: String?,
    destinationText: String,
    hasOrigin: Boolean,
    isPlanning: Boolean,
    hasPendingSaveSlot: Boolean,
    hasSuggestionsOrDisambig: Boolean,
    isOnline: Boolean
  ): Boolean {
    if (!surfaceIsSearch || confirmedDestinationName.isNullOrBlank()) return false
    if (!hasOrigin || isPlanning || hasPendingSaveSlot || hasSuggestionsOrDisambig || !isOnline) {
      return false
    }
    return destinationText.trim() == confirmedDestinationName.trim()
  }

  fun isFreshLocationFix(fixTimeMs: Long, lastProcessedFixTimeMs: Long): Boolean =
    fixTimeMs > lastProcessedFixTimeMs

  fun isRestorableActiveTrip(
    startedAtMs: Long,
    nowMs: Long,
    maxAgeMs: Long = 6L * 60L * 60L * 1000L
  ): Boolean = startedAtMs > 0L && nowMs >= startedAtMs && (nowMs - startedAtMs) <= maxAgeMs

  fun shouldReloadMapStyle(
    styleReady: Boolean,
    styleLoadFailed: Boolean,
    appliedDark: Boolean?,
    isDark: Boolean,
    isOnline: Boolean
  ): Boolean {
    if (appliedDark != isDark) return true
    return !styleReady && styleLoadFailed && isOnline
  }

  fun formatDistance(metres: Int): String {
    return if (metres >= 1000) {
      String.format(Locale.ROOT, "%.1f km", metres / 1000.0)
    } else {
      "${metres.coerceAtLeast(10)} m"
    }
  }

  data class PolylineProjection(
    val snappedPoint: GeoPoint,
    val crossTrackMetres: Int,
    val segmentIndex: Int,
    val alongMetres: Int,
    val remainingMetres: Int,
    val progressFraction: Float,
    val travelledPath: List<GeoPoint>,
    val remainingPath: List<GeoPoint>
  )

  /**
   * Projects a live GPS point onto a leg polyline in local equirectangular metres,
   * splitting the geometry into travelled trail vs active remaining route ahead.
   */
  fun projectPointOntoPolyline(point: GeoPoint, polyline: List<GeoPoint>): PolylineProjection {
    if (polyline.isEmpty()) {
      return PolylineProjection(point, 0, 0, 0, 0, 0f, emptyList(), listOf(point))
    }
    if (polyline.size == 1) {
      val d = haversineMetres(point, polyline.first())
      return PolylineProjection(
        snappedPoint = polyline.first(),
        crossTrackMetres = d,
        segmentIndex = 0,
        alongMetres = 0,
        remainingMetres = d,
        progressFraction = 0f,
        travelledPath = emptyList(),
        remainingPath = listOf(point, polyline.first())
      )
    }

    val cosLat = cos(Math.toRadians(point.lat)).coerceAtLeast(0.45)
    val mPerDegLat = 111_132.0
    val mPerDegLon = 111_320.0 * cosLat

    val segLengths = DoubleArray(polyline.size - 1)
    var totalLen = 0.0
    for (i in 0 until polyline.size - 1) {
      val a = polyline[i]
      val b = polyline[i + 1]
      val dx = (b.lon - a.lon) * mPerDegLon
      val dy = (b.lat - a.lat) * mPerDegLat
      val len = sqrt(dx * dx + dy * dy)
      segLengths[i] = len
      totalLen += len
    }

    var bestDistSq = Double.MAX_VALUE
    var bestSegIdx = 0
    var bestT = 0.0
    var bestSnap = polyline.first()

    val px = point.lon * mPerDegLon
    val py = point.lat * mPerDegLat

    for (i in 0 until polyline.size - 1) {
      val a = polyline[i]
      val b = polyline[i + 1]
      val ax = a.lon * mPerDegLon
      val ay = a.lat * mPerDegLat
      val bx = b.lon * mPerDegLon
      val by = b.lat * mPerDegLat
      val vx = bx - ax
      val vy = by - ay
      val lenSq = vx * vx + vy * vy
      val t = if (lenSq > 1e-6) {
        (((px - ax) * vx + (py - ay) * vy) / lenSq).coerceIn(0.0, 1.0)
      } else 0.0

      val sx = ax + vx * t
      val sy = ay + vy * t
      val distSq = (px - sx) * (px - sx) + (py - sy) * (py - sy)
      if (distSq < bestDistSq) {
        bestDistSq = distSq
        bestSegIdx = i
        bestT = t
        bestSnap = GeoPoint(
          lat = a.lat + (b.lat - a.lat) * t,
          lon = a.lon + (b.lon - a.lon) * t
        )
      }
    }

    var along = 0.0
    for (i in 0 until bestSegIdx) along += segLengths[i]
    along += segLengths[bestSegIdx] * bestT

    val remainingOnLine = (totalLen - along).coerceAtLeast(0.0)
    val crossTrack = sqrt(bestDistSq).roundToInt()
    val frac = if (totalLen > 5.0) (along / totalLen).toFloat().coerceIn(0f, 1f) else 0f

    val travelled = buildList {
      for (i in 0..bestSegIdx) add(polyline[i])
      if (haversineMetres(last(), bestSnap) >= 4) add(bestSnap)
    }

    val remaining = buildList {
      if (crossTrack in 8..135) add(point)
      add(bestSnap)
      for (i in (bestSegIdx + 1) until polyline.size) {
        if (haversineMetres(last(), polyline[i]) >= 4 || i == polyline.lastIndex) {
          add(polyline[i])
        }
      }
    }

    val directLeadMetres = if (crossTrack <= 135) crossTrack else 0
    return PolylineProjection(
      snappedPoint = bestSnap,
      crossTrackMetres = crossTrack,
      segmentIndex = bestSegIdx,
      alongMetres = along.roundToInt(),
      remainingMetres = (remainingOnLine + directLeadMetres * 0.4).roundToInt(),
      progressFraction = frac,
      travelledPath = travelled,
      remainingPath = remaining
    )
  }

  const val GPS_MAX_TRUSTED_ACCURACY_METRES = 45f
  const val GPS_HIGH_CONFIDENCE_ACCURACY_METRES = 35f

  data class LiveGpsDecision(
    val updatedTrip: ActiveTripState,
    val phaseOrLegChanged: Boolean = false,
    val autoFinished: Boolean = false,
    val triggerOffRouteReplan: Boolean = false,
    val approachingAlightAlert: Boolean = false
  )

  fun resolveActiveWalkStepIndex(
    leg: JourneyLegModel,
    gps: GeoPoint,
    alongMetres: Int
  ): Int? {
    val steps = leg.walkSteps
    if (steps.isEmpty()) return null
    for (i in steps.indices) {
      val step = steps[i]
      val cum = step.cumulativeDistanceMetres
      if (cum != null && cum > alongMetres + 14) return i
      val pt = step.point
      if (pt != null && i < steps.lastIndex) {
        val nextPt = steps[i + 1].point
        if (nextPt != null) {
          val dHere = haversineMetres(gps, pt)
          val dNext = haversineMetres(gps, nextPt)
          if (dHere <= dNext && dHere <= 45) return i
        }
      }
    }
    return steps.lastIndex
  }

  /**
   * Evaluates every 5–10s GPS update against the active journey:
   * - Rejects noisy Central London urban-canyon fixes (accuracy > 45m) from false stage jumps or off-route strikes
   * - Updates snapped position, travelled vs remaining route geometry, live remaining metres, stops & active walk turn
   * - Auto-advances stage/leg on high-confidence proximity, and triggers approaching-stop vibration alerts
   * - Flags persistent off-route deviations across 2 consecutive high-confidence ticks for automatic rerouting
   */
  fun evaluateLiveGpsUpdate(
    trip: ActiveTripState,
    gps: GeoPoint,
    accuracyMetres: Float? = null,
    speedMps: Float? = null
  ): LiveGpsDecision {
    val acc = accuracyMetres?.takeIf { it.isFinite() && it > 0f } ?: 15f
    val accInt = acc.roundToInt()
    val leg = trip.currentLeg ?: return LiveGpsDecision(
      trip.copy(liveGps = gps, gpsAccuracyMetres = accInt, gpsLowAccuracy = acc > GPS_MAX_TRUSTED_ACCURACY_METRES)
    )

    // Urban-canyon noise rejection: never auto-advance or strike off-route on >45m error radius
    if (acc > GPS_MAX_TRUSTED_ACCURACY_METRES) {
      return LiveGpsDecision(
        updatedTrip = trip.copy(
          liveGps = gps,
          gpsAccuracyMetres = accInt,
          gpsLowAccuracy = true
        )
      )
    }

    val highConfidence = acc <= GPS_HIGH_CONFIDENCE_ACCURACY_METRES
    val nextLeg = trip.nextLeg
    val isLastLeg = trip.legIndex >= trip.journey.legs.lastIndex

    val legPath = leg.path.ifEmpty {
      listOfNotNull(trip.journey.origin.point, trip.journey.destination.point)
    }
    val proj = projectPointOntoPolyline(gps, legPath)
    val legEnd = legPath.lastOrNull()
    val distToLegEnd = legEnd?.let { haversineMetres(gps, it) } ?: proj.remainingMetres
    val activeWalkStepIdx = if (leg.mode == TransportMode.WALK) {
      resolveActiveWalkStepIndex(leg, gps, proj.alongMetres)
    } else null

    // 1. Check final arrival (high-confidence fix required)
    val finalPt = trip.journey.allPoints.lastOrNull() ?: trip.journey.destination.point
    if (highConfidence && isLastLeg && finalPt != null && haversineMetres(gps, finalPt) <= 45) {
      return LiveGpsDecision(
        updatedTrip = trip.copy(
          liveGps = gps,
          snappedPoint = finalPt,
          phase = TripPhase.ARRIVED,
          legProgressFraction = 1f,
          liveRemainingLegMetres = 0,
          offRouteStrikes = 0,
          gpsAccuracyMetres = accInt,
          gpsLowAccuracy = false
        ),
        phaseOrLegChanged = true,
        autoFinished = true
      )
    }

    // 2. Check automatic phase/leg transitions based on high-confidence live GPS movement
    if (highConfidence) {
      when (trip.phase) {
        TripPhase.WALKING -> {
          if (distToLegEnd <= 45) {
            if (nextLeg == null) {
              return LiveGpsDecision(
                updatedTrip = trip.copy(
                  liveGps = gps,
                  phase = TripPhase.ARRIVED,
                  legProgressFraction = 1f,
                  gpsAccuracyMetres = accInt,
                  gpsLowAccuracy = false
                ),
                phaseOrLegChanged = true,
                autoFinished = true
              )
            }
            val nextProj = projectPointOntoPolyline(gps, nextLeg.path)
            return LiveGpsDecision(
              updatedTrip = trip.copy(
                legIndex = trip.legIndex + 1,
                phase = if (nextLeg.mode.isTransit) TripPhase.AT_STOP else TripPhase.WALKING,
                liveGps = gps,
                snappedPoint = nextProj.snappedPoint,
                travelledLegPath = emptyList(),
                remainingLegPath = nextProj.remainingPath,
                liveRemainingLegMetres = nextProj.remainingMetres,
                liveRemainingStops = if (nextLeg.mode.isTransit) nextLeg.intermediateStops.size + 1 else null,
                activeWalkStepIndex = if (nextLeg.mode == TransportMode.WALK && nextLeg.walkSteps.isNotEmpty()) 0 else null,
                legProgressFraction = 0f,
                liveArrivals = emptyList(),
                offRouteStrikes = 0,
                gpsAccuracyMetres = accInt,
                gpsLowAccuracy = false,
                legBoardedAtMs = null,
                confirmedStopIndex = null,
                confirmedStopAtMs = null,
                positionSource = PositionSource.GPS
              ),
              phaseOrLegChanged = true
            )
          }
          // If user already boarded next transit leg without tapping "At stop"
          if (nextLeg != null && nextLeg.mode.isTransit && nextLeg.path.size >= 2) {
            val nextProj = projectPointOntoPolyline(gps, nextLeg.path)
            val boardThresholdAlong = if ((speedMps ?: 0f) >= 3.0f) 90 else 125
            if (nextProj.crossTrackMetres <= 50 && nextProj.alongMetres >= boardThresholdAlong) {
              return LiveGpsDecision(
                updatedTrip = trip.copy(
                  legIndex = trip.legIndex + 1,
                  phase = TripPhase.ON_BOARD,
                  liveGps = gps,
                  snappedPoint = nextProj.snappedPoint,
                  travelledLegPath = nextProj.travelledPath,
                  remainingLegPath = nextProj.remainingPath,
                  liveRemainingLegMetres = nextProj.remainingMetres,
                  liveRemainingStops = countRemainingStops(nextLeg, nextProj.alongMetres),
                  activeWalkStepIndex = null,
                  legProgressFraction = nextProj.progressFraction,
                  liveArrivals = emptyList(),
                  offRouteStrikes = 0,
                  gpsAccuracyMetres = accInt,
                  gpsLowAccuracy = false,
                  legBoardedAtMs = System.currentTimeMillis(),
                  confirmedStopIndex = null,
                  confirmedStopAtMs = null,
                  positionSource = PositionSource.GPS
                ),
                phaseOrLegChanged = true
              )
            }
          }
        }

        TripPhase.AT_STOP -> {
          val boardThresholdAlong = if ((speedMps ?: 0f) >= 3.0f) 85 else 120
          if (proj.crossTrackMetres <= 65 && proj.alongMetres >= boardThresholdAlong) {
            return LiveGpsDecision(
              updatedTrip = trip.copy(
                phase = TripPhase.ON_BOARD,
                liveGps = gps,
                snappedPoint = proj.snappedPoint,
                travelledLegPath = proj.travelledPath,
                remainingLegPath = proj.remainingPath,
                liveRemainingLegMetres = proj.remainingMetres,
                liveRemainingStops = countRemainingStops(leg, proj.alongMetres),
                activeWalkStepIndex = null,
                legProgressFraction = proj.progressFraction,
                offRouteStrikes = 0,
                gpsAccuracyMetres = accInt,
                gpsLowAccuracy = false,
                legBoardedAtMs = System.currentTimeMillis(),
                confirmedStopIndex = null,
                confirmedStopAtMs = null,
                positionSource = PositionSource.GPS
              ),
              phaseOrLegChanged = true
            )
          }
        }

        TripPhase.ON_BOARD -> {
          if (distToLegEnd <= 65) {
            if (nextLeg == null) {
              return LiveGpsDecision(
                updatedTrip = trip.copy(
                  liveGps = gps,
                  phase = TripPhase.ARRIVED,
                  legProgressFraction = 1f,
                  gpsAccuracyMetres = accInt,
                  gpsLowAccuracy = false
                ),
                phaseOrLegChanged = true,
                autoFinished = true
              )
            }
            val nextProj = projectPointOntoPolyline(gps, nextLeg.path)
            return LiveGpsDecision(
              updatedTrip = trip.copy(
                legIndex = trip.legIndex + 1,
                phase = if (nextLeg.mode.isTransit) TripPhase.AT_STOP else TripPhase.WALKING,
                liveGps = gps,
                snappedPoint = nextProj.snappedPoint,
                travelledLegPath = emptyList(),
                remainingLegPath = nextProj.remainingPath,
                liveRemainingLegMetres = nextProj.remainingMetres,
                liveRemainingStops = if (nextLeg.mode.isTransit) nextLeg.intermediateStops.size + 1 else null,
                activeWalkStepIndex = if (nextLeg.mode == TransportMode.WALK && nextLeg.walkSteps.isNotEmpty()) 0 else null,
                legProgressFraction = 0f,
                liveArrivals = emptyList(),
                offRouteStrikes = 0,
                gpsAccuracyMetres = accInt,
                gpsLowAccuracy = false,
                legBoardedAtMs = null,
                confirmedStopIndex = null,
                confirmedStopAtMs = null,
                positionSource = PositionSource.GPS
              ),
              phaseOrLegChanged = true
            )
          }
          // Check if user alighted and moved onto the next walking/transit leg
          if (nextLeg != null && nextLeg.path.size >= 2 && proj.progressFraction > 0.72f) {
            val nextProj = projectPointOntoPolyline(gps, nextLeg.path)
            if (nextProj.crossTrackMetres <= 45 && nextProj.alongMetres >= 75) {
              return LiveGpsDecision(
                updatedTrip = trip.copy(
                  legIndex = trip.legIndex + 1,
                  phase = if (nextLeg.mode.isTransit) TripPhase.ON_BOARD else TripPhase.WALKING,
                  liveGps = gps,
                  snappedPoint = nextProj.snappedPoint,
                  travelledLegPath = nextProj.travelledPath,
                  remainingLegPath = nextProj.remainingPath,
                  liveRemainingLegMetres = nextProj.remainingMetres,
                  liveRemainingStops = if (nextLeg.mode.isTransit) countRemainingStops(nextLeg, nextProj.alongMetres) else null,
                  activeWalkStepIndex = if (nextLeg.mode == TransportMode.WALK) resolveActiveWalkStepIndex(nextLeg, gps, nextProj.alongMetres) else null,
                  legProgressFraction = nextProj.progressFraction,
                  liveArrivals = emptyList(),
                  offRouteStrikes = 0,
                  gpsAccuracyMetres = accInt,
                  gpsLowAccuracy = false,
                  legBoardedAtMs = if (nextLeg.mode.isTransit) System.currentTimeMillis() else null,
                  confirmedStopIndex = null,
                  confirmedStopAtMs = null,
                  positionSource = PositionSource.GPS
                ),
                phaseOrLegChanged = true
              )
            }
          }
        }

        TripPhase.ARRIVED -> Unit
      }
    }

    // 3. Accuracy-buffered off-route deviation threshold
    val boardPt = legPath.firstOrNull()
    val accuracyBuffer = (acc * 0.5f).roundToInt()
    val isOffRoute = if (highConfidence) {
      when (trip.phase) {
        TripPhase.WALKING -> proj.crossTrackMetres > 145 + accuracyBuffer
        TripPhase.AT_STOP -> (boardPt != null && haversineMetres(gps, boardPt) > 190 + accuracyBuffer) && proj.crossTrackMetres > 160 + accuracyBuffer
        TripPhase.ON_BOARD -> proj.crossTrackMetres > 350 + accuracyBuffer
        TripPhase.ARRIVED -> false
      }
    } else false
    val nextStrikes = if (isOffRoute) trip.offRouteStrikes + 1 else 0

    val remStops = if (leg.mode.isTransit) countRemainingStops(leg, proj.alongMetres) else null
    val remMetres = when (trip.phase) {
      TripPhase.AT_STOP -> boardPt?.let { haversineMetres(gps, it) } ?: 0
      else -> proj.remainingMetres
    }

    // 4. Fire approaching-alighting-stop lock-screen alert once per transit leg (~1 stop / <=240m ahead)
    val shouldAlertAlight = highConfidence &&
      trip.phase == TripPhase.ON_BOARD &&
      leg.mode.isTransit &&
      trip.alertedApproachingLegIndex != trip.legIndex &&
      proj.progressFraction >= 0.45f &&
      ((remStops != null && remStops <= 1) || distToLegEnd <= 240)

    return LiveGpsDecision(
      updatedTrip = trip.copy(
        liveGps = gps,
        snappedPoint = proj.snappedPoint,
        travelledLegPath = if (trip.phase == TripPhase.AT_STOP) emptyList() else proj.travelledPath,
        remainingLegPath = proj.remainingPath,
        liveRemainingLegMetres = remMetres,
        liveRemainingStops = remStops,
        activeWalkStepIndex = activeWalkStepIdx,
        legProgressFraction = if (trip.phase == TripPhase.AT_STOP) 0f else proj.progressFraction,
        offRouteStrikes = nextStrikes,
        gpsAccuracyMetres = accInt,
        gpsLowAccuracy = false,
        alertedApproachingLegIndex = if (shouldAlertAlight) trip.legIndex else trip.alertedApproachingLegIndex
      ),
      triggerOffRouteReplan = nextStrikes >= 2,
      approachingAlightAlert = shouldAlertAlight
    )
  }

  private fun countRemainingStops(leg: JourneyLegModel, alongMetres: Int): Int {
    if (leg.intermediateStops.isEmpty() || leg.path.size < 2) {
      return leg.intermediateStops.size + 1
    }
    val aheadIntermediates = leg.intermediateStops.count { stop ->
      val pt = stop.point ?: return@count true
      projectPointOntoPolyline(pt, leg.path).alongMetres > alongMetres + 35
    }
    return (aheadIntermediates + 1).coerceAtLeast(1)
  }

  enum class StopRole { BOARDING, ALIGHTING, INTERCHANGE, PASSTHROUGH, LINE }

  data class DisruptionEval(
    val shortTag: String,
    val summary: String,
    val blocksLeg: Boolean,
    val isMajor: Boolean,
    val isStrike: Boolean,
    val stopHealth: StopHealth
  )

  fun classifyDisruption(
    rawText: String,
    severityLabel: String = "",
    categoryLabel: String = "",
    mode: TransportMode,
    role: StopRole,
    stepFreeRequired: Boolean
  ): DisruptionEval {
    val clean = cleanDisruptionText(rawText)
    val combined = "$severityLabel $categoryLabel $clean"
    val strike = STRIKE_REGEX.containsMatchIn(combined)

    val hasActiveProblem =
      Regex("\\b(delays|suspended|closure|closed|divert|diversion|strike)\\b", RegexOption.IGNORE_CASE)
        .containsMatchIn(combined)
    if (REOPENED_REGEX.containsMatchIn(clean) && !hasActiveProblem) {
      return DisruptionEval("Open", clean, blocksLeg = false, isMajor = false, isStrike = false, stopHealth = StopHealth.CLEAR)
    }

    if (LIFT_REGEX.containsMatchIn(combined) && !Regex("station (?:is )?closed", RegexOption.IGNORE_CASE).containsMatchIn(combined)) {
      val blocks = stepFreeRequired && role != StopRole.PASSTHROUGH
      return DisruptionEval(
        shortTag = "No step-free",
        summary = clean.ifEmpty { "Lift unavailable" },
        blocksLeg = blocks,
        isMajor = blocks,
        isStrike = strike,
        stopHealth = if (blocks) StopHealth.CLOSED else StopHealth.RESTRICTED
      )
    }

    if (EXIT_ONLY_REGEX.containsMatchIn(combined)) {
      val blocks = role == StopRole.BOARDING
      return DisruptionEval("Exit only", clean, blocks, blocks, strike, if (blocks) StopHealth.CLOSED else StopHealth.RESTRICTED)
    }

    if (ENTRY_ONLY_REGEX.containsMatchIn(combined)) {
      val blocks = role == StopRole.ALIGHTING
      return DisruptionEval("Entry only", clean, blocks, blocks, strike, if (blocks) StopHealth.CLOSED else StopHealth.RESTRICTED)
    }

    if (NON_STOP_REGEX.containsMatchIn(combined)) {
      val blocks = role == StopRole.BOARDING || role == StopRole.ALIGHTING || role == StopRole.INTERCHANGE
      return DisruptionEval("Non-stopping", clean, blocks, blocks, strike, if (blocks) StopHealth.CLOSED else StopHealth.CLEAR)
    }

    if (mode == TransportMode.BUS) {
      if (CLOSURE_REGEX.containsMatchIn(combined) || categoryLabel.contains("Closure", ignoreCase = true)) {
        val blocks = role != StopRole.PASSTHROUGH && role != StopRole.LINE
        return DisruptionEval("Stop closed", clean, blocks, true, strike, StopHealth.CLOSED)
      }
      if (DIVERSION_REGEX.containsMatchIn(combined)) {
        return DisruptionEval("Diverted", clean, blocksLeg = false, isMajor = false, isStrike = strike, stopHealth = StopHealth.DIVERTED)
      }
    }

    if (
      Regex("\\b(Suspended|Part Suspended|Service Closed|Closure|Part Closure)\\b", RegexOption.IGNORE_CASE).containsMatchIn(severityLabel) ||
      CLOSURE_REGEX.containsMatchIn(combined)
    ) {
      val isStationOnly = Regex("station (?:is )?closed", RegexOption.IGNORE_CASE).containsMatchIn(combined) && role != StopRole.LINE
      val blocks = if (isStationOnly) role != StopRole.PASSTHROUGH else true
      val tag = if (strike) "Strike" else if (isStationOnly) "Station closed" else "Suspended"
      return DisruptionEval(tag, clean, blocks, true, strike, if (blocks) StopHealth.CLOSED else StopHealth.RESTRICTED)
    }

    if (severityLabel.contains("Severe Delays", ignoreCase = true) || combined.contains("severe delays", ignoreCase = true)) {
      return DisruptionEval("Severe delays", clean, blocksLeg = false, isMajor = true, isStrike = strike, stopHealth = StopHealth.RESTRICTED)
    }

    return DisruptionEval(
      shortTag = if (strike) "Strike" else "Delays",
      summary = clean.ifEmpty { severityLabel.ifEmpty { "Minor delays" } },
      blocksLeg = false,
      isMajor = strike,
      isStrike = strike,
      stopHealth = StopHealth.RESTRICTED
    )
  }

  /**
   * Verifies an adjacent open bus stop on the exact same service & direction when a boarding stop is closed.
   */
  fun findVerifiedReplacementStop(
    closedStopId: String,
    closedPoint: GeoPoint?,
    lineName: String,
    sequence: List<StopNode>,
    closedIds: Set<String>
  ): ReplacementStop? {
    if (sequence.isEmpty()) return null
    val target = closedStopId.uppercase()
    val idx = sequence.indexOfFirst { it.id.uppercase() == target }

    val candidates = buildList {
      if (idx >= 0) {
        sequence.getOrNull(idx + 1)?.let(::add)
        sequence.getOrNull(idx - 1)?.let(::add)
        sequence.getOrNull(idx + 2)?.let(::add)
      } else if (closedPoint != null) {
        addAll(
          sequence.filter { it.point != null }
            .sortedBy { haversineMetres(closedPoint, it.point!!) }
            .take(3)
        )
      }
    }

    for (cand in candidates) {
      val cid = cand.id.uppercase()
      if (cid == target || closedIds.contains(cid)) continue
      val dist = if (closedPoint != null && cand.point != null) {
        haversineMetres(closedPoint, cand.point)
      } else null
      if (dist != null && dist > 850) continue
      val walkMins = dist?.let { max(1, (it / 78.0).roundToInt()) }
      return ReplacementStop(
        stopId = cid,
        name = cand.name,
        stopLetter = cand.stopLetter,
        distanceMetres = dist,
        walkMinutes = walkMins,
        lineName = lineName.uppercase(),
        point = cand.point
      )
    }
    return null
  }

  fun isEligibleForFilter(journey: JourneyModel, filter: RouteFilter): Boolean {
    return when (filter) {
      RouteFilter.BUS_ONLY -> journey.legs.all { it.mode == TransportMode.BUS || it.mode == TransportMode.WALK }
      RouteFilter.RAIL_ONLY -> journey.legs.all { it.mode != TransportMode.BUS }
      RouteFilter.STEP_FREE -> journey.stepFreeOk && !journey.isBlocked
      else -> true
    }
  }

  fun countLegStops(leg: JourneyLegModel): Int {
    if (!leg.mode.isTransit) return 0
    val boardId = leg.fromStopId?.uppercase().orEmpty()
    val alightId = leg.toStopId?.uppercase().orEmpty()
    val strictlyIntermediate = leg.intermediateStops.count { s ->
      val sid = s.id.uppercase()
      sid.isBlank() || (sid != boardId && sid != alightId)
    }
    return strictlyIntermediate + 1
  }

  fun isTrivialMicroHopLeg(leg: JourneyLegModel): Boolean {
    if (!leg.mode.isTransit) return false
    val stops = countLegStops(leg)
    val dur = leg.durationMinutes
    return if (leg.mode == TransportMode.BUS) {
      (stops <= 1 && dur <= 3) || (stops == 2 && dur <= 2)
    } else {
      stops <= 1 && dur <= 2
    }
  }

  fun scoreAndRankJourneys(
    candidates: List<JourneyModel>,
    filter: RouteFilter
  ): Pair<JourneyModel?, List<JourneyModel>> {
    val eligible = candidates.filter { isEligibleForFilter(it, filter) }
    if (eligible.isEmpty()) return null to emptyList()

    val respectShortHops = filter == RouteFilter.LEAST_WALK || filter == RouteFilter.STEP_FREE

    val scored = eligible.map { j ->
      val blockedPenalty = if (j.isBlocked || (filter == RouteFilter.STEP_FREE && !j.stepFreeOk)) 100_000.0 else 0.0
      val majorAlerts = j.legs.flatMap { it.alerts }.count { it.isMajor }
      val minorAlerts = j.legs.flatMap { it.alerts }.count { !it.isMajor }
      val uncertaintyPenalty = if (j.hasUnverifiedStops) 1.5 else 0.0

      var microHopAndBoardingPenalty = 0.0
      if (!respectShortHops) {
        val baseBoarding = if (filter == RouteFilter.BUS_ONLY) 0.5 else 1.5
        for (leg in j.legs) {
          if (!leg.mode.isTransit) continue
          microHopAndBoardingPenalty += baseBoarding
          val stops = countLegStops(leg)
          val dur = leg.durationMinutes
          if (leg.mode == TransportMode.BUS) {
            when {
              stops <= 1 && dur <= 3 -> microHopAndBoardingPenalty += 8.0
              stops == 2 && dur <= 3 -> microHopAndBoardingPenalty += 4.5
              stops <= 3 && dur <= 4 -> microHopAndBoardingPenalty += 2.5
            }
          } else if (stops <= 1 && dur <= 2) {
            microHopAndBoardingPenalty += 6.0
          }
        }
      }

      val score = blockedPenalty + when (filter) {
        RouteFilter.FASTEST, RouteFilter.BUS_ONLY, RouteFilter.RAIL_ONLY ->
          j.durationMinutes + j.changes * 2.0 + j.walkMinutes * 0.15 + majorAlerts * 6.0 + minorAlerts * 2.0
        RouteFilter.DIRECT ->
          j.durationMinutes * 0.75 + j.changes * 16.0 + j.walkMinutes * 0.2 + majorAlerts * 6.0
        RouteFilter.LEAST_WALK ->
          j.durationMinutes * 0.75 + j.walkMinutes * 2.6 + j.changes * 3.0 + majorAlerts * 6.0
        RouteFilter.STEP_FREE ->
          j.durationMinutes * 0.85 + j.changes * 5.5 + j.walkMinutes * 0.8 + majorAlerts * 7.0
      } + uncertaintyPenalty + microHopAndBoardingPenalty

      j.copy(score = score)
    }.sortedBy { it.score }

    val usable = scored.filter { !it.isBlocked && (filter != RouteFilter.STEP_FREE || it.stepFreeOk) }
    val blockedCount = scored.size - usable.size
    if (usable.isEmpty()) return null to emptyList()

    val best = usable.first()
    val minDur = usable.minOf { it.durationMinutes }

    val tag = when {
      blockedCount > 0 -> "Avoids closure"
      filter == RouteFilter.STEP_FREE -> "Step-free"
      filter == RouteFilter.BUS_ONLY && best.changes == 0 -> "Direct bus"
      filter == RouteFilter.DIRECT && best.changes == 0 -> "Direct"
      filter == RouteFilter.LEAST_WALK -> "${best.walkMinutes}m walk"
      best.durationMinutes == minDur && best.changes == 0 -> "Fastest · Direct"
      best.durationMinutes == minDur -> "Fastest"
      else -> "Reliable"
    }

    val winner = best.copy(tag = tag)
    val alts = usable.drop(1).take(3).map { alt ->
      val diff = alt.durationMinutes - winner.durationMinutes
      val diffStr = when {
        diff > 0 -> "+${diff}m"
        diff < 0 -> "${diff}m"
        else -> "Same time"
      }
      val altTag = when {
        alt.changes < winner.changes -> "Fewer changes"
        alt.walkMinutes < winner.walkMinutes -> "Less walk"
        else -> alt.legs.firstOrNull { it.mode.isTransit }?.lineLabel ?: "Alt"
      }
      alt.copy(tag = altTag, deltaLabel = diffStr)
    }

    return winner to alts
  }

  /**
   * Resolves practical replan origin during active travel:
   * If already aboard a bus or train (ON_BOARD), picks the next open upcoming stop!
   */
  fun resolveMidTransitOrigin(trip: ActiveTripState): PlaceItem {
    val leg = trip.currentLeg ?: return trip.journey.origin
    if (trip.phase == TripPhase.ON_BOARD && leg.mode.isTransit) {
      val openUpcoming = leg.intermediateStops.filter { it.health != StopHealth.CLOSED }
      val nextStop = if (trip.liveGps != null && openUpcoming.isNotEmpty()) {
        val closestIdx = openUpcoming.indices.minByOrNull { i ->
          openUpcoming[i].point?.let { haversineMetres(trip.liveGps, it) } ?: Int.MAX_VALUE
        } ?: 0
        openUpcoming.getOrNull(min(openUpcoming.lastIndex, closestIdx + 1)) ?: openUpcoming.first()
      } else {
        openUpcoming.firstOrNull()
      }

      if (nextStop != null) {
        return PlaceItem(
          id = nextStop.id,
          name = nextStop.name,
          stopLetter = nextStop.stopLetter,
          point = nextStop.point,
          modes = listOf(leg.mode)
        )
      }
      if (leg.toStopId != null) {
        return PlaceItem(
          id = leg.toStopId,
          name = leg.toName,
          stopLetter = leg.toStopLetter,
          point = leg.path.lastOrNull(),
          modes = listOf(leg.mode)
        )
      }
    }

    if (trip.liveGps != null) {
      return PlaceItem(
        id = formatCoordPair(trip.liveGps),
        name = "Current location",
        point = trip.liveGps,
        isGps = true
      )
    }

    return leg.fromStopId?.let {
      PlaceItem(id = it, name = leg.fromName, point = leg.path.firstOrNull())
    } ?: trip.journey.origin
  }
}
