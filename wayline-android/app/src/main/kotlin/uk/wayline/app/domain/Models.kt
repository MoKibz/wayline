package uk.wayline.app.domain

import kotlinx.serialization.Serializable

@Serializable
enum class TransportMode(val label: String, val tflParam: String, val defaultHex: Long) {
  TUBE("Tube", "tube", 0xFF0098D8),
  BUS("Bus", "bus", 0xFFE1251B),
  ELIZABETH("Elizabeth", "elizabeth-line", 0xFF6950A1),
  OVERGROUND("Overground", "overground", 0xFFEF7B10),
  DLR("DLR", "dlr", 0xFF00AFAD),
  TRAM("Tram", "tram", 0xFF5FB526),
  RAIL("Rail", "national-rail", 0xFF3B82F6),
  WALK("Walk", "walking", 0xFF8E95A2);

  val isTransit: Boolean get() = this != WALK
}

@Serializable
enum class RouteFilter(val shortLabel: String) {
  FASTEST("Fastest"),
  BUS_ONLY("Bus"),
  RAIL_ONLY("Rail"),
  DIRECT("Direct"),
  LEAST_WALK("Less walk"),
  STEP_FREE("Step-free")
}

@Serializable
enum class DepartureMode(val apiValue: String, val shortLabel: String) {
  NOW("now", "Leave now"),
  DEPART_AT("depart-at", "Depart"),
  ARRIVE_BY("arrive-by", "Arrive")
}

@Serializable
enum class StopHealth(val badgeText: String) {
  CLEAR("Clear"),
  CLOSED("Closed"),
  DIVERTED("Diverted"),
  RESTRICTED("Restricted"),
  UNKNOWN("Unverified")
}

@Serializable
data class GeoPoint(
  val lat: Double,
  val lon: Double
)

@Serializable
data class GpsFix(
  val point: GeoPoint,
  val accuracyMetres: Float? = null,
  val speedMps: Float? = null,
  val bearingDeg: Float? = null,
  val timestampMs: Long = System.currentTimeMillis()
)

@Serializable
enum class WalkTurnDirection {
  STRAIGHT,
  LEFT,
  RIGHT,
  SLIGHT_LEFT,
  SLIGHT_RIGHT,
  SHARP_LEFT,
  SHARP_RIGHT,
  UTURN,
  UNKNOWN
}

@Serializable
data class WalkTurnStep(
  val heading: String,
  val streetName: String = "",
  val description: String,
  val turnDirection: WalkTurnDirection = WalkTurnDirection.STRAIGHT,
  val distanceMetres: Int = 0,
  val cumulativeDistanceMetres: Int? = null,
  val skyDirection: Int? = null,
  val point: GeoPoint? = null
)

@Serializable
data class JourneyFare(
  val totalCostPence: Int,
  val formattedCost: String,
  val chargeLevel: String? = null,
  val peakPence: Int? = null,
  val offPeakPence: Int? = null,
  val lowZone: Int? = null,
  val highZone: Int? = null,
  val isHopperFare: Boolean = false
)

@Serializable
data class PlaceItem(
  val id: String,
  val name: String,
  val subtitle: String = "",
  val zone: String? = null,
  val stopLetter: String? = null,
  val icsId: String? = null,
  val modes: List<TransportMode> = emptyList(),
  val point: GeoPoint? = null,
  val isHub: Boolean = false,
  val isGps: Boolean = false
)

@Serializable
data class ReplacementStop(
  val stopId: String,
  val name: String,
  val stopLetter: String?,
  val distanceMetres: Int?,
  val walkMinutes: Int?,
  val lineName: String,
  val point: GeoPoint? = null
)

@Serializable
data class DisruptionAlert(
  val id: String,
  val targetName: String,
  val shortTag: String,
  val summary: String,
  val blocksLeg: Boolean,
  val isMajor: Boolean = false,
  val isStrike: Boolean = false,
  val mode: TransportMode = TransportMode.TUBE,
  val colorHex: Long = 0xFFD97706
)

@Serializable
data class ArrivalItem(
  val id: String,
  val lineName: String,
  val destination: String,
  val secondsToStation: Int,
  val platform: String? = null,
  val mode: TransportMode = TransportMode.BUS,
  val colorHex: Long = 0xFFE1251B
) {
  val countdownLabel: String
    get() = when {
      secondsToStation < 45 -> "Due"
      secondsToStation < 90 -> "1m"
      else -> "${secondsToStation / 60}m"
    }
}

@Serializable
data class StopNode(
  val id: String,
  val name: String,
  val stopLetter: String? = null,
  val towards: String? = null,
  val point: GeoPoint? = null,
  val health: StopHealth = StopHealth.CLEAR
)

@Serializable
data class JourneyLegModel(
  val id: String,
  val mode: TransportMode,
  val lineId: String,
  val lineLabel: String,
  val colorHex: Long,
  val fromName: String,
  val toName: String,
  val fromStopId: String? = null,
  val toStopId: String? = null,
  val fromStopLetter: String? = null,
  val toStopLetter: String? = null,
  val direction: String = "",
  val towards: String? = null,
  val departTime: String,
  val arriveTime: String,
  val scheduledArriveTime: String? = null,
  val durationMinutes: Int,
  val distanceMetres: Int? = null,
  val path: List<GeoPoint> = emptyList(),
  val intermediateStops: List<StopNode> = emptyList(),
  val walkSteps: List<WalkTurnStep> = emptyList(),
  val boardHealth: StopHealth = StopHealth.CLEAR,
  val alightHealth: StopHealth = StopHealth.CLEAR,
  val replacementStop: ReplacementStop? = null,
  val alerts: List<DisruptionAlert> = emptyList(),
  val hasStairs: Boolean = false,
  val isBlocked: Boolean = false
)

@Serializable
data class JourneyModel(
  val id: String,
  val origin: PlaceItem,
  val destination: PlaceItem,
  val departTime: String,
  val arriveTime: String,
  val durationMinutes: Int,
  val walkMinutes: Int,
  val walkMetres: Int,
  val changes: Int,
  val legs: List<JourneyLegModel>,
  val tag: String,
  val deltaLabel: String = "",
  val score: Double = 0.0,
  val isBlocked: Boolean = false,
  val hasUnverifiedStops: Boolean = false,
  val stepFreeOk: Boolean = true,
  val fare: JourneyFare? = null,
  val fetchedAtMs: Long = 0L
) {
  val allPoints: List<GeoPoint>
    get() = legs.flatMap { it.path }

  val primaryAlert: DisruptionAlert?
    get() = legs.flatMap { it.alerts }.firstOrNull()

  val primaryReplacement: ReplacementStop?
    get() = legs.firstNotNullOfOrNull { it.replacementStop }
}

@Serializable
data class LineStatusItem(
  val id: String,
  val name: String,
  val mode: TransportMode,
  val colorHex: Long,
  val severity: Int,
  val statusTag: String,
  val detail: String? = null,
  val affectsCurrentRoute: Boolean = false
) {
  val isGoodService: Boolean get() = severity == 10
}

@Serializable
data class NearbyStopModel(
  val id: String,
  val name: String,
  val stopLetter: String? = null,
  val towards: String? = null,
  val distanceMetres: Int,
  val point: GeoPoint,
  val modes: List<TransportMode> = emptyList(),
  val lines: List<String> = emptyList()
)

data class StopBoardModel(
  val stopId: String,
  val name: String,
  val stopLetter: String? = null,
  val towards: String? = null,
  val point: GeoPoint? = null,
  val modes: List<TransportMode> = emptyList(),
  val health: StopHealth = StopHealth.UNKNOWN,
  val statusLabel: String = "Status unverified",
  val replacementStop: ReplacementStop? = null,
  val disruptionTitle: String? = null,
  val disruptionSummary: String? = null,
  val arrivals: List<ArrivalItem> = emptyList(),
  val checkedAtMs: Long = System.currentTimeMillis()
)

@Serializable
enum class TripPhase {
  WALKING,
  AT_STOP,
  ON_BOARD,
  ARRIVED
}

@Serializable
enum class PositionSource {
  GPS,
  ESTIMATED_UNDERGROUND
}

@Serializable
data class RerouteNotice(
  val isFailure: Boolean = false,
  val headline: String,
  val detail: String = "",
  val timeDelta: String? = null,
  val previousJourney: JourneyModel? = null,
  val replacementJourney: JourneyModel? = null,
  val wasBlocking: Boolean = false,
  val previousLegIndex: Int? = null,
  val previousPhase: TripPhase? = null,
  val previousProgressFraction: Float? = null,
  val previousRemainingMetres: Int? = null,
  val previousRemainingStops: Int? = null,
  val previousBoardedAtMs: Long? = null,
  val previousConfirmedStopIndex: Int? = null
)

@Serializable
data class ActiveTripState(
  val journey: JourneyModel,
  val previousMutedPath: List<GeoPoint> = emptyList(),
  val legIndex: Int = 0,
  val phase: TripPhase = TripPhase.AT_STOP,
  val startedAtMs: Long = System.currentTimeMillis(),
  val lastRerouteAtMs: Long = 0L,
  val rerouteBanner: String? = null,
  val rerouteNotice: RerouteNotice? = null,
  val liveArrivals: List<ArrivalItem> = emptyList(),
  val arrivalsUpdatedAtMs: Long = 0L,
  val liveGps: GeoPoint? = null,
  val snappedPoint: GeoPoint? = null,
  val travelledLegPath: List<GeoPoint> = emptyList(),
  val remainingLegPath: List<GeoPoint> = emptyList(),
  val liveRemainingLegMetres: Int? = null,
  val liveRemainingStops: Int? = null,
  val activeWalkStepIndex: Int? = null,
  val legProgressFraction: Float = 0f,
  val offRouteStrikes: Int = 0,
  val gpsAccuracyMetres: Int? = null,
  val gpsLowAccuracy: Boolean = false,
  val alertedApproachingLegIndex: Int? = null,
  val legBoardedAtMs: Long? = null,
  val lastGpsAtMs: Long? = null,
  val confirmedStopIndex: Int? = null,
  val confirmedStopAtMs: Long? = null,
  val positionSource: PositionSource = PositionSource.GPS
) {
  val currentLeg: JourneyLegModel?
    get() = journey.legs.getOrNull(legIndex)

  val nextLeg: JourneyLegModel?
    get() = journey.legs.getOrNull(legIndex + 1)

  val remainingMinutes: Int
    get() {
      val cur = currentLeg ?: return 0
      val curRemaining = (cur.durationMinutes * (1f - legProgressFraction.coerceIn(0f, 0.92f)))
        .toInt()
        .coerceAtLeast(1)
      val after = journey.legs.drop(legIndex + 1).sumOf { it.durationMinutes }
      return curRemaining + after
    }
}

@Serializable
enum class SavedSlot(val title: String) {
  HOME("Home"),
  UNI("Uni"),
  WORK("Work"),
  CUSTOM("Saved")
}

@Serializable
data class SavedPlaceModel(
  val id: String,
  val slot: SavedSlot,
  val label: String,
  val place: PlaceItem
)

@Serializable
data class RecentTripModel(
  val id: String,
  val origin: PlaceItem,
  val destination: PlaceItem,
  val durationMinutes: Int,
  val filter: RouteFilter,
  val timestampMs: Long
)

@Serializable
enum class ThemeMode(val label: String) {
  DARK("Dark"),
  LIGHT("Light"),
  SYSTEM("Auto")
}
