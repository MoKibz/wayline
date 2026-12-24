package uk.wayline.app

import org.junit.Assert.assertEquals
import org.junit.Test
import uk.wayline.app.domain.TransitEngine

class P3BHygieneTest {
  @Test
  fun `shortenStationName strips verbose TfL station suffixes while keeping clean names`() {
    assertEquals("Charing Cross", TransitEngine.shortenStationName("Charing Cross Underground Station"))
    assertEquals("Waterloo", TransitEngine.shortenStationName("Waterloo Rail Station"))
    assertEquals("Stratford", TransitEngine.shortenStationName("Stratford DLR Station"))
    assertEquals("Stratford Bus Station", TransitEngine.shortenStationName("Stratford Bus Station"))
    assertEquals("London Bridge", TransitEngine.shortenStationName("London Bridge"))
  }
}
