package uk.wayline.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import uk.wayline.app.domain.ThemeMode
import uk.wayline.app.ui.WaylineLaunchOverlay
import uk.wayline.app.ui.WaylineScreen
import uk.wayline.app.ui.WaylineViewModel
import uk.wayline.app.ui.theme.WaylineTheme

class MainActivity : ComponentActivity() {

  private val viewModel: WaylineViewModel by viewModels()

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
      navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT)
    )
    super.onCreate(savedInstanceState)

    setContent {
      val state by viewModel.state.collectAsStateWithLifecycle()
      var showLaunchOverlay by rememberSaveable { mutableStateOf(true) }

      LaunchedEffect(state.themeMode, showLaunchOverlay) {
        val barStyle = if (showLaunchOverlay) {
          // Keep crisp white system bar icons over the royal-blue launch backdrop
          SystemBarStyle.dark(android.graphics.Color.TRANSPARENT)
        } else {
          when (state.themeMode) {
            ThemeMode.LIGHT -> SystemBarStyle.light(
              android.graphics.Color.TRANSPARENT,
              android.graphics.Color.TRANSPARENT
            )
            ThemeMode.DARK -> SystemBarStyle.dark(android.graphics.Color.TRANSPARENT)
            ThemeMode.SYSTEM -> SystemBarStyle.auto(
              android.graphics.Color.TRANSPARENT,
              android.graphics.Color.TRANSPARENT
            )
          }
        }
        enableEdgeToEdge(statusBarStyle = barStyle, navigationBarStyle = barStyle)
      }

      WaylineTheme(themeMode = state.themeMode) {
        Box(modifier = Modifier.fillMaxSize()) {
          WaylineScreen(viewModel = viewModel)
          if (showLaunchOverlay) {
            WaylineLaunchOverlay(onFinished = { showLaunchOverlay = false })
          }
        }
      }
    }
  }
}
