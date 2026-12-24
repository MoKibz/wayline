package uk.wayline.app

import android.app.Service
import java.util.Locale
import kotlinx.serialization.json.jsonPrimitive
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import uk.wayline.app.data.TflRepository
import uk.wayline.app.domain.ActiveTripState
import uk.wayline.app.domain.GeoPoint
import uk.wayline.app.domain.JourneyLegModel
import uk.wayline.app.domain.JourneyModel
import uk.wayline.app.domain.PlaceItem
import uk.wayline.app.domain.StopHealth
import uk.wayline.app.domain.TransitEngine
import uk.wayline.app.domain.TransportMode
import uk.wayline.app.domain.TripPhase
import uk.wayline.app.service.WaylineTripService

class P3ACriticalFixesTest {

  private lateinit var originalLocale: Locale

  @Before
  fun saveLocale() {
    originalLocale = Locale.getDefault()
  }

  @After
  fun restoreLocale() {
    Locale.setDefault(originalLocale)
  }

  @Test
  fun `TransitEngine resolveMidTransitOrigin formats GPS coordinates with ASCII dot under European locales`() {
    Locale.setDefault(Locale.FRANCE)

    val walkLeg = JourneyLegModel(
      id = "walk-0",
      mode = TransportMode.WALK,
      lineId = "walking",
      lineLabel = "Walk",
      colorHex = 0xFF0EA5E9,
      fromName = "Waterloo",
      toName = "Oxford Circus",
      departTime = "20:00",
      arriveTime = "20:08",
      durationMinutes = 8,
      distanceMetres = 620,
      path = listOf(GeoPoint(51.5032, -0.1123), GeoPoint(51.5154, -0.1419)),
      boardHealth = StopHealth.CLEAR,
      alightHealth = StopHealth.CLEAR
    )
    val journey = JourneyModel(
      id = "j-1",
      origin = PlaceItem(id = "HUBWLO", name = "Waterloo", point = GeoPoint(51.5032, -0.1123)),
      destination = PlaceItem(id = "HUBOXC", name = "Oxford Circus", point = GeoPoint(51.5154, -0.1419)),
      departTime = "20:00",
      arriveTime = "20:08",
      durationMinutes = 8,
      walkMinutes = 8,
      walkMetres = 620,
      changes = 0,
      legs = listOf(walkLeg),
      tag = "Fastest"
    )
    val trip = ActiveTripState(
      journey = journey,
      legIndex = 0,
      phase = TripPhase.WALKING,
      startedAtMs = 1_000L,
      liveGps = GeoPoint(51.5136, -0.1365)
    )

    val replanOrigin = TransitEngine.resolveMidTransitOrigin(trip)
    assertEquals("51.513600,-0.136500", replanOrigin.id)
  }

  @Test
  fun `TransitEngine formatDistance and formatTimeHHmm stay ASCII under German and Arabic locales`() {
    Locale.setDefault(Locale.GERMANY)
    assertEquals("1.3 km", TransitEngine.formatDistance(1250))

    Locale.setDefault(Locale("ar", "EG"))
    assertEquals("09:05", TransitEngine.formatTimeHHmm(9, 5))
    assertEquals("51.51360", TransitEngine.formatCoord5(51.5136))
    assertEquals("£1.85", TransitEngine.formatPoundsFromPence(185))
  }

  @Test
  fun `TflRepository nearby path and GPS gateway JSON stay locale-safe under French locale`() {
    Locale.setDefault(Locale.FRANCE)
    val repo = TflRepository(baseUrl = "https://wayline-wayline-vercel.vercel.app")

    assertEquals(
      "api/stops/nearby?lat=51.51360&lon=-0.13650&radius=450",
      repo.buildNearbyStopsPath(51.5136, -0.1365, 450)
    )

    val gpsPlace = PlaceItem(
      id = "gps",
      name = "Current location",
      point = GeoPoint(51.5032, -0.1123),
      isGps = true
    )
    val jsonObj = repo.placeToGatewayJson(gpsPlace)
    assertEquals("51.503200,-0.112300", jsonObj["id"]?.jsonPrimitive?.content)
  }

  @Test
  fun `GPS tick never auto-plans while user is typing draft search text, only for confirmed quick-slot destinations`() {
    // Mid-typing draft ("Ox"): confirmedDestinationName is null -> NEVER auto-plan
    assertFalse(
      TransitEngine.shouldAutoPlanSearchOnGps(
        surfaceIsSearch = true,
        confirmedDestinationName = null,
        destinationText = "Ox",
        hasOrigin = true,
        isPlanning = false,
        hasPendingSaveSlot = false,
        hasSuggestionsOrDisambig = false,
        isOnline = true
      )
    )

    // User edited text after selecting a place -> mismatch -> NEVER auto-plan
    assertFalse(
      TransitEngine.shouldAutoPlanSearchOnGps(
        surfaceIsSearch = true,
        confirmedDestinationName = "Oxford Circus",
        destinationText = "Oxford Street",
        hasOrigin = true,
        isPlanning = false,
        hasPendingSaveSlot = false,
        hasSuggestionsOrDisambig = false,
        isOnline = true
      )
    )

    // Confirmed quick-slot destination waiting for first GPS fix -> allowed
    assertTrue(
      TransitEngine.shouldAutoPlanSearchOnGps(
        surfaceIsSearch = true,
        confirmedDestinationName = "South Kensington",
        destinationText = "South Kensington",
        hasOrigin = true,
        isPlanning = false,
        hasPendingSaveSlot = false,
        hasSuggestionsOrDisambig = false,
        isOnline = true
      )
    )
  }

  @Test
  fun `offline map style reloads automatically when connectivity returns`() {
    // Launched offline and style failed -> still offline -> do not reload yet
    assertFalse(
      TransitEngine.shouldReloadMapStyle(
        styleReady = false,
        styleLoadFailed = true,
        appliedDark = true,
        isDark = true,
        isOnline = false
      )
    )
    // Connectivity returns -> must reload map style
    assertTrue(
      TransitEngine.shouldReloadMapStyle(
        styleReady = false,
        styleLoadFailed = true,
        appliedDark = true,
        isDark = true,
        isOnline = true
      )
    )
    // Already ready and same theme -> no unnecessary reload
    assertFalse(
      TransitEngine.shouldReloadMapStyle(
        styleReady = true,
        styleLoadFailed = false,
        appliedDark = true,
        isDark = true,
        isOnline = true
      )
    )
  }

  @Test
  fun `WaylineTripService uses START_NOT_STICKY to avoid Android 12+ background FGS restart crashes`() {
    assertEquals(Service.START_NOT_STICKY, WaylineTripService.SERVICE_START_POLICY)
  }
}
