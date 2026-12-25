package uk.wayline.app.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs

class Navigation3DEngineTest {

  private fun sampleTubeLeg(
    path: List<GeoPoint> = listOf(
      GeoPoint(51.4965, -0.1447),
      GeoPoint(51.5067, -0.1428),
      GeoPoint(51.5152, -0.1419),
      GeoPoint(51.5246, -0.1381),
      GeoPoint(51.5308, -0.1238),
    ),
    stops: List<StopNode> = listOf(
      StopNode("940GZZLUOXC", "Oxford Circus", point = GeoPoint(51.5152, -0.1419)),
      StopNode("940GZZLUWRR", "Warren Street", point = GeoPoint(51.5246, -0.1381)),
    ),
    mode: TransportMode = TransportMode.TUBE,
    colorHex: Long = 0xFF0098D8,
  ): JourneyLegModel {
    return JourneyLegModel(
      id = "leg-1",
      mode = mode,
      lineId = if (mode == TransportMode.BUS) "25" else "victoria",
      lineLabel = if (mode == TransportMode.BUS) "25" else "Victoria",
      colorHex = colorHex,
      fromName = "Victoria",
      toName = "King's Cross",
      fromStopId = "940GZZLUVIC",
      toStopId = "940GZZLUKSX",
      departTime = "2026-12-24T09:00:00Z",
      arriveTime = "2026-12-24T09:10:00Z",
      durationMinutes = 10,
      path = path,
      intermediateStops = stops,
    )
  }

  @Test
  fun handlesEmptyOrSinglePointPolylinesSafely() {
    assertNull(Navigation3DEngine.samplePolylineAtDistance(emptyList(), 10.0))
    assertNull(Navigation3DEngine.samplePolylineAtDistance(listOf(GeoPoint(51.51, -0.12)), 10.0))
    assertNull(Navigation3DEngine.samplePolylineByFraction(emptyList(), 0.5f))
  }

  @Test
  fun takesShortestAngularPathAcrossNorthWraparoundAndRespectsDeadzone() {
    assertEquals(357.0, Navigation3DEngine.dampBearingDeg(355.0, 5.0, 0.2, 4.0), 0.1)
    assertEquals(3.0, Navigation3DEngine.dampBearingDeg(5.0, 355.0, 0.2, 4.0), 0.1)
    assertEquals(120.0, Navigation3DEngine.dampBearingDeg(120.0, 123.0, 0.2, 4.0), 0.01)
    assertEquals(275.0, Navigation3DEngine.dampBearingDeg(null, 275.0, 0.2, 4.0), 0.01)
  }

  @Test
  fun builds3CarArticulatedTrainBendingAroundCurveAndClampsShortPolylines() {
    val lCurve = listOf(
      GeoPoint(51.51, -0.13),
      GeoPoint(51.51, -0.12913),
      GeoPoint(51.51054, -0.12913),
    )
    val leg = sampleTubeLeg(path = lCurve)
    val sampled = Navigation3DEngine.samplePolylineAtDistance(lCurve, 80.0)!!
    val pose = ActiveVehiclePose(
      point = sampled.point,
      bearingDeg = sampled.bearingDeg,
      fraction = sampled.fraction,
      distanceFromStartM = sampled.distanceFromStartM,
      totalLengthM = sampled.totalLengthM,
      source = PositionSource.ESTIMATED_UNDERGROUND,
      nextStopIndex = 0,
      nextStopName = "Oxford Circus",
      remainingStops = 2,
    )

    val scene = Navigation3DEngine.buildExtrusionScene(leg, pose, TripPhase.ON_BOARD, is3D = true)
    val bodies = scene.vehicles.filter { it.part == "train-body" }
    assertEquals(3, bodies.size)
    assertTrue(abs((bodies[0].bearingDeg ?: 0.0) - (bodies[2].bearingDeg ?: 0.0)) > 45.0)
    scene.vehicles.forEach { box ->
      box.ring.forEach { pt ->
        assertTrue(pt.lat.isFinite() && pt.lon.isFinite())
      }
    }

    // Short 25m polyline stays finite without NaN
    val shortLine = listOf(GeoPoint(51.51, -0.13), GeoPoint(51.51, -0.12964))
    val shortSample = Navigation3DEngine.samplePolylineByFraction(shortLine, 0.5f)!!
    val shortScene = Navigation3DEngine.buildExtrusionScene(
      leg = sampleTubeLeg(path = shortLine),
      pose = pose.copy(
        point = shortSample.point,
        bearingDeg = shortSample.bearingDeg,
        distanceFromStartM = shortSample.distanceFromStartM,
        totalLengthM = shortSample.totalLengthM,
        fraction = shortSample.fraction,
      ),
      phase = TripPhase.ON_BOARD,
      is3D = true,
    )
    assertTrue(shortScene.vehicles.isNotEmpty())
  }

  @Test
  fun buildsMultiDeckLondonDoubleDeckerBusWithShadow() {
    val busLeg = sampleTubeLeg(mode = TransportMode.BUS, colorHex = 0xFFE1251B)
    val sampled = Navigation3DEngine.samplePolylineByFraction(busLeg.path, 0.4f)!!
    val pose = ActiveVehiclePose(
      point = sampled.point,
      bearingDeg = sampled.bearingDeg,
      fraction = sampled.fraction,
      distanceFromStartM = sampled.distanceFromStartM,
      totalLengthM = sampled.totalLengthM,
      source = PositionSource.GPS,
      nextStopIndex = 0,
      nextStopName = "Stop B",
      remainingStops = 2,
    )
    val scene = Navigation3DEngine.buildExtrusionScene(busLeg, pose, TripPhase.ON_BOARD, is3D = true)
    assertEquals(1, scene.shadows.size)
    assertTrue(scene.vehicles.size >= 6)
    assertEquals(4.7f, scene.vehicles.maxOf { it.heightM }, 0.02f)
    assertTrue(scene.vehicles.any { it.colorHex == "#DC241F" })
    assertTrue(scene.vehicles.any { it.colorHex == "#E1251B" })
  }

  @Test
  fun enforcesUnified60DegreeRearTopChaseViewAcrossAllOnBoardTransitModesAndZeroIn2D() {
    val pose = ActiveVehiclePose(
      point = GeoPoint(51.5152, -0.1419),
      bearingDeg = 45.0,
      fraction = 0.4f,
      distanceFromStartM = 1200.0,
      totalLengthM = 3000.0,
      source = PositionSource.GPS,
      nextStopIndex = 0,
      nextStopName = "Oxford Circus",
      remainingStops = 2,
    )

    val walk = Navigation3DEngine.computeChaseCamera(pose, TransportMode.WALK, TripPhase.WALKING, true, 45.0, null, false)
    assertEquals(58.0, walk.tilt, 0.01)
    assertEquals(17.4, walk.zoom, 0.01)
    assertEquals(24.0, walk.leadMetres, 0.01)

    val transitModes = listOf(
      TransportMode.BUS,
      TransportMode.TUBE,
      TransportMode.ELIZABETH,
      TransportMode.OVERGROUND,
      TransportMode.DLR,
      TransportMode.TRAM,
      TransportMode.RAIL,
    )
    transitModes.forEach { mode ->
      val cam = Navigation3DEngine.computeChaseCamera(pose, mode, TripPhase.ON_BOARD, true, null, null, false)
      assertEquals("Tilt for $mode", 60.0, cam.tilt, 0.01)
      assertEquals("Zoom for $mode", 16.6, cam.zoom, 0.01)
      assertEquals("Lead for $mode", 52.0, cam.leadMetres, 0.01)
      assertEquals("Bearing for $mode", 45.0, cam.bearing, 0.01)
    }

    val wait = Navigation3DEngine.computeChaseCamera(pose, TransportMode.BUS, TripPhase.AT_STOP, true, null, null, false)
    assertEquals(54.0, wait.tilt, 0.01)
    assertEquals(16.8, wait.zoom, 0.01)

    val flat = Navigation3DEngine.computeChaseCamera(pose, TransportMode.BUS, TripPhase.ON_BOARD, false, null, null, false)
    assertEquals(0.0, flat.tilt, 0.01)
    assertEquals(0.0, flat.bearing, 0.01)
    assertEquals(0.0, flat.leadMetres, 0.01)

    // Auto-engage helper fires strictly when entering ON_BOARD on any bus or train
    assertTrue(Navigation3DEngine.shouldAutoEngageOnBoardChaseView(TripPhase.AT_STOP, TripPhase.ON_BOARD, TransportMode.BUS))
    assertTrue(Navigation3DEngine.shouldAutoEngageOnBoardChaseView(TripPhase.AT_STOP, TripPhase.ON_BOARD, TransportMode.TUBE))
    assertTrue(Navigation3DEngine.shouldAutoEngageOnBoardChaseView(TripPhase.WALKING, TripPhase.ON_BOARD, TransportMode.ELIZABETH))
    assertFalse(Navigation3DEngine.shouldAutoEngageOnBoardChaseView(TripPhase.ON_BOARD, TripPhase.ON_BOARD, TransportMode.TUBE))
    assertFalse(Navigation3DEngine.shouldAutoEngageOnBoardChaseView(TripPhase.WALKING, TripPhase.WALKING, TransportMode.WALK))
  }

  @Test
  fun enforcesHonestUndergroundGpsFallbackClampingAndTapToSync() {
    val leg = sampleTubeLeg()
    val boardedAt = 1_700_000_000_000L
    val journey = JourneyModel(
      id = "j-vic",
      origin = PlaceItem("940GZZLUVIC", "Victoria", point = GeoPoint(51.4965, -0.1447)),
      destination = PlaceItem("940GZZLUKSX", "King's Cross", point = GeoPoint(51.5308, -0.1238)),
      departTime = "2026-12-24T09:00:00Z",
      arriveTime = "2026-12-24T09:10:00Z",
      durationMinutes = 10,
      walkMinutes = 0,
      walkMetres = 0,
      changes = 0,
      legs = listOf(leg),
      tag = "Fastest",
    )
    val baseTrip = ActiveTripState(
      journey = journey,
      legIndex = 0,
      phase = TripPhase.ON_BOARD,
      startedAtMs = boardedAt,
      legBoardedAtMs = boardedAt,
    )

    // Accurate, fresh, on-corridor GPS -> GPS
    val gpsPose = Navigation3DEngine.resolveActiveVehiclePose(
      leg = leg,
      trip = baseTrip.copy(liveGps = GeoPoint(51.5152, -0.1419), gpsAccuracyMetres = 12, lastGpsAtMs = boardedAt + 60_000L),
      nowMs = boardedAt + 65_000L,
    )!!
    assertEquals(PositionSource.GPS, gpsPose.source)

    // Stale (>20s) or inaccurate (>45m) or far off-corridor (>180m) -> ESTIMATED_UNDERGROUND
    val stale = Navigation3DEngine.resolveActiveVehiclePose(
      leg = leg,
      trip = baseTrip.copy(liveGps = GeoPoint(51.5152, -0.1419), gpsAccuracyMetres = 12, lastGpsAtMs = boardedAt),
      nowMs = boardedAt + 35_000L,
    )!!
    assertEquals(PositionSource.ESTIMATED_UNDERGROUND, stale.source)

    val noisy = Navigation3DEngine.resolveActiveVehiclePose(
      leg = leg,
      trip = baseTrip.copy(liveGps = GeoPoint(51.5152, -0.1419), gpsAccuracyMetres = 70, lastGpsAtMs = boardedAt + 60_000L),
      nowMs = boardedAt + 65_000L,
    )!!
    assertEquals(PositionSource.ESTIMATED_UNDERGROUND, noisy.source)

    // Overtime clamped strictly to 0.96 (never auto-alights)
    val tickedOvertime = Navigation3DEngine.applyUndergroundTick(baseTrip, boardedAt + 60 * 60_000L)
    assertEquals(PositionSource.ESTIMATED_UNDERGROUND, tickedOvertime.positionSource)
    assertEquals(0.96f, tickedOvertime.legProgressFraction, 0.001f)
    assertEquals(TripPhase.ON_BOARD, tickedOvertime.phase)
    assertTrue(tickedOvertime.travelledLegPath.size >= 2)
    assertTrue(tickedOvertime.remainingLegPath.size >= 2)

    // Tap-to-sync on Warren Street (index 1) re-anchors progress cleanly
    val synced = Navigation3DEngine.applyManualStopSync(baseTrip, 1, boardedAt + 120_000L)
    assertEquals(1, synced.confirmedStopIndex)
    assertEquals(TripPhase.ON_BOARD, synced.phase)
    assertEquals(Navigation3DEngine.projectStopFractionOnLeg(leg, 1), synced.legProgressFraction, 0.02f)
  }

  @Test
  fun enforcesXRayTriggerMatrixAndLocatedOnlyStationPortals() {
    assertTrue(Navigation3DEngine.shouldUseXRayMode(true, TripPhase.ON_BOARD, TransportMode.TUBE, PositionSource.GPS))
    assertTrue(Navigation3DEngine.shouldUseXRayMode(true, TripPhase.ON_BOARD, TransportMode.ELIZABETH, PositionSource.GPS))
    assertFalse(Navigation3DEngine.shouldUseXRayMode(true, TripPhase.ON_BOARD, TransportMode.OVERGROUND, PositionSource.GPS))
    assertTrue(Navigation3DEngine.shouldUseXRayMode(true, TripPhase.ON_BOARD, TransportMode.OVERGROUND, PositionSource.ESTIMATED_UNDERGROUND))
    assertFalse(Navigation3DEngine.shouldUseXRayMode(true, TripPhase.AT_STOP, TransportMode.TUBE, PositionSource.ESTIMATED_UNDERGROUND))
    assertFalse(Navigation3DEngine.shouldUseXRayMode(false, TripPhase.ON_BOARD, TransportMode.TUBE, PositionSource.ESTIMATED_UNDERGROUND))

    val legWithMissingCoord = sampleTubeLeg(
      stops = listOf(
        StopNode("940GZZLUOXC", "Oxford Circus", point = GeoPoint(51.5152, -0.1419)),
        StopNode("940GZZLUWRR", "Warren Street", point = null),
      ),
    )
    val sampled = Navigation3DEngine.samplePolylineByFraction(legWithMissingCoord.path, 0.2f)!!
    val pose = ActiveVehiclePose(
      point = sampled.point,
      bearingDeg = sampled.bearingDeg,
      fraction = sampled.fraction,
      distanceFromStartM = sampled.distanceFromStartM,
      totalLengthM = sampled.totalLengthM,
      source = PositionSource.ESTIMATED_UNDERGROUND,
      nextStopIndex = 0,
      nextStopName = "Oxford Circus",
      remainingStops = 3,
    )
    val scene = Navigation3DEngine.buildExtrusionScene(legWithMissingCoord, pose, TripPhase.ON_BOARD, true)
    val pillars = scene.stations.filter { it.part == "station-pillar" }
    assertEquals(3, pillars.size) // boarding + Oxford Circus + alighting (Warren Street skipped!)
    assertNotNull(pillars.firstOrNull { it.role == "alighting" && it.colorHex == "#16A34A" })
  }

  @Test
  fun repro1And7_tapToSyncStaysAnchoredUnderFreshGpsAndHandlesOffCorridorAndBackwardSync() {
    val leg = sampleTubeLeg()
    val now = 1_700_000_120_000L
    val journey = JourneyModel(
      id = "j-sync-fresh",
      origin = PlaceItem("940GZZLUVIC", "Victoria", point = GeoPoint(51.4965, -0.1447)),
      destination = PlaceItem("940GZZLUKSX", "King's Cross", point = GeoPoint(51.5308, -0.1238)),
      departTime = "2026-12-24T09:00:00Z",
      arriveTime = "2026-12-24T09:10:00Z",
      durationMinutes = 10,
      walkMinutes = 0,
      walkMetres = 0,
      changes = 0,
      legs = listOf(leg),
      tag = "Fastest",
    )
    val baseTrip = ActiveTripState(
      journey = journey,
      legIndex = 0,
      phase = TripPhase.ON_BOARD,
      startedAtMs = now - 60_000L,
      legBoardedAtMs = now - 60_000L,
      liveGps = GeoPoint(51.4965, -0.1447),
      gpsAccuracyMetres = 10,
      lastGpsAtMs = now - 4_000L,
      positionSource = PositionSource.GPS,
    )

    // Off-corridor (>180m) accurate fresh GPS must stay ESTIMATED_UNDERGROUND
    val offCorridor = Navigation3DEngine.resolveActiveVehiclePose(
      leg = leg,
      trip = baseTrip.copy(liveGps = GeoPoint(51.5152, -0.1350), lastGpsAtMs = now - 2_000L),
      nowMs = now,
    )!!
    assertEquals(PositionSource.ESTIMATED_UNDERGROUND, offCorridor.source)

    // Tap-to-sync on Warren Street (index 1) while 4s-old Victoria GPS exists
    val stop1Frac = Navigation3DEngine.projectStopFractionOnLeg(leg, 1)
    val synced = Navigation3DEngine.applyManualStopSync(baseTrip, 1, now)
    val ticked = Navigation3DEngine.applyUndergroundTick(synced, now + 1_000L)
    assertEquals(PositionSource.ESTIMATED_UNDERGROUND, ticked.positionSource)
    assertEquals(1, ticked.confirmedStopIndex)
    assertTrue(ticked.legProgressFraction >= stop1Frac - 0.01f)

    // Backward out-of-order sync (1 -> 0) re-anchors cleanly
    val stop0Frac = Navigation3DEngine.projectStopFractionOnLeg(leg, 0)
    val backSynced = Navigation3DEngine.applyManualStopSync(ticked, 0, now + 2_000L)
    assertEquals(0, backSynced.confirmedStopIndex)
    assertEquals(stop0Frac, backSynced.legProgressFraction, 0.02f)
  }

  @Test
  fun repro2_gpsAutoBoardingStampsLegBoardedAtAndLegAdvanceClearsAnchors() {
    val tubeLeg = sampleTubeLeg()
    val walkLeg = JourneyLegModel(
      id = "walk-2",
      mode = TransportMode.WALK,
      lineId = "",
      lineLabel = "Walk",
      colorHex = 0xFF0EA5E9,
      fromName = "King's Cross",
      toName = "Granary Square",
      departTime = "2026-12-24T09:10:00Z",
      arriveTime = "2026-12-24T09:15:00Z",
      durationMinutes = 5,
      path = listOf(GeoPoint(51.5308, -0.1238), GeoPoint(51.5355, -0.1255)),
    )
    val journey = JourneyModel(
      id = "j-auto",
      origin = PlaceItem("940GZZLUVIC", "Victoria", point = GeoPoint(51.4965, -0.1447)),
      destination = PlaceItem("granary", "Granary Square", point = GeoPoint(51.5355, -0.1255)),
      departTime = "2026-12-24T09:00:00Z",
      arriveTime = "2026-12-24T09:15:00Z",
      durationMinutes = 15,
      walkMinutes = 5,
      walkMetres = 550,
      changes = 0,
      legs = listOf(tubeLeg, walkLeg),
      tag = "Fastest",
    )

    val waitTrip = ActiveTripState(
      journey = journey,
      legIndex = 0,
      phase = TripPhase.AT_STOP,
      startedAtMs = 1_700_000_000_000L,
    )
    val boarded = TransitEngine.evaluateLiveGpsUpdate(waitTrip, GeoPoint(51.5005, -0.1439), 12f, 6f)
    assertEquals(TripPhase.ON_BOARD, boarded.updatedTrip.phase)
    assertNotNull(boarded.updatedTrip.legBoardedAtMs)

    // Advancing off Tube leg at King's Cross clears underground anchor fields
    val anchoredTrip = boarded.updatedTrip.copy(
      confirmedStopIndex = 1,
      confirmedStopAtMs = 1_700_000_500_000L,
      positionSource = PositionSource.ESTIMATED_UNDERGROUND,
    )
    val alighted = TransitEngine.evaluateLiveGpsUpdate(anchoredTrip, GeoPoint(51.5308, -0.1238), 10f, 1.5f)
    assertEquals(1, alighted.updatedTrip.legIndex)
    assertNull(alighted.updatedTrip.confirmedStopIndex)
    assertNull(alighted.updatedTrip.legBoardedAtMs)
    assertEquals(PositionSource.GPS, alighted.updatedTrip.positionSource)
  }

  @Test
  fun repro5_bearingAwareViewportPadShiftWorksNorthEastAndSouth() {
    val origin = GeoPoint(51.5152, -0.1419)
    // Bottom dock taller than top HUD -> camera center must shift BACKWARD along -bearing
    val northCam = Navigation3DEngine.shiftTargetForViewportPads(origin, 16.5, 0.0, 120, 560, 2340)
    assertTrue(northCam.lat < origin.lat) // shifted South when facing North

    val southCam = Navigation3DEngine.shiftTargetForViewportPads(origin, 16.5, 180.0, 120, 560, 2340)
    assertTrue(southCam.lat > origin.lat) // shifted North when facing South!

    val eastCam = Navigation3DEngine.shiftTargetForViewportPads(origin, 16.5, 90.0, 120, 560, 2340)
    assertTrue(eastCam.lon < origin.lon) // shifted West when facing East!
  }
}
