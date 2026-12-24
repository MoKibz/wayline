package uk.wayline.app

import org.junit.Assert.assertEquals
import org.junit.Test
import uk.wayline.app.domain.GeoPoint
import uk.wayline.app.domain.JourneyLegModel
import uk.wayline.app.domain.JourneyModel
import uk.wayline.app.domain.PlaceItem
import uk.wayline.app.domain.RouteFilter
import uk.wayline.app.domain.StopHealth
import uk.wayline.app.domain.StopNode
import uk.wayline.app.domain.TransitEngine
import uk.wayline.app.domain.TransportMode

class MicroHopRoutingTest {

  private val origin = PlaceItem(id = "51.5174,-0.1200", name = "Holborn", point = GeoPoint(51.5174, -0.1200))
  private val dest = PlaceItem(id = "51.5194,-0.1270", name = "British Museum", point = GeoPoint(51.5194, -0.1270))

  private fun walkLeg(id: String, mins: Int) = JourneyLegModel(
    id = id,
    mode = TransportMode.WALK,
    lineId = "walking",
    lineLabel = "Walk",
    colorHex = 0xFF0EA5E9,
    fromName = "A",
    toName = "B",
    departTime = "20:00",
    arriveTime = "20:10",
    durationMinutes = mins,
    distanceMetres = mins * 75,
    boardHealth = StopHealth.CLEAR,
    alightHealth = StopHealth.CLEAR
  )

  @Test
  fun `prefers walking 2 extra minutes over boarding a 1-stop 1-min bus under FASTEST, while keeping it for LEAST_WALK and STEP_FREE`() {
    val oneStopBus = JourneyModel(
      id = "bus-1-stop",
      origin = origin,
      destination = dest,
      departTime = "20:00",
      arriveTime = "20:12",
      durationMinutes = 12,
      walkMinutes = 10,
      walkMetres = 750,
      changes = 0,
      legs = listOf(
        walkLeg("w1", 5),
        JourneyLegModel(
          id = "b1",
          mode = TransportMode.BUS,
          lineId = "68",
          lineLabel = "68",
          colorHex = 0xFFE1251B,
          fromName = "Holborn",
          toName = "Museum St",
          fromStopId = "490000100A",
          toStopId = "490000101B",
          departTime = "20:05",
          arriveTime = "20:06",
          durationMinutes = 1,
          intermediateStops = listOf(StopNode(id = "490000101B", name = "Museum St")),
          boardHealth = StopHealth.CLEAR,
          alightHealth = StopHealth.CLEAR
        ),
        walkLeg("w2", 5)
      ),
      tag = ""
    )

    val directWalk = JourneyModel(
      id = "direct-walk",
      origin = origin,
      destination = dest,
      departTime = "20:00",
      arriveTime = "20:14",
      durationMinutes = 14,
      walkMinutes = 14,
      walkMetres = 1050,
      changes = 0,
      legs = listOf(walkLeg("w-all", 14)),
      tag = ""
    )

    val (fastestWinner, _) = TransitEngine.scoreAndRankJourneys(listOf(oneStopBus, directWalk), RouteFilter.FASTEST)
    assertEquals("direct-walk", fastestWinner?.id)

    val (leastWalkWinner, _) = TransitEngine.scoreAndRankJourneys(listOf(oneStopBus, directWalk), RouteFilter.LEAST_WALK)
    assertEquals("bus-1-stop", leastWalkWinner?.id)

    val (stepFreeWinner, _) = TransitEngine.scoreAndRankJourneys(listOf(oneStopBus, directWalk), RouteFilter.STEP_FREE)
    assertEquals("bus-1-stop", stepFreeWinner?.id)
  }
}
