package uk.wayline.app.ui

import org.junit.Assert.assertEquals
import org.junit.Test

class WaylineLaunchOverlayTest {

  @Test
  fun keyframeTablesAllHaveExact25Samples() {
    val tables = listOf(
      KF_ORIGIN_SCALE,
      KF_ORIGIN_OPACITY,
      KF_WAVE_SCALE,
      KF_WAVE_OPACITY,
      KF_DASH_OFFSET,
      KF_CENTRE_ROTATE,
      KF_CENTRE_SCALE,
      KF_CENTRE_OPACITY,
      KF_FINISH_SCALE,
      KF_FINISH_OPACITY,
      KF_NAME_TY,
      KF_NAME_OPACITY,
    )
    tables.forEach { assertEquals(25, it.size) }
  }

  @Test
  fun keyframeInterpolationMatchesCssEndpointsAndMidpoints() {
    assertEquals(0.25f, sampleLaunchKeyframe(KF_ORIGIN_SCALE, 0f), 1e-4f)
    assertEquals(1.0494f, sampleLaunchKeyframe(KF_ORIGIN_SCALE, 15f / 24f), 1e-4f)
    assertEquals(1f, sampleLaunchKeyframe(KF_ORIGIN_SCALE, 1f), 1e-4f)

    assertEquals(-49f, sampleLaunchKeyframe(KF_CENTRE_ROTATE, 0f), 1e-4f)
    assertEquals(3.23f, sampleLaunchKeyframe(KF_CENTRE_ROTATE, 15f / 24f), 1e-4f)
    assertEquals(0f, sampleLaunchKeyframe(KF_CENTRE_ROTATE, 1f), 1e-4f)

    assertEquals(80f, sampleLaunchKeyframe(KF_DASH_OFFSET, 0f), 1e-4f)
    assertEquals(40f, sampleLaunchKeyframe(KF_DASH_OFFSET, 0.5f), 1e-4f)
    assertEquals(0f, sampleLaunchKeyframe(KF_DASH_OFFSET, 1f), 1e-4f)

    assertEquals(13f, sampleLaunchKeyframe(KF_NAME_TY, 0f), 1e-4f)
    assertEquals(0f, sampleLaunchKeyframe(KF_NAME_TY, 1f), 1e-4f)
  }
}
