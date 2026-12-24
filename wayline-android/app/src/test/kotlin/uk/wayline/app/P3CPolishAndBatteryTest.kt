package uk.wayline.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import uk.wayline.app.domain.ActiveTripState
import uk.wayline.app.domain.GeoPoint
import uk.wayline.app.domain.JourneyLegModel
import uk.wayline.app.domain.JourneyModel
import uk.wayline.app.domain.Navigation3DEngine
import uk.wayline.app.domain.PlaceItem
import uk.wayline.app.domain.PositionSource
import uk.wayline.app.domain.StopHealth
import uk.wayline.app.domain.StopNode
import uk.wayline.app.domain.TransitEngine
import uk.wayline.app.domain.TransportMode
import uk.wayline.app.domain.TripPhase

class P3CPolishAndBatteryTest {

  @Test
  fun `isFreshLocationFix rejects duplicate or older timestamps from getLastKnownLocation fallback`() {
    assertTrue(TransitEngine.isFreshLocationFix(fixTimeMs = 1_700_000_005_000L, lastProcessedFixTimeMs = 0L))
    assertFalse(TransitEngine.isFreshLocationFix(fixTimeMs = 1_700_000_005_000L, lastProcessedFixTimeMs = 1_700_000_005_000L))
    assertFalse(TransitEngine.isFreshLocationFix(fixTimeMs = 1_700_000_004_000L, lastProcessedFixTimeMs = 1_700_000_005_000L))
    assertTrue(TransitEngine.isFreshLocationFix(fixTimeMs = 1_700_000_010_000L, lastProcessedFixTimeMs = 1_700_000_005_000L))
  }

  @Test
  fun `isRestorableActiveTrip enforces 6-hour TTL for offline persisted journeys`() {
    val now = 1_766_600_000_000L
    // 45 minutes ago -> restorable
    assertTrue(TransitEngine.isRestorableActiveTrip(startedAtMs = now - 45L * 60_000L, nowMs = now))
    // 7 hours ago -> expired
    assertFalse(TransitEngine.isRestorableActiveTrip(startedAtMs = now - 7L * 60L * 60_000L, nowMs = now))
    // Invalid / future timestamp -> rejected
    assertFalse(TransitEngine.isRestorableActiveTrip(startedAtMs = 0L, nowMs = now))
    assertFalse(TransitEngine.isRestorableActiveTrip(startedAtMs = now + 10_000L, nowMs = now))
  }

  @Test
  fun `applyUndergroundTick preserves alertedApproachingLegIndex so approaching vibration alert does not repeat`() {
    val tubeLeg = JourneyLegModel(
      id = "tube-0",
      mode = TransportMode.TUBE,
      lineId = "bakerloo",
      lineLabel = "Bakerloo",
      colorHex = 0xFFB26300,
      fromName = "Waterloo",
      toName = "Oxford Circus",
      departTime = "20:00",
      arriveTime = "20:08",
      durationMinutes = 8,
      path = listOf(
        GeoPoint(51.5036, -0.1133),
        GeoPoint(51.5074, -0.1223),
        GeoPoint(51.5154, -0.1419)
      ),
      intermediateStops = listOf(
        StopNode(id = "940GZZLUEMB", name = "Embankment", point = GeoPoint(51.5074, -0.1223))
      ),
      boardHealth = StopHealth.CLEAR,
      alightHealth = StopHealth.CLEAR
    )
    val journey = JourneyModel(
      id = "j-tube",
      origin = PlaceItem(id = "HUBWLO", name = "Waterloo", point = GeoPoint(51.5036, -0.1133)),
      destination = PlaceItem(id = "940GZZLUOXC", name = "Oxford Circus", point = GeoPoint(51.5154, -0.1419)),
      departTime = "20:00",
      arriveTime = "20:08",
      durationMinutes = 8,
      walkMinutes = 0,
      walkMetres = 0,
      changes = 0,
      legs = listOf(tubeLeg),
      tag = "Fastest"
    )
    val boardedAt = 1_766_600_000_000L
    val trip = ActiveTripState(
      journey = journey,
      legIndex = 0,
      phase = TripPhase.ON_BOARD,
      startedAtMs = boardedAt,
      legBoardedAtMs = boardedAt,
      alertedApproachingLegIndex = 0,
      positionSource = PositionSource.ESTIMATED_UNDERGROUND
    )

    val ticked = Navigation3DEngine.applyUndergroundTick(trip, boardedAt + 240_000L)
    assertEquals(0, ticked.alertedApproachingLegIndex)
  }
}
