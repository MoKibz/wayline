package uk.wayline.app.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TransitEngineTest {

  private val stratford = PlaceItem(id = "HUBSRA", name = "Stratford", point = GeoPoint(51.5416, -0.0034))
  private val londonBridge = PlaceItem(id = "HUBLBG", name = "London Bridge", point = GeoPoint(51.5054, -0.0865))

  @Test
  fun `maps internal modes to verified TfL planner parameters`() {
    assertEquals("bus", TransportMode.BUS.tflParam)
    assertEquals("national-rail", TransportMode.RAIL.tflParam)
    assertEquals(TransportMode.ELIZABETH, TransitEngine.fromTflMode("train", "elizabeth"))
    assertEquals(TransportMode.BUS, TransitEngine.fromTflMode("replacement-bus"))
  }

  @Test
  fun `parses TfL lat-lon lineString into GeoPoints`() {
    val pts = TransitEngine.parseTflLineString(
      "[[51.5308,-0.1238],[51.5054,-0.0865]]",
      emptyList()
    )
    assertEquals(2, pts.size)
    assertEquals(51.5308, pts[0].lat, 0.0001)
    assertEquals(-0.1238, pts[0].lon, 0.0001)
  }

  @Test
  fun `differentiates non-stopping pass-through and step-free lift failures`() {
    val passThrough = TransitEngine.classifyDisruption(
      rawText = "Northern line trains are not stopping at Angel station.",
      mode = TransportMode.TUBE,
      role = TransitEngine.StopRole.PASSTHROUGH,
      stepFreeRequired = false
    )
    val boarding = TransitEngine.classifyDisruption(
      rawText = "Northern line trains are not stopping at Angel station.",
      mode = TransportMode.TUBE,
      role = TransitEngine.StopRole.BOARDING,
      stepFreeRequired = false
    )
    assertFalse(passThrough.blocksLeg)
    assertTrue(boarding.blocksLeg)

    val liftStandard = TransitEngine.classifyDisruption(
      rawText = "No step-free access due to lift out of order.",
      mode = TransportMode.TUBE,
      role = TransitEngine.StopRole.BOARDING,
      stepFreeRequired = false
    )
    val liftStepFree = TransitEngine.classifyDisruption(
      rawText = "No step-free access due to lift out of order.",
      mode = TransportMode.TUBE,
      role = TransitEngine.StopRole.BOARDING,
      stepFreeRequired = true
    )
    assertFalse(liftStandard.blocksLeg)
    assertTrue(liftStepFree.blocksLeg)
  }

  @Test
  fun `verifies adjacent open replacement bus stop along route sequence`() {
    val seq = listOf(
      StopNode(id = "490000226A", name = "Stratford Bus Station", stopLetter = "A", point = GeoPoint(51.5416, -0.0034)),
      StopNode(id = "490000226C", name = "Stratford High St", stopLetter = "C", point = GeoPoint(51.5398, -0.0018))
    )
    val rep = TransitEngine.findVerifiedReplacementStop(
      closedStopId = "490000226A",
      closedPoint = GeoPoint(51.5416, -0.0034),
      lineName = "25",
      sequence = seq,
      closedIds = setOf("490000226A")
    )
    assertNotNull(rep)
    assertEquals("C", rep?.stopLetter)
    assertEquals("490000226C", rep?.stopId)
  }

  @Test
  fun `enforces Bus-Only filter and disqualifies blocked closures`() {
    val tubeRoute = JourneyModel(
      id = "tube-1",
      origin = stratford,
      destination = londonBridge,
      departTime = "2026-12-18T13:00:00",
      arriveTime = "2026-12-18T13:18:00",
      durationMinutes = 18,
      walkMinutes = 2,
      walkMetres = 150,
      changes = 0,
      legs = listOf(
        JourneyLegModel(
          id = "jubilee",
          mode = TransportMode.TUBE,
          lineId = "jubilee",
          lineLabel = "Jubilee",
          colorHex = 0xFF868F98,
          fromName = "Stratford",
          toName = "London Bridge",
          departTime = "2026-12-18T13:00:00",
          arriveTime = "2026-12-18T13:18:00",
          durationMinutes = 18
        )
      ),
      tag = ""
    )

    val closedBusRoute = tubeRoute.copy(
      id = "bus-closed",
      durationMinutes = 30,
      isBlocked = true,
      legs = listOf(
        tubeRoute.legs.first().copy(mode = TransportMode.BUS, lineId = "25", lineLabel = "25", isBlocked = true)
      )
    )

    val openBusRoute = tubeRoute.copy(
      id = "bus-open",
      durationMinutes = 34,
      isBlocked = false,
      legs = listOf(
        tubeRoute.legs.first().copy(mode = TransportMode.BUS, lineId = "86", lineLabel = "86", isBlocked = false)
      )
    )

    val (busWinner, busAlts) = TransitEngine.scoreAndRankJourneys(
      listOf(tubeRoute, closedBusRoute, openBusRoute),
      RouteFilter.BUS_ONLY
    )
    assertNotNull(busWinner)
    assertEquals("bus-open", busWinner?.id)
    assertEquals("Avoids closure", busWinner?.tag)
    assertTrue(busAlts.isEmpty())

    // If all matching routes are blocked, returns null rather than a broken route
    val (noneWinner, _) = TransitEngine.scoreAndRankJourneys(listOf(closedBusRoute), RouteFilter.BUS_ONLY)
    assertNull(noneWinner)
  }

  @Test
  fun `mid-transit rerouting picks next practical open upcoming stop`() {
    val leg = JourneyLegModel(
      id = "bus-25",
      mode = TransportMode.BUS,
      lineId = "25",
      lineLabel = "25",
      colorHex = 0xFFE1251B,
      fromName = "Stratford",
      toName = "Ilford",
      toStopId = "490008465L",
      departTime = "2026-12-18T13:00:00",
      arriveTime = "2026-12-18T13:25:00",
      durationMinutes = 25,
      intermediateStops = listOf(
        StopNode(id = "STOP_CLOSED", name = "Closed Mid Stop", health = StopHealth.CLOSED),
        StopNode(id = "STOP_OPEN_NEXT", name = "Maryland", stopLetter = "M", health = StopHealth.CLEAR)
      )
    )
    val journey = JourneyModel(
      id = "j1",
      origin = stratford,
      destination = londonBridge,
      departTime = "2026-12-18T13:00:00",
      arriveTime = "2026-12-18T13:25:00",
      durationMinutes = 25,
      walkMinutes = 0,
      walkMetres = 0,
      changes = 0,
      legs = listOf(leg),
      tag = "Direct"
    )
    val trip = ActiveTripState(journey = journey, legIndex = 0, phase = TripPhase.ON_BOARD)
    val origin = TransitEngine.resolveMidTransitOrigin(trip)
    assertEquals("STOP_OPEN_NEXT", origin.id)
    assertEquals("Maryland", origin.name)
  }

  @Test
  fun `live GPS updates split route geometry, auto-advance stages, and flag persistent off-route deviations`() {
    val walkLeg = JourneyLegModel(
      id = "walk-1",
      mode = TransportMode.WALK,
      lineId = "",
      lineLabel = "Walk",
      colorHex = 0xFF8E95A2,
      fromName = "Current location",
      toName = "King's Cross Stop R",
      departTime = "2026-12-18T14:00:00",
      arriveTime = "2026-12-18T14:04:00",
      durationMinutes = 4,
      distanceMetres = 260,
      path = listOf(GeoPoint(51.5320, -0.1238), GeoPoint(51.5305, -0.1238))
    )
    val busLeg = JourneyLegModel(
      id = "bus-390",
      mode = TransportMode.BUS,
      lineId = "390",
      lineLabel = "390",
      colorHex = 0xFFE1251B,
      fromName = "King's Cross Stop R",
      toName = "Oxford Circus",
      fromStopId = "490000129R",
      toStopId = "490000173OP",
      fromStopLetter = "R",
      toStopLetter = "OP",
      departTime = "2026-12-18T14:04:00",
      arriveTime = "2026-12-18T14:24:00",
      durationMinutes = 20,
      path = listOf(
        GeoPoint(51.5305, -0.1238),
        GeoPoint(51.5240, -0.1330),
        GeoPoint(51.5152, -0.1415)
      ),
      intermediateStops = listOf(
        StopNode(id = "MID1", name = "Euston Square", point = GeoPoint(51.5255, -0.1310)),
        StopNode(id = "MID2", name = "Goodge Street", point = GeoPoint(51.5205, -0.1345))
      )
    )
    val journey = JourneyModel(
      id = "j-live",
      origin = PlaceItem(id = "51.5320,-0.1238", name = "Current location", point = GeoPoint(51.5320, -0.1238), isGps = true),
      destination = PlaceItem(id = "940GZZLUOXC", name = "Oxford Circus", point = GeoPoint(51.5152, -0.1415)),
      departTime = "2026-12-18T14:00:00",
      arriveTime = "2026-12-18T14:24:00",
      durationMinutes = 24,
      walkMinutes = 4,
      walkMetres = 260,
      changes = 0,
      legs = listOf(walkLeg, busLeg),
      tag = "Direct bus"
    )

    var trip = ActiveTripState(journey = journey, legIndex = 0, phase = TripPhase.WALKING)

    // 1. Mid-walk GPS update splits leg into travelled & remaining
    val midWalk = TransitEngine.evaluateLiveGpsUpdate(trip, GeoPoint(51.5312, -0.1238))
    assertFalse(midWalk.phaseOrLegChanged)
    assertTrue((midWalk.updatedTrip.liveRemainingLegMetres ?: 999) in 60..120)
    trip = midWalk.updatedTrip

    // 2. Arriving within 55m of King's Cross Stop R auto-advances to AT_STOP on leg 1
    val atStop = TransitEngine.evaluateLiveGpsUpdate(trip, GeoPoint(51.5306, -0.1238))
    assertTrue(atStop.phaseOrLegChanged)
    assertEquals(1, atStop.updatedTrip.legIndex)
    assertEquals(TripPhase.AT_STOP, atStop.updatedTrip.phase)
    trip = atStop.updatedTrip

    // 3. Moving >95m along the bus 390 corridor auto-detects boarding (ON_BOARD)
    val onBoard = TransitEngine.evaluateLiveGpsUpdate(trip, GeoPoint(51.5240, -0.1330))
    assertTrue(onBoard.phaseOrLegChanged)
    assertEquals(TripPhase.ON_BOARD, onBoard.updatedTrip.phase)
    assertTrue(onBoard.updatedTrip.legProgressFraction > 0.35f)
    trip = onBoard.updatedTrip

    // 4. Two consecutive off-route readings (>340m from bus corridor) flag automatic rerouting
    val off1 = TransitEngine.evaluateLiveGpsUpdate(trip, GeoPoint(51.5240, -0.1450))
    assertFalse(off1.triggerOffRouteReplan)
    val off2 = TransitEngine.evaluateLiveGpsUpdate(off1.updatedTrip, GeoPoint(51.5242, -0.1460))
    assertTrue(off2.triggerOffRouteReplan)

    // 5. Reaching within 55m of Oxford Circus auto-completes the journey
    val done = TransitEngine.evaluateLiveGpsUpdate(trip, GeoPoint(51.5153, -0.1415))
    assertTrue(done.autoFinished)
    assertEquals(TripPhase.ARRIVED, done.updatedTrip.phase)
  }

  @Test
  fun `penalizes unverified stops over verified equal-duration routes and validates London bounds`() {
    val baseLeg = JourneyLegModel(
      id = "bus-1",
      mode = TransportMode.BUS,
      lineId = "25",
      lineLabel = "25",
      colorHex = 0xFFE1251B,
      fromName = "Stratford",
      toName = "Mile End",
      departTime = "2026-12-18T14:00:00",
      arriveTime = "2026-12-18T14:15:00",
      durationMinutes = 15
    )
    val unverified = JourneyModel(
      id = "j-unverified",
      origin = stratford,
      destination = londonBridge,
      departTime = "2026-12-18T14:00:00",
      arriveTime = "2026-12-18T14:15:00",
      durationMinutes = 15,
      walkMinutes = 2,
      walkMetres = 150,
      changes = 0,
      legs = listOf(baseLeg.copy(boardHealth = StopHealth.UNKNOWN)),
      tag = "",
      hasUnverifiedStops = true
    )
    val verified = unverified.copy(
      id = "j-verified",
      legs = listOf(baseLeg.copy(boardHealth = StopHealth.CLEAR)),
      hasUnverifiedStops = false
    )

    val (winner, _) = TransitEngine.scoreAndRankJourneys(listOf(unverified, verified), RouteFilter.FASTEST)
    assertEquals("j-verified", winner?.id)

    assertEquals("320 m", TransitEngine.formatDistance(320))
    assertEquals("1.4 km", TransitEngine.formatDistance(1420))
    assertTrue(TransitEngine.isInsideLondonNetwork(51.5308, -0.1238))
    assertFalse(TransitEngine.isInsideLondonNetwork(37.4220, -122.0841))
  }

  @Test
  fun `does not misclassify active severe delays mentioning normal service elsewhere as Open`() {
    val eval = TransitEngine.classifyDisruption(
      rawText = "Severe delays between Aldgate and Uxbridge due to signal failure. Good service on the rest of the line.",
      severityLabel = "Severe Delays",
      mode = TransportMode.TUBE,
      role = TransitEngine.StopRole.LINE,
      stepFreeRequired = false
    )
    assertEquals("Severe delays", eval.shortTag)
    assertTrue(eval.isMajor)
    assertFalse(eval.blocksLeg)
  }

  @Test
  fun `rejects noisy urban-canyon GPS fixes, advances walking turn steps, and fires approaching-stop alert`() {
    val walkLeg = JourneyLegModel(
      id = "walk-turns",
      mode = TransportMode.WALK,
      lineId = "",
      lineLabel = "Walk",
      colorHex = 0xFF8E95A2,
      fromName = "Start",
      toName = "Waterloo",
      departTime = "2026-12-23T10:00:00Z",
      arriveTime = "2026-12-23T10:06:00Z",
      durationMinutes = 6,
      distanceMetres = 420,
      path = listOf(
        GeoPoint(51.5045, -0.1128),
        GeoPoint(51.50396, -0.1141),
        GeoPoint(51.50232, -0.11633)
      ),
      walkSteps = listOf(
        WalkTurnStep(
          heading = "Turn left",
          streetName = "York Road",
          description = "Turn left onto York Road",
          turnDirection = WalkTurnDirection.LEFT,
          distanceMetres = 180,
          cumulativeDistanceMetres = 180,
          point = GeoPoint(51.50396, -0.1141)
        ),
        WalkTurnStep(
          heading = "Turn right",
          streetName = "Leake Street",
          description = "Turn right onto Leake Street",
          turnDirection = WalkTurnDirection.RIGHT,
          distanceMetres = 240,
          cumulativeDistanceMetres = 420,
          point = GeoPoint(51.50232, -0.11633)
        )
      )
    )
    val tubeLeg = JourneyLegModel(
      id = "tube-1",
      mode = TransportMode.TUBE,
      lineId = "bakerloo",
      lineLabel = "Bakerloo",
      colorHex = 0xFFB26300,
      fromName = "Waterloo",
      toName = "Oxford Circus",
      departTime = "2026-12-23T10:06:00Z",
      arriveTime = "2026-12-23T10:15:00Z",
      durationMinutes = 9,
      path = listOf(
        GeoPoint(51.5032, -0.1148),
        GeoPoint(51.5095, -0.1280),
        GeoPoint(51.5152, -0.1419)
      ),
      intermediateStops = listOf(
        StopNode(id = "EMB", name = "Embankment", point = GeoPoint(51.5073, -0.1223))
      )
    )
    val journey = JourneyModel(
      id = "j-p0",
      origin = stratford,
      destination = londonBridge,
      departTime = "2026-12-23T10:00:00Z",
      arriveTime = "2026-12-23T10:15:00Z",
      durationMinutes = 15,
      walkMinutes = 6,
      walkMetres = 420,
      changes = 0,
      legs = listOf(walkLeg, tubeLeg),
      tag = "Fastest",
      fare = JourneyFare(totalCostPence = 300, formattedCost = "£3.00", chargeLevel = "Off Peak")
    )

    // 1. Noisy 80m urban-canyon GPS reading far off route MUST NOT trigger off-route strike or arrival
    val walkTrip = ActiveTripState(journey = journey, legIndex = 0, phase = TripPhase.WALKING)
    val noisy = TransitEngine.evaluateLiveGpsUpdate(walkTrip, GeoPoint(51.509, -0.105), accuracyMetres = 80f)
    assertTrue(noisy.updatedTrip.gpsLowAccuracy)
    assertEquals(0, noisy.updatedTrip.offRouteStrikes)
    assertFalse(noisy.triggerOffRouteReplan)

    // 2. Accurate 12m fix past 180m advances activeWalkStepIndex to 1 (Leake Street)
    val accurate = TransitEngine.evaluateLiveGpsUpdate(noisy.updatedTrip, GeoPoint(51.5032, -0.1151), accuracyMetres = 12f)
    assertFalse(accurate.updatedTrip.gpsLowAccuracy)
    assertEquals(1, accurate.updatedTrip.activeWalkStepIndex)

    // 3. On-board approaching final stop fires lock-screen approachingAlightAlert exactly once
    val onBoard = ActiveTripState(journey = journey, legIndex = 1, phase = TripPhase.ON_BOARD)
    val nearDest1 = TransitEngine.evaluateLiveGpsUpdate(onBoard, GeoPoint(51.5142, -0.1398), accuracyMetres = 10f)
    assertTrue(nearDest1.approachingAlightAlert)
    assertEquals(1, nearDest1.updatedTrip.alertedApproachingLegIndex)
    val nearDest2 = TransitEngine.evaluateLiveGpsUpdate(nearDest1.updatedTrip, GeoPoint(51.5145, -0.1404), accuracyMetres = 10f)
    assertFalse(nearDest2.approachingAlightAlert)
  }
}
