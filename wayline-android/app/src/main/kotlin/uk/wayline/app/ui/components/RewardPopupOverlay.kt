package uk.wayline.app.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.scale
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin
import uk.wayline.app.R
import uk.wayline.app.domain.RewardLiveConfig
import uk.wayline.app.domain.RewardZoneEngine

private val DancingScriptFamily = FontFamily(
  Font(R.font.dancing_script_medium, FontWeight.Medium),
  Font(R.font.dancing_script_semibold, FontWeight.SemiBold),
  Font(R.font.dancing_script_bold, FontWeight.Bold)
)

private data class OrbitButterfly3DSpec(
  val id: Int,
  val phaseOffset: Float,
  val orbitSpeed: Float,
  val rxScale: Float,
  val ryScale: Float,
  val tiltPlaneDeg: Float,
  val verticalWaveAmp: Float,
  val verticalWaveFreq: Float,
  val flapFreq: Float,
  val sizeDp: Float,
  val clockwise: Boolean,
  val tint: Color?
)

private val ORBIT_BUTTERFLIES_3D = listOf(
  OrbitButterfly3DSpec(0, 0.35f, 0.54f, 1.18f, 0.72f, 22f, 24f, 1.4f, 10.5f, 44f, true, null),
  OrbitButterfly3DSpec(1, 1.48f, 0.43f, 1.24f, 0.86f, -26f, 28f, 1.1f, 9.2f, 38f, false, Color(0x28FDE68A)),
  OrbitButterfly3DSpec(2, 2.55f, 0.61f, 1.12f, 0.96f, 16f, 20f, 1.8f, 12.2f, 34f, true, Color(0x22FCE7F3)),
  OrbitButterfly3DSpec(3, 3.68f, 0.48f, 1.26f, 0.78f, -18f, 26f, 1.5f, 10.0f, 42f, false, null),
  OrbitButterfly3DSpec(4, 4.78f, 0.52f, 1.16f, 0.92f, 30f, 22f, 1.6f, 11.4f, 32f, true, Color(0x24F472B6)),
  OrbitButterfly3DSpec(5, 5.65f, 0.39f, 1.22f, 0.82f, -12f, 18f, 1.3f, 8.8f, 36f, false, Color(0x24FBCFE8))
)

private data class Butterfly3DPose(
  val xPx: Float,
  val yPx: Float,
  val zDepth: Float, // -1f = directly behind 3D card, +1f = directly in front of 3D card
  val scale: Float,
  val alpha: Float,
  val headingDeg: Float,
  val pitchDeg: Float,
  val rollDeg: Float,
  val flapDeg: Float
)

private fun evaluateButterfly3DPose(
  spec: OrbitButterfly3DSpec,
  t: Float,
  halfWPx: Float,
  halfHPx: Float,
  densityPx: Float,
  reducedMotion: Boolean
): Butterfly3DPose {
  val dir = if (spec.clockwise) 1f else -1f
  val tiltRad = (spec.tiltPlaneDeg * PI / 180.0).toFloat()

  fun sample3D(timeVal: Float): Triple<Float, Float, Float> {
    val theta = spec.phaseOffset + dir * timeVal * spec.orbitSpeed
    val rx = halfWPx * spec.rxScale + 26f * densityPx
    val ry = halfHPx * spec.ryScale + 24f * densityPx
    // 3D tilted orbital ring so the butterfly dives BEHIND the card (z < 0) and swoops UP IN FRONT (z > 0)
    val rawX = cos(theta) * rx
    val rawY = sin(theta) * ry * 0.56f + sin(theta * 2f) * spec.verticalWaveAmp * densityPx
    val z = sin(theta) // [-1, +1] true depth!
    val rotX = rawX * cos(tiltRad) - rawY * sin(tiltRad)
    val rotY = rawX * sin(tiltRad) + rawY * cos(tiltRad) + sin(timeVal * spec.verticalWaveFreq + spec.phaseOffset) * 10f * densityPx
    return Triple(rotX, rotY, z)
  }

  val (x, y, z) = sample3D(t)
  val (nx, ny, nz) = sample3D(t + 0.04f)

  val headingDeg = if (reducedMotion) {
    (spec.phaseOffset * 57.3f) % 360f
  } else {
    (Math.toDegrees(atan2((ny - y).toDouble(), (nx - x).toDouble())).toFloat() + 90f)
  }

  // Perspective foreshortening & atmospheric depth cue as butterfly flies behind vs in front
  val depthFactor = (z + 1f) * 0.5f // 0 = farthest behind, 1 = closest in front
  val perspScale = 0.72f + depthFactor * 0.48f
  val alpha = if (z < 0f) 0.78f + depthFactor * 0.22f else 1f

  // Realistic biological asymmetric wingbeat: swift power downstroke, lingering buoyant apex glide
  val flapDeg = if (reducedMotion) {
    24f
  } else {
    val wave = sin(t * spec.flapFreq + spec.phaseOffset * 2.3f)
    val shaped = if (wave >= 0f) wave.toDouble().pow(0.72).toFloat() else -abs(wave).toDouble().pow(1.25).toFloat()
    // Sweep from -24° (gentle downward cup) to +74° (high dramatic 3D upstroke)
    25f + shaped * 49f
  }

  val pitchDeg = if (reducedMotion) 18f else (26f + (nz - z) * 260f).coerceIn(-28f, 44f)
  val rollDeg = if (reducedMotion) 0f else ((nx - x) * 0.55f).coerceIn(-22f, 22f)

  return Butterfly3DPose(
    xPx = x,
    yPx = y,
    zDepth = z,
    scale = perspScale,
    alpha = alpha,
    headingDeg = headingDeg,
    pitchDeg = pitchDeg,
    rollDeg = rollDeg,
    flapDeg = flapDeg
  )
}

/**
 * True 3D multi-part realistic botanical swallowtail butterfly:
 * left wing, right wing, and slender fuzzy body hinged in 3D space with real perspective rotateY flapping.
 */
@Composable
private fun RealisticButterfly3D(
  sizeDp: Dp,
  flapDeg: Float,
  headingDeg: Float,
  pitchDeg: Float,
  rollDeg: Float,
  alpha: Float,
  scale: Float,
  modifier: Modifier = Modifier
) {
  val density = LocalDensity.current
  val camDist = 11f * density.density
  val wingWidth = sizeDp * 0.65f
  val bodyWidth = sizeDp * 0.315f
  val totalWidth = wingWidth * 2f

  Box(
    modifier = modifier
      .size(width = totalWidth, height = sizeDp)
      .graphicsLayer {
        this.alpha = alpha
        scaleX = scale
        scaleY = scale
        rotationZ = headingDeg
        rotationX = pitchDeg
        rotationY = rollDeg
        cameraDistance = camDist
      },
    contentAlignment = Alignment.Center
  ) {
    // Left realistic wing hinged cleanly along its right spine edge (TransformOrigin 1f, 0.5f)
    Image(
      painter = painterResource(id = R.drawable.reward_butterfly_left_wing),
      contentDescription = null,
      contentScale = ContentScale.Fit,
      modifier = Modifier
        .align(Alignment.CenterStart)
        .size(width = wingWidth, height = sizeDp)
        .graphicsLayer {
          transformOrigin = TransformOrigin(1f, 0.5f)
          rotationY = flapDeg
          cameraDistance = camDist
        }
    )

    // Right realistic wing hinged cleanly along its left spine edge (TransformOrigin 0f, 0.5f)
    Image(
      painter = painterResource(id = R.drawable.reward_butterfly_right_wing),
      contentDescription = null,
      contentScale = ContentScale.Fit,
      modifier = Modifier
        .align(Alignment.CenterEnd)
        .size(width = wingWidth, height = sizeDp)
        .graphicsLayer {
          transformOrigin = TransformOrigin(0f, 0.5f)
          rotationY = -flapDeg
          cameraDistance = camDist
        }
    )

    // Slender fuzzy thorax, segmented abdomen & antennae at exact centerline
    Image(
      painter = painterResource(id = R.drawable.reward_butterfly_body),
      contentDescription = null,
      contentScale = ContentScale.Fit,
      modifier = Modifier
        .align(Alignment.Center)
        .size(width = bodyWidth, height = sizeDp)
    )
  }
}

/**
 * Persistent decorated top-of-screen banner pill that remains accessible after the
 * reward popup is unlocked and dismissed (never reveals the location name).
 */
@Composable
fun RewardTopReopenPill(
  isDark: Boolean,
  reducedMotion: Boolean,
  onClick: () -> Unit,
  modifier: Modifier = Modifier
) {
  var timeSec by remember { mutableFloatStateOf(0f) }
  LaunchedEffect(reducedMotion) {
    if (reducedMotion) return@LaunchedEffect
    var startNs = 0L
    while (true) {
      withFrameNanos { frameNs ->
        if (startNs == 0L) startNs = frameNs
        timeSec = (frameNs - startNs) / 1_000_000_000f
      }
    }
  }

  val bgBrush = if (isDark) {
    Brush.horizontalGradient(listOf(Color(0xFF3E192D), Color(0xFF2D1222), Color(0xFF3A172B)))
  } else {
    Brush.horizontalGradient(listOf(Color(0xFFFFF1F6), Color(0xFFFFE4EF), Color(0xFFFFF1F6)))
  }
  val borderColor = if (isDark) Color(0xFFF472B6).copy(alpha = 0.72f) else Color(0xFFF472B6)
  val titleColor = if (isDark) Color(0xFFFCE7F3) else Color(0xFF831843)
  val pillBg = if (isDark) Color(0xFFEC4899).copy(alpha = 0.25f) else Color(0xFFFBCFE8)
  val pillText = if (isDark) Color(0xFFFBCFE8) else Color(0xFF9D174D)

  Surface(
    modifier = modifier
      .fillMaxWidth()
      .shadow(8.dp, RoundedCornerShape(999.dp), ambientColor = Color(0x66EC4899), spotColor = Color(0x66EC4899))
      .clip(RoundedCornerShape(999.dp))
      .background(bgBrush)
      .border(1.25.dp, borderColor, RoundedCornerShape(999.dp))
      .waylineTactileClick(onClick = onClick)
      .semantics {
        contentDescription = "Open your arrival reward message"
      },
    color = Color.Transparent,
    shape = RoundedCornerShape(999.dp)
  ) {
    Row(
      modifier = Modifier
        .fillMaxWidth()
        .padding(horizontal = 12.dp, vertical = 8.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(9.dp)
    ) {
      // Realistic floral watercolor bow + pink rose emblem
      Image(
        painter = painterResource(id = R.drawable.reward_floral_bow),
        contentDescription = null,
        contentScale = ContentScale.Fit,
        modifier = Modifier.size(32.dp)
      )

      Column(modifier = Modifier.weight(1f)) {
        Text(
          text = "You're in the right place",
          style = MaterialTheme.typography.titleSmall.copy(
            fontFamily = DancingScriptFamily,
            fontWeight = FontWeight.Bold,
            fontSize = 18.sp,
            lineHeight = 20.sp
          ),
          color = titleColor,
          maxLines = 1,
          overflow = TextOverflow.Ellipsis
        )
        Text(
          text = "Tap to view your reward",
          style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
          color = titleColor.copy(alpha = 0.78f),
          maxLines = 1,
          overflow = TextOverflow.Ellipsis
        )
      }

      // 3D flapping mini realistic butterfly + "Open" chip
      Row(
        modifier = Modifier
          .clip(RoundedCornerShape(999.dp))
          .background(pillBg)
          .padding(horizontal = 8.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(3.dp)
      ) {
        val miniFlap = if (reducedMotion) 20f else 22f + sin(timeSec * 9f) * 44f
        RealisticButterfly3D(
          sizeDp = 18.dp,
          flapDeg = miniFlap,
          headingDeg = -18f,
          pitchDeg = 16f,
          rollDeg = 0f,
          alpha = 1f,
          scale = 1f
        )
        Text(
          text = "Open",
          style = MaterialTheme.typography.labelSmall.copy(
            fontWeight = FontWeight.ExtraBold,
            fontSize = 11.sp
          ),
          color = pillText
        )
      }
    }
  }
}

/**
 * True 3D animated arrival popup:
 * - Floating 3D invitation card with subtle gyro-float perspective tilt & depth rim
 * - Protruding 3/4 side-angle pink garden roses blooming OUTWARD past the card borders
 * - User's exact watercolor pink floral silk bow crowning the top edge
 * - 6 hyper-realistic 3D wing-flapping swallowtail butterflies flying BEHIND the card (back layer)
 *   and swooping back UP IN FRONT of the card (front layer)
 * - Live remote-synced "wait until hh:mm" timer & creator's custom note beneath the timer
 */
@Composable
fun RewardFloralPopup(
  config: RewardLiveConfig,
  isDark: Boolean,
  reducedMotion: Boolean,
  onDismiss: () -> Unit
) {
  val haptic = LocalHapticFeedback.current
  val density = LocalDensity.current
  val entranceScale = remember { Animatable(if (reducedMotion) 1f else 0.84f) }
  val entranceAlpha = remember { Animatable(if (reducedMotion) 1f else 0f) }
  var timeSec by remember { mutableFloatStateOf(0f) }
  var cardSizePx by remember { mutableStateOf(IntSize.Zero) }

  LaunchedEffect(Unit) {
    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
    if (!reducedMotion) {
      entranceAlpha.animateTo(1f, tween(260, easing = FastOutSlowInEasing))
    }
  }

  LaunchedEffect(reducedMotion) {
    if (!reducedMotion) {
      entranceScale.animateTo(
        1f,
        spring(dampingRatio = 0.68f, stiffness = Spring.StiffnessMediumLow)
      )
    } else {
      entranceScale.snapTo(1f)
      entranceAlpha.snapTo(1f)
    }
  }

  LaunchedEffect(reducedMotion) {
    if (reducedMotion) return@LaunchedEffect
    var startNs = 0L
    while (true) {
      withFrameNanos { frameNs ->
        if (startNs == 0L) startNs = frameNs
        timeSec = (frameNs - startNs) / 1_000_000_000f
      }
    }
  }

  val t = if (reducedMotion) 0f else timeSec
  val cardHalfW = if (cardSizePx.width > 0) cardSizePx.width / 2f else with(density) { 154.dp.toPx() }
  val cardHalfH = if (cardSizePx.height > 0) cardSizePx.height / 2f else with(density) { 205.dp.toPx() }

  // Evaluate 3D poses for all 6 orbiting butterflies, splitting cleanly into BEHIND (z < 0) & FRONT (z >= 0)
  val butterflyPoses = ORBIT_BUTTERFLIES_3D.map { spec ->
    spec to evaluateButterfly3DPose(spec, t, cardHalfW, cardHalfH, density.density, reducedMotion)
  }
  val backButterflies = butterflyPoses.filter { it.second.zDepth < 0f }.sortedBy { it.second.zDepth }
  val frontButterflies = butterflyPoses.filter { it.second.zDepth >= 0f }.sortedBy { it.second.zDepth }

  // Crisp elevated 3D perspective card plane (razor-sharp cursive text + physical beveled rim)
  val camDistCard = 18f * density.density

  val cardGradient = if (isDark) {
    Brush.verticalGradient(
      listOf(Color(0xFF331426), Color(0xFF260F1D), Color(0xFF1D0B16))
    )
  } else {
    Brush.verticalGradient(
      listOf(Color(0xFFFFFCFD), Color(0xFFFFF1F6), Color(0xFFFFE5F0))
    )
  }
  val heroInk = if (isDark) Color(0xFFFFF7FA) else Color(0xFF6B0F36)
  val primaryInk = if (isDark) Color(0xFFFCE7F3) else Color(0xFF831843)
  val supportingInk = if (isDark) Color(0xFFFBCFE8).copy(alpha = 0.92f) else Color(0xFF9D174D).copy(alpha = 0.90f)
  val eyebrowInk = if (isDark) Color(0xFFF9A8D4).copy(alpha = 0.78f) else Color(0xFFBE185D).copy(alpha = 0.74f)
  val borderRose = if (isDark) Color(0xFFF472B6).copy(alpha = 0.88f) else Color(0xFFF472B6)
  val innerFrameRose = if (isDark) Color(0xFFFBCFE8).copy(alpha = 0.28f) else Color(0xFFF9A8D4).copy(alpha = 0.78f)
  val closeBg = if (isDark) Color(0xFF4B1C36) else Color.White.copy(alpha = 0.96f)
  val closeIconTint = if (isDark) Color(0xFFFCE7F3) else Color(0xFF9D174D)
  val subtleBtnBg = if (isDark) Color(0xFFEC4899).copy(alpha = 0.22f) else Color(0xFFFCE7F3).copy(alpha = 0.92f)
  val subtleBtnText = if (isDark) Color(0xFFFCE7F3) else Color(0xFF9D174D)
  val timerBg = if (isDark) Color(0xFF4A1834).copy(alpha = 0.85f) else Color.White.copy(alpha = 0.82f)

  val hasTimer = !config.waitUntil.isNullOrBlank() && RewardZoneEngine.isValidWaitUntilTime(config.waitUntil)
  val countdownText = if (hasTimer) RewardZoneEngine.computeWaitUntilCountdown(config.waitUntil) else null
  val customNote = config.customText.trim()

  Box(
    modifier = Modifier
      .fillMaxSize()
      .alpha(entranceAlpha.value)
      .background(if (isDark) Color(0xA8190813) else Color(0x8838152A))
      .clickable(
        interactionSource = remember { MutableInteractionSource() },
        indication = null,
        onClick = onDismiss
      ),
    contentAlignment = Alignment.Center
  ) {
    // 1. Soft romantic radial blush halo + drifting sparkles behind the 3D scene
    Canvas(modifier = Modifier.fillMaxSize()) {
      drawCircle(
        brush = Brush.radialGradient(
          colors = listOf(Color(0x62F472B6), Color(0x22EC4899), Color.Transparent),
          center = center,
          radius = size.minDimension * 0.60f
        ),
        center = center,
        radius = size.minDimension * 0.60f
      )
      for (i in 0 until 12) {
        val angle = (i * 2.0 * PI / 12.0).toFloat() + t * 0.16f
        val rX = cardHalfW + 28.dp.toPx() + sin(t * 1.3f + i) * 14.dp.toPx()
        val rY = cardHalfH + 34.dp.toPx() + cos(t * 1.1f + i * 1.7f) * 14.dp.toPx()
        val sx = center.x + cos(angle) * rX
        val sy = center.y + sin(angle) * rY
        val twinkle = if (reducedMotion) 0.55f else 0.25f + 0.75f * abs(sin(t * 2.5f + i * 0.9f))
        drawSparkleStar(
          center = Offset(sx, sy),
          radius = (3.0f + (i % 3) * 1.2f).dp.toPx(),
          color = if (i % 2 == 0) Color(0xFFFBCFE8).copy(alpha = twinkle * 0.9f)
          else Color(0xFFFDE68A).copy(alpha = twinkle * 0.85f)
        )
      }
    }

    // 2. BACK 3D BUTTERFLY LAYER (Butterflies flying BEHIND the 3D popup card, z < 0!)
    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
      backButterflies.forEach { (spec, pose) ->
        RealisticButterfly3D(
          sizeDp = spec.sizeDp.dp,
          flapDeg = pose.flapDeg,
          headingDeg = pose.headingDeg,
          pitchDeg = pose.pitchDeg,
          rollDeg = pose.rollDeg,
          alpha = pose.alpha,
          scale = pose.scale,
          modifier = Modifier.offset {
            IntOffset(pose.xPx.roundToInt(), pose.yPx.roundToInt())
          }
        )
      }
    }

    // 3. 3D ELEVATED POPUP CARD + UNCLIPPED PROTRUDING ROSES + ATTACHED WATERCOLOR FLORAL BOW (z = 0)
    Box(
      modifier = Modifier
        .padding(horizontal = 34.dp)
        .widthIn(max = 336.dp)
        .scale(entranceScale.value)
        .graphicsLayer {
          rotationX = 2f
          cameraDistance = camDistCard
        }
        .clickable(
          interactionSource = remember { MutableInteractionSource() },
          indication = null,
          onClick = {}
        ),
      contentAlignment = Alignment.TopCenter
    ) {
      // 3D physical thickness rim backing (rose-gold depth edge underneath card)
      Box(
        modifier = Modifier
          .padding(top = 42.dp)
          .matchParentSize()
          .offset(y = 6.dp)
          .clip(RoundedCornerShape(28.dp))
          .background(if (isDark) Color(0xFF6B1D46).copy(alpha = 0.80f) else Color(0xFFF472B6).copy(alpha = 0.65f))
      )

      // Main card surface (cleanly rounded; roses sit OUTSIDE this clip so they protrude outward!)
      Box(
        modifier = Modifier
          .padding(top = 38.dp)
          .fillMaxWidth()
          .onSizeChanged { cardSizePx = it }
          .shadow(
            elevation = 26.dp,
            shape = RoundedCornerShape(28.dp),
            ambientColor = Color(0xAAEC4899),
            spotColor = Color(0xAABE185D)
          )
          .clip(RoundedCornerShape(28.dp))
          .background(cardGradient)
          .border(1.75.dp, borderRose, RoundedCornerShape(28.dp))
      ) {
        // Delicate inner stationery hairline border
        Canvas(modifier = Modifier.matchParentSize()) {
          val inset = 11.dp.toPx()
          drawRoundRect(
            color = innerFrameRose,
            topLeft = Offset(inset, inset),
            size = Size(size.width - inset * 2f, size.height - inset * 2f),
            cornerRadius = CornerRadius(19.dp.toPx(), 19.dp.toPx()),
            style = Stroke(width = 1.dp.toPx())
          )
        }

        // Clean, unobstructed top-right close (X) button seated comfortably inside the frame
        Surface(
          modifier = Modifier
            .align(Alignment.TopEnd)
            .padding(top = 16.dp, end = 16.dp)
            .size(40.dp)
            .waylineTactileClick(onClick = onDismiss)
            .semantics { contentDescription = "Close reward popup" },
          shape = CircleShape,
          color = closeBg,
          border = BorderStroke(1.25.dp, borderRose.copy(alpha = 0.72f)),
          shadowElevation = 6.dp
        ) {
          Box(contentAlignment = Alignment.Center) {
            Icon(
              imageVector = Icons.Rounded.Close,
              contentDescription = null,
              tint = closeIconTint,
              modifier = Modifier.size(19.dp)
            )
          }
        }

        // Visual Hierarchy Content Column (starts cleanly below the watercolor bow ribbon tails!)
        Column(
          modifier = Modifier
            .fillMaxWidth()
            .padding(start = 26.dp, end = 26.dp, top = 92.dp, bottom = 30.dp)
            .semantics(mergeDescendants = false) {
              contentDescription = RewardZoneEngine.REWARD_MESSAGE
            },
          horizontalAlignment = Alignment.CenterHorizontally
        ) {
          Text(
            text = "✦  SPECIAL ARRIVAL  ✦",
            style = MaterialTheme.typography.labelSmall.copy(
              fontWeight = FontWeight.SemiBold,
              fontSize = 10.sp,
              letterSpacing = 2.2.sp
            ),
            color = eyebrowInk,
            textAlign = TextAlign.Center
          )

          Spacer(modifier = Modifier.height(10.dp))

          Text(
            text = "welcome",
            style = MaterialTheme.typography.displaySmall.copy(
              fontFamily = DancingScriptFamily,
              fontWeight = FontWeight.Bold,
              fontSize = 42.sp,
              lineHeight = 46.sp
            ),
            color = heroInk,
            textAlign = TextAlign.Center
          )

          Spacer(modifier = Modifier.height(4.dp))

          Text(
            text = "you are in the right place",
            style = MaterialTheme.typography.headlineSmall.copy(
              fontFamily = DancingScriptFamily,
              fontWeight = FontWeight.SemiBold,
              fontSize = 25.sp,
              lineHeight = 31.sp
            ),
            color = primaryInk,
            textAlign = TextAlign.Center
          )

          // Delicate rose-gold ornamental hairline divider
          Row(
            modifier = Modifier.padding(vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
          ) {
            Box(
              modifier = Modifier
                .width(38.dp)
                .height(1.dp)
                .background(
                  Brush.horizontalGradient(
                    listOf(Color.Transparent, Color(0xFFF472B6).copy(alpha = 0.75f))
                  )
                )
            )
            Text(
              text = "✦",
              fontSize = 10.sp,
              color = Color(0xFFF472B6).copy(alpha = 0.8f)
            )
            Box(
              modifier = Modifier
                .width(38.dp)
                .height(1.dp)
                .background(
                  Brush.horizontalGradient(
                    listOf(Color(0xFFF472B6).copy(alpha = 0.75f), Color.Transparent)
                  )
                )
            )
          }

          Text(
            text = "just a bit of time and you shall get ur reward",
            style = MaterialTheme.typography.titleLarge.copy(
              fontFamily = DancingScriptFamily,
              fontWeight = FontWeight.Medium,
              fontSize = 21.sp,
              lineHeight = 28.sp
            ),
            color = supportingInk,
            textAlign = TextAlign.Center,
            modifier = Modifier.widthIn(max = 236.dp)
          )

          // Live Creator-Set Timer ("wait until hh:mm") + Custom Personal Message Beneath!
          if (hasTimer || customNote.isNotEmpty()) {
            Spacer(modifier = Modifier.height(16.dp))
            Surface(
              modifier = Modifier.fillMaxWidth(),
              shape = RoundedCornerShape(18.dp),
              color = timerBg,
              border = BorderStroke(1.dp, borderRose.copy(alpha = 0.55f))
            ) {
              Column(
                modifier = Modifier
                  .fillMaxWidth()
                  .padding(horizontal = 16.dp, vertical = 12.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(5.dp)
              ) {
                if (hasTimer) {
                  Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                  ) {
                    Icon(
                      imageVector = Icons.Rounded.Schedule,
                      contentDescription = null,
                      tint = Color(0xFFDB2777),
                      modifier = Modifier.size(16.dp)
                    )
                    Text(
                      text = RewardZoneEngine.formatWaitUntilHeading(config.waitUntil!!),
                      style = MaterialTheme.typography.titleMedium.copy(
                        fontWeight = FontWeight.Bold,
                        fontSize = 16.sp,
                        letterSpacing = 0.3.sp
                      ),
                      color = heroInk
                    )
                  }
                  if (!countdownText.isNullOrBlank()) {
                    Text(
                      text = countdownText,
                      style = MaterialTheme.typography.labelSmall.copy(
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 11.sp
                      ),
                      color = eyebrowInk
                    )
                  }
                }

                if (customNote.isNotEmpty()) {
                  if (hasTimer) {
                    Spacer(modifier = Modifier.height(2.dp))
                  }
                  Text(
                    text = customNote,
                    style = MaterialTheme.typography.titleMedium.copy(
                      fontFamily = DancingScriptFamily,
                      fontWeight = FontWeight.SemiBold,
                      fontSize = 20.sp,
                      lineHeight = 26.sp
                    ),
                    color = primaryInk,
                    textAlign = TextAlign.Center
                  )
                }
              }
            }
          }

          Spacer(modifier = Modifier.height(22.dp))

          Surface(
            modifier = Modifier.waylineTactileClick(onClick = onDismiss),
            shape = RoundedCornerShape(999.dp),
            color = subtleBtnBg,
            border = BorderStroke(1.dp, borderRose.copy(alpha = 0.65f))
          ) {
            Text(
              text = "Keep pinned at top",
              style = MaterialTheme.typography.labelMedium.copy(
                fontWeight = FontWeight.SemiBold,
                fontSize = 12.sp,
                letterSpacing = 0.3.sp
              ),
              color = subtleBtnText,
              modifier = Modifier.padding(horizontal = 18.dp, vertical = 9.dp)
            )
          }
        }
      }

      // PROTRUDING 3/4 SIDE-ANGLE PINK GARDEN ROSES — intentionally OUTSIDE the card clip so they bloom out past the edges!
      // Top-left protruding rose spray (leaving top-right completely unobstructed for X!)
      Image(
        painter = painterResource(id = R.drawable.reward_rose_spray),
        contentDescription = null,
        contentScale = ContentScale.Fit,
        modifier = Modifier
          .align(Alignment.TopStart)
          .offset(x = (-30).dp, y = 10.dp)
          .size(116.dp)
          .rotate(-16f)
      )

      // Bottom-left protruding rose spray bursting outward past lower-left edge
      Image(
        painter = painterResource(id = R.drawable.reward_rose_spray),
        contentDescription = null,
        contentScale = ContentScale.Fit,
        modifier = Modifier
          .align(Alignment.BottomStart)
          .offset(x = (-32).dp, y = 26.dp)
          .size(124.dp)
          .rotate(8f)
      )

      // Bottom-right mirrored protruding rose spray bursting outward past lower-right edge
      Image(
        painter = painterResource(id = R.drawable.reward_rose_spray),
        contentDescription = null,
        contentScale = ContentScale.Fit,
        modifier = Modifier
          .align(Alignment.BottomEnd)
          .offset(x = 32.dp, y = 26.dp)
          .size(124.dp)
          .graphicsLayer {
            scaleX = -1f
            rotationZ = -8f
          }
      )

      // USER'S EXACT ATTACHED WATERCOLOR FLORAL PINK BOW crowning & draping cleanly above the eyebrow text!
      Image(
        painter = painterResource(id = R.drawable.reward_floral_bow),
        contentDescription = null,
        contentScale = ContentScale.Fit,
        modifier = Modifier
          .align(Alignment.TopCenter)
          .offset(y = (-34).dp)
          .size(width = 158.dp, height = 164.dp)
      )
    }

    // 4. FRONT 3D BUTTERFLY LAYER (Butterflies swooping OUT FROM BEHIND & soaring IN FRONT of the 3D card, z >= 0!)
    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
      frontButterflies.forEach { (spec, pose) ->
        RealisticButterfly3D(
          sizeDp = spec.sizeDp.dp,
          flapDeg = pose.flapDeg,
          headingDeg = pose.headingDeg,
          pitchDeg = pose.pitchDeg,
          rollDeg = pose.rollDeg,
          alpha = pose.alpha,
          scale = pose.scale,
          modifier = Modifier.offset {
            IntOffset(pose.xPx.roundToInt(), pose.yPx.roundToInt())
          }
        )
      }
    }
  }
}

private fun DrawScope.drawSparkleStar(center: Offset, radius: Float, color: Color) {
  val path = Path().apply {
    moveTo(center.x, center.y - radius)
    quadraticTo(center.x, center.y, center.x + radius, center.y)
    quadraticTo(center.x, center.y, center.x, center.y + radius)
    quadraticTo(center.x, center.y, center.x - radius, center.y)
    quadraticTo(center.x, center.y, center.x, center.y - radius)
    close()
  }
  drawPath(path = path, color = color)
}
