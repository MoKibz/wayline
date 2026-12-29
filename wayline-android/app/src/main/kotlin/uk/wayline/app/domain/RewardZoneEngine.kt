package uk.wayline.app.domain

import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

data class RewardLiveConfig(
  val waitUntil: String? = null,
  val customText: String = "",
  val updatedAt: String? = null
)

data class RewardZone(
  val id: String,
  val label: String,
  val minLat: Double,
  val maxLat: Double,
  val minLon: Double,
  val maxLon: Double,
  val radiusMetres: Double = 100.0
)

data class RewardZoneEvaluation(
  val activeZone: RewardZone?,
  val unlockedZoneIds: Set<String>,
  val popupVisible: Boolean,
  val newlyTriggered: Boolean
)

/**
 * Deterministic 100m geofence evaluator for The British Library (real building footprint + 100m)
 * and E7 9DY (test postcode centroid + 100m).
 */
object RewardZoneEngine {

  const val REWARD_MESSAGE =
    "welcome you are in the right place just a bit of time and you shall get ur reward"

  const val MAX_ACCEPTED_ACCURACY_METRES = 150.0

  // Exact user-specified British Library coordinate: 51°31'47.60"N 0°07'39.72"W (100m radius)
  val BRITISH_LIBRARY = RewardZone(
    id = "british_library",
    label = "The British Library",
    minLat = 51.529889,
    maxLat = 51.529889,
    minLon = -0.127700,
    maxLon = -0.127700,
    radiusMetres = 100.0
  )

  // Official Ordnance Survey centroid for postcode E7 9DY (postcodes.io)
  val E7_9DY = RewardZone(
    id = "e7_9dy",
    label = "E7 9DY",
    minLat = 51.554635,
    maxLat = 51.554635,
    minLon = 0.015711,
    maxLon = 0.015711,
    radiusMetres = 100.0
  )

  val TARGET_ZONES: List<RewardZone> = listOf(BRITISH_LIBRARY, E7_9DY)

  private val HH_MM_REGEX = Regex("^([01]\\d|2[0-3]):([0-5]\\d)$")
  private val LONDON_ZONE = ZoneId.of("Europe/London")
  private val HH_MM_FMT = DateTimeFormatter.ofPattern("HH:mm")

  fun isValidWaitUntilTime(value: String?): Boolean {
    if (value.isNullOrBlank()) return false
    return HH_MM_REGEX.matches(value.trim())
  }

  fun formatWaitUntilHeading(waitUntil: String): String =
    "wait until \"${waitUntil.trim()}\""

  fun computeWaitUntilCountdown(
    waitUntil: String?,
    nowMs: Long = System.currentTimeMillis()
  ): String? {
    if (waitUntil.isNullOrBlank()) return null
    val match = HH_MM_REGEX.matchEntire(waitUntil.trim()) ?: return null
    val targetMin = match.groupValues[1].toInt() * 60 + match.groupValues[2].toInt()
    val londonNow = ZonedDateTime.ofInstant(Instant.ofEpochMilli(nowMs), LONDON_ZONE)
    val nowMin = londonNow.hour * 60 + londonNow.minute

    var diff = targetMin - nowMin
    if (diff < -720) diff += 1440
    if (diff > 720) diff -= 1440

    if (diff <= 0) return if (diff >= -240) "It's time ✦" else null
    if (diff < 60) return "$diff min remaining"
    val hrs = diff / 60
    val mins = diff % 60
    return if (mins == 0) "$hrs hr remaining" else "$hrs hr $mins min remaining"
  }

  fun londonTimePlusMinutes(
    offsetMinutes: Long,
    nowMs: Long = System.currentTimeMillis()
  ): String {
    val dt = ZonedDateTime.ofInstant(Instant.ofEpochMilli(nowMs), LONDON_ZONE)
      .plusMinutes(offsetMinutes)
    return dt.format(HH_MM_FMT)
  }

  fun zoneById(id: String?): RewardZone? = TARGET_ZONES.firstOrNull { it.id == id }

  fun distanceToZoneMetres(point: GeoPoint, zone: RewardZone): Double {
    val clampedLat = point.lat.coerceIn(zone.minLat, zone.maxLat)
    val clampedLon = point.lon.coerceIn(zone.minLon, zone.maxLon)
    if (clampedLat == point.lat && clampedLon == point.lon) return 0.0
    return haversineExactMetres(point.lat, point.lon, clampedLat, clampedLon)
  }

  fun findMatchingZone(point: GeoPoint): RewardZone? {
    var bestZone: RewardZone? = null
    var bestDist = Double.POSITIVE_INFINITY
    for (zone in TARGET_ZONES) {
      val d = distanceToZoneMetres(point, zone)
      if (d <= zone.radiusMetres && d < bestDist) {
        bestDist = d
        bestZone = zone
      }
    }
    return bestZone
  }

  fun evaluateUpdate(
    point: GeoPoint,
    accuracyMetres: Float?,
    unlockedZoneIds: Set<String>,
    popupVisible: Boolean
  ): RewardZoneEvaluation {
    if (accuracyMetres != null && accuracyMetres > MAX_ACCEPTED_ACCURACY_METRES) {
      return RewardZoneEvaluation(
        activeZone = null,
        unlockedZoneIds = unlockedZoneIds,
        popupVisible = popupVisible,
        newlyTriggered = false
      )
    }

    val matched = findMatchingZone(point)
      ?: return RewardZoneEvaluation(
        activeZone = null,
        unlockedZoneIds = unlockedZoneIds,
        popupVisible = popupVisible,
        newlyTriggered = false
      )

    val isNewUnlock = matched.id !in unlockedZoneIds
    val nextUnlocked = if (isNewUnlock) unlockedZoneIds + matched.id else unlockedZoneIds
    return RewardZoneEvaluation(
      activeZone = matched,
      unlockedZoneIds = nextUnlocked,
      popupVisible = if (isNewUnlock) true else popupVisible,
      newlyTriggered = isNewUnlock
    )
  }

  private fun haversineExactMetres(
    lat1: Double,
    lon1: Double,
    lat2: Double,
    lon2: Double
  ): Double {
    val r = 6_371_000.0
    val dLat = Math.toRadians(lat2 - lat1)
    val dLon = Math.toRadians(lon2 - lon1)
    val sinLat = sin(dLat / 2.0)
    val sinLon = sin(dLon / 2.0)
    val a = sinLat * sinLat +
      cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) * sinLon * sinLon
    val c = 2.0 * atan2(sqrt(a), sqrt((1.0 - a).coerceAtLeast(0.0)))
    return r * c
  }
}
