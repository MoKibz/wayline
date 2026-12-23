package uk.wayline.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import uk.wayline.app.domain.ThemeMode

@Immutable
data class WaylinePalette(
  val isDark: Boolean,
  val bg: Color,
  val sheet: Color,
  val elevated: Color,
  val hairline: Color,
  val text: Color,
  val subtle: Color,
  val mutedTrack: Color,
  val clearSurface: Color,
  val warnSurface: Color,
  val closedSurface: Color,
  val gpsSurface: Color,
  val primaryActionBg: Color,
  val primaryActionText: Color
)

val LocalWaylinePalette = staticCompositionLocalOf {
  WaylinePalette(
    isDark = true,
    bg = ObsidianBg,
    sheet = ObsidianSheet,
    elevated = ObsidianElevated,
    hairline = ObsidianHairline,
    text = ObsidianText,
    subtle = ObsidianSubtle,
    mutedTrack = ObsidianMutedTrack,
    clearSurface = DarkClearSurface,
    warnSurface = DarkWarnSurface,
    closedSurface = DarkClosedSurface,
    gpsSurface = DarkGpsSurface,
    primaryActionBg = ObsidianText,
    primaryActionText = ObsidianBg
  )
}

private val DarkScheme = darkColorScheme(
  primary = ObsidianText,
  onPrimary = ObsidianBg,
  background = ObsidianBg,
  onBackground = ObsidianText,
  surface = ObsidianSheet,
  onSurface = ObsidianText,
  surfaceVariant = ObsidianElevated,
  onSurfaceVariant = ObsidianSubtle,
  outline = ObsidianHairline,
  error = StatusClosed
)

private val LightScheme = lightColorScheme(
  primary = ChalkText,
  onPrimary = Color.White,
  background = ChalkBg,
  onBackground = ChalkText,
  surface = ChalkSheet,
  onSurface = ChalkText,
  surfaceVariant = ChalkElevated,
  onSurfaceVariant = ChalkSubtle,
  outline = ChalkHairline,
  error = StatusClosed
)

@Composable
fun WaylineTheme(
  themeMode: ThemeMode = ThemeMode.DARK,
  content: @Composable () -> Unit
) {
  val dark = when (themeMode) {
    ThemeMode.DARK -> true
    ThemeMode.LIGHT -> false
    ThemeMode.SYSTEM -> isSystemInDarkTheme()
  }

  val palette = if (dark) {
    WaylinePalette(
      isDark = true,
      bg = ObsidianBg,
      sheet = ObsidianSheet,
      elevated = ObsidianElevated,
      hairline = ObsidianHairline,
      text = ObsidianText,
      subtle = ObsidianSubtle,
      mutedTrack = ObsidianMutedTrack,
      clearSurface = DarkClearSurface,
      warnSurface = DarkWarnSurface,
      closedSurface = DarkClosedSurface,
      gpsSurface = DarkGpsSurface,
      primaryActionBg = ObsidianText,
      primaryActionText = ObsidianBg
    )
  } else {
    WaylinePalette(
      isDark = false,
      bg = ChalkBg,
      sheet = ChalkSheet,
      elevated = ChalkElevated,
      hairline = ChalkHairline,
      text = ChalkText,
      subtle = ChalkSubtle,
      mutedTrack = ChalkMutedTrack,
      clearSurface = LightClearSurface,
      warnSurface = LightWarnSurface,
      closedSurface = LightClosedSurface,
      gpsSurface = LightGpsSurface,
      primaryActionBg = ChalkText,
      primaryActionText = Color.White
    )
  }

  CompositionLocalProvider(LocalWaylinePalette provides palette) {
    MaterialTheme(
      colorScheme = if (dark) DarkScheme else LightScheme,
      typography = WaylineTypography,
      content = content
    )
  }
}
