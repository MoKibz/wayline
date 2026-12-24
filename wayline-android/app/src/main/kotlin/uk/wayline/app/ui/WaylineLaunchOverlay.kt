package uk.wayline.app.ui

import android.provider.Settings
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlin.math.floor
import kotlin.math.min

/**
 * Exact native Jetpack Compose port of Wayline-Launch.svg / wayline-launch.js.
 * Plays the 1.42s origin ripple -> route draw -> compass spin -> destination ripple -> wordmark
 * reveal at native display refresh rate (60-120fps), then fades smoothly over 215ms into the
 * live 3D London map underneath. Respects Android's ANIMATOR_DURATION_SCALE reduced-motion setting.
 */
@Composable
fun WaylineLaunchOverlay(
  onFinished: () -> Unit,
  modifier: Modifier = Modifier,
) {
  val context = LocalContext.current
  val density = LocalDensity.current

  val reducedMotion = remember(context) {
    runCatching {
      Settings.Global.getFloat(
        context.contentResolver,
        Settings.Global.ANIMATOR_DURATION_SCALE,
        1f,
      ) == 0f
    }.getOrDefault(false)
  }

  // Exact timeline: 0..1420ms animation, 1420..1635ms fade-out (215ms ease-out)
  var elapsedMs by remember { mutableFloatStateOf(if (reducedMotion) LAUNCH_ANIM_DURATION_MS else 0f) }

  LaunchedEffect(reducedMotion) {
    if (reducedMotion) {
      elapsedMs = LAUNCH_ANIM_DURATION_MS
      delay(160L)
      onFinished()
      return@LaunchedEffect
    }

    val startNanos = withFrameNanos { it }
    while (true) {
      val nowNanos = withFrameNanos { it }
      val ms = (nowNanos - startNanos) / 1_000_000f
      elapsedMs = ms
      if (ms >= LAUNCH_TOTAL_DURATION_MS) {
        onFinished()
        break
      }
    }
  }

  val artwork = remember { LaunchArtwork() }
  val maxMarkPx = with(density) { 218.dp.toPx() }

  val overlayAlpha = when {
    reducedMotion -> 1f
    elapsedMs <= LAUNCH_ANIM_DURATION_MS -> 1f
    else -> {
      val fadeT = ((elapsedMs - LAUNCH_ANIM_DURATION_MS) / LAUNCH_FADE_DURATION_MS).coerceIn(0f, 1f)
      1f - CSS_EASE_OUT.transform(fadeT)
    }
  }

  Box(
    modifier = modifier
      .fillMaxSize()
      .graphicsLayer { alpha = overlayAlpha }
      .semantics {
        contentDescription = "Loading Wayline"
        liveRegion = LiveRegionMode.Polite
      },
  ) {
    Canvas(modifier = Modifier.fillMaxSize()) {
      if (overlayAlpha <= 0.001f) return@Canvas

      // Full-bleed gradient matching Wayline-Background.svg: x1="20%" y1="0%" -> x2="80%" y2="100%"
      drawRect(
        brush = Brush.linearGradient(
          colorStops = arrayOf(
            0.00f to Color(0xFF0059FF),
            0.52f to Color(0xFF0029F0),
            1.00f to Color(0xFF0013CC),
          ),
          start = Offset(size.width * 0.20f, 0f),
          end = Offset(size.width * 0.80f, size.height),
        ),
      )

      // Match #mark { width: min(51vw, 48vh, 218px); transform: translateY(-1.25%); }
      val markWidth = min(min(size.width * 0.51f, size.height * 0.48f), maxMarkPx)
      val markScale = markWidth / 256f
      val markHeight = 320f * markScale
      val markLeft = (size.width - markWidth) / 2f
      val markTop = (size.height - markHeight) / 2f - (markHeight * 0.0125f)

      val t = if (reducedMotion) LAUNCH_ANIM_DURATION_MS else elapsedMs

      withTransform({
        translate(left = markLeft, top = markTop)
        scale(scaleX = markScale, scaleY = markScale, pivot = Offset.Zero)
      }) {
        // 1. #wave1 (60ms, 540ms) around (41, 202)
        if (!reducedMotion && t >= 60f) {
          val p = ((t - 60f) / 540f).coerceIn(0f, 1f)
          val wScale = sampleLaunchKeyframe(KF_WAVE_SCALE, p)
          val wAlpha = sampleLaunchKeyframe(KF_WAVE_OPACITY, p)
          if (wAlpha > 0.001f) {
            scale(scaleX = wScale, scaleY = wScale, pivot = ORIGIN_PIVOT) {
              drawCircle(
                color = Color.White,
                radius = 13f,
                center = ORIGIN_PIVOT,
                style = Stroke(width = 1.5f),
                alpha = wAlpha,
              )
            }
          }
        }

        // 2. #wave2 (975ms, 445ms) around (215, 54)
        if (!reducedMotion && t >= 975f) {
          val p = ((t - 975f) / 445f).coerceIn(0f, 1f)
          val wScale = sampleLaunchKeyframe(KF_WAVE_SCALE, p)
          val wAlpha = sampleLaunchKeyframe(KF_WAVE_OPACITY, p)
          if (wAlpha > 0.001f) {
            scale(scaleX = wScale, scaleY = wScale, pivot = FINISH_PIVOT) {
              drawCircle(
                color = Color.White,
                radius = 13f,
                center = FINISH_PIVOT,
                style = Stroke(width = 1.5f),
                alpha = wAlpha,
              )
            }
          }
        }

        // 3. #first masked ribbon (135ms, 380ms)
        val firstDash = if (reducedMotion) {
          0f
        } else if (t < 135f) {
          80f
        } else {
          sampleLaunchKeyframe(KF_DASH_OFFSET, ((t - 135f) / 380f).coerceIn(0f, 1f))
        }
        drawMaskedRibbon(
          ribbonPath = artwork.ribbonPath,
          maskMeasure = artwork.firstMaskMeasure,
          scratchMaskPath = artwork.scratchMaskPath,
          layerPaint = artwork.layerPaint,
          dashOffset = firstDash,
        )

        // 4. #second masked ribbon rotated 180deg around (128, 128) (620ms, 385ms)
        val secondDash = if (reducedMotion) {
          0f
        } else if (t < 620f) {
          80f
        } else {
          sampleLaunchKeyframe(KF_DASH_OFFSET, ((t - 620f) / 385f).coerceIn(0f, 1f))
        }
        rotate(degrees = 180f, pivot = CENTRE_PIVOT) {
          drawMaskedRibbon(
            ribbonPath = artwork.ribbonPath,
            maskMeasure = artwork.secondMaskMeasure,
            scratchMaskPath = artwork.scratchMaskPath,
            layerPaint = artwork.layerPaint,
            dashOffset = secondDash,
          )
        }

        // 5. #origin ring (0ms, 290ms) around (41, 202)
        run {
          val p = if (reducedMotion) 1f else (t / 290f).coerceIn(0f, 1f)
          val s = sampleLaunchKeyframe(KF_ORIGIN_SCALE, p)
          val a = sampleLaunchKeyframe(KF_ORIGIN_OPACITY, p)
          if (a > 0.001f) {
            scale(scaleX = s, scaleY = s, pivot = ORIGIN_PIVOT) {
              drawPath(path = artwork.ringPath, color = Color.White, alpha = a)
            }
          }
        }

        // 6. #finish ring rotated 180deg around (128, 128) (925ms, 300ms)
        if (reducedMotion || t >= 925f) {
          val p = if (reducedMotion) 1f else ((t - 925f) / 300f).coerceIn(0f, 1f)
          val s = sampleLaunchKeyframe(KF_FINISH_SCALE, p)
          val a = sampleLaunchKeyframe(KF_FINISH_OPACITY, p)
          if (a > 0.001f) {
            rotate(degrees = 180f, pivot = CENTRE_PIVOT) {
              scale(scaleX = s, scaleY = s, pivot = ORIGIN_PIVOT) {
                drawPath(path = artwork.ringPath, color = Color.White, alpha = a)
              }
            }
          }
        }

        // 7. #centre compass disc with cutout arrow (350ms, 490ms) around (128, 128)
        if (reducedMotion || t >= 350f) {
          val p = if (reducedMotion) 1f else ((t - 350f) / 490f).coerceIn(0f, 1f)
          val s = sampleLaunchKeyframe(KF_CENTRE_SCALE, p)
          val rot = sampleLaunchKeyframe(KF_CENTRE_ROTATE, p)
          val a = sampleLaunchKeyframe(KF_CENTRE_OPACITY, p)
          if (a > 0.001f) {
            withTransform({
              rotate(degrees = rot, pivot = CENTRE_PIVOT)
              scale(scaleX = s, scaleY = s, pivot = CENTRE_PIVOT)
            }) {
              drawPath(path = artwork.centrePath, color = Color.White, alpha = a)
            }
          }
        }

        // 8. #name "Wayline" vector wordmark (725ms, 505ms)
        if (reducedMotion || t >= 725f) {
          val p = if (reducedMotion) 1f else ((t - 725f) / 505f).coerceIn(0f, 1f)
          val dy = sampleLaunchKeyframe(KF_NAME_TY, p)
          val a = sampleLaunchKeyframe(KF_NAME_OPACITY, p)
          if (a > 0.001f) {
            withTransform({
              translate(left = 48.2f, top = 253f + dy)
              scale(scaleX = 0.35f, scaleY = 0.35f, pivot = Offset.Zero)
            }) {
              drawPath(path = artwork.wordmarkPath, color = Color.White, alpha = a)
              drawCircle(
                color = Color.White,
                radius = 10f,
                center = Offset(305f, 5f),
                alpha = a,
              )
            }
          }
        }
      }
    }
  }
}

private fun DrawScope.drawMaskedRibbon(
  ribbonPath: Path,
  maskMeasure: PathMeasure,
  scratchMaskPath: Path,
  layerPaint: Paint,
  dashOffset: Float,
) {
  val visibleLength = (80f - dashOffset).coerceIn(0f, maskMeasure.length)
  if (visibleLength <= 0.05f) return

  scratchMaskPath.reset()
  maskMeasure.getSegment(
    startDistance = 0f,
    stopDistance = visibleLength,
    destination = scratchMaskPath,
    startWithMoveTo = true,
  )

  drawContext.canvas.saveLayer(VIEWBOX_BOUNDS, layerPaint)
  try {
    drawPath(path = ribbonPath, color = Color.White)
    drawPath(
      path = scratchMaskPath,
      color = Color.White,
      style = Stroke(width = 18f, cap = StrokeCap.Butt),
      blendMode = BlendMode.DstIn,
    )
  } finally {
    drawContext.canvas.restore()
  }
}

private class LaunchArtwork {
  val layerPaint = Paint()
  val scratchMaskPath = Path()

  val ribbonPath: Path = PathParser()
    .parsePathString("M51 198 C76 198 88 185 102 161 L108.91 165.03 C94.5 189.75 80 206 51 206 Z")
    .toPath()
    .apply { fillType = PathFillType.EvenOdd }

  val firstMaskMeasure: PathMeasure = PathMeasure().apply {
    val p = PathParser()
      .parsePathString("M51 202 C78 202 91.25 187.37 105.46 163.02")
      .toPath()
    setPath(p, forceClosed = false)
  }

  val secondMaskMeasure: PathMeasure = PathMeasure().apply {
    val p = PathParser()
      .parsePathString("M105.46 163.02 C91.25 187.37 78 202 51 202")
      .toPath()
    setPath(p, forceClosed = false)
  }

  // Hollow endpoint ring centered at (41, 202): outer r=13.5, inner r=7.3
  val ringPath: Path = Path().apply {
    fillType = PathFillType.EvenOdd
    addOval(Rect(27.5f, 188.5f, 54.5f, 215.5f))
    addOval(Rect(33.7f, 194.7f, 48.3f, 209.3f))
  }

  // Center disc r=49 at (128, 128) with exact EvenOdd cutout navigation arrow
  val centrePath: Path = Path().apply {
    fillType = PathFillType.EvenOdd
    addOval(Rect(79f, 79f, 177f, 177f))
    val arrow = PathParser()
      .parsePathString(
        "M98 128 L149.5 100 Q155.5 96.8 153.3 103.2 L132.3 158 Q130.4 162.2 128.7 158 L122.7 138.9 Q121.8 135.8 118.5 135.4 L98.4 132.8 Q94 131.6 98 128Z"
      )
      .toPath()
    addPath(arrow)
  }

  // Exact vector wordmark from Wayline-Launch.svg
  val wordmarkPath: Path = PathParser()
    .parsePathString(
      "M0 1 H23 L37 55 L51 1 H70 L84 55 L98 1 H121 L97 83 H74 L60.5 34 L47 83 H24Z " +
        "M168 22 H187 V83 H168 V76 C154 92 122 85 122 52 C122 21 152 12 168 29Z " +
        "M142 52 C142 73 169 73 169 52 C169 32 142 32 142 52Z " +
        "M191 22 H213 L226 58 L239 22 H260 L228 106 H207 L216 82Z " +
        "M265 0 H285 V83 H265Z " +
        "M295 22 H315 V83 H295Z " +
        "M325 22 H344 V30 C355 13 386 17 386 44 V83 H366 V49 C366 33 345 34 345 50 V83 H325Z " +
        "M456 58 H413 C415 73 433 72 438 64 L455 68 C443 96 393 89 393 53 C393 10 462 7 456 58Z " +
        "M413 46 H437 C436 31 415 31 413 46Z"
    )
    .toPath()
    .apply { fillType = PathFillType.EvenOdd }
}

internal const val LAUNCH_ANIM_DURATION_MS = 1420f
internal const val LAUNCH_FADE_DURATION_MS = 215f
internal const val LAUNCH_TOTAL_DURATION_MS = LAUNCH_ANIM_DURATION_MS + LAUNCH_FADE_DURATION_MS + 15f

private val CSS_EASE_OUT = CubicBezierEasing(0f, 0f, 0.58f, 1f)
private val VIEWBOX_BOUNDS = Rect(0f, 0f, 256f, 320f)
private val ORIGIN_PIVOT = Offset(41f, 202f)
private val FINISH_PIVOT = Offset(215f, 54f)
private val CENTRE_PIVOT = Offset(128f, 128f)

/**
 * Evaluates a 25-stop evenly-spaced linear keyframe table (0%, 4.1667%, ..., 100%)
 * matching the CSS keyframe tables generated in wayline-launch.js.
 */
internal fun sampleLaunchKeyframe(table: FloatArray, progress: Float): Float {
  if (table.isEmpty()) return 0f
  val clamped = progress.coerceIn(0f, 1f)
  val scaled = clamped * (table.size - 1)
  val index = floor(scaled).toInt().coerceIn(0, table.size - 1)
  val next = (index + 1).coerceAtMost(table.size - 1)
  val frac = scaled - index
  return table[index] + (table[next] - table[index]) * frac
}

// Exact 25-point tables from wayline-launch.js
internal val KF_ORIGIN_SCALE = floatArrayOf(
  0.25f, 0.3786f, 0.4932f, 0.5945f, 0.6832f, 0.7601f, 0.826f, 0.8816f, 0.9278f,
  0.9652f, 0.9947f, 1.017f, 1.0328f, 1.043f, 1.0483f, 1.0494f, 1.0472f, 1.0424f,
  1.0357f, 1.028f, 1.02f, 1.0124f, 1.006f, 1.0016f, 1f,
)
internal val KF_ORIGIN_OPACITY = floatArrayOf(
  0.18f, 0.3467f, 0.5133f, 0.68f, 0.8467f, 1f, 1f, 1f, 1f,
  1f, 1f, 1f, 1f, 1f, 1f, 1f, 1f, 1f,
  1f, 1f, 1f, 1f, 1f, 1f, 1f,
)
internal val KF_WAVE_SCALE = floatArrayOf(
  1f, 1.2014f, 1.386f, 1.5545f, 1.7078f, 1.8464f, 1.9712f, 2.0829f, 2.1822f,
  2.2698f, 2.3465f, 2.413f, 2.47f, 2.5182f, 2.5585f, 2.5914f, 2.6178f, 2.6383f,
  2.6537f, 2.6648f, 2.6722f, 2.6767f, 2.679f, 2.6799f, 2.68f,
)
internal val KF_WAVE_OPACITY = floatArrayOf(
  0f, 0.2572f, 0.4706f, 0.4288f, 0.3889f, 0.351f, 0.315f, 0.281f, 0.2489f,
  0.2188f, 0.1906f, 0.1643f, 0.14f, 0.1176f, 0.0972f, 0.0788f, 0.0622f, 0.0476f,
  0.035f, 0.0243f, 0.0156f, 0.0088f, 0.0039f, 0.001f, 0f,
)
internal val KF_DASH_OFFSET = floatArrayOf(
  80f, 79.5949f, 78.4259f, 76.5625f, 74.0741f, 71.0301f, 67.5f, 63.5532f, 59.2593f,
  54.6875f, 49.9074f, 44.9884f, 40f, 35.0116f, 30.0926f, 25.3125f, 20.7407f, 16.4468f,
  12.5f, 8.9699f, 5.9259f, 3.4375f, 1.5741f, 0.4051f, 0f,
)
internal val KF_CENTRE_ROTATE = floatArrayOf(
  -49f, -40.5953f, -33.1104f, -26.4954f, -20.7002f, -15.6749f, -11.3695f, -7.7341f, -4.7185f,
  -2.2729f, -0.3474f, 1.1082f, 2.1438f, 2.8092f, 3.1547f, 3.23f, 3.0852f, 2.7703f,
  2.3352f, 1.8299f, 1.3044f, 0.8087f, 0.3927f, 0.1065f, 0f,
)
internal val KF_CENTRE_SCALE = floatArrayOf(
  0.01f, 0.1715f, 0.3243f, 0.4593f, 0.5775f, 0.6801f, 0.768f, 0.8422f, 0.9037f,
  0.9536f, 0.9929f, 1.0226f, 1.0438f, 1.0573f, 1.0644f, 1.0659f, 1.063f, 1.0565f,
  1.0477f, 1.0373f, 1.0266f, 1.0165f, 1.008f, 1.0022f, 1f,
)
internal val KF_CENTRE_OPACITY = floatArrayOf(
  0f, 0.2083f, 0.4167f, 0.625f, 0.8333f, 1f, 1f, 1f, 1f,
  1f, 1f, 1f, 1f, 1f, 1f, 1f, 1f, 1f,
  1f, 1f, 1f, 1f, 1f, 1f, 1f,
)
internal val KF_FINISH_SCALE = KF_CENTRE_SCALE
internal val KF_FINISH_OPACITY = floatArrayOf(
  0f, 0.1667f, 0.3333f, 0.5f, 0.6667f, 0.8333f, 1f, 1f, 1f,
  1f, 1f, 1f, 1f, 1f, 1f, 1f, 1f, 1f,
  1f, 1f, 1f, 1f, 1f, 1f, 1f,
)
internal val KF_NAME_TY = floatArrayOf(
  13f, 11.4418f, 10.0133f, 8.709f, 7.5231f, 6.4502f, 5.4844f, 4.6202f, 3.8519f,
  3.1738f, 2.5804f, 2.066f, 1.625f, 1.2517f, 0.9404f, 0.6855f, 0.4815f, 0.3226f,
  0.2031f, 0.1175f, 0.0602f, 0.0254f, 0.0075f, 0.0009f, 0f,
)
internal val KF_NAME_OPACITY = floatArrayOf(
  0f, 0.0051f, 0.0197f, 0.043f, 0.0741f, 0.1121f, 0.1563f, 0.2056f, 0.2593f,
  0.3164f, 0.3762f, 0.4376f, 0.5f, 0.5624f, 0.6238f, 0.6836f, 0.7407f, 0.7944f,
  0.8438f, 0.8879f, 0.9259f, 0.957f, 0.9803f, 0.9949f, 1f,
)
