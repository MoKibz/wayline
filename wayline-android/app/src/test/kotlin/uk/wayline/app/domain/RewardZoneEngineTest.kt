package uk.wayline.app.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RewardZoneEngineTest {

  @Test
  fun rewardMessageMatchesExactUserText() {
    assertEquals(
      "welcome you are in the right place just a bit of time and you shall get ur reward",
      RewardZoneEngine.REWARD_MESSAGE
    )
  }

  @Test
  fun triggersWithin100MetresOfExactBritishLibraryCoordinate() {
    // Exact British Library pin: 51°31'47.60"N 0°07'39.72"W -> (51.529889, -0.127700)
    assertEquals(
      0.0,
      RewardZoneEngine.distanceToZoneMetres(GeoPoint(51.529889, -0.127700), RewardZoneEngine.BRITISH_LIBRARY),
      0.01
    )
    assertEquals(
      "british_library",
      RewardZoneEngine.findMatchingZone(GeoPoint(51.529889, -0.127700))?.id
    )

    // ~75m south of exact pin -> triggers (<= 100m)
    val within75m = GeoPoint(51.52921, -0.127700)
    val distIn = RewardZoneEngine.distanceToZoneMetres(within75m, RewardZoneEngine.BRITISH_LIBRARY)
    assertTrue("Expected distance in 60..100m, got $distIn", distIn in 60.0..100.0)
    assertEquals("british_library", RewardZoneEngine.findMatchingZone(within75m)?.id)

    // ~140m south of exact pin -> does NOT trigger (> 100m)
    val outside140m = GeoPoint(51.52862, -0.127700)
    assertTrue(
      RewardZoneEngine.distanceToZoneMetres(outside140m, RewardZoneEngine.BRITISH_LIBRARY) > 100.0
    )
    assertNull(RewardZoneEngine.findMatchingZone(outside140m))
  }

  @Test
  fun triggersAtE79dyAndWithin100MetreRadius() {
    val exact = GeoPoint(51.554635, 0.015711)
    assertEquals(
      0.0,
      RewardZoneEngine.distanceToZoneMetres(exact, RewardZoneEngine.E7_9DY),
      0.01
    )
    assertEquals("e7_9dy", RewardZoneEngine.findMatchingZone(exact)?.id)

    val within75m = GeoPoint(51.555305, 0.015711)
    val dist = RewardZoneEngine.distanceToZoneMetres(within75m, RewardZoneEngine.E7_9DY)
    assertTrue("Expected distance in 60..100m, got $dist", dist in 60.0..100.0)
    assertEquals("e7_9dy", RewardZoneEngine.findMatchingZone(within75m)?.id)

    val outside150m = GeoPoint(51.5560, 0.015711)
    assertTrue(RewardZoneEngine.distanceToZoneMetres(outside150m, RewardZoneEngine.E7_9DY) > 100.0)
    assertNull(RewardZoneEngine.findMatchingZone(outside150m))
  }

  @Test
  fun ignoresCoarseInaccurateGpsFixesAbove150m() {
    val res = RewardZoneEngine.evaluateUpdate(
      point = GeoPoint(51.529802, -0.127537),
      accuracyMetres = 380f,
      unlockedZoneIds = emptySet(),
      popupVisible = false
    )
    assertFalse(res.newlyTriggered)
    assertTrue(res.unlockedZoneIds.isEmpty())
    assertFalse(res.popupVisible)
  }

  @Test
  fun unlocksPerZoneWithoutSpamReopeningAndStaysUnlockedForever() {
    // 1. Far away (Oxford Circus)
    val far = RewardZoneEngine.evaluateUpdate(
      point = GeoPoint(51.5152, -0.1419),
      accuracyMetres = 12f,
      unlockedZoneIds = emptySet(),
      popupVisible = false
    )
    assertFalse(far.newlyTriggered)
    assertTrue(far.unlockedZoneIds.isEmpty())
    assertFalse(far.popupVisible)

    // 2. Arrives at E7 9DY -> unlocks & opens popup
    val atE7 = RewardZoneEngine.evaluateUpdate(
      point = GeoPoint(51.554635, 0.015711),
      accuracyMetres = 18f,
      unlockedZoneIds = far.unlockedZoneIds,
      popupVisible = far.popupVisible
    )
    assertTrue(atE7.newlyTriggered)
    assertEquals("e7_9dy", atE7.activeZone?.id)
    assertTrue("e7_9dy" in atE7.unlockedZoneIds)
    assertTrue(atE7.popupVisible)

    // 3. Dismissed by user; subsequent GPS fix inside E7 9DY does not spam-reopen
    val afterDismiss = RewardZoneEngine.evaluateUpdate(
      point = GeoPoint(51.5547, 0.0157),
      accuracyMetres = 15f,
      unlockedZoneIds = atE7.unlockedZoneIds,
      popupVisible = false
    )
    assertFalse(afterDismiss.newlyTriggered)
    assertFalse(afterDismiss.popupVisible)
    assertTrue("e7_9dy" in afterDismiss.unlockedZoneIds)

    // 4. Walks away -> still unlocked so top pill remains accessible
    val away = RewardZoneEngine.evaluateUpdate(
      point = GeoPoint(51.5152, -0.1419),
      accuracyMetres = 12f,
      unlockedZoneIds = afterDismiss.unlockedZoneIds,
      popupVisible = false
    )
    assertTrue("e7_9dy" in away.unlockedZoneIds)
    assertFalse(away.popupVisible)

    // 5. Later reaches British Library -> fresh auto-open triggers for second zone!
    val atBl = RewardZoneEngine.evaluateUpdate(
      point = GeoPoint(51.529802, -0.127537),
      accuracyMetres = 22f,
      unlockedZoneIds = away.unlockedZoneIds,
      popupVisible = false
    )
    assertTrue(atBl.newlyTriggered)
    assertNotNull(atBl.activeZone)
    assertEquals("british_library", atBl.activeZone?.id)
    assertTrue("british_library" in atBl.unlockedZoneIds)
    assertTrue("e7_9dy" in atBl.unlockedZoneIds)
    assertTrue(atBl.popupVisible)
  }

  @Test
  fun validatesAndFormatsWaitUntilTimerAndCountdownInLondonTime() {
    assertTrue(RewardZoneEngine.isValidWaitUntilTime("15:30"))
    assertTrue(RewardZoneEngine.isValidWaitUntilTime("00:05"))
    assertFalse(RewardZoneEngine.isValidWaitUntilTime("25:00"))
    assertFalse(RewardZoneEngine.isValidWaitUntilTime("3:30"))
    assertEquals("wait until \"15:30\"", RewardZoneEngine.formatWaitUntilHeading("15:30"))

    // 2026-12-29T15:00:00Z (London GMT = UTC+0) -> 15:30 is 30 min remaining
    val baseMs = java.time.Instant.parse("2026-12-29T15:00:00Z").toEpochMilli()
    assertEquals("30 min remaining", RewardZoneEngine.computeWaitUntilCountdown("15:30", baseMs))
    assertEquals("1 hr 15 min remaining", RewardZoneEngine.computeWaitUntilCountdown("16:15", baseMs))
    assertEquals("It's time ✦", RewardZoneEngine.computeWaitUntilCountdown("14:55", baseMs))
  }
}
